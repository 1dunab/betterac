// Rule tests for Spielzug (rules.js): routes and ink, the turn (plan → run → show), balls, crashes, walls,
// defenders, the end, joining and leaving, bots. No DOM.
const R = require('./public/games/spielzug/rules.js');
const C = R.CONST;

let checks = 0;
function fail(msg) { console.error('FEHLER: ' + msg); process.exitCode = 1; }
function ok(cond, msg) { checks++; if (!cond) fail(msg); }
function eq(a, b, msg) { checks++; if (a !== b) fail(msg + ' (expected ' + b + ', got ' + a + ')'); }

const DT = 1 / 60;
const mk = (o) => R.create(Object.assign({ players: [1, 2], turns: 3, planSec: 20, seed: 7, layout: 'frei' }, o));
function until(r, cond, max) {
  const log = [];
  for (let t = 0; t < (max || 60) && !cond(r); t += DT) log.push(...r.step(DT));
  ok(cond(r), 'until: reached in time');
  return log;
}
const toPhase = (r, ph) => until(r, (x) => x.state.phase === ph);
// put a magnet somewhere and clear the board of balls, so a test has it to itself
function put(r, id, x, y) { const t = r.token(id); t.x = x; t.y = y; t.route = [[x, y]]; t.len = 0; return t; }
const noBalls = (r) => { r.state.balls.length = 0; };
const run = (r, sec) => { const log = []; for (let t = 0; t < sec - 1e-9; t += DT) log.push(...r.step(DT)); return log; };
// everybody ready → the run, to its end (a run in which nobody moves is over within a tick)
function play(r) { r.state.tokens.forEach(t => r.setReady(t.id, true)); return toPhase(r, 'show'); }

// ---- the board ----
for (const key of Object.keys(R.LAYOUTS)) for (let n = 1; n <= 8; n++) {
  const r = mk({ players: Array.from({ length: n }, (x, i) => i + 1), layout: key, seed: n });
  const ts = r.state.tokens;
  ok(ts.every(t => !R.hitsWall(r.state.walls, t.x, t.y, C.TOKEN_R) && t.x >= C.TOKEN_R && t.x <= C.W - C.TOKEN_R && t.y >= C.TOKEN_R && t.y <= C.H - C.TOKEN_R), key + '/' + n + ': magnets start on the board, off the walls');
  ok(ts.every(a => ts.every(b => a === b || Math.hypot(a.x - b.x, a.y - b.y) > C.TOKEN_R * 2 + 10)), key + '/' + n + ': and apart from each other');
  ok(r.state.balls.length === Math.max(3, Math.min(7, n + 1)) && r.state.balls.every(b => !R.hitsWall(r.state.walls, b.x, b.y, C.BALL_R) && ts.every(t => Math.hypot(t.x - b.x, t.y - b.y) > C.TOKEN_R + C.BALL_R)), key + '/' + n + ': balls lie free, one more than players (3 to 7)');
}
ok(Object.keys(R.LAYOUTS).includes(R.create({ players: [1], seed: 3 }).state.layout) && R.create({ players: [1], layout: 'nope', seed: 3 }).state.layout !== 'nope', 'without a layout one is drawn');

// ---- routes and ink ----
{
  const from = [100, 100];
  let c = R.clip([[200, 100], [200, 200]], from);
  eq(JSON.stringify(c), '[[100,100],[200,100],[200,200]]', 'a route starts at the magnet');
  c = R.clip([[900, 100], [900, 500]], from);
  ok(Math.abs(R.lengthOf(c) - C.INK) < 1e-6 && c.length === 2 && Math.abs(c[1][0] - 700) < 1e-6, 'and ends where the ink runs out');
  c = R.clip([[-50, -50], [2000, 100]], from);
  ok(c.every(p => p[0] >= C.TOKEN_R && p[0] <= C.W - C.TOKEN_R && p[1] >= C.TOKEN_R && p[1] <= C.H - C.TOKEN_R), 'it stays on the board');
  eq(R.clip([[101, 100], [100, 101], 'x', [NaN, 3], null, [1], { x: 1 }], from).length, 1, 'tiny steps and nonsense are dropped');
  eq(R.clip('hallo', from).length, 1, 'no array: no route');
  ok(R.clip(Array.from({ length: 5000 }, (x, i) => [100 + (i % 2) * 5, 100]), from).length <= 160, 'a route has a limited number of points');
  const a = R.along([[0, 0], [100, 0], [100, 100]], 150);
  ok(a[0] === 100 && a[1] === 50 && R.along([[0, 0], [10, 0]], 99)[0] === 10, 'along a route: by distance, stopping at its end');
}

// ---- planning ----
{
  const r = mk();
  eq(r.state.phase, 'plan', 'a game starts with planning');
  eq(r.state.left, 20000, 'with the time from the settings');
  const t = r.token(1), x0 = t.x, y0 = t.y;
  const route = r.setRoute(1, [[x0 + 100, y0]]);
  ok(route.length === 2 && t.len === 100 && !t.ready, 'a route is kept, the magnet waits');
  eq(r.setRoute(9, [[1, 1]]), null, 'no magnet, no route');
  run(r, 1);
  ok(r.state.phase === 'plan' && t.x === x0, 'nothing moves while planning');
  r.setReady(1, true);
  ok(r.state.left > 1000, 'one of two ready: the clock runs on');
  r.setReady(2, true);
  ok(r.state.left <= C.READY_MS, 'everybody ready: a short breath');
  const log = toPhase(r, 'run');
  ok(log.some(e => e.t === 'run') && t.st === 'move' && r.token(2).st === 'idle', 'then the run: who drew moves, who did not stands');
  eq(r.setRoute(1, [[5, 5]]), null, 'no drawing during the run');
  // the clock alone starts the run too
  const r2 = mk({ planSec: 5 });
  r2.setRoute(1, [[400, 300]]);
  const l2 = until(r2, (x) => x.state.phase === 'run', 6);
  ok(l2.some(e => e.t === 'run') && r2.state.phase === 'run', 'time up: the run starts with what is drawn');
}

// ---- running, balls ----
{
  const r = mk(); noBalls(r);
  const t = put(r, 1, 100, 270); put(r, 2, 800, 100);
  r.state.balls.push({ x: 300, y: 270, v: 1 }, { x: 500, y: 270, v: C.GOLD_PTS }, { x: 300, y: 400, v: 1 });
  r.setRoute(1, [[600, 270]]);
  r.state.tokens.forEach(k => r.setReady(k.id, true));
  toPhase(r, 'run');
  const log = run(r, 1);
  ok(Math.abs(t.x - (100 + C.SPEED)) < 4 && t.y === 270, 'a magnet runs along its route at the common speed');
  log.push(...toPhase(r, 'show'));
  const balls = log.filter(e => e.t === 'ball');
  ok(balls.length === 2 && t.pts === 1 + C.GOLD_PTS && t.gain === 1 + C.GOLD_PTS && r.state.balls.length === 1, 'balls on the way are collected: +1, the golden one +' + C.GOLD_PTS);
  ok(Math.abs(t.x - 600) < 1e-6 && t.st === 'done', 'the route ends, the magnet stands');
  eq(r.token(2).pts, 0, 'who stood still got nothing');
  const l2 = toPhase(r, 'plan');
  ok(l2.some(e => e.t === 'plan' && e.turn === 2) && r.state.turn === 2 && r.state.balls.length === 3 && t.gain === 0 && !t.ready && t.len === 0, 'next turn: balls are filled up, routes are gone');
}

// ---- first come, and crashes ----
{
  const r = mk(); noBalls(r);
  const a = put(r, 1, 300, 270), b = put(r, 2, 560, 270);
  r.state.balls.push({ x: 420, y: 270, v: 1 });
  r.setRoute(1, [[420, 270]]); r.setRoute(2, [[420, 270]]);
  const log = play(r);
  ok(a.pts === 1 && b.pts === 0, 'two run for the same ball: who is there first has it');
  const cr = log.filter(e => e.t === 'crash');
  ok(cr.length === 1 && a.st === 'crash' && b.st === 'crash' && a.x < 420 && b.x > 420, 'then they run into each other: both stop short');
  ok(Math.abs(Math.hypot(a.x - b.x, a.y - b.y) - (C.TOKEN_R * 2 + C.APART)) < 0.01, 'and stand a little apart');
  // next turn they can run again, also past each other at different times
  toPhase(r, 'plan'); noBalls(r);
  r.setRoute(1, [[a.x, 400]]);
  const l2 = play(r);
  ok(!l2.some(e => e.t === 'crash') && a.st === 'done' && Math.abs(a.y - 400) < 1e-6, 'next turn the crash is forgotten');
}
{
  const r = mk(); noBalls(r);
  const a = put(r, 1, 300, 270), b = put(r, 2, 400, 270);
  r.setRoute(1, [[500, 270]]);
  const log = play(r);
  ok(log.some(e => e.t === 'crash') && a.st === 'crash' && b.st === 'crash' && a.x < 400, 'running into somebody who stands is a crash too');
  // touching already when the run begins: that does not count until they have parted
  toPhase(r, 'plan'); noBalls(r);
  put(r, 1, 300, 270); put(r, 2, 330, 270);
  r.setRoute(1, [[100, 270]]);
  const l2 = play(r);
  ok(!l2.some(e => e.t === 'crash') && Math.abs(a.x - 100) < 1e-6, 'two who touch at the start can leave each other');
}
{
  // crossing routes at different times: no crash
  const r = mk(); noBalls(r);
  const a = put(r, 1, 200, 270), b = put(r, 2, 480, 100);
  r.setRoute(1, [[700, 270]]); r.setRoute(2, [[480, 110]]);
  const log = play(r);
  ok(!log.some(e => e.t === 'crash') && a.st === 'done' && b.st === 'done', 'routes may cross where nobody is at the same time');
}

// ---- walls ----
{
  const r = mk({ layout: 'block' }); noBalls(r);
  const a = put(r, 1, 250, 270); put(r, 2, 100, 100);
  r.setRoute(1, [[700, 270]]);
  const log = play(r);
  ok(log.filter(e => e.t === 'wall').length === 1 && a.st === 'wall' && Math.abs(a.x - (410 - C.TOKEN_R)) < 2, 'a wall stops the run');
  toPhase(r, 'plan'); noBalls(r);
  a.x = 400;                                     // pushed against the wall
  r.setRoute(1, [[200, 270]]);
  play(r);
  ok(a.st === 'done' && Math.abs(a.x - 200) < 1e-6, 'who stands against a wall can leave it');
}

// ---- defenders ----
{
  const r = mk({ turns: 8, layout: 'ecken', seed: 4 });
  const seen = {};
  for (let turn = 1; turn <= 6; turn++) {
    seen[turn] = r.state.guards.length;
    ok(r.state.guards.every(g => g.route.every(p => !R.hitsWall(r.state.walls, p[0], p[1], C.GUARD_R)) && g.len <= C.INK * 0.8 + 1e-6 && g.route[0][0] === g.x), 'turn ' + turn + ': defenders\' routes start where they stand and keep off the walls');
    play(r); if (turn < 6) toPhase(r, 'plan');
  }
  eq([1, 2, 3, 4, 5, 6].map(t => seen[t]).join(), '0,0,1,1,1,2', 'no defender at first, one from turn ' + C.GUARD_FROM + ', two from turn ' + C.GUARD_TWO);
}
{
  const r = mk(); noBalls(r);
  const a = put(r, 1, 200, 270), b = put(r, 2, 500, 330);
  a.pts = 2; b.pts = 0;
  r.state.guards = [{ x: 500, y: 270, route: [[500, 270], [240, 270], [500, 270]], len: 520, dist: 0 }, { x: 800, y: 400, route: [[800, 400]], len: 0, dist: 0 }];
  r.setRoute(2, [[500, 300]]);                   // runs into the defender as it sets off
  const log = play(r);
  const tk = log.filter(e => e.t === 'tackle');
  ok(tk.length === 2 && a.pts === 1 && a.gain === -1 && a.st === 'tackle' && tk.find(e => e.id === 1).lost === 1, 'a defender costs who stands in its way a point (and only once a turn)');
  ok(b.st === 'tackle' && b.pts === 0 && tk.find(e => e.id === 2).lost === 0 && b.y > 301, 'and stops who runs into it; nobody goes below zero');
  ok(Math.abs(r.state.guards[0].x - 500) < 1e-6, 'the defender finishes its own route');
  // touching a defender when the run begins does not count
  toPhase(r, 'plan'); noBalls(r);
  put(r, 1, 300, 270); a.pts = 5;
  r.state.guards = [{ x: 330, y: 270, route: [[330, 270]], len: 0, dist: 0 }];
  const l2 = play(r);
  ok(!l2.some(e => e.t === 'tackle') && a.pts === 5, 'a defender that already stands next to a magnet does not hit it again');
}

// ---- the end ----
{
  const r = mk({ turns: 2 }); noBalls(r);
  r.token(1).pts = 3; r.token(2).pts = 5;
  play(r); toPhase(r, 'plan');
  eq(r.state.turn, 2, 'second turn');
  noBalls(r); play(r);
  const log = toPhase(r, 'over');
  const ov = log.find(e => e.t === 'over');
  ok(ov && ov.winners.join() === '2' && r.state.winners.join() === '2' && r.ranking()[0].id === 2, 'after the last turn: most points wins');
  ok(run(r, 3).length === 0 && r.state.phase === 'over', 'and nothing more happens');
  const tie = mk({ turns: 1 }); noBalls(tie); tie.token(1).pts = 4; tie.token(2).pts = 4; play(tie); toPhase(tie, 'over');
  eq(tie.state.winners.join(), '1,2', 'a tie has two winners');
  const zero = mk({ turns: 1 }); noBalls(zero); play(zero); toPhase(zero, 'over');
  eq(zero.state.winners.length, 0, 'nobody scored: nobody wins');
}

// ---- joining and leaving ----
{
  const r = mk();
  const t = r.add(3);
  ok(r.state.tokens.length === 3 && !R.hitsWall(r.state.walls, t.x, t.y, C.TOKEN_R) && r.state.tokens.every(k => k === t || Math.hypot(k.x - t.x, k.y - t.y) > C.TOKEN_R * 2) && r.add(3) === t, 'a latecomer gets a free place, once');
  r.setReady(1, true); r.setReady(2, true);
  ok(r.state.left > 1000, 'and the others wait for them');
  r.remove(3);
  ok(r.state.tokens.length === 2 && r.state.left <= C.READY_MS, 'they leave: now everybody is ready');
  r.remove(1); r.remove(2);
  ok(run(r, 1) && r.state.tokens.length === 0, 'an empty board does not break');
}

// ---- bots play every board to the end, and the same seed plays the same game ----
for (const key of Object.keys(R.LAYOUTS)) {
  const game = () => {
    const r = mk({ players: [1, 2, 3, 4], layout: key, turns: 8, seed: 21 });
    const log = [];
    let inWall = 0;
    for (let t = 0; t < 600 && r.state.phase !== 'over'; t += DT) {
      if (r.state.phase === 'plan') {
        inWall += r.state.tokens.filter(k => !k.ready && R.hitsWall(r.state.walls, k.x, k.y, C.TOKEN_R - 0.5)).length;
        r.state.tokens.forEach(k => { if (!k.ready) r.setRoute(k.id, r.botRoute(k.id), true); });
      }
      log.push(...r.step(DT));
    }
    return { r, log, inWall };
  };
  const a = game(), b = game();
  const total = a.r.state.tokens.reduce((s, t) => s + t.pts, 0);
  ok(a.r.state.phase === 'over' && total >= 4, key + ': four bots play eight turns (' + a.r.state.tokens.map(t => t.pts).join('/') + ')');
  eq(a.inWall, 0, key + ': nobody ends a turn inside a wall');
  ok(JSON.stringify(a.r.state.tokens.map(t => [t.pts, t.x, t.y])) === JSON.stringify(b.r.state.tokens.map(t => [t.pts, t.x, t.y])) && a.log.length === b.log.length, key + ': deterministic with a seed');
  ok(a.r.state.tokens.every(t => t.x >= C.TOKEN_R - 1e-6 && t.x <= C.W - C.TOKEN_R + 1e-6 && t.y >= C.TOKEN_R - 1e-6 && t.y <= C.H - C.TOKEN_R + 1e-6), key + ': everybody stays on the board');
}

console.log(process.exitCode ? '❌ Spielzug-Regeln fehlgeschlagen' : '✅ Spielzug-Regeln: ' + checks + ' Checks bestanden');
