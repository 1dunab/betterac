// Eisstock rules in plain Node: places on the base line, pushing, sliding and friction, boards, the far end,
// stones knocking each other, when an end is over, scoring, ends and the match, joining and leaving.
const S = require('./public/games/eisstock/sim.js');
const C = S.CONST;

let n = 0;
function fail(msg) { console.error('FEHLER: ' + msg); process.exitCode = 1; }
function check(cond, msg) { n++; if (cond) console.log('✓ ' + msg); else fail(msg); }
const DT = 1 / 60;
function run(g, ms) { const ev = []; for (let t = 0; t < ms; t += DT * 1000) ev.push(...g.step(DT)); return ev; }
function to(g, phase, max) { const ev = []; for (let t = 0; t < (max || 200000) && g.state.phase !== phase; t += DT * 1000) ev.push(...g.step(DT)); return ev; }
// let a stone lie somewhere, as if it had been pushed there
function lay(g, id, x, y) { const s = { n: ++g.state.serial, id, x, y, vx: 0, vy: 0, out: false, pts: 0, near: false, ring: -1, d: 0 }; g.state.stones.push(s); return s; }
const empty = (g) => g.state.players.forEach(p => { p.left = 0; });

// ---- small things ----
check(S.slotX(0, 1) === 480 && S.slotX(0, 3) === 240 && S.slotX(2, 3) === 720 && S.slotX(7, 8) > 800 && S.slotX(7, 8) < C.W - C.R, 'places are spread evenly along the base line');
check(S.ringOf(0) === 0 && S.ringOf(C.RINGS[0] + C.R) === 0 && S.ringOf(C.RINGS[0] + C.R + 1) === 1 && S.ringOf(C.RINGS[2] + C.R) === 2 && S.ringOf(C.RINGS[2] + C.R + 1) === -1, 'a stone counts for the innermost ring it touches');

// ---- start ----
let g = S.create({ players: [1, 2, 3], rounds: 2, stones: 2 });
let st = g.state;
check(st.phase === 'count' && st.round === 1 && st.rounds === 2 && st.perRound === 2 && st.players.every(p => p.left === 2 && p.pts === 0) && st.stones.length === 0, 'start: end 1 of 2, two stones each, a short countdown');
check(g.flick(1, 0, -1, 0.5) === null, 'no pushing during the countdown');
let ev = to(g, 'play');
check(ev.length === 1 && ev[0].t === 'go' && st.left === C.ROUND_MS, 'go');
check(g.startX(1) === 240 && g.startX(2) === 480 && g.startX(3) === 720, 'end 1: places in order');

// ---- pushing ----
let e = g.flick(2, 0, -1, 0);
check(e === null, 'a push without power is none');
check(g.flick(2, 'a', -1, 0.5) === null && g.flick(2, 0, NaN, 0.5) === null && g.flick(9, 0, -1, 0.5) === null && st.stones.length === 0, 'nonsense and strangers are refused');
e = g.flick(2, 0, -1, 0.5);
let s = st.stones[0];
check(e && e.t === 'flick' && e.id === 2 && s.x === 480 && s.y === C.BASE_Y && s.vx === 0 && Math.abs(s.vy + (C.VMIN + 0.5 * (C.VMAX - C.VMIN))) < 1e-6 && g.player(2).left === 1, 'a push straight ahead: the stone leaves the place with half power');
check(g.flick(2, 0, -1, 0.5) === null && st.stones.length === 1, 'the next stone needs a moment');
run(g, C.RELOAD_MS + 50);
check(s.y < C.BASE_Y - 100 && Math.abs(s.x - 480) < 1e-6, 'it slides up the sheet');
const v1 = Math.abs(s.vy);
run(g, 300);
check(Math.abs(s.vy) < v1 && Math.abs((v1 - Math.abs(s.vy)) - C.FRICTION * 0.3) < 6, 'and the ice slows it down steadily');
// how far a push goes: v² / (2 · friction)
g = S.create({ players: [1], rounds: 1, stones: 3 }); st = g.state; to(g, 'play');
const tg = g.target(1);
check(Math.abs(tg.ang) < 1e-9 && tg.need > 0.3 && tg.need < 0.6, 'alone in the middle: the house is straight ahead, at moderate power (' + tg.need.toFixed(2) + ')');
g.flick(1, 0, -1, tg.need);
run(g, 6000);
s = st.stones[0];
check(Math.abs(s.x - C.HOUSE.x) < 0.5 && Math.abs(s.y - C.HOUSE.y) < 3 && s.vx === 0 && s.vy === 0, 'the push the phone suggests stops in the centre of the house');
g.flick(1, 0.25, -1, 1);          // past the stone that lies in the house
ev = run(g, 5000);
check(st.stones[1].out === true && ev.some(k => k.t === 'out' && k.id === 1), 'full power: the stone slides off the far end and is gone');
g.flick(1, 1, 0.5, 0.3);
check(Math.abs(Math.atan2(st.stones[2].vx, -st.stones[2].vy) - C.MAX_ANGLE) < 1e-6 && st.stones[2].vy < 0, 'a push sideways or backwards is bent forwards');
// from a place at the side
g = S.create({ players: [1, 2, 3, 4, 5], rounds: 1, stones: 1 }); st = g.state; to(g, 'play');
const t1 = g.target(1), t5 = g.target(5);
check(t1.ang > 0.3 && Math.abs(t1.ang + t5.ang) < 1e-9 && t1.need > g.target(3).need, 'from the left the house lies to the right and further away; mirrored on the right');
g.flick(1, Math.sin(t1.ang), -Math.cos(t1.ang), t1.need);
run(g, 6000);
check(Math.hypot(st.stones[0].x - C.HOUSE.x, st.stones[0].y - C.HOUSE.y) < 4, 'the suggested push reaches the centre from the side too');

// ---- boards ----
g = S.create({ players: [1], rounds: 1, stones: 5 }); st = g.state; to(g, 'play');
s = lay(g, 1, 100, 300); s.vx = -400; s.vy = 0;
ev = run(g, 500);
check(s.x >= C.R && s.vx > 0 && ev.some(k => k.t === 'board'), 'the side board throws a stone back');
check(s.vx < 400 * C.BOARD, 'and takes speed away');
s = lay(g, 1, 500, C.H - 60); s.vy = 300;
run(g, 500);
check(s.y <= C.H - C.R && s.vy <= 0, 'so does the board at the near end');
check(st.stones.every(k => !k.out), 'boards lose no stones');

// ---- stone hits stone ----
g = S.create({ players: [1, 2], rounds: 1, stones: 3 }); st = g.state; to(g, 'play');
const a = lay(g, 1, 300, 300), b = lay(g, 2, 300, 200);
a.vy = -300;
ev = run(g, 400);
check(ev.some(k => k.t === 'hit') && b.vy < -150 && Math.abs(a.vy) < 60 && Math.abs(b.vx) < 1e-6, 'a straight hit hands the speed on: the pushed stone runs, the pusher nearly stops');
check(Math.hypot(a.x - b.x, a.y - b.y) >= C.R * 2 - 0.01, 'stones never overlap');
const c1 = lay(g, 1, 600, 300), c2 = lay(g, 2, 600 + C.R, 230);
c1.vy = -300;
run(g, 600);
check(c2.vx > 20 && c1.vx < -20, 'a glancing hit sends both stones sideways, apart');
const mom = (list) => list.reduce((m, k) => m + k.vx, 0);
check(Math.abs(mom([c1, c2])) < 80, 'roughly keeping the momentum (the ice takes some)');

// ---- when an end is over ----
g = S.create({ players: [1, 2], rounds: 2, stones: 2 }); st = g.state; to(g, 'play');
g.flick(1, 0, -1, 0.2); g.flick(2, 0, -1, 0.2);
ev = run(g, 5000);
check(st.phase === 'play' && !g.moving(), 'stones lie still, but stones are left in hands: the end goes on');
g.flick(1, 0, -1, 0.2);
empty(g);
ev = run(g, 300);
check(st.phase === 'play', 'all pushed, one still sliding: wait');
ev = to(g, 'show', 10000);
check(ev[ev.length - 1].t === 'score' && st.left === C.SHOW_MS, 'all pushed and everything still: scored');
g = S.create({ players: [1, 2], rounds: 1, stones: 2 }); st = g.state; to(g, 'play');
ev = to(g, 'show');
check(st.players.every(p => p.left === 0 && p.gain.pts === 0) && ev.some(k => k.t === 'score' && k.any === false), 'the clock runs out: stones not pushed are forfeited');

// ---- scoring ----
g = S.create({ players: [1, 2, 3], rounds: 2, stones: 2 }); st = g.state; to(g, 'play');
const hx = C.HOUSE.x, hy = C.HOUSE.y;
const s1 = lay(g, 1, hx + 10, hy), s2 = lay(g, 2, hx - 70, hy), s3 = lay(g, 2, hx, hy + C.RINGS[2] + C.R - 1), s4 = lay(g, 3, hx, hy + C.RINGS[2] + C.R + 20), s5 = lay(g, 1, hx + 60, hy - 60);
empty(g);
ev = to(g, 'show', 5000);
check(s1.pts === 3 + C.NEAREST && s1.near && s2.pts === 2 && !s2.near && s3.pts === 1 && s4.pts === 0 && s5.pts === 2, 'rings give 3 / 2 / 1, outside nothing; the stone closest to the centre gets the bonus');
check(g.player(1).gain.pts === 7 && g.player(1).gain.near && g.player(1).gain.stones === 2 && g.player(2).gain.pts === 3 && g.player(3).gain.pts === 0 && g.player(1).pts === 7 && g.player(2).pts === 3, 'each player gets the sum of their stones');
check(ev.some(k => k.t === 'score' && k.any) && g.flick(3, 0, -1, 0.5) === null, 'no pushing while it is scored');
check(g.ranking().map(p => p.id).join() === '1,2,3', 'ranking by points');

// ---- the next end ----
ev = to(g, 'count');
check(ev.length === 1 && ev[0].t === 'deal' && st.round === 2 && st.stones.length === 0 && st.players.every(p => p.left === 2 && p.gain === null) && g.player(1).pts === 7, 'end 2: clean ice, new stones, points stay');
check(g.startX(1) === 480 && g.startX(2) === 720 && g.startX(3) === 240, 'places move on by one every end');
to(g, 'play');
// a tie for the closest stone, and a stone knocked out of the house
const t1a = lay(g, 2, hx - 70, hy), t2a = lay(g, 3, hx + 70, hy);
empty(g);
to(g, 'show', 5000);
check(t1a.near && t2a.near && t1a.pts === 2 + C.NEAREST && t2a.pts === 2 + C.NEAREST, 'two stones equally close: both get the bonus');
ev = to(g, 'over');
check(ev[0].t === 'over' && g.player(1).pts === 7 && g.player(2).pts === 7 && g.player(3).pts === 4 && st.winners.join() === '1,2' && ev[0].winners.join() === '1,2', 'after the last end the leaders win: a tie has two winners');
check(g.step(1).length === 0 && g.flick(1, 0, -1, 0.5) === null, 'over stays over');
g = S.create({ players: [1, 2], rounds: 1, stones: 1 }); to(g, 'play'); empty(g); to(g, 'over');
check(g.state.winners.length === 0, 'nobody scored: nobody wins');

// ---- joining and leaving ----
g = S.create({ players: [1, 2], rounds: 2, stones: 2 }); st = g.state; to(g, 'play');
g.flick(1, 0, -1, 0.3);
g.add(5); g.add(5);
check(st.players.length === 3 && g.player(5).left === 2 && g.startX(5) === 720 && g.startX(1) === 240, 'who joins during an end gets a place and stones; the places move together');
check(g.flick(5, 0, -1, 0.3) !== null, 'and may push at once');
g.remove(1);
check(st.players.length === 2 && st.stones.every(k => k.id !== 1) && st.stones.length === 1, 'who leaves takes their stones off the ice');
empty(g); to(g, 'show', 8000);
g.add(6);
check(g.player(6).left === 0, 'who joins while it is scored waits for the next end');
to(g, 'count');
check(g.player(6).left === 2, 'and is in then');

// ---- bots (dev pages): a whole game ends, and stones land in the house ----
g = S.create({ players: [1, 2, 3, 4], rounds: 3, stones: 3 });
const r = S.mulberry32(11);
let t = 0, hits = 0, outs = 0;
while (g.state.phase !== 'over' && t < 400000) {
  t += DT * 1000;
  if (g.state.phase === 'play') g.state.players.forEach(p => { if (p.left > 0 && p.reload <= 0 && r() < 0.03) { const k = g.aim(p.id, r); g.flick(p.id, k.x, k.y, k.p); } });
  g.step(DT).forEach(k => { if (k.t === 'hit') hits++; if (k.t === 'out') outs++; });
}
const total = g.state.players.reduce((m, p) => m + p.pts, 0);
check(g.state.phase === 'over' && t < 150000, 'four bots play three ends in ' + Math.round(t / 1000) + ' s');
check(total >= 12 && hits >= 5 && outs <= 18, 'stones score (' + total + ' points), collide (' + hits + ') and few are lost (' + outs + ' of 36)');

console.log(process.exitCode ? '❌ Eisstock-Regeln fehlgeschlagen' : '✅ Eisstock-Regeln: ' + n + ' Checks bestanden');
