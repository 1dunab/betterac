// Schätzbörse end to end: the real shell + real controllers in JSDOM. Checks typing a guess on the phone,
// the cards and chips, what each phone hears at the reveal, the clock, joining late, a phone reload,
// leaving, the end, rematch and abort.
const { makeDom, makeBus, visible } = require('./test-helpers');

function fail(msg) { console.error('FEHLER: ' + msg); process.exitCode = 1; }
function check(cond, msg) { if (cond) console.log('✓ ' + msg); else fail(msg); }
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function until(fn, ms, what) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (fn()) return true; await sleep(5); }
  fail('Timeout: ' + what); return false;
}

const SPEED = 8;   // the clocks run 8× faster (the screen's rules take at most 50 ms per frame, so about 3×)
const bus = makeBus();
const screen = makeDom('screen.html', 'screen', bus, 'screen');
const cs = {};
function addPhone(l) {
  cs[l] = makeDom('controller.html', 'controller', bus, l);
  cs[l].window.HTMLMediaElement.prototype.play = () => Promise.resolve();   // the wake-lock video: JSDOM cannot play
  // the phone's clocks run fast too: its countdown and the wait for the TV's pointer
  const pw = cs[l].window, pReal = pw.performance.now.bind(pw.performance), p0 = pReal(), st0 = pw.setTimeout.bind(pw);
  pw.performance.now = () => p0 + (pReal() - p0) * SPEED;
  pw.setTimeout = (fn, ms, ...a) => st0(fn, (ms || 0) / SPEED, ...a);
  const h = bus.handlers[l], orig = h.deliver; h.inbox = [];
  h.deliver = (m) => { if (m.type === 'message') h.inbox.push(m.data); orig(m); };
  return phone(l);
}
const phone = (l) => ({
  l, get id() { return bus.handlers[l]._id; }, dom: cs[l], $: (id) => cs[l].window.document.getElementById(id),
  qa: (sel) => [...cs[l].window.document.querySelectorAll(sel)],
  all: (t) => bus.handlers[l].inbox.filter(m => m.t === t),
  last(t) { return this.all(t).pop(); },
  send: (data) => bus.fromClient(l, JSON.stringify({ type: 'message', to: 0, data })),
  key(k) { this.qa('#sbKeys button').find(b => b.dataset.k === k).click(); },
  type(s) { String(s).split('').forEach(ch => this.key(ch)); },
  get stage() { return this.$('v-schaetzboerse').dataset.stage; },
  card(i) { return this.qa('#sbCards .sbCard')[i]; }
});
const join = (p, name) => { p.$('nameInput').value = name; p.$('joinBtn').click(); };

(async () => {
  const [p1, p2, p3] = ['c1', 'c2', 'c3'].map(addPhone);
  await sleep(100);
  const w = screen.window;
  check(w.SchaetzRules && w.SchaetzRender && w.SchaetzFragen.length > 100 && p1.dom.window.SchaetzRules && !p1.dom.window.SchaetzFragen, 'rules.js is loaded on both sides, the questions and the picture only on the screen');
  // three known questions, in this order
  w.SchaetzFragen = [
    { q: 'Wie viele Stufen?', a: 1000, u: 'Stufen', i: 'Viele.' },
    { q: 'In welchem Jahr?', a: 1989, u: '', i: '', k: 'jahr' },
    { q: 'Wie viele Beine?', a: 14, u: 'Beine', i: '' }
  ];
  w.shuffle = (a) => a;
  w.localStorage.removeItem('sbUsed');
  const real = w.performance.now.bind(w.performance), t0 = real();
  w.performance.now = () => t0 + (real() - t0) * SPEED;
  const reported = [];
  const origReport = w.reportWinners;
  w.reportWinners = (ids) => { reported.push(ids.slice()); origReport(ids); };
  const C = w.SchaetzRules.CONST;

  join(p1, 'Anna'); join(p2, 'Ben'); join(p3, 'Cleo');
  await sleep(100);
  const pick = () => p1.qa('#gamePicker button').find(b => b.textContent === '💰 Schätzbörse');
  check(!!pick(), 'Schätzbörse is in the game picker');
  pick().click(); await sleep(60);
  p1.send({ t: 'shellConfig', game: 'schaetzboerse', cfg: { fragen: 3, zeit: 15 } });
  await sleep(40);
  p1.$('startBtn').click();
  await sleep(150);
  const dbg = () => w.eval('active && active._debug()');
  const st = () => dbg().state;
  const pl = (p) => dbg().rules.player(p.id);

  // ---- guessing ----
  check(st() && st().phase === 'guess' && st().n === 0 && st().total === 3 && st().ms === 15000 && st().players.length === 3 && st().q.a === 1000, 'start → question 1 of 3, fifteen seconds');
  check(JSON.parse(w.localStorage.getItem('sbUsed')).length === 3, 'the TV remembers which questions it asked');
  check([p1, p2, p3].every(p => visible(p.dom) === 'v-schaetzboerse' && p.stage === 'ask'), 'the phones show the number pad');
  const ask = p1.last('sbAsk');
  check(ask.q === 'Wie viele Stufen?' && ask.u === 'Stufen' && ask.year === false && ask.n === 1 && ask.total === 3 && ask.mine === null && ask.host === true && p2.last('sbAsk').host === false && ask.ms > 13000, 'sbAsk: the question, the unit, the time');
  check(p1.$('sbQ').textContent === 'Wie viele Stufen?' && /Frage 1\/3/.test(p1.$('sbTitle').textContent) && p1.$('sbSend').disabled === true && p1.$('sbNum').textContent === '–', 'the phone shows the question; nothing to send yet');
  p1.key('000'); p1.key('0'); p1.key('9');
  check(p1.$('sbNum').textContent === '9', 'no leading zeros');
  p1.key('⌫'); p1.type('12'); p1.key('000'); p1.key('⌫');
  check(p1.$('sbNum').textContent === '1.200' && p1.$('sbUnit').textContent === 'Stufen' && p1.$('sbSend').disabled === false, 'typing 1200 shows 1.200 Stufen');
  p1.type('99999999999999');
  check(p1.$('sbNum').textContent.replace(/\./g, '').length === 12, 'twelve digits at most');
  for (let i = 0; i < 12; i++) p1.key('⌫');
  p1.type('900'); p1.$('sbSend').click();
  check(pl(p1).guess === 900 && p1.stage === 'msg' && /900 Stufen/.test(p1.$('sbBig').textContent), 'Anna hands in 900');
  p1.send({ t: 'sbGuess', v: 5 });
  check(pl(p1).guess === 900, 'a second guess is ignored');
  p2.send({ t: 'sbGuess', v: 'viel' }); p2.send({ t: 'sbGuess', v: -3 });
  check(pl(p2).guess === null, 'nonsense is no guess');
  // a phone reload while waiting
  const n0 = p1.all('sbAsk').length;
  p1.send({ t: 'shellSync' }); await sleep(60);
  check(p1.all('sbAsk').length === n0 + 1 && p1.last('sbAsk').mine === 900 && p1.stage === 'msg' && /900/.test(p1.$('sbBig').textContent), 'shellSync (a phone reload) → the question again, with the guess already made');
  p2.type('1300'); p2.$('sbSend').click();
  p3.type('900'); p3.$('sbSend').click();
  await until(() => st().phase === 'bet', 2000, 'everybody guessed → betting');
  await sleep(30);

  // ---- betting ----
  // 900 (Anna, Cleo), 1300 (Ben) and one house guess
  const bet = p1.last('sbBet');
  check(st().cards.length === 3 && bet.cards.length === 3 && bet.chips === 2 && bet.mine.length === 0 && bet.ready === false, 'three guesses and the house: three cards (two guesses were equal)');
  const iA = st().cards.findIndex(c => c.v === 900), iB = st().cards.findIndex(c => c.v === 1300), iH = st().cards.findIndex(c => c.owners[0] < 0);
  check(iA >= 0 && iB >= 0 && iH >= 0 && bet.cards[iA][1] === 'Anna, Cleo' && bet.cards[iA][3] === true && bet.cards[iB][3] === false && /Die Krake/.test(bet.cards[iH][1]), 'sbBet: whose card is whose');
  check(p1.stage === 'bet' && p1.qa('#sbCards .sbCard').length === 3 && p1.card(iA).classList.contains('mine') && /900/.test(p1.card(iA).textContent) && /×/.test(p1.card(iA).textContent), 'the phone lists the cards, its own one marked');
  // make the outcome certain: the house card is far off
  st().cards[iH].v = 5000000;
  p1.card(iA).click();
  check(pl(p1).bets.join() === String(iA) && /Noch 1 Chip/.test(p1.$('sbStatus').textContent) && /🪙/.test(p1.card(iA).textContent), 'a tap puts a chip down, and the TV knows');
  p1.card(iB).click(); p1.card(iB).click();
  check(pl(p1).bets.join() === iA + ',' + iB, 'only two chips');
  p1.$('sbUndo').click();
  check(pl(p1).bets.length === 0 && p1.$('sbUndo').disabled === true, '"Chips zurück" takes them back');
  p1.card(iA).click(); p1.card(iA).click(); p1.$('sbDone').click();
  check(pl(p1).bets.join() === iA + ',' + iA && pl(p1).ready === true && p1.$('sbDone').style.display === 'none' && p1.card(iA).disabled === true, 'both chips on her own card, ready: locked');
  p2.card(iA).click(); p2.card(iB).click(); p2.$('sbDone').click();
  p3.card(iH).click();
  check(st().phase === 'bet' && st().left > 5000, 'Cleo is still betting');
  // joining late, while the others bet
  const p4 = addPhone('c4');
  await sleep(100); join(p4, 'Dino'); await sleep(150);
  check(visible(p4.dom) === 'v-schaetzboerse' && pl(p4) && p4.stage === 'bet' && p4.qa('#sbCards .sbCard').length === 3, 'Dino joins while the others bet: he may bet too');
  p4.card(iB).click(); p4.$('sbDone').click();
  p3.$('sbDone').click();

  // ---- the reveal ----
  await until(() => st().phase === 'reveal', 2000, 'everybody ready → reveal');
  await sleep(30);
  const oA = st().cards[iA].odds;
  check(st().cards[iA].win && !st().cards[iB].win && pl(p1).pts === 3 + 2 * oA && pl(p2).pts === oA && pl(p3).pts === 3 && pl(p4).pts === 0, 'the 900 card is closest to 1000: owners +3, each chip on it its odds');
  const sh = p1.last('sbShow');
  check(sh.a === 1000 && sh.info === 'Viele.' && sh.guess === 900 && sh.gain.best === 3 && sh.gain.chips === 2 * oA && sh.gain.total === 3 + 2 * oA && sh.wait > 0 && sh.place === 1, 'sbShow: the answer and what it brought');
  check(/Fernseher/.test(p1.$('sbBig').textContent) && /^0 P/.test(p1.$('sbPts').textContent), 'the phone keeps quiet until the pointer on the TV has stopped');
  await until(() => /1\.000 Stufen/.test(p1.$('sbBig').textContent), 3000, 'the phone shows the result');
  check(/Bester Tipp \+3/.test(p1.$('sbSub').textContent) && /Chips \+/.test(p1.$('sbSub').textContent) && /Viele\./.test(p1.$('sbSub').textContent) && new RegExp('^' + (3 + 2 * oA) + ' P').test(p1.$('sbPts').textContent), 'with its parts, the fun fact and the new points');
  await until(() => /nichts/.test(p4.$('sbSub').textContent), 3000, 'Dino got nothing');

  // ---- question 2: a year; the clock alone ends the phases ----
  await until(() => st().phase === 'guess' && st().n === 1, 8000, 'question 2');
  await sleep(30);
  check(p2.stage === 'ask' && p2.last('sbAsk').year === true && p2.last('sbAsk').pts === oA, 'the next question arrives');
  p2.type('1990');
  check(p2.$('sbNum').textContent === '1990' && p2.$('sbUnit').textContent === 'Jahr', 'a year has no thousands dot');
  p1.type('1961'); p1.$('sbSend').click();
  await until(() => st().phase === 'bet', 9000, 'the clock ends the guessing');
  check(pl(p2).guess === 1990, 'time up: the number Ben had typed counts');
  check(pl(p3).guess === null && pl(p4).guess === null, 'who typed nothing has no card');
  await sleep(30);
  check(p3.stage === 'bet' && p3.qa('#sbCards .sbCard').length === 4, 'but may bet: two guesses and two from the house');
  const i90 = st().cards.findIndex(c => c.v === 1990);
  p3.card(i90).click();
  // leaving while betting
  bus.disconnect('c4'); await sleep(80);
  check(w.eval('active') !== null && !pl(p4) && st().players.length === 3, 'Dino leaves: the others play on');
  await until(() => st().phase === 'reveal', 9000, 'the clock ends the betting');
  check(st().cards[i90].chips.join() === String(p3.id), 'time up: Cleo\'s one chip lies where she put it');

  // ---- the finale and the end ----
  await until(() => st().phase === 'guess' && st().n === 2, 8000, 'question 3');
  await sleep(30);
  check(st().final === true && p1.last('sbAsk').final === true && /Finale 3\/3/.test(p1.$('sbTitle').textContent), 'the last question is the finale');
  pl(p2).pts = 0; pl(p1).pts = 0; pl(p3).pts = 0;
  p2.type('14'); p2.$('sbSend').click(); p1.type('99'); p1.$('sbSend').click(); p3.type('50'); p3.$('sbSend').click();
  await until(() => st().phase === 'bet', 2000, 'betting 3');
  await sleep(30);
  [p1, p2, p3].forEach(p => p.$('sbDone').click());
  await until(() => st().phase === 'reveal', 2000, 'reveal 3');
  check(pl(p2).pts === (3 + 2) * 2 && pl(p2).gain.exact === 2 && pl(p2).gain.mult === 2, 'Ben hits 14 exactly in the finale: (3 + 2) × 2');
  await until(() => st().phase === 'over', 8000, 'over');
  await sleep(30);
  check(st().winners.join() === String(p2.id) && reported.length === 1 && reported[0].join() === String(p2.id), 'Ben wins: reported for the evening');
  check(p2.last('sbEnd').won === true && /DU gewinnst/.test(p2.$('sbBig').textContent) && /Ben gewinnt/.test(p1.$('sbBig').textContent) && /10 Punkte/.test(p2.$('sbSub').textContent), 'the phones know who won');
  check(p1.$('sbAgain').style.display === '' && p2.$('sbAgain').style.display === 'none', 'only the host gets the rematch button');
  p2.send({ t: 'sbAgain' }); await sleep(40);
  check(st().phase === 'over', 'sbAgain from a guest is ignored');
  bus.disconnect('c1'); await sleep(80);
  check(p2.$('sbAgain').style.display === '' && p3.$('sbAgain').style.display === 'none', 'the host leaves: the new host has the rematch button');
  p2.$('sbAgain').click(); await sleep(80);
  check(st().phase === 'guess' && st().n === 0 && st().players.length === 2 && st().players.every(p => p.pts === 0) && p2.stage === 'ask' && p2.$('sbAgain').style.display === 'none', 'rematch: question 1 again with whoever is still there');
  check(JSON.parse(w.localStorage.getItem('sbUsed')).length === 3, 'all questions used up: the list starts over');

  // ---- abort, everybody leaves ----
  p2.$('abortBtn').click(); p2.$('abortBtn').click(); await sleep(150);
  check(w.eval('active') === null && visible(p2.dom) === 'v-shelllobby', 'abort → lobby');
  p2.$('startBtn').click(); await sleep(150);
  bus.disconnect('c3'); await sleep(80);
  check(w.eval('active') !== null && st().players.length === 1, 'one player may go on alone');
  bus.disconnect('c2'); await sleep(100);
  check(w.eval('active') === null, 'nobody left → back to the lobby');

  console.log(process.exitCode ? '❌ Schätzbörse-Flow fehlgeschlagen' : '✅ Alle Schätzbörse-Flow-Checks bestanden');
  process.exit(process.exitCode || 0);
})();
