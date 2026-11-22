// Rule tests for Münzjagd: the levels (levels.js) and the simulation (sim.js) — running, jumping, platforms,
// springs, the wrap-around world, the coin, stomping, bots. No DOM.
const Sim = require('./public/games/muenzjagd/sim.js');
const LV = require('./public/games/muenzjagd/levels.js');
const C = Sim.CONST, T = C.T;

let checks = 0;
function fail(msg) { console.error('FEHLER: ' + msg); process.exitCode = 1; }
function ok(cond, msg) { checks++; if (!cond) fail(msg); }
function eq(a, b, msg) { checks++; if (a !== b) fail(msg + ' (expected ' + b + ', got ' + a + ')'); }

const DT = 1 / 60;
const mk = (o) => Sim.create(Object.assign({ players: [1, 2], level: 'wiese', target: 10, seed: 7 }, o));
function run(sim, sec, each) {
  const log = [];
  for (let t = 0; t < sec - 1e-9; t += DT) { if (each) each(sim); log.push(...sim.step(DT)); }
  return log;
}
function until(sim, cond, each, max) {
  const log = [];
  for (let t = 0; t < (max || 20) && !cond(sim); t += DT) { if (each) each(sim); log.push(...sim.step(DT)); }
  ok(cond(sim), 'until: reached in time');
  return log;
}
const toPlay = (sim) => until(sim, (s) => s.state.phase === 'play');
// put a figure on the ground of tile row r (standing in the row above), at column c, at rest
function put(sim, id, c, r) { const p = sim.player(id); p.x = c * T + T / 2; p.y = r * T; p.vx = p.vy = 0; p.ix = 0; p.jump = p.press = p.rising = false; p.ground = true; p.squash = p.safe = p.coyote = p.buffer = 0; return p; }
// take the coins away so they do not get in a test's way
const noCoins = (sim) => { sim.state.coins.length = 0; sim.state.due = [1e12]; };

// ---- the levels ----
for (const key of LV.KEYS) {
  const rows = LV.LEVELS[key].rows, at = (c, r) => (r < 0 || r >= LV.ROWS ? '.' : rows[r][(c + LV.COLS) % LV.COLS]);
  const lv = Sim.parse(key);
  ok(rows.length === LV.ROWS && rows.every(r => r.length === LV.COLS && /^[.#=^op]+$/.test(r)), key + ': 30 × 17 tiles of known kinds');
  ok(lv.spawns.length >= 4 && lv.spots.length >= 10, key + ': at least four starting places and ten coin places');
  let bad = [];
  rows.forEach((row, r) => row.split('').forEach((ch, c) => {
    const below = at(c, r + 1);
    if (ch === 'p' && below !== '#' && below !== '=') bad.push('start in the air ' + c + '/' + r);
    if (ch === '^' && below !== '#') bad.push('spring without ground ' + c + '/' + r);
    if (ch === 'o') {
      // somewhere to stand at most three rows below, with nothing solid in between: a jump reaches it
      let found = false;
      for (let k = 1; k <= 3 && !found; k++) { const t = at(c, r + k); if (t === '#' || t === '=') found = true; }
      if (!found) bad.push('coin out of reach ' + c + '/' + r);
    }
    if (r === LV.ROWS - 1 && ch !== '#' && (at(c, 0) !== '.' || at(c, 1) !== '.')) bad.push('no way back in above the gap at column ' + c);
    if (r === LV.ROWS - 1 && ch !== '#' && !rows.some(rw => rw[c] === '#' || rw[c] === '=')) bad.push('an endless fall at column ' + c);
  }));
  eq(bad.join('; '), '', key + ': starts stand, springs sit on ground, coins are in reach, gaps lead back in');
  ok(rows[LV.ROWS - 1].includes('#') && !/^#+$/.test(rows[LV.ROWS - 1]), key + ': a floor with gaps');
}
ok(C.JUMP_V * C.JUMP_V / (2 * C.GRAVITY) > 3 * T + 12, 'a full jump clears three tiles with room to spare');
eq(Sim.create({ players: [1], level: 'gibtsnicht', seed: 1 }).state.level, LV.KEYS[0], 'an unknown level falls back to the first');

// ---- countdown ----
{
  const sim = mk();
  const [a, b] = sim.state.players;
  ok(a.ground && b.ground && Math.abs(a.x - b.x) > 200, 'figures start standing, apart from each other');
  sim.input(1, 1, true);
  const log = run(sim, 2.5);
  ok(sim.state.phase === 'count' && Math.abs(a.vx) < 1e-9 && a.ground && sim.state.coins.length === 0, 'during the countdown nobody moves and there is no coin');
  eq(log.filter(e => e.t === 'beep').length, 2, 'it beeps on 2 and 1');
  const log2 = run(sim, 0.7);
  ok(log2.some(e => e.t === 'go') && sim.state.phase === 'play' && sim.state.coins.length === 1 && log2.some(e => e.t === 'newcoin'), 'then GO, and the first coin lies there');
  ok(!log2.some(e => e.t === 'jump'), 'a button held through the countdown does not jump by itself');
  ok(a.vx > 100, 'but the held direction runs');
}

// ---- running, walls, the world wraps sideways ----
{
  const sim = mk({ level: 'burg' }); toPlay(sim); noCoins(sim);
  const p = put(sim, 1, 7, 16);
  sim.input(1, 1, false); run(sim, 0.5);
  ok(Math.abs(p.vx) < 1e-9 && p.x < 9 * T - C.PW / 2 + 0.01 && p.x > 9 * T - C.PW / 2 - 1, 'a wall stops the run (the tower in the castle)');
  sim.input(1, 0, false);
  const q = put(sim, 1, 6, 16);
  sim.input(1, 1, false); run(sim, 0.3);
  ok(Math.abs(q.vx - C.RUN) < 1 && q.dir === 1, 'running reaches full speed');
  sim.input(1, 0, false); run(sim, 0.3);
  ok(Math.abs(q.vx) < 1e-9, 'and stops when the thumb lets go');
  put(sim, 1, 0, 16);
  sim.input(1, -1, false); run(sim, 0.35);
  ok(q.x > C.W - 100 && q.ground && q.dir === -1, 'out on the left is in on the right');
  sim.input(1, 5, false); eq(sim.player(1).ix, 1, 'nonsense from a phone is clamped');
  sim.input(99, 1, true);
}

// ---- jumping ----
{
  const sim = mk(); toPlay(sim); noCoins(sim);
  const p = put(sim, 1, 15, 16);
  let top = p.y;
  sim.input(1, 0, true);
  const log = run(sim, 1, (s) => { top = Math.min(top, s.player(1).y); });
  const h = 16 * T - top;
  ok(log.filter(e => e.t === 'jump').length === 1 && h > 3.3 * T && h < 3.9 * T, 'a held jump goes about three and a half tiles up (' + h.toFixed(0) + ' px), once');
  ok(p.ground && p.y === 16 * T && log.some(e => e.t === 'land'), 'and lands again');
  sim.input(1, 0, false); run(sim, 0.1);
  top = p.y; sim.input(1, 0, true); run(sim, 0.05); sim.input(1, 0, false);
  run(sim, 1, (s) => { top = Math.min(top, s.player(1).y); });
  ok(16 * T - top < h * 0.6 && 16 * T - top > 10, 'letting go early makes a short hop');

  // coyote time: a moment after running off an edge the jump still works
  put(sim, 1, 8, 16).x = 9 * T - 2;
  sim.input(1, 1, false); until(sim, (s) => !s.player(1).ground, null, 1); run(sim, 0.03);
  ok(!p.ground && p.y > 16 * T, 'run off the edge of the floor');
  sim.input(1, 1, true);
  ok(run(sim, 0.05).some(e => e.t === 'jump'), 'a jump just after the edge still counts');
  sim.input(1, 0, false); until(sim, (s) => s.player(1).ground);
  put(sim, 1, 8, 16).x = 9 * T - 2;
  sim.input(1, 1, false); until(sim, (s) => !s.player(1).ground, null, 1); run(sim, 0.15);
  sim.input(1, 1, true);
  ok(!run(sim, 0.05).some(e => e.t === 'jump'), 'but not long after it');
  sim.input(1, 0, false);
  // jump buffer: pressed just before landing
  put(sim, 1, 15, 16).y -= 8; p.ground = false;
  sim.input(1, 0, true);
  ok(run(sim, 0.2).some(e => e.t === 'jump'), 'a jump pressed just before landing is not lost');
  sim.input(1, 0, false); until(sim, (s) => s.player(1).ground);
  // in the air a press does nothing
  put(sim, 1, 15, 16).y -= 100; p.ground = false;
  sim.input(1, 0, true);
  ok(!run(sim, 0.1).some(e => e.t === 'jump'), 'no jumping in mid-air');
}

// ---- platforms, solid blocks, springs, the gap ----
{
  const sim = mk(); toPlay(sim); noCoins(sim);
  const p = put(sim, 1, 7, 16);          // below the platform in row 13
  sim.input(1, 0, true); run(sim, 1.2); sim.input(1, 0, false);
  ok(p.ground && p.y === 13 * T, 'jump up through a platform and stand on it');
  run(sim, 0.5);
  eq(p.y, 13 * T, 'it carries');
  sim.input(1, 1, false); until(sim, (s) => s.player(1).y === 16 * T && s.player(1).ground, null, 3);
  ok(p.x > 10 * T, 'walk off its end and drop to the floor');
  sim.input(1, 0, false);

  // the spring in the middle of the meadow
  put(sim, 1, 12, 16); let top = p.y;
  sim.input(1, 1, false);
  const log = until(sim, (s) => { top = Math.min(top, s.player(1).y); return s.player(1).ground && s.player(1).y < 16 * T; }, null, 4);
  ok(log.some(e => e.t === 'spring') && 16 * T - top > 6 * T && p.y === 10 * T, 'a spring throws you about seven tiles up, onto the platform two floors higher');
  sim.input(1, 0, false);

  // the gap in the floor
  put(sim, 1, 9, 16).x = 9 * T + T;      // right above the gap (columns 9 and 10)
  p.ground = false;
  const fall = until(sim, (s) => s.player(1).ground, null, 6);
  ok(fall.some(e => e.t === 'fall') && p.y < 16 * T, 'who falls through the gap comes back down from the top and lands on something');
}
{
  const sim = mk({ level: 'wolken' }); toPlay(sim); noCoins(sim);
  const p = put(sim, 1, 14, 13);         // below the solid block (row 10) in the clouds, on the way up
  p.y = 13 * T; p.ground = false; p.vy = -700;
  let top = p.y; run(sim, 0.4, (s) => { top = Math.min(top, s.player(1).y); });
  ok(top - C.PH >= 11 * T - 0.5, 'a solid block stops a jump from below');
}

// ---- the coin ----
{
  const sim = mk({ target: 3 }); toPlay(sim);
  const [a, b] = sim.state.players, k0 = sim.state.coins[0];
  ok(Math.hypot(Sim.wrapDx(k0.x, a.x), k0.y - a.y) >= C.FAR * 0.9 && Math.hypot(Sim.wrapDx(k0.x, b.x), k0.y - b.y) >= C.FAR * 0.9, 'the coin appears away from everybody');
  a.x = k0.x; a.y = k0.y + T / 2; a.vy = 0;
  const log = run(sim, 0.1);
  const got = log.find(e => e.t === 'coin');
  ok(got && got.id === 1 && got.n === 1 && a.coins === 1 && sim.state.coins.length === 0, 'touching it scores');
  const log2 = run(sim, 1);
  const k1 = sim.state.coins[0];
  ok(log2.some(e => e.t === 'newcoin') && sim.state.coins.length === 1 && k1.spot !== k0.spot, 'a moment later the next one lies somewhere else');
  // both at once: the nearer one gets it
  a.x = k1.x - 14; a.y = k1.y + T / 2; b.x = k1.x + 4; b.y = k1.y + T / 2; a.vx = b.vx = a.vy = b.vy = 0;
  run(sim, 0.05);
  ok(b.coins === 1 && a.coins === 1, 'two reach it together: the nearer one has it');
  eq(sim.ranking()[0].id, 1, 'ranking: by coins, then by who was first');
  // to the target
  for (let n = 0; n < 2; n++) { until(sim, (s) => s.state.coins.length === 1); const k = sim.state.coins[0]; b.x = k.x; b.y = k.y + T / 2; b.vy = 0; run(sim, 0.05); }
  ok(sim.state.phase === 'over' && sim.state.winner === 2 && b.coins === 3, 'three coins at target three: Ben wins and the game is over');
  const still = run(sim, 2);
  ok(sim.state.coins.length === 0 && !still.some(e => e.t === 'newcoin' || e.t === 'coin'), 'no more coins after the end');
  sim.input(2, 1, true); run(sim, 0.3);
  ok(Math.abs(b.vx) < 1e-9, 'and nobody runs any more');
}
{
  const sim = mk({ players: [1, 2, 3, 4, 5] }); toPlay(sim); run(sim, 0.1);
  eq(sim.state.coins.length, 2, 'five figures: two coins at a time');
  sim.remove(5); sim.remove(4);
  const k = sim.state.coins[0], p = sim.player(1);
  p.x = k.x; p.y = k.y + T / 2; p.vy = 0; run(sim, 1.2);
  eq(sim.state.coins.length, 1, 'three left: back to one');
  sim.add(6); sim.add(7);
  eq(sim.state.players.length, 5, 'joining in the middle');
  run(sim, 0.2);
  eq(sim.state.coins.length, 2, 'and the second coin is back');
  ok(sim.add(6) === sim.player(6) && sim.state.players.length === 5, 'nobody is added twice');
}

// ---- stomping ----
{
  const sim = mk(); toPlay(sim); noCoins(sim);
  const v = put(sim, 2, 15, 16), a = put(sim, 1, 15, 16);
  a.y -= 90; a.ground = false; a.x += 5;
  const log = until(sim, (s) => s.player(2).squash > 0, null, 2);
  const st = log.find(e => e.t === 'stomp');
  ok(st && st.by === 1 && st.id === 2 && a.vy < -400 && a.stomps === 1, 'coming down on a head flattens the one below and bounces the one above');
  sim.input(2, 1, true); run(sim, 0.5);
  ok(Math.abs(v.x - (15 * T + T / 2)) < 1e-6 && v.ground, 'flat means: no running, no jumping');
  sim.state.coins.push({ x: v.x, y: v.y - 16, spot: 0, born: 0 }); run(sim, 0.1);
  eq(v.coins, 0, 'and no coins');
  sim.state.coins.length = 0; sim.input(2, 0, false);
  until(sim, (s) => s.player(2).squash === 0, null, 2);
  ok(v.safe > 0, 'afterwards a moment of peace');
  put(sim, 1, 15, 16).y -= 60; a.ground = false; a.x = v.x;
  run(sim, 0.4);
  ok(v.squash === 0, 'in which nobody can flatten them again');
  // side by side nothing happens, and from below neither
  put(sim, 1, 15, 16); put(sim, 2, 15, 16).x += 6;
  run(sim, 0.3);
  ok(v.squash === 0 && a.squash === 0, 'standing in each other flattens nobody');
  put(sim, 1, 7, 16); put(sim, 2, 7, 13);
  sim.input(1, 0, true); run(sim, 1.2); sim.input(1, 0, false);
  ok(v.squash === 0 && a.squash === 0 && a.y === 13 * T, 'jumping up through a platform somebody stands on flattens nobody either');
}

// ---- bots play every level to the end, and the same seed plays the same game ----
for (const key of LV.KEYS) {
  const play = () => {
    const sim = mk({ players: [1, 2, 3, 4], level: key, target: 5, seed: 11 });
    let n = 0;
    for (let t = 0; t < 240 && sim.state.phase !== 'over'; t += DT) { if (n++ % 6 === 0) sim.state.players.forEach(p => sim.think(p.id)); sim.step(DT); }
    return sim;
  };
  const a = play(), b = play();
  ok(a.state.phase === 'over' && a.state.winner !== null, key + ': four bots finish a game to five (' + Math.round(a.state.time / 1000) + ' s, ' + a.state.players.map(p => p.coins).join('/') + ')');
  ok(a.state.time === b.state.time && a.state.winner === b.state.winner, key + ': deterministic with a seed');
  ok(a.state.players.every(p => p.x >= 0 && p.x < C.W && p.y <= C.H + C.PH + 8 && isFinite(p.y)), key + ': everybody stays in the world');
}

console.log(process.exitCode ? '❌ Münzjagd-Regeln fehlgeschlagen' : '✅ Münzjagd-Regeln: ' + checks + ' Checks bestanden');
