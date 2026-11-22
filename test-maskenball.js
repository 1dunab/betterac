// Maskenball rules in plain Node: the crowd, walking, show cases, tearing masks off, how a round ends,
// rounds and the match, spotlights, joining and leaving.
const S = require('./public/games/maskenball/sim.js');
const C = S.CONST;

let n = 0;
function fail(msg) { console.error('FEHLER: ' + msg); process.exitCode = 1; }
function check(cond, msg) { n++; if (cond) console.log('✓ ' + msg); else fail(msg); }
const DT = 1 / 60;
function run(g, ms) { const ev = []; for (let t = 0; t < ms; t += DT * 1000) ev.push(...g.step(DT)); return ev; }
function to(g, phase, max) { const ev = []; for (let t = 0; t < (max || 200000) && g.state.phase !== phase; t += DT * 1000) ev.push(...g.step(DT)); return ev; }
const fig = (g, id) => g.state.figs[g.player(id).fig];
// put a player's figure somewhere (and keep the guests away from the show cases, so that nothing else interferes)
function put(g, id, x, y) { const f = fig(g, id); f.x = x; f.y = y; }
function freeze(g) { g.state.figs.forEach(f => { if (!f.pid) { f.walk = false; f.wait = 1e9; f.x = 480; f.y = 300; } }); }

// ---- the crowd ----
check(S.crowd(1) === 18 && S.crowd(2) === 20 && S.crowd(4) === 24 && S.crowd(8) === 32 && S.crowd(12) === 32, 'the more players, the more guests (18 to 32 figures)');
check(S.CASES.length === 5 && S.CASES.every(c => c[0] > 100 && c[0] < C.W - 100 && c[1] > 60 && c[1] < C.H - 60), 'five show cases, clear of the walls');
let g = S.create({ players: [1, 2, 3], seed: 5, roundSec: 60, wins: 2 });
let st = g.state;
check(st.phase === 'count' && st.round === 1 && st.figs.length === 22 && st.left === C.COUNT_MS && st.target === 2 && st.roundMs === 60000, 'start: round 1, 22 figures, a countdown');
check(new Set(st.players.map(p => p.fig)).size === 3 && st.players.every(p => st.figs[p.fig].pid === p.id) && st.figs.filter(f => f.pid).length === 3, 'every player has a figure of their own');
check(st.figs.every(f => f.x >= C.PAD && f.x <= C.W - C.PAD && f.y >= C.PAD && f.y <= C.H - C.PAD && f.st === 'ok'), 'everybody stands inside the hall');
check(st.figs.every(f => st.cases.every(c => Math.hypot(c.x - f.x, c.y - f.y) > C.CASE_R)), 'nobody starts at a show case');
const figsOf = (seed) => S.create({ players: [1, 2, 3], seed }).state.players.map(p => p.fig).join();
check(figsOf(5) === figsOf(5) && [1, 2, 3, 4, 5, 6].some(s => figsOf(s) !== figsOf(5)), 'which figure is whose depends on the seed');
const snap = g.snapshot(2);
check(snap.figs.length === 22 && snap.me === g.player(2).fig && Math.abs(snap.figs[snap.me][0] - fig(g, 2).x) < 1 && g.snapshot(99).me === -1, 'the map: where everybody stands and which one I am');

// ---- the countdown: nobody moves ----
const before = st.figs.map(f => f.x + ',' + f.y).join();
g.input(1, 1, 0);
let ev = run(g, 2000);
check(ev.length === 0 && st.figs.map(f => f.x + ',' + f.y).join() === before && g.strike(1).length === 0, 'during the countdown nobody moves and no mask comes off');
ev = to(g, 'play');
check(ev.length === 1 && ev[0].t === 'go' && st.left === 60000, 'go: the round clock starts');

// ---- walking ----
g.input(1, 0, 0);
put(g, 1, 300, 300);
g.input(1, 1, 0); run(g, 1000);
check(Math.abs(fig(g, 1).x - (300 + C.SPEED)) < 2 && Math.abs(fig(g, 1).y - 300) < 0.01 && fig(g, 1).face === 1, 'a second to the right: SPEED pixels');
g.input(1, -0.5, 0); run(g, 1000);
check(Math.abs(fig(g, 1).x - 300) < 3 && fig(g, 1).face === -1, 'half a push is the same pace: everybody strolls alike');
g.input(1, 0.2, 0.2); const x0 = fig(g, 1).x; run(g, 500);
check(fig(g, 1).x === x0 && fig(g, 1).vx === 0, 'a slight push is nothing');
g.input(1, 3, 4); run(g, 1000);
check(Math.abs(Math.hypot(fig(g, 1).x - x0, fig(g, 1).y - 300) - C.SPEED) < 2, 'diagonal is no faster');
g.input(1, 'x', NaN); run(g, 300);
check(fig(g, 1).vx === 0 && fig(g, 1).vy === 0, 'nonsense from the stick is standing still');
put(g, 1, C.PAD + 2, C.PAD + 2); g.input(1, -1, -1); run(g, 1000);
check(fig(g, 1).x === C.PAD && fig(g, 1).y === C.PAD, 'walls stop a figure');
g.input(1, 0, 0);
// guests stroll at the same pace, pause, and stay inside
let maxV = 0, moved = 0, inside = true, paused = 0;
const g2 = S.create({ players: [1], seed: 9, roundSec: 150 });
to(g2, 'play');
const start = g2.state.figs.map(f => [f.x, f.y]);
for (let i = 0; i < 60 * 40; i++) {
  g2.step(DT);
  g2.state.figs.forEach(f => { if (f.pid) return; maxV = Math.max(maxV, Math.hypot(f.vx, f.vy)); if (!f.walk) paused++; if (f.x < C.PAD - 0.01 || f.x > C.W - C.PAD + 0.01 || f.y < C.PAD - 0.01 || f.y > C.H - C.PAD + 0.01) inside = false; });
}
g2.state.figs.forEach((f, i) => { if (!f.pid && Math.hypot(f.x - start[i][0], f.y - start[i][1]) > 40) moved++; });
check(maxV <= C.SPEED + 0.01 && maxV > C.SPEED - 1, 'guests stroll at exactly the players\' pace');
check(moved >= 12 && inside, 'they get around (' + moved + ' of 17 moved away) and stay inside');
check(paused > 60 * 40 * 17 * 0.2 && paused < 60 * 40 * 17 * 0.8, 'and stand still a good part of the time');
const near = g2.state.figs.filter(f => !f.pid && g2.state.cases.some(c => Math.hypot(c.x - f.x, c.y - f.y) < C.CASE_R + 16)).length;
check(near >= 2, 'some guests hang around the show cases (' + near + ')');
check(g2.state.players[0].n === 0, 'a guest at a show case takes nothing');

// ---- show cases ----
freeze(g);
put(g, 1, st.cases[0].x + C.CASE_R + 20, st.cases[0].y);
ev = run(g, 200);
check(g.player(1).n === 0 && !ev.some(e => e.t === 'ding'), 'next to a show case is not at it');
put(g, 1, st.cases[0].x + C.CASE_R - 2, st.cases[0].y);
ev = run(g, 100);
check(ev.length === 1 && ev[0].t === 'ding' && ev[0].id === 1 && ev[0].c === 0 && ev[0].n === 1 && g.player(1).gems[0] === true && g.player(1).n === 1, 'close enough: the jewel is taken, the case chimes');
ev = run(g, 500);
check(ev.length === 0 && g.player(1).n === 1, 'a case gives each player one jewel only');
put(g, 2, st.cases[0].x, st.cases[0].y + 10);
ev = run(g, 100);
check(ev.length === 1 && ev[0].id === 2 && g.player(2).n === 1, 'the same case chimes for the next player');

// ---- tearing masks off ----
put(g, 1, 100, 300); put(g, 2, 700, 100); put(g, 3, 800, 400);
ev = g.strike(1);
check(ev.length === 1 && ev[0].t === 'strike' && ev[0].hit === 'none' && g.player(1).shots === C.SHOTS && !g.player(1).exposed, 'nobody within reach: a grab at the air, the try is not used up');
check(g.strike(1).length === 0, 'and a moment has to pass before the next grab');
run(g, C.STRIKE_CD + 50);
const guest = st.figs.find(f => !f.pid);
guest.x = 100 + C.REACH - 4; guest.y = 300;
ev = g.strike(1);
check(ev.length === 2 && ev[0].hit === 'guest' && ev[1].t === 'exposed' && ev[1].id === 1 && g.player(1).exposed && g.player(1).shots === C.SHOTS - 1 && guest.st === 'down', 'a harmless guest: he faints, and the grabber\'s own mask is off');
check(st.phase === 'play' && !g.player(1).out, 'exposed is not out');
ev = run(g, C.FAINT_MS + 200);
check(guest.st === 'ok' && (guest.x === C.PAD || guest.x === C.W - C.PAD || guest.walk) && st.figs.length === 22, 'the fainted guest is replaced by one who walks in from the side');
// two figures within reach: the nearer one is grabbed
put(g, 2, 100 + 30, 300); guest.x = 100 - 40; guest.y = 300; guest.walk = false; guest.wait = 1e9;
ev = g.strike(1);
check(ev[0].hit === 'player' && ev[0].target === 2 && ev[1].t === 'out' && ev[1].id === 2 && ev[1].by === 1 && g.player(2).out && g.player(2).by === 1 && fig(g, 2).st === 'down' && g.player(1).shots === 0, 'a player: out for the round');
check(st.phase === 'play', 'three players, one out: the round goes on');
run(g, C.STRIKE_CD + 50);
put(g, 3, 100 + 20, 300);
check(g.strike(1).length === 0 && !g.player(3).out, 'no tries left: nothing happens');
check(g.strike(2).length === 0, 'who is out tears no masks off');
// who is out steers a spotlight
const sp = Object.assign({}, g.player(2).spot);
g.input(2, 1, 0); run(g, 500);
check(Math.abs(g.player(2).spot.x - sp.x - C.SPOT_SPEED / 2) < 3 && fig(g, 2).x === 130 && fig(g, 2).st === 'down', 'the stick of somebody who is out moves a spotlight, not the figure');
run(g, C.FAINT_MS * 2);
check(fig(g, 2).st === 'down' && fig(g, 2).pid === 2, 'the unmasked player stays lying where they fell');

// ---- the last one standing ----
put(g, 3, 400, 200); put(g, 1, 400 + 20, 200);
ev = g.strike(3);
check(ev.map(e => e.t).join() === 'strike,out,round' && ev[2].reason === 'last' && ev[2].winners.join() === '3' && st.phase === 'show' && g.player(3).wins === 1, 'only one left: the round is theirs');
check(g.strike(3).length === 0, 'the round is over: no more grabbing');
ev = to(g, 'count');
check(ev.length === 1 && ev[0].t === 'deal' && st.round === 2 && st.players.every(p => !p.out && !p.exposed && p.n === 0 && p.shots === C.SHOTS && p.gems.every(x => !x)) && g.player(3).wins === 1 && st.figs.every(f => f.st === 'ok'), 'next round: everybody back in, masks on, no jewels; wins stay');

// ---- all five jewels ----
to(g, 'play'); freeze(g);
put(g, 1, 480, 300); put(g, 2, 480, 320);
ev = [];
st.cases.forEach(c => { put(g, 3, c.x, c.y + 5); ev.push(...run(g, 50)); });
check(ev.filter(e => e.t === 'ding').length === 5 && ev[ev.length - 1].t === 'round' && ev[ev.length - 1].reason === 'gems' && ev[ev.length - 1].winners.join() === '3', 'five jewels: the round is won at once');
ev = to(g, 'over');
check(g.player(3).wins === 2 && ev[0].t === 'over' && ev[0].winners.join() === '3' && st.winners.join() === '3' && g.ranking()[0].id === 3, 'two round wins were the target: the match is over');
check(g.step(1).length === 0 && g.strike(1).length === 0, 'over stays over');

// ---- time ----
g = S.create({ players: [1, 2], seed: 3, roundSec: 10, wins: 3 });
st = g.state;
to(g, 'play'); freeze(g);
put(g, 1, 100, 100); put(g, 2, 300, 300);
put(g, 1, st.cases[1].x, st.cases[1].y);
ev = to(g, 'show');
check(ev.some(e => e.t === 'round' && e.reason === 'time' && e.winners.join() === '1') && g.player(1).wins === 1, 'time up: the most jewels win the round');
to(g, 'play'); freeze(g);
put(g, 1, 100, 100); put(g, 2, 300, 300);
ev = to(g, 'show');
check(ev.some(e => e.t === 'round' && e.reason === 'time' && e.winners.length === 0) && g.player(1).wins === 1 && g.player(2).wins === 0, 'time up with nobody ahead: nobody gets the round');
to(g, 'play'); freeze(g);
put(g, 1, st.cases[0].x, st.cases[0].y); put(g, 2, st.cases[2].x, st.cases[2].y);
ev = to(g, 'show');
check(ev.some(e => e.t === 'round' && e.winners.length === 0), 'a tie in jewels: nobody gets the round');

// ---- joining and leaving ----
to(g, 'play'); freeze(g);
put(g, 1, 100, 100); put(g, 2, 300, 300);
g.add(7); g.add(7);
check(st.players.length === 3 && g.player(7).waiting && g.player(7).fig === -1 && g.snapshot(7).me === -1, 'who joins during a round waits for the next one');
g.input(7, 0, 1); run(g, 500);
check(g.player(7).spot.y > C.H / 2 + 100 && g.strike(7).length === 0, 'and steers a spotlight meanwhile');
const f2 = fig(g, 2);
ev = g.remove(2);
check(st.players.length === 2 && f2.pid === 0 && f2.st === 'ok' && st.figs.length === 20 && ev.length === 0 && st.phase === 'play', 'who leaves: their figure strolls on as a guest; one player may go on alone');
ev = to(g, 'show');
ev = to(g, 'count');
check(st.figs.length === S.crowd(2) && !g.player(7).waiting && g.player(7).fig >= 0 && st.figs[g.player(7).fig].pid === 7, 'next round: the newcomer has a figure');
to(g, 'play'); freeze(g);
put(g, 1, 100, 100); put(g, 7, 100 + 30, 100);
g.strike(7);
check(st.phase === 'show' && st.reason === 'last', 'two players, one unmasked: round over');
g = S.create({ players: [1, 2, 3], seed: 8, roundSec: 30, wins: 1 });
to(g, 'play'); freeze(g);
put(g, 1, 100, 100); put(g, 2, 130, 100); put(g, 3, 600, 400);
g.strike(1);
ev = g.remove(3);
check(ev.length === 1 && ev[0].t === 'round' && ev[0].reason === 'last' && ev[0].winners.join() === '1', 'the third one leaves while the second is out: the last one standing wins');
g = S.create({ players: [1], seed: 8, roundSec: 20, wins: 1 });
to(g, 'play');
check(g.state.figs.length === 18, 'alone: 18 figures');
ev = to(g, 'show');
check(ev.some(e => e.t === 'round' && e.reason === 'time' && e.winners.length === 0), 'alone and no jewel: nobody wins');

// ---- bots (dev pages) reach all five cases ----
g = S.create({ players: [1], seed: 2, roundSec: 120, wins: 1 });
to(g, 'play');
ev = [];
for (let i = 0; i < 60 * 60 && g.state.phase === 'play'; i++) { const t = g.think(1); g.input(1, t[0], t[1]); ev.push(...g.step(DT)); }
check(ev.filter(e => e.t === 'ding').length === 5 && g.state.roundWinners.join() === '1' && g.state.roundMs - g.state.left > 15000, 'a figure that heads straight for the cases needs more than 15 seconds for all five');

console.log(process.exitCode ? '❌ Maskenball-Regeln fehlgeschlagen' : '✅ Maskenball-Regeln: ' + n + ' Checks bestanden');
