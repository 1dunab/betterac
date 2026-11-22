// ============ Controller-Modul: EISSTOCK ============
// Das Handy zeigt den eigenen Stein und, wo von hier aus das Haus liegt. Finger aufs Eis, nach vorn ziehen,
// loslassen: Richtung = Zugrichtung, Kraft = Zuglänge. Das kleine Haus liegt genau dort, wo die Pfeilspitze
// enden muss, damit der Stein in der Mitte liegen bleibt (wenn ihn niemand rempelt).
(function () {
  document.body.insertAdjacentHTML('beforeend', `
<style>
  #esBox { flex:1; min-height:0; position:relative; margin:0 10px; border-radius:14px; overflow:hidden; background:#e4f2fc; touch-action:none; }
  #esLane { position:absolute; left:0; top:0; width:100%; height:100%; margin:0; border-radius:0; background:transparent; }
  #esStatus { text-align:center; padding:8px 12px; min-height:2.6em; }
  #esAgain { margin:0 12px 12px; flex:none; }
</style>
<!-- EISSTOCK -->
<div id="v-eisstock" class="view">
  <div class="bar"><span class="word" id="esTitle">🥌 Eisstock</span><span id="esPts" class="muted"></span><span id="esTimer" class="timer"></span></div>
  <div id="esBox"><canvas id="esLane"></canvas></div>
  <div id="esStatus" class="muted"></div>
  <button id="esAgain" class="btn go" style="display:none">🔁 Nochmal</button>
</div>`);
  VIEWS.push('eisstock');

  const REACH = 0.8;          // a pull of this share of the lane's height is full power
  const MIN_P = 0.06;         // shorter pulls are a slip of the finger
  const HOUSE_K = 0.115;      // the little house's radius, as a share of a full pull
  const buzz = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };
  const cvs = $('esLane'), g = cvs.getContext('2d');
  let st = null, color = '#0a84ff', left = 0, readyAt = 0, note = '', noteT = null, redrawT = null;
  let drag = null;            // { sx, sy, x, y } while a finger is down
  let size = { w: 0, h: 0 };

  const canPush = () => !!st && st.phase === 'play' && left > 0;
  const loaded = () => performance.now() >= readyAt;
  // the pull so far → direction and power
  function pull() {
    if (!drag) return null;
    const dx = drag.x - drag.sx, dy = drag.y - drag.sy, len = Math.hypot(dx, dy);
    if (len < 1e-6 || dy >= 0) return null;                 // only forwards counts
    return { x: dx / len, y: dy / len, p: Math.min(1, len / fullPull()) };
  }
  // how long a pull of full power is: most of the lane's height, less if the house would otherwise lie beyond the lane's side
  function fullPull() {
    if (!(size.h > 0)) return 1;                            // without a layout (tests): the numbers as they are
    const side = st && typeof st.need === 'number' ? Math.abs(Math.sin(st.ang)) * st.need + HOUSE_K : HOUSE_K;
    return Math.min(size.h * REACH, (size.w / 2 - 12) / side);
  }

  function draw() {
    const r = $('esBox').getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
    size = { w: r.width, h: r.height };
    if (!(r.width > 0 && r.height > 0)) return;
    cvs.width = Math.round(r.width * dpr); cvs.height = Math.round(r.height * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = r.width, h = r.height, full = fullPull(), bx = w / 2, by = h - 70, R = 30;
    const grad = g.createLinearGradient(0, 0, 0, h); grad.addColorStop(0, '#d7ecfb'); grad.addColorStop(1, '#f1f9ff');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (st && typeof st.need === 'number') {
      // the house, where the arrow's tip has to end
      const hx = bx + Math.sin(st.ang) * st.need * full, hy = by - Math.cos(st.ang) * st.need * full, k = full * HOUSE_K;
      [[1, '#2f7fd1'], [0.62, '#f5fbff'], [0.27, '#e0453a'], [0.08, '#f5fbff']].forEach(([f, col]) => { g.beginPath(); g.arc(hx, hy, k * f, 0, 6.3); g.fillStyle = col; g.fill(); });
      g.setLineDash([5, 8]); g.strokeStyle = 'rgba(30,70,120,.3)'; g.lineWidth = 2; g.beginPath(); g.moveTo(bx, by); g.lineTo(hx, hy); g.stroke(); g.setLineDash([]);
    }
    const p = canPush() ? pull() : null;
    if (p) {
      const tx = bx + p.x * p.p * full, ty = by + p.y * p.p * full;
      g.strokeStyle = color; g.lineWidth = 10; g.lineCap = 'round'; g.beginPath(); g.moveTo(bx, by); g.lineTo(tx, ty); g.stroke();
      const a = Math.atan2(p.y, p.x);
      g.fillStyle = color; g.beginPath(); g.moveTo(tx + Math.cos(a) * 18, ty + Math.sin(a) * 18); g.lineTo(tx + Math.cos(a + 2.4) * 18, ty + Math.sin(a + 2.4) * 18); g.lineTo(tx + Math.cos(a - 2.4) * 18, ty + Math.sin(a - 2.4) * 18); g.fill();
      g.fillStyle = 'rgba(20,50,90,.8)'; g.font = 'bold 16px system-ui,sans-serif'; g.fillText('Kraft ' + Math.round(p.p * 100) + ' %', w / 2, h - 16);
    }
    // my stone: there while I have one, pale while the next one is being fetched
    if (st && left > 0) {
      g.globalAlpha = canPush() && loaded() ? 1 : 0.35;
      g.beginPath(); g.arc(bx, by, R, 0, 6.3); g.fillStyle = '#7d848f'; g.fill();
      g.beginPath(); g.arc(bx, by, R - 4, 0, 6.3); g.fillStyle = '#a9b0ba'; g.fill();
      g.beginPath(); g.arc(bx, by, R - 8, 0, 6.3); g.fillStyle = color; g.fill();
      g.globalAlpha = 1;
    }
    // stones still in the hand
    if (st) for (let i = 0; i < st.per; i++) { g.beginPath(); g.arc(22 + i * 22, h - 20, 8, 0, 6.3); g.fillStyle = i < left ? color : 'rgba(20,50,90,.18)'; g.fill(); }
    if (!canPush() && !p) {
      g.fillStyle = 'rgba(20,50,90,.75)'; g.font = 'bold 20px system-ui,sans-serif';
      g.fillText(!st ? '' : st.phase === 'count' ? 'Gleich …' : st.phase === 'over' ? '🥌' : '👀 Schau auf den Fernseher!', w / 2, h * 0.3);
    }
  }

  function refresh() {
    if (!st) return;
    $('esTitle').textContent = '🥌 Kehre ' + st.round + '/' + st.rounds;
    $('esPts').textContent = st.pts + ' P' + (st.of > 1 ? ' · Platz ' + st.place : '');
    $('esAgain').style.display = st.phase === 'over' && st.host ? '' : 'none';
    const w = st.winners || [], names = w.length > 1 ? w.slice(0, -1).join(', ') + ' & ' + w[w.length - 1] : w[0], gn = st.gain;
    $('esStatus').textContent = note ? note
      : st.phase === 'over' ? (st.won ? (w.length > 1 ? '🤝 Unentschieden, du bist vorn dabei!' : '🏆 DU gewinnst!') : w.length ? '🏆 ' + names + (w.length > 1 ? ' gewinnen.' : ' gewinnt.') + ' Du: Platz ' + st.place + '.' : '🤷 Niemand hat gepunktet.')
      : st.phase === 'show' ? (gn ? (gn.pts > 0 ? 'Diese Kehre: +' + gn.pts + (gn.near ? ' 👑 (am nächsten an der Mitte)' : '') : 'Diese Kehre: nichts 🙈') : 'Bei der nächsten Kehre bist du dabei.')
      : st.phase === 'count' ? 'Kehre ' + st.round + ': Du hast ' + st.per + ' Steine.'
      : left > 0 ? 'Zieh nach vorn und lass los. Die Pfeilspitze soll im Haus enden.' : 'Alle Steine geschoben.';
    draw();
  }
  function say(text, ms) { note = text; clearTimeout(noteT); noteT = setTimeout(() => { note = ''; refresh(); }, ms || 1800); refresh(); }

  // ---- pulling ----
  function down(cx, cy) { if (!canPush()) return; drag = { sx: cx, sy: cy, x: cx, y: cy }; draw(); }
  function move(cx, cy) { if (!drag) return; drag.x = cx; drag.y = cy; draw(); }
  function up() {
    if (!drag) return;
    const p = pull(); drag = null;
    if (p && p.p >= MIN_P && canPush()) {
      if (!loaded()) { say('Moment, der nächste Stein kommt gleich.', 900); return; }
      const wait = st.reload || 900;                        // as long as the TV takes to hand out the next stone
      left--; readyAt = performance.now() + wait;
      clearTimeout(redrawT); redrawT = setTimeout(draw, wait + 30);
      buzz(25);
      ac.message(AirConsole.SCREEN, { t: 'esFlick', x: Math.round(p.x * 1000) / 1000, y: Math.round(p.y * 1000) / 1000, p: Math.round(p.p * 1000) / 1000 });
    }
    refresh();
  }
  const box = $('esBox');
  box.addEventListener('touchstart', (e) => { e.preventDefault(); const t = e.changedTouches[0]; down(t.clientX, t.clientY); });
  box.addEventListener('touchmove', (e) => { e.preventDefault(); const t = e.changedTouches[0]; move(t.clientX, t.clientY); });
  box.addEventListener('touchend', (e) => { e.preventDefault(); up(); });
  box.addEventListener('touchcancel', () => { drag = null; draw(); });
  box.addEventListener('mousedown', (e) => { e.preventDefault(); down(e.clientX, e.clientY); });
  window.addEventListener('mousemove', (e) => { if (drag) move(e.clientX, e.clientY); });
  window.addEventListener('mouseup', () => up());
  window.addEventListener('resize', () => { if ($('v-eisstock').classList.contains('on')) draw(); });
  $('esAgain').addEventListener('click', () => ac.message(AirConsole.SCREEN, { t: 'esAgain' }));

  registerGame({ key: 'eisstock', controller: {
    activate() {
      st = null; left = 0; readyAt = 0; drag = null; note = ''; clearTimeout(noteT); clearTimeout(redrawT); stopTimer();
      $('esTimer').textContent = ''; $('esPts').textContent = ''; $('esTitle').textContent = '🥌 Eisstock';
      $('esStatus').textContent = 'Gleich geht es los …'; $('esAgain').style.display = 'none';
      showView('eisstock');
      draw();
    },
    onMessage(d) {
      if (typeof d.host === 'boolean') { myHost = d.host; updateAbort(); }
      if (d.t === 'esState') {
        const was = st ? st.phase : '';
        st = d; color = d.color || color; left = d.left;
        if (d.phase !== was) {
          note = ''; drag = null;
          if (d.phase === 'play') { startTimer(d.ms, $('esTimer'), null); if (was === 'count') buzz(60); }
          else { stopTimer(); $('esTimer').textContent = ''; }
          if (d.phase === 'show' && d.gain && d.gain.pts > 0) buzz([40, 50, 90]);
        }
        refresh();
      } else if (d.t === 'esFx') {
        if (d.k === 'out') { buzz(200); say('💨 Zu fest! Der Stein ist hinten vom Eis gerutscht.', 2200); }
      }
    }
  }});
})();
