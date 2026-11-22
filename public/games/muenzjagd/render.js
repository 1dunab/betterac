// ===== Münzjagd picture: the world, the figures (head = selfie), the coin, HUD, countdown and podium =====
// Draws a MuenzjagdSim onto the shell's 2D canvas: a HUD strip on top, the 960 × 544 world below it.
// The level itself (sky, scenery, tiles) is painted once onto a canvas of its own.
(function () {
  const S = window.MuenzjagdSim, C = S.CONST, T = C.T, W = C.W, H = C.H, HUD = 56;
  const FONT = (px, w) => (w || 'bold') + ' ' + px + 'px system-ui,sans-serif';
  const TAU = Math.PI * 2;
  const THEMES = {
    wiese: { sky: ['#4aa8e8', '#bfe8ff'], block: '#8a5a34', blockDark: '#6e4526', top: '#5cc24a', topDark: '#3f9a34', plank: '#c98f4f', plankDark: '#93622f', dust: '#e9dcc0' },
    burg: { sky: ['#2a1f4f', '#d9795a'], block: '#7c7f8f', blockDark: '#5b5e6e', top: '#a3a6b6', topDark: '#8a8d9d', plank: '#9a8f86', plankDark: '#6d635b', dust: '#cfcfd8' },
    wolken: { sky: ['#3d6fd6', '#ffc9a8'], block: '#f4f7ff', blockDark: '#c9d6f2', top: '#ffffff', topDark: '#dfe8fb', plank: '#ffffff', plankDark: '#c9d6f2', dust: '#ffffff' }
  };

  function paintLevel(level) {
    const cnv = document.createElement('canvas'); cnv.width = W; cnv.height = H;
    const o = cnv.getContext('2d'), th = THEMES[level.key] || THEMES.wiese, at = (c, r) => (r < 0 || r >= C.ROWS ? '.' : level.grid[r][(c + C.COLS) % C.COLS]);
    const sky = o.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, th.sky[0]); sky.addColorStop(1, th.sky[1]);
    o.fillStyle = sky; o.fillRect(0, 0, W, H);
    // scenery, far away
    if (level.key === 'wiese') {
      o.fillStyle = 'rgba(255,244,190,.95)'; o.beginPath(); o.arc(790, 92, 44, 0, TAU); o.fill();
      [[150, 110, 1], [470, 70, 0.8], [660, 170, 1.1]].forEach(([x, y, k]) => cloud(o, x, y, k, 'rgba(255,255,255,.85)'));
      hills(o, 420, 46, 0.011, 'rgba(70,160,90,.55)'); hills(o, 470, 30, 0.02, 'rgba(60,140,70,.7)');
    } else if (level.key === 'burg') {
      for (let i = 0; i < 70; i++) { o.fillStyle = 'rgba(255,255,255,' + (0.25 + (i * 37 % 60) / 100) + ')'; o.fillRect((i * 173) % W, (i * 97) % 260, 2, 2); }
      o.fillStyle = 'rgba(255,240,210,.9)'; o.beginPath(); o.arc(160, 100, 36, 0, TAU); o.fill();
      o.fillStyle = 'rgba(30,22,60,.55)';
      [[60, 330, 70, 220], [130, 380, 150, 170], [280, 300, 60, 250], [640, 350, 180, 200], [820, 290, 70, 260]].forEach(([x, y, w, h]) => {
        o.fillRect(x, y, w, h);
        for (let k = 0; k < w; k += 20) o.fillRect(x + k, y - 12, 10, 12);
      });
    } else {
      o.fillStyle = 'rgba(255,235,200,.9)'; o.beginPath(); o.arc(480, 470, 80, 0, TAU); o.fill();
      [[110, 150, 1.5], [380, 90, 1], [700, 130, 1.7], [860, 300, 1.2], [230, 360, 1.4], [560, 420, 1.1]].forEach(([x, y, k]) => cloud(o, x, y, k, 'rgba(255,255,255,.4)'));
    }
    // tiles
    for (let r = 0; r < C.ROWS; r++) for (let c = 0; c < C.COLS; c++) {
      const t = level.grid[r][c], x = c * T, y = r * T;
      if (t === '#') {
        const open = at(c, r - 1) !== '#';
        if (level.key === 'wolken') {
          o.fillStyle = th.blockDark; o.fillRect(x, y + 6, T, T - 6);
          o.fillStyle = th.block; rrect(o, x - 3, y, T + 6, T - 8, 12); o.fill();
        } else {
          o.fillStyle = th.block; o.fillRect(x, y, T, T);
          o.fillStyle = th.blockDark;
          if (level.key === 'burg') { o.fillRect(x, y + 15, T, 2); o.fillRect(x + ((r + c) % 2 ? 8 : 22), y, 2, 15); o.fillRect(x + ((r + c) % 2 ? 22 : 8), y + 17, 2, 15); }
          else { o.fillRect(x + 6, y + 14, 6, 5); o.fillRect(x + 20, y + 22, 7, 4); }
          if (open) { o.fillStyle = th.top; o.fillRect(x, y, T, 8); o.fillStyle = th.topDark; o.fillRect(x, y + 8, T, 3); }
        }
      } else if (t === '=') {
        if (level.key === 'wolken') { o.fillStyle = th.plankDark; rrect(o, x - 2, y + 3, T + 4, 12, 6); o.fill(); o.fillStyle = th.plank; rrect(o, x - 2, y, T + 4, 11, 6); o.fill(); }
        else { o.fillStyle = th.plankDark; o.fillRect(x, y + 7, T, 5); o.fillStyle = th.plank; o.fillRect(x, y, T, 8); o.fillStyle = th.plankDark; o.fillRect(x + T - 1, y, 1, 8); }
      }
    }
    return cnv;
  }
  function cloud(o, x, y, k, col) { o.fillStyle = col; [[0, 0, 26], [28, -10, 32], [60, 0, 24], [30, 8, 30]].forEach(([dx, dy, r]) => { o.beginPath(); o.arc(x + dx * k, y + dy * k, r * k, 0, TAU); o.fill(); }); }
  function hills(o, base, amp, f, col) { o.fillStyle = col; o.beginPath(); o.moveTo(0, H); for (let x = 0; x <= W; x += 8) o.lineTo(x, base - Math.sin(x * f) * amp - Math.sin(x * f * 2.7 + 1) * amp * 0.4); o.lineTo(W, H); o.fill(); }
  function rrect(o, x, y, w, h, r) { o.beginPath(); o.moveTo(x + r, y); o.arcTo(x + w, y, x + w, y + h, r); o.arcTo(x + w, y + h, x, y + h, r); o.arcTo(x, y + h, x, y, r); o.arcTo(x, y, x + w, y, r); o.closePath(); }

  function create() {
    let bg = null, bgFor = null;
    let parts = [], pops = [], springs = {}, shake = 0, goAt = -1e9, wonAt = 0, clock = 0;

    function burst(x, y, n, col, speed, up) {
      for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = speed * (0.4 + Math.random() * 0.6); parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (up || 0), life: 0.5 + Math.random() * 0.3, age: 0, col, r: 2 + Math.random() * 2.5 }); }
      if (parts.length > 400) parts.splice(0, parts.length - 400);
    }

    // one figure, feet at (x, y): little body and feet in the player's colour, the head is the selfie
    function figure(o, p, x, y, leader) {
      const col = players[p.id] ? players[p.id].color : '#888', flat = p.squash > 0;
      const sx = flat ? 1.5 : p.ground ? 1 : p.vy < 0 ? 0.9 : 1.06, sy = flat ? 0.34 : p.ground ? 1 : p.vy < 0 ? 1.1 : 0.95;
      o.save(); o.translate(x, y); o.scale(sx, sy);
      if (p.safe > 0 && Math.floor(clock / 90) % 2) o.globalAlpha = 0.45;
      const swing = p.ground ? Math.sin(p.run / 7) * 5 : 0, tuck = p.ground ? 0 : -3;
      o.fillStyle = '#2a2233';
      rrect(o, -9 + swing, -6 + tuck, 8, 6, 3); o.fill(); rrect(o, 1 - swing, -6 + tuck, 8, 6, 3); o.fill();
      o.fillStyle = col; rrect(o, -9, -19, 18, 15, 6); o.fill();
      if (Faces.has(p.id)) drawFace(o, p.id, 0, -26, 12.5);
      else {
        o.beginPath(); o.arc(0, -26, 12.5, 0, TAU); o.fillStyle = col; o.fill(); o.lineWidth = 2; o.strokeStyle = 'rgba(0,0,0,.35)'; o.stroke();
        for (const s of [-1, 1]) { const ex = s * 4.5 + p.dir * 2.5; o.fillStyle = '#fff'; o.beginPath(); o.arc(ex, -27, 3.6, 0, TAU); o.fill(); o.fillStyle = '#111'; o.beginPath(); o.arc(ex + p.dir * 1.2, -27, 1.8, 0, TAU); o.fill(); }
      }
      o.restore();
      if (flat) { o.font = FONT(13); o.textAlign = 'center'; o.textBaseline = 'middle'; for (let i = 0; i < 3; i++) { const a = clock / 180 + i * 2.1; o.fillText('⭐', x + Math.cos(a) * 16, y - 22 + Math.sin(a) * 5); } }
      const ny = y - (flat ? 30 : 48);
      o.font = FONT(12); o.textAlign = 'center'; o.textBaseline = 'middle';
      const label = (leader ? '👑 ' : '') + shortName(p.id);
      o.lineWidth = 3; o.strokeStyle = 'rgba(0,0,0,.6)'; o.strokeText(label, x, ny); o.fillStyle = '#fff'; o.fillText(label, x, ny);
    }

    function coin(o, k, time) {
      const age = time - k.born, grow = Math.min(1, age / 250), y = k.y + Math.sin(time / 260) * 3;
      const beam = o.createLinearGradient(0, y - 150, 0, y);
      beam.addColorStop(0, 'rgba(255,214,10,0)'); beam.addColorStop(1, 'rgba(255,214,10,.34)');
      o.fillStyle = beam; o.fillRect(k.x - 13, y - 150, 26, 150);
      const w = Math.max(1.5, Math.abs(Math.cos(time / 170)) * C.COIN_R) * grow, r = C.COIN_R * grow;
      o.save(); o.shadowColor = '#ffd60a'; o.shadowBlur = 16;
      o.fillStyle = '#ffd60a'; o.beginPath(); o.ellipse(k.x, y, w, r, 0, 0, TAU); o.fill();
      o.restore();
      o.lineWidth = 2; o.strokeStyle = '#b8860b'; o.beginPath(); o.ellipse(k.x, y, w, r, 0, 0, TAU); o.stroke();
      if (w > 5) { o.fillStyle = '#b8860b'; o.font = FONT(Math.round(r * 1.1)); o.textAlign = 'center'; o.textBaseline = 'middle'; o.save(); o.translate(k.x, y + 1); o.scale(w / r, 1); o.fillText('1', 0, 0); o.restore(); }
    }

    function hud(o, sim) {
      const st = sim.state, list = st.players.slice().sort((a, b) => a.id - b.id), lead = sim.ranking()[0];
      o.fillStyle = '#14121f'; o.fillRect(0, 0, W, HUD);
      o.textAlign = 'left'; o.textBaseline = 'middle'; o.fillStyle = '#fff'; o.font = FONT(20);
      o.fillText('🪙 Münzjagd', 14, 22);
      o.fillStyle = 'rgba(255,255,255,.55)'; o.font = FONT(12, 'normal'); o.fillText(sim.level.label + ' · bis ' + st.target, 16, 43);
      const x0 = 160, cw = Math.min(150, (W - x0 - 8) / Math.max(1, list.length));
      list.forEach((p, i) => {
        const x = x0 + i * cw, col = players[p.id] ? players[p.id].color : '#888', top = lead && p === lead && p.coins > 0;
        rrect(o, x, 6, cw - 6, HUD - 12, 10); o.fillStyle = top ? 'rgba(255,214,10,.16)' : 'rgba(255,255,255,.07)'; o.fill();
        drawFace(o, p.id, x + 22, HUD / 2, 15);
        o.textAlign = 'left'; o.fillStyle = '#fff'; fitFont(o, shortName(p.id), cw - 86, 13); o.fillText(shortName(p.id), x + 42, 19);
        o.fillStyle = 'rgba(255,255,255,.14)'; rrect(o, x + 42, 31, cw - 90, 8, 4); o.fill();
        if (p.coins) { o.fillStyle = col; rrect(o, x + 42, 31, Math.max(8, (cw - 90) * Math.min(1, p.coins / st.target)), 8, 4); o.fill(); }
        o.textAlign = 'right'; o.fillStyle = '#ffd60a'; o.font = FONT(20); o.fillText(String(p.coins), x + cw - 14, HUD / 2 + 1);
      });
    }

    function podium(o, sim) {
      const rank = sim.ranking(), win = sim.player(sim.state.winner) || rank[0], t = Math.min(1, (clock - wonAt) / 500);
      o.fillStyle = 'rgba(10,8,20,' + 0.72 * t + ')'; o.fillRect(0, 0, W, HUD + H);
      if (!win) return;
      o.globalAlpha = t; o.textAlign = 'center'; o.textBaseline = 'middle';
      drawFace(o, win.id, W / 2, 190 - (1 - t) * 30, 62, '#ffd60a');
      o.font = FONT(44); o.fillText('👑', W / 2, 108 - (1 - t) * 30);
      o.fillStyle = '#ffd60a'; fitFont(o, '🏆 ' + nameOf(win.id) + ' gewinnt!', W - 120, 46); o.fillText('🏆 ' + nameOf(win.id) + ' gewinnt!', W / 2, 300);
      const rest = rank.filter(p => p !== win).slice(0, 7), gap = Math.min(120, (W - 80) / Math.max(1, rest.length));
      rest.forEach((p, i) => {
        const x = W / 2 + (i - (rest.length - 1) / 2) * gap;
        drawFace(o, p.id, x, 400, 28);
        o.fillStyle = '#fff'; o.font = FONT(14); o.fillText(shortName(p.id), x, 444);
        o.fillStyle = '#ffd60a'; o.font = FONT(15); o.fillText('🪙 ' + p.coins, x, 464);
      });
      o.fillStyle = '#ffd60a'; o.font = FONT(18); o.fillText('🪙 ' + win.coins + (win.stomps ? '  ·  🥾 ' + win.stomps + (win.stomps === 1 ? ' Kopfsprung' : ' Kopfsprünge') : ''), W / 2, 340);
      o.fillStyle = 'rgba(255,255,255,.6)'; o.font = FONT(16, 'normal'); o.fillText('⭐ Host kann am Handy eine Revanche starten', W / 2, HUD + H - 34);
      o.globalAlpha = 1;
    }

    return {
      // what the simulation reports: dust, sparks, a shake
      event(e, sim) {
        const p = e.id !== undefined ? sim.player(e.id) : null, th = THEMES[sim.level.key] || THEMES.wiese;
        if (e.t === 'jump' && p) burst(p.x, p.y, 4, th.dust, 60, 0);
        else if (e.t === 'land' && p) burst(p.x, p.y, 6, th.dust, 80, 20);
        else if (e.t === 'spring' && p) { springs[Math.floor(p.x / T) + ',' + Math.floor((p.y - 1) / T)] = clock; burst(p.x, p.y, 8, '#ff9f0a', 120, 60); }
        else if (e.t === 'stomp' && p) { burst(p.x, p.y - C.PH, 14, '#fff', 190, 40); shake = 9; }
        else if (e.t === 'coin') { burst(e.x, e.y, 20, '#ffd60a', 230, 60); pops.push({ x: e.x, y: e.y, age: 0, text: '+1', col: p && players[p.id] ? players[p.id].color : '#ffd60a' }); }
        else if (e.t === 'newcoin') burst(e.x, e.y, 10, '#fff7c2', 110, 0);
        else if (e.t === 'go') goAt = clock;
        else if (e.t === 'win') { wonAt = clock; for (let i = 0; i < 5; i++) burst(120 + i * 180, 120 + (i % 2) * 90, 26, ['#ffd60a', '#ff2d55', '#30d158', '#0a84ff', '#bf5af2'][i], 280, 80); }
      },
      draw(o, sim, dt) {
        const st = sim.state, level = sim.level;
        clock += dt * 1000;
        if (bgFor !== level.key) { bg = paintLevel(level); bgFor = level.key; }
        o.save();
        o.beginPath(); o.rect(0, HUD, W, H); o.clip();
        o.translate(shake ? (Math.random() - 0.5) * shake : 0, HUD + (shake ? (Math.random() - 0.5) * shake : 0));
        shake = Math.max(0, shake - dt * 30);
        o.drawImage(bg, 0, 0);
        // springs: squeezed for a moment after they threw somebody
        level.grid.forEach((row, r) => row.forEach((t, c) => {
          if (t !== '^') return;
          const k = Math.min(1, (clock - (springs[c + ',' + r] || -1e9)) / 260), hgt = 8 + 10 * k, x = c * T + T / 2, y = (r + 1) * T;
          o.strokeStyle = '#c9c9d6'; o.lineWidth = 3; o.beginPath();
          for (let i = 0; i <= 4; i++) o.lineTo(x + (i % 2 ? 8 : -8), y - hgt * i / 4);
          o.stroke();
          o.fillStyle = '#ff9f0a'; rrect(o, x - 13, y - hgt - 6, 26, 7, 3); o.fill();
        }));
        st.coins.forEach(k => coin(o, k, st.time));
        const lead = sim.ranking()[0];
        // behind the others: who lies flat. Near an edge a figure shows on both sides
        st.players.slice().sort((a, b) => (b.squash > 0) - (a.squash > 0)).forEach(p => {
          const top = !!lead && p === lead && p.coins > 0 && st.players.length > 1;
          figure(o, p, p.x, p.y, top);
          if (p.x < 40) figure(o, p, p.x + W, p.y, top); else if (p.x > W - 40) figure(o, p, p.x - W, p.y, top);
        });
        parts = parts.filter(q => (q.age += dt) < q.life);
        parts.forEach(q => { q.vy += 500 * dt; q.x += q.vx * dt; q.y += q.vy * dt; o.globalAlpha = 1 - q.age / q.life; o.fillStyle = q.col; o.beginPath(); o.arc(q.x, q.y, q.r, 0, TAU); o.fill(); });
        o.globalAlpha = 1;
        pops = pops.filter(q => (q.age += dt) < 0.9);
        pops.forEach(q => { o.globalAlpha = 1 - q.age / 0.9; o.font = FONT(24); o.textAlign = 'center'; o.textBaseline = 'middle'; o.lineWidth = 4; o.strokeStyle = 'rgba(0,0,0,.6)'; o.strokeText(q.text, q.x, q.y - 20 - q.age * 50); o.fillStyle = q.col; o.fillText(q.text, q.x, q.y - 20 - q.age * 50); });
        o.globalAlpha = 1;
        o.restore();

        hud(o, sim);
        o.textAlign = 'center'; o.textBaseline = 'middle';
        if (st.phase === 'count') {
          const n = Math.ceil(st.count / 1000), f = 1 - (st.count / 1000 - (n - 1));
          o.fillStyle = 'rgba(10,8,20,.35)'; o.fillRect(0, HUD, W, H);
          o.fillStyle = '#fff'; o.font = FONT(Math.round(150 - f * 50)); o.fillText(String(n), W / 2, HUD + H / 2 - 20);
          o.font = FONT(24); o.fillText('Schnappt euch die Münze! Wer zuerst ' + st.target + ' hat, gewinnt.', W / 2, HUD + H / 2 + 90);
        } else if (clock - goAt < 700) {
          o.globalAlpha = 1 - (clock - goAt) / 700; o.fillStyle = '#ffd60a'; o.font = FONT(120); o.fillText('LOS!', W / 2, HUD + H / 2 - 20); o.globalAlpha = 1;
        }
        if (st.phase === 'over') podium(o, sim);
      }
    };
  }

  window.MuenzjagdRender = { create, HUD, THEMES };
})();
