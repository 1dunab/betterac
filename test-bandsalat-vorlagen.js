// Tests for Bandsalat's template files (public/games/bandsalat/vorlagen.js): packs as JSON, the step strings,
// styles from packs, saved songs (written and read back), MIDI files, and every pack in the template folder.
// No DOM, no sound.
const fs = require('fs'), path = require('path');
const M = require('./public/games/bandsalat/music.js');
const V = require('./public/games/bandsalat/vorlagen.js');

let checks = 0;
function fail(msg) { console.error('FEHLER: ' + msg); process.exitCode = 1; }
function ok(cond, msg) { checks++; if (!cond) fail(msg); }
function eq(a, b, msg) { checks++; if (a !== b) fail(msg + ' (expected ' + JSON.stringify(b) + ', got ' + JSON.stringify(a) + ')'); }
const on = (sp) => { const W = 16 * sp.bars, out = []; for (let r = 0; r < sp.rows; r++) for (let s = 0; s < W; s++) if (sp.cells[r * W + s]) out.push(r + ':' + s + ':' + sp.cells[r * W + s]); return out.join(' '); };

// ---- step strings ----
{
  const p = V.parseSteps('x==.X... |x-..');
  eq(p.n, 12, 'spaces and | are skipped');
  eq(JSON.stringify(p.notes), '[{"s":0,"len":3,"acc":false},{"s":4,"len":1,"acc":true},{"s":8,"len":2,"acc":false}]', 'x, X and = / - make notes with lengths and accents');
  ok(!p.bad, 'nothing odd');
  ok(V.parseSteps('.=x').bad && V.parseSteps('x?').bad, '= without a note and unknown characters are reported');
}

// ---- keys and chords ----
{
  const k = (s) => { const x = V.parseKey(s); return x ? x.pc + (x.minor ? 'm' : '') : null; };
  eq([k('a-moll'), k('A-Dur'), k('F#-moll'), k('Bb-dur'), k('Am'), k('C'), k('h moll'), k('e'), k('X-moll')].join(), '9m,9,6m,10,9m,0,11m,4m,', 'keys in German and short');
  const c = (s) => { const x = V.parseChord(s, 9); return x ? x.root + (x.minor ? 'm' : '') : null; };
  eq([c('Am'), c('F'), c('C'), c('G'), c('D♭'), c('Bbm'), c('Hm7'), c('Cmaj7'), c('?')].join(), '0m,8,3,10,4,1m,2m,3,', 'chords above A');
}

// ---- a pack ----
const SAMPLE = {
  bandsalat: 1, name: 'Probe',
  stil: { name: '🧪 Probe', tempo: 140, tonart: 'd-moll', akkorde: ['Dm', 'B♭', 'F', 'C'], kit: 'trance', bass: 'sub', pumpen: 0.4, hall: 0.8, swing: 0.5 },
  vorlagen: [
    { name: 'Beat', spur: 'beat', zeilen: { kick: 'x...', clap: '....x.......x...', hh: '..x.' } },
    { name: 'Bass', spur: 'bass', klang: 'rollbass', zeilen: { grund: '.xxx' } },
    { name: 'Pad', spur: 'akkorde', klang: 'pad', halten: true, lautstaerke: 0.5, zeilen: { grund: 'x===============', terz: 'X...............' } },
    { name: 'Lead', spur: 'melodie', klang: 'lead', takte: 2, oktave: -1, zeilen: { '1': 'x=======........|........x=======', '10': '........x.......|................' } },
    { name: 'Kaputt', spur: 'tuba', zeilen: { a: 'x' } },
    { name: 'Komisch', spur: 'beat', zeilen: { kick: 'x...', banjo: 'x...', snare: 'x?x.' } },
    { spur: 'bass', modus: 'leiter', zeilen: { '3': 'x...........' } }
  ],
  sets: [{ name: 'Alles', beat: 'Beat', bass: 'Bass', akkorde: 'Pad', melodie: 'Lead' }, { name: 'Leer', beat: 'Gibt es nicht' }]
};
{
  const p = V.parsePack(JSON.stringify(SAMPLE), 'games/bandsalat/vorlagen/probe.json');
  eq(p.name, 'Probe', 'the pack has its name');
  eq(p.items.map(i => i.kind + ':' + i.name).join(' '), 'beat:Beat bass:Bass akk:Pad mel:Lead beat:Komisch bass:Vorlage 7', 'six readable templates, the broken one is left out, a nameless one is numbered');
  ok(p.errors.some(e => /Kaputt/.test(e) && /spur/.test(e)), 'the broken one is reported: ' + p.errors[0]);
  ok(p.errors.some(e => /banjo/.test(e)) && p.errors.some(e => /„\?“/.test(e)), 'an unknown row and character are reported');
  ok(p.errors.some(e => /12 Schritten/.test(e)), 'a row that does not fit the bar is reported');
  ok(p.errors.some(e => /Gibt es nicht/.test(e)) && p.sets.length === 1 && Object.keys(p.sets[0].parts).join() === 'beat,bass,akk,mel', 'one set with four parts, the wrong reference reported');
  // the style
  const st = M.STYLES[p.style];
  ok(p.style === 'pack:games-bandsalat-vorlagen-probe-json' && st, 'the pack brings a style');
  ok(st.label === '🧪 Probe' && st.bpm === 140 && st.key === 62 && st.scale === M.MINOR && st.kit === 'trance' && st.bass === 'sub' && st.pump === 0.4 && st.hall === 0.8 && st.swing === 0.3, 'tempo, key D minor, kit, bass, pump, hall; swing capped');
  eq(st.chords.map(c => c.name + '/' + c.root + (c.minor ? 'm' : '')).join(' '), 'Dm/0m B♭/8 F/3 C/10', 'chords relative to the key');
  // the tracks
  const [beat, bass, pad, lead] = p.items.map(i => i.spur), KICK = M.BEAT_ROWS.indexOf('kick');
  ok(beat.bars === 1 && on(beat).split(' ').filter(x => x.startsWith(KICK + ':')).length === 4, 'a short row repeats: four kicks');
  eq(on(bass), '4:1:1 4:2:1 4:3:1 4:5:1 4:6:1 4:7:1 4:9:1 4:10:1 4:11:1 4:13:1 4:14:1 4:15:1', 'the rolling bass on the root row');
  ok(bass.sound === 'rollbass' && bass.mode === 'role', 'with its sound, following the chords');
  ok(pad.hold && pad.vel === 0.5 && pad.cells[4 * 16] === 16 && pad.acc && pad.acc[3 * 16] === 1, 'held, quieter, a whole-bar note and an accented third');
  ok(lead.bars === 2 && lead.rows === 15 && lead.oct === -1 && lead.mode === 'scale', 'two bars, two octaves of rows (degree 10), an octave down');
  eq(on(lead), '5:8:1 14:0:8 14:24:8', 'degree 1 is the bottom row; 10 is nine rows up');
  const sc = p.items[5].spur;
  ok(sc.mode === 'scale' && sc.rows === 8 && sc.kind === 'bass', 'a bass can be written in the scale too');
  // and back to a file
  const back = V.fromSpur(lead);
  eq(JSON.stringify(back.zeilen), '{"1":"x=======........|........x=======","10":"........x.......|................"}', 'a track goes back into rows (bars split by |)');
  ok(back.spur === 'melodie' && back.modus === 'leiter' && back.klang === 'lead' && back.oktave === -1 && back.takte === 2, 'with everything that matters');
  eq(on(V.toSpur(back)), on(lead), 'and reads back the same');
  eq(JSON.stringify(V.fromSpur(pad).zeilen), '{"terz":"X...............","grund":"x==============="}', 'accents and long notes go back too');
}

// ---- what cannot be read ----
{
  ok(V.parsePack('{kaputt', 'x.json').errors[0].startsWith('kein gültiges JSON'), 'broken JSON');
  ok(V.parsePack('[1,2]', 'x.json').errors.length === 1 && !V.parsePack('[1,2]').items.length, 'not an object');
  ok(V.parsePack({ stil: 'gibtsnicht', vorlagen: [] }).errors[0].includes('gibtsnicht'), 'an unknown built-in style is reported');
  ok(V.parsePack({ stil: { tonart: 'Q-moll', akkorde: ['Am'] } }).errors[0].includes('Tonart'), 'an unknown key is reported');
  ok(V.parsePack({ stil: { tonart: 'a-moll', akkorde: ['Am', '?'] } }).errors[0].includes('Akkorde'), 'an unreadable chord is reported');
  eq(V.parsePack({ stil: 'trance', vorlagen: [] }).style, 'trance', 'a built-in style by name');
}

// ---- the built-in pack, and every pack in the folder ----
function checkPack(p, label) {
  eq(p.errors.join(' · '), '', label + ': reads without a complaint');
  ok(p.items.length > 0, label + ': has templates');
  const style = M.STYLES[p.style || 'lofi'];
  p.items.forEach(it => {
    const sp = it.spur;
    ok(M.isSpur(sp) && !M.spurEmpty(sp), label + ' / ' + it.name + ': a track with notes');
    if (sp.mode === 'drum') return;
    const b = M.create({ style: p.style || 'lofi', backing: 'off', t: 0 });
    b.join(1); b.spurLoad(1, sp.kind, sp);
    const notes = [];
    for (let t = 0; t < 16 * 16 * b.stepDur() * sp.bars; t += 1 / 30) notes.push(...b.advance(t, 0.12).notes);
    const lo = { bass: 24, akk: 45, mel: 52 }[sp.kind], hi = { bass: 60, akk: 84, mel: 100 }[sp.kind];
    ok(notes.length && notes.every(n => n.midi >= lo && n.midi <= hi), label + ' / ' + it.name + ': plays in a sane range (' + Math.min(...notes.map(n => n.midi)) + '–' + Math.max(...notes.map(n => n.midi)) + ')');
  });
}
checkPack(V.BUILTIN, 'Grundausstattung');
const DIR = path.join(__dirname, 'public/games/bandsalat/vorlagen');
const files = fs.readdirSync(DIR).filter(f => /\.json$/.test(f));
ok(files.includes('trance.json'), 'the trance pack is in the folder');
files.forEach(f => checkPack(V.parsePack(fs.readFileSync(path.join(DIR, f), 'utf8'), 'games/bandsalat/vorlagen/' + f), f));
{
  const t = V.parsePack(fs.readFileSync(path.join(DIR, 'trance.json'), 'utf8'), 'trance.json');
  eq(t.style, 'trance', 'trance.json plays in the trance style');
  ok(t.sets.length >= 4 && t.sets.find(s => s.name === 'Drop') && Object.keys(t.sets.find(s => s.name === 'Drop').parts).length === 4, 'with sets, the drop fills all four tracks');
  ok(['beat', 'bass', 'akk', 'mel'].every(k => t.items.filter(i => i.kind === k).length >= 4), 'and at least four templates per track');
}
// the example in LIESMICH.md is a working pack
{
  const md = fs.readFileSync(path.join(DIR, 'LIESMICH.md'), 'utf8'), m = /```json\n([\s\S]*?)```/.exec(md);
  const p = m && V.parsePack(m[1], 'liesmich.json');
  ok(p && !p.errors.length && p.items.length === 4 && p.sets.length === 1, 'the example in LIESMICH.md reads without a complaint' + (p ? ': ' + p.errors.join('; ') : ''));
}

// ---- a saved song: written, read back, loaded ----
{
  const b = M.create({ style: 'trance', backing: 'off', t: 0 });
  b.join(1); b.join(2);
  const t = V.parsePack(fs.readFileSync(path.join(DIR, 'trance.json'), 'utf8'), 'trance.json');
  const drop = t.sets.find(s => s.name === 'Drop');
  for (const k in drop.parts) b.spurLoad(1, k, t.items[drop.parts[k]].spur);
  b.cell(2, 'bass', 4, 0, 4); b.setBpm(140, 0);
  // a loop, as if recorded
  b.state.loops.push({ id: 9, owner: 2, inst: 'keys', sound: 'epiano', start: 0, len: 32, events: [{ pos: 0, n: 3, oct: 1, dur: 2.5 }, { pos: 16.5, n: 1, oct: 0, dur: 1 }] });
  const file = V.songFile(b.exportSong(), { name: 'Unser Song', nameOf: (id) => ({ 1: 'Ana', 2: 'Ben' })[id], date: '2026-12-09T20:00:00Z' });
  ok(file.bandsalat === 1 && file.name === 'Unser Song' && file.stil === 'trance' && file.vorlagen.length === 5, 'the song file: a pack with five templates');
  eq(file.vorlagen.map(v => v.name).join(' | '), 'Ana · Trance-Beat mit Crash | Ana · Rolling Bass | Ana · Supersaw-Stabs | Ana · Hymne (4 Takte) | Ben · Bass', 'named after who played them');
  ok(file.song.tempo === 140 && file.song.raster === '16' && file.song.begleitung === 'aus' && file.song.spuren.length === 5 && file.song.loops[0].wer === 'Ben', 'tempo, grid, backing, the tracks and the loop with its owner');
  const p = V.parsePack(JSON.parse(JSON.stringify(file)), 'games/bandsalat/vorlagen/songs/unser-song.json');
  eq(p.errors.join(), '', 'it reads back without a complaint');
  ok(p.song && p.song.spuren.length === 5 && p.song.spuren[4].wer === 'Ben' && p.song.spuren[2].vi === 2 && p.song.bpm === 140 && p.style === 'trance', 'the song part: tracks with owners and template numbers, tempo, style');
  eq(on(p.song.spuren[3]), on(t.items[drop.parts.mel].spur), 'a track comes back exactly');
  eq(JSON.stringify(p.song.loops[0]), '{"inst":"keys","sound":"epiano","bars":2,"wer":"Ben","events":[{"pos":0,"n":3,"oct":1,"dur":2.5},{"pos":16.5,"n":1,"oct":0,"dur":1}]}', 'and the loop');
  const c = M.create({ style: 'lofi', backing: 'off', t: 0 });
  c.join(7);
  ok(c.songLoad(Object.assign({}, p.song, { style: p.style }), 0) && c.state.styleKey === 'trance' && c.tr.bpm === 140 && c.state.song.spuren.length === 5 && c.state.loops.length === 1, 'loaded into another band');
  // a song in a style from a pack keeps that style when saved
  const ps = V.parsePack(SAMPLE, 'probe.json'), d = M.create({ style: ps.style, backing: 'off', t: 0 });
  d.join(1); d.cell(1, 'beat', 5, 0, 1);
  const f2 = V.songFile(d.exportSong(), { name: 'In D' });
  ok(typeof f2.stil === 'object' && f2.stil.tonart === 'D-moll' && f2.stil.akkorde.join() === 'Dm,B♭,F,C' && f2.stil.tempo === 140 && f2.stil.kit === 'trance', 'the style goes into the file: ' + JSON.stringify(f2.stil));
  const back = V.parsePack(f2, 'songs/in-d.json');
  ok(M.STYLES[back.style] && M.STYLES[back.style].key === 62 && M.STYLES[back.style].chords.map(c => c.root).join() === '0,8,3,10', 'and comes back the same');
}

// ---- semitones, diminished and augmented chords, other scales (for songs that need them, e.g. drum'n'bass) ----
{
  const CH = { bandsalat: 1, name: 'Halbtöne',
    stil: { name: '⚡ Test', tempo: 174, tonart: 'c-moll', tonleiter: 'harmonisch', akkorde: ['Fm', 'Hdim', 'Bm7b5', 'Caug'], kit: 'dnb', bass: 'sub' },
    vorlagen: [
      { name: 'Halbton-Bass', spur: 'bass', modus: 'chromatisch', klang: 'reese', takte: 2, zeilen: { '0': 'x...............|................', '11': '....x===........|................', '13': '................|x...............' } },
      { name: 'Vierklang', spur: 'akkorde', zeilen: { grund: 'x', terz: 'x', quinte: 'x', wuerze: 'x' } },
      { name: 'Harmonisch', spur: 'melodie', zeilen: { '7': 'x...' } }
    ] };
  const p = V.parsePack(CH, 'halbtoene.json'), st = M.STYLES[p.style];
  eq(p.errors.join(' · '), '', 'semitone rows, dim/aug chords, a scale and a growl-free reese bass read without a complaint');
  ok(st.kit === 'dnb' && st.bpm === 174 && st.scale7.join() === '0,2,3,5,7,8,11', 'the drum\'n\'bass kit, 174 BPM, harmonic minor');
  eq(st.chords.map(c => c.name + ':' + c.root + ':' + M.quality(c)).join(' '), 'Fm:5:1 Hdim:11:dim Bm7b5:11:half Caug:0:aug', 'four chord qualities (B is H)');
  const [bs, ak, ml] = p.items.map(i => i.spur);
  ok(bs.mode === 'chroma' && bs.rows === 25 && bs.sound === 'reese', 'a semitone above 12 makes two octaves of rows; the reese bass');
  const b = M.create({ style: p.style, backing: 'off', t: 0 });
  b.join(1); b.spurLoad(1, 'bass', bs); b.spurLoad(1, 'akk', ak); b.spurLoad(1, 'mel', ml);
  const out = [];
  for (let t = 0; t < 64 * b.stepDur(); t += 1 / 60) out.push(...b.advance(t, 0.12).notes);
  const at = (inst, from, to) => out.filter(n => n.inst === inst && n.step >= from && n.step < to).map(n => n.midi).sort((x, y) => x - y).join();
  eq(at('bass', 0, 32), '36,47,49', 'semitones 0, 11 and 13 above C2: C, H and C♯ — notes outside the scale exist');
  eq(at('akk', 16, 17), '59,62,65,68', 'H diminished with its diminished seventh: H D F A♭');
  eq(at('akk', 32, 33), '59,62,65,69', 'half-diminished: the seventh is A');
  eq(at('akk', 48, 49), '60,64,68,69', 'C augmented: C E G♯');
  eq(at('mel', 0, 1), '83', 'harmonic minor: degree 7 is H, not B♭');
  eq(M.spurLabels(st, bs).slice(-13).join(' '), 'C′ H B♭ A A♭ G G♭ F E E♭ D D♭ C', 'the phone names every semitone');
  const f = V.fromSpur(bs);
  ok(f.modus === 'chromatisch' && f.zeilen['13'] && f.zeilen['0'] && f.zeilen['11'], 'a semitone track goes back to a file with its rows');
  eq(JSON.stringify(V.toSpur(f).cells), JSON.stringify(bs.cells), 'and reads back the same');
  const so = V.songFile((() => { const d = M.create({ style: p.style, backing: 'off', t: 0 }); d.join(1); d.spurLoad(1, 'bass', bs); return d.exportSong(); })(), { name: 'x' });
  ok(so.stil.tonleiter === 'harmonisch' && so.stil.akkorde.join() === 'Fm,Hdim,Hm7b5,Caug' && so.stil.kit === 'dnb', 'a saved song keeps scale, chord qualities and kit: ' + JSON.stringify(so.stil));
  const again = M.STYLES[V.parsePack(so, 'songs/x.json').style];
  ok(again.scale7.join() === st.scale7.join() && again.chords.map(M.quality).join() === '1,dim,half,aug', 'and reads back the same');
  ok(V.parsePack({ stil: { tonart: 'c-moll', tonleiter: 'lydisch-blau', akkorde: ['Cm'] } }).errors[0].includes('Tonleiter'), 'an unknown scale is reported');
}

// ---- MIDI ----
function vlq(n) { const out = [n & 0x7f]; while ((n >>= 7)) out.unshift((n & 0x7f) | 0x80); return out; }
function track(events) {    // [tick, bytes]
  const out = [];
  let last = 0;
  events.sort((a, b) => a[0] - b[0] || (a[1][0] & 0xf0) - (b[1][0] & 0xf0)).forEach(([tick, bytes]) => { out.push(...vlq(tick - last), ...bytes); last = tick; });
  out.push(0, 0xff, 0x2f, 0);
  return [0x4d, 0x54, 0x72, 0x6b, out.length >>> 24, (out.length >> 16) & 255, (out.length >> 8) & 255, out.length & 255, ...out];
}
const notes = (ch, list) => list.flatMap(([at, len, pitch, vel]) => [[at, [0x90 | ch, pitch, vel || 90]], [at + len, [0x80 | ch, pitch, 0]]]);
const name = (s) => [0, [0xff, 0x03, s.length, ...Buffer.from(s)]];
function midiFile(tracks, ppq) {
  return new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, tracks.length, ppq >> 8, ppq & 255, ...tracks.flat()]);
}
{
  const Q = 96, S = Q / 4, BAR = Q * 4, us = Math.round(60e6 / 138);
  const meta = track([[0, [0xff, 0x51, 3, us >> 16, (us >> 8) & 255, us & 255]]]);
  // drums: kick on every beat, closed hats on the offbeats, a crash on 1 — two bars
  const drums = [], bass = [], chords = [], lead = [];
  for (let b = 0; b < 2; b++) for (let i = 0; i < 4; i++) { drums.push([b * BAR + i * Q, S, 36, 100], [b * BAR + i * Q + 2 * S, S, 42, 80]); }
  drums.push([0, S, 49, 110]);
  // A minor: Am F C G, one bar each; bass on the roots, chords as held triads, a melody on chord tones
  const roots = [45, 41, 48, 43], triads = [[57, 60, 64], [53, 57, 60], [55, 60, 64], [55, 59, 62]];
  roots.forEach((r, b) => { for (let i = 0; i < 4; i++) bass.push([b * BAR + i * Q + 2 * S, 2 * S, r - 12, 90]); });
  triads.forEach((tr, b) => tr.forEach(p => chords.push([b * BAR, BAR, p, 70])));
  [[0, 4, 76], [4, 4, 72], [8, 8, 69], [16, 4, 77], [20, 4, 72], [24, 8, 69], [32, 8, 76], [40, 8, 79], [48, 8, 74], [56, 8, 71]].forEach(([s, l, p]) => lead.push([s * S, l * S, p, 120]));
  const bytes = midiFile([meta, track([name('Drums'), ...notes(9, drums)]), track([name('Bass'), ...notes(0, bass)]), track([name('Strings'), ...notes(1, chords)]), track([name('Lead'), ...notes(2, lead)])], Q);
  const mid = V.readMidi(bytes);
  ok(Math.round(mid.tempo) === 138 && mid.ppq === 96 && mid.notes.length === drums.length + bass.length + chords.length + lead.length, 'the MIDI file is read: tempo, resolution, every note');
  const p = V.parseMidi(bytes, 'games/bandsalat/vorlagen/probe.mid');
  eq(p.errors.join(), '', 'no complaints');
  const st = M.STYLES[p.style];
  ok(st && st.bpm === 138 && st.key === 57 && st.scale === M.MINOR, 'its style: 138 BPM, A minor (guessed from the notes)');
  eq(st.chords.map(c => c.name).join(' '), 'Am F C G', 'and the chords, one per bar, guessed from the notes');
  eq(p.items.map(i => i.kind + ':' + i.name + ':' + i.spur.bars).join(' '), 'beat:Drums:2 bass:Bass:4 akk:Strings:4 mel:Lead:4', 'one template per track: drums, bass (low), chords (several at once), melody');
  const [dr, bs, ak, ld] = p.items.map(i => i.spur), R = (v) => M.BEAT_ROWS.indexOf(v);
  ok(on(dr).includes(R('kick') + ':0:1') && on(dr).includes(R('hat') + ':2:1') && on(dr).includes(R('crash') + ':0:1') && on(dr).split(' ').length === 17, 'General MIDI drums land on kick, hat and crash');
  ok(bs.mode === 'chroma' && bs.rows === 25 && bs.oct === -1 && bs.cells.filter(Boolean).length === 16, 'the bass: sixteen notes in exact semitones, two octaves of rows reaching below its register');
  // the bass's notes come back as the pitches that were written
  const band = M.create({ style: p.style, backing: 'off', t: 0 });
  band.join(1); band.spurLoad(1, 'bass', bs); band.spurLoad(1, 'akk', ak); band.spurLoad(1, 'mel', ld);
  const out = [];
  for (let t = 0; t < 64 * band.stepDur(); t += 1 / 60) out.push(...band.advance(t, 0.12).notes);
  const at = (inst) => out.filter(n => n.inst === inst && n.step < 64).sort((a, b) => a.step - b.step || a.midi - b.midi).map(n => Math.round(n.step) + '/' + n.midi);
  eq(at('bass').filter((x, i) => i % 4 === 0).join(' '), '2/33 18/29 34/36 50/31', 'the bass plays the written pitches');
  eq(at('akk').join(' '), '0/57 0/60 0/64 16/53 16/57 16/60 32/55 32/60 32/64 48/55 48/59 48/62', 'the chords too');
  ok(ld.cells.some(Boolean) && at('mel').slice(0, 3).join(' ') === '0/76 4/72 8/69', 'and the melody: ' + at('mel').slice(0, 3).join(' '));
  ok(ld.acc && ld.acc.some(Boolean), 'loud notes are accents');
  // a key signature wins over the guess; garbage is refused
  const withKey = midiFile([track([[0, [0xff, 0x59, 2, 0xff, 1]], [0, [0xff, 0x51, 3, 7, 0xa1, 0x20]]]), track([name('Hoch'), ...notes(0, [[0, Q, 74], [Q, Q, 77], [2 * Q, Q, 81]])])], Q);
  const k = V.parseMidi(withKey, 'k.mid');
  ok(M.STYLES[k.style].key === 62 && M.STYLES[k.style].scale === M.MINOR && M.STYLES[k.style].bpm === 120, 'the key signature (one flat, minor: D minor) and the tempo are taken');
  ok(V.parseMidi(new Uint8Array([1, 2, 3]), 'x.mid').errors[0] === 'keine MIDI-Datei' && V.parseMidi(midiFile([meta], Q), 'leer.mid').errors[0] === 'keine Noten in der Datei', 'garbage and empty files are reported');
  // a long track is split into parts of eight bars, the same part only once
  const long = [];
  for (let b = 0; b < 24; b++) long.push([b * BAR, Q, b < 16 ? 69 : 72, 90]);
  const lp = V.parseMidi(midiFile([meta, track([name('Lang'), ...notes(0, long)])], Q), 'lang.mid');
  eq(lp.items.map(i => i.name).join(' | '), 'Lang (Takt 1–8) | Lang (Takt 17–24)', 'a 24-bar track: two different parts of eight bars');
}

console.log(process.exitCode ? '❌ Bandsalat-Vorlagen fehlgeschlagen' : '✅ Bandsalat-Vorlagen: ' + checks + ' Checks bestanden');
