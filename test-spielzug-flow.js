// Spielzug end to end: the real shell + real controllers in JSDOM. Checks planning on the phone (drawing, ink,
// clear, ready), the run and what each phone hears, the clock, joining late, a phone reload, leaving, the end,
// rematch and abort. JSDOM lays nothing out, so a touch's numbers are board units as they are.
const { makeDom, makeBus, visible } = require('./test-helpers');

function fail(msg) { console.error('FEHLER: ' + msg); process.exitCode = 1; }
function check(cond, msg) { if (cond) console.log('✓ ' + msg); else fail(msg); }
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function until(fn, ms, what) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (fn()) return true; await sleep(5); }
  fail('Timeout: ' + what); return false;
}

const SPEED = 4;   // the screen's clock runs 4× faster (planning time, the run, the pause after it)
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
    w.document.getElementById('szWrap').dispatchEvent(e);
  },
  // draw a route through these board points with one finger
  draw(pts) { pts.forEach((p, i) => this.touch(i ? 'touchmove' : 'touchstart', p[0], p[1])); this.touch('touchend', pts[pts.length - 1][0], pts[pts.length - 1][1]); }
});
const join = (p, name) => { p.$('nameInput').value = name; p.$('joinBtn').click(); };

(async () => {
  const [p1, p2, p3] = ['c1', 'c2', 'c3'].map(addPhone);
  await sleep(100);
  const w = screen.window;
  check(w.SpielzugRules && w.SpielzugRender && p1.dom.window.SpielzugRules, 'rules.js is loaded on the screen and on the phones, render.js on the screen');
  const real = w.performance.now.bind(w.performance), t0 = real();
  w.performance.now = () => t0 + (real() - t0) * SPEED;
  const reported = [];
  const origReport = w.reportWinners;
  w.reportWinners = (ids) => { reported.push(ids.slice()); origReport(ids); };
  const C = w.SpielzugRules.CONST;

  join(p1, 'Anna'); join(p2, 'Ben'); join(p3, 'Cleo');
  await sleep(100);
  const pick = () => [...p1.dom.window.document.querySelectorAll('#gamePicker button')].find(b => b.textContent === '📋 Spielzug');
  check(!!pick(), 'Spielzug is in the game picker');
  pick().click(); await sleep(60);
  p1.send({ t: 'shellConfig', game: 'spielzug', cfg: { zuege: 4, zeit: 10 } });
  await sleep(40);
  p1.$('startBtn').click();
  await sleep(150);
  const dbg = () => w.eval('active && active._debug()');
  const st = () => dbg().state;
  const tok = (p) => dbg().rules.token(p.id);

  // ---- planning ----
  check(st() && st().phase === 'plan' && st().turn === 1 && st().turns === 4 && st().tokens.length === 3 && st().planMs === 10000, 'start → planning turn 1 of 4, three magnets, ten seconds');
  check([p1, p2, p3].every(p => visible(p.dom) === 'v-spielzug'), 'the phones show the board');
  const pl = p1.last('szPlan');
  check(pl.me === p1.id && pl.tokens.length === 3 && pl.balls.length === 4 && pl.guards.length === 0 && pl.host === true && p2.last('szPlan').host === false && pl.ms > 8000 && pl.ms <= 10000, 'szPlan: who I am, the magnets, the balls, the time');
  const mine = pl.tokens.find(t => t[0] === p1.id);
  check(Math.abs(mine[1] - tok(p1).x) < 1 && mine[3] === w.eval('players[' + p1.id + '].color') && mine[4] === 'A', 'each magnet with place, colour and initial');
  check(/Zug 1\/4/.test(p1.$('szTitle').textContent) && p1.$('szReady').style.display === '' && p1.$('szClear').disabled === true, 'the phone offers "Fertig"; nothing to clear yet');

  // a ball right on Anna's way, Cleo right in Ben's
  const a = tok(p1), b = tok(p2), c = tok(p3);
  st().balls.length = 0; st().balls.push({ x: a.x, y: a.y + 80, v: 1 });
  p1.draw([[a.x, a.y + 40], [a.x, a.y + 120]]);
  check(tok(p1).route.length === 3 && Math.abs(tok(p1).len - 120) < 1 && !tok(p1).ready, 'Anna draws: the screen has her route');
  check(p1.$('szInk').style.width === '80%' && p1.$('szClear').disabled === false, 'the ink bar shrinks');
  p1.$('szClear').click();
  check(tok(p1).route.length === 1 && p1.$('szInk').style.width === '100%', '"Neu" wipes it');
  p1.draw([[a.x, a.y + 40], [a.x, a.y + 120]]);
  p1.draw([[a.x, a.y + 400], [a.x, a.y + 40]]);
  check(Math.abs(tok(p1).len - C.INK) < 2 && p1.$('szInk').style.width === '0%', 'going on continues the route, until the ink is gone');
  p1.draw([[a.x, a.y]]);
  check(Math.abs(tok(p1).len - C.INK) < 2, 'without ink nothing more is drawn');
  p1.$('szClear').click(); p1.draw([[a.x, a.y + 120]]);
  p2.send({ t: 'szRoute', p: 'quatsch' }); p2.send({ t: 'szRoute', p: [[NaN, 1], 'x', [1e9, -1e9]] });
  check(tok(p2).route.length === 2 && tok(p2).len <= C.INK + 1e-6, 'nonsense from a phone is cut down to a legal route');
  p2.$('szClear').click();
  // Ben runs into Cleo, who stands
  c.x = b.x + 100; c.y = b.y; c.route = [[c.x, c.y]];
  p2.draw([[b.x + 150, b.y]]);
  p1.$('szReady').click();
  check(tok(p1).ready === true && p1.$('szReady').style.display === 'none' && /Fertig/.test(p1.$('szStatus').textContent), 'Anna is ready: the buttons go');
  p1.draw([[5, 5]]);
  check(Math.abs(tok(p1).len - 120) < 1, 'after "Fertig" the route is fixed');
  check(st().phase === 'plan' && st().left > 2000, 'the others are still drawing');
  p2.$('szReady').click(); p3.$('szReady').click();
  check(/bleibst stehen/.test(p3.$('szStatus').textContent), 'who drew nothing stays where they are');

  // ---- the run ----
  await until(() => st().phase === 'run', 2000, 'everybody ready → run');
  await sleep(20);
  check(p1.last('szRun') && /Fernseher/.test(p1.$('szStatus').textContent) && p1.$('szInkBar').style.visibility === 'hidden', 'the phones say: look at the TV');
  await until(() => st().phase === 'show', 5000, 'run → show');
  await sleep(30);
  check(tok(p1).pts === 1 && p1.all('szFx').some(m => m.k === 'ball') && p1.last('szShow').gain === 1 && p1.last('szShow').pts === 1 && p1.last('szShow').place === 1, 'Anna ran over the ball: +1, first place, her phone buzzed');
  check(/\+1/.test(p1.$('szStatus').textContent) && /⚽ 1/.test(p1.$('szPts').textContent), 'and shows it');
  check(tok(p2).st === 'crash' && tok(p3).st === 'crash' && p2.all('szFx').some(m => m.k === 'crash') && p3.all('szFx').some(m => m.k === 'crash') && p2.last('szShow').gain === 0 && p2.last('szShow').place === 2, 'Ben ran into Cleo: both phones hear the crash');

  // ---- next turn; the clock alone starts the run ----
  await until(() => st().phase === 'plan' && st().turn === 2, 3000, 'turn 2');
  await sleep(30);
  const pl2 = p1.last('szPlan');
  check(pl2.turn === 2 && pl2.route.length === 0 && pl2.ready === false && pl2.pts === 1 && Math.abs(pl2.tokens.find(t => t[0] === p1.id)[2] - tok(p1).y) < 1 && p1.$('szReady').style.display === '', 'turn 2: a fresh board with the magnets where they stopped');
  p3.draw([[tok(p3).x, tok(p3).y + 30]]);

  // joining late, and a phone reload, while planning
  const p4 = addPhone('c4');
  await sleep(100); join(p4, 'Dino'); await sleep(150);
  check(visible(p4.dom) === 'v-spielzug' && tok(p4) && st().tokens.length === 4 && p4.last('szPlan') && p4.last('szPlan').me === p4.id, 'Dino joins while the others plan: he gets a magnet and the board');
  const n0 = p3.all('szPlan').length;
  p3.send({ t: 'shellSync' }); await sleep(60);
  check(p3.all('szPlan').length === n0 + 1 && p3.last('szPlan').route.length === 1 && visible(p3.dom) === 'v-spielzug', 'shellSync (a phone reload) → the board again, with the route drawn so far');
  await until(() => st().phase !== 'plan', 4000, 'the clock starts the run');
  check(Math.abs(tok(p3).len - 30) < 1 && tok(p3).st !== 'idle', 'time up: what is drawn runs');
  await until(() => st().phase === 'plan' && st().turn === 3, 6000, 'turn 3');
  await sleep(30);
  check(st().guards.length === 1 && p1.last('szPlan').guards.length === 1 && p1.last('szPlan').guards[0].length >= 1, 'turn 3: a defender, and the phones know its way');

  // joining during a run, leaving
  [p1, p2, p3, p4].forEach(p => p.$('szReady').click());
  tok(p1).route = [[tok(p1).x, tok(p1).y], [tok(p1).x, tok(p1).y + (tok(p1).y > 270 ? -300 : 300)]]; tok(p1).len = 300;
  await until(() => st().phase === 'run', 2000, 'run 3');
  const p5 = addPhone('c5');
  await sleep(60); join(p5, 'Eva'); await sleep(100);
  check(visible(p5.dom) === 'v-spielzug' && tok(p5) && (p5.last('szRun') || p5.last('szShow')) && !p5.last('szPlan') && p5.$('szReady').style.display === 'none', 'Eva joins during a run: she waits for the next turn');
  bus.disconnect('c3'); await sleep(80);
  check(w.eval('active') !== null && !tok(p3) && st().tokens.length === 4, 'Cleo leaves: her magnet is gone, the others play on');

  // ---- the end ----
  await until(() => st().phase === 'plan' && st().turn === 4, 8000, 'turn 4');
  await sleep(30);
  check(p5.last('szPlan') && p5.last('szPlan').turn === 4, 'Eva is in from the next turn');
  tok(p2).pts = 7;
  [p1, p2, p4, p5].forEach(p => p.$('szReady').click());
  await until(() => st().phase === 'over', 8000, 'over');
  await sleep(30);
  check(st().winners.join() === String(p2.id) && reported.length === 1 && reported[0].join() === String(p2.id), 'after the last turn Ben has the most points: reported for the evening');
  check(p2.last('szEnd').won === true && /DU gewinnst/.test(p2.$('szStatus').textContent) && p1.last('szEnd').won === false && /Ben gewinnt/.test(p1.$('szStatus').textContent), 'the phones know who won');
  check(p1.$('szAgain').style.display === '' && p2.$('szAgain').style.display === 'none' && p1.$('szReady').style.display === 'none', 'only the host gets the rematch button');
  p2.send({ t: 'szAgain' }); await sleep(40);
  check(st().phase === 'over', 'szAgain from a guest is ignored');
  bus.disconnect('c1'); await sleep(80);
  check(p2.$('szAgain').style.display === '' && p4.$('szAgain').style.display === 'none', 'the host leaves: the new host has the rematch button');
  p2.$('szAgain').click(); await sleep(80);
  check(st().phase === 'plan' && st().turn === 1 && st().tokens.length === 3 && st().tokens.every(t => t.pts === 0) && p2.last('szPlan').turn === 1 && p2.$('szAgain').style.display === 'none', 'rematch: turn 1 again with whoever is still there');

  // ---- abort, everybody leaves ----
  p2.$('abortBtn').click(); p2.$('abortBtn').click(); await sleep(150);
  check(w.eval('active') === null && visible(p2.dom) === 'v-shelllobby', 'abort → lobby');
  p2.$('startBtn').click(); await sleep(150);
  bus.disconnect('c4'); bus.disconnect('c5'); await sleep(80);
  check(w.eval('active') !== null && st().tokens.length === 1, 'one player may go on alone');
  bus.disconnect('c2'); await sleep(100);
  check(w.eval('active') === null, 'nobody left → back to the lobby');

  console.log(process.exitCode ? '❌ Spielzug-Flow fehlgeschlagen' : '✅ Alle Spielzug-Flow-Checks bestanden');
  process.exit(process.exitCode || 0);
})();
