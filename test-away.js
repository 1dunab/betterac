// Phones that go dark or into another app, and the abort button. Real shell + real controllers in JSDOM.
// Checks: an away phone stays in the lobby (shown with 💤), an away host is stood in for after a while and gets the
// role back, a message from an away phone counts as "back", a socket that looks open but leads nowhere is noticed
// when the page comes back (what was written meanwhile still arrives), a phone the TV forgot joins again by itself,
// and "Abbrechen" needs a second tap.
const { makeDom, makeBus, visible } = require('./test-helpers');

function fail(msg) { console.error('FEHLER: ' + msg); process.exitCode = 1; }
function check(cond, msg) { if (cond) console.log('✓ ' + msg); else fail(msg); }
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function until(fn, ms, what) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (fn()) return true; await sleep(5); }
  fail('Timeout: ' + what); return false;
}

const bus = makeBus();
const screen = makeDom('screen.html', 'screen', bus, 'screen');
const cs = {};
function addPhone(l) {
  cs[l] = makeDom('controller.html', 'controller', bus, l);
  cs[l].window.HTMLMediaElement.prototype.play = () => Promise.resolve();   // the wake-lock video: JSDOM cannot play
  const h = bus.handlers[l], orig = h.deliver; h.inbox = [];
  h.deliver = (m) => { h.inbox.push(m.type === 'message' ? m.data : m); orig(m); };
  return phone(l);
}
const phone = (l) => ({
  l, get id() { return bus.handlers[l]._id; }, dom: cs[l], w: cs[l].window, $: (id) => cs[l].window.document.getElementById(id),
  last(cmd) { return bus.handlers[l].inbox.filter(m => m.t === 'shell' && m.cmd === cmd).pop(); },
  send: (data) => bus.fromClient(l, JSON.stringify({ type: 'message', to: 0, data }))
});
const join = (p, name) => { p.$('nameInput').value = name; p.$('joinBtn').click(); };

(async () => {
  const [p1, p2, p3] = ['c1', 'c2', 'c3'].map(addPhone);
  await sleep(100);
  const w = screen.window;
  const P = (p) => w.eval('players[' + p.id + ']');
  const host = () => w.eval('hostId()');
  join(p1, 'Anna'); join(p2, 'Ben'); join(p3, 'Cleo');
  await sleep(100);
  check(host() === p1.id && p1.last('lobby').host === true, 'Anna is the host');

  // ---- away in the lobby ----
  bus.away('c2', true); await sleep(30);
  check(P(p2) && P(p2).named && P(p2).away > 0 && w.eval('namedIds().length') === 3, 'Ben\'s phone goes dark: he stays in the lobby');
  const roster = p1.last('lobby').roster;
  check(roster.find(r => r.id === p2.id).away === true && roster.find(r => r.id === p3.id).away === false && p1.last('lobby').playerCount === 3, 'the host\'s list marks him as away, he still counts');
  check(/💤/.test(p1.$('playerAdmin').textContent), 'with 💤 on the host\'s phone');
  bus.away('c2', false); await sleep(30);
  check(!P(p2).away && p1.last('lobby').roster.find(r => r.id === p2.id).away === false, 'back: the mark is gone');
  bus.away('c2', true); await sleep(30);
  p2.send({ t: 'shellWish', game: 'spy' }); await sleep(30);
  check(!P(p2).away, 'a message from an "away" phone shows it is here');

  // ---- the host away ----
  bus.away('c1', true); await sleep(30);
  check(host() === p1.id, 'the host\'s phone goes dark: for a moment she stays host');
  P(p1).away = w.performance.now() - 16000;            // as if 16 s had passed
  p3.send({ t: 'shellWish', game: 'reaction' }); await sleep(30);
  check(host() === p2.id && p2.last('lobby').host === true && p3.last('lobby').host === false, 'after a while the one who is here longest stands in (Ben)');
  bus.away('c1', false); await sleep(30);
  check(host() === p1.id && p1.last('lobby').host === true && p2.last('lobby').host === false, 'Anna is back: she is host again');

  // ---- a socket that looks open but leads nowhere ----
  // like a phone back from the camera app: the old socket swallows everything; when the page shows again the
  // phone asks the server for a sign of life, gets none, opens a new socket, and what it wrote meanwhile arrives
  const ac2 = p2.w.eval('ac'), idBefore = p2.id, inboxBefore = bus.handlers.c1.inbox.length;
  ac2._ws = { readyState: 1, send() {}, close() {} };
  p2.w.dispatchEvent(new p2.w.Event('pageshow'));
  ac2.message(0, { t: 'shellWish', game: 'geoguess' });     // what the page writes while it cannot know
  await sleep(300);
  check(!w.eval('shell.wishes[' + idBefore + ']').includes('geoguess'), 'while the socket is unproven nothing gets through');
  await until(() => w.eval('(shell.wishes[' + idBefore + '] || []).includes("geoguess")'), 4000, 'the new socket delivers it');
  check(p2.id === idBefore && P(p2) && P(p2).named, 'the phone kept its seat');
  check(!bus.handlers.c1.inbox.slice(inboxBefore).some(m => m.type === 'connect' || m.type === 'disconnect'), 'nobody else saw it leave or come');

  // ---- the TV forgot the phone: it joins again by itself ----
  const hello = p3.last('lobby');
  w.eval('delete players[' + p3.id + ']');
  w.eval('ac.onConnect(' + p3.id + ')');               // what the TV does with a phone it does not know: asks for the name
  await sleep(60);
  check(P(p3) && P(p3).named && P(p3).name === 'Cleo' && visible(p3.dom) === 'v-shelllobby' && p3.last('lobby') !== hello, 'a phone that had joined answers the name question by itself');

  // ---- abort needs a second tap ----
  const pick = [...p1.dom.window.document.querySelectorAll('#gamePicker button')].find(b => b.textContent === '⚡ Reaktionsduell');
  pick.click(); await sleep(60);
  p1.$('startBtn').click(); await sleep(150);
  check(w.eval('active') !== null && p1.$('abortBtn').style.display === 'block', 'a game runs, the host has the abort button');
  p1.$('abortBtn').click(); await sleep(60);
  check(w.eval('active') !== null && /Wirklich/.test(p1.$('abortBtn').textContent), 'one tap only asks');
  await sleep(4200);
  check(/Abbrechen/.test(p1.$('abortBtn').textContent) && !/Wirklich/.test(p1.$('abortBtn').textContent), 'without a second tap it calms down again');
  p1.$('abortBtn').click(); await sleep(60);
  check(w.eval('active') !== null, 'a tap later still only asks');
  p1.$('abortBtn').click(); await sleep(150);
  check(w.eval('active') === null && visible(p1.dom) === 'v-shelllobby', 'the second tap ends the game');

  console.log(process.exitCode ? '❌ Away-Checks fehlgeschlagen' : '✅ Alle Away-Checks bestanden');
  process.exit(process.exitCode || 0);
})();
