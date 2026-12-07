// The bank of chord groups.
//   key/mode : home key, used as the reference point when transposing
//   chords   : space-separated chord symbols (as written in the home key)
//   rn       : optional Roman numerals, one per chord. Groups with numerals are
//              "keyed": transposition keeps proper diatonic spelling.

export const LEVELS = [
  { id: 1, name: 'Beginner', blurb: 'Primary chords in friendly keys.' },
  { id: 2, name: 'Intermediate', blurb: 'Full keys, black-key chords, sus chords and inversions.' },
  { id: 3, name: 'Advanced', blurb: 'Sevenths, jazz progressions and chromatic harmony.' },
];

export const BANK = [
  // ---------------------------------------------------------------- Beginner
  {
    id: 'c-primary', level: 1, key: 'C', mode: 'major',
    title: 'I – IV – V in C major',
    desc: 'The three primary chords: the backbone of countless songs.',
    chords: 'C F G', rn: 'I IV V',
  },
  {
    id: 'g-primary', level: 1, key: 'G', mode: 'major',
    title: 'I – IV – V in G major',
    desc: 'Primary chords in G. Watch for the F♯ in D major.',
    chords: 'G C D', rn: 'I IV V',
  },
  {
    id: 'f-primary', level: 1, key: 'F', mode: 'major',
    title: 'I – IV – V in F major',
    desc: 'Primary chords in F. B♭ is your first black-key root.',
    chords: 'F Bb C', rn: 'I IV V',
  },
  {
    id: 'd-primary', level: 1, key: 'D', mode: 'major',
    title: 'I – IV – V in D major',
    desc: 'Primary chords in D: two sharps to find.',
    chords: 'D G A', rn: 'I IV V',
  },
  {
    id: 'c-pop', level: 1, key: 'C', mode: 'major',
    title: 'Pop progression in C (I – V – vi – IV)',
    desc: 'The "four chord song" progression.',
    chords: 'C G Am F', rn: 'I V vi IV',
  },
  {
    id: 'g-doowop', level: 1, key: 'G', mode: 'major',
    title: '50s progression in G (I – vi – IV – V)',
    desc: 'The classic doo-wop changes.',
    chords: 'G Em C D', rn: 'I vi IV V',
  },
  {
    id: 'am-primary', level: 1, key: 'A', mode: 'minor',
    title: 'i – iv – v in A minor',
    desc: 'Primary chords of the natural minor.',
    chords: 'Am Dm Em', rn: 'i iv v',
  },
  {
    id: 'white-major', level: 1, key: 'C', mode: 'major',
    title: 'Major triads on white keys',
    desc: 'Every major chord whose root is a white key.',
    chords: 'C D E F G A B',
  },
  {
    id: 'white-minor', level: 1, key: 'C', mode: 'major',
    title: 'Minor triads on white keys',
    desc: 'Every minor chord whose root is a white key.',
    chords: 'Cm Dm Em Fm Gm Am Bm',
  },

  // ------------------------------------------------------------ Intermediate
  {
    id: 'c-diatonic', level: 2, key: 'C', mode: 'major',
    title: 'All diatonic triads in C major',
    desc: 'Seven chords, one built on each degree of the scale.',
    chords: 'C Dm Em F G Am Bdim', rn: 'I ii iii IV V vi vii°',
  },
  {
    id: 'g-diatonic', level: 2, key: 'G', mode: 'major',
    title: 'All diatonic triads in G major',
    desc: 'The seven chords of G major.',
    chords: 'G Am Bm C D Em F#dim', rn: 'I ii iii IV V vi vii°',
  },
  {
    id: 'f-diatonic', level: 2, key: 'F', mode: 'major',
    title: 'All diatonic triads in F major',
    desc: 'The seven chords of F major.',
    chords: 'F Gm Am Bb C Dm Edim', rn: 'I ii iii IV V vi vii°',
  },
  {
    id: 'am-harmonic', level: 2, key: 'A', mode: 'minor',
    title: 'Harmonic minor in A (i – iv – V – V7)',
    desc: 'The raised 7th (G♯) turns v into a major V.',
    chords: 'Am Dm E E7', rn: 'i iv V V7',
  },
  {
    id: 'black-major', level: 2, key: 'C', mode: 'major',
    title: 'Major triads on black keys',
    desc: 'Major chords rooted on the black keys.',
    chords: 'Db Eb F# Ab Bb',
  },
  {
    id: 'black-minor', level: 2, key: 'C', mode: 'major',
    title: 'Minor triads on black keys',
    desc: 'Minor chords rooted on the black keys.',
    chords: 'C#m Ebm F#m G#m Bbm',
  },
  {
    id: 'sus', level: 2, key: 'C', mode: 'major',
    title: 'Suspended chords',
    desc: 'sus2 and sus4: the third is replaced by a 2nd or 4th.',
    chords: 'Csus2 Csus4 Dsus2 Dsus4 Esus4 Fsus2 Gsus4 Asus2',
  },
  {
    id: 'c-inversions', level: 2, key: 'C', mode: 'major',
    title: 'Inversions of C, F and G',
    desc: 'Root position, 1st and 2nd inversion: same notes, different bass.',
    chords: 'C C/E C/G F F/A F/C G G/B G/D',
    rn: 'I I6 I64 IV IV6 IV64 V V6 V64',
  },
  {
    id: 'c-251', level: 2, key: 'C', mode: 'major',
    title: 'ii – V – I in C (with 7ths)',
    desc: 'The most important progression in jazz.',
    chords: 'Dm7 G7 Cmaj7', rn: 'ii7 V7 Imaj7',
  },

  // ---------------------------------------------------------------- Advanced
  {
    id: 'dom7', level: 3, key: 'C', mode: 'major',
    title: 'Dominant 7th chords',
    desc: 'Major triad plus a minor 7th.',
    chords: 'C7 D7 E7 F7 G7 A7 Bb7 B7',
  },
  {
    id: 'c-sevenths', level: 3, key: 'C', mode: 'major',
    title: 'Diatonic 7th chords in C major',
    desc: 'Stack one more third on every scale degree.',
    chords: 'Cmaj7 Dm7 Em7 Fmaj7 G7 Am7 Bm7b5',
    rn: 'Imaj7 ii7 iii7 IVmaj7 V7 vi7 viiø7',
  },
  {
    id: 'am-251', level: 3, key: 'A', mode: 'minor',
    title: 'Minor ii – V – i in A minor',
    desc: 'Half-diminished ii, dominant V, minor tonic.',
    chords: 'Bm7b5 E7 Am Am7', rn: 'iiø7 V7 i i7',
  },
  {
    id: 'bb-jazz', level: 3, key: 'Bb', mode: 'major',
    title: 'Jazz ii – V – I – vi in B♭',
    desc: 'A turnaround in a horn-friendly key.',
    chords: 'Cm7 F7 Bbmaj7 Gm7', rn: 'ii7 V7 Imaj7 vi7',
  },
  {
    id: 'c-secondary', level: 3, key: 'C', mode: 'major',
    title: 'Secondary dominants in C',
    desc: 'Borrowed V7 chords that point at ii, V and vi.',
    chords: 'C A7 Dm D7 G E7 Am', rn: 'I V7/ii ii V7/V V V7/vi vi',
  },
  {
    id: 'c-borrowed', level: 3, key: 'C', mode: 'major',
    title: 'Borrowed chords in C (modal mixture)',
    desc: 'Chords borrowed from C minor for darker colours.',
    chords: 'C F Fm Ab Bb Eb', rn: 'I IV iv ♭VI ♭VII ♭III',
  },
  {
    id: 'dim-aug', level: 3, key: 'C', mode: 'major',
    title: 'Diminished and augmented triads',
    desc: 'Two flattened or one raised note away from familiar shapes.',
    chords: 'Cdim Ddim Bdim F#dim Caug Ebaug Faug Gaug',
  },
  {
    id: 'half-dim', level: 3, key: 'C', mode: 'major',
    title: 'Half-diminished and diminished 7ths',
    desc: 'm7♭5 versus dim7: one semitone apart at the top.',
    chords: 'Bm7b5 Bdim7 Em7b5 C#dim7 F#m7b5 G#dim7 Dm7b5',
  },
  {
    id: 'am-inversions', level: 3, key: 'A', mode: 'minor',
    title: 'Inversions of minor chords',
    desc: 'i, iv and v of A minor in every position.',
    chords: 'Am Am/C Am/E Dm Dm/F Dm/A Em Em/G Em/B',
    rn: 'i i6 i64 iv iv6 iv64 v v6 v64',
  },
];
