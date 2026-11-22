// Maskenball end to end: the real shell + real controllers in JSDOM. Checks the map at the start of a round,
// the stick, show cases, tearing masks off (a guest, a player), spotlights, the end of a round, joining
// late, a phone reload, leaving, the end, rematch and abort.
// JSDOM lays nothing out, so a touch's numbers on the stick are the stick's deflection as they are (−1 … 1).
const { makeDom, makeBus, visible } = require('./test-helpers');

function fail(msg) { console.error('FEHLER: ' + msg); process.exitCode = 1; }
function check(cond, msg) { if (cond) console.log('✓ ' + msg); else fail(msg); }
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function until(fn, ms, what) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (fn()) return true; await sleep(5); }
  fail('Timeout: ' + what); return false;
}

const bus = makeBus();
const screen = makeDom('screen.html', 'screen', bus, 'screen');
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
  all: (t) => bus.handlers[l].inbox.filter(m => m.t === t),
  last(t) { return this.all(t).pop(); },
  send: (data) => bus.fromClient(l, JSON.stringify({ type: 'message', to: 0, data })),
  touch(type, x, y) {
    const w = cs[l].window, e = new w.Event(type, { bubbles: true, cancelable: true });
    e.changedTouches = [{ identifier: 1, clientX: x || 0, clientY: y || 0 }];
    w.document.getElementById('mbStick').dispatchEvent(e);
  }
});
const join = (p, name) => { p.$('nameInput').value = name; p.$('joinBtn').click(); };

(async () => {
  const [p1, p2, p3] = ['c1', 'c2', 'c3'].map(addPhone);
  await sleep(100);
  const w = screen.window;
  check(w.MaskenballSim && w.MaskenballRender && !p1.dom.window.MaskenballSim, 'sim.js and render.js are loaded on the screen only');
  const reported = [];
  const origReport = w.reportWinners;
  w.reportWinners = (ids) => { reported.push(ids.slice()); origReport(ids); };
  const C = w.MaskenballSim.CONST;
  C.COUNT_MS = 600; C.SHOW_MS = 500;      // short countdown and pause between rounds

  join(p1, 'Anna'); join(p2, 'Ben'); join(p3, 'Cleo');
  await sleep(100);
  const pick = () => [...p1.dom.window.document.querySelectorAll('#gamePicker button')].find(b => b.textContent === '🎭 Maskenball');
  check(!!pick(), 'Maskenball is in the game picker');
  pick().click(); await sleep(60);
  p1.send({ t: 'shellConfig', game: 'maskenball', cfg: { siege: 2, zeit: 45 } });
  await sleep(40);
  p1.$('startBtn').click();
  await sleep(100);
  const dbg = () => w.eval('active && active._debug()');
  const st = () => dbg().state;
  const pl = (p) => dbg().sim.player(p.id);
  const fig = (p) => st().figs[pl(p).fig];
  const freeze = () => st().figs.forEach(f => { if (!f.pid) { f.walk = false; f.wait = 1e9; f.x = 480; f.y = 300; } });

  // ---- the countdown: which figure am I? ----
  check(st() && st().round === 1 && st().target === 2 && st().roundMs === 45000 && st().figs.length === 22 && st().players.length === 3, 'start → round 1, 22 figures, two round wins to win');
  check([p1, p2, p3].every(p => visible(p.dom) === 'v-maskenball'), 'the phones show the pad');
  const s0 = p1.all('mbState')[0], m0 = p1.last('mbMap');
  check(s0.phase === 'count' && s0.round === 1 && s0.target === 2 && s0.shots === C.SHOTS && s0.gems.length === 5 && s0.host === true && p2.all('mbState')[0].host === false, 'mbState: the round, the tries, no jewels yet');
  check(m0 && m0.figs.length === 22 && m0.me === pl(p1).fig && m0.cases.length === 5 && p2.last('mbMap').me === pl(p2).fig && m0.me !== p2.last('mbMap').me, 'mbMap: everybody learns which figure is theirs, and only theirs');
  check(/DU/.test(p1.$('mbStatus').textContent) && p1.$('mbHit').disabled === true && /Runde 1/.test(p1.$('mbTitle').textContent) && /0\/2/.test(p1.$('mbWins').textContent), 'the phone says: that is you');
  await until(() => st().phase === 'play', 3000, 'go');
  await sleep(30);
  check(p1.last('mbState').phase === 'play' && p1.$('mbHit').disabled === false && /unauffällig/.test(p1.$('mbStatus').textContent), 'go: the mask button wakes up');
  freeze();

  // ---- the stick ----
  fig(p1).x = 300; fig(p1).y = 300;
  p1.touch('touchstart', 1, 0);
  check(pl(p1).ix === 1 && pl(p1).iy === 0, 'pushing the stick right reaches the TV');
  await sleep(300);
  check(fig(p1).x > 310 && Math.abs(fig(p1).y - 300) < 0.01, 'and the figure strolls right');
  p1.touch('touchmove', 3, 4);
  await sleep(80);
  p1.touch('touchmove', 0, 8);
  check(Math.abs(pl(p1).ix) < 0.01 && pl(p1).iy === 1, 'the stick is clamped to its circle');
  p1.touch('touchend', 0, 0);
  check(pl(p1).ix === 0 && pl(p1).iy === 0, 'letting go stops');
  p2.send({ t: 'mbIn', x: 'links', y: {} });
  check(pl(p2).ix === 0 && pl(p2).iy === 0, 'nonsense from a phone is standing still');
  const key = (p, type, k) => p.dom.window.dispatchEvent(new p.dom.window.KeyboardEvent(type, { key: k }));
  key(p2, 'keydown', 'a'); check(pl(p2).ix === -1, 'keyboard (for trying it at a desk): A walks left');
  key(p2, 'keyup', 'a'); check(pl(p2).ix === 0, 'and stops');

  // ---- show cases ----
  const c0 = st().cases[0];
  fig(p1).x = c0.x; fig(p1).y = c0.y + 8;
  await until(() => pl(p1).n === 1, 1000, 'jewel');
  await sleep(30);
  check(p1.last('mbState').gems[0] === true && p1.all('mbFx').some(m => m.k === 'ding') && p1.$('mbGems').children[0].classList.contains('on') && !p1.$('mbGems').children[1].classList.contains('on') && /1\/5/.test(p1.$('mbCount').textContent), 'at a show case: a jewel, and the phone lights it up');
  check(!p2.all('mbFx').length && p2.last('mbState').gems.every(x => !x), 'nobody else is told');

  // ---- where am I? ----
  const maps = p1.all('mbMap').length;
  p1.$('mbWhere').click(); await sleep(30);
  check(p1.all('mbMap').length === maps + 1 && p1.last('mbMap').me === pl(p1).fig, '"Wo bin ich?" brings a fresh map');
  p1.$('mbWhere').click(); await sleep(30);
  check(p1.all('mbMap').length === maps + 1, 'but not twice in a row');

  // ---- tearing masks off ----
  fig(p1).x = 100; fig(p1).y = 400; fig(p2).x = 700; fig(p2).y = 100; fig(p3).x = 800; fig(p3).y = 400;
  p1.$('mbHit').click(); await sleep(30);
  check(pl(p1).shots === C.SHOTS && p1.all('mbFx').some(m => m.k === 'miss') && /Reichweite/.test(p1.$('mbStatus').textContent), 'nobody near: a grab at the air');
  pl(p1).cd = 0;
  const guest = st().figs.find(f => !f.pid);
  guest.x = 130; guest.y = 400;
  p1.$('mbHit').click(); await sleep(30);
  check(pl(p1).exposed === true && pl(p1).shots === C.SHOTS - 1 && guest.st === 'down' && p1.last('mbState').exposed === true && p1.all('mbFx').some(m => m.k === 'guest') && /DEINE Maske/.test(p1.$('mbStatus').textContent), 'a harmless guest: Anna\'s own mask is off, and her phone says so');
  check(p1.$('mbShots').textContent === '🎭', 'one try left');
  // Ben catches Anna
  fig(p2).x = 100 + 25; fig(p2).y = 400;
  p2.$('mbHit').click(); await sleep(30);
  check(pl(p1).out === true && pl(p1).by === p2.id && p1.last('mbState').out === true && p1.last('mbState').by === 'Ben' && p1.all('mbFx').some(m => m.k === 'out') && p2.all('mbFx').some(m => m.k === 'hit'), 'Ben tears Anna\'s mask off: she is out, both phones know');
  await sleep(2700);    // the phones' short notes fade
  check(/Ben hat dich enttarnt/.test(p1.$('mbStatus').textContent) && p1.$('mbHit').disabled === true && p1.$('mbWhere').disabled === true && /unauffällig/.test(p2.$('mbStatus').textContent), 'Anna\'s phone: out, no more grabbing');
  const sx = pl(p1).spot.x;
  p1.touch('touchstart', 1, 0); await sleep(200); p1.touch('touchend', 0, 0);
  check(pl(p1).spot.x > sx + 20 && fig(p1).st === 'down', 'her stick now moves a spotlight');
  check(st().phase === 'play', 'Ben and Cleo play on');

  // joining late, and a phone reload
  const p4 = addPhone('c4');
  await sleep(100); join(p4, 'Dino'); await sleep(150);
  check(visible(p4.dom) === 'v-maskenball' && pl(p4) && pl(p4).waiting && p4.last('mbState') && p4.last('mbState').waiting === true && /nächsten Runde/.test(p4.$('mbStatus').textContent) && p4.$('mbHit').disabled === true, 'Dino joins during a round: he waits (with a spotlight)');
  const n0 = p2.all('mbState').length;
  p2.send({ t: 'shellSync' }); await sleep(60);
  check(p2.all('mbState').length === n0 + 1 && p2.last('mbState').phase === 'play' && visible(p2.dom) === 'v-maskenball' && p2.$('mbHit').disabled === false, 'shellSync (a phone reload) → the state again');

  // ---- the round ends: Ben takes all five jewels ----
  for (const c of st().cases) { fig(p2).x = c.x; fig(p2).y = c.y + 6; await until(() => pl(p2).gems[st().cases.indexOf(c)] || st().phase !== 'play', 1000, 'jewel'); }
  await until(() => st().phase !== 'play', 1000, 'round over');
  await sleep(30);
  check(pl(p2).wins === 1 && st().reason === 'gems' && p2.last('mbState').phase === 'show' && p2.last('mbState').won === true && p3.last('mbState').won === false && p3.last('mbState').winners.join() === 'Ben', 'five jewels: the round is Ben\'s');
  check(/geht an dich/.test(p2.$('mbStatus').textContent) && /geht an Ben/.test(p3.$('mbStatus').textContent) && p3.$('mbHit').disabled === true, 'the phones say whose round it was');
  await until(() => st().phase === 'count' && st().round === 2, 3000, 'round 2');
  await sleep(30);
  check(st().figs.length === 24 && !pl(p4).waiting && pl(p4).fig >= 0 && !pl(p1).out && !pl(p1).exposed && p4.last('mbMap').me === pl(p4).fig && p1.last('mbState').round === 2 && p1.last('mbState').out === false, 'round 2: Dino has a figure, Anna is back, everybody gets a new map');
  check(p2.last('mbState').wins === 1 && /1\/2/.test(p2.$('mbWins').textContent) && !p2.$('mbGems').children[0].classList.contains('on'), 'Ben has one win; the jewels start over');

  // ---- leaving; the match ends ----
  await until(() => st().phase === 'play', 3000, 'go 2');
  freeze();
  const f3 = fig(p3);
  bus.disconnect('c3'); await sleep(80);
  check(w.eval('active') !== null && !pl(p3) && st().players.length === 3 && f3.pid === 0 && f3.st === 'ok', 'Cleo leaves: her figure strolls on as a guest');
  fig(p1).x = 200; fig(p1).y = 200; fig(p4).x = 600; fig(p4).y = 400; fig(p2).x = 200 + 30; fig(p2).y = 200;
  p2.$('mbHit').click(); await sleep(30);
  fig(p4).x = 230 + 30; fig(p4).y = 200; pl(p2).cd = 0;
  p2.$('mbHit').click(); await sleep(30);
  check(st().phase === 'show' && st().reason === 'last' && pl(p2).wins === 2, 'Ben unmasks both others: last one standing, second round win');
  await until(() => st().phase === 'over', 3000, 'over');
  await sleep(30);
  check(st().winners.join() === String(p2.id) && reported.length === 1 && reported[0].join() === String(p2.id), 'two wins: Ben wins the match, reported for the evening');
  check(p2.last('mbState').phase === 'over' && p2.last('mbState').won === true && /DU gewinnst/.test(p2.$('mbStatus').textContent) && /Ben gewinnt/.test(p1.$('mbStatus').textContent), 'the phones know who won');
  check(p1.$('mbAgain').style.display === '' && p2.$('mbAgain').style.display === 'none' && p1.$('mbHit').style.display === 'none', 'only the host gets the rematch button');
  p2.send({ t: 'mbAgain' }); await sleep(40);
  check(st().phase === 'over', 'mbAgain from a guest is ignored');
  bus.disconnect('c1'); await sleep(80);
  check(p2.$('mbAgain').style.display === '' && p4.$('mbAgain').style.display === 'none', 'the host leaves: the new host has the rematch button');
  p2.$('mbAgain').click(); await sleep(80);
  check(st().phase === 'count' && st().round === 1 && st().players.length === 2 && st().players.every(p => p.wins === 0) && p2.last('mbState').round === 1 && p2.$('mbAgain').style.display === 'none' && p2.last('mbMap').me === pl(p2).fig, 'rematch: round 1 again with whoever is still there');

  // ---- abort, everybody leaves ----
  p2.$('abortBtn').click(); p2.$('abortBtn').click(); await sleep(150);
  check(w.eval('active') === null && visible(p2.dom) === 'v-shelllobby', 'abort → lobby');
  p2.$('startBtn').click(); await sleep(150);
  bus.disconnect('c4'); await sleep(80);
  check(w.eval('active') !== null && st().players.length === 1, 'one player may go on alone');
  bus.disconnect('c2'); await sleep(100);
  check(w.eval('active') === null, 'nobody left → back to the lobby');

  console.log(process.exitCode ? '❌ Maskenball-Flow fehlgeschlagen' : '✅ Alle Maskenball-Flow-Checks bestanden');
  process.exit(process.exitCode || 0);
})();
