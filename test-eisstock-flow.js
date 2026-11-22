// Eisstock end to end: the real shell + real controllers in JSDOM. Checks pulling on the phone (direction,
// power, a slip of the finger, the reload), what the phones hear, scoring, joining late, a phone reload,
// leaving, the end, rematch and abort.
// JSDOM lays nothing out, so a touch's numbers are the pull as it is: 1 unit = full power.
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
    w.document.getElementById('esBox').dispatchEvent(e);
  },
  // put a finger down, pull by (dx, dy), let go
  pull(dx, dy) { this.touch('touchstart', 0, 0); this.touch('touchmove', dx, dy); this.touch('touchend', dx, dy); }
});
const join = (p, name) => { p.$('nameInput').value = name; p.$('joinBtn').click(); };

(async () => {
  const [p1, p2, p3] = ['c1', 'c2', 'c3'].map(addPhone);
  await sleep(100);
  const w = screen.window;
  check(w.EisstockSim && w.EisstockRender && !p1.dom.window.EisstockSim, 'sim.js and render.js are loaded on the screen only');
  const reported = [];
  const origReport = w.reportWinners;
  w.reportWinners = (ids) => { reported.push(ids.slice()); origReport(ids); };
  const C = w.EisstockSim.CONST;
  C.COUNT_MS = 400; C.SHOW_MS = 600; C.RELOAD_MS = 150;     // short pauses

  join(p1, 'Anna'); join(p2, 'Ben'); join(p3, 'Cleo');
  await sleep(100);
  const pick = () => [...p1.dom.window.document.querySelectorAll('#gamePicker button')].find(b => b.textContent === '🥌 Eisstock');
  check(!!pick(), 'Eisstock is in the game picker');
  pick().click(); await sleep(60);
  p1.send({ t: 'shellConfig', game: 'eisstock', cfg: { kehren: 2, steine: 2 } });
  await sleep(40);
  p1.$('startBtn').click();
  await sleep(100);
  const dbg = () => w.eval('active && active._debug()');
  const st = () => dbg().state;
  const pl = (p) => dbg().sim.player(p.id);
  const stonesOf = (p) => st().stones.filter(s => s.id === p.id);

  // ---- the countdown ----
  check(st() && st().round === 1 && st().rounds === 2 && st().perRound === 2 && st().players.length === 3, 'start → end 1 of 2, two stones each');
  check([p1, p2, p3].every(p => visible(p.dom) === 'v-eisstock'), 'the phones show the ice');
  const s0 = p1.all('esState')[0];
  check(s0.phase === 'count' && s0.left === 2 && s0.per === 2 && s0.host === true && p2.all('esState')[0].host === false && s0.ang > 0.2 && Math.abs(p2.all('esState')[0].ang) < 0.001 && p3.all('esState')[0].ang < -0.2 && s0.need > p2.all('esState')[0].need, 'esState: stones, and the push that reaches the house from each place');
  check(/Kehre 1\/2/.test(p1.$('esTitle').textContent) && /2 Steine/.test(p1.$('esStatus').textContent), 'the phone names the end');
  p1.pull(0, -0.4);
  check(st().stones.length === 0, 'no pushing during the countdown');
  await until(() => st().phase === 'play', 3000, 'go');
  await sleep(30);
  check(p1.last('esState').phase === 'play' && /Zieh nach vorn/.test(p1.$('esStatus').textContent), 'go: the phones say pull');

  // ---- pulling ----
  p2.pull(0, -0.03);
  check(st().stones.length === 0 && pl(p2).left === 2, 'a tiny pull is a slip of the finger');
  p2.pull(0.2, 0.5);
  check(st().stones.length === 0, 'pulling backwards does nothing');
  const need = p2.last('esState').need;
  p2.pull(0, -need);
  check(stonesOf(p2).length === 1 && pl(p2).left === 1 && Math.abs(stonesOf(p2)[0].vx) < 1e-6 && stonesOf(p2)[0].vy < 0 && p2.last('esState').left === 1, 'Ben pulls straight ahead with the power the phone suggests: his stone is on the ice');
  p2.pull(0, -0.3);
  check(stonesOf(p2).length === 1 && /Moment/.test(p2.$('esStatus').textContent), 'the next stone is not ready at once');
  p1.pull(3, -3);
  check(stonesOf(p1).length === 1 && Math.abs(stonesOf(p1)[0].vx + stonesOf(p1)[0].vy) < 1 && Math.abs(Math.hypot(stonesOf(p1)[0].vx, stonesOf(p1)[0].vy) - C.VMAX) < 5, 'a long diagonal pull: full power, diagonally');
  p3.send({ t: 'esFlick', x: 'a', y: null, p: 9 }); p3.send({ t: 'esFlick' });
  check(stonesOf(p3).length === 0 && pl(p3).left === 2, 'nonsense from a phone is no push');
  await until(() => stonesOf(p1)[0].out, 4000, 'out');
  await sleep(30);
  check(p1.all('esFx').some(m => m.k === 'out') && /Zu fest/.test(p1.$('esStatus').textContent), 'full power slides off the far end: the phone says so');
  await until(() => !dbg().sim.moving(), 5000, 'still');
  const b1 = stonesOf(p2)[0];
  check(Math.hypot(b1.x - C.HOUSE.x, b1.y - C.HOUSE.y) < 5, 'Ben\'s stone lies in the centre of the house');
  check(st().phase === 'play', 'stones are left in hands: the end goes on');

  // joining late, and a phone reload
  const p4 = addPhone('c4');
  await sleep(100); join(p4, 'Dino'); await sleep(150);
  check(visible(p4.dom) === 'v-eisstock' && pl(p4) && pl(p4).left === 2 && p4.last('esState') && p4.last('esState').phase === 'play' && p4.last('esState').left === 2, 'Dino joins during an end: he gets stones');
  check(p1.last('esState').of === 4 && p1.last('esState').ang !== s0.ang, 'and everybody\'s place moves together');
  const n0 = p2.all('esState').length;
  p2.send({ t: 'shellSync' }); await sleep(60);
  check(p2.all('esState').length === n0 + 1 && p2.last('esState').left === 1 && visible(p2.dom) === 'v-eisstock', 'shellSync (a phone reload) → the state again');

  // ---- everybody pushes the rest; the end is scored ----
  await sleep(200);
  p1.pull(0, -0.05 - 0.02); p2.pull(-1, -0.2); p3.pull(0, -0.1); await sleep(200); p3.pull(0, -0.1); p4.pull(0, -0.1); await sleep(200); p4.pull(0, -0.1);
  check(st().players.every(p => p.left === 0), 'all stones are pushed');
  check(/Alle Steine geschoben/.test(p3.$('esStatus').textContent), 'the phone has none left');
  // make the outcome certain: Ben's first stone stays in the centre, everything else far from the house
  st().stones.forEach(s => { if (s !== b1) { s.x = 60 + s.n * 30; s.y = 450; s.vx = s.vy = 0; } });
  await until(() => st().phase === 'show', 6000, 'scored');
  await sleep(30);
  check(pl(p2).pts === 3 + C.NEAREST && pl(p1).pts === 0 && p2.last('esState').phase === 'show' && p2.last('esState').gain.pts === 5 && p2.last('esState').gain.near === true && p2.last('esState').place === 1 && p1.last('esState').place === 2, 'Ben\'s stone in the centre: 3 + the bonus for the closest');
  check(/\+5/.test(p2.$('esStatus').textContent) && /👑/.test(p2.$('esStatus').textContent) && /nichts/.test(p1.$('esStatus').textContent) && /5 P/.test(p2.$('esPts').textContent), 'the phones show what the end brought');

  // ---- end 2, leaving, the end of the match ----
  await until(() => st().phase === 'play' && st().round === 2, 4000, 'end 2');
  await sleep(30);
  check(st().stones.length === 0 && p1.last('esState').round === 2 && p1.last('esState').left === 2 && /Kehre 2\/2/.test(p1.$('esTitle').textContent), 'end 2: clean ice, new stones');
  p3.pull(0, -0.2); await sleep(30);
  bus.disconnect('c3'); await sleep(80);
  check(w.eval('active') !== null && !pl(p3) && st().players.length === 3 && stonesOf(p3).length === 0, 'Cleo leaves: her stone is taken off the ice, the others play on');
  st().players.forEach(p => { p.left = 0; });
  await until(() => st().phase === 'over', 8000, 'over');
  await sleep(30);
  check(st().winners.join() === String(p2.id) && reported.length === 1 && reported[0].join() === String(p2.id), 'after the last end Ben has the most points: reported for the evening');
  check(p2.last('esState').phase === 'over' && p2.last('esState').won === true && /DU gewinnst/.test(p2.$('esStatus').textContent) && /Ben gewinnt/.test(p1.$('esStatus').textContent), 'the phones know who won');
  check(p1.$('esAgain').style.display === '' && p2.$('esAgain').style.display === 'none', 'only the host gets the rematch button');
  p2.send({ t: 'esAgain' }); await sleep(40);
  check(st().phase === 'over', 'esAgain from a guest is ignored');
  bus.disconnect('c1'); await sleep(80);
  check(p2.$('esAgain').style.display === '' && p4.$('esAgain').style.display === 'none', 'the host leaves: the new host has the rematch button');
  p2.$('esAgain').click(); await sleep(80);
  check(st().phase === 'count' && st().round === 1 && st().players.length === 2 && st().players.every(p => p.pts === 0) && p2.last('esState').round === 1 && p2.$('esAgain').style.display === 'none', 'rematch: end 1 again with whoever is still there');

  // ---- abort, everybody leaves ----
  p2.$('abortBtn').click(); p2.$('abortBtn').click(); await sleep(150);
  check(w.eval('active') === null && visible(p2.dom) === 'v-shelllobby', 'abort → lobby');
  p2.$('startBtn').click(); await sleep(150);
  bus.disconnect('c4'); await sleep(80);
  check(w.eval('active') !== null && st().players.length === 1, 'one player may go on alone');
  bus.disconnect('c2'); await sleep(100);
  check(w.eval('active') === null, 'nobody left → back to the lobby');

  console.log(process.exitCode ? '❌ Eisstock-Flow fehlgeschlagen' : '✅ Alle Eisstock-Flow-Checks bestanden');
  process.exit(process.exitCode || 0);
})();
