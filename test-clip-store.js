// Fotosalat's video clips on the real server (clip-store.js in server.js): only a phone with its own secret or the
// screen uploads, the TV gets the clip back with Range requests, only the screen drops clips or keeps them (💾),
// and the temporary folder goes with the server.
// Runs server.js on a free port with a small clip limit and the 💾 folder in a temporary directory.
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), { spawn } = require('child_process');
const WebSocket = require('ws');

let checks = 0;
function fail(msg) { console.error('FEHLER: ' + msg); process.exitCode = 1; }
function ok(cond, msg) { checks++; if (!cond) fail(msg); }
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'clip-store-test-'));
const KEEP = path.join(tmp, 'videos');
const MAX = 200000;
const clipDirs = () => fs.readdirSync(os.tmpdir()).filter(d => d.startsWith('party-hub-clips-'));
const before = new Set(clipDirs());
const PORT = 3980 + Math.floor(Math.random() * 15);
const server = spawn(process.execPath, ['server.js'], { cwd: __dirname, env: Object.assign({}, process.env, { PORT, CLIP_MAX: MAX, CLIP_KEEP_DIR: KEEP }), stdio: 'ignore' });
const base = 'http://127.0.0.1:' + PORT;
const done = (code) => { try { server.kill(); } catch (e) {} fs.rmSync(tmp, { recursive: true, force: true }); process.exit(code); };
setTimeout(() => { fail('Timeout'); done(1); }, 30000);

function connect(role) {
  const ws = new WebSocket('ws://127.0.0.1:' + PORT);
  return new Promise((res) => {
    ws.on('open', () => ws.send(JSON.stringify({ type: 'register', role })));
    ws.on('message', (m) => { const d = JSON.parse(m); if (d.type === 'welcome') res({ ws, id: d.device_id, secret: d.secret }); });
  });
}
// an upload without Content-Length (chunked), as a phone's browser may send a stream
function chunked(headers, bytes) {
  return new Promise((res) => {
    const req = http.request(base + '/api/clip', { method: 'POST', headers }, (r) => { let b = ''; r.on('data', c => b += c); r.on('end', () => res({ status: r.statusCode, body: b })); });
    req.on('error', () => res({ status: 0 }));
    let n = 0;
    (function more() { while (n < bytes) { n += 16384; if (!req.write(Buffer.alloc(16384, 7))) { req.once('drain', more); return; } } req.end(); })();
  });
}

(async () => {
  for (let i = 0; i < 100; i++) { try { await fetch(base + '/info'); break; } catch (e) { await sleep(100); } }
  const mine = clipDirs().filter(d => !before.has(d));
  ok(mine.length === 1, 'the server made one temporary clip folder: ' + mine.join(', '));
  const mov = fs.readFileSync(path.join(__dirname, 'test-media', 'voice-iphone.mov'));

  // who may upload
  let r = await fetch(base + '/api/clip', { method: 'POST', headers: { 'Content-Type': 'video/quicktime' }, body: mov });
  ok(r.status === 403, 'nobody: no upload (' + r.status + ')');
  const ph = await connect('controller'), scr = await connect('screen');
  ok(ph.id > 0 && ph.secret && scr.id === 0 && scr.secret, 'a phone and the screen have their secrets');
  const P = (type) => ({ 'Content-Type': type || 'video/quicktime', 'X-Device-Id': String(ph.id), 'X-Device-Secret': ph.secret });
  r = await fetch(base + '/api/clip', { method: 'POST', headers: Object.assign(P(), { 'X-Device-Secret': 'falsch' }), body: mov });
  ok(r.status === 403, 'a wrong secret: no upload');
  r = await fetch(base + '/api/clip', { method: 'POST', headers: Object.assign(P(), { 'X-Device-Id': String(ph.id + 1) }), body: mov });
  ok(r.status === 403, 'somebody else\'s id with my secret: no upload');
  r = await fetch(base + '/api/clip', { method: 'POST', headers: P('image/jpeg'), body: mov });
  ok(r.status === 415, 'no video: refused (' + r.status + ')');
  r = await fetch(base + '/api/clip', { method: 'POST', headers: P(), body: '' });
  ok(r.status === 400, 'an empty file: refused (' + r.status + ')');
  r = await fetch(base + '/api/clip', { method: 'POST', headers: P('video/mp4'), body: Buffer.alloc(MAX + 1) });
  ok(r.status === 413 && (await r.json()).max === MAX, 'too big by its Content-Length: refused, with the limit');
  const big = await chunked(P('video/mp4'), MAX + 50000);
  ok(big.status === 413 || big.status === 0, 'too big without a Content-Length: cut off (' + big.status + ')');

  // a phone uploads, the TV plays
  r = await fetch(base + '/api/clip', { method: 'POST', headers: P('video/quicktime; codecs=avc1'), body: mov });
  const up = await r.json();
  ok(r.ok && /^[A-Za-z0-9_-]{16,40}$/.test(up.clip) && up.size === mov.length, 'the phone uploads a .mov: a clip name and its size');
  r = await fetch(base + '/clips/' + up.clip);
  let buf = Buffer.from(await r.arrayBuffer());
  ok(r.status === 200 && r.headers.get('content-type') === 'video/mp4' && r.headers.get('accept-ranges') === 'bytes' && buf.equals(mov),
    'the TV gets it back whole, a QuickTime file as video/mp4');
  r = await fetch(base + '/clips/' + up.clip, { headers: { Range: 'bytes=0-99' } });
  buf = Buffer.from(await r.arrayBuffer());
  ok(r.status === 206 && r.headers.get('content-range') === 'bytes 0-99/' + mov.length && buf.equals(mov.subarray(0, 100)), 'a range: the first 100 bytes');
  r = await fetch(base + '/clips/' + up.clip, { headers: { Range: 'bytes=-10' } });
  buf = Buffer.from(await r.arrayBuffer());
  ok(r.status === 206 && buf.equals(mov.subarray(mov.length - 10)), 'the last 10 bytes');
  r = await fetch(base + '/clips/' + up.clip, { headers: { Range: 'bytes=500-' } });
  buf = Buffer.from(await r.arrayBuffer());
  ok(r.status === 206 && buf.equals(mov.subarray(500)), 'from byte 500 to the end');
  r = await fetch(base + '/clips/' + up.clip, { headers: { Range: 'bytes=' + mov.length + '-' } });
  ok(r.status === 416 && r.headers.get('content-range') === 'bytes */' + mov.length, 'a range past the end: 416');
  r = await fetch(base + '/clips/' + up.clip, { method: 'HEAD' });
  ok(r.status === 200 && +r.headers.get('content-length') === mov.length, 'HEAD: the size, no body');
  for (const bad of ['/clips/nicht-da-nicht-da-nicht-da', '/clips/..%2fserver.js', '/clips/', '/clips/' + up.clip + '.mov']) {
    r = await fetch(base + bad);
    ok(r.status === 404, 'not a clip: ' + bad + ' (' + r.status + ')');
  }
  r = await fetch(base + '/api/clip', { method: 'POST', headers: { 'Content-Type': 'video/webm', 'X-Screen-Secret': scr.secret }, body: mov });
  const fromScreen = await r.json();
  ok(r.ok && fromScreen.clip, 'the screen may upload too (the dev page\'s bots)');
  r = await fetch(base + '/clips/' + fromScreen.clip);
  ok(r.headers.get('content-type') === 'video/webm', 'a webm stays webm');

  // 💾 and dropping: the screen only
  const S = { 'Content-Type': 'application/json', 'X-Screen-Secret': scr.secret };
  const items = [{ clip: up.clip, name: 'Anna · „Tür zuschlagen“' }, { clip: 'gibt-es-nicht-gibt-es-nicht' }, { clip: fromScreen.clip, name: '' }];
  r = await fetch(base + '/api/clips/keep', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Device-Id': String(ph.id), 'X-Device-Secret': ph.secret }, body: JSON.stringify({ title: 'Fotosalat', items }) });
  ok(r.status === 403, 'a phone cannot keep clips');
  r = await fetch(base + '/api/clips/keep', { method: 'POST', headers: S, body: JSON.stringify({ title: 'Fotosalat', items }) });
  const kept = await r.json();
  const keptDir = kept.dir ? path.join(__dirname, kept.dir) : '';
  ok(r.ok && kept.files === 2 && /^fotosalat-\d{4}-\d\d-\d\d-\d{4}$/.test(path.basename(keptDir)) && path.dirname(keptDir) === KEEP, 'the screen keeps two clips in a dated folder: ' + kept.dir);
  const files = keptDir ? fs.readdirSync(keptDir).sort() : [];
  ok(JSON.stringify(files) === JSON.stringify(['01-anna-tuer-zuschlagen.mov', '02.webm']), 'numbered, with safe names and their own endings: ' + files.join(', '));
  ok(files.length && fs.readFileSync(path.join(keptDir, files[0])).equals(mov), 'the kept clip is the uploaded file');
  r = await fetch(base + '/api/clips/keep', { method: 'POST', headers: S, body: JSON.stringify({ title: 'Fotosalat', items }) });
  ok((await r.json()).dir !== kept.dir, 'keeping again the same minute: a second folder, nothing overwritten');
  r = await fetch(base + '/api/clips/keep', { method: 'POST', headers: S, body: JSON.stringify({ items: [{ clip: 'x' }] }) });
  ok(r.status === 400, 'nothing to keep: 400');
  r = await fetch(base + '/api/clips/drop', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Device-Id': String(ph.id), 'X-Device-Secret': ph.secret }, body: JSON.stringify({ clips: [up.clip] }) });
  ok(r.status === 403 && (await fetch(base + '/clips/' + up.clip)).ok, 'a phone cannot drop clips');
  r = await fetch(base + '/api/clips/drop', { method: 'POST', headers: S, body: JSON.stringify({ clips: [up.clip, 42, 'gibt-es-nicht'] }) });
  ok(r.ok && (await fetch(base + '/clips/' + up.clip)).status === 404 && (await fetch(base + '/clips/' + fromScreen.clip)).ok, 'the screen drops one clip, the other stays');

  // the upload test of dev-kamera.html
  r = await fetch(base + '/api/clip/test', { method: 'POST', body: Buffer.alloc(50000) });
  const t = await r.json();
  ok(r.ok && t.bytes === 50000 && t.ms >= 0, 'the speed test counts and throws away');

  // the temporary folder goes with the server
  ph.ws.close(); scr.ws.close();
  server.kill('SIGTERM');
  for (let i = 0; i < 50 && server.exitCode === null && server.signalCode === null; i++) await sleep(50);
  await sleep(100);
  ok(!fs.existsSync(path.join(os.tmpdir(), mine[0] || 'x')), 'the server stops: its clip folder is gone');

  console.log(process.exitCode ? '✗ clip store' : '✓ clip store: ' + checks + ' checks');
  done(process.exitCode || 0);
})().catch((e) => { fail(e.stack || e.message); done(1); });
