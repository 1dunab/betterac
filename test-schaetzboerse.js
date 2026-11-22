// Schätzbörse rules and questions in plain Node: the question list, odds, guessing, the house, cards,
// betting, who scores what, the finale, leaving and joining, the end.
const R = require('./public/games/schaetzboerse/rules.js');
const FRAGEN = require('./public/games/schaetzboerse/fragen.js');
const C = R.CONST;

let n = 0;
function fail(msg) { console.error('FEHLER: ' + msg); process.exitCode = 1; }
function check(cond, msg) { n++; if (cond) console.log('✓ ' + msg); else fail(msg); }
const DT = 1 / 60;
// run until the phase changes (or for ms); returns the events
function run(g, ms) { const ev = []; for (let t = 0; t < ms; t += DT * 1000) ev.push(...g.step(DT)); return ev; }
function to(g, phase, max) { const ev = []; for (let t = 0; t < (max || 120000) && g.state.phase !== phase; t += DT * 1000) ev.push(...g.step(DT)); return ev; }
const Q = (a, extra) => Object.assign({ q: 'Frage?', a, u: 'Dinge', i: '' }, extra || {});

// ---- the questions ----
check(FRAGEN.length >= 150, 'at least 150 questions (' + FRAGEN.length + ')');
check(new Set(FRAGEN.map(q => q.q)).size === FRAGEN.length, 'no question twice');
check(FRAGEN.every(q => R.valid(q.a)), 'every answer is a whole number ≥ 0');
check(FRAGEN.every(q => typeof q.q === 'string' && q.q.length >= 12 && q.q.length <= 100 && q.q.endsWith('?')), 'every question is one short sentence with a question mark');
check(FRAGEN.every(q => typeof q.i === 'string' && q.i.length <= 90), 'the line after the reveal is short');
check(FRAGEN.every(q => (q.k === 'jahr') === (q.u === '') && (q.k === undefined || q.k === 'jahr')), 'every question has a unit, except the years');
check(FRAGEN.filter(q => q.k === 'jahr').every(q => q.a >= 1 && q.a <= 2025 && /^In welchem Jahr/.test(q.q)), 'years are years');
check(FRAGEN.filter(q => q.max !== undefined).every(q => q.a <= q.max) && FRAGEN.some(q => q.max === 100), 'a cap (percent) is never below the answer');
check(FRAGEN.filter(q => q.k === 'jahr').length <= FRAGEN.length / 3, 'years are a minority');

// ---- small things ----
check(R.fmt(1665) === '1.665' && R.fmt(13983816) === '13.983.816' && R.fmt(999) === '999' && R.fmt(0) === '0' && R.fmt(1989, true) === '1989', 'numbers get thousands dots, years do not');
check([0, 1, 2, 3, 4].map(i => R.oddsOf(i, 5)).join() === '4,3,2,3,4' && [0, 1, 2, 3].map(i => R.oddsOf(i, 4)).join() === '3,2,2,3', 'odds: 2 in the middle, more towards the edges');
check([0, 1, 2, 3, 4, 5, 6, 7].map(i => R.oddsOf(i, 8)).join() === '5,4,3,2,2,3,4,5' && R.oddsOf(0, 1) === 2 && R.oddsOf(0, 2) === 2 && R.oddsOf(0, 12) === C.ODDS_MAX, 'odds for one, two, eight, twelve cards');
check(R.human(1665) === 1700 && R.human(86) === 86 && R.human(384400) === 380000 && R.human(99.6) === 100, 'house guesses are round numbers');
check(R.valid(0) && R.valid(C.MAX) && !R.valid(-1) && !R.valid(1.5) && !R.valid('7') && !R.valid(NaN) && !R.valid(C.MAX + 1), 'what counts as a guess');

// ---- guessing ----
let g = R.create({ players: [1, 2, 3, 4], questions: [Q(100), Q(50), Q(1000)], sec: 20, seed: 1, house: false });
let st = g.state;
check(st.phase === 'guess' && st.n === 0 && st.total === 3 && st.left === 20000 && st.players.length === 4 && !st.final, 'start: guessing, question 1 of 3, twenty seconds');
check(g.guess(1, 90) === true && g.player(1).guess === 90, 'a guess is taken');
check(g.guess(1, 95) === false && g.player(1).guess === 90, 'and is final');
check(!g.guess(2, -5) && !g.guess(2, 1.5) && !g.guess(2, '80') && !g.guess(2, null) && !g.guess(9, 80) && g.player(2).guess === null, 'nonsense and strangers are refused');
run(g, 1000);
check(st.phase === 'guess' && st.left > 18000, 'the clock runs while somebody still thinks');
g.guess(2, 130); g.guess(3, 90);
check(st.left > 18000, 'three of four: still waiting');
g.guess(4, 400);
check(st.left <= C.READY_MS, 'everybody guessed: the phase ends at once');
let ev = to(g, 'bet');
check(ev.length === 1 && ev[0].t === 'bet' && st.left === 20000 && st.since === 0, 'bet phase, with a fresh clock');

// ---- cards ----
check(st.cards.map(c => c.v).join() === '90,130,400', 'cards lie sorted; equal guesses share one');
check(st.cards[0].owners.join() === '1,3' && st.cards[1].owners.join() === '2' && st.cards.map(c => c.odds).join() === '3,2,3', 'owners and odds');
check(!g.guess(1, 5), 'no guessing while betting');

// ---- betting ----
check(g.bet(1, [0, 0], false) && g.player(1).bets.join() === '0,0' && !g.player(1).ready, 'two chips on one card');
check(g.bet(1, [1, 2], false) && g.player(1).bets.join() === '1,2', 'chips may move until ready');
check(g.bet(2, [0, 1, 2, 2], false) && g.player(2).bets.join() === '0,1', 'no more than two chips');
check(g.bet(3, [7, -1, 'x', 1.5, 2], false) && g.player(3).bets.join() === '2', 'chips on cards that do not exist are dropped');
check(g.bet(4, 'quatsch', false) && g.player(4).bets.length === 0, 'nonsense is no chips');
check(g.bet(1, [1, 1], true) && g.player(1).ready && !g.bet(1, [2, 2], true) && g.player(1).bets.join() === '1,1', 'ready locks the chips');
g.bet(2, [0, 1], true); g.bet(3, [2], true);
check(st.left > 10000, 'one still betting: waiting');
g.bet(4, [], true);
check(st.left <= C.READY_MS, 'everybody ready: the phase ends at once');
ev = to(g, 'reveal');

// ---- who scores ----
// truth 100: 90 is 10 away, 130 is 30 away → the 90 card wins (odds 3)
check(ev[0].t === 'reveal' && ev[0].any === true && st.cards.map(c => c.win).join() === 'true,false,false', 'the closest card wins');
check(g.player(1).gain.best === C.BEST && g.player(1).gain.chips === 0 && g.player(1).gain.total === 3 && g.player(1).pts === 3, 'owner without a chip on it: +3');
check(g.player(3).gain.best === 3 && g.player(3).gain.total === 3, 'the other owner too');
check(g.player(2).gain.best === 0 && g.player(2).gain.chips === 3 && g.player(2).pts === 3, 'a chip on the winning card pays its odds');
check(g.player(4).gain.total === 0 && g.player(4).pts === 0, 'no chips, wrong guess: nothing');
check(st.cards[0].chips.join() === '2' && st.cards[1].chips.join() === '1,1,2' && st.cards[2].chips.join() === '3', 'the cards know whose chips lie on them');
check(st.left === C.REVEAL_MS && !g.bet(4, [0], false) && !g.guess(4, 1), 'during the reveal nothing is taken');
ev = to(g, 'guess');
check(ev[0].t === 'ask' && st.n === 1 && st.q.a === 50 && st.cards.length === 0 && st.players.every(p => p.guess === null && !p.ready && !p.bets.length && p.gain === null) && g.player(1).pts === 3, 'next question: everything fresh, points stay');

// exact hit, a tie between two cards, the clock ends the phases
g.guess(1, 50); g.guess(2, 40); g.guess(3, 60);
ev = to(g, 'bet');
check(st.phase === 'bet' && st.cards.length === 3 && g.player(4).guess === null, 'time up: who did not guess has no card');
g.bet(4, [0, 2], false);
to(g, 'reveal');
check(st.cards.map(c => c.win).join() === 'false,true,false' && g.player(1).gain.best === 3 && g.player(1).gain.exact === C.EXACT && g.player(1).gain.total === 5, 'an exact hit brings the bonus');
check(g.player(4).gain.total === 0 && st.cards[0].chips.join() === '4', 'time up: chips lie where they were put');
to(g, 'guess');
check(st.final === true && st.n === 2, 'the last question is the finale');
g.guess(1, 900); g.guess(2, 1100); g.guess(3, 5000); g.guess(4, 100);
to(g, 'bet');
check(st.cards.map(c => c.odds).join() === '3,2,2,3', 'four cards');
g.bet(1, [1, 2], true); g.bet(2, [1, 1], true); g.bet(3, [3, 0], true); g.bet(4, [2, 2], true);
ev = to(g, 'reveal');
check(st.cards.map(c => c.win).join() === 'false,true,true,false', '900 and 1100 are equally close to 1000: both cards win');
check(g.player(1).gain.total === (3 + 2 + 2) * 2 && g.player(1).gain.mult === 2, 'finale: owner + two winning chips, doubled');
check(g.player(2).gain.total === (3 + 4) * 2 && g.player(4).gain.total === 4 * 2 && g.player(3).gain.total === 0, 'everybody else likewise');
ev = to(g, 'over');
const top = Math.max(...st.players.map(p => p.pts));
check(ev[0].t === 'over' && st.winners.join() === String(g.ranking()[0].id) && g.ranking()[0].pts === top && ev[0].winners.join() === st.winners.join(), 'after the last question: the one with the most points wins');
check(g.ranking().map(p => p.pts).join() === g.ranking().map(p => p.pts).sort((a, b) => b - a).join(), 'ranking is sorted');
check(g.step(1).length === 0 && st.phase === 'over', 'over stays over');

// ---- the house ----
g = R.create({ players: [1], questions: [Q(1665)], sec: 10, seed: 7 });
g.guess(1, 1500);
to(g, 'bet');
st = g.state;
const owners = st.cards.reduce((a, c) => a.concat(c.owners), []);
check(owners.length === C.FILL_TO && owners.filter(id => id < 0).length === 3 && st.cards.length === 4, 'one player: three house guesses fill up to four cards');
check(st.cards.every(c => c.v >= 1 && R.valid(c.v)) && new Set(st.cards.map(c => c.v)).size === 4, 'all different, all legal');
check(!st.final, 'a single question is no finale');
g.bet(1, [0, 1], true);
to(g, 'reveal');
check(st.players.length === 1 && st.cards.some(c => c.win), 'the house wins no points but its card may win');
let close = 0, total = 0, wild = 0;
for (let s = 1; s <= 200; s++) {
  const h = R.create({ players: [1], questions: [Q(1665)], sec: 10, seed: s });
  to(h, 'bet');
  const vs = h.state.cards.map(c => c.v);
  if (vs.length !== 3 || new Set(vs).size !== 3) total = -1e9;
  total++;
  if (vs.some(v => Math.abs(v - 1665) <= 1665 * 0.25)) close++;
  if (vs.some(v => v > 1665 * 2 || v < 1665 / 2)) wild++;
}
check(total === 200, 'nobody guessed: three distinct house cards, every time');
check(close > 170 && wild > 60, 'one house guess is usually close, one often far off (' + close + ', ' + wild + ' of 200)');
let ok = true;
for (let s = 1; s <= 100; s++) {
  const h = R.create({ players: [], questions: [Q(1989, { k: 'jahr', u: '' }), Q(71, { max: 100 }), Q(3), Q(2024, { k: 'jahr', u: '' })], sec: 1, seed: s });
  h.add(1);
  for (let k = 0; k < 4; k++) {
    to(h, 'bet');
    const q = h.state.q, vs = h.state.cards.map(c => c.v);
    if (new Set(vs).size !== 3) ok = false;
    if (q.k === 'jahr' && vs.some(v => v > new Date().getFullYear() || v < 1)) ok = false;
    if (q.max && vs.some(v => v > q.max)) ok = false;
    if (vs.some(v => v < 1)) ok = false;
    if (k < 3) to(h, 'guess');
  }
}
check(ok, 'house guesses respect the cap, never lie in the future, never below 1, never collide');
g = R.create({ players: [1, 2, 3, 4], questions: [Q(10)], sec: 5, seed: 3 });
[5, 6, 7, 8].forEach((v, i) => g.guess(i + 1, v));
to(g, 'bet');
check(g.state.cards.length === 4 && g.state.cards.every(c => c.owners.every(id => id > 0)), 'four guesses: the house stays out');

// ---- leaving, joining, nobody guessing ----
g = R.create({ players: [1, 2, 3], questions: [Q(100), Q(100)], sec: 20, seed: 2, house: false });
st = g.state;
g.guess(1, 10); g.guess(2, 20);
g.remove(3);
check(st.players.length === 2 && st.left <= C.READY_MS, 'the one everybody waited for leaves: on it goes');
to(g, 'bet');
g.add(4); g.add(4);
check(st.players.length === 3 && g.player(4).pts === 0 && g.bet(4, [1, 1], true), 'who joins while betting may bet');
g.bet(1, [0], true);
g.remove(2);
check(st.left <= C.READY_MS && st.cards[1].owners.join() === '2', 'a card stays when its owner leaves');
to(g, 'reveal');
check(g.player(4).gain.chips === 4 && g.player(4).pts === 4 && g.player(1).gain.total === 0, 'the chip on the leaver\'s card still pays');
to(g, 'guess');
to(g, 'bet');
check(st.cards.length === 0, 'nobody guessed and no house: no cards');
to(g, 'reveal');
check(st.players.every(p => p.gain.total === 0), 'and no points');
to(g, 'over');
check(st.winners.join() === '4', 'the end names the leader');
g = R.create({ players: [1, 2], questions: [Q(5)], sec: 1, seed: 2, house: false });
to(g, 'over');
check(g.state.winners.length === 0, 'nobody scored: nobody wins');
g = R.create({ players: [1], questions: [], sec: 1 });
check(g.step(1).length === 0 && g.state.total === 0, 'no questions: nothing happens');

console.log(process.exitCode ? '❌ Schätzbörse-Regeln fehlgeschlagen' : '✅ Alle ' + n + ' Schätzbörse-Regel-Checks bestanden');
