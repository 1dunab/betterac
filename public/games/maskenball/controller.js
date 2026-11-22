// ============ Controller-Modul: MASKENBALL ============
// Links der Stick (alle laufen gleich schnell, die Richtung zählt), rechts "Maske ab!". Oben eine kleine Karte:
// sie zeigt zu Beginn jeder Runde, welche Figur man ist, und danach nur noch auf Wunsch ("Wo bin ich?").
// Wer raus ist, lenkt mit dem Stick einen Scheinwerfer über den Saal.
(function () {
  document.body.insertAdjacentHTML('beforeend', `
<style>
  #mbTop { display:flex; align-items:center; gap:10px; padding:0 14px 6px; }
  #mbGems { display:flex; gap:6px; }
  #mbGems i { width:18px; height:18px; transform:rotate(45deg); border-radius:3px; border:2px solid var(--c); opacity:.35; box-sizing:border-box; }
  #mbGems i.on { background:var(--c); opacity:1; box-shadow:0 0 8px var(--c); }
  #mbShots { margin-left:auto; font-size:18px; letter-spacing:2px; }
  #mbMapBox { flex:1; min-height:0; position:relative; margin:0 10px; border-radius:12px; overflow:hidden; background:#2a1d33; }
  #mbMap { position:absolute; left:0; top:0; width:100%; height:100%; margin:0; border-radius:0; background:transparent; }
  #mbStatus { text-align:center; padding:8px 12px; min-height:2.6em; }
  #mbPad { display:flex; gap:10px; padding:0 10px 12px; height:38%; min-height:150px; }
  #mbStick { flex:1.3; position:relative; border-radius:16px; background:rgba(255,255,255,.07); touch-action:none; }
  #mbKnob { position:absolute; left:50%; top:50%; width:64px; height:64px; margin:-32px 0 0 -32px; border-radius:50%; background:var(--mb-col, #bf5af2); box-shadow:0 0 0 14px rgba(255,255,255,.08); pointer-events:none; }
  #mbSide { flex:1; display:flex; flex-direction:column; gap:10px; }
  #mbHit { flex:1; font-size:20px; background:#ff453a; color:#fff; }
  #mbHit:disabled, #mbWhere:disabled { opacity:.35; }
  #mbAgain { flex:1; }
</style>
<!-- MASKENBALL -->
<div id="v-maskenball" class="view">
  <div class="bar"><span class="word" id="mbTitle">🎭 Maskenball</span><span id="mbWins" class="muted"></span><span id="mbTimer" class="timer"></span></div>
  <div id="mbTop"><div id="mbGems"></div><span id="mbCount" class="muted"></span><span id="mbShots"></span></div>
  <div id="mbMapBox"><canvas id="mbMap"></canvas></div>
  <div id="mbStatus" class="muted"></div>
  <div id="mbPad">
    <div id="mbStick"><div id="mbKnob"></div></div>
    <div id="mbSide">
      <button id="mbWhere" class="btn">📍 Wo bin ich?</button>
      <button id="mbHit" class="btn">🎭 Maske ab!</button>
      <button id="mbAgain" class="btn go" style="display:none">🔁 Nochmal</button>
    </div>
  </div>
</div>`);
  VIEWS.push('maskenball');

  const GEMS = ['#ff453a', '#30d158', '#0a84ff', '#ffd60a', '#bf5af2'], W = 960, H = 540;
  const buzz = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };
  const cvs = $('mbMap'), g = cvs.getContext('2d');
  let st = null, map = null, mapUntil = 0, hideT = null, color = '#bf5af2', note = '', noteT = null;
  let sx = 0, sy = 0, lastSent = 0, held = false, whereAt = -1e9;
  const keys = {};

  GEMS.forEach(c => { const i = document.createElement('i'); i.style.setProperty('--c', c); $('mbGems').appendChild(i); });

  // ---- the little map: where everybody stands, and which one is me ----
  function drawMap() {
    const r = $('mbMapBox').getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    if (!(r.width > 0 && r.height > 0)) return;
    cvs.width = Math.round(r.width * dpr); cvs.height = Math.round(r.height * dpr);
    const s = Math.min(r.width / W, r.height / H), ox = (r.width - W * s) / 2, oy = (r.height - H * s) / 2;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, r.width, r.height);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const show = map && performance.now() < mapUntil;
    if (!show) {
      g.fillStyle = 'rgba(255,255,255,.8)'; g.font = 'bold 20px system-ui,sans-serif';
      g.fillText(st && st.phase === 'over' ? '🎭' : '👀 Augen auf den Fernseher!', r.width / 2, r.height / 2);
      return;
    }
    g.save(); g.translate(ox, oy); g.scale(s, s);
    g.fillStyle = '#d6c3a5'; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#5a1730'; g.lineWidth = 12; g.strokeRect(6, 6, W - 12, H - 12);
    map.cases.forEach((c, i) => { g.save(); g.translate(c[0], c[1]); g.rotate(Math.PI / 4); g.fillStyle = GEMS[i]; g.globalAlpha = st && st.gems && st.gems[i] ? 0.3 : 1; g.fillRect(-15, -15, 30, 30); g.restore(); });
    map.figs.forEach((f, i) => { if (i === map.me) return; g.beginPath(); g.arc(f[0], f[1] - 16, 13, 0, 6.3); g.fillStyle = '#40305f'; g.fill(); });
    const me = map.figs[map.me];
    if (me) {
      const pulse = 34 + Math.sin(performance.now() / 160) * 8;
      g.beginPath(); g.arc(me[0], me[1] - 16, pulse, 0, 6.3); g.lineWidth = 8; g.strokeStyle = '#fff'; g.stroke();
      g.beginPath(); g.arc(me[0], me[1] - 16, 20, 0, 6.3); g.fillStyle = color; g.fill();
      g.font = 'bold 44px system-ui,sans-serif'; g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,.7)';
      const ty = me[1] - 16 + (me[1] < 130 ? 78 : -66);
      g.strokeText('DU', me[0], ty); g.fillStyle = '#fff'; g.fillText('DU', me[0], ty);
    }
    g.restore();
  }
  function showMap(ms) {
    mapUntil = performance.now() + ms;
    clearInterval(hideT);
    hideT = setInterval(() => { drawMap(); if (performance.now() >= mapUntil) clearInterval(hideT); }, 120);
    drawMap();
  }

  // ---- what the phone says ----
  function refresh() {
    if (!st) return;
    const playing = st.phase === 'play', mine = playing && !st.out && !st.waiting;
    $('mbTitle').textContent = '🎭 Runde ' + st.round;
    $('mbWins').textContent = '★ ' + st.wins + '/' + st.target;
    [...$('mbGems').children].forEach((el, i) => el.classList.toggle('on', !!st.gems[i]));
    $('mbCount').textContent = '💎 ' + st.gems.filter(Boolean).length + '/' + st.gems.length;
    $('mbShots').textContent = '🎭'.repeat(st.shots);
    $('mbHit').disabled = !mine || st.shots <= 0; $('mbHit').style.display = st.phase === 'over' ? 'none' : '';
    $('mbWhere').disabled = st.out || st.waiting || !(playing || st.phase === 'count'); $('mbWhere').style.display = st.phase === 'over' ? 'none' : '';
    $('mbAgain').style.display = st.phase === 'over' && st.host ? '' : 'none';
    const w = st.winners || [], names = w.length > 1 ? w.slice(0, -1).join(', ') + ' & ' + w[w.length - 1] : w[0];
    $('mbStatus').textContent = note ? note
      : st.phase === 'over' ? (st.won ? (w.length > 1 ? '🤝 Unentschieden, du bist vorn dabei!' : '🏆 DU gewinnst den Ball!') : w.length ? '🏆 ' + names + (w.length > 1 ? ' gewinnen.' : ' gewinnt.') : '🤷 Niemand gewinnt.')
      : st.phase === 'show' ? (st.won ? '★ Die Runde geht an dich!' : w.length ? '★ Die Runde geht an ' + names + '.' : 'Niemand bekommt die Runde.')
      : st.waiting ? '⏳ In der nächsten Runde bist du dabei. Bis dahin: Lenk den Scheinwerfer!'
      : st.out ? '💀 ' + (st.by || 'Jemand') + ' hat dich enttarnt. Zeig mit dem Scheinwerfer, wen du verdächtigst!'
      : st.phase === 'count' ? 'Das bist DU. Merk dir, wo du stehst!'
      : st.exposed ? '😳 Deine Maske ist ab. Alle sehen dich: lauf!'
      : 'Bleib unauffällig. Hol dir an jeder Vitrine ein Juwel.';
  }
  function say(text, ms) { note = text; clearTimeout(noteT); noteT = setTimeout(() => { note = ''; refresh(); }, ms || 2200); refresh(); }

  // ---- the stick ----
  function send(x, y, force) {
    const now = performance.now();
    if (!force && (now - lastSent < 50 || Math.abs(x - sx) + Math.abs(y - sy) < 0.08)) return;
    sx = x; sy = y; lastSent = now;
    ac.message(AirConsole.SCREEN, { t: 'mbIn', x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 });
  }
  function stick(cx, cy) {
    const r = $('mbStick').getBoundingClientRect();
    let x = cx, y = cy;                       // without a layout (tests): the numbers as they are
    if (r.width > 0) { const rad = Math.min(r.width, r.height) / 2 * 0.7; x = (cx - r.left - r.width / 2) / rad; y = (cy - r.top - r.height / 2) / rad; }
    const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
    $('mbKnob').style.transform = 'translate(' + Math.round(x * 46) + 'px,' + Math.round(y * 46) + 'px)';
    send(x, y, !held); held = true;
  }
  function release() { if (!held) return; held = false; $('mbKnob').style.transform = ''; send(0, 0, true); }
  const pad = $('mbStick');
  pad.addEventListener('touchstart', (e) => { e.preventDefault(); const t = e.changedTouches[0]; stick(t.clientX, t.clientY); });
  pad.addEventListener('touchmove', (e) => { e.preventDefault(); const t = e.changedTouches[0]; stick(t.clientX, t.clientY); });
  pad.addEventListener('touchend', (e) => { e.preventDefault(); release(); });
  pad.addEventListener('touchcancel', () => release());
  pad.addEventListener('mousedown', (e) => { e.preventDefault(); stick(e.clientX, e.clientY); });
  window.addEventListener('mousemove', (e) => { if (held && e.buttons) stick(e.clientX, e.clientY); });
  window.addEventListener('mouseup', () => release());
  // keyboard, for trying it at a desk: WASD or arrows, space tears a mask off
  function keyDir() {
    const x = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0), y = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0);
    send(x, y, true);
  }
  window.addEventListener('keydown', (e) => {
    if (!$('v-maskenball').classList.contains('on') || e.repeat) return;
    const k = e.key.toLowerCase();
    if (k === ' ') { hit(); e.preventDefault(); }
    else if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) { keys[k] = true; keyDir(); e.preventDefault(); }
  });
  window.addEventListener('keyup', (e) => { const k = e.key.toLowerCase(); if (keys[k]) { keys[k] = false; if ($('v-maskenball').classList.contains('on')) keyDir(); } });

  function hit() { if (!st || $('mbHit').disabled) return; ac.message(AirConsole.SCREEN, { t: 'mbHit' }); }
  $('mbHit').addEventListener('click', hit);
  $('mbWhere').addEventListener('click', () => {
    if (performance.now() - whereAt < 3000) return;
    whereAt = performance.now();
    ac.message(AirConsole.SCREEN, { t: 'mbWhere' });
  });
  $('mbAgain').addEventListener('click', () => ac.message(AirConsole.SCREEN, { t: 'mbAgain' }));
  window.addEventListener('resize', () => { if ($('v-maskenball').classList.contains('on')) drawMap(); });

  registerGame({ key: 'maskenball', controller: {
    activate() {
      st = null; map = null; mapUntil = 0; note = ''; held = false; sx = sy = 0; whereAt = -1e9;
      clearInterval(hideT); clearTimeout(noteT); stopTimer();
      $('mbTimer').textContent = ''; $('mbWins').textContent = ''; $('mbTitle').textContent = '🎭 Maskenball';
      $('mbStatus').textContent = 'Gleich geht es los …'; $('mbAgain').style.display = 'none'; $('mbHit').disabled = true; $('mbKnob').style.transform = '';
      showView('maskenball');
      drawMap();
    },
    onMessage(d) {
      if (typeof d.host === 'boolean') { myHost = d.host; updateAbort(); }
      if (d.t === 'mbState') {
        const was = st ? st.phase : '', wasOut = !!(st && st.out);
        st = d; color = d.color || color;
        if ((d.out && !wasOut) || d.phase === 'show' || d.phase === 'over') note = '';   // what matters now beats a note about before
        $('mbPad').style.setProperty('--mb-col', color);
        if (d.phase !== was) {
          note = '';
          if (d.phase === 'play' || d.phase === 'count') startTimer(d.ms, $('mbTimer'), null); else { stopTimer(); $('mbTimer').textContent = ''; }
          if (d.phase === 'play' && was === 'count') { mapUntil = Math.min(mapUntil, performance.now() + 1500); buzz(60); }
          if (d.phase === 'show' || d.phase === 'over') { mapUntil = 0; drawMap(); if (d.won) buzz([60, 50, 60, 50, 160]); }
        }
        refresh();
      } else if (d.t === 'mbMap') {
        map = d;
        showMap(st && st.phase === 'count' ? st.ms + 1500 : 3500);
        if (d.me >= 0 && st && st.phase === 'count') buzz([40, 60, 40]);
      } else if (d.t === 'mbFx') {
        if (d.k === 'ding') { buzz([30, 40, 60]); say('💎 Juwel eingesteckt!', 1500); }
        else if (d.k === 'miss') { buzz(20); say('Niemand in Reichweite.', 1500); }
        else if (d.k === 'guest') { buzz(300); say('😳 Das war ein harmloser Gast! Jetzt ist DEINE Maske ab.', 3000); }
        else if (d.k === 'hit') { buzz([60, 40, 120]); say('🎭 Erwischt! Das war ein Spieler.', 2500); }
        else if (d.k === 'out') buzz(400);
      }
    }
  }});
})();
