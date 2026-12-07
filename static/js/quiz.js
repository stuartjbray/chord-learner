// Quiz engine: group preparation, chord selection, transposition, distractors,
// and group status. No DOM code here so it can be tested in Node.

import {
  parseChord, parseNote, pcOf, chordName, chordNotes, chordVoicing, noteName,
  transposeChord, intervalBetween, isFlatKey, keyLabel, bestRootSpelling,
  NEAR_QUALITIES, QUALITIES, MAJOR_KEYS, MINOR_KEYS, sameChord,
} from './theory.js';

export const FORMATS = ['keys', 'notes', 'name'];
export const FORMAT_LABELS = { keys: 'Piano keys', notes: 'Note names', name: 'Chord name' };

export const MASTERY_MIN = 20;     // recent attempts needed before a group can be mastered
export const MASTERY_ACC = 0.9;    // recent accuracy needed for mastery
export const STRUGGLE_MIN = 6;
export const STRUGGLE_ACC = 0.7;

const shuffle = (arr, rng = Math.random) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const pick = (arr, rng = Math.random) => arr[Math.floor(rng() * arr.length)];

// ---------------------------------------------------------------------------
// Groups
// ---------------------------------------------------------------------------

export function prepareGroup(g) {
  const syms = g.chords.trim().split(/\s+/);
  const rns = g.rn ? g.rn.trim().split(/\s+/) : [];
  if (rns.length && rns.length !== syms.length) {
    throw new Error(`Group ${g.id}: ${syms.length} chords but ${rns.length} numerals`);
  }
  const tonic = parseNote(g.key);
  return {
    ...g,
    tonic,
    keyed: rns.length > 0,
    hasInversions: syms.some((s) => s.includes('/')),
    homeFlat: isFlatKey(tonic, g.mode) || syms.some((s) => /^[A-G]b/.test(s)),
    items: syms.map((s, i) => ({ id: s, chord: parseChord(s), rn: rns[i] || null })),
  };
}

/** Stats for one group in one mode (transposed or not), with derived status. */
export function groupStatus(progress, groupId, transposed) {
  const s = progress?.groups?.[groupId]?.[transposed ? '1' : '0'];
  if (!s || !s.attempts) {
    return { status: 'new', attempts: 0, accuracy: null, recentAcc: null, recentN: 0 };
  }
  const recentN = s.recent.length;
  const recentAcc = recentN ? s.recent.reduce((a, b) => a + b, 0) / recentN : null;
  let status = 'learning';
  if (recentN >= MASTERY_MIN && recentAcc >= MASTERY_ACC) status = 'mastered';
  else if (recentN >= STRUGGLE_MIN && recentAcc < STRUGGLE_ACC) status = 'struggling';
  return {
    status,
    attempts: s.attempts,
    accuracy: s.correct / s.attempts,
    recentAcc,
    recentN,
    lastTs: s.lastTs,
  };
}

/**
 * Smart practice: work on struggling groups first (weakest first), then
 * continue in-progress groups, then start the next new group in bank order.
 * Mastered groups are skipped.
 */
export function chooseSmartGroup(groups, progress, transposed, excludeId = null) {
  const rows = groups
    .filter((g) => g.id !== excludeId)
    .map((g) => ({ g, st: groupStatus(progress, g.id, transposed) }));
  const struggling = rows.filter((r) => r.st.status === 'struggling')
    .sort((a, b) => a.st.recentAcc - b.st.recentAcc);
  if (struggling.length) return { group: struggling[0].g, reason: 'Needs work' };
  const learning = rows.filter((r) => r.st.status === 'learning')
    .sort((a, b) => a.g.level - b.g.level || a.st.recentAcc - b.st.recentAcc);
  if (learning.length) return { group: learning[0].g, reason: 'Keep going' };
  const fresh = rows.find((r) => r.st.status === 'new');
  if (fresh) return { group: fresh.g, reason: 'Next up' };
  if (excludeId) return chooseSmartGroup(groups, progress, transposed, null);
  // Everything mastered: revisit the one practised longest ago.
  const stale = rows.sort((a, b) => (a.st.lastTs || 0) - (b.st.lastTs || 0))[0];
  return stale ? { group: stale.g, reason: 'Review' } : null;
}

// ---------------------------------------------------------------------------
// Session queue
// ---------------------------------------------------------------------------

/** Pick `length` chord items, weighted toward chords answered poorly before. */
export function buildQueue(group, chordStats, length, rng = Math.random) {
  const weights = group.items.map((it) => {
    const s = chordStats?.[it.id];
    if (!s) return 2.5;                                   // unseen: favour it
    const acc = (s.correct + 1) / (s.attempts + 2);       // smoothed accuracy
    return 1 + 4 * (1 - acc);
  });
  // Every chord appears at least once (if the session is long enough);
  // the remaining slots are filled by weighted random choice.
  const pool = shuffle(group.items, rng).slice(0, Math.min(length, group.items.length));
  // No chord may take more than half the slots, so they can always be interleaved.
  const cap = Math.ceil(length / 2);
  const count = (it) => pool.filter((p) => p === it).length;
  while (pool.length < length) {
    const w = weights.map((wt, i) => (count(group.items[i]) < cap ? wt : 0));
    let r = rng() * w.reduce((a, b) => a + b, 0);
    let idx = 0;
    while (idx < w.length - 1 && (r > w[idx] || w[idx] === 0)) { r -= w[idx]; idx++; }
    pool.push(group.items[idx]);
  }
  // Order the pool, avoiding the same chord twice in a row where possible.
  const out = [];
  let remaining = shuffle(pool, rng);
  while (remaining.length) {
    const last = out[out.length - 1];
    // Draw from the chord with most copies left first, so repeats don't pile up at the end.
    const counts = {};
    for (const it of remaining) counts[it.id] = (counts[it.id] || 0) + 1;
    const options = remaining.filter((it) => it !== last);
    const candidates = options.length ? options : remaining;
    const max = Math.max(...candidates.map((it) => counts[it.id]));
    const next = pick(candidates.filter((it) => counts[it.id] === max), rng)
      || candidates[0];
    out.push(next);
    remaining.splice(remaining.indexOf(next), 1);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Questions
// ---------------------------------------------------------------------------

export function pickTransposition(group, rng = Math.random) {
  const list = (group.mode === 'minor' ? MINOR_KEYS : MAJOR_KEYS)
    .filter((k) => pcOf(parseNote(k)) !== pcOf(group.tonic));
  const target = parseNote(pick(list, rng));
  return { ...intervalBetween(group.tonic, target), target, flat: isFlatKey(target, group.mode) };
}

const IDENTITY = (group) => ({ steps: 0, semis: 0, target: group.tonic, flat: group.homeFlat });

/** Transposition to use: a random new key, or the group's home key. */
export function chooseTransposition(group, transposed, rng = Math.random) {
  return transposed ? pickTransposition(group, rng) : IDENTITY(group);
}

/** A chord from the group in the given transposition, with its key label. */
export function placeChord(group, item, tr) {
  const moved = tr.steps || tr.semis;
  return {
    chord: moved ? transposeChord(item.chord, tr, group.keyed) : item.chord,
    keyName: group.keyed ? keyLabel(tr.target, group.mode) : null,
  };
}

/** Representation of a chord in a given format, used to detect duplicates. */
export function repr(chord, format) {
  if (format === 'name') return chordName(chord, false);
  if (format === 'notes') return chordNotes(chord).map((n) => noteName(n, false)).join(' ');
  return chordVoicing(chord).join(',');
}

function nearMisses(chord, group, flat) {
  const out = [];
  for (const q of NEAR_QUALITIES[chord.q]) out.push({ ...chord, q, inv: chord.inv < QUALITIES[q].iv.length ? chord.inv : 0 });
  if (group.hasInversions || chord.inv) {
    for (let inv = 0; inv < QUALITIES[chord.q].iv.length; inv++) {
      if (inv !== chord.inv) out.push({ ...chord, inv });
    }
  }
  const rootPc = pcOf(chord.root);
  const preferFlat = chord.root.acc < 0 || (chord.root.acc === 0 && flat);
  for (const d of [1, -1, 2, -2]) {
    out.push({ ...chord, inv: 0, root: bestRootSpelling(rootPc + d, chord.q, preferFlat) });
  }
  return out;
}

function randomChord(like, flat, rng) {
  const q = pick([like.q, ...NEAR_QUALITIES[like.q]], rng);
  return { root: bestRootSpelling(Math.floor(rng() * 12), q, flat), q, inv: 0 };
}

/**
 * Build one question.
 * Returns { item, chord, promptFormat, answerFormat, options, correctIndex, keyName, flat }
 */
export function makeQuestion(group, item, { transposed, formats, rng = Math.random }) {
  const fmts = formats.length >= 2 ? formats : FORMATS;
  const promptFormat = pick(fmts, rng);
  const answerFormat = pick(fmts.filter((f) => f !== promptFormat), rng);

  const tr = transposed ? pickTransposition(group, rng) : IDENTITY(group);
  const move = (c) => (transposed ? transposeChord(c, tr, group.keyed) : c);
  const correct = move(item.chord);

  // Every option must look different in the answer format AND sound different
  // (no enharmonic twins like G♯ / A♭), and none may match the prompt.
  const pReprCorrect = repr(correct, promptFormat);
  const seenAnswer = new Set([repr(correct, answerFormat)]);
  const seenKeys = new Set([repr(correct, 'keys')]);
  const accept = (c) => {
    const a = repr(c, answerFormat);
    const k = repr(c, 'keys');
    if (seenAnswer.has(a) || seenKeys.has(k) || repr(c, promptFormat) === pReprCorrect) return false;
    seenAnswer.add(a);
    seenKeys.add(k);
    return true;
  };

  const distractors = [];
  const fromGroup = shuffle(group.items.filter((it) => it !== item).map((it) => move(it.chord)), rng);
  const near = shuffle(nearMisses(correct, group, tr.flat), rng);
  const groupQuota = Math.min(2, fromGroup.length);
  for (const c of fromGroup) {
    if (distractors.length >= groupQuota) break;
    if (accept(c)) distractors.push(c);
  }
  for (const c of [...near, ...fromGroup]) {
    if (distractors.length >= 3) break;
    if (!distractors.includes(c) && accept(c)) distractors.push(c);
  }
  for (let guard = 0; distractors.length < 3 && guard < 200; guard++) {
    const c = randomChord(correct, tr.flat, rng);
    if (accept(c)) distractors.push(c);
  }

  const options = shuffle([correct, ...distractors], rng);
  return {
    item,
    chord: correct,
    promptFormat,
    answerFormat,
    options,
    correctIndex: options.findIndex((o) => sameChord(o, correct)),
    keyName: group.keyed ? keyLabel(tr.target, group.mode) : null,
    transposedBy: tr.semis,
  };
}
