// Selfie as avatar: the phone keeps the picture and hands it to the screen, the screen keeps it per player,
// across a screen reload, and forgets it when the player leaves. Real shell + real controllers in JSDOM
// (which decodes no pictures: what is drawn is checked by eye on dev-lobby.html).
const { makeDom, makeBus, visible } = require('./test-helpers');

function fail(msg) { console.error('FEHLER: ' + msg); process.exitCode = 1; }
function check(cond, msg) { if (cond) console.log('✓ ' + msg); else fail(msg); }
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const FACE = 'data:image/jpeg;base64,' + 'QUJD'.repeat(200), FACE2 = 'data:image/jpeg;base64,' + 'REVG'.repeat(150);
const bus = makeBus();
let screen = makeDom('screen.html', 'screen', bus, 'screen');
const cs = {};
function addPhone(l, opts) {
  cs[l] = makeDom('controller.html', 'controller', bus, l, opts);
  cs[l].window.HTMLMediaElement.prototype.play = () => Promise.resolve();
  const h = bus.handlers[l], orig = h.deliver; h.inbox = [];
  h.deliver = (m) => { if (m.type === 'message') h.inbox.push(m.data); orig(m); };
  return {
    l, get id() { return bus.handlers[l]._id; }, dom: cs[l], w: cs[l].window, $: (id) => cs[l].window.document.getElementById(id),
    lobby: () => bus.handlers[l].inbox.filter(m => m.t === 'shell' && m.cmd === 'lobby').pop(),
    send: (data) => bus.fromClient(l, JSON.stringify({ type: 'message', to: 0, data }))
  };
}
const join = (p, name) => { p.$('nameInput').value = name; p.$('joinBtn').click(); };

(async () => {
  const p1 = addPhone('c1'), p2 = addPhone('c2', { seedLocal: { playerFace: FACE } });
  await sleep(100);
  let w = screen.window;
  const face = (p) => w.eval('players[' + p.id + '] && players[' + p.id + '].face');
  check(typeof w.drawFace === 'function' && w.Faces && w.Faces.valid(FACE) && !w.Faces.valid('data:text/html;base64,QUJD') && !w.Faces.valid('http://x/y.jpg') && !w.Faces.valid(FACE + 'A'.repeat(70000)), 'the screen takes small JPEG data URLs and nothing else');

  join(p1, 'Anna'); join(p2, 'Ben');
  await sleep(120);

  // ---- a returning phone brings its selfie along ----
  check(face(p2) === FACE && w.Faces.url(p2.id) === FACE && p2.lobby().face === true, 'a phone that remembers a selfie hands it over after joining');
  check(!face(p1) && p1.lobby().face === false, 'a phone without one has none');
  check(/QUJD/.test(p2.$('faceBtn').style.backgroundImage) && p2.$('faceBtn').textContent === '' && p1.$('faceBtn').textContent === '📷', 'the button in the lobby head shows the selfie, or a camera');

  // ---- the phones get the pictures too ----
  const facesMsgs = (p) => bus.handlers[p.l].inbox.filter(m => m.t === 'shell' && m.cmd === 'faces');
  check(facesMsgs(p1).some(m => m.faces[p2.id] === FACE) && p1.w.Faces.url(p2.id) === FACE && p2.w.Faces.url(p2.id) === FACE, "the screen hands Ben's picture to every phone");
  check(facesMsgs(p2).some(m => m.all) && facesMsgs(p2).pop().who[p1.id][0] === 'Anna', 'a phone gets the whole set and who is who');
  let html = p1.w.Faces.html(p2.id, 40), html1 = p2.w.Faces.html(p1.id, 40, { ring: true });
  check(/class="pf pf-\d+"/.test(html) && html.includes('pf-' + p2.id) && /data-i="B"/.test(html) && /data-i="A"/.test(html1) && /border:/.test(html1) && /width:40px/.test(html), 'Faces.html: a round span with the initial underneath');
  const btn = p1.w.document.createElement('button'); btn.innerHTML = html + 'Ben';
  check(btn.textContent === 'Ben', 'it adds no text: a button with a face still reads "Ben"');
  check(p1.w.document.getElementById('pfFaces').textContent.includes('.pf-' + p2.id + '{background-image:url(' + FACE + ')'), 'and a style rule puts the picture on it');
  check(/pf-/.test(w.Faces.html(p2.id, 30)) && /data-i="B"/.test(w.Faces.html(p2.id, 30)), 'the screen has Faces.html too');
  check(!/<script/.test(p1.w.Faces.html(99, 30, { name: '<script>', color: '"red' })), 'names and colours are escaped');
  const n = bus.handlers.c2.inbox.length;
  p1.send({ t: 'shellWish', game: 'slither' }); await sleep(60);
  check(bus.handlers.c2.inbox.length > n && w.eval('players[' + p2.id + '].face') === FACE, 'more lobby news does not send it again and again');

  // ---- the menu: take one, take another, remove it ----
  check(!p1.$('faceMenu').classList.contains('on'), 'the selfie menu is closed');
  p1.$('faceBtn').click();
  check(p1.$('faceMenu').classList.contains('on') && p1.$('faceDel').style.display === 'none' && /Selfie machen/.test(p1.$('faceNew').textContent), 'a tap on the button opens it: take a selfie');
  check(p1.w.document.querySelector('#faceFile[type=file][capture=user]') !== null, 'which opens the front camera');
  p1.w.eval('setFace(' + JSON.stringify(FACE2) + ')'); await sleep(60);
  check(face(p1) === FACE2 && p1.lobby().face === true && p1.w.localStorage.getItem('playerFace') === FACE2, 'a new selfie goes to the screen and stays on the phone');
  check(p1.$('faceDel').style.display === '' && /Neues Selfie/.test(p1.$('faceNew').textContent), 'now the menu offers a new one or none');
  check(p2.w.Faces.url(p1.id) === FACE2, "Anna's new selfie reaches Ben's phone");
  p1.$('faceDel').click(); await sleep(60);
  check(!face(p1) && w.Faces.url(p1.id) === null && p1.lobby().face === false && p1.w.localStorage.getItem('playerFace') === null && p1.$('faceBtn').textContent === '📷', '"Ohne Bild" removes it everywhere');
  check(p2.w.Faces.url(p1.id) === null && !p2.w.document.getElementById('pfFaces').textContent.includes('.pf-' + p1.id + '{'), "also on Ben's phone");

  // ---- from the gallery, then cropped ----
  const inp = p1.w.document.getElementById('faceFile');
  check(p1.w.document.querySelectorAll('#faceMenu button').length === 3 && /Bild wählen/.test(p1.$('facePick').textContent), 'the menu offers a selfie and a picture from the gallery');
  p1.$('facePick').click();
  check(!inp.hasAttribute('capture'), 'the gallery button lets the phone choose (no capture)');
  p1.$('faceNew').click();
  check(inp.getAttribute('capture') === 'user', 'the selfie button asks for the front camera again');
  let cropped = null;
  p1.w.Snap.shrink = async (file, max, q, square) => ({ url: FACE + (square ? 'SQ' : ''), w: 1024, h: 768 });
  p1.w.FaceCrop.open = (url, o) => { cropped = url; o.onDone(FACE2); };
  p1.$('facePick').click();
  Object.defineProperty(inp, 'files', { value: [{ name: 'x.jpg', type: 'image/jpeg', size: 9 }], configurable: true });
  inp.dispatchEvent(new p1.w.Event('change')); await sleep(60);
  check(cropped === FACE && face(p1) === FACE2 && !p1.$('faceMenu').classList.contains('on'), 'the whole photo goes to the crop, the cropped circle becomes the picture');
  p1.w.FaceCrop.open = (url, o) => o.onCancel();
  inp.dispatchEvent(new p1.w.Event('change')); await sleep(60);
  check(face(p1) === FACE2, 'cancelling the crop keeps the old picture');
  p1.$('faceDel').click(); await sleep(40);

  // ---- the crop's arithmetic ----
  const FC = p1.w.FaceCrop;
  let cs0 = FC.start(1000, 500, 300), r = FC.source(cs0);
  check(cs0.z === 1 && r.side === 500 && r.sx === 250 && r.sy === 0, 'landscape: at first the circle spans the short side, in the middle');
  cs0 = FC.start(600, 1200, 300); r = FC.source(cs0);
  check(r.side === 600 && r.sx === 0 && Math.abs(r.sy - (1200 * 0.42 - 300)) < 1e-9, 'portrait: a little above the middle, where faces are');
  cs0.z = 2; cs0.cx = -50; cs0.cy = 5000; FC.clamp(cs0); r = FC.source(cs0);
  check(r.side === 300 && r.sx === 0 && r.sy === 900, 'zoomed in and pushed too far: the circle stays on the photo');
  cs0.z = 99; FC.clamp(cs0);
  check(cs0.z === FC.MAX_ZOOM && FC.source(cs0).side === 150, 'zoom has a limit');
  cs0.z = 0.2; FC.clamp(cs0);
  check(cs0.z === 1, 'and never shows more than the photo');

  // ---- nonsense is refused ----
  p1.send({ t: 'shellFace', url: 'javascript:alert(1)' }); p1.send({ t: 'shellFace', url: { a: 1 } }); p1.send({ t: 'shellFace' });
  await sleep(40);
  check(!face(p1), 'anything that is not a small JPEG is ignored');
  const p3 = addPhone('c3'); await sleep(80);
  p3.send({ t: 'shellFace', url: FACE }); await sleep(40);
  check(!face(p3) && w.Faces.url(p3.id) === null, 'somebody without a name has no face yet');

  // ---- in the middle of a game ----
  p1.w.eval('setFace(' + JSON.stringify(FACE2) + ')'); await sleep(40);
  [...p1.w.document.querySelectorAll('#gamePicker button')].find(b => b.textContent === '💎 Bumper Gems').click(); await sleep(60);
  p1.$('startBtn').click(); await sleep(200);
  check(w.eval('activeKey') === 'bumpergems', 'Bumper Gems runs with faces');
  p2.send({ t: 'shellFace', url: null }); await sleep(40);
  check(!face(p2) && w.eval('activeKey') === 'bumpergems', 'a face can change during a game');
  p2.send({ t: 'shellFace', url: FACE }); await sleep(40);
  p1.$('abortBtn').click(); p1.$('abortBtn').click(); await sleep(150);
  check(visible(p1.dom) === 'v-shelllobby' && face(p2) === FACE, 'and is still there in the lobby');

  // ---- the evening's champion ----
  w.eval('reportWinners([' + p2.id + '])');
  check(w.eval('nightStandings()[0].id') === p2.id && w.eval('nightStandings()[0].name') === 'Ben', 'the standings know whose face to show');
  let threw = null;
  try { w.eval('renderLobby()'); p1.send({ t: 'shellNight' }); await sleep(40); w.eval('renderChampion()'); } catch (e) { threw = e; }
  check(!threw && w.eval('champion && champion.list[0].id') === p2.id, 'lobby and champion ceremony draw' + (threw ? ' (' + threw.message + ')' : ''));

  // ---- leaving, and a screen reload ----
  const snap = w.sessionStorage.getItem('shellSnapshot');
  check(JSON.parse(snap).players[p2.id].face === FACE && JSON.parse(snap).players[p1.id].face === FACE2, 'the lobby snapshot carries the faces');
  const id2 = p2.id;
  bus.disconnect('c2'); await sleep(80);
  check(w.Faces.url(id2) === null && w.eval('players[' + id2 + ']') === undefined, 'who leaves takes their face along');
  check(p1.w.Faces.url(id2) === null, 'from the other phones too');
  bus.disconnect('screen');
  screen = makeDom('screen.html', 'screen', bus, 'screen', { seedSession: { shellSnapshot: snap } });
  await sleep(150); w = screen.window;
  check(w.eval('players[' + p1.id + '].named') === true && face(p1) === FACE2 && w.Faces.url(p1.id) === FACE2, 'after a screen reload the players have their faces back');

  console.log(process.exitCode ? '❌ Gesichter-Checks fehlgeschlagen' : '✅ Alle Gesichter-Checks bestanden');
  process.exit(process.exitCode || 0);
})();
