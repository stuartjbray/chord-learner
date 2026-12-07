// Piano keyboard SVG rendering and simple Web Audio chord playback.

const WHITE_PCS = [0, 2, 4, 5, 7, 9, 11];
const BLACK_AFTER_WHITE = { 1: 0, 3: 1, 6: 3, 8: 4, 10: 5 }; // black pc -> white index it sits after

/**
 * Two-octave keyboard starting at C with the given key offsets (0..23) highlighted.
 * The lowest highlighted key (the bass) gets a slightly different colour.
 */
export function pianoSVG(offsets, { compact = false, playable = false } = {}) {
  const octaves = 2;
  const ww = 24, wh = compact ? 92 : 110, bw = 15, bh = compact ? 56 : 68;
  const width = ww * 7 * octaves;
  const on = new Set(offsets);
  const bass = Math.min(...offsets);
  const cls = (k) => (on.has(k) ? (k === bass ? ' on bass' : ' on') : '');

  let whites = '', blacks = '';
  for (let o = 0; o < octaves; o++) {
    WHITE_PCS.forEach((pc, i) => {
      const k = o * 12 + pc;
      const x = (o * 7 + i) * ww;
      whites += `<rect class="wk${cls(k)}" data-k="${k}" x="${x + 0.5}" y="0.5" width="${ww - 1}" height="${wh}" rx="3"/>`;
    });
    for (const [pc, wi] of Object.entries(BLACK_AFTER_WHITE)) {
      const k = o * 12 + Number(pc);
      const x = (o * 7 + wi + 1) * ww - bw / 2;
      blacks += `<rect class="bk${cls(k)}" data-k="${k}" x="${x}" y="0.5" width="${bw}" height="${bh}" rx="2"/>`;
    }
  }
  // Mark middle C (left C of the 2nd octave) with a small dot as an orientation aid.
  const dot = `<circle class="cdot" cx="${7 * ww + ww / 2}" cy="${wh - 9}" r="2.5"/>`;
  return `<svg class="piano${compact ? ' compact' : ''}${playable ? ' playable' : ''}" viewBox="0 0 ${width + 1} ${wh + 1}" role="img" aria-label="Piano keyboard">${whites}${dot}${blacks}</svg>`;
}

// ---------------------------------------------------------------------------
// Audio
// ---------------------------------------------------------------------------

let ctx = null;

function audio() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

const freq = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

/** Play a single key (0 = C3). */
export function playNote(offset) {
  playChord([offset], { strum: 0, duration: 1.2 });
}

/** Play keyboard offsets (0 = C3) as a gently strummed chord. */
export function playChord(offsets, { strum = 0.035, duration = 1.8 } = {}) {
  const ac = audio();
  const now = ac.currentTime + 0.02;
  const master = ac.createGain();
  master.gain.value = 0.22 / Math.sqrt(offsets.length);
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 2400;
  master.connect(filter).connect(ac.destination);

  offsets.forEach((off, i) => {
    const t = now + i * strum;
    const f = freq(48 + off);
    for (const [type, mult, level] of [['triangle', 1, 1], ['sine', 2, 0.25]]) {
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = type;
      osc.frequency.value = f * mult;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(level, t + 0.012);
      g.gain.exponentialRampToValueAtTime(level * 0.35, t + 0.4);
      g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      osc.connect(g).connect(master);
      osc.start(t);
      osc.stop(t + duration + 0.05);
    }
  });
}
