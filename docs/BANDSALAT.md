# 🎶 Bandsalat — design notes

A jam session: every phone is an instrument, the TV is the sound system, everybody plays one
song together. No winner, no skill needed, 1+ phones, latecomers join at any time.

![Bandsalat](screenshots/bandsalat.png)

This file is the contract between the modules. If you change a shape or a rule here,
change it in the code and in the tests too.

## Why it sounds like music

Two things break a game like this, and the design is built around them.

**Delay.** Finger → Wi-Fi → TV → speakers: the sound comes audibly after the tap. So the TV
keeps a bar clock and puts every note on the nearest grid line (sixteenths by default,
eighths or off in the settings). A tap is assumed to have happened `COMP` (40 ms) before it
arrives. If the nearest line is still ahead, the note waits for it; if it is already over,
the note plays at once. Who taps roughly in time sounds exactly in time, and nobody waits
longer than half a step.

**Wrong notes.** The style fixes a five-note scale and a round of chords, one per bar (four in
the built-in styles, 1 to 8 in a style from a template pack). The keyboard only has notes of the
scale. Bass and the Baukasten's chord-tone tracks follow the current chord by themselves. There
is no wrong note to hit.

**Different speeds.** Templates (Vorlagen) are notes, not recordings: they always play at the
band's tempo, in its key, with the synth's sounds. Two of them can never drift apart.

## Files

| File | Loaded by | Owns |
|---|---|---|
| `public/core/sfx.js` | screen | `sfx.audio()` hands out the shared AudioContext and master, so 🔊 and the autoplay unlock apply here too |
| `public/games/bandsalat/meta.js` | screen + controller | key, label, settings (style, grid, backing) |
| `public/games/bandsalat/music.js` | screen (+ Node tests) | styles, scales, chords, the bar clock, the grid, loops, the Baukasten's tracks, the song lane, finale → `window.BandMusic` |
| `public/games/bandsalat/vorlagen.js` | screen (+ Node tests) | template files: JSON packs, MIDI files, the built-in pack, song files → `window.BandVorlagen` |
| `public/games/bandsalat/vorlagen/` | server | the template folder; `LIESMICH.md` there is the file format for people (keep it in sync with `vorlagen.js`). `trance.json` ships with the game; `songs/` (saved songs) and `lokal/` (packs that stay on this computer) are git-ignored |
| `public/games/bandsalat/synth.js` | screen | every sound from oscillators and noise, hall, echo, pumping, compressor, voice limit → `window.BandSynth` |
| `public/games/bandsalat/screen.js` | screen | glue: phone protocol, the clock in `render()`, the stage, loading the packs, song saving, the Mitschnitt |
| `public/games/bandsalat/controller.js` | controller | instrument picker, pads, the Baukasten (four tracks, template list), looper, host box |
| `bandsalat-store.js` | server.js | the template folder's list and files, saving songs and Mitschnitte (only with the screen's secret), recordings as downloads |
| `public/dev-bandsalat.html` | — | TV harness with a bot band; `?phone=keys` adds the real phone UI on the same page (`?phone=seq&tab=mel` for the Baukasten) |
| `test-bandsalat.js` | Node | rule tests against `music.js` |
| `test-bandsalat-vorlagen.js` | Node | packs, step strings, styles from packs, song files, MIDI import, every pack in the folder |
| `test-bandsalat-store.js` | Node + server.js | the folder list, path checks, the secret, saving and downloading |
| `test-bandsalat-flow.js` | Node/JSDOM | shell + phones end to end with a fake AudioContext, fake server and fake MediaRecorder |

`music.js` has no DOM and no sound. Time comes in from outside in seconds, so the tests run
a whole song in a loop. The band's clock is `performance.now()`; `screen.js` converts each
note's time to AudioContext time when it hands it to the synth.

## Time

- A **step** is a sixteenth, 16 steps are a bar, one chord per bar, the chords go round (every 4 bars in the built-in styles).
- `band.advance(t, ahead)` is called every frame. It returns the notes of loops, patterns
  and backing that fall due within the next `ahead` seconds (120 ms), so the synth can
  schedule them sample-exactly. Live notes come from `band.noteOn()` in `onMessage`, not
  from the frame loop.
- Styles can swing: odd steps come `swing` × one step late.
- A tempo change re-anchors the clock, the step count does not jump.
- If more than four bars pass between two frames (the tab slept), the gap is skipped.

## Instruments

| Key | Phone | Notes |
|---|---|---|
| `drums` | 6 pads | one-shots: kick, snare, hat, open hat, tom, crash |
| `keys` | 10 keys (two rows upright, one row sideways), 5 sounds, octave ±1 | held notes; sliding plays the keys passed; the current chord's keys are lit |
| `bass` | 4 pads: root, fifth, octave, spice | held; `n` is a role (0 root, 1 third, 2 fifth, 3 spice, 4 octave), the pitch comes from the chord at that step |
| `perc` | shaker (wipe), tambourine, cowbell, clap | one-shots; wiping sends a hit every 26 px |
| `seq` | the Baukasten: four tracks (Beat, Bass, Akkorde, Melodie), each a grid of rows × 16 steps per bar | see below |

Several players may take the same instrument, and everybody can change at any time.
Held notes end with the finger, when the instrument changes, when the phone leaves, and
after 8 s at the latest.

## Loops and patterns

- **Looper** (all instruments but `seq`): ⏺ arms a recording. It starts at the next bar
  line that is at least 2 steps away and lasts 1, 2 or 4 bars. Afterwards it plays on by
  itself; the player plays over it or changes the instrument. At most 3 loops per player;
  a tap on a loop's chip deletes it. A note a hair early for the "one" counts as the "one".
  A recording with no notes is dropped.
- **Tracks** (the Baukasten): they play as soon as a cell is on, whatever instrument the
  player holds.
- Who leaves takes their loops and tracks along. The host's 🧹 clears everybody's, and the song.

## The Baukasten

Every player has four tracks: `beat`, `bass`, `akk` (chords), `mel` (melody). Each is
1, 2, 4 or 8 bars long, a longer track repeats the bars it had when it grows and is cut when
it shrinks. A cell holds a note's length in steps (0 = off); a new note cuts a longer one of
the same row that still sounds there. Accents (from templates) play 25 % louder. `hold`: every
note lasts up to the next note of the track (pads).

| Mode | Rows (top to bottom) | Pitch |
|---|---|---|
| `drum` (beat only) | crash, openhat, hat, clap, snare, kick | — |
| `role` (default for bass and akk) | okt, wuerze, quinte, terz, grund: the tones of the bar's chord | bass: `bassMidi` (root below 41); akk: root in 52–63; mel: root in 64–75 |
| `scale` (default for mel) | degrees 8…1 (or 15…1): the seven-note scale of the key (natural minor / major, or the pack style's `tonleiter`: harmonic, dorian, phrygian, mixolydian) | degree 1 in 28–39 (bass), 52–63 (akk), 64–75 (mel) |
| `chroma` | semitones 12…0 (or 24…0) above the key note: any note, for parts written off a real song (MIDI imports use it) | semitone 0 where scale degree 1 sits |

Plus `oct` (−2…2 octaves), `vel` (0.2…1), the sound (`SPUR_SOUNDS`) and the template's name
(cleared when the player edits the track). Switching the mode empties the track; the phone's mode
chip goes round role → scale → chroma.

Chords have a quality (`ch(name, root, q)`): major, minor (`q` 1), diminished (`'dim'`: third 3,
fifth 6, spice 9), half-diminished (`'half'`: spice 10) or augmented (`'aug'`: fifth 8). Built-in
styles use major and minor only; packs may write `Hdim`, `Hm7b5`, `Caug`.

## Templates (Vorlagen)

The screen asks `GET /api/bandsalat/vorlagen` for the files in the template folder at every
game start and parses them (`vorlagen.js`): JSON packs (format: `vorlagen/LIESMICH.md`) and
MIDI files (one template per track, General MIDI drums on channel 10 → beat, otherwise bass
below MIDI 48, chords when notes start together, else melody; tempo and key from the file or
guessed with Krumhansl profiles, chords guessed per bar from the diatonic triads; tracks longer
than 8 bars become several templates, duplicates dropped). The built-in pack `BUILTIN` is always
first, so the game works without the server. A pack may bring a style (`stil`); such styles are
registered with `addStyle` under `pack:<file>` / `midi:<file>` and offered in the host's 🎨 list.
A pack's `sets` load all four tracks of a player at once. Broken files are skipped with a
`console.warn`; parse problems of single templates are collected in `pack.errors`.

## Song merken

💾 on the host's phone: the screen turns `band.exportSong()` into a song file (`songFile`): a pack
whose templates are every non-empty track (named "player · template") plus a `song` section
(tempo, grid, backing, which templates play and whose they were, the loops). It is posted to
`POST /api/bandsalat/song` and lands in `vorlagen/songs/<name>.json`. If the server refuses, the
TV downloads the file instead.

📂 loads a song: its style and tempo, and its tracks and loops in a lane of their own (owner
`SONG` = −1), drawn on top of the stage. That lane stays when people leave; 🧹 and ⏹ end it. The
song's tracks are also templates in the list; a player who loads one of them takes that part
over and the lane mutes it.

## Mitschnitt

As soon as the synth exists, a `MediaRecorder` records the synth's output (`synth.out`, after
the compressor) in 1-second chunks: `audio/mp4` (AAC) where the browser can, else WebM/Opus.
The host's ⏺ saves what is there so far (all chunks so far are one valid file), automatically
again after the finale's applause, and once more when the host aborts a game that was played for
more than 20 s. The file goes to `POST /api/bandsalat/mitschnitt` → `mitschnitte/<name>.<ext>` in
the repository (git-ignored); every phone then gets a download link. The same session keeps its
file name, so each save replaces the last. Without the server the TV downloads it. After 90
minutes the recording stops.

## Phone protocol

Phone → screen:

| Message | Meaning |
|---|---|
| `bsHello` | the phone entered the game (or reloaded): answer with `bsYou` and `bsBar` |
| `bsPick {inst}` | take an instrument, `null` goes back to the picker |
| `bsOn {n}` / `bsOff {n}` | pad down / up (`bsOff` only for held instruments) |
| `bsSet {sound, oct, len}` | keyboard sound, octave, loop length in bars |
| `bsRec` | arm a recording; again: cancel |
| `bsDel {id}` | delete one of my loops |
| `bsCell {k, r, s, on}` | Baukasten: track `beat`/`bass`/`akk`/`mel`, row, step (0 … 16·bars−1), `on` 0/1 (or a length) |
| `bsSpurClear {k}`, `bsBars {k, n}`, `bsSound {k, s}`, `bsHold {k, on}`, `bsOct {k, d}`, `bsMode {k, m}` | track tools: empty, 1/2/4/8 bars, sound, hold, octave ±1, `role`/`scale` |
| `bsVorlagen {k}` | the template list for track k (answer: `bsList`) |
| `bsLoad {k, p, i}`, `bsLoadSet {p, j}` | load template i (or set j) of pack p |
| `bsTempo {d}`, `bsClear`, `bsFinale`, `bsAgain` | host only: ±4 BPM, clear all loops, tracks and the song, end on the next bar line, encore (keeps instruments, tracks and the song) |
| `bsStyles`, `bsStyle {key}` | host only: the list of styles (answer: `bsStyleList`), switch |
| `bsSave {name}`, `bsSongs`, `bsSongLoad {p}`, `bsSongOff` | host only: save the song, list saved songs (`bsSongList`), load one, stop it |
| `bsTake` | host only: save the Mitschnitt now |

Screen → phone:

| Message | Meaning |
|---|---|
| `bsYou {inst, sound, oct, len, loops, rec, spuren, full, flash, notes, host, over, style, styleKey, bpm, song, take}` | everything about this player; sent after each change that concerns them. `rec: {on, inMs, lenMs}`, `flash: 'loop' \| 'empty'` once after a recording. `spuren: {beat, bass, akk, mel}`, each `{mode, rows, bars, sound, hold, oct, name, lab, on: [[r, s, len, acc?]]}`. `song`: the name of the song in the lane. `take: {on, sec, url, saving}` (the Mitschnitt; `url` once saved) |
| `bsBar {bar, abs, chord, next, hi, bpm, stepMs, pos}` | at every bar line (and on hello and tempo changes). The phone counts beats and the playhead from it (`abs`: bars since the start, for the page of a longer track); `hi` are the keyboard keys of the chord |
| `bsList {k, packs: [{p, name, song, style, items: [[i, name, bars]], sets: [[j, name]]}]}` | the template list for track k |
| `bsStyleList {list: [[key, label]], cur}`, `bsSongList {list: [[p, name]]}` | for the host |
| `bsNote {text}` | a line for the host (song saved, nothing to save, …) |

The phone makes no sound. It only says which pad went down; pitch and time are the TV's.

## Sound

`synth.js` builds every voice per note: one-shots for drums and percussion; keyboard and
bass as sources → envelope → gate, where the gate closes on "finger up". Tonal voices go
through a `duck` gain (it dips under each kick when the style pumps) and, when the style has a
`hall`, send into a generated reverb and a dotted-eighth echo. The Baukasten adds supersaw,
pluck, pad, lead, sub, rollbass and acid; the `trance` kit has a long punchy kick and a bigger
clap; the `dnb` kit a short punchy kick and a cracking snare; `reese` (two drifting saws) and
`growl` (distorted saw and square through a resonant filter that wobbles in sixteenths) are bass
sounds for drum'n'bass. `setStyle({kit, bass, pump, hall, bpm})` switches all of that mid-song. Everything runs
through one compressor and a trim gain into the shell's master. The levels were measured
with an `OfflineAudioContext`: a single voice peaks at about 0.2–0.5, a full band with
everything at once at about 0.7, so nothing clips. At most 20 held notes sound at a time;
the oldest makes room.

Without a click or key press on the TV page the browser keeps audio locked. The stage says
so in a red bar, because a silent music game looks broken.

## Tunables

`music.js` (top): `COMP`, `MAX_LOOPS`, `REC_GAP`, tempo limits, the styles (tempo, swing,
key, scale, chords, kit, bass, backing beat) and the presets.
`synth.js` (top): `MAX_HELD`, `HOLD_MAX`, `TRIM`, the drum kits and bass characters.

## Not in version 1

Guitar to strum, a theremin pad, a solo spotlight, verse/chorus, a "play it back" mode with
points, shaking the phone and recording your own sounds (both need https, so they would only
work online, not on the home Wi-Fi), audio samples (templates are notes on purpose: no tempo
mismatch), editing note lengths on the phone (templates bring them), riser/FX sounds. Online viewers (Mitschauen) get
no sound at all: the mirror carries pictures only.
