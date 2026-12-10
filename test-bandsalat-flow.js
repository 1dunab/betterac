// Bandsalat end to end: the real shell + real controllers in JSDOM. JSDOM has no WebAudio, so the synth gets a
// fake AudioContext that swallows everything: its code runs, nothing sounds.
// Checks picking instruments, pads, held keys, the Baukasten with its four tracks and the templates from the folder,
// recording a loop, host controls (style, song saving and loading, the Mitschnitt), joining and leaving mid-song,
// a phone reload, the finale and the encore. The screen's fetch() is a stand-in for the server.
const fs = require('fs'), path = require('path');
const { makeDom, makeBus, visible } = require('./test-helpers');

function fail(msg) { console.error('FEHLER: ' + msg); process.exitCode = 1; }
function check(cond, msg) { if (cond) console.log('✓ ' + msg); else fail(msg); }
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function until(fn, ms, what) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (fn()) return true; await sleep(5); }
  fail('Timeout: ' + what); return false;
}

const SPEED = 4;   // the screen's clock runs 4× faster: a techno bar takes half a second
const bus = makeBus();
// the server: the template folder holds trance.json and a broken file; saving answers with a path or a URL
const posts = [];
const reply = (status, body) => ({ ok: status === 200, status, json: async () => (typeof body === 'string' ? JSON.parse(body) : body),
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)), arrayBuffer: async () => new Uint8Array(Buffer.from(String(body))).buffer });
async function fakeFetch(url, o) {
  url = String(url);
  if (url === '/api/bandsalat/vorlagen') return reply(200, { files: ['games/bandsalat/vorlagen/kaputt.json', 'games/bandsalat/vorlagen/trance.json'] });
  if (url === '/games/bandsalat/vorlagen/trance.json') return reply(200, fs.readFileSync(path.join(__dirname, 'public/games/bandsalat/vorlagen/trance.json'), 'utf8'));
  if (url === '/games/bandsalat/vorlagen/kaputt.json') return reply(200, '{kaputt');
  if (url === '/api/bandsalat/song') { posts.push({ url, o }); return reply(200, { file: 'games/bandsalat/vorlagen/songs/party-hymne.json' }); }
  if (url.startsWith('/api/bandsalat/mitschnitt')) { posts.push({ url, o }); return reply(200, { url: '/mitschnitte/x.webm' }); }
  return reply(404, 'Not found');
}
const screen = makeDom('screen.html', 'screen', bus, 'screen', { fetch: fakeFetch });
const cs = {};
function addPhone(l) {
  cs[l] = makeDom('controller.html', 'controller', bus, l);
  cs[l].window.HTMLMediaElement.prototype.play = () => Promise.resolve();   // the wake-lock video: JSDOM cannot play
  const h = bus.handlers[l], orig = h.deliver; h.inbox = [];
  h.deliver = (m) => { if (m.type === 'message') h.inbox.push(m.data); orig(m); };
  return phone(l);
}
const phone = (l) => ({
  l, get id() { return bus.handlers[l]._id; }, dom: cs[l], $: (id) => cs[l].window.document.getElementById(id),
  q: (sel) => cs[l].window.document.querySelector(sel), qa: (sel) => [...cs[l].window.document.querySelectorAll(sel)],
  all: (t) => bus.handlers[l].inbox.filter(m => m.t === t),
  last(t) { return this.all(t).pop(); },
  send: (data) => bus.fromClient(l, JSON.stringify({ type: 'message', to: 0, data })),
  touch(el, type, x, y, finger) {
    const w = cs[l].window, e = new w.Event(type, { bubbles: true, cancelable: true });
    e.changedTouches = [{ identifier: finger || 7, clientX: x || 0, clientY: y || 0 }];
    el.dispatchEvent(e);
  },
  pad(n) { return this.q('#bsSurface .bspad[data-n="' + n + '"]'); },
  cell(r, s) { return this.q('#bsSurface .bscell[data-r="' + r + '"][data-s="' + s + '"]'); },
  tap(n) { this.touch(this.pad(n), 'touchstart'); this.touch(this.pad(n), 'touchend'); },
  pick(inst) { this.q('#bsInsts .bsinst[data-inst="' + inst + '"]').click(); },
  key(type, key) { const w = cs[l].window; w.document.dispatchEvent(new w.KeyboardEvent(type, { key, bubbles: true, cancelable: true })); }
});
const join = (p, name) => { p.$('nameInput').value = name; p.$('joinBtn').click(); };

// an AudioContext that accepts every call and plays nothing
function fakeAudio(w) {
  const any = new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : any), set: () => true, apply: () => any });
  const ctx = new Proxy({}, { get: (t, k) => (k === 'currentTime' ? w.performance.now() / 1000 : k === 'sampleRate' ? 8 : any) });
  return { ctx, out: any };
}

(async () => {
  const [p1, p2, p3] = ['c1', 'c2', 'c3'].map(addPhone);
  await sleep(100);
  const w = screen.window;
  check(w.BandMusic && w.BandSynth && typeof w.sfx.audio === 'function', 'music.js and synth.js are loaded on the screen page, sfx hands out its audio');
  check(w.sfx.audio() === null, 'without WebAudio there is no audio, and nothing breaks');
  const real = w.performance.now.bind(w.performance), t0 = real();
  w.performance.now = () => t0 + (real() - t0) * SPEED;
  const audio = fakeAudio(w);
  w.sfx.audio = () => audio;
  // a MediaRecorder that hands over a little data as soon as it runs
  w.MediaRecorder = class {
    constructor(stream, o) { this.mimeType = (o && o.mimeType) || ''; this.state = 'inactive'; }
    static isTypeSupported(t) { return /webm/.test(t); }
    start() { this.state = 'recording'; setTimeout(() => this.ondataavailable({ data: new w.Blob(['jam']) }), 10); }
    requestData() { this.ondataavailable({ data: new w.Blob(['!']) }); }
    stop() { this.state = 'inactive'; }
  };
  const reported = [];
  const origReport = w.reportWinners;
  w.reportWinners = (ids) => { reported.push(ids); origReport(ids); };

  // ---- lobby → pick an instrument ----
  join(p1, 'Anna'); join(p2, 'Ben'); join(p3, 'Cleo');
  await sleep(100);
  const picker = () => [...p1.dom.window.document.querySelectorAll('#gamePicker button')].find(b => b.textContent === '🎶 Bandsalat');
  check(!!picker(), 'Bandsalat is in the game picker');
  picker().click(); await sleep(60);
  p1.send({ t: 'shellConfig', game: 'bandsalat', cfg: { stil: 'techno', raster: '16', begleitung: 'aus' } });
  await sleep(40);
  p1.$('startBtn').click();
  await sleep(150);
  const dbg = () => w.eval('active && active._debug()');
  const st = () => dbg().state;
  const pl = (p) => st().players[p.id];
  check(dbg() && st().styleKey === 'techno' && st().grid === 1 && st().backing === 'off', 'start: the band plays in the chosen style');
  check(st().order.length === 3 && [p1, p2, p3].every(p => visible(p.dom) === 'v-bspick'), 'three players, all phones show the instruments');
  check(p1.qa('#bsInsts .bsinst').length === 5, 'five instruments to choose from');
  check(p1.$('bsHostBox').style.display === 'flex' && p2.$('bsHostBox').style.display === 'none', 'only the host gets tempo, broom and finale');
  check(p1.last('bsYou').host === true && p2.last('bsYou').host === false && p1.last('bsYou').inst === null, 'bsYou: host, no instrument yet');
  await until(() => dbg().synth, 2000, 'the synth is built once audio is there');

  // ---- drums: one-shots ----
  p1.pick('drums'); await sleep(40);
  check(visible(p1.dom) === 'v-bsplay' && pl(p1).inst === 'drums' && p1.qa('#bsSurface .bspad').length === 6, 'Anna takes the drums: six pads');
  p1.touch(p1.pad(0), 'touchstart');
  check(p1.pad(0).classList.contains('on') && pl(p1).notes === 1 && dbg().shown.some(n => n.owner === p1.id && n.v === 'kick'), 'a finger on the bass drum: a kick on the stage');
  p1.touch(p1.pad(1), 'touchstart', 0, 0, 8);
  check(pl(p1).notes === 2 && dbg().shown.some(n => n.v === 'snare'), 'a second finger at the same time: the snare');
  p1.touch(p1.pad(0), 'touchend'); p1.touch(p1.pad(1), 'touchend', 0, 0, 8);
  check(!p1.pad(0).classList.contains('on') && p1.all('bsBar').length > 0 && /→/.test(p1.$('bsChord').textContent), 'the phone knows the chord and the next one');
  p1.send({ t: 'bsOn', n: 99 }); p1.send({ t: 'bsOn' }); p1.send({ t: 'bsOn', n: 'x' });
  check(pl(p1).notes <= 3, 'nonsense from a phone plays nothing unexpected');

  // ---- keyboard: held notes, sound, octave ----
  p2.pick('keys'); await sleep(40);
  check(visible(p2.dom) === 'v-bsplay' && p2.qa('#bsSurface .bspad').length === 10 && p2.qa('#bsOpts .bssound').length === 5, 'Ben takes the keyboard: ten keys, five sounds');
  check(p2.qa('#bsSurface .bspad.hi').length >= 2, 'the keys of the current chord are lit');
  p2.q('#bsOpts .bssound[data-v="orgel"]').click();
  p2.q('#bsOpts .bsoct[data-d="1"]').click();
  await sleep(30);
  check(pl(p2).sound === 'orgel' && pl(p2).oct === 1 && p2.q('#bsOpts .bssound.sel').dataset.v === 'orgel', 'organ, one octave up');
  p2.touch(p2.pad(3), 'touchstart');
  check(pl(p2).held[3] && dbg().holds[p2.id + ':3'] && dbg().synth.held.length === 1, 'a key held: the note sounds on');
  const note = dbg().shown.find(n => n.owner === p2.id);
  check(note.sound === 'orgel' && note.midi === w.BandMusic.keyMidi(st().style, 3, 1), 'in that sound and octave');
  p2.touch(p2.pad(3), 'touchend');
  check(!pl(p2).held[3] && !dbg().holds[p2.id + ':3'] && dbg().synth.held.length === 0, 'finger up: the note ends');
  p2.key('keydown', 'a'); check(pl(p2).held[0], 'computer keyboard: A plays the first key');
  p2.key('keyup', 'a'); check(!pl(p2).held[0], 'and lets go');
  p2.touch(p2.pad(1), 'touchstart'); p2.touch(p2.pad(2), 'touchstart', 0, 0, 8);
  p2.$('bsBack').click(); await sleep(40);
  check(visible(p2.dom) === 'v-bspick' && pl(p2).inst === null && Object.keys(pl(p2).held).length === 0 && dbg().synth.held.length === 0, 'back to the instruments: nothing keeps ringing');
  p2.pick('bass'); await sleep(40);
  check(pl(p2).inst === 'bass' && p2.qa('#bsSurface .bspad').length === 4, 'Ben switches to the bass: four pads');
  p2.tap(0);
  check(dbg().shown.some(n => n.owner === p2.id && n.inst === 'bass' && n.midi === w.BandMusic.bassMidi(st().style, st().bar % 4, 0)), 'the bass plays the root of the current chord');

  // ---- the Baukasten: four tracks ----
  const KICK = w.BandMusic.BEAT_ROWS.indexOf('kick'), sp = (p, k) => pl(p).spuren[k], on = (p, k) => sp(p, k).cells.some(Boolean);
  const item = (p, text) => p.qa('#bsSheetBody .bsitem').find(b => b.textContent.startsWith(text));
  p3.pick('seq'); await sleep(40);
  check(visible(p3.dom) === 'v-bsplay' && p3.qa('#bsSurface .bscell').length === 96 && p3.$('bsLoopBar').style.display === 'none' && p3.qa('#bsOpts .bstab').length === 4,
    'Cleo opens the Baukasten: four tracks, the beat has 6 × 16 cells, no looper');
  p3.touch(p3.cell(KICK, 0), 'touchstart'); await sleep(30);
  check(p3.cell(KICK, 0).classList.contains('on') && sp(p3, 'beat').cells[KICK * 16] === 1, 'a cell switched on');
  await until(() => dbg().shown.some(n => n.owner === p3.id && n.src === 'seq' && n.v === 'kick'), 3000, 'the track plays');
  p3.touch(p3.cell(KICK, 0), 'touchstart'); await sleep(30);
  check(!p3.cell(KICK, 0).classList.contains('on') && sp(p3, 'beat').cells[KICK * 16] === 0, 'and off again');
  // ✨ Vorlagen: what the folder holds, the broken file skipped
  await until(() => dbg().packs.length === 2, 2000, 'the packs from the folder are loaded');
  p3.q('#bsOpts .bspreset').click(); await sleep(40);
  check(p3.$('bsSheet').classList.contains('on') && p3.qa('#bsSheetBody .bsgroup').length === 2 && p3.qa('#bsSheetBody .bsitem').length > 10, 'the template list for the beat: the built-in pack and the trance pack');
  item(p3, 'Trance-Beat mit Crash').click(); await sleep(40);
  check(!p3.$('bsSheet').classList.contains('on') && sp(p3, 'beat').name === 'Trance-Beat mit Crash' && sp(p3, 'beat').bars === 4 && p3.qa('#bsSurface .bscell.on').length === 19,
    'a tap loads it: four bars, the first on the phone');
  check(/Takt 1\/4/.test(p3.$('bsOpts').textContent) && /Trance-Beat mit Crash/.test(p3.$('bsOpts').textContent), 'the phone shows its name and pages through the bars');
  p3.q('#bsOpts .bspage[data-d="1"]').click(); await sleep(20);
  check(/Takt 2\/4/.test(p3.$('bsOpts').textContent) && p3.cell(KICK, 16).classList.contains('on') && p3.qa('#bsSurface .bscell.on').length === 18, 'page two: bar two, without the crash');
  p3.q('#bsOpts .bstab[data-k="mel"]').click(); await sleep(20);
  check(p3.qa('#bsSurface .bscell').length === 128 && p3.qa('#bsOpts .bstone').length === 1 && p3.qa('#bsOpts .bshold').length === 1 && p3.qa('#bsOpts .bsmode').length === 1,
    'the melody: eight notes of the scale, with sound, hold, octave and mode');
  p3.q('#bsOpts .bspreset').click(); await sleep(40);
  item(p3, 'Drop').click(); await sleep(60);
  check(['beat', 'bass', 'akk', 'mel'].every(k => sp(p3, k).name) && sp(p3, 'mel').name === 'Hymne (4 Takte)' && sp(p3, 'mel').rows === 15 && p3.qa('#bsSurface .bscell').length === 240,
    'the set "Drop" fills all four tracks; the hymn has two octaves of rows');
  p3.q('#bsOpts .bstone').click(); await sleep(30);
  check(sp(p3, 'mel').sound === 'pluck', 'the sound chip steps on: lead → pluck');
  p3.q('#bsOpts .bsbars').click(); await sleep(30);
  check(sp(p3, 'mel').bars === 8 && /Takt 1\/8/.test(p3.$('bsOpts').textContent), 'four bars → eight');
  p3.q('#bsOpts .bsmode').click(); await sleep(20);
  check(p3.q('#bsOpts .bsmode').classList.contains('warn') && sp(p3, 'mel').mode === 'scale', 'switching the mode of a full track asks first');
  p3.q('#bsOpts .bsmode').click(); await sleep(30);
  check(sp(p3, 'mel').mode === 'chroma' && !on(p3, 'mel') && p3.qa('#bsSurface .bscell').length === 13 * 16 && /Halbtöne/.test(p3.$('bsOpts').textContent),
    'the second tap: every semitone, thirteen rows, empty');
  p3.q('#bsOpts .bsmode').click(); await sleep(30);
  check(sp(p3, 'mel').mode === 'role' && p3.qa('#bsSurface .bscell').length === 80, 'an empty track switches at once: chord tones, five rows');
  p3.q('#bsOpts .bstab[data-k="bass"]').click(); await sleep(20);
  p3.q('#bsOpts .bstone').click();
  await sleep(30);
  check(sp(p3, 'bass').sound === 'reese', 'the rolling bass steps on to the reese');
  p3.q('#bsOpts .bstab[data-k="beat"]').click(); await sleep(20);
  p3.q('#bsOpts .bsempty').click(); await sleep(40);
  check(!on(p3, 'beat') && on(p3, 'bass') && p3.qa('#bsSurface .bscell.on').length === 0, 'the broom clears this track only');
  p3.send({ t: 'bsCell', k: 'beat', r: 9, s: 99, on: 1 }); p3.send({ t: 'bsCell', k: 'nope', r: 0, s: 0, on: 1 }); p3.send({ t: 'bsLoad', k: 'bass', p: 1, i: 0 }); p3.send({ t: 'bsLoad', k: 'bass', p: 9, i: 0 });
  await sleep(30);
  check(!on(p3, 'beat') && sp(p3, 'bass').name === 'Rolling Bass', 'cells outside the grid and templates of another track or pack are refused');

  // ---- record a loop ----
  p1.$('bsRec').click(); await sleep(30);
  check(pl(p1).rec && !pl(p1).rec.on && p1.last('bsYou').rec && p1.$('bsRec').classList.contains('armed'), '⏺: armed, waiting for the bar line');
  await until(() => pl(p1).rec && pl(p1).rec.on, 3000, 'recording starts');
  await sleep(30);
  check(p1.last('bsYou').rec.on === true, 'the phone is told that it runs');
  p1.tap(0); await sleep(130); p1.tap(1);
  await until(() => !pl(p1).rec, 3000, 'recording ends');
  await sleep(30);
  check(st().loops.length === 1 && st().loops[0].owner === p1.id && st().loops[0].events.length === 2, 'one bar later the recording is a loop with both hits');
  check(p1.qa('#bsLoops .bsloop').length === 1 && /Loop läuft/.test(p1.$('bsStatus').textContent), 'the phone shows the loop');
  await until(() => dbg().shown.some(n => n.owner === p1.id && n.src === 'loop'), 3000, 'the loop plays by itself');
  p1.$('bsBack').click(); await sleep(40); p1.pick('perc'); await sleep(40);
  check(pl(p1).inst === 'perc' && st().loops.length === 1 && p1.qa('#bsLoops .bsloop').length === 1, 'Anna switches to the shaker box, her drum loop plays on');
  const before = pl(p1).notes;
  p1.touch(p1.pad(0), 'touchstart', 10, 10);
  for (let x = 20; x <= 200; x += 10) p1.touch(p1.pad(0), 'touchmove', x, 10);
  p1.touch(p1.pad(0), 'touchend', 200, 10);
  check(pl(p1).notes > before, 'wiping over the shaker rattles');
  p2.send({ t: 'bsDel', id: st().loops[0].id }); await sleep(30);
  check(st().loops.length === 1, 'nobody else can delete her loop');
  p1.q('#bsLoops .bsloop').click(); await sleep(40);
  check(st().loops.length === 0 && p1.qa('#bsLoops .bsloop').length === 0, 'a tap on the loop deletes it');
  p3.send({ t: 'bsRec' }); await sleep(30);
  check(!pl(p3).rec, 'the step grid cannot record');

  // ---- host controls ----
  p2.send({ t: 'bsTempo', d: 1 }); p2.send({ t: 'bsClear' }); p2.send({ t: 'bsFinale' }); await sleep(30);
  check(dbg().band.tr.bpm === 126 && on(p3, 'bass') && st().finalAt === null, 'a guest cannot change tempo, clear or end the song');
  p1.$('bsBack').click(); await sleep(40);
  p1.$('bsFaster').click(); await sleep(40);
  check(dbg().band.tr.bpm === 130 && p1.$('bsBpm').textContent === '130 BPM' && p2.last('bsBar').bpm === 130, 'the host speeds up, the phones follow');
  p1.$('bsClear').click(); await sleep(40);
  check(!['beat', 'bass', 'akk', 'mel'].some(k => on(p3, k)) && p3.qa('#bsSurface .bscell.on').length === 0, 'the host\'s broom clears every track, also on the phones');

  // ---- 🎨 style, 💾 song, 📂 load, ⏺ Mitschnitt ----
  p1.$('bsStyleBtn').click(); await sleep(40);
  check(p1.$('bsSheet').classList.contains('on') && p1.qa('#bsSheetBody .bsitem').length === 5 && p1.q('#bsSheetBody .bsitem.sel').dataset.style === 'techno', 'the host picks among five styles, techno is on');
  item(p1, '🌀 Trance').click(); await sleep(40);
  check(st().styleKey === 'trance' && dbg().band.tr.bpm === 138 && p2.last('bsBar').bpm === 138 && /Trance/.test(p1.$('bsStyleBtn').textContent), 'trance: 138 BPM, the phones follow');
  p2.send({ t: 'bsStyle', key: 'lofi' }); p2.send({ t: 'bsSave', name: 'Nope' }); await sleep(30);
  check(st().styleKey === 'trance' && !posts.length, 'a guest cannot change the style or save');
  p3.send({ t: 'bsLoadSet', k: 'beat', p: 1, j: 3 }); await sleep(30);
  p1.$('bsSaveBtn').click(); await sleep(20);
  p1.$('bsSongName').value = 'Party-Hymne'; p1.$('bsSaveGo').click();
  await until(() => posts.length === 1, 2000, 'the song is sent');
  await sleep(30);
  const saved = JSON.parse(posts[0].o.body);
  check(posts[0].o.method === 'POST' && 'X-Screen-Secret' in posts[0].o.headers, 'the song goes to the server, with the screen\'s secret');
  check(saved.name === 'Party-Hymne' && saved.stil === 'trance' && saved.vorlagen.length === 4 && saved.vorlagen[0].name === 'Cleo · Trance-Beat mit Crash' && saved.song.spuren.length === 4 && saved.song.tempo === 138,
    'it holds the name, the style, Cleo\'s four tracks and the tempo');
  check(/gemerkt/.test(p1.$('bsNote').textContent), 'the host is told');
  p1.$('bsSongsBtn').click(); await sleep(40);
  check(p1.qa('#bsSheetBody .bsitem').length === 1 && /Party-Hymne/.test(p1.$('bsSheetBody').textContent), 'the saved song is in the list');
  p1.q('#bsSheetBody .bsitem').click(); await sleep(60);
  check(st().song && st().song.name === 'Party-Hymne' && st().song.spuren.length === 4 && /Party-Hymne/.test(p1.$('bsSongNow').textContent), 'loaded, it plays in a lane of its own');
  await until(() => dbg().shown.some(n => n.owner === w.BandMusic.SONG), 3000, 'the song lane sounds');
  p3.q('#bsOpts .bstab[data-k="mel"]').click(); p3.q('#bsOpts .bspreset').click(); await sleep(40);
  check(/Party-Hymne/.test(p3.$('bsSheetBody').textContent), 'the song\'s tracks are templates too');
  item(p3, 'Cleo · Hymne').click(); await sleep(40);
  check(sp(p3, 'mel').rows === 15 && st().song.spuren[3].mute && !st().song.spuren[0].mute, 'Cleo takes the hymn over: the lane stops playing it');
  check(dbg().take.mr && dbg().take.mr.state === 'recording' && p1.$('bsTakeBtn').style.display !== 'none', 'the Mitschnitt runs since the start');
  p1.$('bsTakeBtn').click();
  await until(() => p1.$('bsTakeLink').style.display === 'block', 3000, 'the Mitschnitt is saved');
  const up = posts.find(x => x.url.startsWith('/api/bandsalat/mitschnitt'));
  check(up && /ext=webm/.test(up.url) && /name=bandsalat-/.test(up.url) && up.o.body.size > 0, 'the recording goes to the server as webm');
  check(p1.$('bsTakeLink').getAttribute('href') === '/mitschnitte/x.webm' && p2.$('bsTakeLink').style.display === 'block', 'every phone gets the download link');
  p1.q('#bsSongNow .bssongoff').click(); await sleep(40);
  check(!st().song && p1.$('bsSongNow').textContent === '', 'the host stops the song');

  // ---- joining, reloading and leaving in the middle of the song ----
  const p4 = addPhone('c4');
  await sleep(100); join(p4, 'Dino'); await sleep(150);
  check(visible(p4.dom) === 'v-bspick' && pl(p4) && st().order.length === 4, 'Dino comes later and picks an instrument');
  p4.pick('keys'); await sleep(40); p4.tap(2);
  check(pl(p4).notes === 1, 'and plays along');
  const n0 = p2.all('bsYou').length;
  p2.send({ t: 'shellSync' }); await sleep(60);
  check(p2.all('bsYou').length > n0 && visible(p2.dom) === 'v-bsplay' && p2.last('bsYou').inst === 'bass', 'a reloaded phone gets its instrument back');
  p3.send({ t: 'bsCell', k: 'beat', r: KICK, s: 0, on: 1 }); await sleep(20);
  bus.disconnect('c3'); await sleep(80);
  check(w.eval('active') !== null && !pl(p3) && st().order.length === 3, 'Cleo leaves: the band plays on without her pattern');

  // ---- finale and encore ----
  p1.$('bsFinale').click(); await sleep(30);
  // the song may already be over: with the 4× clock a bar takes under half a second, and the click can land just before a bar line
  check(st().finalAt !== null, 'the host calls the finale: the song ends on the next bar line');
  await until(() => st().over, 3000, 'over');
  await sleep(60);
  check(dbg().shown.some(n => n.src === 'finale'), 'a last chord');
  check([p1, p2, p4].every(p => visible(p.dom) === 'v-bspick' && /Das war/.test(p.$('bsPickText').textContent)), 'the phones say goodbye');
  check(p1.$('bsAgain').style.display === 'block' && p2.$('bsAgain').style.display === 'none' && p1.$('bsInsts').style.display === 'none', 'only the host can start an encore');
  check(reported.length === 0, 'nobody wins a jam');
  p2.send({ t: 'bsAgain' }); await sleep(40);
  check(st().over, 'bsAgain from a guest is ignored');
  const played = pl(p2).notes;
  p2.send({ t: 'bsOn', n: 0 });
  check(pl(p2).notes === played && played === 5, 'after the end the pads are silent');
  p1.$('bsAgain').click(); await sleep(80);
  check(!st().over && st().order.length === 3 && pl(p2).inst === 'bass' && visible(p2.dom) === 'v-bsplay' && pl(p2).notes === 0, 'encore: a fresh song, everybody keeps their instrument');
  check(visible(p1.dom) === 'v-bspick' && p1.$('bsInsts').style.display === 'grid', 'who had none picks one');

  // ---- abort, and everybody leaving ----
  p1.$('abortBtn').click(); p1.$('abortBtn').click(); await sleep(150);
  check(w.eval('active') === null && visible(p1.dom) === 'v-shelllobby', 'abort → lobby');
  p1.$('startBtn').click(); await sleep(150);
  check(w.eval('active') !== null, 'started again');
  for (const l of ['c2', 'c4']) bus.disconnect(l);
  await sleep(80);
  check(w.eval('active') !== null && st().order.length === 1, 'one player is enough for a band');
  bus.disconnect('c1'); await sleep(100);
  check(w.eval('active') === null, 'nobody left → back to the lobby');

  console.log(process.exitCode ? '❌ Bandsalat-Flow fehlgeschlagen' : '✅ Alle Bandsalat-Flow-Checks bestanden');
  process.exit(process.exitCode || 0);
})();
