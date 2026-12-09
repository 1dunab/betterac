// Bandsalat's files on the real server (bandsalat-store.js in server.js): the template folder is listed and served,
// songs and Mitschnitte are only written for the screen (its secret), recordings come back as downloads.
// Runs server.js on a free port with the folders moved into a temporary directory.
const fs = require('fs'), path = require('path'), os = require('os'), { spawn } = require('child_process');
const WebSocket = require('ws');

let checks = 0;
function fail(msg) { console.error('FEHLER: ' + msg); process.exitCode = 1; }
function ok(cond, msg) { checks++; if (!cond) fail(msg); }
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bandsalat-store-'));
const VOR = path.join(tmp, 'vorlagen'), TAKES = path.join(tmp, 'mitschnitte');
fs.mkdirSync(path.join(VOR, 'lokal', 'tief', 'tiefer', 'zu-tief'), { recursive: true });
fs.writeFileSync(path.join(VOR, 'b-pack.json'), '{"bandsalat":1,"name":"B","vorlagen":[]}');
fs.writeFileSync(path.join(VOR, 'a.mid'), 'MThd');
fs.writeFileSync(path.join(VOR, 'notiz.txt'), 'nein');
fs.writeFileSync(path.join(VOR, '.versteckt.json'), '{}');
fs.writeFileSync(path.join(VOR, 'lokal', 'song.json'), '{"x":1}');
fs.writeFileSync(path.join(VOR, 'lokal', 'tief', 'tiefer', 'zu-tief', 'weg.json'), '{}');
fs.writeFileSync(path.join(tmp, 'geheim.json'), '{"geheim":true}');

const PORT = 3900 + Math.floor(Math.random() * 80);
const server = spawn(process.execPath, ['server.js'], { cwd: __dirname, env: Object.assign({}, process.env, { PORT, BANDSALAT_VORLAGEN: VOR, BANDSALAT_MITSCHNITTE: TAKES }), stdio: 'ignore' });
const base = 'http://127.0.0.1:' + PORT;
const done = (code) => { try { server.kill(); } catch (e) {} fs.rmSync(tmp, { recursive: true, force: true }); process.exit(code); };
setTimeout(() => { fail('Timeout'); done(1); }, 30000);

(async () => {
  for (let i = 0; i < 100; i++) { try { await fetch(base + '/info'); break; } catch (e) { await sleep(100); } }
  // the list
  const list = await (await fetch(base + '/api/bandsalat/vorlagen')).json();
  ok(JSON.stringify(list.files) === JSON.stringify(['games/bandsalat/vorlagen/a.mid', 'games/bandsalat/vorlagen/b-pack.json', 'games/bandsalat/vorlagen/lokal/song.json']),
    'the list: .json and .mid, sub-folders too, no hidden files, nothing else, not too deep: ' + JSON.stringify(list.files));
  let r = await fetch(base + '/games/bandsalat/vorlagen/b-pack.json');
  ok(r.ok && /json/.test(r.headers.get('content-type')) && (await r.json()).name === 'B', 'a pack is served from the folder');
  r = await fetch(base + '/games/bandsalat/vorlagen/lokal/song.json');
  ok(r.ok, 'and from a sub-folder');
  for (const bad of ['/games/bandsalat/vorlagen/..%2fgeheim.json', '/games/bandsalat/vorlagen/%2e%2e/geheim.json', '/games/bandsalat/vorlagen/notiz.txt', '/games/bandsalat/vorlagen/%E0%A4%A.json']) {
    r = await fetch(base + bad);
    ok(!r.ok, 'refused: ' + bad + ' (' + r.status + ')');
  }
  r = await fetch(base + '/games/bandsalat/vorlagen/LIESMICH.md');
  ok(r.status === 404, 'a file that is not there: 404');
  // writing without the screen's secret
  const song = { bandsalat: 1, name: 'Party Hymne!/../x', vorlagen: [], song: { spuren: [] } };
  r = await fetch(base + '/api/bandsalat/song', { method: 'POST', body: JSON.stringify(song) });
  ok(r.status === 403, 'no secret, no song');
  r = await fetch(base + '/api/bandsalat/mitschnitt?name=a&ext=webm', { method: 'POST', headers: { 'X-Screen-Secret': 'falsch' }, body: 'abc' });
  ok(r.status === 403, 'a wrong secret, no recording');
  // the screen connects and gets its secret
  const ws = new WebSocket('ws://127.0.0.1:' + PORT);
  const secret = await new Promise((res) => { ws.on('open', () => ws.send(JSON.stringify({ type: 'register', role: 'screen' }))); ws.on('message', (m) => { const d = JSON.parse(m); if (d.type === 'welcome') res(d.secret); }); });
  ok(typeof secret === 'string' && secret.length > 10, 'the screen has a secret');
  const H = { 'X-Screen-Secret': secret };
  r = await fetch(base + '/api/bandsalat/song', { method: 'POST', headers: H, body: JSON.stringify(song) });
  const saved = await r.json();
  ok(r.ok && saved.file === 'games/bandsalat/vorlagen/songs/party-hymne-x.json' && fs.existsSync(path.join(VOR, 'songs', 'party-hymne-x.json')), 'the screen saves a song: a safe file name in songs/');
  ok((await (await fetch(base + '/api/bandsalat/vorlagen')).json()).files.includes(saved.file), 'it is in the list from now on');
  r = await fetch(base + '/api/bandsalat/song', { method: 'POST', headers: H, body: '{"name":"kein Song"}' });
  ok(r.status === 400, 'something that is not a song is refused');
  r = await fetch(base + '/api/bandsalat/song', { method: 'POST', headers: H, body: JSON.stringify(Object.assign({}, song, { pad: 'x'.repeat(1.1e6) })) });
  ok(r.status === 400, 'a song that is too big is refused');
  // a recording
  const audio = Buffer.alloc(50000, 7);
  r = await fetch(base + '/api/bandsalat/mitschnitt?name=Bandsalat-2026-12-09-2130&ext=webm', { method: 'POST', headers: H, body: audio });
  const take = await r.json();
  ok(r.ok && take.url === '/mitschnitte/bandsalat-2026-12-09-2130.webm' && take.bytes === 50000, 'the screen saves a recording');
  ok(fs.readdirSync(TAKES).join() === 'bandsalat-2026-12-09-2130.webm', 'one file in the folder, no leftovers');
  r = await fetch(base + take.url);
  const got = Buffer.from(await r.arrayBuffer());
  ok(r.ok && r.headers.get('content-type') === 'audio/webm' && /attachment/.test(r.headers.get('content-disposition')) && got.equals(audio), 'a phone downloads it');
  r = await fetch(base + '/api/bandsalat/mitschnitt?name=x&ext=exe', { method: 'POST', headers: H, body: 'abc' });
  ok(r.status === 400, 'only webm, m4a and ogg');
  for (const bad of ['/mitschnitte/../server.js', '/mitschnitte/x.exe', '/mitschnitte/fehlt.webm']) { r = await fetch(base + bad); ok(r.status === 404, 'refused: ' + bad); }
  ws.close();
  console.log(process.exitCode ? '❌ Bandsalat-Dateien fehlgeschlagen' : '✅ Bandsalat-Dateien: ' + checks + ' Checks bestanden');
  done(process.exitCode || 0);
})().catch((e) => { fail(e.stack || e.message); done(1); });
