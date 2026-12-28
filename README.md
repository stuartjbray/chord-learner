# Chord Learner

A small web app for learning chords by matching them across three forms:

- **Piano keys**: a two-octave keyboard with the chord highlighted (the bass note is darker)
- **Note names**: e.g. `B D G` (listed from the bass up)
- **Chord name**: e.g. `G/B`

Each question shows the chord in one form and offers four options in another. After you answer, all three forms are shown together and the chord is played.

## Running it

It is a static site: everything in `static/` runs in the browser, with no backend and nothing to build.

To run it locally you need any static web server, because browsers won't load ES modules from `file://`. A small one is included (Python 3.9+, standard library only):

```
python server.py
```

This opens http://127.0.0.1:8000. On Windows you can also double-click `start.bat`.
Options: `--port 9000`, `--no-browser`. Progress belongs to the exact address, so a different port starts empty.

## Putting it online

Upload the **contents** of `static/` to any static host (S3, GitHub Pages, Netlify, Cloudflare Pages). All paths are relative, so a subfolder works too. For S3:

```
aws s3 sync static/ s3://YOUR-BUCKET/ --delete
```

`--delete` removes anything else in the bucket, so use a dedicated one. Enable static website hosting with `index.html` as the index document and allow public reads, or put CloudFront in front for HTTPS. If the page stays on "Loading…", check that the `.js` files have the content type `text/javascript`; uploads from Windows sometimes set `text/plain`.

## Features

- **27 chord groups** in three levels, from I–IV–V in C up to secondary dominants, borrowed chords and inversions (see `static/js/bank.js`).
- **Transpose mode**: each question uses a random key, with correct diatonic spelling (e.g. E♯dim in F♯ major). Progress is tracked separately for transposed and untransposed practice.
- **Progress saved in the browser** (IndexedDB): every answer is stored, so you can stop and pick up later. Each browser has its own progress, and clearing site data deletes it.
- **Export / import** (bottom of the home page): save progress to a JSON file for backup or to move devices. Importing merges: existing answers are kept, duplicates are ignored, and settings already changed in that browser win.
- **Mastery**: a group is mastered at 90% or better over your last 20 answers. Mastered groups are skipped by smart practice and can be hidden.
- **Needs work**: a group is flagged when you score under 70% over your recent answers (6 or more).
- **Smart practice** picks your weakest struggling group first, then groups in progress, then the next new group.
- **Adaptive questions**: chords you get wrong come up more often, and a chord you miss comes back a few questions later in the same session.
- **Learning-style stats**: accuracy for each pairing (keys → name, notes → keys and so on), so you can see which form you find hardest.
- **Sound**: each chord plays when the question appears. The 🔊 Hear button replays it, and clicking a key on the keyboard plays that single note.
- **Learning mode**: no questions. Each chord is revealed one format at a time (for example, name, then keys, then notes) before moving on to the next chord. At the top you can pick the group, set the speed (0.5–5 s per step), choose which format comes first, and turn transposing on or off. Shortcuts: `Space` pause, `←`/`→` previous/next, `H` hear.
- **Keyboard shortcuts**: `1`–`4` to answer, `Enter`/`Space` for next, `H` (or `P`) to hear the chord, `Esc` to quit.

## Adding groups

Add an entry to `BANK` in `static/js/bank.js`:

```js
{
  id: 'e-primary', level: 1, key: 'E', mode: 'major',
  title: 'I – IV – V in E major',
  desc: 'Four sharps.',
  chords: 'E A B', rn: 'I IV V',   // rn is optional
}
```

Supported chord suffixes: (major), `m`, `dim`, `aug`, `sus2`, `sus4`, `7`, `maj7`, `m7`, `m7b5`, `dim7`. Add `/bass` for an inversion, e.g. `C/E`.

## Layout

```
server.py            optional local static file server
static/index.html
static/css/style.css
static/js/theory.js  note spelling, chord building, transposition
static/js/bank.js    the question bank
static/js/quiz.js    question and distractor generation, mastery logic
static/js/piano.js   keyboard SVG + Web Audio playback
static/js/storage.js progress storage, export / import
static/js/app.js     UI
```
