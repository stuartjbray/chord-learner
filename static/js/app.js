import { BANK, LEVELS } from './bank.js';
import {
  FORMATS, FORMAT_LABELS, MASTERY_MIN, MASTERY_ACC,
  prepareGroup, groupStatus, chooseSmartGroup, buildQueue, makeQuestion,
  chooseTransposition, placeChord,
} from './quiz.js';
import { chordName, chordNotes, chordVoicing, chordDescription, noteName } from './theory.js';
import { pianoSVG, playChord, playNote } from './piano.js';
import * as storage from './storage.js';

const app = document.getElementById('app');
const totalsEl = document.getElementById('totals');

const S = {
  groups: BANK.map(prepareGroup),
  progress: null,
  settings: null,
  session: null,
  view: 'home',
};
const groupById = (id) => S.groups.find((g) => g.id === id);

// ---------------------------------------------------------------------------
// Progress and settings
// ---------------------------------------------------------------------------

async function loadProgress() {
  S.progress = await storage.getProgress();
  S.settings = S.progress.settings;
}

async function saveSettings(patch) {
  Object.assign(S.settings, patch);
  try {
    await storage.saveSettings(patch);
  } catch (e) {
    toast(`Couldn't save settings: ${e.message}`);
  }
}

async function exportProgress() {
  try {
    const data = await storage.exportData();
    const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `chord-learner-${data.exported.slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  } catch (e) {
    toast(`Couldn't export: ${e.message}`);
  }
}

function pickImportFile() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.addEventListener('change', async () => {
    const file = input.files[0];
    if (!file) return;
    try {
      const { added, total } = await storage.importData(await file.text());
      await goHome();
      toast(added ? `Imported ${added} new answer${added === 1 ? '' : 's'}.`
        : total ? 'Nothing new: those answers are already here.' : 'That file has no answers in it.');
    } catch (e) {
      toast(`Couldn't import: ${e.message}`);
    }
  });
  input.click();
}

function toast(msg) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

// ---------------------------------------------------------------------------
// Rendering helpers
// ---------------------------------------------------------------------------

const pct = (x) => (x == null ? '–' : `${Math.round(x * 100)}%`);

function renderChord(chord, format, { compact = false, playable = false } = {}) {
  if (format === 'name') return `<div class="fmt-name">${chordName(chord)}</div>`;
  if (format === 'notes') {
    return `<div class="fmt-notes">${chordNotes(chord).map((n) => `<span class="note">${noteName(n)}</span>`).join('')}</div>`;
  }
  return pianoSVG(chordVoicing(chord), { compact, playable });
}

const PROMPT_TEXT = {
  keys: 'Which chord is played on these keys?',
  notes: 'Which chord do these notes spell?',
  name: 'Which chord is this?',
};
const ANSWER_TEXT = {
  keys: 'Pick the matching keyboard',
  notes: 'Pick the matching note names',
  name: 'Pick the matching chord name',
};

const STATUS_LABEL = {
  new: 'New', learning: 'Learning', struggling: 'Needs work', mastered: 'Mastered',
};

function renderTotals() {
  const t = S.progress?.totals;
  if (!t) { totalsEl.innerHTML = ''; return; }
  const mastered = S.groups.filter((g) => groupStatus(S.progress, g.id, S.settings.transpose).status === 'mastered').length;
  totalsEl.innerHTML = `
    <span class="chip" title="Questions answered">✎ ${t.attempts}</span>
    <span class="chip" title="Overall accuracy">◎ ${t.attempts ? pct(t.correct / t.attempts) : '–'}</span>
    <span class="chip" title="Groups mastered${S.settings.transpose ? ' (transposed)' : ''}">★ ${mastered}/${S.groups.length}</span>
    <span class="chip" title="Days in a row">🔥 ${t.streak}</span>`;
}

// ---------------------------------------------------------------------------
// Home
// ---------------------------------------------------------------------------

function groupCard(g, st) {
  const chips = g.items.map((it) => `<span class="cchip">${chordName(it.chord)}</span>`).join('');
  const barW = st.recentAcc == null ? 0 : Math.round(st.recentAcc * 100);
  const toMastery = st.status === 'mastered'
    ? 'Mastered: skipped by smart practice'
    : st.recentN
      ? `${pct(st.recentAcc)} of last ${st.recentN}${st.recentN < MASTERY_MIN ? ` · ${MASTERY_MIN - st.recentN} more to qualify` : ''}`
      : 'Not started';
  return `
    <article class="card status-${st.status}">
      <div class="card-head">
        <h3>${g.title}</h3>
        <span class="badge ${st.status}">${STATUS_LABEL[st.status]}</span>
      </div>
      <p class="desc">${g.desc}</p>
      <div class="chips">${chips}</div>
      <div class="meter" title="Recent accuracy (mastery at ${pct(MASTERY_ACC)} over ${MASTERY_MIN})">
        <div class="fill ${st.status}" style="width:${barW}%"></div>
        <div class="target" style="left:${MASTERY_ACC * 100}%"></div>
      </div>
      <div class="card-foot">
        <span class="muted small">${toMastery}</span>
        <span class="card-btns">
          <button class="btn small link" data-action="learn" data-group="${g.id}">Learn</button>
          <button class="btn small" data-action="start" data-group="${g.id}">Practise</button>
        </span>
      </div>
    </article>`;
}

function renderFormatStats() {
  const rows = S.progress.formats.filter((f) => f.attempts > 0)
    .sort((a, b) => a.correct / a.attempts - b.correct / b.attempts);
  if (!rows.length) return '';
  return `
    <section class="panel">
      <h2>Your learning styles</h2>
      <p class="muted small">Accuracy by question type, weakest first.</p>
      <div class="fstats">
        ${rows.map((f) => `
          <div class="fstat">
            <span>${FORMAT_LABELS[f.prompt]} → ${FORMAT_LABELS[f.answer]}</span>
            <div class="meter thin"><div class="fill" style="width:${Math.round((100 * f.correct) / f.attempts)}%"></div></div>
            <span class="muted small">${pct(f.correct / f.attempts)} (${f.attempts})</span>
          </div>`).join('')}
      </div>
    </section>`;
}

function renderHome() {
  S.view = 'home';
  const t = S.settings.transpose;
  const rows = S.groups.map((g) => ({ g, st: groupStatus(S.progress, g.id, t) }));
  const smart = chooseSmartGroup(S.groups, S.progress, t);
  const struggling = rows.filter((r) => r.st.status === 'struggling');
  const hidden = S.settings.hideMastered ? rows.filter((r) => r.st.status === 'mastered').length : 0;

  const levelSections = LEVELS.map((lvl) => {
    const lr = rows.filter((r) => r.g.level === lvl.id);
    const visible = lr.filter((r) => !(S.settings.hideMastered && r.st.status === 'mastered'));
    const done = lr.filter((r) => r.st.status === 'mastered').length;
    return `
      <section class="level">
        <div class="level-head">
          <h2>${lvl.name}</h2>
          <span class="muted small">${lvl.blurb} · ${done}/${lr.length} mastered</span>
        </div>
        <div class="grid">${visible.map((r) => groupCard(r.g, r.st)).join('') || '<p class="muted">All mastered. Nice work!</p>'}</div>
      </section>`;
  }).join('');

  app.innerHTML = `
    <section class="hero">
      <div class="hero-main">
        <h1>Learn chords three ways</h1>
        <p class="muted">See a chord as piano keys, note names or a chord symbol, then pick the match in another form.
        Smart practice works on your weakest groups and skips the ones you've mastered.</p>
        <div class="hero-btns">
          ${smart ? '<button class="btn primary big" data-action="smart">▶ Smart practice</button>' : ''}
          <button class="btn big" data-action="learn">📖 Learning mode</button>
        </div>
        ${smart ? `<span class="smart-next"><b>${smart.reason}:</b> ${smart.group.title}</span>` : ''}
        <span class="smart-next">Learning mode shows each chord one format at a time, with no questions, so you can study a group first.</span>
      </div>
      <div class="settings">
        <h3>Settings</h3>
        <label class="toggle"><input type="checkbox" data-setting="transpose" ${t ? 'checked' : ''}>
          <span><b>Transpose</b><br><span class="muted small">Every question in a random key. Progress is tracked separately.</span></span></label>
        <div class="fmt-picks">
          <span class="small"><b>Formats</b> (at least two)</span>
          ${FORMATS.map((f) => `<label class="pill"><input type="checkbox" data-format="${f}" ${S.settings.formats.includes(f) ? 'checked' : ''}> ${FORMAT_LABELS[f]}</label>`).join('')}
        </div>
        <label class="toggle"><input type="checkbox" data-setting="sound" ${S.settings.sound ? 'checked' : ''}><span>Play each chord when it appears</span></label>
        <label class="toggle"><input type="checkbox" data-setting="hideMastered" ${S.settings.hideMastered ? 'checked' : ''}><span>Hide mastered groups${hidden ? ` (${hidden} hidden)` : ''}</span></label>
        <label class="row small">Questions per session
          <select data-setting="sessionLength">
            ${[5, 10, 15, 20].map((n) => `<option ${S.settings.sessionLength === n ? 'selected' : ''}>${n}</option>`).join('')}
          </select>
        </label>
      </div>
    </section>

    ${struggling.length ? `
      <section class="panel warn">
        <h2>Needs work</h2>
        <p class="muted small">Groups under ${pct(0.7)} recently. Smart practice picks these first.</p>
        <div class="grid">${struggling.sort((a, b) => a.st.recentAcc - b.st.recentAcc).map((r) => groupCard(r.g, r.st)).join('')}</div>
      </section>` : ''}

    ${levelSections}
    ${renderFormatStats()}

    <footer class="foot">
      <span class="muted small">Progress is saved in this browser only. Export it to back it up or move it to another device.
      A group is mastered at ${pct(MASTERY_ACC)} over your last ${MASTERY_MIN} answers.</span>
      <span>
        <button class="btn link" data-action="export">Export progress</button>
        <button class="btn link" data-action="import">Import progress</button>
        <button class="btn link danger" data-action="reset-all">Reset all progress</button>
      </span>
    </footer>`;
  renderTotals();
}

// ---------------------------------------------------------------------------
// Quiz
// ---------------------------------------------------------------------------

function startSession(group, smart = false) {
  const t = S.settings.transpose;
  const chordStats = S.progress.chords?.[group.id]?.[t ? '1' : '0'];
  const length = S.settings.sessionLength;
  S.session = {
    group, smart, transposed: t, length,
    queue: buildQueue(group, chordStats, length),
    i: 0, score: 0, answered: 0,
    results: [],
    started: Date.now(),
    q: null, choice: null,
  };
  nextQuestion();
}

function nextQuestion() {
  const s = S.session;
  if (s.i >= s.queue.length) return finishSession();
  s.q = makeQuestion(s.group, s.queue[s.i], { transposed: s.transposed, formats: S.settings.formats });
  s.choice = null;
  s.shownAt = performance.now();
  renderQuiz();
  if (S.settings.sound) playChord(chordVoicing(s.q.chord));
}

function renderQuiz() {
  S.view = 'quiz';
  const s = S.session, q = s.q;
  const answered = s.choice !== null;
  const dots = s.queue.map((_, k) => {
    const r = s.results[k];
    const cls = r ? (r.correct ? 'ok' : 'bad') : k === s.i ? 'cur' : '';
    return `<span class="dot ${cls}"></span>`;
  }).join('');

  const opts = q.options.map((o, k) => {
    let cls = '';
    if (answered) {
      if (k === q.correctIndex) cls = 'correct';
      else if (k === s.choice) cls = 'wrong';
      else cls = 'dim';
    }
    return `<button class="option fmt-${q.answerFormat} ${cls}" data-action="answer" data-idx="${k}" ${answered ? 'disabled' : ''}>
        <span class="num">${k + 1}</span>${renderChord(o, q.answerFormat, { compact: true })}
      </button>`;
  }).join('');

  app.innerHTML = `
    <section class="quiz">
      <div class="quiz-top">
        <button class="btn link" data-action="home">✕ Quit</button>
        <div class="quiz-title">
          <b>${s.group.title}</b>${s.transposed ? ' <span class="badge learning">transposed</span>' : ''}
        </div>
        <div class="score">${s.score}/${s.answered}</div>
      </div>
      <div class="dots">${dots}</div>

      <div class="prompt">
        <div class="prompt-label">${PROMPT_TEXT[q.promptFormat]}</div>
        <div class="prompt-body fmt-${q.promptFormat}">${renderChord(q.chord, q.promptFormat, { playable: true })}</div>
        <div class="prompt-sub">
          <button class="btn small hear" data-action="play" title="Hear the chord (H)">🔊 Hear</button>
          <span class="muted small">${ANSWER_TEXT[q.answerFormat]} · keys 1–4${q.promptFormat === 'keys' ? ' · click a key to hear it' : ''}</span>
        </div>
      </div>

      <div class="options cols-${q.answerFormat === 'keys' ? 2 : 4}">${opts}</div>

      ${answered ? renderFeedback() : ''}
    </section>`;
}

function renderFeedback() {
  const s = S.session, q = s.q;
  const ok = s.choice === q.correctIndex;
  const picked = q.options[s.choice];
  const context = [
    q.item.rn ? `<b>${q.item.rn}</b> in ${q.keyName}` : null,
    chordDescription(q.chord),
  ].filter(Boolean).join(' · ');
  return `
    <div class="feedback ${ok ? 'ok' : 'bad'}">
      <div class="fb-head">
        <span class="fb-title">${ok ? '✓ Correct!' : '✗ Not quite'}</span>
        <span class="muted">${context}</span>
      </div>
      <div class="reveal">
        <div class="rv"><span class="rv-label">Chord name</span>${renderChord(q.chord, 'name')}</div>
        <div class="rv"><span class="rv-label">Notes (from the bass)</span>${renderChord(q.chord, 'notes')}</div>
        <div class="rv wide"><span class="rv-label">Keys (click to hear)</span>${renderChord(q.chord, 'keys', { compact: true, playable: true })}</div>
      </div>
      ${ok ? '' : `<p class="small">You picked <b>${chordName(picked)}</b>: ${chordNotes(picked).map((n) => noteName(n)).join(' ')} (${chordDescription(picked)}).
        <button class="btn link small" data-action="play-picked">▶ hear it</button></p>`}
      <div class="fb-actions">
        <button class="btn" data-action="play">▶ Play chord</button>
        <button class="btn primary" data-action="next">${s.i + 1 >= s.queue.length ? 'Finish' : 'Next'} ↵</button>
      </div>
    </div>`;
}

function answer(idx) {
  const s = S.session;
  if (!s || s.choice !== null) return;
  const q = s.q;
  s.choice = idx;
  const correct = idx === q.correctIndex;
  s.answered++;
  if (correct) s.score++;
  s.results[s.i] = { id: q.item.id, correct };

  // Missed chords come back a few questions later (up to 5 extra questions).
  if (!correct && s.queue.length < s.length + 5) {
    let pos = Math.min(s.i + 3, s.queue.length);
    while (pos < s.queue.length && (s.queue[pos - 1] === q.item || s.queue[pos] === q.item)) pos++;
    s.queue.splice(pos, 0, q.item);
  }

  storage.saveAttempt({
    groupId: s.group.id,
    chordId: q.item.id,
    transposed: s.transposed,
    keyName: q.keyName,
    shownChord: chordName(q.chord, false),
    promptFormat: q.promptFormat,
    answerFormat: q.answerFormat,
    correct,
    chosen: chordName(q.options[idx], false),
    responseMs: Math.round(performance.now() - s.shownAt),
  }).catch((e) => toast(`Couldn't save answer: ${e.message}`));

  renderQuiz();
}

async function finishSession() {
  const s = S.session;
  try {
    await storage.saveSession({
      groupId: s.group.id, transposed: s.transposed,
      score: s.score, total: s.answered, started: s.started,
    });
    await loadProgress();
  } catch (e) {
    toast(`Couldn't save session: ${e.message}`);
  }
  renderSummary();
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

function renderSummary() {
  S.view = 'summary';
  const s = S.session, g = s.group;
  const st = groupStatus(S.progress, g.id, s.transposed);
  const allTime = S.progress.chords?.[g.id]?.[s.transposed ? '1' : '0'] || {};
  const thisSession = {};
  for (const r of s.results) {
    const x = (thisSession[r.id] ||= { a: 0, c: 0 });
    x.a++; if (r.correct) x.c++;
  }
  const next = chooseSmartGroup(S.groups, S.progress, s.transposed, g.id);
  const ratio = s.answered ? s.score / s.answered : 0;
  const headline = ratio === 1 ? 'Perfect round! 🎉' : ratio >= 0.8 ? 'Great work!' : ratio >= 0.6 ? 'Getting there' : 'Keep practising';

  const chordRows = g.items.map((it) => {
    const a = allTime[it.id];
    const acc = a ? a.correct / a.attempts : null;
    const ss = thisSession[it.id];
    return `
      <div class="crow">
        <span class="cname">${chordName(it.chord)}${it.rn ? ` <span class="muted small">${it.rn}</span>` : ''}</span>
        <span class="small">${ss ? `${ss.c}/${ss.a} today` : '<span class="muted">–</span>'}</span>
        <div class="meter thin"><div class="fill ${acc != null && acc < 0.7 ? 'struggling' : ''}" style="width:${acc == null ? 0 : Math.round(acc * 100)}%"></div></div>
        <span class="muted small">${a ? `${pct(acc)} of ${a.attempts}` : 'unseen'}</span>
      </div>`;
  }).join('');

  app.innerHTML = `
    <section class="summary">
      <div class="sum-head">
        <h1>${headline}</h1>
        <div class="big-score">${s.score}<span>/${s.answered}</span></div>
        <p class="muted">${g.title}${s.transposed ? ' · transposed' : ''}</p>
        <p>Group status: <span class="badge ${st.status}">${STATUS_LABEL[st.status]}</span>
          <span class="muted small">${st.recentN ? `${pct(st.recentAcc)} over your last ${st.recentN}` : ''}</span></p>
        ${st.status === 'mastered' ? '<p class="small">Mastered! Smart practice will skip this group now.</p>' : ''}
      </div>
      <div class="panel">
        <h2>Chords in this group</h2>
        <div class="crows">${chordRows}</div>
      </div>
      <div class="sum-actions">
        <button class="btn" data-action="start" data-group="${g.id}">↻ Practise again</button>
        ${next ? `<button class="btn primary" data-action="start" data-group="${next.group.id}" data-smart="1">▶ ${next.reason}: ${next.group.title}</button>` : ''}
        <button class="btn link" data-action="learn" data-group="${g.id}">📖 Learn this group</button>
        <button class="btn link" data-action="home">Home</button>
        <button class="btn link danger" data-action="reset-group" data-group="${g.id}">Reset this group</button>
      </div>
    </section>`;
  renderTotals();
}

// ---------------------------------------------------------------------------
// Learning mode: no questions; each chord is revealed one format at a time.
// ---------------------------------------------------------------------------

const shuffled = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const learnSpeed = () => Math.min(5, Math.max(0.5, Number(S.settings.learnSpeed) || 1.5));

function stopLearn() {
  if (S.learn) clearTimeout(S.learn.timer);
  S.learn = null;
}

function startLearn(groupId) {
  stopLearn();
  const group = groupById(groupId) || groupById(S.settings.learnGroup) || S.groups[0];
  S.learn = { group, idx: 0, step: 0, paused: false, timer: null, tr: null };
  S.view = 'learn';
  newLearnPass();
  renderLearn();
  showLearnChord();
  if (S.settings.learnGroup !== group.id) saveSettings({ learnGroup: group.id });
}

/** Each pass through the group uses one key (a new random one when transposing). */
function newLearnPass() {
  S.learn.tr = chooseTransposition(S.learn.group, S.settings.transpose);
}

function formatOrder() {
  const first = S.settings.learnFirst;
  if (FORMATS.includes(first)) return [first, ...shuffled(FORMATS.filter((f) => f !== first))];
  return shuffled(FORMATS);
}

function renderLearn() {
  const L = S.learn;
  const options = LEVELS.map((lvl) => `
    <optgroup label="${lvl.name}">
      ${S.groups.filter((g) => g.level === lvl.id).map((g) =>
        `<option value="${g.id}" ${g.id === L.group.id ? 'selected' : ''}>${g.title}</option>`).join('')}
    </optgroup>`).join('');
  const speed = learnSpeed();
  app.innerHTML = `
    <section class="learn">
      <div class="learn-bar">
        <button class="btn link" data-action="home">✕ Home</button>
        <label class="lb-group">Group
          <select data-learn="group">${options}</select>
        </label>
        <label class="lb-speed">Speed
          <input type="range" data-learn="speed" min="0.5" max="5" step="0.25" value="${speed}">
          <span id="speed-label" class="muted small">${speed}s per step</span>
        </label>
        <label class="small">Show first
          <select data-learn="first">
            ${['random', ...FORMATS].map((f) => `<option value="${f}" ${S.settings.learnFirst === f ? 'selected' : ''}>${f === 'random' ? 'Random' : FORMAT_LABELS[f]}</option>`).join('')}
          </select>
        </label>
        <label class="pill"><input type="checkbox" data-learn="transpose" ${S.settings.transpose ? 'checked' : ''}> Transpose</label>
      </div>
      <p class="muted small learn-desc">${L.group.desc}</p>
      <div id="learn-stage"></div>
      <div class="learn-controls">
        <button class="btn" data-action="learn-prev" title="Previous chord (←)">⏮ Prev</button>
        <button class="btn primary" data-action="learn-pause" id="pause-btn" title="Pause / resume (Space)">${L.paused ? '▶ Play' : '⏸ Pause'}</button>
        <button class="btn" data-action="learn-next" title="Next chord (→)">Next ⏭</button>
        <button class="btn" data-action="play" title="Hear the chord (H)">🔊 Hear</button>
      </div>
      <p class="muted small center">Space pause · ← → previous/next · H hear · click keys to hear single notes ·
        <button class="btn link small" data-action="start" data-group="${L.group.id}">Quiz me on this group ▶</button></p>
    </section>`;
}

function showLearnChord() {
  const L = S.learn;
  const item = L.group.items[L.idx];
  const { chord, keyName } = placeChord(L.group, item, L.tr);
  L.chord = chord;
  L.order = formatOrder();
  L.step = 0;
  const context = [item.rn ? `<b>${item.rn}</b> in ${keyName}` : keyName, chordDescription(chord)]
    .filter(Boolean).join(' · ');
  document.getElementById('learn-stage').innerHTML = `
    <div class="learn-head">
      <span class="muted small">Chord ${L.idx + 1} of ${L.group.items.length}${keyName ? ` · ${keyName}` : ''}</span>
      <div class="learn-dots">${L.group.items.map((_, k) => `<span class="dot ${k === L.idx ? 'cur' : k < L.idx ? 'ok' : ''}"></span>`).join('')}</div>
    </div>
    <div class="learn-slots">
      ${L.order.map((f, k) => `
        <div class="lslot fmt-${f} ${k === 0 ? 'shown' : ''}" data-slot="${k}">
          <span class="rv-label">${k + 1}. ${FORMAT_LABELS[f]}</span>
          <div class="lbody">${renderChord(chord, f, { playable: true })}</div>
        </div>`).join('')}
    </div>
    <div class="learn-context">${context}</div>`;
  if (S.settings.sound) playChord(chordVoicing(chord));
  scheduleLearn();
}

function revealLearnStep() {
  const L = S.learn;
  L.step++;
  document.querySelector(`.lslot[data-slot="${L.step}"]`)?.classList.add('shown');
  if (L.step >= L.order.length - 1) document.querySelector('.learn-context')?.classList.add('shown');
}

function scheduleLearn() {
  const L = S.learn;
  clearTimeout(L.timer);
  if (L.paused) return;
  const last = L.step >= L.order.length - 1;
  // Hold the fully revealed chord a little longer before moving on.
  const ms = learnSpeed() * 1000 * (last ? 1.6 : 1);
  L.timer = setTimeout(() => {
    if (S.learn !== L || S.view !== 'learn') return;
    if (last) moveLearn(1);
    else { revealLearnStep(); scheduleLearn(); }
  }, ms);
}

function moveLearn(dir) {
  const L = S.learn;
  const n = L.group.items.length;
  L.idx += dir;
  if (L.idx >= n) { L.idx = 0; newLearnPass(); }
  if (L.idx < 0) L.idx = n - 1;
  showLearnChord();
}

function toggleLearnPause() {
  const L = S.learn;
  L.paused = !L.paused;
  document.getElementById('pause-btn').textContent = L.paused ? '▶ Play' : '⏸ Pause';
  if (L.paused) {
    clearTimeout(L.timer);
  } else if (L.step >= L.order.length - 1) {
    moveLearn(1);
  } else {
    revealLearnStep();
    scheduleLearn();
  }
}

let speedSaveTimer = null;
document.addEventListener('input', (e) => {
  if (e.target.dataset.learn !== 'speed') return;
  S.settings.learnSpeed = Number(e.target.value);
  document.getElementById('speed-label').textContent = `${S.settings.learnSpeed}s per step`;
  clearTimeout(speedSaveTimer);
  speedSaveTimer = setTimeout(() => saveSettings({ learnSpeed: S.settings.learnSpeed }), 400);
  if (S.learn) scheduleLearn();
});

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

async function goHome() {
  stopLearn();
  S.session = null;
  try { await loadProgress(); } catch (e) { toast(e.message); }
  renderHome();
  window.scrollTo(0, 0);
}

// Clicking a key on a playable keyboard plays that note.
document.addEventListener('pointerdown', (e) => {
  const key = e.target.closest('.piano.playable [data-k]');
  if (!key) return;
  playNote(Number(key.dataset.k));
  key.classList.add('pressed');
  setTimeout(() => key.classList.remove('pressed'), 180);
});

document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const action = el.dataset.action;
  if (el.tagName === 'A') e.preventDefault();
  switch (action) {
    case 'home': return goHome();
    case 'smart': {
      const pickd = chooseSmartGroup(S.groups, S.progress, S.settings.transpose);
      if (pickd) startSession(pickd.group, true);
      return;
    }
    case 'start': stopLearn(); return startSession(groupById(el.dataset.group), !!el.dataset.smart);
    case 'learn': return startLearn(el.dataset.group);
    case 'learn-prev': return moveLearn(-1);
    case 'learn-next': return moveLearn(1);
    case 'learn-pause': return toggleLearnPause();
    case 'answer': return answer(Number(el.dataset.idx));
    case 'next': S.session.i++; return nextQuestion();
    case 'play': return playChord(chordVoicing(S.view === 'learn' ? S.learn.chord : S.session.q.chord));
    case 'play-picked': return playChord(chordVoicing(S.session.q.options[S.session.choice]));
    case 'export': return exportProgress();
    case 'import': return pickImportFile();
    case 'reset-all':
      if (!confirm('Delete ALL progress? This cannot be undone.')) return;
      await storage.resetProgress();
      return goHome();
    case 'reset-group':
      if (!confirm('Delete all progress for this group?')) return;
      await storage.resetProgress(el.dataset.group);
      return goHome();
    default:
  }
});

document.addEventListener('change', async (e) => {
  const el = e.target;
  if (el.dataset.learn === 'group') {
    startLearn(el.value);
  } else if (el.dataset.learn === 'first') {
    saveSettings({ learnFirst: el.value });
    showLearnChord();
  } else if (el.dataset.learn === 'transpose') {
    saveSettings({ transpose: el.checked });
    newLearnPass();
    showLearnChord();
  } else if (el.dataset.setting) {
    const key = el.dataset.setting;
    const value = el.type === 'checkbox' ? el.checked : Number(el.value);
    await saveSettings({ [key]: value });
    renderHome();
  } else if (el.dataset.format) {
    const set = new Set(S.settings.formats);
    if (el.checked) set.add(el.dataset.format); else set.delete(el.dataset.format);
    if (set.size < 2) {
      el.checked = true;
      toast('Keep at least two formats so there is something to match.');
      return;
    }
    await saveSettings({ formats: FORMATS.filter((f) => set.has(f)) });
    renderHome();
  }
});

document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (S.view === 'learn') {
    if (e.key === 'Escape') return goHome();
    if (e.target.matches('input, select')) return; // let the slider/selects use their keys
    if (e.key === ' ') { e.preventDefault(); toggleLearnPause(); }
    else if (e.key === 'ArrowRight') moveLearn(1);
    else if (e.key === 'ArrowLeft') moveLearn(-1);
    else if (/^[pPhH]$/.test(e.key)) playChord(chordVoicing(S.learn.chord));
    return;
  }
  if (S.view !== 'quiz') return;
  const s = S.session;
  if (s.choice === null && /^[1-4]$/.test(e.key)) {
    answer(Number(e.key) - 1);
  } else if (s.choice !== null && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    s.i++;
    nextQuestion();
  } else if (/^[pPhH]$/.test(e.key)) {
    playChord(chordVoicing(s.q.chord));
  } else if (e.key === 'Escape') {
    goHome();
  }
});

// ---------------------------------------------------------------------------

(async function init() {
  try {
    await loadProgress();
    renderHome();
  } catch (e) {
    app.innerHTML = `<div class="panel warn"><h2>Can't open your saved progress</h2>
      <p>Chord Learner needs browser storage. Check that it isn't blocked for this site, then reload.</p>
      <p class="muted small">${e.message}</p></div>`;
  }
})();
