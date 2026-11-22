'use strict';
const assert = require('node:assert/strict');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { WebSocket } = require('ws');
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

(async () => {
  const reservation = net.createServer();
  await new Promise(resolve => reservation.listen(0, '127.0.0.1', resolve));
  const port = reservation.address().port;
  await new Promise(resolve => reservation.close(resolve));
  const child = spawn(process.execPath, ['server.js'], { cwd: __dirname, env: { ...process.env, PORT: String(port), SEAT_GRACE_MS: '1500', AWAY_GRACE_MS: '6000' }, stdio: 'ignore', windowsHide: true });
  const base = 'http://127.0.0.1:' + port, sockets = [];
  async function wait(ws, predicate, timeout = 3000) {
    const until = Date.now() + timeout;
    while (Date.now() < until) {
      const index = ws.inbox.findIndex(predicate);
      if (index >= 0) return ws.inbox.splice(index, 1)[0];
      await pause(10);
    }
    throw Error('Expected relay message was not delivered');
  }
  async function connect(registration, expect = 'welcome') {
    const ws = new WebSocket(base.replace('http:', 'ws:')); sockets.push(ws); ws.inbox = [];
    ws.on('message', raw => ws.inbox.push(JSON.parse(raw)));
    await new Promise((resolve, reject) => { ws.once('open', resolve); ws.once('error', reject); });
    ws.send(JSON.stringify({ type: 'register', ...registration }));
    return [ws, await wait(ws, msg => msg.type === expect)];
  }
  try {
    let ready = false;
    for (let i = 0; i < 100; i++) { try { if ((await fetch(base + '/info')).ok) { ready = true; break; } } catch (_) {} await pause(30); }
    assert.ok(ready, 'Server starts');
    for (const file of ['controller.html', 'screen.html', 'breach.html', 'games/breach/controls.css']) {
      const response = await fetch(base + '/' + file);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      if (file.endsWith('.html')) {
        const html = await response.text();
        assert.ok([...html.matchAll(/(?:src|href)="(games\/breach\/[^" ]+\.(?:js|css)[^"]*)"/g)].every(match => match[1].includes('?v=')), 'BREACH assets bypass old unversioned caches');
      }
    }
    const [screen, screenWelcome] = await connect({ role: 'screen' });
    assert.ok(typeof screenWelcome.secret === 'string' && screenWelcome.secret.length, 'the screen gets a secret of its own');
    const [phone, identity] = await connect({ role: 'controller' });
    await wait(screen, msg => msg.type === 'connect' && msg.device_id === identity.device_id);
    // a reload: the page says goodbye, closes, and the new page resumes the seat inside the short grace
    phone.send(JSON.stringify({ type: 'leave' })); await pause(40);
    phone.close(); await new Promise(resolve => phone.once('close', resolve)); await pause(120);
    assert.ok(!screen.inbox.some(msg => msg.type === 'disconnect'), 'Reload does not immediately remove the actor');
    assert.ok(!screen.inbox.some(msg => msg.type === 'away'), 'a page that said goodbye is not "away"');
    const [resumed, recovered] = await connect({ role: 'controller', resume: identity.device_id, secret: identity.secret });
    assert.equal(recovered.device_id, identity.device_id); assert.equal(recovered.secret, identity.secret);
    resumed.send(JSON.stringify({ type: 'message', to: 0, data: { t: 'shellSync' } }));
    const sync = await wait(screen, msg => msg.type === 'message' && msg.data.t === 'shellSync');
    assert.equal(sync.from, identity.device_id);
    assert.ok(!screen.inbox.some(msg => msg.type === 'connect' || msg.type === 'disconnect'), 'Resume preserves the existing seat');
    // the socket just dies (dark screen, camera app, another app): the phone is away, its seat stays far longer
    // than a reload's grace (here 6 s instead of 1.5 s), and the screen is told both ways
    const isAway = (on) => (msg) => msg.type === 'away' && msg.device_id === identity.device_id && msg.away === on;
    resumed.close();
    await wait(screen, isAway(true));
    await pause(2500);
    assert.ok(!screen.inbox.some(msg => msg.type === 'disconnect'), 'a silent phone keeps its seat beyond the short grace');
    const [awake, again] = await connect({ role: 'controller', resume: identity.device_id, secret: identity.secret });
    assert.equal(again.device_id, identity.device_id);
    await wait(screen, isAway(false));
    assert.ok(!screen.inbox.some(msg => msg.type === 'connect' || msg.type === 'disconnect'), 'coming back from away is silent for everybody else');
    awake.send(JSON.stringify({ type: 'ping' }));
    await wait(awake, msg => msg.type === 'pong');
    // away, then the goodbye arrives as a beacon (the tab was closed while the phone was dark): only the right secret counts
    awake.close();
    await wait(screen, isAway(true));
    const beacon = (secret) => fetch(base + '/leave', { method: 'POST', body: JSON.stringify({ id: identity.device_id, secret }) });
    assert.equal((await beacon('wrong')).status, 204);
    await pause(2200);
    assert.ok(!screen.inbox.some(msg => msg.type === 'disconnect'), 'a goodbye with the wrong secret changes nothing');
    await beacon(identity.secret);
    await wait(screen, msg => msg.type === 'disconnect' && msg.device_id === identity.device_id, 3000);
    // after that the old seat is gone: the same phone comes back as a newcomer, with its old number
    const [resumed2, fresh] = await connect({ role: 'controller', resume: identity.device_id, secret: identity.secret });
    assert.equal(fresh.device_id, identity.device_id);
    await wait(screen, msg => msg.type === 'connect' && msg.device_id === identity.device_id);
    const [stranger, other] = await connect({ role: 'controller', resume: identity.device_id, secret: 'wrong' });
    assert.notEqual(other.device_id, identity.device_id, 'Resume still requires its secret');
    screen.send(JSON.stringify({ type: 'kick', id: other.device_id }));
    await wait(stranger, msg => msg.type === 'kicked');
    await wait(screen, msg => msg.type === 'disconnect' && msg.device_id === other.device_id);
    // and a phone that stays silent for the whole long grace is gone in the end
    const t0 = Date.now();
    resumed2.close();
    await wait(screen, isAway(true));
    await wait(screen, msg => msg.type === 'disconnect' && msg.device_id === identity.device_id, 10000);
    assert.ok(Date.now() - t0 > 5000, 'only after the long grace');
    // The screen's seat works like a phone's: its own reload (the secret) takes it back inside the grace, silently
    // for the phones, while a stranger's screen is refused
    const [watcher, watcherId] = await connect({ role: 'controller' });
    await wait(screen, msg => msg.type === 'connect' && msg.device_id === watcherId.device_id);
    const [, intruder] = await connect({ role: 'screen' }, 'busy');
    assert.equal(intruder.type, 'busy', 'a second screen is refused');
    assert.equal(screen.readyState, WebSocket.OPEN, 'and does not touch the running one');
    screen.close(); await new Promise(resolve => screen.once('close', resolve)); await pause(120);
    assert.ok(!watcher.inbox.some(msg => msg.type === 'disconnect'), 'Reload does not immediately remove the screen');
    const [, lateStranger] = await connect({ role: 'screen', secret: 'wrong' }, 'busy');
    assert.equal(lateStranger.type, 'busy', 'inside the grace only the screen\'s own secret gets the seat');
    const [screenBack, back] = await connect({ role: 'screen', secret: screenWelcome.secret });
    assert.equal(back.secret, screenWelcome.secret, 'the reloaded screen keeps its secret');
    assert.ok(back.devices.includes(watcherId.device_id), 'and finds the phones');
    watcher.send(JSON.stringify({ type: 'message', to: 0, data: { t: 'shellSync' } }));
    assert.equal((await wait(screenBack, msg => msg.type === 'message' && msg.data.t === 'shellSync')).from, watcherId.device_id);
    assert.ok(!watcher.inbox.some(msg => msg.type === 'disconnect'), 'The phones never saw the screen leave');
    console.log('✓ Cache-safe assets, authenticated phone reload, away and back, the goodbye beacon, state resync, immediate kicks, departure after the long grace, and the screen\'s own seat.');
  } finally {
    sockets.forEach(ws => ws.terminate());
    const exited = new Promise(resolve => child.once('exit', resolve)); child.kill(); await exited;
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
