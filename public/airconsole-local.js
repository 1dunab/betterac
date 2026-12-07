// airconsole-local.js
// Ein "Shim": stellt dieselbe Oberflaeche wie das echte airconsole-x.x.js bereit,
// spricht aber statt der AirConsole-Server den lokalen WebSocket-Server an.
// Dein Spielcode merkt den Unterschied nicht.
(function (window) {
  function AirConsole(opts) {
    opts = opts || {};
    this.device_id = undefined;
    this._role = opts.role || window.__AC_ROLE__ || 'controller';
    this._devices = [];
    // Standard-Callbacks (werden vom Spiel ueberschrieben):
    this.onReady = function () {};
    this.onConnect = function () {};
    this.onDisconnect = function () {};
    this.onMessage = function () {};
    this.onKicked = function () {};
    this.onBusy = function () {};   // screen only: another screen is already running, the server refused this one
    this._screenSecret = null;      // screen only: proves "this tab was the screen" to the server (kept in sessionStorage too)
    this.onAway = function () {};   // screen only: a phone's socket is gone but its seat is kept (id, true), or it is back (id, false)
    // Phones only: what was written while the socket was down or not yet proven to work. A phone that comes back
    // from the camera app or a dark screen often still holds a socket that looks open and leads nowhere.
    this._queue = [];
    this._proven = false;
    this._secret = null;
    if (this._role !== 'screen') this._watchPage();
    if (!opts.deferConnect) this._connect();
  }
  var QUEUE_MAX = 40, QUEUE_MS = 15000, PROOF_MS = 2000;

  AirConsole.SCREEN = 0; // der Screen hat immer Geraete-ID 0

  AirConsole.prototype._connect = function () {
    var proto = location.protocol === 'https:' ? 'wss' : 'ws';
    var self = this;
    var ws = new WebSocket(proto + '://' + location.host);
    this._ws = ws;
    this._proven = false;
    clearTimeout(this._proofTimer); this._proofTimer = null;
    ws.onopen = function () {
      var resume = null, secret = null;
      if (self._role === 'screen') {
        // The one screen cannot be stolen: only this tab's own secret gets it back (reload, reconnect)
        secret = self._screenSecret;
        try { secret = secret || sessionStorage.getItem('ac_screen') || null; } catch (e) {}
      } else {
        try {
          var saved = JSON.parse(sessionStorage.getItem('ac_resume') || 'null');
          if (saved && saved.id && saved.secret) { resume = saved.id; secret = saved.secret; }
        } catch (e) {}
      }
      ws.send(JSON.stringify({ type: 'register', role: self._role, resume: resume, secret: secret }));
    };
    // A replaced socket may still deliver a late message (a 'kicked' meant for the old page); it must not end this one.
    ws.onmessage = function (evt) { if (self._ws === ws) self._handle(JSON.parse(evt.data)); };
    ws.onerror = function () { ws.close(); };
    // Reconnect mit Backoff: Handy-Sperre/WLAN-Aussetzer killt den Socket,
    // die alte device_id wird beim Neu-Registrieren wiederverwendet.
    ws.onclose = function () {
      if (self._stopped || self._ws !== ws) return;
      self._retry = Math.min((self._retry || 400) * 2, 5000);
      clearTimeout(self._retryTimer);
      self._retryTimer = setTimeout(function () { if (!self._stopped && self._ws === ws) self._connect(); }, self._retry);
    };
  };

  // ----- Phones: survive the background -----
  // When the page comes back (screen on again, back from the camera, back from another app) the socket is checked
  // at once: closed → reconnect now instead of waiting for the backoff; open → ask the server for a sign of life and
  // hold what is written until it answers. No answer → the socket is dead, a new one resumes the seat.
  AirConsole.prototype._watchPage = function () {
    var self = this;
    if (typeof document === 'undefined' || !document.addEventListener) return;
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') self._check(); });
    window.addEventListener('pageshow', function () { self._check(); });
    window.addEventListener('online', function () { self._check(); });
    // iOS does not always report a page as hidden while the camera sheet is up; focus comes back in any case
    window.addEventListener('focus', function () { self._check(); });
    // the page really goes (closed, reloaded, another address): say goodbye, so the seat is not kept for minutes.
    // A page that goes into the back-forward cache (persisted) may well come back: it keeps its seat as "away".
    window.addEventListener('pagehide', function (e) { if (!(e && e.persisted)) self._bye(); });
  };
  AirConsole.prototype._check = function () {
    var self = this, ws = this._ws;
    if (this._stopped || this._role === 'screen' || !ws || this.device_id === undefined) return;
    if (ws.readyState === 0) return;                       // still connecting
    if (ws.readyState !== 1) { this._renew(); return; }    // closed or closing
    if (this._proofTimer) return;                          // already asked
    this._proven = false;
    try { ws.send(JSON.stringify({ type: 'ping' })); } catch (e) { this._renew(); return; }
    this._proofTimer = setTimeout(function () { self._proofTimer = null; if (self._ws === ws && !self._proven) self._renew(); }, PROOF_MS);
  };
  // Phones: "I have just been away" (back from the camera app): make sure the socket still leads somewhere before
  // what is written next goes out. Cheap when it does: one ping, one pong.
  AirConsole.prototype.checkConnection = function () { this._check(); };
  // drop the socket and open a new one right now (the server hands the seat over to it)
  AirConsole.prototype._renew = function () {
    var old = this._ws;
    if (this._stopped) return;
    this._ws = null;
    clearTimeout(this._retryTimer); clearTimeout(this._proofTimer); this._proofTimer = null;
    try { if (old) old.close(); } catch (e) {}
    this._retry = 0;
    this._connect();
  };
  AirConsole.prototype._flush = function () {
    var q = this._queue, now = Date.now();
    this._queue = [];
    for (var i = 0; i < q.length; i++) if (now - q[i].at <= QUEUE_MS && this._ws && this._ws.readyState === 1) this._ws.send(q[i].raw);
  };
  AirConsole.prototype._bye = function () {
    if (this._role === 'screen' || this.device_id === undefined) return;
    try { if (this._ws && this._ws.readyState === 1) this._ws.send(JSON.stringify({ type: 'leave' })); } catch (e) {}
    try { if (navigator.sendBeacon && this._secret) navigator.sendBeacon('/leave', JSON.stringify({ id: this.device_id, secret: this._secret })); } catch (e) {}
  };

  AirConsole.prototype._handle = function (msg) {
    switch (msg.type) {
      case 'welcome': {
        var known = this._devices;
        this.device_id = msg.device_id;
        this._devices = msg.devices || [];
        this._retry = 0;
        if (msg.secret) {
          if (this._role === 'screen') {
            this._screenSecret = msg.secret;
            try { sessionStorage.setItem('ac_screen', msg.secret); } catch (e) {}
          } else {
            this._secret = msg.secret;
            try { sessionStorage.setItem('ac_resume', JSON.stringify({ id: msg.device_id, secret: msg.secret })); } catch (e) {}
          }
        }
        // first what was written while the socket was down (a photo taken in the camera app), then the page's own hello
        this._proven = true;
        this._flush();
        this.onReady(msg.code);
        // Bereits verbundene Geraete nachmelden (z.B. Controller, die vor
        // einem uebernehmenden Screen da waren) — nur die vorher unbekannten.
        for (var i = 0; i < this._devices.length; i++) {
          var d = this._devices[i];
          if (d !== this.device_id && known.indexOf(d) === -1) this.onConnect(d);
        }
        break;
      }
      case 'connect':
        if (this._devices.indexOf(msg.device_id) === -1) this._devices.push(msg.device_id);
        this.onConnect(msg.device_id);
        break;
      case 'disconnect':
        this._devices = this._devices.filter(function (d) { return d !== msg.device_id; });
        this.onDisconnect(msg.device_id);
        break;
      case 'message':
        this.onMessage(msg.from, msg.data);
        break;
      case 'pong':
        clearTimeout(this._proofTimer); this._proofTimer = null;
        this._proven = true;
        this._flush();
        break;
      case 'away':
        this.onAway(msg.device_id, !!msg.away);
        break;
      case 'viewers':
        // Screen only: how many "Mitschauen" pages want frames (see view.html)
        if (this.onViewers) this.onViewers(msg.n | 0);
        break;
      case 'kicked':
        this._stopped = true; // kein Reconnect — uebernommen oder vom Host entfernt
        // Resume-Daten weg: ein Reload tritt frisch bei statt still zurueckzukommen
        // (the screen's own secret goes too: a replaced screen is a stranger from now on)
        this._screenSecret = null;
        try { sessionStorage.removeItem(this._role === 'screen' ? 'ac_screen' : 'ac_resume'); } catch (e) {}
        this.onKicked();
        break;
      case 'busy':
        // Screen only: a screen is already running and this tab is not it. The server closes the socket;
        // no reconnect loop — the page asks the person (reconnect() is the "try again" button).
        this._stopped = true;
        this._screenSecret = null;
        try { sessionStorage.removeItem('ac_screen'); } catch (e) {}
        this.onBusy();
        break;
    }
  };

  // Screen only: try again after a 'busy' (the other screen may be closed by now)
  AirConsole.prototype.reconnect = function () {
    var old = this._ws;
    this._ws = null;
    try { if (old) old.close(); } catch (e) {}
    this._stopped = false;
    this._retry = 0;
    this._connect();
  };

  // --- Oeffentliche API (wie beim echten AirConsole) ---
  AirConsole.prototype._send = function (obj) {
    var raw = JSON.stringify(obj);
    if (this._role === 'screen') {
      // Waehrend eines Reconnects des Screens gehen Nachrichten verloren statt zu werfen —
      // die Handys melden sich danach mit shellSync und bekommen den Zustand neu.
      if (this._ws && this._ws.readyState === 1) this._ws.send(raw);
      return;
    }
    // A phone keeps what it writes while its socket is down or unproven (for a few seconds, a few dozen messages)
    // and sends it as soon as the server has answered.
    if (this._ws && this._ws.readyState === 1 && this._proven) { this._ws.send(raw); return; }
    this._queue.push({ raw: raw, at: Date.now() });
    if (this._queue.length > QUEUE_MAX) this._queue.shift();
  };
  AirConsole.prototype.message = function (to, data) {
    this._send({ type: 'message', to: to, data: data });
  };
  AirConsole.prototype.broadcast = function (data) {
    this._send({ type: 'message', to: null, data: data });
  };
  // Screen only: one picture (data URL) for every "Mitschauen" viewer
  AirConsole.prototype.frame = function (data) { this._send({ type: 'frame', data: data }); };
  // Screen only: false while the socket still holds unsent data. Pictures share the socket with the
  // game's messages, so on a slow upload (online on Render) a picture must wait, never a message
  AirConsole.prototype.frameReady = function () {
    return !!this._ws && this._ws.readyState === 1 && (this._ws.bufferedAmount || 0) < 16384;
  };
  AirConsole.prototype.getDeviceId = function () { return this.device_id; };
  // Nur der Screen darf kicken (der Server prueft den Absender ebenfalls)
  AirConsole.prototype.kick = function (id) { this._send({ type: 'kick', id: id }); };
  AirConsole.prototype.getControllerDeviceIds = function () {
    return this._devices.filter(function (d) { return d > 0; });
  };

  window.AirConsole = AirConsole;
})(window);
