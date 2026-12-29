// Fotosalat end to end: the real shell + real controllers in JSDOM. JSDOM has no camera and cannot decode
// pictures, so the photo button's shrinking is replaced by a stand-in that returns a tiny JPEG data URL.
// Checks the photo button, the five mini-games, hearts, votes, the riddle, a phone reload in the middle of a
// round, joining and leaving, the end and the rematch.
const { makeDom, makeBus, visible } = require('./test-helpers');

function fail(msg) { console.error('FEHLER: ' + msg); process.exitCode = 1; }
function check(cond, msg) { if (cond) console.log('✓ ' + msg); else fail(msg); }
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function until(fn, ms, what) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (fn()) return true; await sleep(5); }
  fail('Timeout: ' + what); return false;
}

const SPEED = 20;   // the screen's clock runs 20× faster: grace periods and the zoom take a moment only
const JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ';
const bus = makeBus();
const screen = makeDom('screen.html', 'screen', bus, 'screen');
const cs = {};
function addPhone(l) {
  cs[l] = makeDom('controller.html', 'controller', bus, l);
  const w = cs[l].window;
  w.HTMLMediaElement.prototype.play = () => Promise.resolve();   // the wake-lock video: JSDOM cannot play
  let n = 0;
  w.Snap.shrink = async () => ({ url: JPEG + l + (++n), w: 4, h: 3 });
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
  shown(id) { return this.$(id).style.display !== 'none'; },
  // the photo button opens the camera app, which "returns" a picture: the hidden file input changes.
  // back: only the return, for a camera opened earlier (the phone remembers which phase it was opened for)
  async snap(back) {
    const w = cs[l].window;
    if (!back) w.document.getElementById('fsShoot').click();
    const inp = w.document.querySelector('input[type=file][accept="image/*"]:not(#faceFile)');   // not the lobby's selfie button
    Object.defineProperty(inp, 'files', { value: [{ name: 'x.jpg', type: 'image/jpeg', size: 9 }], configurable: true });
    inp.dispatchEvent(new w.Event('change'));
    await sleep(30);
  }
});
const join = (p, name) => { p.$('nameInput').value = name; p.$('joinBtn').click(); };

(async () => {
  const [p1, p2, p3] = ['c1', 'c2', 'c3'].map(addPhone);
  await sleep(100);
  const w = screen.window;
  check(w.FotoRules && w.FotoArt.length >= 24 && w.FotoTasks.length >= 50, 'rules, paintings and tasks are loaded on the screen page');
  check(typeof p1.dom.window.Snap.bind === 'function' && !w.Snap, 'the photo button module is on the phones only');
  const real = w.performance.now.bind(w.performance), t0 = real();
  w.performance.now = () => t0 + (real() - t0) * SPEED;
  const reported = [];
  const origReport = w.reportWinners;
  w.reportWinners = (ids) => { reported.push(ids.slice()); origReport(ids); };
  const drawn = new Set(), origDraw = w.drawFace;   // whose face the screen painted
  w.drawFace = (c, id, ...a) => { drawn.add(String(id)); return origDraw(c, id, ...a); };
  const dbg = () => w.eval('active && active._debug()');
  const st = () => dbg().state;
  const start = async (cfg) => {
    p1.send({ t: 'shellConfig', game: 'fotosalat', cfg });
    await sleep(40);
    p1.$('startBtn').click();
    await sleep(150);
  };

  join(p1, 'Anna'); join(p2, 'Ben'); join(p3, 'Cleo');
  await sleep(100);
  const picker = () => [...p1.dom.window.document.querySelectorAll('#gamePicker button')].find(b => b.textContent === '📸 Fotosalat');
  check(!!picker(), 'Fotosalat is in the game picker');
  picker().click(); await sleep(60);
  check(/Nur Gemälde/.test(p1.$('gameSettings').textContent), 'the templates setting shows for Nachmachen');
  p1.send({ t: 'shellConfig', game: 'fotosalat', cfg: { spiel: 'jagd' } }); await sleep(60);
  check(!/Nur Gemälde/.test(p1.$('gameSettings').textContent) && /Mit Wertung/.test(p1.$('gameSettings').textContent), 'and hides for the other mini-games');

  // ================= Nachmachen: a painting round, then own poses =================
  await start({ spiel: 'nachmachen', vorlagen: 'mix', runden: 2, zeit: 180, wertung: 'an' });
  check(dbg() && st().phase.kind === 'copy' && st().phase.src === 'art', 'start: round 1, paintings');
  check([p1, p2, p3].every(p => visible(p.dom) === 'v-fotosalat'), 'the phones are in the game');
  let s1 = p1.last('fsState');
  check(s1.phase === 'copy' && /^games\/fotosalat\/art\/.+\.jpg$/.test(s1.tpl.art) && s1.tpl.title && s1.host === true && p2.last('fsState').host === false, 'fsState: a painting with title, and who the host is');
  check(new Set([p1, p2, p3].map(p => p.last('fsState').tpl.art)).size === 3, 'three different paintings');
  check(p1.$('fsPic').getAttribute('src') === s1.tpl.art && p1.$('fsCap').textContent.includes(s1.tpl.title) && p1.shown('fsRow'), 'the phone shows painting, title and the photo button');
  check(p1.shown('fsNext') && !p2.shown('fsNext') && /0\/3/.test(p1.$('fsNext').textContent), 'only the host can stop waiting');
  check(Number(p1.$('fsClock').textContent) > 100, 'the clock runs');

  await p1.snap();
  check(st().phase.shots[p1.id] !== undefined && Object.keys(dbg().pics).length === 1, 'Anna takes a photo: it arrives on the TV');
  check(/Foto ist da/.test(p1.$('fsShoot').textContent) && p1.shown('fsMine') && p1.last('fsState').done === true && p2.last('fsState').count === 1, 'her phone says so, the others see the count');
  const firstRef = st().phase.shots[p1.id];
  await p1.snap();
  check(st().phase.shots[p1.id] !== firstRef && Object.keys(dbg().pics).length === 1, 'a second photo replaces the first, the old one is dropped');
  p2.send({ t: 'fsPhoto', url: 'javascript:alert(1)' }); p2.send({ t: 'fsPhoto', url: JPEG + 'x'.repeat(700000) }); p2.send({ t: 'fsPhoto' });
  await sleep(30);
  check(st().phase.shots[p2.id] === undefined && Object.keys(dbg().pics).length === 1, 'only small JPEG data URLs are accepted');

  // a phone that reloads while the camera app is open finds its way back
  const n0 = p2.all('fsState').length;
  p2.send({ t: 'shellSync' }); await sleep(60);
  check(p2.all('fsState').length > n0 && visible(p2.dom) === 'v-fotosalat' && p2.last('fsState').tpl.art && p2.last('fsState').done === false, 'a reloaded phone gets its painting again');
  await p2.snap();
  p2.send({ t: 'fsNext' }); await sleep(30);
  check(st().phase.kind === 'copy', 'a guest cannot move on');
  p3.$('fsShoot').click();     // Cleo opens the camera for her painting and takes her time
  p1.$('fsNext').click(); await sleep(60);
  check(st().phase.kind === 'copy' && /Wirklich/.test(p1.$('fsNext').textContent), 'photos are missing: the first tap only asks');
  p1.$('fsNext').click(); await sleep(60);
  check(st().phase.kind === 'pose' && st().pairs.length === 2, 'the host stops waiting: two pairs so far, now the poses');
  // the host's phone held its taps back while its connection came back, then they all arrive at once:
  // one ⏭ for the copy phase must not also end the pose phase
  const tokCopy = p2.all('fsState').find(m => m.phase === 'copy').tok;
  p1.send({ t: 'fsNext', tok: tokCopy }); p1.send({ t: 'fsNext', tok: tokCopy }); await sleep(40);
  check(st().phase.kind === 'pose', 'a late or doubled ⏭ for a phase that is over changes nothing');
  // a photo meant for the copy phase that arrives late does not count as a pose
  p2.send({ t: 'fsPhoto', url: JPEG + 'late', key: st().at - 1 }); await sleep(40);
  check(st().phase.shots[p2.id] === undefined, 'a late photo for an earlier phase does not land in this one');
  await p3.snap(true);
  check(st().phase.shots[p3.id] === undefined && /Zu spät/.test(p3.$('fsSub').textContent), "Cleo's copy comes back from the camera after the host moved on: it is not taken as her pose");
  check(/Pose/.test(p3.$('fsText').textContent) && !p3.shown('fsPicWrap') && !/Foto ist da/.test(p3.$('fsShoot').textContent), 'new phase: the phones start fresh');

  await p1.snap(); await p2.snap();
  // Cleo's photo gets lost on the way (her phone has just come back from the camera app): the phone hands it in again
  const origFrom = bus.fromClient.bind(bus);
  let dropped = 0;
  bus.fromClient = (l, raw) => { const m = JSON.parse(raw); if (l === 'c3' && !dropped && m.data && m.data.t === 'fsPhoto') { dropped++; return; } return origFrom(l, raw); };
  await p3.snap();
  check(dropped === 1 && st().phase.shots[p3.id] === undefined && /Foto ist da/.test(p3.$('fsShoot').textContent), 'a photo lost on the way: the TV has none, the phone thinks it is there');
  await until(() => st().phase.shots[p3.id] !== undefined, 6000, 'the lost photo arrives after all');
  bus.fromClient = origFrom;
  await sleep(30);
  check(/Foto ist da/.test(p3.$('fsShoot').textContent) && p3.last('fsState').done === true, 'the phone noticed and sent it again; it never showed "Foto machen" in between');
  check(Object.keys(st().phase.shots).length === 3, 'three poses');
  await until(() => st().phase.kind === 'copy', 3000, 'everybody delivered: on after a short grace');
  await sleep(40);
  const tpl = st().phase.tpl;
  check([p1, p2, p3].every(p => tpl[p.id].pose && tpl[p.id].by !== p.id), 'everybody copies somebody else\'s pose');
  check([p1, p2, p3].every(p => p.last('fsTpl') && p.last('fsTpl').url === dbg().pics[tpl[p.id].pose].url && p.$('fsPic').getAttribute('src') === p.last('fsTpl').url), 'the pose travels to the phone and is shown');
  check(p1.$('fsCap').textContent === 'Pose von ' + w.eval('shortName')(tpl[p1.id].by), 'with the name of who struck it');
  const tplBefore = p3.all('fsTpl').length;
  p3.send({ t: 'shellSync' }); await sleep(60);
  check(p3.all('fsTpl').length === tplBefore + 1, 'after a reload the pose is sent again');
  await p1.snap(); await p2.snap(); await p3.snap();
  await until(() => st().phase.kind === 'show', 3000, 'the show');
  await sleep(40);
  check(st().phase.list.length === 5 && st().phase.step === 0, 'five pairs, the original first');
  check(!p1.shown('fsRow') && !p1.shown('fsHeart') && /Aufdecken/.test(p1.$('fsNext').textContent), 'phones: no photo button, the host can reveal');
  await until(() => st().phase.step === 1, 3000, 'the copy appears');
  await sleep(40);
  const pair = st().phase.list[0], owner = [p1, p2, p3].find(p => p.id === pair.by), fans = [p1, p2, p3].filter(p => p.id !== pair.by);
  check(!owner.shown('fsHeart') && fans.every(p => p.shown('fsHeart')) && /deins/.test(owner.$('fsText').textContent), 'everybody but the photographer gets the heart button');
  fans[0].$('fsHeart').click(); await sleep(40);
  check(pair.hearts.length === 1 && st().score[pair.by] === 1 && fans[0].$('fsHeart').classList.contains('on') && !fans[1].$('fsHeart').classList.contains('on'), 'a heart counts and lights up');
  owner.send({ t: 'fsHeart' }); fans[0].send({ t: 'fsHeart' }); await sleep(30);
  check(pair.hearts.length === 1, 'not for yourself, not twice');
  check(w.eval('active.canSave()') === true, 'the 💾 button is offered during the show');
  for (let i = 0; i < 12 && st().phase.kind === 'show'; i++) { p1.$('fsNext').click(); await sleep(25); }
  check(st().phase.kind === 'over' && st().over, 'the host taps through: over');
  await sleep(60);
  check(reported.length === 1 && reported[0].join() === String(pair.by), 'the heart wins the evening point');
  check(/gewonnen/.test(owner.$('fsText').textContent) && /Das war/.test(fans[0].$('fsText').textContent) && /1 Punkt/.test(owner.$('fsSub').textContent), 'the phones know who won');
  check(p1.shown('fsAgain') && !p2.shown('fsAgain'), 'only the host can start again');
  p2.send({ t: 'fsAgain' }); await sleep(30);
  check(st().over, 'fsAgain from a guest is ignored');
  p1.$('fsAgain').click(); await sleep(80);
  check(!st().over && st().phase.kind === 'copy' && st().pairs.length === 0 && Object.keys(dbg().pics).length === 0 && p2.last('fsState').phase === 'copy', 'again: a fresh game, the old photos are gone');
  p1.$('abortBtn').click(); p1.$('abortBtn').click(); await sleep(150);
  check(w.eval('active') === null && visible(p1.dom) === 'v-shelllobby', 'abort → lobby');

  // ================= the hunt, with a latecomer and somebody leaving =================
  await start({ spiel: 'jagd', runden: 1, zeit: 180, wertung: 'an' });
  check(st().phase.kind === 'task' && p2.last('fsState').task === w.FotoTasks[st().phase.task] && p2.$('fsText').textContent.includes(p2.last('fsState').task), 'the hunt: every phone shows the task');
  const p4 = addPhone('c4');
  await sleep(100); join(p4, 'Dino'); await sleep(150);
  check(visible(p4.dom) === 'v-fotosalat' && st().players.includes(p4.id) && p4.last('fsState').phase === 'task', 'Dino comes later and hunts along');
  await p1.snap(); await p2.snap(); await p4.snap();
  check(p4.$('fsPic').getAttribute('src').startsWith(JPEG) && p4.shown('fsPicWrap'), 'the phone shows the photo just taken');
  bus.disconnect('c3'); await sleep(80);
  check(w.eval('active') !== null && !st().players.includes(p3.id), 'Cleo leaves without a photo');
  await until(() => st().phase.kind === 'gallery', 3000, 'now everybody has delivered: the gallery');
  await sleep(40);
  check(st().phase.items.length === 3, 'three photos');
  check(p1.qa('#fsOpts .btn').length === 2 && !p1.qa('#fsOpts .btn').some(b => b.textContent.includes('Anna')), 'vote buttons for the others\' photos');
  check(!!p1.q('#fsOpts .btn[data-vote="' + p2.id + '"] .pf.pf-' + p2.id) && p1.q('#fsOpts .btn[data-vote="' + p2.id + '"]').textContent.trim() === 'Ben', 'a vote button shows the face and keeps the name as its text');
  p1.q('#fsOpts .btn[data-vote="' + p2.id + '"]').click(); p4.q('#fsOpts .btn[data-vote="' + p2.id + '"]').click(); await sleep(40);
  check(p1.q('#fsOpts .btn.sel').dataset.vote === String(p2.id) && st().phase.votes[p1.id] === p2.id, 'a vote is marked');
  p1.$('fsNext').click(); await sleep(80);
  check(st().phase.kind === 'over' && st().score[p2.id] === 2 && reported.length === 2 && reported[1].join() === String(p2.id), 'Ben wins the hunt with two votes');
  p1.$('abortBtn').click(); p1.$('abortBtn').click(); await sleep(150);

  // ================= the zoom riddle, without scoring =================
  await start({ spiel: 'zoom', runden: 1, zeit: 180, wertung: 'aus' });
  check(st().phase.kind === 'zshoot', 'the zoom riddle: first the photos');
  await p1.snap();
  check(p1.shown('fsCross') && /Tipp auf die Stelle/.test(p1.$('fsSub').textContent), 'after the photo the phone asks for the zoom point');
  const box = p1.$('fsPic');
  box.getBoundingClientRect = () => ({ left: 100, top: 200, width: 200, height: 100 });
  const ev = new p1.dom.window.Event('touchstart', { bubbles: true, cancelable: true });
  ev.changedTouches = [{ clientX: 150, clientY: 280 }];
  p1.$('fsPicBox').dispatchEvent(ev); await sleep(30);
  check(Math.abs(st().phase.focus[p1.id].x - 0.25) < 1e-6 && Math.abs(st().phase.focus[p1.id].y - 0.8) < 1e-6 && p1.$('fsCross').style.left === '25%', 'a tap on the photo sets the zoom point');
  await p2.snap(); await p4.snap();
  await until(() => st().phase.kind === 'riddle', 3000, 'the riddles');
  await sleep(40);
  const all = [p1, p2, p4];
  let it = st().phase.items[st().phase.i], own = all.find(p => p.id === it.id), rest = all.filter(p => p.id !== it.id);
  check(own.qa('#fsOpts .btn').length === 3 && rest.every(p => !p.shown('fsOpts')) && /Nichts verraten/.test(own.$('fsText').textContent), 'the photographer gets the names of the others and "nobody"');
  check(dbg().game.zoom(w.performance.now()) > 3, 'the TV is zoomed in');
  rest[0].send({ t: 'fsGuess', id: rest[0].id }); await sleep(30);
  check(st().phase.solved === null, 'only the photographer decides');
  check(!!own.q('#fsOpts .btn[data-guess="' + rest[1].id + '"] .pf.pf-' + rest[1].id), 'a guess button shows the face');
  own.q('#fsOpts .btn[data-guess="' + rest[1].id + '"]').click(); await sleep(40);
  check(st().phase.solved && st().phase.solved.by === rest[1].id && /hat's erkannt/.test(rest[0].$('fsText').textContent), 'they tap who called it: solved, everybody sees it');
  check(st().score[rest[1].id] === 0 && !rest[0].shown('fsHeart'), 'scoring off: no points, no hearts');
  await until(() => st().phase.i === 1, 3000, 'next riddle by itself');
  await sleep(40);
  it = st().phase.items[1]; own = all.find(p => p.id === it.id);
  own.q('#fsOpts .btn[data-guess="0"]').click(); await sleep(40);
  check(st().phase.solved.by === 0 && /Niemand/.test(own.$('fsText').textContent), '"nobody": shown without a winner');
  p1.$('fsNext').click(); await sleep(40);
  check(st().phase.i === 2 && st().phase.solved === null, 'the host goes on to the last riddle');
  await until(() => st().phase.solved, 4000, 'the zoom runs out');
  check(st().phase.solved.by === 0, 'nobody called it in time');
  await until(() => st().phase.kind === 'over', 3000, 'over');
  await sleep(40);
  check(reported.length === 2 && !/gewonnen/.test(p1.$('fsText').textContent + p2.$('fsText').textContent), 'no winner without scoring');

  // ================= Mini-Lächeln: a straight face, the smallest smile, the vote =================
  p1.$('abortBtn').click(); p1.$('abortBtn').click(); await sleep(150);
  await start({ spiel: 'laecheln', runden: 1, zeit: 180, wertung: 'an' });
  const fileInput = (p) => p.q('input[type=file][accept="image/*"]:not(#faceFile)');
  check(st().phase.kind === 'poker' && /Pokerface/.test(p2.$('fsText').textContent) && fileInput(p2).getAttribute('capture') === 'user', 'Mini-Lächeln: first a straight face, the camera app opens with the front camera');
  await p1.snap(); await p2.snap(); await p4.snap();
  await until(() => st().phase.kind === 'smile', 3000, 'then the smile');
  await sleep(40);
  const poker1 = p1.$('fsPic').getAttribute('src');
  check(poker1 && poker1.startsWith(JPEG) && /Vergleich/.test(p1.$('fsCap').textContent) && p1.shown('fsPicWrap'), 'the phone shows its straight face for comparison');
  await p1.snap(); await p2.snap();
  check(p1.$('fsMine').getAttribute('src') === poker1 && p1.shown('fsMine') && p1.$('fsPic').getAttribute('src') !== poker1, 'after the smile: the smile big, the straight face small');
  p1.$('fsNext').click(); await sleep(60);
  check(st().phase.kind === 'smile' && /Wirklich/.test(p1.$('fsNext').textContent), 'Dino has no smile yet: the first tap only asks');
  p1.$('fsNext').click(); await sleep(60);
  check(st().phase.kind === 'judge' && st().phase.items.length === 2 && st().phase.step === 0, 'the host stops waiting: two smiles to judge, Dino took none');
  const trio = [p1, p2, p4];
  let jt = st().phase.items[0], jo = trio.find(p => p.id === jt.id), jv = trio.filter(p => p.id !== jt.id);
  check(!jo.shown('fsOpts') && /Das bist du/.test(jo.$('fsText').textContent) && jv.every(p => p.qa('#fsOpts .btn').length === 2), 'who is judged keeps a straight face, the others get yes and no');
  check(fileInput(p1).getAttribute('capture') === 'user' && !p1.shown('fsRow'), 'no photo button while voting');
  jv[0].q('#fsOpts .btn[data-smile="1"]').click(); await sleep(40);
  check(jt.votes[jv[0].id] === true && jv[0].q('#fsOpts .btn.sel').dataset.smile === '1', 'a vote is marked');
  jo.send({ t: 'fsSmile', yes: true }); await sleep(30);
  check(jt.votes[jo.id] === undefined, 'nobody votes on their own smile');
  jv[1].q('#fsOpts .btn[data-smile="0"]').click();
  await until(() => st().phase.step === 1, 3000, 'everybody voted: the verdict');
  await sleep(40);
  check(jt.ok && /erkannt/.test(jv[1].$('fsText').textContent) && /1 Ja · 1 Nein/.test(jv[1].$('fsSub').textContent), 'a tie: just about recognised, every phone shows it');
  check(w.eval('active.canSave()') === true && /Nächstes Lächeln/.test(p1.$('fsNext').textContent), '💾 is offered, the host can go on');
  await until(() => st().phase.i === 1, 3000, 'the next smile by itself');
  await sleep(40);
  jt = st().phase.items[1]; jv = trio.filter(p => p.id !== jt.id);
  jv.forEach(p => p.q('#fsOpts .btn[data-smile="1"]').click());
  await until(() => st().phase.step === 1, 3000, 'second verdict');
  await sleep(20);
  check(/Ergebnis/.test(p1.$('fsNext').textContent), 'after the last smile the host goes to the result');
  p1.$('fsNext').click(); await sleep(60);
  const champId = st().phase.items[0].id, champ = trio.find(p => p.id === champId);
  check(st().phase.step === 2 && st().phase.best.join() === String(champId), 'the barely recognised smile is the smallest');
  check(/Dein Lächeln war das kleinste/.test(champ.$('fsText').textContent) && trio.filter(p => p !== champ).every(p => p.$('fsText').textContent.includes(w.eval('shortName')(champId))), 'the phones know who it was');
  check(dbg().album().some(b => b.imgs.length === 2 && /Mini-Lächeln/.test(b.cap)), 'the 💾 picture has straight face and smile side by side');
  p1.$('fsNext').click(); await sleep(80);
  check(st().phase.kind === 'over' && st().score[champId] === 3 && reported.length === 3 && reported[2].join() === String(champId), 'the smallest smile wins the evening point');

  // ================= Kleinster Mund: one selfie, everybody picks =================
  p1.$('abortBtn').click(); p1.$('abortBtn').click(); await sleep(150);
  await start({ spiel: 'mund', runden: 1, zeit: 180, wertung: 'aus' });
  check(st().phase.kind === 'mouth' && /kleinste Mund/.test(p4.$('fsText').textContent) && fileInput(p4).getAttribute('capture') === 'user', 'Kleinster Mund: a selfie with the front camera');
  await p1.snap(); await p2.snap(); await p4.snap();
  await until(() => st().phase.kind === 'mvote', 3000, 'then the vote');
  await sleep(40);
  check(st().phase.items.length === 3 && p1.qa('#fsOpts .btn').length === 2 && !p1.qa('#fsOpts .btn').some(b => b.dataset.vote === String(p1.id)), 'everybody gets the others to pick from');
  p1.q('#fsOpts .btn[data-vote="' + p2.id + '"]').click(); await sleep(40);
  check(st().phase.votes[p1.id] === p2.id && p1.q('#fsOpts .btn.sel').dataset.vote === String(p2.id), 'a pick is marked, with scoring off too');
  p2.q('#fsOpts .btn[data-vote="' + p4.id + '"]').click(); p4.q('#fsOpts .btn[data-vote="' + p2.id + '"]').click();
  await until(() => st().phase.step === 1, 3000, 'everybody picked: the result');
  await sleep(40);
  check(st().phase.best.join() === String(p2.id) && /Dein Mund war der kleinste/.test(p2.$('fsText').textContent) && /2 Stimmen/.test(p2.$('fsSub').textContent) && p1.$('fsText').textContent.includes(w.eval('shortName')(p2.id)), 'Ben has the smallest mouth, every phone knows');
  check(dbg().album().some(b => /Kleinster Mund/.test(b.cap)) && w.eval('active.canSave()') === true, 'the mouths are in the 💾 picture');
  p1.$('fsNext').click(); await sleep(80);
  check(st().phase.kind === 'over' && reported.length === 3, 'without scoring no evening point');
  p1.$('abortBtn').click(); p1.$('abortBtn').click(); await sleep(150);
  await start({ spiel: 'jagd', runden: 1, zeit: 180, wertung: 'aus' });
  check(fileInput(p2).getAttribute('capture') === 'environment', 'other mini-games open the back camera again');

  check([p1, p2, p3].every(p => drawn.has(String(p.id))), 'the screen painted every player\'s face (labels, tallies, scores)');

  // ================= Filmdreh: clips go to the server by HTTP, the TV only hears their names =================
  // JSDOM has no server here: each phone's upload is a stand-in that reports half way, then hands back a clip name
  // (or fails, when told to); the screen's fetch (dropping and keeping clips) is recorded.
  {
  const uploads = [], fetches = [];
  w.HTMLMediaElement.prototype.load = () => {};
  [p1, p2, p4].forEach(p => {
    p.dom.window.HTMLMediaElement.prototype.load = () => {};
    p.dom.window.Clip.upload = (file, o) => {
      const call = { p: p.l, file, o, aborted: false };
      uploads.push(call);
      let rej;
      const pr = new Promise((res, rj) => {
        rej = rj;
        setTimeout(() => {
          if (call.aborted) return;
          if (o.onProgress) o.onProgress(0.5);
          setTimeout(() => { if (call.aborted) return; if ((p.behave || []).shift() === 'fail') rj(new Error('Das Senden hat nicht geklappt. Ist das WLAN noch da?')); else res({ clip: 'clip-' + p.l + '-' + uploads.length, size: file.size }); }, 60);
        }, 20);
      });
      pr.abort = () => { call.aborted = true; const e = new Error('abgebrochen'); e.name = 'AbortError'; rej(e); };
      return pr;
    };
  });
  w.fetch = async (url, o) => {
    const body = o && o.body ? JSON.parse(o.body) : null;
    fetches.push({ url, body, secret: o && o.headers && o.headers['X-Screen-Secret'] });
    return { ok: true, json: async () => (/keep/.test(url) ? { dir: 'videos/fotosalat-2026-12-22-2000', files: body.items.length } : {}) };
  };
  const drops = () => [].concat(...fetches.filter(f => /\/api\/clips\/drop$/.test(f.url)).map(f => f.body.clips));
  const videoInput = (p) => p.q('input[type=file][accept="video/*"][data-clip]');
  async function film(p, f) {
    const pw = p.dom.window;
    p.$('fsFilm').click();
    Object.defineProperty(videoInput(p), 'files', { value: [f || { name: 'clip.mov', type: '', size: 5e6 }], configurable: true });
    videoInput(p).dispatchEvent(new pw.Event('change'));
    await sleep(20);
  }

  p1.$('abortBtn').click(); p1.$('abortBtn').click(); await sleep(150);
  p1.send({ t: 'shellConfig', game: 'fotosalat', cfg: { spiel: 'film' } }); await sleep(60);
  check(/Jeder eigene Aufgabe/.test(p1.$('gameSettings').textContent) && /Reihum Regie/.test(p1.$('gameSettings').textContent) && /Zeit pro Foto\/Video/.test(p1.$('gameSettings').textContent), 'Filmdreh: the lobby shows how the tasks go round');
  await start({ spiel: 'film', dreh: 'eigene', runden: 1, zeit: 180, wertung: 'an' });
  check(st().phase.kind === 'vshoot' && [p1, p2, p4].every(p => p.shown('fsRow') && p.shown('fsFilm') && !p.shown('fsShoot')), 'a video button instead of the photo button');
  const caps = [p1, p2, p4].map(p => p.$('fsCap').textContent);
  check(new Set(caps).size === 3 && caps.every(c => c.length > 12) && caps[0] === '„' + w.FotoVideoTasks[st().phase.tasks[p1.id]] + '“', 'everybody reads their own task');
  check(videoInput(p1).getAttribute('capture') === 'environment' && videoInput(p1).accept === 'video/*', 'the camera app opens for a video, with the back camera');
  await film(p2, { name: 'riesig.mp4', type: 'video/mp4', size: 300 * 1048576 });
  check(/zu groß/.test(p2.$('fsSub').textContent) && uploads.length === 0, 'a giant video is refused on the phone, nothing is sent');
  await film(p1);
  check(uploads.length === 1 && uploads[0].o.type === 'video/quicktime' && uploads[0].o.id === p1.id && uploads[0].o.secret === 'phone-secret-' + p1.id,
    'the clip goes to the server as it is, a .mov without a type as QuickTime, with the phone\'s id and secret');
  check(/Wird gesendet/.test(p1.$('fsFilm').textContent) && p1.$('fsFilm').disabled, 'the button shows the upload');
  await until(() => dbg().game.uploads(w.performance.now()).some(u => u.id === p1.id && u.p === 0.5), 1000, 'the TV sees how far the upload is');
  check(/50 %/.test(p1.$('fsFilm').textContent), 'so does the phone');
  await until(() => st().phase.shots[p1.id] !== undefined, 2000, 'the clip arrives');
  await sleep(30);
  const ref1 = st().phase.shots[p1.id];
  check(dbg().vids[ref1].clip === 'clip-c1-1' && /Clip ist da/.test(p1.$('fsFilm').textContent) && dbg().game.uploads(w.performance.now()).length === 0, 'the TV knows the clip by its name; the phone says it is there');
  p1.send({ t: 'fsClip', clip: 'clip-c1-1', key: st().at }); await sleep(30);
  check(st().phase.shots[p1.id] === ref1, 'the same clip name again (the phone did not hear it arrived) changes nothing');
  await film(p1);
  await until(() => st().phase.shots[p1.id] !== ref1, 2000, 'a retake arrives');
  check(!dbg().vids[ref1] && drops().includes('clip-c1-1') && fetches.every(f => f.secret === 'screen-secret-1'), 'it replaces the first, which the server drops (asked with the screen\'s secret)');
  p2.behave = ['fail'];
  await film(p2); await sleep(150);
  check(p2.shown('fsResend') && /WLAN/.test(p2.$('fsSub').textContent) && st().phase.shots[p2.id] === undefined && !p2.$('fsFilm').disabled, 'a failed upload: the phone says so and offers to send it again');
  p2.$('fsResend').click();
  await until(() => st().phase.shots[p2.id] !== undefined, 2000, 'sent again: the clip arrives');
  p4.send({ t: 'fsClip', clip: '../../server.js' }); p4.send({ t: 'fsClip', clip: 'zu-spaet', key: st().at - 1 }); await sleep(30);
  check(st().phase.shots[p4.id] === undefined && drops().includes('zu-spaet') && !drops().includes('../../server.js'), 'a forged clip name is ignored, a late clip dropped on the server');
  await film(p4);
  await until(() => st().phase.kind === 'kino', 3000, 'everybody has a clip: the cinema');
  await sleep(40);
  const kn = st().phase, it0 = kn.items[0], clipOwner = [p1, p2, p4].find(p => p.id === it0.id), fans = [p1, p2, p4].filter(p => p !== clipOwner);
  check(kn.items.length === 3 && kn.step === 0 && fans.every(p => /Kino/.test(p.$('fsText').textContent)) && /läuft/.test(clipOwner.$('fsText').textContent) && !p1.shown('fsLaugh') && !p1.shown('fsRow'),
    'the cinema: every phone knows whose clip comes, no 😂 during its title');
  check(dbg().vids[it0.ref].el && dbg().vids[it0.ref].el.getAttribute('src') === 'clips/' + dbg().vids[it0.ref].clip && dbg().vids[kn.items[1].ref].el, 'the TV loads the clip from the server, and the next one already');
  await until(() => st().phase.step === 1, 2000, 'after the title it plays');
  await sleep(40);
  const el0 = dbg().vids[it0.ref].el;
  check(el0.playbackRate === 1 && [p1, p2, p4].every(p => p.shown('fsLaugh')), 'at normal speed; everybody can laugh');
  fans[0].$('fsLaugh').click(); fans[0].$('fsLaugh').click(); clipOwner.$('fsLaugh').click(); await sleep(50);
  check(it0.laughs.length === 1 && st().score[clipOwner.id] === 1 && fans[0].$('fsLaugh').classList.contains('on'), 'a laugh from somebody else is a point, once; your own only flies');
  check(p1.qa('#fsOpts .btn[data-kino]').length === 2 && !p2.qa('#fsOpts .btn[data-kino]').length, 'the host has 🔁 and 🐢');
  p1.q('#fsOpts .btn[data-kino="slow"]').click(); await sleep(60);
  check(st().phase.slow && st().phase.plays === 1 && el0.playbackRate === 0.5 && el0.preservesPitch === false, '🐢: once more at half speed, with the deep voices');
  el0.dispatchEvent(new w.Event('ended')); await sleep(50);
  check(st().phase.step === 2 && /Nächster Clip/.test(p1.$('fsNext').textContent), 'the clip has played to its end: the host can go on');
  check(w.eval('active.canSave()') === true && w.eval('active.saveLabel()') === '💾 Clips auf diesem Computer speichern', '💾 offers the clips');
  p1.q('#fsOpts .btn[data-kino="again"]').click(); await sleep(60);
  check(st().phase.step === 1 && !st().phase.slow && el0.playbackRate === 1 && el0.preservesPitch === true, '🔁: once more at normal speed');
  p1.$('fsNext').click(); await sleep(60);
  check(st().phase.i === 1 && st().phase.step === 0 && !dbg().vids[it0.ref].el, 'the next clip; the shown one is unloaded');
  w.eval('active.save()'); await sleep(60);
  const keep = fetches.find(f => /\/api\/clips\/keep$/.test(f.url));
  check(keep && keep.body.items.length === 3 && keep.body.items.every(x => /^clip-/.test(x.clip) && x.name.length > 5) && dbg().kept.size === 3 && /3 Clips gespeichert in videos\//.test(w.eval('banner')),
    '💾: the server keeps all three clips, the TV says where');
  p1.$('fsNext').click(); await sleep(60); p1.$('fsNext').click(); await sleep(80);
  check(st().phase.kind === 'over' && /Computer/.test(p1.$('fsSub').textContent), 'the end; the host is told 💾 keeps the clips on the computer');
  const nDrop = drops().length;
  p1.$('fsAgain').click(); await sleep(80);
  check(drops().length === nDrop && st().phase.kind === 'vshoot', 'play again: the kept clips stay on the server');

  // ---- Reihum Regie ----
  p1.$('abortBtn').click(); p1.$('abortBtn').click(); await sleep(150);
  await start({ spiel: 'film', dreh: 'reihum', runden: 1, zeit: 180, wertung: 'aus' });
  const dir = st().phase.dir, dp = [p1, p2, p4].find(p => p.id === dir), actors = [p1, p2, p4].filter(p => p !== dp);
  check(st().phase.kind === 'vdreh' && /Du führst Regie/.test(dp.$('fsText').textContent) && dp.shown('fsFilm'), 'Reihum Regie: one phone directs and films');
  check(actors.every(p => !p.shown('fsRow') && /führt Regie/.test(p.$('fsText').textContent) && /Spiel mit/.test(p.$('fsSub').textContent) && p.$('fsCap').textContent === dp.$('fsCap').textContent),
    'the others act: the same task, no video button');
  actors[0].send({ t: 'fsClip', clip: 'fremder-clip', key: st().at }); await sleep(30);
  check(st().phase.shots[actors[0].id] === undefined && drops().includes('fremder-clip'), 'an actor\'s clip is refused and dropped');
  await film(dp);
  await until(() => st().phase.kind === 'kino', 3000, 'the director\'s clip: right away the cinema');
  await sleep(40);
  check(st().phase.items.length === 1 && /Deine Regie läuft/.test(dp.$('fsText').textContent) && /Regie: /.test(actors[0].$('fsSub').textContent), 'with that one clip');
  p1.$('fsNext').click(); await sleep(60);
  check(st().phase.kind === 'vdreh' && st().phase.dir !== dir && st().phase.turn === 2, 'the next director');

  }

  // ---- everybody leaves ----
  for (const l of ['c2', 'c4']) bus.disconnect(l);
  await sleep(80);
  check(w.eval('active') !== null, 'one photographer left: the game stays');
  bus.disconnect('c1'); await sleep(100);
  check(w.eval('active') === null, 'nobody left → back to the lobby');

  console.log(process.exitCode ? '❌ Fotosalat-Flow fehlgeschlagen' : '✅ Alle Fotosalat-Flow-Checks bestanden');
  process.exit(process.exitCode || 0);
})();
