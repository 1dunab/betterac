// Münzjagd end to end: the real shell + real controllers in JSDOM. Checks the countdown, the pad (touch and
// keyboard), coins and places, stomping, joining late, a phone reload, leaving, the end, rematch and abort.
const { makeDom, makeBus, visible } = require('./test-helpers');

function fail(msg) { console.error('FEHLER: ' + msg); process.exitCode = 1; }
function check(cond, msg) { if (cond) console.log('✓ ' + msg); else fail(msg); }
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function until(fn, ms, what) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (fn()) return true; await sleep(5); }
  fail('Timeout: ' + what); return false;
}

const SPEED = 3;   // the screen's clock runs 3× faster (the countdown)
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
  touch(id, type, x) {
    const w = cs[l].window, e = new w.Event(type, { bubbles: true, cancelable: true });
    e.changedTouches = [{ identifier: id === 'mjJump' ? 2 : 1, clientX: x || 0, clientY: 0 }];
    w.document.getElementById(id).dispatchEvent(e);
  },
  key(type, key) { const w = cs[l].window; w.document.dispatchEvent(new w.KeyboardEvent(type, { key, bubbles: true, cancelable: true })); }
});
const join = (p, name) => { p.$('nameInput').value = name; p.$('joinBtn').click(); };

(async () => {
  const [p1, p2, p3] = ['c1', 'c2', 'c3'].map(addPhone);
  await sleep(100);
  const w = screen.window;
  check(w.MuenzjagdSim && w.MuenzjagdLevels && w.MuenzjagdRender && typeof w.drawFace === 'function', 'levels.js, sim.js, render.js and the faces are loaded on the screen page');
  const real = w.performance.now.bind(w.performance), t0 = real();
  w.performance.now = () => t0 + (real() - t0) * SPEED;
  const reported = [];
  const origReport = w.reportWinners;
  w.reportWinners = (ids) => { reported.push(ids.slice()); origReport(ids); };
  const T = w.MuenzjagdSim.CONST.T;

  join(p1, 'Anna'); join(p2, 'Ben'); join(p3, 'Cleo');
  await sleep(100);
  const pick = () => [...p1.dom.window.document.querySelectorAll('#gamePicker button')].find(b => b.textContent === '🪙 Münzjagd');
  check(!!pick(), 'Münzjagd is in the game picker');
  pick().click(); await sleep(60);
  check(/Zufallswelt/.test(p1.$('gameSettings').textContent) && /Münzen bis zum Sieg/.test(p1.$('gameSettings').textContent), 'the host sees the settings: world and coins to win');
  p1.send({ t: 'shellConfig', game: 'muenzjagd', cfg: { welt: 'burg', ziel: 5 } });
  await sleep(40);
  p1.$('startBtn').click();
  await sleep(150);
  const dbg = () => w.eval('active && active._debug()');
  const st = () => dbg().state;
  const fig = (p) => dbg().sim.player(p.id);

  // ---- countdown ----
  check(st() && st().phase === 'count' && st().level === 'burg' && st().target === 5 && st().players.length === 3, 'start → countdown in the castle, three figures, five coins to win');
  check([p1, p2, p3].every(p => visible(p.dom) === 'v-muenzjagd'), 'the phones show the pad');
  const s1 = p1.last('mjState');
  check(s1.phase === 'count' && s1.coins === 0 && s1.target === 5 && s1.host === true && p2.last('mjState').host === false && s1.color === w.eval('players[' + p1.id + '].color'), 'mjState: countdown, no coins yet, host, colour');
  check(p1.$('mjPad').classList.contains('off') && /0 \/ 5/.test(p1.$('mjCoins').textContent), 'the pad waits, the bar counts coins');
  await until(() => st().phase === 'play', 6000, 'countdown → play');
  await sleep(30);
  check(p1.last('mjState').phase === 'play' && !p1.$('mjPad').classList.contains('off') && st().coins.length === 1, 'GO: the pad is live and a coin lies there');

  // ---- the pad ----
  p1.touch('mjR', 'touchstart');
  check(fig(p1).ix === 1 && p1.$('mjR').classList.contains('on') && fig(p2).ix === 0, 'thumb on ▶ → the figure runs right');
  p1.touch('mjR', 'touchend');
  check(fig(p1).ix === 0 && !p1.$('mjR').classList.contains('on'), 'thumb lifted → it stops');
  p1.touch('mjL', 'touchstart');
  check(fig(p1).ix === -1 && p1.$('mjL').classList.contains('on'), 'thumb on ◀ → left');
  p1.touch('mjL', 'touchend');
  const y0 = fig(p1).y;
  p1.touch('mjJump', 'touchstart');
  check(fig(p1).jump === true && p1.$('mjJump').classList.contains('on'), 'the jump button is held');
  await until(() => fig(p1).y < y0 - 20, 2000, 'the figure leaves the ground');
  p1.touch('mjJump', 'touchend');
  check(fig(p1).jump === false, 'and released');
  p2.key('keydown', 'd'); p2.key('keydown', ' ');
  check(fig(p2).ix === 1 && fig(p2).jump === true, 'keyboard: D runs right, space jumps');
  p2.key('keyup', 'd'); p2.key('keyup', ' ');
  check(fig(p2).ix === 0 && fig(p2).jump === false, 'keyboard: released');
  p2.send({ t: 'mjIn', x: 'x', j: 0 }); p2.send({ t: 'mjIn', x: 40, j: 1 });
  check(fig(p2).ix === 1 && fig(p2).jump === true, 'nonsense from a phone is clamped');
  p2.send({ t: 'mjIn', x: 0, j: 0 });
  p1.touch('mjR', 'touchstart'); p1.touch('mjR', 'touchmove'); p1.touch('mjR', 'touchmove');
  check(fig(p1).ix === 1, 'a resting thumb keeps running');
  p1.touch('mjR', 'touchend');

  // ---- a coin ----
  const grab = async (p) => { await until(() => st().coins.length > 0, 3000, 'a coin'); const k = st().coins[0], f = fig(p); f.x = k.x; f.y = k.y + T / 2; f.vx = f.vy = 0; const n = f.coins; await until(() => fig(p).coins > n || st().phase === 'over', 2000, 'coin taken'); await sleep(30); };
  await grab(p2);
  check(fig(p2).coins === 1 && p2.last('mjState').coins === 1 && p2.last('mjState').place === 1 && p1.last('mjState').place > 1, 'Ben takes the coin: one coin, first place; the others hear their place');
  check(p2.all('mjFx').some(m => m.k === 'coin') && !p1.all('mjFx').some(m => m.k === 'coin') && /1 \/ 5/.test(p2.$('mjCoins').textContent) && /Platz 1 von 3/.test(p2.$('mjStatus').textContent), 'his phone buzzes and shows it');

  // ---- stomping ----
  const a = fig(p1), v = fig(p3);
  v.x = 7 * T; v.y = 16 * T; v.vx = v.vy = 0; v.ground = true; v.safe = 0;
  a.x = 7 * T + 4; a.y = 16 * T - 90; a.vx = 0; a.vy = 50; a.ground = false;
  await until(() => fig(p3).squash > 0, 2000, 'stomp');
  await sleep(30);
  check(p3.all('mjFx').some(m => m.k === 'flat') && p1.all('mjFx').some(m => m.k === 'stomp') && /Platt/.test(p3.$('mjStatus').textContent), 'Anna lands on Cleo: Cleo is flat and her phone says so');

  // ---- joining late, a phone reload, leaving ----
  const p4 = addPhone('c4');
  await sleep(100); join(p4, 'Dino'); await sleep(150);
  check(visible(p4.dom) === 'v-muenzjagd' && fig(p4) && st().players.length === 4 && p4.last('mjState').phase === 'play', 'Dino joins in the middle and gets a figure and the pad');
  p4.touch('mjR', 'touchstart');
  check(fig(p4).ix === 1, 'the latecomer runs');
  p4.touch('mjR', 'touchend');
  const n0 = p2.all('mjState').length;
  p2.send({ t: 'shellSync' }); await sleep(60);
  check(p2.all('mjState').length > n0 && visible(p2.dom) === 'v-muenzjagd' && p2.last('mjState').coins === 1, 'shellSync (a phone reload) → back on the pad with its coins');
  bus.disconnect('c3'); await sleep(80);
  check(w.eval('active') !== null && st().players.length === 3 && !fig(p3) && p1.last('mjState').of === 3, 'Cleo leaves: her figure is gone, the others play on');

  // ---- the end ----
  fig(p2).coins = 4;
  await grab(p2);
  check(st().phase === 'over' && st().winner === p2.id, 'Ben\'s fifth coin ends the game');
  check(reported.length === 1 && reported[0].join() === String(p2.id), 'the winner is reported for the evening');
  check(p2.last('mjState').won === true && /DU gewinnst/.test(p2.$('mjStatus').textContent) && p1.last('mjState').won === false && /Ben gewinnt/.test(p1.$('mjStatus').textContent), 'the phones know who won');
  check(p1.$('mjAgain').style.display === 'block' && p2.$('mjAgain').style.display === 'none' && p1.$('mjPad').classList.contains('off'), 'only the host gets the rematch button');
  p2.send({ t: 'mjAgain' }); await sleep(40);
  check(st().phase === 'over', 'mjAgain from a guest is ignored');
  // the host leaves on the end screen: the next one gets the button
  bus.disconnect('c1'); await sleep(80);
  check(p2.$('mjAgain').style.display === 'block' && p4.$('mjAgain').style.display === 'none', 'the host leaves: the new host has the rematch button');
  p2.$('mjAgain').click(); await sleep(80);
  check(st().phase === 'count' && st().players.length === 2 && st().players.every(p => p.coins === 0) && p2.last('mjState').coins === 0 && p2.$('mjAgain').style.display === 'none', 'rematch: a fresh countdown with whoever is still there');

  // ---- abort, random world, everybody leaves ----
  p2.$('abortBtn').click(); p2.$('abortBtn').click(); await sleep(150);
  check(w.eval('active') === null && visible(p2.dom) === 'v-shelllobby', 'abort → lobby');
  p2.send({ t: 'shellConfig', game: 'muenzjagd', cfg: { welt: 'zufall', ziel: 10 } }); await sleep(40);
  p2.$('startBtn').click(); await sleep(150);
  check(st() && w.MuenzjagdSim.KEYS.includes(st().level) && st().target === 10, '"Zufallswelt" picks one of the worlds');
  bus.disconnect('c4'); await sleep(80);
  check(w.eval('active') !== null && st().players.length === 1, 'one player may go on alone');
  bus.disconnect('c2'); await sleep(100);
  check(w.eval('active') === null, 'nobody left → back to the lobby');

  console.log(process.exitCode ? '❌ Münzjagd-Flow fehlgeschlagen' : '✅ Alle Münzjagd-Flow-Checks bestanden');
  process.exit(process.exitCode || 0);
})();
