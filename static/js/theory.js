// Music theory helpers: note spelling, chord construction, transposition.
// Notes are {letter: 0..6 (C..B), acc: -2..2}. Chords are {root, q, inv}.

export const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];
const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

const mod = (n, m) => ((n % m) + m) % m;

// Intervals are [letter steps above root, semitones above root].
export const QUALITIES = {
  maj:   { suffix: '',     label: 'major',            iv: [[0, 0], [2, 4], [4, 7]] },
  min:   { suffix: 'm',    label: 'minor',            iv: [[0, 0], [2, 3], [4, 7]] },
  dim:   { suffix: 'dim',  label: 'diminished',       iv: [[0, 0], [2, 3], [4, 6]] },
  aug:   { suffix: 'aug',  label: 'augmented',        iv: [[0, 0], [2, 4], [4, 8]] },
  sus2:  { suffix: 'sus2', label: 'suspended 2nd',    iv: [[0, 0], [1, 2], [4, 7]] },
  sus4:  { suffix: 'sus4', label: 'suspended 4th',    iv: [[0, 0], [3, 5], [4, 7]] },
  dom7:  { suffix: '7',    label: 'dominant 7th',     iv: [[0, 0], [2, 4], [4, 7], [6, 10]] },
  maj7:  { suffix: 'maj7', label: 'major 7th',        iv: [[0, 0], [2, 4], [4, 7], [6, 11]] },
  m7:    { suffix: 'm7',   label: 'minor 7th',        iv: [[0, 0], [2, 3], [4, 7], [6, 10]] },
  m7b5:  { suffix: 'm7b5', label: 'half-diminished',  iv: [[0, 0], [2, 3], [4, 6], [6, 10]] },
  dim7:  { suffix: 'dim7', label: 'diminished 7th',   iv: [[0, 0], [2, 3], [4, 6], [6, 9]] },
};

const SUFFIX_TO_Q = Object.fromEntries(Object.entries(QUALITIES).map(([q, d]) => [d.suffix, q]));

// Plausible "wrong but close" qualities for each quality (used for distractors).
export const NEAR_QUALITIES = {
  maj: ['min', 'sus4', 'aug', 'dom7'],
  min: ['maj', 'dim', 'm7'],
  dim: ['min', 'm7b5', 'dim7'],
  aug: ['maj', 'min'],
  sus2: ['sus4', 'maj', 'min'],
  sus4: ['sus2', 'maj', 'dom7'],
  dom7: ['maj7', 'maj', 'm7'],
  maj7: ['dom7', 'maj', 'm7'],
  m7: ['min', 'dom7', 'm7b5'],
  m7b5: ['m7', 'dim7', 'dim'],
  dim7: ['m7b5', 'dim', 'm7'],
};

// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------

export function parseNote(s) {
  const letter = LETTERS.indexOf(s[0].toUpperCase());
  if (letter < 0) throw new Error(`Bad note: ${s}`);
  let acc = 0;
  for (const ch of s.slice(1)) {
    if (ch === '#' || ch === '♯') acc++;
    else if (ch === 'b' || ch === '♭') acc--;
    else throw new Error(`Bad note: ${s}`);
  }
  return { letter, acc };
}

export const pcOf = (n) => mod(LETTER_PC[n.letter] + n.acc, 12);

export function noteName(n, pretty = true) {
  const acc = n.acc > 0 ? (pretty ? '♯' : '#').repeat(n.acc) : (pretty ? '♭' : 'b').repeat(-n.acc);
  return LETTERS[n.letter] + acc;
}

export function simpleSpelling(pc, preferFlat) {
  return parseNote((preferFlat ? FLAT_NAMES : SHARP_NAMES)[mod(pc, 12)]);
}

/**
 * Spell a root so the resulting chord has the fewest accidentals
 * (e.g. B♭ major rather than A♯ major). Ties go to preferFlat.
 */
export function bestRootSpelling(pc, q, preferFlat) {
  const cost = (root) =>
    QUALITIES[q].iv.reduce((sum, [steps, semis]) => sum + Math.abs(addInterval(root, steps, semis).acc), 0);
  const sharp = simpleSpelling(pc, false);
  const flat = simpleSpelling(pc, true);
  const cs = cost(sharp), cf = cost(flat);
  if (cs === cf) return preferFlat ? flat : sharp;
  return cs < cf ? sharp : flat;
}

/** Move a note up by an interval expressed as letter steps + semitones. */
export function addInterval(n, steps, semis) {
  const letter = mod(n.letter + steps, 7);
  const target = mod(pcOf(n) + semis, 12);
  const acc = mod(target - LETTER_PC[letter] + 6, 12) - 6;
  return { letter, acc };
}

/** Interval (letter steps, semitones) from note a up to note b. */
export function intervalBetween(a, b) {
  return { steps: mod(b.letter - a.letter, 7), semis: mod(pcOf(b) - pcOf(a), 12) };
}

const isAwkward = (n) => Math.abs(n.acc) > 1;

// ---------------------------------------------------------------------------
// Chords
// ---------------------------------------------------------------------------

/** Parse a symbol like "Bbm7", "C/E", "F#dim", "G7". */
export function parseChord(sym) {
  const m = /^([A-G])([#b]?)([^/]*)(?:\/([A-G][#b]?))?$/.exec(sym);
  if (!m) throw new Error(`Bad chord symbol: ${sym}`);
  const root = parseNote(m[1] + m[2]);
  const q = SUFFIX_TO_Q[m[3]];
  if (!q) throw new Error(`Unknown chord quality "${m[3]}" in ${sym}`);
  let inv = 0;
  if (m[4]) {
    const bass = parseNote(m[4]);
    const tones = rootPositionNotes({ root, q });
    inv = tones.findIndex((t) => t.letter === bass.letter && t.acc === bass.acc);
    if (inv <= 0) throw new Error(`Bass ${m[4]} is not an upper chord tone of ${sym}`);
  }
  return { root, q, inv };
}

function rootPositionNotes(chord) {
  return QUALITIES[chord.q].iv.map(([steps, semis]) => {
    const n = addInterval(chord.root, steps, semis);
    return isAwkward(n) ? simpleSpelling(pcOf(n), n.acc < 0) : n;
  });
}

/** Chord tones from the bass upward (inversion applied). */
export function chordNotes(chord) {
  const notes = rootPositionNotes(chord);
  return [...notes.slice(chord.inv), ...notes.slice(0, chord.inv)];
}

export function chordName(chord, pretty = true) {
  const base = noteName(chord.root, pretty) + QUALITIES[chord.q].suffix;
  if (!chord.inv) return base;
  return `${base}/${noteName(chordNotes(chord)[0], pretty)}`;
}

/** Keyboard offsets (0 = the C at the left of a 2-octave keyboard), ascending. */
export function chordVoicing(chord) {
  const pcs = chordNotes(chord).map(pcOf);
  const out = [pcs[0]];
  for (const pc of pcs.slice(1)) {
    let k = out[out.length - 1] + 1;
    while (mod(k, 12) !== pc) k++;
    out.push(k);
  }
  return out;
}

/** Short human description, e.g. "C major, 1st inversion". */
export function chordDescription(chord) {
  const inv = ['', ', 1st inversion', ', 2nd inversion', ', 3rd inversion'][chord.inv];
  return `${noteName(chord.root)} ${QUALITIES[chord.q].label}${inv}`;
}

export const sameChord = (a, b) =>
  a.q === b.q && a.inv === b.inv && a.root.letter === b.root.letter && a.root.acc === b.root.acc;

// ---------------------------------------------------------------------------
// Keys and transposition
// ---------------------------------------------------------------------------

export const MAJOR_KEYS = ['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'F', 'Bb', 'Eb', 'Ab', 'Db'];
export const MINOR_KEYS = ['A', 'E', 'B', 'F#', 'C#', 'D', 'G', 'C', 'F', 'Bb', 'Eb'];
const FLAT_MAJOR = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb']);
const FLAT_MINOR = new Set(['D', 'G', 'C', 'F', 'Bb', 'Eb']);

export function isFlatKey(tonic, mode) {
  const name = noteName(tonic, false);
  return (mode === 'minor' ? FLAT_MINOR : FLAT_MAJOR).has(name);
}

export function keyLabel(tonic, mode) {
  return `${noteName(tonic)} ${mode}`;
}

/**
 * Transpose a chord.
 * keyed=true keeps diatonic spelling (e.g. E#dim in F# major);
 * keyed=false re-spells roots with plain sharps/flats.
 */
export function transposeChord(chord, tr, keyed) {
  let root = addInterval(chord.root, tr.steps, tr.semis);
  if (!keyed || isAwkward(root)) root = bestRootSpelling(pcOf(root), chord.q, tr.flat);
  return { ...chord, root };
}
