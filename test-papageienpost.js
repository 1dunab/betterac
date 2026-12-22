// Papageienpost rules and words in plain Node: the word list, own words, the deal, the clue check,
// digging (own, foreign, sand, curse), the number (n+1, 0, ∞), stopping, the hourglass, co-op and the tide,
// leaving and joining.
const R = require('./public/games/papageienpost/rules.js');
const W = require('./public/games/papageienpost/woerter.js');
const C = R.CONST;

function fail(msg) { console.error('FEHLER: ' + msg); process.exitCode = 1; }
function check(cond, msg) { if (cond) console.log('✓ ' + msg); else fail(msg); }
const count = (cards, k) => cards.filter(c => c.k === k).length;
const where = (g, k) => g.state.cards.map((c, i) => (c.k === k && !c.open ? i : -1)).filter(i => i >= 0);

// ---- words ----
check(W.length >= 400, 'at least 400 words (' + W.length + ')');
check(new Set(W.map(R.norm)).size === W.length, 'no word twice');
check(W.every(w => /^[A-ZÄÖÜ][a-zäöüß]+$/.test(w) && w.length <= 11), 'every word is one capitalised word of at most 11 letters');
check(!W.some(w => ['schatz', 'truhe', 'papagei', 'kapitaen', 'insel'].includes(R.norm(w))), 'no words that would confuse the game');

// ---- small things ----
check(R.norm(' Äpfel ') === 'aepfel' && R.norm('STRAßE') === R.norm('strasse') && R.norm('Mühle') === R.norm('MUEHLE'), 'norm: case, umlauts and ß do not matter');
check(R.parseCustom('Tante Erna, Pommes ,pommes, Döner').join('|') === 'Tante Erna|Pommes|Döner', 'own words: commas separate, doubles go');
check(R.parseCustom('Pommes  Döner Bier').join('|') === 'Pommes|Döner|Bier' && R.parseCustom('').length === 0, 'without commas, spaces separate');
check(R.parseCustom(Array.from({ length: 20 }, (_, i) => 'W' + i).join(',')).length === C.CUSTOM_MAX && R.parseCustom('Donaudampfschifffahrt')[0].length === C.CUSTOM_LEN, 'at most 12 own words, 14 letters each');
check([0, 1, 9, -1].every(R.validN) && ![10, -2, 1.5, '3', null].some(R.validN), 'the number: 0 to 9 or ∞');

// ---- the deal ----
const crews = [[1, 2, 3], [4, 5]];
let g = R.create({ mode: 'teams', crews, pool: W, fluch: 1, seed: 7, start: 0 });
let st = g.state;
check(st.cards.length === 25 && new Set(st.cards.map(c => R.norm(c.w))).size === 25, '25 different words');
check(count(st.cards, 0) === 9 && count(st.cards, 1) === 8 && count(st.cards, R.FLUCH) === 1 && count(st.cards, R.LEER) === 7, 'start crew 9, other 8, one curse, 7 sand');
check(st.need.join() === '9,8' && st.found.join() === '0,0' && st.turn === 0 && st.phase === 'clue', 'the starting crew needs 9 and begins');
const g1 = R.create({ mode: 'teams', crews, pool: W, fluch: 3, seed: 7, start: 1 });
check(count(g1.state.cards, 1) === 9 && count(g1.state.cards, R.FLUCH) === 3 && count(g1.state.cards, R.LEER) === 5 && g1.state.need.join() === '8,9' && g1.state.turn === 1, 'three curses, crew 1 starts');
check(R.create({ crews, pool: W, seed: 3 }).state.cards.map(c => c.w).join() === R.create({ crews, pool: W, seed: 3 }).state.cards.map(c => c.w).join(), 'the same seed deals the same board');
const gc = R.create({ mode: 'teams', crews, pool: W, custom: ['Tante Erna', 'Bank', 'bank'], seed: 1 });
check(gc.state.cards.some(c => c.w === 'Tante Erna') && gc.state.cards.filter(c => R.norm(c.w) === 'bank').length === 1, 'own words are on the board, never twice');
check(R.create({ crews, pool: ['A', 'B'], seed: 1 }).state.phase === 'over', 'too few words: no game');
check(g.crewOf(2) === 0 && g.crewOf(5) === 1 && g.crewOf(9) === -1 && g.isCaptain(1) && g.isCaptain(4) && !g.isCaptain(2), 'crews and captains');

// ---- the clue ----
const onBoard = st.cards[0].w;
check(R.checkClue('Seefahrt', st.cards) === null && R.checkClue('Hafen-Kneipe', st.cards) === null, 'one word, also with a hyphen');
check(R.checkClue('zwei Worte', st.cards) === 'wort' && R.checkClue('', st.cards) === 'wort' && R.checkClue('123', st.cards) === 'wort' && R.checkClue('x'.repeat(25), st.cards) === 'wort', 'two words, nothing, only digits, too long: refused');
check(R.checkClue(onBoard.toUpperCase(), st.cards) === 'brett', 'a covered word of the board is refused, whatever its case');
check(!g.clue(2, 'Meer', 2).ok && g.clue(2, 'Meer', 2).why === 'zug' && !g.clue(4, 'Meer', 2).ok, 'only the captain on turn gives a clue');
check(g.clue(1, 'Meer', 12).why === 'zahl' && g.clue(1, onBoard, 1).why === 'brett', 'wrong number, board word: refused');
let r = g.clue(1, ' Seefahrt ', 2);
check(r.ok && r.ev[0].t === 'clue' && st.phase === 'guess' && st.clue.w === 'Seefahrt' && st.clue.left === 3 && st.log.length === 1, 'clue 2 → three digs');
check(!g.clue(1, 'Noch', 1).ok, 'no second clue while digging');

// ---- digging ----
check(g.dig(1, where(g, 0)[0]).why === 'zug' && g.dig(4, where(g, 0)[0]).why === 'zug', 'captains and the other crew do not dig');
check(g.dig(2, 99).why === 'feld' && g.dig(2, 1.5).why === 'feld', 'no such site');
check(!g.stop(2).ok, 'no stopping before the first dig');
r = g.dig(2, where(g, 0)[0]);
check(r.ok && r.ev[0].res === 'eigen' && st.found[0] === 1 && st.clue.left === 2 && st.phase === 'guess', 'own chest: counts, dig on');
const first = st.log[0].picks[0].i;
check(g.dig(3, first).why === 'feld', 'an open site cannot be dug again');
g.dig(3, where(g, 0)[0]);
r = g.dig(2, where(g, 0)[0]);
check(st.found[0] === 3 && r.ev.map(e => e.t).join() === 'dig,turn' && r.ev[1].why === 'genug' && st.turn === 1 && st.phase === 'clue' && st.clue === null, 'n+1 digs used: the other crew is on turn');
check(st.cards[first].by === 0 && st.cards[first].who === 2, 'a site knows who dug it');
g.clue(4, 'Lagune', 1);
r = g.dig(5, where(g, 0)[0]);
check(r.ev[0].res === 'fremd' && st.found[0] === 4 && st.turn === 0 && r.ev[1].why === 'fremd', 'the other crew\'s chest counts for them and ends the turn');
g.clue(1, 'Sandig', 0);
check(st.clue.left === C.INF, 'clue 0 → dig as long as you like');
r = g.dig(2, where(g, R.LEER)[0]);
check(r.ev[0].res === 'leer' && st.turn === 1 && r.ev[1].why === 'leer', 'sand ends the turn');
g.clue(4, 'Endlos', C.INF);
g.dig(5, where(g, 1)[0]);
check(st.phase === 'guess' && st.clue.left === C.INF, '∞: still digging after a hit');
r = g.stop(5);
check(r.ok && r.ev[0].why === 'stopp' && st.turn === 0, 'the crew stops after one dig');

// the curse
g.clue(1, 'Mut', 1);
r = g.dig(3, where(g, R.FLUCH)[0]);
check(r.ev.map(e => e.res || e.t).join() === 'fluch,over' && st.phase === 'over' && st.winner === 1 && st.why === 'fluch', 'the curse: the digging crew loses at once');
check(!g.clue(4, 'Noch', 1).ok && !g.dig(5, 0).ok, 'nothing happens after the end');

// winning, also by a present from the other crew
g = R.create({ mode: 'teams', crews, pool: W, seed: 11, start: 0 }); st = g.state;
g.clue(1, 'Alles', C.INF);
where(g, 0).slice(0, 8).forEach(i => g.dig(2, i));
r = g.dig(3, where(g, 0)[0]);
check(st.phase === 'over' && st.winner === 0 && st.why === 'alle' && r.ev.pop().t === 'over', 'the ninth chest wins');
g = R.create({ mode: 'teams', crews, pool: W, seed: 12, start: 0 }); st = g.state;
g.clue(1, 'Alles', C.INF); where(g, 1).slice(0, 7).forEach(i => { st.cards[i].open = true; st.found[1]++; });
r = g.dig(2, where(g, 1)[0]);
check(st.winner === 1 && st.why === 'geschenkt', 'digging up the other crew\'s last chest makes them win');

// ---- the hourglass ----
g = R.create({ mode: 'teams', crews, pool: W, seed: 5, start: 0, clueMs: 2000 }); st = g.state;
let ev = [];
for (let i = 0; i < 100 && st.turn === 0; i++) ev.push(...g.step(0.05));
check(ev.map(e => e.t).join() === 'zeit,turn' && st.turn === 1 && st.clueLeft === 2000, 'the hourglass runs out: the turn passes, the glass is full again');
g.clue(4, 'Schnell', 1);
check(g.step(5).length === 0, 'no hourglass while digging');

// ---- co-op ----
g = R.create({ mode: 'coop', crews: [[1, 2, 3]], pool: W, seed: 9, fluch: 2, hints: 'schwer' }); st = g.state;
check(st.crews.length === 1 && count(st.cards, 0) === 8 && count(st.cards, 1) === 0 && count(st.cards, R.FLUCH) === 2 && count(st.cards, R.LEER) === 15, 'co-op: 8 chests, 2 curses, the rest sand');
check(st.hints.left === 5 && st.hints.total === 5 && st.need.join() === '8', 'schwer: five clues');
g.clue(1, 'Eins', 1); g.dig(2, where(g, R.LEER)[0]);
check(st.turn === 0 && st.phase === 'clue' && st.hints.left === 4, 'sand: the same crew gives the next clue, one clue less');
for (let k = 0; k < 3; k++) { g.clue(1, 'Weiter' + 'abc'[k], 1); g.dig(2, where(g, R.LEER)[0]); }
check(st.hints.left === 1 && st.phase === 'clue', 'one clue left');
g.clue(1, 'Letzt', 1);
r = g.dig(3, where(g, R.LEER)[0]);
check(st.phase === 'over' && st.winner === -1 && st.why === 'flut', 'out of clues: the tide wins');
g = R.create({ mode: 'coop', crews: [[1, 2]], pool: W, seed: 9, hints: 'leicht' }); st = g.state;
g.clue(1, 'Alles', C.INF); where(g, 0).forEach(i => g.dig(2, i));
check(st.winner === 0 && st.why === 'alle' && st.hints.left === 8, 'all chests in one go: won with 8 clues left');
g = R.create({ mode: 'coop', crews: [[1, 2]], pool: W, seed: 9, hints: 'leicht' }); st = g.state;
g.clue(1, 'Weh', 1); g.dig(2, where(g, R.FLUCH)[0]);
check(st.winner === -1 && st.why === 'fluch', 'co-op curse: lost');
g = R.create({ mode: 'coop', crews: [[1, 2]], pool: W, seed: 9, hints: 'leicht', clueMs: 1000 }); st = g.state;
ev = []; for (let i = 0; i < 25; i++) ev.push(...g.step(0.05));
check(st.hints.left === 8 && ev[0].t === 'zeit' && st.log.length === 1 && st.log[0].w === null, 'co-op hourglass: costs a clue');

// ---- leaving and joining ----
g = R.create({ mode: 'teams', crews: [[1, 2, 3], [4, 5]], pool: W, seed: 2, start: 0 }); st = g.state;
r = g.remove(1);
check(r.length === 1 && r[0].t === 'captain' && r[0].id === 2 && st.crews[0].captain === 2 && g.viable(), 'the captain leaves: the next one takes over');
check(g.clue(2, 'Neu', 1).ok, 'and gives the clue');
check(g.remove(9).length === 0, 'a stranger leaving changes nothing');
g.remove(5);
check(!g.viable(), 'a crew of one: not playable');
check(g.add(6) === 1 && st.crews[1].members.join() === '4,6' && g.viable(), 'a late player joins the smaller crew');
check(g.add(6) === 1 && st.crews[1].members.length === 2, 'joining twice changes nothing');
g = R.create({ mode: 'coop', crews: [[1, 2]], pool: W, seed: 2 });
check(g.add(3) === 0 && g.viable() && (g.remove(2), g.remove(3), !g.viable()), 'co-op: one crew, at least two');

console.log(process.exitCode ? '❌ Papageienpost-Regeln fehlgeschlagen' : '✅ Alle Papageienpost-Regel-Checks bestanden');
