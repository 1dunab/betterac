// ===== Maskenball picture: a ballroom, five show cases, and a crowd in which everybody looks the same =====
// Draws a MaskenballSim game onto the shell's 2D canvas: a HUD strip on top, the 960 × 540 hall below it.
// Guests and hidden players are drawn by the very same code. Only a player whose mask came off shows a face.
(function () {
  const S = window.MaskenballSim, C = S.CONST, W = C.W, H = C.H, HUD = 60;
  const GEMS = ['#ff453a', '#30d158', '#0a84ff', '#ffd60a', '#bf5af2'];
  const FONT = (px, w) => (w || 'bold') + ' ' + px + 'px system-ui,sans-serif';
  const TAU = Math.PI * 2;
  const colorOf = (id) => (players[id] ? players[id].color : '#888');

  function rrect(o, x, y, w, h, r) { o.beginPath(); o.moveTo(x + r, y); o.arcTo(x + w, y, x + w, y + h, r); o.arcTo(x + w, y + h, x, y + h, r); o.arcTo(x, y + h, x, y, r); o.arcTo(x, y, x + w, y, r); o.closePath(); }

  // the hall, painted once: marble tiles, a wall with golden trim, a carpet, pools of chandelier light
  function paintHall() {
    const cnv = document.createElement('canvas'); cnv.width = W; cnv.height = H;
    const o = cnv.getContext('2d'), T = 48;
    for (let y = 0; y < H; y += T) for (let x = 0; x < W; x += T) { o.fillStyle = ((x + y) / T) % 2 ? '#e9dcc6' : '#d6c3a5'; o.fillRect(x, y, T, T); }
    o.fillStyle = 'rgba(120,20,40,.5)'; rrect(o, W / 2 - 250, H / 2 - 120, 500, 250, 125); o.fill();
    o.strokeStyle = 'rgba(201,162,39,.8)'; o.lineWidth = 4; rrect(o, W / 2 - 238, H / 2 - 108, 476, 226, 113); o.stroke();
    [[200, 150], [760, 150], [480, 300], [200, 430], [760, 430]].forEach(([x, y]) => {
      const g = o.createRadialGradient(x, y, 10, x, y, 190);
      g.addColorStop(0, 'rgba(255,240,200,.32)'); g.addColorStop(1, 'rgba(255,240,200,0)');
      o.fillStyle = g; o.fillRect(x - 190, y - 190, 380, 380);
    });
    const v = o.createRadialGradient(W / 2, H / 2, 260, W / 2, H / 2, 640);
    v.addColorStop(0, 'rgba(30,10,30,0)'); v.addColorStop(1, 'rgba(30,10,30,.55)');
    o.fillStyle = v; o.fillRect(0, 0, W, H);
    // walls
    o.fillStyle = '#5a1730'; o.fillRect(0, 0, W, 14); o.fillRect(0, 0, 10, H); o.fillRect(W - 10, 0, 10, H); o.fillRect(0, H - 8, W, 8);
    o.fillStyle = '#c9a227'; o.fillRect(0, 14, W, 3); o.fillRect(10, 14, 3, H - 22); o.fillRect(W - 13, 14, 3, H - 22); o.fillRect(10, H - 11, W - 20, 3);
    return cnv;
  }

  // one masked guest, feet at (x, y). Everybody in the hall is drawn by this, players included
  function guest(o, x, y, face, bob) {
    y -= bob;
    o.fillStyle = '#40305f';
    o.beginPath(); o.moveTo(x - 7, y - 30); o.quadraticCurveTo(x - 15, y - 12, x - 13, y - 1); o.lineTo(x + 13, y - 1); o.quadraticCurveTo(x + 15, y - 12, x + 7, y - 30); o.closePath(); o.fill();
    o.strokeStyle = '#c9a227'; o.lineWidth = 2; o.beginPath(); o.moveTo(x - 13, y - 2); o.lineTo(x + 13, y - 2); o.stroke();
    o.fillStyle = '#5b4687'; o.beginPath(); o.moveTo(x - 2 * face, y - 30); o.lineTo(x + 5 * face, y - 30); o.lineTo(x + 8 * face, y - 3); o.lineTo(x + 1 * face, y - 3); o.closePath(); o.fill();
    o.beginPath(); o.arc(x, y - 36, 8.5, 0, TAU); o.fillStyle = '#f0d2b6'; o.fill();
    rrect(o, x - 9, y - 40.5, 18, 7, 3.5); o.fillStyle = '#fff'; o.fill();
    o.fillStyle = '#1d1630'; o.beginPath(); o.arc(x - 3.5 + face, y - 37, 1.5, 0, TAU); o.arc(x + 3.5 + face, y - 37, 1.5, 0, TAU); o.fill();
    o.beginPath(); o.moveTo(x - 12, y - 42); o.lineTo(x + 12, y - 42); o.lineTo(x, y - 52); o.closePath(); o.fill();
    o.strokeStyle = '#c9a227'; o.lineWidth = 2; o.beginPath(); o.moveTo(x - 4 * face, y - 45); o.quadraticCurveTo(x - 12 * face, y - 54, x - 15 * face, y - 49); o.stroke();
  }
  // the body without the masked head: for somebody whose mask is off
  function cloak(o, x, y) {
    o.fillStyle = '#40305f';
    o.beginPath(); o.moveTo(x - 7, y - 30); o.quadraticCurveTo(x - 15, y - 12, x - 13, y - 1); o.lineTo(x + 13, y - 1); o.quadraticCurveTo(x + 15, y - 12, x + 7, y - 30); o.closePath(); o.fill();
    o.strokeStyle = '#c9a227'; o.lineWidth = 2; o.beginPath(); o.moveTo(x - 13, y - 2); o.lineTo(x + 13, y - 2); o.stroke();
  }
  function label(o, text, x, y, col) {
    o.font = FONT(12); o.textAlign = 'center'; o.textBaseline = 'middle';
    o.lineWidth = 3; o.strokeStyle = 'rgba(0,0,0,.65)'; o.strokeText(text, x, y); o.fillStyle = col || '#fff'; o.fillText(text, x, y);
  }

  function showCase(o, c, i, glow) {
    o.fillStyle = 'rgba(0,0,0,.25)'; o.beginPath(); o.ellipse(c.x, c.y + 8, 22, 8, 0, 0, TAU); o.fill();
    o.fillStyle = '#7b5a3a'; rrect(o, c.x - 15, c.y - 10, 30, 18, 4); o.fill();
    o.fillStyle = '#9a744c'; o.beginPath(); o.ellipse(c.x, c.y - 10, 15, 5, 0, 0, TAU); o.fill();
    o.save();
    o.shadowColor = GEMS[i]; o.shadowBlur = 10 + glow * 26;
    o.fillStyle = GEMS[i];
    o.beginPath(); o.moveTo(c.x, c.y - 34); o.lineTo(c.x + 9, c.y - 24); o.lineTo(c.x, c.y - 13); o.lineTo(c.x - 9, c.y - 24); o.closePath(); o.fill();
    o.restore();
    o.fillStyle = 'rgba(255,255,255,.6)'; o.beginPath(); o.moveTo(c.x, c.y - 34); o.lineTo(c.x + 4, c.y - 24); o.lineTo(c.x - 5, c.y - 24); o.closePath(); o.fill();
    o.strokeStyle = 'rgba(255,255,255,.45)'; o.lineWidth = 2; o.beginPath(); o.arc(c.x, c.y - 22, 15, Math.PI, 0); o.lineTo(c.x + 15, c.y - 11); o.moveTo(c.x - 15, c.y - 22); o.lineTo(c.x - 15, c.y - 11); o.stroke();
  }

  function create() {
    let hall = null, clock = 0, overAt = 0, fx = [], glow = [0, 0, 0, 0, 0];

    function hud(o, sim) {
      const st = sim.state, list = st.players.slice().sort((a, b) => a.id - b.id);
      o.fillStyle = '#1c1024'; o.fillRect(0, 0, W, HUD);
      o.textAlign = 'left'; o.textBaseline = 'middle'; o.fillStyle = '#fff'; o.font = FONT(20); o.fillText('🎭 Maskenball', 14, 22);
      o.fillStyle = 'rgba(255,255,255,.55)'; o.font = FONT(13, 'normal');
      o.fillText('Runde ' + st.round + ' · ' + st.target + (st.target === 1 ? ' Sieg' : ' Siege') + ' gewinnen', 16, 44);
      const x0 = 212, right = st.phase === 'play' ? 70 : 8, cw = Math.min(150, (W - x0 - right) / Math.max(1, list.length));
      list.forEach((p, i) => {
        const x = x0 + i * cw, lead = p.wins > 0 && p.wins === Math.max(...list.map(k => k.wins));
        rrect(o, x, 7, cw - 6, HUD - 14, 10); o.fillStyle = lead ? 'rgba(255,214,10,.16)' : 'rgba(255,255,255,.07)'; o.fill();
        drawFace(o, p.id, x + 22, HUD / 2, 15);
        o.textAlign = 'left'; o.fillStyle = '#fff'; fitFont(o, shortName(p.id), cw - 66, 13); o.fillText(shortName(p.id), x + 42, HUD / 2 - 9);
        o.font = FONT(12); o.fillStyle = '#ffd60a'; o.fillText('★ ' + p.wins, x + 42, HUD / 2 + 10);
        o.fillStyle = '#9fe0ff'; o.fillText('💎 ' + p.n, x + 42 + 36, HUD / 2 + 10);
        const mark = p.waiting ? '⏳' : p.out ? '💀' : p.exposed ? '😳' : '';
        if (mark) { o.font = FONT(15); o.textAlign = 'right'; o.fillText(mark, x + cw - 10, HUD / 2 - 9); }
      });
      if (st.phase === 'play') {
        const s = Math.ceil(st.left / 1000);
        o.textAlign = 'right'; o.fillStyle = s <= 10 ? '#ff6b61' : '#fff'; o.font = FONT(28); o.fillText(String(s), W - 16, HUD / 2 + 1);
      }
    }

    function podium(o, sim) {
      const st = sim.state, rank = sim.ranking(), wins = st.winners.map(id => sim.player(id)).filter(Boolean), k = Math.min(1, (clock - overAt) / 500);
      o.fillStyle = 'rgba(16,8,22,' + 0.9 * k + ')'; o.fillRect(0, 0, W, HUD + H);
      o.globalAlpha = k; o.textAlign = 'center'; o.textBaseline = 'middle';
      const gapW = Math.min(170, 600 / Math.max(1, wins.length));
      wins.forEach((p, i) => drawFace(o, p.id, W / 2 + (i - (wins.length - 1) / 2) * gapW, 180, wins.length > 1 ? 50 : 62, '#ffd60a'));
      const title = !wins.length ? '🤷 Niemand gewinnt' : wins.length === 1 ? '🏆 ' + nameOf(wins[0].id) + ' gewinnt den Ball!' : '🤝 Unentschieden: ' + wins.slice(0, -1).map(p => nameOf(p.id)).join(', ') + ' & ' + nameOf(wins[wins.length - 1].id);
      o.fillStyle = '#ffd60a'; fitFont(o, title, W - 120, 46); o.fillText(title, W / 2, 292);
      const rest = rank.filter(p => !wins.includes(p)).slice(0, 7), gap = Math.min(120, (W - 80) / Math.max(1, rest.length));
      rest.forEach((p, i) => {
        const x = W / 2 + (i - (rest.length - 1) / 2) * gap;
        drawFace(o, p.id, x, 400, 28);
        o.fillStyle = '#fff'; o.font = FONT(14); o.fillText(shortName(p.id), x, 444);
        o.fillStyle = '#ffd60a'; o.font = FONT(15); o.fillText('★ ' + p.wins, x, 464);
      });
      o.fillStyle = 'rgba(255,255,255,.6)'; o.font = FONT(16, 'normal'); o.fillText('⭐ Host kann am Handy eine Revanche starten', W / 2, HUD + H - 30);
      o.globalAlpha = 1;
    }

    // slim, so that it hides as little of the hall as possible
    function banner(o, text, y, px, col) {
      o.font = FONT(px); const w = o.measureText(text).width + 44, h = px + 18;
      rrect(o, W / 2 - w / 2, y, w, h, h / 2); o.fillStyle = 'rgba(16,8,22,.8)'; o.fill();
      o.textAlign = 'center'; o.textBaseline = 'middle'; o.fillStyle = col || '#ffd60a'; o.fillText(text, W / 2, y + h / 2 + 1);
    }

    return {
      GEMS,
      event(e) {
        if (e.t === 'ding') { glow[e.c] = 1; fx.push({ k: 'ring', x: e.x, y: e.y - 20, col: GEMS[e.c], age: 0, life: 0.8 }); }
        else if (e.t === 'strike') fx.push({ k: 'slash', x: e.x, y: e.y - 24, tx: e.tx === undefined ? e.x : e.tx, ty: (e.ty === undefined ? e.y : e.ty) - 30, hit: e.hit, age: 0, life: 0.45 });
        else if (e.t === 'exposed') fx.push({ k: 'pop', id: e.id, text: '😳', age: 0, life: 1.4 });
        else if (e.t === 'out') fx.push({ k: 'pop', id: e.id, text: '🎭💥', age: 0, life: 1.4 });
        else if (e.t === 'over') overAt = clock;
        else if (e.t === 'deal') { fx = []; glow = [0, 0, 0, 0, 0]; }
      },
      draw(o, sim, dt) {
        const st = sim.state, reveal = st.phase === 'show' || st.phase === 'over';
        clock += dt * 1000;
        if (!hall) hall = paintHall();
        o.save();
        o.beginPath(); o.rect(0, HUD, W, H); o.clip();
        o.translate(0, HUD);
        o.drawImage(hall, 0, 0);
        glow = glow.map(g => Math.max(0, g - dt * 1.6));

        // everything that stands in the hall, back to front
        const things = st.cases.map((c, i) => ({ y: c.y + 8, draw: () => showCase(o, c, i, glow[i]) }));
        st.figs.forEach((f, i) => {
          const p = f.pid ? sim.player(f.pid) : null, open = p && (p.exposed || p.out || reveal), moving = Math.hypot(f.vx, f.vy) > 5;
          const bob = moving && f.st === 'ok' ? Math.abs(Math.sin(clock / 115 + i * 1.7)) * 2.2 : 0;
          things.push({ y: f.y, draw: () => {
            o.fillStyle = 'rgba(0,0,0,.28)'; o.beginPath(); o.ellipse(f.x, f.y + 1, f.st === 'down' ? 20 : 13, 5, 0, 0, TAU); o.fill();
            if (f.st === 'down') {
              o.save(); o.translate(f.x, f.y); o.rotate(f.face * 1.45); o.globalAlpha = 0.9;
              if (open) { cloak(o, 0, 0); drawFace(o, p.id, 0, -36, 11); } else guest(o, 0, 0, f.face, 0);
              o.restore();
              if (open) label(o, '💀 ' + shortName(p.id), f.x, f.y - 26, colorOf(p.id));
            } else if (open) {
              const fr = reveal ? 16 : 12;   // at the end of a round the faces are the show
              cloak(o, f.x, f.y - bob); drawFace(o, p.id, f.x, f.y - 33 - fr / 3 - bob, fr);
              label(o, shortName(p.id), f.x, f.y - 46 - fr - bob, colorOf(p.id));
            } else guest(o, f.x, f.y, f.face, bob);
          } });
        });
        things.sort((a, b) => a.y - b.y).forEach(t => t.draw());

        // who is out (or waits for the next round) points a spotlight
        if (st.phase === 'play') st.players.forEach(p => {
          if (!p.out && !p.waiting) return;
          const col = colorOf(p.id);
          o.beginPath(); o.arc(p.spot.x, p.spot.y - 18, 44, 0, TAU);
          o.globalAlpha = 0.16; o.fillStyle = col; o.fill();
          o.globalAlpha = 0.9; o.lineWidth = 3; o.strokeStyle = col; o.setLineDash([10, 8]); o.lineDashOffset = -clock / 30; o.stroke(); o.setLineDash([]);
          o.globalAlpha = 1; label(o, '🔦 ' + shortName(p.id), p.spot.x, p.spot.y + 36, col);
        });

        fx = fx.filter(e => (e.age += dt) < e.life);
        fx.forEach(e => {
          const k = e.age / e.life;
          if (e.k === 'ring') { o.globalAlpha = 1 - k; o.lineWidth = 4; o.strokeStyle = e.col; o.beginPath(); o.arc(e.x, e.y, 14 + k * 46, 0, TAU); o.stroke(); o.font = FONT(18); o.textAlign = 'center'; o.fillStyle = '#fff'; o.fillText('✨', e.x, e.y - 22 - k * 20); }
          else if (e.k === 'slash') {
            o.globalAlpha = 1 - k; o.lineCap = 'round'; o.strokeStyle = '#fff'; o.lineWidth = 5;
            const mx = (e.x + e.tx) / 2, my = (e.y + e.ty) / 2 - 16;
            o.beginPath(); o.moveTo(e.x, e.y); o.quadraticCurveTo(mx, my, e.x + (e.tx - e.x) * Math.min(1, k * 2.5), e.y + (e.ty - e.y) * Math.min(1, k * 2.5)); o.stroke();
            if (e.hit === 'none') { o.beginPath(); o.arc(e.x, e.y, 10 + k * 26, -2.2, -0.9); o.stroke(); }
          } else if (e.k === 'pop') {
            const p = sim.player(e.id), f = p && st.figs[p.fig];
            if (f) { o.globalAlpha = 1 - k * k; o.font = FONT(26); o.textAlign = 'center'; o.textBaseline = 'middle'; o.fillText(e.text, f.x, f.y - 76 - k * 22); }
          }
          o.globalAlpha = 1;
        });

        if (st.phase === 'count') {
          o.fillStyle = 'rgba(16,8,22,.3)'; o.fillRect(0, 0, W, H);
          banner(o, '📱 Schau aufs Handy: Welche Figur bist du?  ·  ' + Math.ceil(st.left / 1000), 4, 24);
          if (st.round === 1) banner(o, '💎 Hol dir aus allen 5 Vitrinen ein Juwel  ·  🎭 Maske ab: Spieler raus, harmloser Gast: du bist enttarnt', H - 38, 15, '#fff');
        } else if (st.phase === 'show') {
          const names = st.roundWinners.map(nameOf).join(' & ');
          banner(o, st.reason === 'gems' ? '💎 ' + names + ' hat alle Juwelen! Die Runde ist entschieden.' : st.reason === 'last' ? '🎭 Nur ' + names + ' ist noch übrig und holt die Runde!'
            : st.reason === 'time' ? (names ? '⏰ Zeit um: ' + names + ' hat die meisten Juwelen' : '⏰ Zeit um: Gleichstand, niemand bekommt die Runde') : '🤷 Niemand ist mehr übrig', 4, 24);
        }
        o.restore();
        hud(o, sim);
        if (st.phase === 'over') podium(o, sim);
      }
    };
  }

  window.MaskenballRender = { create, HUD, GEMS };
})();
