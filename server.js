// AirConsole-Local: lokaler Signaling- + Relay-Server.
// Ersetzt die AirConsole-Server: weist Geraete-IDs zu und routet Nachrichten im LAN.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const os = require('os');

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
// Bandsalat's template folder, saved songs and recordings; only the screen (its secret) may write
const bandsalat = require('./bandsalat-store')({ publicDir: PUBLIC, rootDir: __dirname, isScreen: (s) => typeof s === 'string' && !!screenSecret && s === screenSecret });
// Fotosalat's video clips: uploaded by a phone (its id and secret), played by the TV, kept on this computer with 💾
const clips = require('./clip-store')({ rootDir: __dirname, isScreen: (s) => typeof s === 'string' && !!screenSecret && s === screenSecret,
  isPhone: (id, s) => Number.isInteger(id) && id > 0 && typeof s === 'string' && s.length > 0 && secrets.get(id) === s });
const MIME = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css' };

// --- Statischer Datei-Server fuer screen.html / controller.html / shim ---
const server = http.createServer((req, res) => {
  // Phones must never combine an old controller script with a new touch layout.
  // This LAN app serves editable files directly, without a fingerprinted build.
  res.setHeader('Cache-Control', 'no-store');
  let urlPath = req.url.split('?')[0];
  if (urlPath === '/info') {
    // Für den Lobby-QR-Code: unter welcher LAN-Adresse sind wir erreichbar?
    res.writeHead(200, { 'Content-Type': 'application/json' });
    // screen: true while a screen holds the slot (also during its reconnect grace): a second screen.html
    // then offers "Mitschauen" instead of connecting
    res.end(JSON.stringify({ port: PORT, ips: lanIPs(), screen: clients.has(0) }));
    return;
  }
  if (urlPath === '/leave' && req.method === 'POST') {
    // A phone's page says goodbye (pagehide: the tab is closed, reloaded or navigates away). Sent as a beacon,
    // because a socket message written while a page unloads often never leaves the phone.
    let body = '';
    req.on('data', (c) => { if (body.length < 400) body += c; });
    req.on('end', () => {
      try { const m = JSON.parse(body); if (Number.isInteger(m.id) && m.id > 0 && typeof m.secret === 'string' && secrets.get(m.id) === m.secret) leave(m.id); } catch (e) {}
      res.writeHead(204); res.end();
    });
    return;
  }
  if (bandsalat(req, res, urlPath)) return;
  if (clips(req, res, urlPath)) return;
  // Landing page instead of the screen: online, a stray click on the bare URL
  // would otherwise take over the one screen slot.
  if (urlPath === '/') urlPath = '/index.html';
  const filePath = path.normalize(path.join(PUBLIC, urlPath));
  if (!filePath.startsWith(PUBLIC + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    res.end(data);
  });
});

// --- WebSocket: Verbindung & Nachrichten-Routing ---
const wss = new WebSocketServer({ noServer: true });
const breach = require('./breach-server')();
server.on('upgrade', (req, socket, head) => {
  if (req.url.split('?')[0] === '/breach-ws') breach.upgrade(req, socket, head);
  else wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req));
});
server.on('close', () => breach.close());
const clients = new Map();   // device_id -> ws
const secrets = new Map();   // device_id -> Resume-Secret (nur dieser Server-Lauf)
const pendingDisconnects = new Map();
// The one screen cannot be stolen: it gets a secret with its welcome and only a register that carries
// it (the same tab reloading or reconnecting) may take the slot while it is held. Set while a screen is
// registered, cleared when the slot is free again.
let screenSecret = null;
const SEAT_GRACE_MS = +process.env.SEAT_GRACE_MS || 8000;  // a closed screen, or a phone whose page said goodbye, keeps its seat this long, so a reload can resume it
// A phone whose socket just dies has not left: its screen went dark, its owner opened the camera or answered a
// message. It keeps its seat (and its place in the game) this long; the screen is told at once that it is "away"
// and again when it is back. Only a page that says goodbye (closed, reloaded) is gone after the short grace.
const AWAY_GRACE_MS = +process.env.AWAY_GRACE_MS || 10 * 60 * 1000;
const away = new Set();      // device ids whose socket is gone while their seat is kept
function setAway(id, on) {
  if (away.has(id) === on) return;
  if (on) away.add(id); else away.delete(id);
  send(clients.get(0), { type: 'away', device_id: id, away: on });
}
// the phone's page is going: from now on (or, if its socket is already gone, from now) the short grace applies
function leave(id) {
  const ws = clients.get(id);
  if (!ws) return;
  ws.left = true;
  if (pendingDisconnects.has(id)) { clearTimeout(pendingDisconnects.get(id)); pendingDisconnects.set(id, setTimeout(ws.drop, SEAT_GRACE_MS)); }
}
// Mitschauen: viewers get the screen's picture as JPEG frames. They are no
// players — no device id, no connect/disconnect events, nothing they send counts.
const viewers = new Set();
const MAX_VIEWER_BUFFER = 2e6;   // bytes queued per viewer before frames are dropped
const sendViewerCount = () => send(clients.get(0), { type: 'viewers', n: viewers.size });
let nextControllerId = 1;    // Screen ist immer 0, Controller ab 1
const newSecret = () => crypto.randomBytes(18).toString('base64url');   // Math.random() is guessable from a few outputs

const send = (ws, obj) => { if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(obj)); };
function broadcast(obj, exceptId) {
  for (const [id, ws] of clients) if (id !== exceptId) send(ws, obj);
}

wss.on('connection', (ws) => {
  ws.deviceId = undefined;

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    if (ws.viewer) return;
    if (msg.type === 'register' && msg.role === 'viewer') {
      ws.viewer = true;
      viewers.add(ws);
      send(ws, { type: 'welcome', device_id: -1, code: 'LOCAL', devices: [] });
      sendViewerCount();
      return;
    }

    if (msg.type === 'frame' && ws.deviceId === 0) {
      const out = JSON.stringify({ type: 'frame', data: String(msg.data || '') });
      for (const v of viewers) if (v.readyState === v.OPEN && v.bufferedAmount < MAX_VIEWER_BUFFER) v.send(out);
      return;
    }

    if (msg.type === 'register') {
      let id, silent = false;
      if (msg.role === 'screen') {
        // Es gibt nur einen Screen, und er laesst sich nicht stehlen. Der Slot ist belegt, solange ein Screen-Socket
        // in der Map haengt: offen oder gerade geschlossen (Gnadenfrist, s.u.). Rein darf dann nur, wer das aktuelle
        // Secret mitbringt (derselbe Tab: Reload, Reconnect) — er uebernimmt still. Jeder andere bekommt 'busy',
        // der laufende Screen merkt nichts davon.
        const old = clients.get(0);
        const mine = old === ws || (typeof msg.secret === 'string' && !!screenSecret && msg.secret === screenSecret);
        if (old && !mine) {
          send(ws, { type: 'busy' });
          ws.close(1000, 'busy');
          return;
        }
        id = 0;
        if (!old) screenSecret = newSecret();   // a fresh seat, a fresh secret: a former screen's secret is dead
        else if (old !== ws) { send(old, { type: 'kicked' }); old.deviceId = undefined; old.terminate(); }
      } else if (Number.isInteger(msg.resume) && msg.resume > 0
                 && typeof msg.secret === 'string' && msg.secret.length
                 && secrets.get(msg.resume) === msg.secret) {
        // Reconnect: alte ID nur mit passendem Secret wiederverwenden — sonst koennte
        // ein Geraet mit gespeicherter ID aus einem alten Server-Lauf fremde IDs kapern.
        // Haengt der alte Socket noch in der Map, uebernimmt der neue still.
        id = msg.resume;
        const old = clients.get(id);
        if (old && old !== ws) { old.deviceId = undefined; old.terminate(); silent = true; }
      } else {
        id = nextControllerId++;
      }
      ws.deviceId = id;
      clearTimeout(pendingDisconnects.get(id)); pendingDisconnects.delete(id);
      clients.set(id, ws);
      if (id > 0) setAway(id, false);
      if (id > 0 && !secrets.has(id)) secrets.set(id, newSecret());
      send(ws, { type: 'welcome', device_id: id, code: 'LOCAL', devices: [...clients.keys()], secret: id === 0 ? screenSecret : secrets.get(id) });
      if (!silent) broadcast({ type: 'connect', device_id: id }, id); // andere informieren
      if (id === 0) sendViewerCount();
      return;
    }

    if (msg.type === 'kick' && ws.deviceId === 0) {
      // Host-Tool: Screen wirft einen Controller raus. Socket schliessen und
      // Resume-Secret verwerfen — sonst kaeme das Geraet still wieder zurueck.
      const id = msg.id | 0;
      const target = clients.get(id);
      if (id > 0 && target) {
        clearTimeout(pendingDisconnects.get(id)); pendingDisconnects.delete(id);
        send(target, { type: 'kicked' });
        secrets.delete(id);
        away.delete(id);
        target.deviceId = undefined;
        clients.delete(id);
        target.terminate();
        broadcast({ type: 'disconnect', device_id: id });
      }
      return;
    }

    // a phone back from the background asks whether this socket still works; asking also takes back a goodbye
    if (msg.type === 'ping') { ws.left = false; send(ws, { type: 'pong' }); return; }
    if (msg.type === 'leave') { if (ws.deviceId > 0) leave(ws.deviceId); return; }

    if (msg.type === 'message') {
      const from = ws.deviceId;
      if (from === undefined) return;   // not registered (e.g. a refused screen): nothing it sends counts
      ws.left = false;                  // a page that still talks has not left (iOS may say goodbye and stay)
      if (msg.to === undefined || msg.to === null) {
        broadcast({ type: 'message', from, data: msg.data }, from); // broadcast()
      } else {
        send(clients.get(msg.to), { type: 'message', from, data: msg.data }); // message(to,...)
      }
    }
  });

  ws.on('close', () => {
    if (ws.viewer) { viewers.delete(ws); sendViewerCount(); return; }
    // Nur aufraeumen, wenn die ID noch zu diesem Socket gehoert — der verspaetete
    // close eines uebernommenen Sockets darf den Nachfolger nicht loeschen.
    if (ws.deviceId !== undefined && clients.get(ws.deviceId) === ws) {
      const id = ws.deviceId;
      const disconnect = () => {
        pendingDisconnects.delete(id);
        if (clients.get(id) !== ws) return;
        clients.delete(id);
        away.delete(id);
        if (id === 0) screenSecret = null;   // the slot is free: the next screen gets a fresh secret
        broadcast({ type: 'disconnect', device_id: id });
      };
      ws.drop = disconnect;
      // A page reload closes its socket before the replacement can resume it.
      // Keep that authenticated seat briefly, instead of removing its live actor.
      // The screen's seat works the same way (only its own tab may reclaim it, see register). A screen the
      // heartbeat found dead has been silent for 10-20 s already: its slot is free at once.
      // A phone that did not say goodbye is only away (see AWAY_GRACE_MS): the screen is told, the seat stays.
      if (id > 0 && !ws.left) { setAway(id, true); pendingDisconnects.set(id, setTimeout(disconnect, AWAY_GRACE_MS)); }
      else if (id > 0 || !ws.dead) pendingDisconnects.set(id, setTimeout(disconnect, SEAT_GRACE_MS));
      else disconnect();
    }
  });
});

// Heartbeat: tote Verbindungen (Handy-Sperre, WLAN weg) werden geschlossen. Ein Handy gilt dann als "weg"
// (away, der Platz bleibt), ein toter Screen gibt seinen Platz sofort frei.
wss.on('connection', (ws) => {
  // A broken frame from a flaky phone emits 'error' on its socket; unhandled, it would crash the whole server
  ws.on('error', (e) => console.warn('Socket-Fehler:', e && e.message));
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
});
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.dead = true; ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 10000);
wss.on('close', () => { clearInterval(heartbeat); for (const timer of pendingDisconnects.values()) clearTimeout(timer); pendingDisconnects.clear(); });

function lanIPs() {
  const out = [], ifs = os.networkInterfaces();
  for (const name of Object.keys(ifs)) for (const ni of ifs[name]) if (ni.family === 'IPv4' && !ni.internal) out.push(ni.address);
  return out;
}
server.listen(PORT, () => {
  const ips = lanIPs();
  console.log(`AirConsole-Local laeuft auf Port ${PORT}.`);
  console.log(`  BREACH:     http://localhost:${PORT}/breach.html (Online-Raeume / Solo)`);
  if (!ips.length) {
    console.log(`  Screen:     http://localhost:${PORT}/screen.html`);
    console.log(`  Controller: http://localhost:${PORT}/controller.html`);
  } else {
    ips.forEach(ip => {
      console.log(`  Screen:     http://${ip}:${PORT}/screen.html`);
      console.log(`  Controller: http://${ip}:${PORT}/controller.html`);
    });
    if (ips.length > 1) console.log('  (mehrere Adressen — nimm die aus deinem WLAN-Adapter)');
  }
});
