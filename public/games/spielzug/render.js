// ===== Spielzug picture: a coach's chalkboard with magnets (the selfies), balls, defenders and routes =====
// Draws a SpielzugRules game onto the shell's 2D canvas: a HUD strip on top, the 960 × 540 board below it.
// While everybody plans, the routes stay secret; during the run each one appears as chalk in its player's colour.
(function () {
  const R = window.SpielzugRules, C = R.CONST, W = C.W, H = C.H, HUD = 60;
  const FONT = (px, w) => (w || 'bold') + ' ' + px + 'px system-ui,sans-serif';
  const TAU = Math.PI * 2;
  const colorOf = (id) => (players[id] ? players[id].color : '#888');

  function rrect(o, x, y, w, h, r) { o.beginPath(); o.moveTo(x + r, y); o.arcTo(x + w, y, x + w, y + h, r); o.arcTo(x + w, y + h, x, y + h, r); o.arcTo(x, y + h, x, y, r); o.arcTo(x, y, x + w, y, r); o.closePath(); }
  function path(o, pts, upTo) {
    o.beginPath(); o.moveTo(pts[0][0], pts[0][1]);
    let left = upTo === undefined ? Infinity : upTo;
    for (let i = 1; i < pts.length && left > 0; i++) {
      const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      if (d <= left) o.lineTo(pts[i][0], pts[i][1]);
      else o.lineTo(pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * left / d, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * left / d);
      left -= d;
    }
  }
  function arrowHead(o, pts, size) {
    if (pts.length < 2) return;
    const b = pts[pts.length - 1];
    let a = pts[pts.length - 2];
    for (let i = pts.length - 2; i >= 0 && Math.hypot(b[0] - a[0], b[1] - a[1]) < 6; i--) a = pts[i];
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    o.beginPath(); o.moveTo(b[0], b[1]);
    o.lineTo(b[0] - Math.cos(ang - 0.45) * size, b[1] - Math.sin(ang - 0.45) * size);
    o.lineTo(b[0] - Math.cos(ang + 0.45) * size, b[1] - Math.sin(ang + 0.45) * size);
    o.closePath(); o.fill();
  }

  // the board itself, painted once per layout: green slate, chalk markings, wooden benches as walls
  function paintBoard(walls) {
    const cnv = document.createElement('canvas'); cnv.width = W; cnv.height = H;
    const o = cnv.getContext('2d');
    const g = o.createRadialGradient(W / 2, H / 2, 80, W / 2, H / 2, 620);
    g.addColorStop(0, '#2b6a4f'); g.addColorStop(1, '#1b4534');
    o.fillStyle = g; o.fillRect(0, 0, W, H);
    // chalk dust
    for (let i = 0; i < 260; i++) { o.fillStyle = 'rgba(255,255,255,' + (0.015 + (i * 7 % 10) / 400) + ')'; o.fillRect((i * 197) % W, (i * 113) % H, 30 + (i * 13) % 60, 2); }
    o.strokeStyle = 'rgba(255,255,255,.22)'; o.lineWidth = 3; o.lineCap = 'round';
    rrect(o, 12, 12, W - 24, H - 24, 6); o.stroke();
    o.beginPath(); o.moveTo(W / 2, 12); o.lineTo(W / 2, H - 12); o.stroke();
    o.beginPath(); o.arc(W / 2, H / 2, 74, 0, TAU); o.stroke();
    [[12, 1], [W - 12, -1]].forEach(([x, k]) => { o.strokeRect(k > 0 ? x : x - 110, H / 2 - 120, 110, 240); });
    walls.forEach(([x, y, w, h]) => {
      o.fillStyle = 'rgba(0,0,0,.28)'; rrect(o, x + 4, y + 6, w, h, 6); o.fill();
      o.fillStyle = '#8a5a34'; rrect(o, x, y, w, h, 6); o.fill();
      o.fillStyle = '#a9723f'; rrect(o, x, y, w, Math.min(h, 10), 5); o.fill();
      o.strokeStyle = 'rgba(60,35,15,.6)'; o.lineWidth = 2; rrect(o, x, y, w, h, 6); o.stroke();
    });
    return cnv;
  }

  function create() {
    let board = null, boardFor = null, pops = [], parts = [], clock = 0, runAt = 0, overAt = 0;

    function burst(x, y, n, col, speed) {
      for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = speed * (0.4 + Math.random() * 0.6); parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.45 + Math.random() * 0.3, age: 0, col, r: 2 + Math.random() * 2.5 }); }
    }
    const pop = (x, y, text, col) => pops.push({ x, y, text, col, age: 0 });

    function ball(o, b) {
      const gold = b.v > 1;
      o.save();
      if (gold) { o.shadowColor = '#ffd60a'; o.shadowBlur = 16; }
      o.beginPath(); o.arc(b.x, b.y, C.BALL_R, 0, TAU); o.fillStyle = gold ? '#ffd60a' : '#f4f4f4'; o.fill();
      o.restore();
      o.lineWidth = 2; o.strokeStyle = gold ? '#a87a00' : '#222'; o.stroke();
      if (gold) { o.fillStyle = '#7a5600'; o.font = FONT(13); o.textAlign = 'center'; o.textBaseline = 'middle'; o.fillText(String(b.v), b.x, b.y + 1); }
      else { o.fillStyle = '#222'; o.beginPath(); for (let i = 0; i < 5; i++) o.lineTo(b.x + Math.cos(i * TAU / 5 - 1.57) * 4.5, b.y + Math.sin(i * TAU / 5 - 1.57) * 4.5); o.fill(); }
    }
    function guard(o, g, planning) {
      if (g.len > 0 && (planning || g.dist < g.len)) {
        // its way for this turn: everybody may see it
        o.save(); o.setLineDash([10, 9]); o.lineDashOffset = -clock / 40; o.lineWidth = 4; o.lineCap = 'round'; o.strokeStyle = 'rgba(255,120,110,.8)';
        path(o, g.route); o.stroke(); o.restore();
        o.fillStyle = 'rgba(255,120,110,.9)'; arrowHead(o, g.route, 18);
      }
      o.beginPath(); o.arc(g.x, g.y + 3, C.GUARD_R, 0, TAU); o.fillStyle = 'rgba(0,0,0,.3)'; o.fill();
      o.beginPath(); o.arc(g.x, g.y, C.GUARD_R, 0, TAU); o.fillStyle = '#3c3f4a'; o.fill(); o.lineWidth = 4; o.strokeStyle = '#ff453a'; o.stroke();
      o.strokeStyle = '#fff'; o.lineWidth = 4; o.lineCap = 'round';
      o.beginPath(); o.moveTo(g.x - 8, g.y - 8); o.lineTo(g.x + 8, g.y + 8); o.moveTo(g.x + 8, g.y - 8); o.lineTo(g.x - 8, g.y + 8); o.stroke();
    }
    function magnet(o, t, st) {
      const col = colorOf(t.id);
      o.beginPath(); o.arc(t.x, t.y + 3, C.TOKEN_R + 1, 0, TAU); o.fillStyle = 'rgba(0,0,0,.3)'; o.fill();
      drawFace(o, t.id, t.x, t.y, C.TOKEN_R - 1, false);
      o.beginPath(); o.arc(t.x, t.y, C.TOKEN_R, 0, TAU); o.lineWidth = 3.5; o.strokeStyle = Faces.has(t.id) ? col : 'rgba(255,255,255,.85)'; o.stroke();
      const mark = st.phase === 'plan' ? (t.ready ? '✓' : '') : t.st === 'crash' ? '💥' : t.st === 'wall' ? '🧱' : t.st === 'tackle' ? '🛑' : '';
      if (mark === '✓') { o.beginPath(); o.arc(t.x + 16, t.y - 16, 10, 0, TAU); o.fillStyle = '#30d158'; o.fill(); o.fillStyle = '#06250f'; o.font = FONT(14); o.textAlign = 'center'; o.textBaseline = 'middle'; o.fillText('✓', t.x + 16, t.y - 15); }
      else if (mark) { o.font = FONT(18); o.textAlign = 'center'; o.textBaseline = 'middle'; o.fillText(mark, t.x + 17, t.y - 17); }
      o.font = FONT(12); o.textAlign = 'center'; o.textBaseline = 'middle';
      const y = t.y + C.TOKEN_R + 11 > H - 6 ? t.y - C.TOKEN_R - 10 : t.y + C.TOKEN_R + 11;
      o.lineWidth = 3; o.strokeStyle = 'rgba(0,0,0,.55)'; o.strokeText(shortName(t.id), t.x, y); o.fillStyle = '#fff'; o.fillText(shortName(t.id), t.x, y);
    }

    function hud(o, rules) {
      const st = rules.state, list = st.tokens.slice().sort((a, b) => a.id - b.id), top = Math.max(1, ...list.map(t => t.pts));
      o.fillStyle = '#14121f'; o.fillRect(0, 0, W, HUD);
      o.textAlign = 'left'; o.textBaseline = 'middle'; o.fillStyle = '#fff'; o.font = FONT(20); o.fillText('📋 Spielzug', 14, 23);
      o.fillStyle = 'rgba(255,255,255,.55)'; o.font = FONT(13, 'normal'); o.fillText('Zug ' + st.turn + ' von ' + st.turns, 16, 45);
      const x0 = 156, cw = Math.min(150, (W - x0 - 8) / Math.max(1, list.length));
      list.forEach((t, i) => {
        const x = x0 + i * cw, lead = t.pts === top && t.pts > 0;
        rrect(o, x, 7, cw - 6, HUD - 14, 10); o.fillStyle = lead ? 'rgba(255,214,10,.16)' : 'rgba(255,255,255,.07)'; o.fill();
        drawFace(o, t.id, x + 23, HUD / 2, 16);
        o.textAlign = 'left'; o.fillStyle = '#fff'; fitFont(o, shortName(t.id), cw - 88, 14); o.fillText(shortName(t.id), x + 45, HUD / 2 - (st.phase === 'plan' ? 8 : 0));
        if (st.phase === 'plan') { o.font = FONT(11, 'normal'); o.fillStyle = t.ready ? '#30d158' : 'rgba(255,255,255,.5)'; o.fillText(t.ready ? '✓ fertig' : '✏️ zeichnet', x + 45, HUD / 2 + 10); }
        o.textAlign = 'right'; o.fillStyle = '#ffd60a'; o.font = FONT(22); o.fillText(String(t.pts), x + cw - 14, HUD / 2 + 1);
      });
    }

    function podium(o, rules) {
      const st = rules.state, rank = rules.ranking(), wins = st.winners.map(id => rules.token(id)).filter(Boolean), k = Math.min(1, (clock - overAt) / 500);
      o.fillStyle = 'rgba(10,8,20,' + 0.74 * k + ')'; o.fillRect(0, 0, W, HUD + H);
      o.globalAlpha = k; o.textAlign = 'center'; o.textBaseline = 'middle';
      const gapW = Math.min(170, 600 / Math.max(1, wins.length));
      wins.forEach((t, i) => drawFace(o, t.id, W / 2 + (i - (wins.length - 1) / 2) * gapW, 180, wins.length > 1 ? 50 : 62, '#ffd60a'));
      const title = !wins.length ? '🤷 Niemand hat gepunktet' : wins.length === 1 ? '🏆 ' + nameOf(wins[0].id) + ' gewinnt!' : '🤝 Unentschieden: ' + wins.slice(0, -1).map(t => nameOf(t.id)).join(', ') + ' & ' + nameOf(wins[wins.length - 1].id);
      o.fillStyle = '#ffd60a'; fitFont(o, title, W - 120, 46); o.fillText(title, W / 2, 292);
      if (wins.length) { o.font = FONT(18); o.fillText('⚽ ' + wins[0].pts + (wins[0].pts === 1 ? ' Punkt' : ' Punkte'), W / 2, 334); }
      const rest = rank.filter(t => !wins.includes(t)).slice(0, 7), gap = Math.min(120, (W - 80) / Math.max(1, rest.length));
      rest.forEach((t, i) => {
        const x = W / 2 + (i - (rest.length - 1) / 2) * gap;
        drawFace(o, t.id, x, 410, 28);
        o.fillStyle = '#fff'; o.font = FONT(14); o.fillText(shortName(t.id), x, 454);
        o.fillStyle = '#ffd60a'; o.font = FONT(15); o.fillText('⚽ ' + t.pts, x, 474);
      });
      o.fillStyle = 'rgba(255,255,255,.6)'; o.font = FONT(16, 'normal'); o.fillText('⭐ Host kann am Handy eine Revanche starten', W / 2, HUD + H - 30);
      o.globalAlpha = 1;
    }

    return {
      // what the rules report: chalk dust, pops
      event(e, rules) {
        if (e.t === 'run') runAt = clock;
        else if (e.t === 'ball') { burst(e.x, e.y, 14, e.v > 1 ? '#ffd60a' : '#fff', 200); pop(e.x, e.y, '+' + e.v, colorOf(e.id)); }
        else if (e.t === 'crash') { burst(e.x, e.y, 18, '#fff', 240); pop(e.x, e.y, '💥', '#fff'); }
        else if (e.t === 'wall') burst(e.x, e.y, 8, '#d9b38c', 130);
        else if (e.t === 'tackle') { burst(e.x, e.y, 12, '#ff453a', 200); pop(e.x, e.y, e.lost ? '−1' : '🛑', '#ff6b61'); }
        else if (e.t === 'over') overAt = clock;
      },
      draw(o, rules, dt) {
        const st = rules.state;
        clock += dt * 1000;
        if (boardFor !== st.layout) { board = paintBoard(st.walls); boardFor = st.layout; }
        o.save();
        o.beginPath(); o.rect(0, HUD, W, H); o.clip();
        o.translate(0, HUD);
        o.drawImage(board, 0, 0);
        // routes: only once the run has begun. Faint: the plan; bright: what has been run
        if (st.phase === 'run' || st.phase === 'show') st.tokens.forEach(t => {
          if (t.route.length < 2) return;
          o.lineCap = 'round'; o.lineJoin = 'round'; o.strokeStyle = colorOf(t.id);
          o.globalAlpha = 0.3; o.lineWidth = 5; path(o, t.route); o.stroke();
          o.fillStyle = colorOf(t.id); arrowHead(o, t.route, 16);
          o.globalAlpha = 0.95; o.lineWidth = 6; path(o, t.route, t.dist); o.stroke();
          o.globalAlpha = 1;
        });
        st.balls.forEach(b => ball(o, b));
        st.guards.forEach(g => guard(o, g, st.phase === 'plan'));
        st.tokens.forEach(t => magnet(o, t, st));
        if (st.phase === 'show') st.tokens.forEach(t => {
          const s = t.gain > 0 ? '+' + t.gain : t.gain < 0 ? '−' + (-t.gain) : '±0', y = t.y - C.TOKEN_R - 16 < 14 ? t.y + C.TOKEN_R + 28 : t.y - C.TOKEN_R - 16;
          o.font = FONT(22); o.textAlign = 'center'; o.textBaseline = 'middle'; o.lineWidth = 4; o.strokeStyle = 'rgba(0,0,0,.6)'; o.strokeText(s, t.x, y);
          o.fillStyle = t.gain > 0 ? '#30d158' : t.gain < 0 ? '#ff6b61' : 'rgba(255,255,255,.7)'; o.fillText(s, t.x, y);
        });
        parts = parts.filter(q => (q.age += dt) < q.life);
        parts.forEach(q => { q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.94; q.vy *= 0.94; o.globalAlpha = 1 - q.age / q.life; o.fillStyle = q.col; o.beginPath(); o.arc(q.x, q.y, q.r, 0, TAU); o.fill(); });
        pops = pops.filter(q => (q.age += dt) < 1);
        pops.forEach(q => { o.globalAlpha = 1 - q.age; o.font = FONT(26); o.textAlign = 'center'; o.textBaseline = 'middle'; o.lineWidth = 4; o.strokeStyle = 'rgba(0,0,0,.6)'; o.strokeText(q.text, q.x, q.y - 24 - q.age * 40); o.fillStyle = q.col; o.fillText(q.text, q.x, q.y - 24 - q.age * 40); });
        o.globalAlpha = 1;

        // what to do, and how long there is for it
        o.textAlign = 'center'; o.textBaseline = 'middle';
        if (st.phase === 'plan') {
          const k = Math.max(0, Math.min(1, st.left / st.planMs)), s = Math.ceil(st.left / 1000);
          o.fillStyle = 'rgba(0,0,0,.35)'; o.fillRect(0, 0, W, 6);
          o.fillStyle = s <= 5 ? '#ff453a' : '#ffd60a'; o.fillRect(0, 0, W * k, 6);
          // a slim banner: magnets start right below it
          rrect(o, W / 2 - 200, 12, 400, 30, 15); o.fillStyle = 'rgba(10,8,20,.62)'; o.fill();
          o.fillStyle = '#fff'; o.font = FONT(16); o.fillText('✏️ Zeichnet eure Route am Handy · noch ' + s + ' s', W / 2, 28);
          const hint = st.turn === 1 ? 'Ball +1 · goldener Ball +3 · wer zusammenstößt oder gegen eine Bank läuft, bleibt stehen'
            : st.guards.length && st.turn === C.GUARD_FROM ? 'Neu: der Verteidiger läuft den roten Weg. Berührung kostet einen Punkt.' : '';
          if (hint) { rrect(o, W / 2 - 330, H - 40, 660, 30, 15); o.fillStyle = 'rgba(10,8,20,.55)'; o.fill(); o.font = FONT(15); o.fillStyle = st.turn === 1 ? '#fff' : '#ff9d95'; o.fillText(hint, W / 2, H - 24); }
        } else if (st.phase === 'run' && clock - runAt < 800) {
          o.globalAlpha = 1 - (clock - runAt) / 800; o.fillStyle = '#ffd60a'; o.font = FONT(96); o.fillText('LOS!', W / 2, H / 2); o.globalAlpha = 1;
        }
        o.restore();
        hud(o, rules);
        if (st.phase === 'over') podium(o, rules);
      }
    };
  }

  window.SpielzugRender = { create, HUD };
})();
