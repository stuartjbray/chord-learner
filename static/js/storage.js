// Progress storage. Everything lives in this browser's IndexedDB, so the app
// can be served from any static host. Use export/import to back up or move it.

import { FORMATS } from './quiz.js';

const DB_NAME = 'chord-learner';
const FILE_APP = 'chord-learner';
const FILE_VERSION = 1;
const RECENT_WINDOW = 20; // attempts used for mastery / struggling calculations

const DEFAULT_SETTINGS = {
  transpose: false,
  formats: ['keys', 'notes', 'name'],
  hideMastered: false,
  sound: true,
  sessionLength: 10,
  learnSpeed: 1.5,       // seconds between reveals in learning mode
  learnGroup: null,      // last group used in learning mode
  learnFirst: 'random',  // which format learning mode shows first
};

// ---------------------------------------------------------------------------
// IndexedDB plumbing
// ---------------------------------------------------------------------------

let dbPromise = null;

function openDb() {
  dbPromise ||= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      // Keys start with the time, so records read back in chronological order,
      // and importing the same record twice has no effect.
      req.result.createObjectStore('attempts', { keyPath: ['ts', 'groupId', 'chordId'] });
      req.result.createObjectStore('sessions', { keyPath: ['started', 'groupId'] });
      req.result.createObjectStore('settings', { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

/**
 * Run `fn(tx)` in one transaction, resolving once it has committed.
 * If `fn` returns an object of IDBRequests, resolves with their results.
 */
async function transact(stores, mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    const requests = fn(tx) || {};
    tx.oncomplete = () => resolve(
      Object.fromEntries(Object.entries(requests).map(([k, r]) => [k, r.result])),
    );
    tx.onabort = () => reject(tx.error || new Error('storage transaction was cancelled'));
  });
}

const ALL = ['attempts', 'sessions', 'settings'];

const readAll = () => transact(ALL, 'readonly', (tx) => ({
  attempts: tx.objectStore('attempts').getAll(),
  sessions: tx.objectStore('sessions').getAll(),
  settings: tx.objectStore('settings').getAll(),
}));

const settingsObject = (rows) => Object.fromEntries(rows.map((r) => [r.key, r.value]));

// ---------------------------------------------------------------------------
// Progress
// ---------------------------------------------------------------------------

const dayKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/** Days in a row with at least one answer, ending today or yesterday. */
function dayStreak(attempts, today = new Date()) {
  const days = new Set(attempts.map((a) => dayKey(new Date(a.ts))));
  // Midday avoids skipping or repeating a day when the clocks change.
  const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12);
  if (!days.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (days.has(dayKey(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export async function getProgress() {
  const { attempts, sessions, settings } = await readAll();
  const groups = Object.create(null);
  const chords = Object.create(null);
  const formats = new Map();
  let correct = 0;

  for (const a of attempts) {
    const mode = a.transposed ? '1' : '0';
    const ok = a.correct ? 1 : 0;
    correct += ok;

    const g = ((groups[a.groupId] ||= {})[mode] ||= { attempts: 0, correct: 0, recent: [] });
    g.attempts++;
    g.correct += ok;
    g.lastTs = a.ts;
    g.recent.push(ok);
    if (g.recent.length > RECENT_WINDOW) g.recent.shift();

    const byChord = ((chords[a.groupId] ||= {})[mode] ||= Object.create(null));
    const c = (byChord[a.chordId] ||= { attempts: 0, correct: 0 });
    c.attempts++;
    c.correct += ok;

    const pair = `${a.promptFormat}>${a.answerFormat}`;
    if (!formats.has(pair)) {
      formats.set(pair, { prompt: a.promptFormat, answer: a.answerFormat, attempts: 0, correct: 0 });
    }
    const f = formats.get(pair);
    f.attempts++;
    f.correct += ok;
  }

  return {
    groups,
    chords,
    formats: [...formats.values()],
    totals: {
      attempts: attempts.length,
      correct,
      sessions: sessions.length,
      streak: dayStreak(attempts),
    },
    settings: { ...DEFAULT_SETTINGS, ...settingsObject(settings) },
  };
}

export async function saveAttempt(attempt) {
  await transact(['attempts'], 'readwrite', (tx) => {
    tx.objectStore('attempts').put({ ts: Date.now(), ...attempt });
  });
}

export async function saveSession(session) {
  await transact(['sessions'], 'readwrite', (tx) => {
    tx.objectStore('sessions').put({ ended: Date.now(), ...session });
  });
  // Ask the browser not to evict our data when it runs low on space.
  navigator.storage?.persist?.().catch(() => {});
}

export async function saveSettings(patch) {
  await transact(['settings'], 'readwrite', (tx) => {
    for (const [key, value] of Object.entries(patch)) tx.objectStore('settings').put({ key, value });
  });
}

/** Delete history for one group, or for every group. Settings are kept. */
export async function resetProgress(groupId = null) {
  await transact(['attempts', 'sessions'], 'readwrite', (tx) => {
    for (const name of ['attempts', 'sessions']) {
      const store = tx.objectStore(name);
      if (groupId === null) { store.clear(); continue; }
      store.openCursor().onsuccess = (e) => {
        const cursor = e.target.result;
        if (!cursor) return;
        if (cursor.value.groupId === groupId) cursor.delete();
        cursor.continue();
      };
    }
  });
}

// ---------------------------------------------------------------------------
// Export / import
// ---------------------------------------------------------------------------

export async function exportData() {
  const { attempts, sessions, settings } = await readAll();
  return {
    app: FILE_APP,
    version: FILE_VERSION,
    exported: new Date().toISOString(),
    attempts,
    sessions,
    settings: settingsObject(settings),
  };
}

const isStr = (v, max = 64) => typeof v === 'string' && v.length > 0 && v.length <= max;
const isBool = (v) => typeof v === 'boolean';
const isTime = (v) => Number.isFinite(v) && v > 0 && v <= 8.64e15; // largest valid Date
const isCount = (v) => Number.isInteger(v) && v >= 0;
const optional = (check) => (v) => v == null || check(v);

const ATTEMPT_FIELDS = {
  ts: isTime,
  groupId: isStr,
  chordId: isStr,
  transposed: isBool,
  correct: isBool,
  promptFormat: (v) => FORMATS.includes(v),
  answerFormat: (v) => FORMATS.includes(v),
  keyName: optional(isStr),
  shownChord: optional(isStr),
  chosen: optional((v) => isStr(v, 200)),
  responseMs: optional(Number.isFinite),
};

const SESSION_FIELDS = {
  started: isTime, ended: isTime, groupId: isStr, transposed: isBool, score: isCount, total: isCount,
};

const SETTING_CHECKS = {
  transpose: isBool,
  formats: (v) => Array.isArray(v) && new Set(v).size >= 2 && v.every((f) => FORMATS.includes(f)),
  hideMastered: isBool,
  sound: isBool,
  sessionLength: (v) => [5, 10, 15, 20].includes(v),
  learnSpeed: (v) => Number.isFinite(v) && v >= 0.5 && v <= 5,
  learnGroup: optional(isStr),
  learnFirst: (v) => v === 'random' || FORMATS.includes(v),
};

/** Check every record, keeping only the fields we know about. */
function cleanRecords(records, fields, label) {
  if (!Array.isArray(records)) throw new Error(`the file has no ${label} list`);
  return records.map((r, i) => {
    const out = {};
    for (const [key, valid] of Object.entries(fields)) {
      const value = r?.[key];
      if (!valid(value)) throw new Error(`${label} ${i + 1} has a bad "${key}"`);
      if (value != null) out[key] = value;
    }
    return out;
  });
}

/**
 * Merge an exported file into this browser. Existing history is kept and
 * records already here are not duplicated. Settings already chosen here win.
 * Nothing is written unless the whole file is valid.
 */
export async function importData(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('the file is not valid JSON'); }
  if (data?.app !== FILE_APP) throw new Error('this is not a Chord Learner export');
  if (data.version !== FILE_VERSION) throw new Error(`unsupported export version (${data.version})`);
  const attempts = cleanRecords(data.attempts, ATTEMPT_FIELDS, 'attempts');
  const sessions = cleanRecords(data.sessions, SESSION_FIELDS, 'sessions');
  const settings = Object.entries(data.settings || {})
    .filter(([key, value]) => Object.hasOwn(SETTING_CHECKS, key) && SETTING_CHECKS[key](value));

  const { before, after } = await transact(ALL, 'readwrite', (tx) => {
    const store = tx.objectStore('attempts');
    const count = store.count();
    for (const a of attempts) store.put(a);
    for (const s of sessions) tx.objectStore('sessions').put(s);
    const settingsStore = tx.objectStore('settings');
    for (const [key, value] of settings) {
      settingsStore.getKey(key).onsuccess = (e) => {
        if (e.target.result === undefined) settingsStore.put({ key, value });
      };
    }
    return { before: count, after: store.count() };
  });
  return { added: after - before, total: attempts.length };
}
