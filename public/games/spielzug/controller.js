// ============ Controller-Modul: SPIELZUG ============
// Das Handy zeigt die Tafel; mit dem Finger zieht man die Route des eigenen Magneten. Die Tinte ist begrenzt
// (gemessen wie auf dem Fernseher: rules.js). Hochkant steht die Tafel um 90° gedreht: wer das Handy quer
// hält, sieht sie so wie auf dem Fernseher, auch mit Drehsperre.
(function () {
  document.body.insertAdjacentHTML('beforeend', `
<style>
  #szWrap { flex:1; min-height:0; position:relative; margin:0 8px; border-radius:12px; overflow:hidden; background:#1b4534; touch-action:none; }
  #szBoard { position:absolute; left:0; top:0; width:100%; height:100%; margin:0; border-radius:0; background:#1f5540; }
  #szInkBar { height:8px; margin:6px 10px 0; border-radius:4px; background:rgba(255,255,255,.14); overflow:hidden; }
  #szInk { height:100%; width:100%; background:var(--sz-col, #ffd60a); border-radius:4px; }
  #szStatus { text-align:center; padding:6px 12px 2px; min-height:1.3em; }
  #szTools { display:flex; gap:8px; padding:8px 10px 10px; }
  #szTools .btn { flex:1; }
</style>
<!-- SPIELZUG -->
<div id="v-spielzug" class="view">
  <div class="bar"><span class="word" id="szTitle">📋 Spielzug</span><span id="szPts" class="muted"></span><span id="szTimer" class="timer"></span></div>
  <div id="szWrap"><canvas id="szBoard"></canvas></div>
  <div id="szInkBar"><div id="szInk"></div></div>
  <div id="szStatus" class="muted"></div>
  <div id="szTools">
    <button id="szClear" class="btn">↺ Neu</button>
    <button id="szReady" class="btn go">✓ Fertig</button>
    <button id="szAgain" class="btn go" style="display:none">🔁 Nochmal</button>
  </div>
</div>`);
  VIEWS.push('spielzug');

  const R = window.SpielzugRules, C = R.CONST, W = C.W, H = C.H;
  const cvs = $('szBoard'), g = cvs.getContext('2d');
  const buzz = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };
  let plan = null;            // the last szPlan: the board as it is this turn
  let phase = 'wait';         // wait | plan | ready | run | show | end
  let raw = [], route = [];   // what the finger drew, and what is left of it after the ink ran out
  let drawing = false, view = { s: 0, ox: 0, oy: 0, tall: false };

  const me = () => (plan ? plan.tokens.find(t => t[0] === plan.me) : null);
  const inkLeft = () => Math.max(0, C.INK - R.lengthOf(route));

  // ---- board ↔ screen. Upright phones show the board turned by 90° ----
  function fit() {
    const r = $('szWrap').getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    if (!(r.width > 0 && r.height > 0)) { view = { s: 0, ox: 0, oy: 0, tall: false }; return; }
    cvs.width = Math.round(r.width * dpr); cvs.height = Math.round(r.height * dpr);
    const tall = r.height > r.width, s = tall ? Math.min(r.width / H, r.height / W) : Math.min(r.width / W, r.height / H);
    view = { s, tall, ox: (r.width - (tall ? H : W) * s) / 2, oy: (r.height - (tall ? W : H) * s) / 2, dpr, left: r.left, top: r.top };
  }
  // a touch → board units (without a layout, as in tests: the numbers as they are)
  function toBoard(cx, cy) {
    if (!view.s) return [cx, cy];
    const x = cx - view.left - view.ox, y = cy - view.top - view.oy;
    return view.tall ? [y / view.s, H - x / view.s] : [x / view.s, y / view.s];
  }

  function line(pts) { g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]); }
  function draw() {
    if (!view.s) return;
    const k = view.s * view.dpr;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#163a2c'; g.fillRect(0, 0, cvs.width, cvs.height);
    if (view.tall) g.setTransform(0, k, -k, 0, (view.ox + H * view.s) * view.dpr, view.oy * view.dpr);
    else g.setTransform(k, 0, 0, k, view.ox * view.dpr, view.oy * view.dpr);
    g.fillStyle = '#24604a'; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(255,255,255,.2)'; g.lineWidth = 3;
    g.strokeRect(12, 12, W - 24, H - 24); g.beginPath(); g.moveTo(W / 2, 12); g.lineTo(W / 2, H - 12); g.stroke(); g.beginPath(); g.arc(W / 2, H / 2, 74, 0, 6.3); g.stroke();
    if (!plan) return;
    plan.walls.forEach(([x, y, w, h]) => { g.fillStyle = '#8a5a34'; g.fillRect(x, y, w, h); g.strokeStyle = 'rgba(60,35,15,.7)'; g.lineWidth = 3; g.strokeRect(x, y, w, h); });
    plan.guards.forEach(pts => {
      if (pts.length > 1) { g.save(); g.setLineDash([12, 10]); g.lineWidth = 5; g.lineCap = 'round'; g.strokeStyle = 'rgba(255,120,110,.85)'; line(pts); g.stroke(); g.restore(); const e = pts[pts.length - 1]; g.fillStyle = 'rgba(255,120,110,.9)'; g.beginPath(); g.arc(e[0], e[1], 9, 0, 6.3); g.fill(); }
      const p = pts[0];
      g.beginPath(); g.arc(p[0], p[1], C.GUARD_R, 0, 6.3); g.fillStyle = '#3c3f4a'; g.fill(); g.lineWidth = 4; g.strokeStyle = '#ff453a'; g.stroke();
      g.strokeStyle = '#fff'; g.lineCap = 'round'; g.beginPath(); g.moveTo(p[0] - 8, p[1] - 8); g.lineTo(p[0] + 8, p[1] + 8); g.moveTo(p[0] + 8, p[1] - 8); g.lineTo(p[0] - 8, p[1] + 8); g.stroke();
    });
    plan.balls.forEach(([x, y, v]) => { g.beginPath(); g.arc(x, y, C.BALL_R + 2, 0, 6.3); g.fillStyle = v > 1 ? '#ffd60a' : '#f4f4f4'; g.fill(); g.lineWidth = 2.5; g.strokeStyle = v > 1 ? '#a87a00' : '#222'; g.stroke(); if (v > 1) { g.fillStyle = '#7a5600'; g.font = 'bold 15px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(v), x, y + 1); } });
    // my route: thick, in my colour, with the place where it ends
    if (route.length > 1) {
      g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = plan.color; g.lineWidth = 9; g.globalAlpha = phase === 'plan' ? 0.95 : 0.55; line(route); g.stroke();
      const e = route[route.length - 1];
      g.beginPath(); g.arc(e[0], e[1], C.TOKEN_R, 0, 6.3); g.setLineDash([7, 6]); g.lineWidth = 3; g.strokeStyle = '#fff'; g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
    }
    plan.tokens.forEach(([id, x, y, col, ch]) => {
      const mine = id === plan.me;
      g.beginPath(); g.arc(x, y, C.TOKEN_R, 0, 6.3); g.fillStyle = col; g.fill();
      g.lineWidth = mine ? 5 : 2; g.strokeStyle = mine ? '#fff' : 'rgba(0,0,0,.4)'; g.stroke();
      if (mine) { g.beginPath(); g.arc(x, y, C.TOKEN_R + 9, 0, 6.3); g.lineWidth = 3; g.strokeStyle = 'rgba(255,255,255,.6)'; g.stroke(); }
      g.fillStyle = 'rgba(0,0,0,.6)'; g.font = 'bold 22px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(mine ? 'DU' : ch, x, y + 1);
    });
  }

  function refresh() {
    const planning = phase === 'plan';
    $('szInk').style.width = (plan ? Math.round(inkLeft() / C.INK * 100) : 100) + '%';
    $('szInkBar').style.visibility = planning || phase === 'ready' ? 'visible' : 'hidden';
    $('szClear').style.display = planning ? '' : 'none';
    $('szReady').style.display = planning ? '' : 'none';
    $('szClear').disabled = route.length < 2;
    draw();
  }
  function sendRoute(ready) {
    ac.message(AirConsole.SCREEN, { t: 'szRoute', p: route.slice(1).map(p => [Math.round(p[0]), Math.round(p[1])]), ready: !!ready });
  }
  function setRaw(pts) { raw = pts; const m = me(); route = m ? R.clip(raw, [m[1], m[2]]) : []; }

  // ---- drawing: the route starts at the magnet; lifting the finger and going on continues it ----
  function down(cx, cy) { if (phase !== 'plan' || !me()) return; drawing = true; add(cx, cy); }
  function add(cx, cy) {
    if (!drawing || inkLeft() <= 0) return;
    const before = route.length;
    setRaw(raw.concat([toBoard(cx, cy)]));
    if (route.length !== before) { if (inkLeft() <= 0) buzz(30); refresh(); }
  }
  function up() { if (!drawing) return; drawing = false; if (phase === 'plan') sendRoute(false); }
  const wrap = $('szWrap');
  wrap.addEventListener('touchstart', (e) => { e.preventDefault(); const t = e.changedTouches[0]; down(t.clientX, t.clientY); });
  wrap.addEventListener('touchmove', (e) => { e.preventDefault(); const t = e.changedTouches[0]; add(t.clientX, t.clientY); });
  wrap.addEventListener('touchend', (e) => { e.preventDefault(); up(); });
  wrap.addEventListener('touchcancel', () => up());
  wrap.addEventListener('mousedown', (e) => { e.preventDefault(); down(e.clientX, e.clientY); });
  window.addEventListener('mousemove', (e) => { if (drawing) add(e.clientX, e.clientY); });
  window.addEventListener('mouseup', () => up());
  window.addEventListener('resize', () => { if ($('v-spielzug').classList.contains('on')) { fit(); draw(); } });

  $('szClear').addEventListener('click', () => { if (phase !== 'plan') return; setRaw([]); sendRoute(false); refresh(); });
  function ready() {
    if (phase !== 'plan') return;
    phase = 'ready'; drawing = false;
    $('szStatus').textContent = route.length > 1 ? '✓ Fertig. Warte auf die anderen …' : '✓ Du bleibst stehen. Warte auf die anderen …';
    sendRoute(true); refresh();
  }
  $('szReady').addEventListener('click', ready);
  $('szAgain').addEventListener('click', () => ac.message(AirConsole.SCREEN, { t: 'szAgain' }));

  const head = (d) => { $('szTitle').textContent = '📋 Zug ' + d.turn + '/' + d.turns; $('szPts').textContent = '⚽ ' + d.pts + (d.of > 1 ? ' · Platz ' + d.place : ''); };

  registerGame({ key: 'spielzug', controller: {
    activate() {
      plan = null; phase = 'wait'; raw = []; route = []; drawing = false;
      stopTimer(); $('szTimer').textContent = ''; $('szPts').textContent = ''; $('szTitle').textContent = '📋 Spielzug';
      $('szAgain').style.display = 'none';
      $('szStatus').textContent = 'Gleich geht es los …';
      showView('spielzug');
      fit(); refresh();
    },
    onMessage(d) {
      if (typeof d.host === 'boolean') { myHost = d.host; updateAbort(); }
      if (d.t === 'szPlan') {
        plan = d; phase = d.ready ? 'ready' : 'plan'; drawing = false;
        $('szWrap').style.setProperty('--sz-col', d.color); $('szInkBar').style.setProperty('--sz-col', d.color);
        setRaw(d.route || []);
        head(d); $('szAgain').style.display = 'none';
        $('szStatus').textContent = d.ready ? '✓ Fertig. Warte auf die anderen …'
          : view.tall ? 'Zieh eine Route von deinem Magneten (DU). Tipp: Handy quer halten.' : 'Zieh mit dem Finger eine Route von deinem Magneten (DU) aus.';
        startTimer(Math.max(0, d.ms - 300), $('szTimer'), () => {   // a moment early: the route has to reach the TV before its clock runs out
          if (phase === 'plan') { phase = 'ready'; drawing = false; sendRoute(false); refresh(); } });
        fit(); refresh();
        if (!d.ready) buzz(40);
      } else if (d.t === 'szRun') {
        phase = 'run'; drawing = false; stopTimer(); $('szTimer').textContent = '';
        head(d); $('szStatus').textContent = plan ? '👀 Schau auf den Fernseher!' : 'Ein Zug läuft. Beim nächsten bist du dabei.';
        refresh();
      } else if (d.t === 'szShow') {
        phase = 'show'; head(d);
        $('szStatus').textContent = 'Dieser Zug: ' + (d.gain > 0 ? '+' + d.gain : d.gain < 0 ? '−' + (-d.gain) : '±0') + (d.gain > 0 ? ' ⚽' : '');
        refresh();
      } else if (d.t === 'szEnd') {
        phase = 'end'; stopTimer(); $('szTimer').textContent = ''; head(d);
        $('szStatus').textContent = d.won ? (d.winners.length > 1 ? '🤝 Unentschieden, du bist vorn dabei!' : '🏆 DU gewinnst!')
          : d.winners.length ? '🏆 ' + (d.winners.length > 1 ? d.winners.slice(0, -1).join(', ') + ' & ' + d.winners[d.winners.length - 1] + ' gewinnen.' : d.winners[0] + ' gewinnt.') + ' Du: Platz ' + d.place + '.' : '🤷 Niemand hat gepunktet.';
        $('szAgain').style.display = d.host ? '' : 'none';
        refresh();
      } else if (d.t === 'szFx') {
        if (d.k === 'ball') buzz([30, 40, 60]);
        else if (d.k === 'crash') { buzz(200); $('szStatus').textContent = '💥 Zusammenstoß! Du bleibst stehen.'; }
        else if (d.k === 'wall') { buzz(120); $('szStatus').textContent = '🧱 Gegen die Bank gelaufen.'; }
        else if (d.k === 'tackle') { buzz([80, 60, 160]); $('szStatus').textContent = '🛑 Der Verteidiger hat dich erwischt.'; }
      }
    }
  }});
})();
