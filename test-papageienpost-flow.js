// Papageienpost end to end: the real shell + real controllers in JSDOM. Crew picking (switching, volunteering,
// shuffling, modes), captains, the hidden plan on the captain's phone, the clue form and its check, digging with
// the confirm sheet, turns, a phone reload, a late player, a captain leaving, the curse, rematch with rotating
// captains, co-op with its record, and the game ending when a crew is too small.
const { makeDom, makeBus, visible } = require('./test-helpers');

function fail(msg) { console.error('FEHLER: ' + msg); process.exitCode = 1; }
function check(cond, msg) { if (cond) console.log('✓ ' + msg); else fail(msg); }
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function until(fn, ms, what) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (fn()) return true; await sleep(5); }
  fail('Timeout: ' + what); return false;
}

const SPEED = 8;
const bus = makeBus();
const screen = makeDom('screen.html', 'screen', bus, 'screen');
const cs = {};
function addPhone(l) {
  cs[l] = makeDom('controller.html', 'controller', bus, l);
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
  get stage() { return this.$('v-papageienpost').dataset.stage; },
  cell(i) { return this.qa('#ppGrid .ppCell')[i]; },
  shown(id) { const e = this.$(id); return e.style.display !== 'none' && (!e.classList.contains('on') || true); },
  num(k) { this.qa('#ppNums button').find(b => b.textContent === k).click(); },
  type(w) { const i = this.$('ppWord'); i.value = w; i.dispatchEvent(new this.dom.window.Event('input', { bubbles: true })); }
});
const join = (p, name) => { p.$('nameInput').value = name; p.$('joinBtn').click(); };

(async () => {
  const ps = ['c1', 'c2', 'c3', 'c4', 'c5'].map(addPhone);
  const [pA, pB, pC, pD, pE] = ps;
  await sleep(100);
  const w = screen.window;
  check(w.PapageiRules && w.PapageiRender && w.PapageiWoerter.length > 400 && pA.dom.window.PapageiRules && !pA.dom.window.PapageiWoerter, 'rules on both sides, words and picture only on the screen');
  const real = w.performance.now.bind(w.performance), t0 = real();
  w.performance.now = () => t0 + (real() - t0) * SPEED;
  w.localStorage.removeItem('ppRekord');
  const reported = [];
  const origReport = w.reportWinners;
  w.reportWinners = (ids) => { reported.push(ids.slice()); origReport(ids); };
  const spoken = [];
  const R = w.PapageiRules;

  ['Anna', 'Ben', 'Cleo', 'Dino', 'Eva'].forEach((n, i) => join(ps[i], n));
  await sleep(100);
  const pick = () => pA.qa('#gamePicker button').find(b => b.textContent === '🦜 Papageienpost');
  check(!!pick(), 'Papageienpost is in the game picker');
  pick().click(); await sleep(60);
  pA.send({ t: 'shellConfig', game: 'papageienpost', cfg: { modus: 'teams', fluch: '1', sanduhr: '0', eigene: 'Tante Erna, Pommes', stimme: 'on' } });
  await sleep(40);
  pA.$('startBtn').click();
  await sleep(150);
  const dbg = () => w.eval('active && active._debug()');
  const st = () => dbg().state;
  dbg().view.speak = (t) => spoken.push(t);

  // ---- crew picking ----
  check(dbg().phase === 'teams' && ps.every(p => visible(p.dom) === 'v-papageienpost' && p.stage === 'teams'), 'start → the crew phase on every phone');
  const teamOf = () => dbg().teamOf, size = (t) => Object.values(teamOf()).filter(x => x === t).length;
  check(size(0) + size(1) === 5 && Math.abs(size(0) - size(1)) === 1, 'the crews are dealt evenly');
  const tB = teamOf()[pB.id];
  check(pB.last('ppTeams').mine === tB && pB.$('ppMine').textContent.includes(R.TEAMS[tB].name), 'the phone shows its crew');
  check(pA.$('ppGo').style.display === '' && pB.$('ppGo').style.display === 'none' && pA.$('ppHostTools').style.display === 'flex' && pB.$('ppHostTools').style.display === 'none', 'only the host can cast off, shuffle and switch modes');
  // make it 3 vs 2: Anna, Ben, Cleo in crew 0; Dino, Eva in crew 1
  const want = { [pA.id]: 0, [pB.id]: 0, [pC.id]: 0, [pD.id]: 1, [pE.id]: 1 };
  ps.forEach(p => { if (teamOf()[p.id] !== want[p.id]) p.$('ppMine').click(); });
  await sleep(30);
  check(ps.every(p => teamOf()[p.id] === want[p.id]), 'a tap on your crew switches it');
  pD.$('ppMine').click(); await sleep(20);
  check(pA.last('ppTeams').canStart === false && pA.$('ppGo').disabled && /mindestens 2/.test(pA.$('ppWhy').textContent), 'a crew of one: no casting off, and the host is told why');
  pD.$('ppMine').click(); await sleep(20);
  check(pA.last('ppTeams').canStart === true && !pA.$('ppGo').disabled, 'back to 3 vs 2: ready');
  pC.$('ppCapBtn').click(); await sleep(20);
  check(dbg().wantCap.has(pC.id) && pC.$('ppCapBtn').classList.contains('on') && pA.last('ppTeams').lists[0].some(p => p.n === 'Cleo' && p.cap), 'Cleo wants to be captain; everybody sees the hat');
  pB.send({ t: 'ppShuffle' }); pB.send({ t: 'ppMode', mode: 'coop' }); pB.send({ t: 'ppGo' }); await sleep(20);
  check(dbg().phase === 'teams' && dbg().mode === 'teams' && ps.every(p => teamOf()[p.id] === want[p.id]), 'guests cannot shuffle, switch modes or cast off');
  pA.$('ppModeBtn').click(); await sleep(20);
  check(dbg().mode === 'coop' && pB.last('ppTeams').mode === 'coop' && pB.$('ppMine').disabled && pA.$('ppShuffle').style.display === 'none', 'the host switches to co-op');
  pA.$('ppModeBtn').click(); await sleep(20);
  check(dbg().mode === 'teams' && ps.every(p => teamOf()[p.id] === want[p.id]), 'and back; the crews stayed');

  // ---- cast off ----
  pA.$('ppGo').click(); await sleep(60);
  check(dbg().phase === 'game' && st().phase === 'clue' && st().crews[0].captain === pC.id && st().crews[0].members.length === 3 && st().crews[1].members.length === 2, 'cast off: Cleo is captain of crew 0');
  const capB = st().crews[1].captain;
  check(capB === pD.id || capB === pE.id, 'crew 1 got a captain without volunteers');
  check(st().cards.some(c => c.w === 'Tante Erna') && st().cards.some(c => c.w === 'Pommes'), 'own words lie on the island');
  check(JSON.parse(w.localStorage.getItem('ppUsed')).length === 25, 'the TV remembers the dealt words');
  const capOf = (t) => ps.find(p => p.id === st().crews[t].captain);
  const digOf = (t) => ps.filter(p => st().crews[t].members.includes(p.id) && p.id !== st().crews[t].captain);
  const sC = pC.last('ppState'), sA = pA.last('ppState');
  check(sC.captain === true && Array.isArray(sC.key) && sC.key.length === 25 && sA.captain === false && sA.key === null, 'only captains get the plan');
  check(sA.words.length === 25 && sA.open.every(k => k === null), 'everybody gets the words');
  // ensure crew 0 begins (whoever started, play from crew 0's view)
  const start = st().turn;
  const cap = capOf(start), digs = digOf(start), other = digOf(1 - start)[0] || capOf(1 - start);
  check(cap.$('ppClueBox').classList.contains('on') && !digs[0].$('ppClueBox').classList.contains('on') && !capOf(1 - start).$('ppClueBox').classList.contains('on'), 'only the captain on turn sees the clue form');
  check(/schreibt die Post/.test(digs[0].$('ppStatus').textContent), 'the diggers wait for the post');

  // the plan is visible only while held
  check(!cap.qa('#ppGrid .ppCell.plan').length && cap.$('ppPlan').style.display === '' && digs[0].$('ppPlan').style.display === 'none', 'the plan stays hidden; only the captain has the button');
  cap.$('ppPlan').dispatchEvent(new cap.dom.window.MouseEvent('mousedown', { bubbles: true }));
  check(cap.qa('#ppGrid .ppCell.plan').length === 25 && cap.qa('#ppGrid .ppCell.k3').length === 1, 'holding "Plan zeigen" shows the map');
  cap.dom.window.dispatchEvent(new cap.dom.window.MouseEvent('mouseup', { bubbles: true }));
  check(!cap.qa('#ppGrid .ppCell.plan').length, 'letting go hides it again');

  // ---- the clue ----
  const boardWord = st().cards[3].w;
  cap.type(boardWord.toLowerCase()); cap.num('2');
  check(cap.$('ppSend').disabled && /liegt auf der Insel/.test(cap.$('ppErr').textContent), 'a board word: the phone refuses it before sending');
  cap.send({ t: 'ppClue', w: boardWord, n: 2 }); await sleep(30);
  check(cap.last('ppNo').why === 'brett' && st().phase === 'clue', 'and so does the TV');
  digs[0].send({ t: 'ppClue', w: 'Seefahrt', n: 2 }); await sleep(20);
  check(st().phase === 'clue' && digs[0].last('ppNo').why === 'zug', 'a digger cannot send post');
  cap.type('zwei Worte');
  check(cap.$('ppSend').disabled && /einzelnes Wort/.test(cap.$('ppErr').textContent), 'two words: refused');
  cap.type('Seefahrt');
  check(!cap.$('ppSend').disabled && cap.$('ppErr').textContent === '', 'one word and a number: ready to send');
  cap.$('ppSend').click(); await sleep(40);
  check(st().phase === 'guess' && st().clue.w === 'Seefahrt' && st().clue.n === 2 && st().clue.left === 3, 'the clue arrives: three digs');
  check(!cap.$('ppClueBox').classList.contains('on') && /Seefahrt/.test(digs[0].$('ppStatus').textContent) && /Seefahrt/.test(other.$('ppStatus').textContent), 'every phone shows the clue');
  await until(() => spoken.some(s => /Seefahrt! Zwei!/.test(s)), 3000, 'the parrot croaks the clue once it has landed');

  // ---- digging ----
  const kinds = () => st().cards.map(c => c.k);
  const idx = (k) => st().cards.findIndex(c => c.k === k && !c.open);
  const mine = start;
  other.cell(idx(mine)).click();
  check(!other.$('ppSheet').classList.contains('on'), 'the other crew cannot dig');
  cap.cell(idx(mine)).click();
  check(!cap.$('ppSheet').classList.contains('on'), 'nor can the captain');
  const i1 = idx(mine);
  check(digs[0].cell(i1).classList.contains('can'), 'the diggers see where they may dig');
  digs[0].cell(i1).click();
  check(digs[0].$('ppSheet').classList.contains('on') && digs[0].$('ppSheetText').textContent.includes(st().cards[i1].w) && digs[0].cell(i1).classList.contains('pick'), 'a tap asks first: "ausgraben?"');
  digs[0].$('ppNo').click();
  check(!digs[0].$('ppSheet').classList.contains('on') && !st().cards[i1].open, '"Nein": nothing happens');
  digs[0].cell(i1).click(); digs[0].$('ppYes').click(); await sleep(20);
  check(st().cards[i1].open && st().found[mine] === 1 && st().clue.left === 2, '"Ja": dug, an own chest');
  check(digs[0].last('ppState').open[i1] === null, 'the phones learn it only after the TV has shown it');
  await until(() => digs[0].last('ppState').open[i1] === mine, 2000, 'phones get the result');
  check(digs[0].cell(i1).classList.contains('k' + mine) && digs[0].$('ppStop').style.display === '', 'the site shows its chest; "Aufhören" appears');
  await until(() => spoken.some(s => /Gold|Volltreffer|funkelt|Schatz/.test(s)), 2000, 'the parrot comments the find');
  // two diggers at once: the second confirm finds the site taken
  const i2 = idx(mine);
  if (digs[1]) {
    digs[0].cell(i2).click(); digs[1].cell(i2).click();
    digs[0].$('ppYes').click(); await sleep(20);
    check(st().cards[i2].open && st().found[mine] === 2, 'whoever confirms first digs');
    await until(() => digs[1].last('ppState').open[i2] !== null, 2000, 'the other phone learns it');
    check(!digs[1].$('ppSheet').classList.contains('on'), 'and its question goes away');
  }
  // a phone reload
  const n0 = pE.all('ppState').length;
  pE.send({ t: 'shellSync' }); await sleep(60);
  check(pE.all('ppState').length === n0 + 1 && pE.stage === 'game', 'shellSync (a phone reload) → the board again');
  // stop the turn
  digs[0].$('ppStop').click();
  check(digs[0].$('ppSheetText').textContent.includes('aufhören'), 'stopping asks first too');
  digs[0].$('ppYes').click(); await sleep(30);
  check(st().turn === 1 - start && st().phase === 'clue', 'stopped: the other crew gets post');
  await until(() => capOf(1 - start).$('ppClueBox').classList.contains('on'), 2000, 'the other captain gets the form');

  // ---- a late player ----
  const pF = addPhone('c6'); ps.push(pF);
  await sleep(100); join(pF, 'Finn'); await sleep(150);
  const tF = dbg().rules.crewOf(pF.id);
  check(tF >= 0 && st().crews[tF].members.length === 3 && visible(pF.dom) === 'v-papageienpost' && pF.stage === 'game' && pF.last('ppState').captain === false, 'Finn comes late: he digs for the smaller crew');

  // ---- a captain leaves ----
  const leaving = capOf(1 - start);
  bus.disconnect(leaving.l); await sleep(80);
  check(w.eval('active') !== null && st().crews[1 - start].captain !== leaving.id && st().crews[1 - start].captain !== null, 'a captain leaves: the next crew member takes over');
  const newCap = capOf(1 - start);
  await until(() => newCap.last('ppState') && newCap.last('ppState').captain === true && Array.isArray(newCap.last('ppState').key), 1000, 'the new captain gets the plan');
  check(newCap.$('ppClueBox').classList.contains('on'), 'and the clue form');

  // ---- the curse ----
  newCap.type('Fluchwort'); newCap.num('1'); newCap.$('ppSend').click(); await sleep(30);
  const curseDigger = digOf(1 - start)[0];
  const ic = st().cards.findIndex(c => c.k === R.FLUCH);
  curseDigger.cell(ic).click(); curseDigger.$('ppYes').click(); await sleep(20);
  check(st().phase === 'over' && st().winner === start && st().why === 'fluch', 'the cursed grave: the digging crew loses');
  check(reported.length === 1 && reported[0].sort().join() === st().crews[start].members.slice().sort().join(), 'the winning crew is reported for the evening');
  await until(() => pA.last('ppState').phase === 'over', 2000, 'phones learn the end');
  const sOver = pA.last('ppState');
  check(sOver.over.winner === start && Array.isArray(sOver.key) && pA.$('ppEnd').classList.contains('on'), 'at the end everybody gets the map');
  const host = ps.find(p => p.id === w.eval('hostId()'));
  const guest = ps.find(p => p !== host && cs[p.l] && bus.handlers[p.l]._id && p.last('ppState') && p.last('ppState').phase === 'over');
  check(host.$('ppAgain').style.display === '' && guest.$('ppAgain').style.display === 'none', 'only the host gets the rematch button');
  check(/Gewonnen|Verloren/.test(pA.$('ppEndBig').textContent), 'the phone says how it went');

  // ---- rematch: crew phase again, captains rotate ----
  const oldCaps = st().crews.map(c => c.captain);
  guest.send({ t: 'ppAgain' }); await sleep(20);
  check(dbg().phase === 'game', 'a guest cannot start the rematch');
  host.$('ppAgain').click(); await sleep(60);
  check(dbg().phase === 'teams' && dbg().wantCap.size === 0 && host.stage === 'teams', 'rematch → the crew phase, nobody volunteers yet');
  check(dbg().teamOf[pF.id] === tF, 'the crews stay as they were');
  host.$('ppGo').click(); await sleep(60);
  check(dbg().phase === 'game' && st().crews.every((c, t) => c.captain !== oldCaps[t] || c.members.length === 1), 'new captains: whoever was not captain yet');

  // ---- co-op ----
  host.$('abortBtn').click(); host.$('abortBtn').click(); await sleep(150);
  check(w.eval('active') === null && visible(host.dom) === 'v-shelllobby', 'abort → lobby');
  host.send({ t: 'shellConfig', game: 'papageienpost', cfg: { modus: 'coop', koop: 'schwer', fluch: '2', sanduhr: '0', eigene: '', stimme: 'off' } });
  await sleep(40);
  host.$('startBtn').click(); await sleep(150);
  check(dbg().mode === 'coop' && host.last('ppTeams').mode === 'coop' && host.last('ppTeams').lists[0].length === 5, 'co-op from the settings: one crew of five');
  host.$('ppGo').click(); await sleep(60);
  check(st().mode === 'coop' && st().crews.length === 1 && st().hints.left === 5 && st().cards.filter(c => c.k === R.FLUCH).length === 2, 'co-op: five clues, two curses');
  const ccap = capOf(0), cdig = digOf(0)[0];
  check(/🌊 5/.test(ccap.$('ppTitle').textContent), 'the phones show the clues left');
  ccap.type('Alles'); ccap.num('∞'); ccap.$('ppSend').click(); await sleep(30);
  check(st().clue.left === R.CONST.INF && st().hints.left === 4, '∞: dig as long as you like; one clue used');
  for (let k = 0; k < 8; k++) { const i = idx(0); cdig.cell(i).click(); cdig.$('ppYes').click(); await sleep(5); }
  check(st().phase === 'over' && st().winner === 0 && reported.length === 2 && reported[1].length === 5, 'all eight chests: won, the whole crew is reported');
  check(JSON.parse(w.localStorage.getItem('ppRekord')).schwer === 4, 'the record is kept: 4 clues left on schwer');
  await until(() => /Rekord/.test(cdig.$('ppEndBig').textContent), 2000, 'the phones hear about the record');

  // ---- too few players ----
  host.$('ppAgain').click(); await sleep(40);
  host.$('ppGo').click(); await sleep(60);
  check(dbg().phase === 'game', 'co-op rematch');
  const others = ps.filter(p => p !== host && bus.handlers[p.l] && st().crews[0].members.includes(p.id));
  for (const p of others.slice(0, -1)) { bus.disconnect(p.l); await sleep(40); }
  check(w.eval('active') !== null && st().crews[0].members.length === 2, 'two left: co-op goes on');
  bus.disconnect(others[others.length - 1].l); await sleep(80);
  check(w.eval('active') === null && visible(host.dom) === 'v-shelllobby', 'one left: back to the lobby');

  console.log(process.exitCode ? '❌ Papageienpost-Flow fehlgeschlagen' : '✅ Alle Papageienpost-Flow-Checks bestanden');
  process.exit(process.exitCode || 0);
})();
