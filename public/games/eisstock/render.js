// ===== Eisstock picture: a sheet of ice from above, the house, and stones with their owners' faces =====
// Draws an EisstockSim game onto the shell's 2D canvas: a HUD strip on top, the 960 × 540 sheet below it.
(function () {
  const S = window.EisstockSim, C = S.CONST, W = C.W, H = C.H, HUD = 60;
  const FONT = (px, w) => (w || 'bold') + ' ' + px + 'px system-ui,sans-serif';
  const TAU = Math.PI * 2;
  const colorOf = (id) => (players[id] ? players[id].color : '#888');

  function rrect(o, x, y, w, h, r) { o.beginPath(); o.moveTo(x + r, y); o.arcTo(x + w, y, x + w, y + h, r); o.arcTo(x + w, y + h, x, y + h, r); o.arcTo(x, y + h, x, y, r); o.arcTo(x, y, x + w, y, r); o.closePath(); }

  // the sheet, painted once: ice, scratches, the house, lines, boards, the gutter at the far end
  function paintSheet() {
    const cnv = document.createElement('canvas'); cnv.width = W; cnv.height = H;
    const o = cnv.getContext('2d');
    const g = o.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#d7ecfb'); g.addColorStop(1, '#f1f9ff');
    o.fillStyle = g; o.fillRect(0, 0, W, H);
    for (let i = 0; i < 180; i++) {
      const x = (i * 211) % W, y = (i * 97) % H, l = 20 + (i * 31) % 70, a = ((i * 53) % 100) / 100 * 0.5 - 0.25;
      o.strokeStyle = 'rgba(255,255,255,' + (0.25 + (i % 5) / 10) + ')'; o.lineWidth = 1 + (i % 3) * 0.5;
      o.beginPath(); o.moveTo(x, y); o.lineTo(x + l * Math.cos(a - 1.57), y + l * Math.sin(a - 1.57)); o.stroke();
    }
    const hx = C.HOUSE.x, hy = C.HOUSE.y;
    [[C.RINGS[2], '#2f7fd1'], [C.RINGS[1] + 10, '#f5fbff'], [C.RINGS[1], '#f5fbff'], [C.RINGS[0] + 14, '#f5fbff'], [C.RINGS[0], '#e0453a'], [9, '#f5fbff']].forEach(([r, col]) => { o.beginPath(); o.arc(hx, hy, r, 0, TAU); o.fillStyle = col; o.fill(); });
    o.strokeStyle = 'rgba(30,70,120,.35)'; o.lineWidth = 2;
    [C.RINGS[2], C.RINGS[1], C.RINGS[0]].forEach(r => { o.beginPath(); o.arc(hx, hy, r, 0, TAU); o.stroke(); });
    o.fillStyle = 'rgba(20,50,90,.55)'; o.font = FONT(15); o.textAlign = 'center'; o.textBaseline = 'middle';
    o.fillText('3', hx, hy - 19); o.fillText('2', hx, hy - 52); o.fillStyle = 'rgba(255,255,255,.9)'; o.fillText('1', hx, hy - 96);
    o.strokeStyle = 'rgba(30,70,120,.22)'; o.lineWidth = 2;
    o.beginPath(); o.moveTo(hx, 0); o.lineTo(hx, H); o.moveTo(0, hy); o.lineTo(W, hy); o.stroke();
    o.strokeStyle = 'rgba(224,69,58,.5)'; o.lineWidth = 4; o.beginPath(); o.moveTo(0, C.BASE_Y - 44); o.lineTo(W, C.BASE_Y - 44); o.stroke();
    // boards left, right and at the near end; the far end is open: what slides over it is gone
    o.fillStyle = '#7a5230'; o.fillRect(0, 0, 7, H); o.fillRect(W - 7, 0, 7, H); o.fillRect(0, H - 7, W, 7);
    o.fillStyle = '#a57645'; o.fillRect(0, 0, 3, H); o.fillRect(W - 7, 0, 3, H); o.fillRect(0, H - 7, W, 3);
    const top = o.createLinearGradient(0, 0, 0, 16);
    top.addColorStop(0, 'rgba(10,30,60,.75)'); top.addColorStop(1, 'rgba(10,30,60,0)');
    o.fillStyle = top; o.fillRect(7, 0, W - 14, 16);
    return cnv;
  }

  function stone(o, s, alpha, mark) {
    o.globalAlpha = alpha;
    o.beginPath(); o.arc(s.x + 2, s.y + 4, C.R, 0, TAU); o.fillStyle = 'rgba(20,40,70,.25)'; o.fill();
    o.beginPath(); o.arc(s.x, s.y, C.R, 0, TAU); o.fillStyle = '#7d848f'; o.fill();
    o.beginPath(); o.arc(s.x, s.y, C.R - 2.5, 0, TAU); o.fillStyle = '#a9b0ba'; o.fill();
    o.beginPath(); o.arc(s.x, s.y, C.R - 5, 0, TAU); o.fillStyle = colorOf(s.id); o.fill();
    drawFace(o, s.id, s.x, s.y, C.R - 7.5, false);
    if (mark) { o.beginPath(); o.arc(s.x, s.y, C.R + 3, 0, TAU); o.lineWidth = 4; o.strokeStyle = mark; o.stroke(); }
    o.globalAlpha = 1;
  }

  function create() {
    let sheet = null, clock = 0, overAt = 0, fx = [], scoredAt = 0;

    function hud(o, sim) {
      const st = sim.state, list = st.players.slice().sort((a, b) => a.id - b.id), top = Math.max(1, ...list.map(p => p.pts));
      o.fillStyle = '#10202f'; o.fillRect(0, 0, W, HUD);
      o.textAlign = 'left'; o.textBaseline = 'middle'; o.fillStyle = '#fff'; o.font = FONT(20); o.fillText('🥌 Eisstock', 14, 22);
      o.fillStyle = 'rgba(255,255,255,.55)'; o.font = FONT(13, 'normal'); o.fillText('Kehre ' + st.round + ' von ' + st.rounds, 16, 44);
      const x0 = 150, right = st.phase === 'play' ? 64 : 8, cw = Math.min(150, (W - x0 - right) / Math.max(1, list.length));
      list.forEach((p, i) => {
        const x = x0 + i * cw;
        rrect(o, x, 7, cw - 6, HUD - 14, 10); o.fillStyle = p.pts === top && p.pts > 0 ? 'rgba(255,214,10,.16)' : 'rgba(255,255,255,.07)'; o.fill();
        drawFace(o, p.id, x + 22, HUD / 2, 15);
        o.textAlign = 'left'; o.fillStyle = '#fff'; fitFont(o, shortName(p.id), cw - 84, 13); o.fillText(shortName(p.id), x + 42, HUD / 2 - 9);
        if (st.phase === 'show' && p.gain) { o.font = FONT(13); o.fillStyle = p.gain.pts > 0 ? '#30d158' : 'rgba(255,255,255,.5)'; o.fillText(p.gain.pts > 0 ? '+' + p.gain.pts + (p.gain.near ? ' 👑' : '') : '±0', x + 42, HUD / 2 + 10); }
        else for (let k = 0; k < st.perRound; k++) { o.beginPath(); o.arc(x + 47 + k * 13, HUD / 2 + 10, 4.5, 0, TAU); o.fillStyle = k < p.left ? '#cfe6f7' : 'rgba(255,255,255,.16)'; o.fill(); }
        o.textAlign = 'right'; o.fillStyle = '#ffd60a'; o.font = FONT(21); o.fillText(String(p.pts), x + cw - 13, HUD / 2 + 1);
      });
      if (st.phase === 'play') {
        const s = Math.ceil(st.left / 1000);
        o.textAlign = 'right'; o.fillStyle = s <= 5 ? '#ff6b61' : '#fff'; o.font = FONT(28); o.fillText(String(Math.max(0, s)), W - 14, HUD / 2 + 1);
      }
    }

    function podium(o, sim) {
      const st = sim.state, rank = sim.ranking(), wins = st.winners.map(id => sim.player(id)).filter(Boolean), k = Math.min(1, (clock - overAt) / 500);
      o.fillStyle = 'rgba(8,20,34,' + 0.9 * k + ')'; o.fillRect(0, 0, W, HUD + H);
      o.globalAlpha = k; o.textAlign = 'center'; o.textBaseline = 'middle';
      const gapW = Math.min(170, 600 / Math.max(1, wins.length));
      wins.forEach((p, i) => drawFace(o, p.id, W / 2 + (i - (wins.length - 1) / 2) * gapW, 180, wins.length > 1 ? 50 : 62, '#ffd60a'));
      const title = !wins.length ? '🤷 Niemand hat gepunktet' : wins.length === 1 ? '🏆 ' + nameOf(wins[0].id) + ' gewinnt!' : '🤝 Unentschieden: ' + wins.slice(0, -1).map(p => nameOf(p.id)).join(', ') + ' & ' + nameOf(wins[wins.length - 1].id);
      o.fillStyle = '#ffd60a'; fitFont(o, title, W - 120, 46); o.fillText(title, W / 2, 292);
      if (wins.length) { o.font = FONT(18); o.fillText('🥌 ' + wins[0].pts + (wins[0].pts === 1 ? ' Punkt' : ' Punkte'), W / 2, 334); }
      const rest = rank.filter(p => !wins.includes(p)).slice(0, 7), gap = Math.min(120, (W - 80) / Math.max(1, rest.length));
      rest.forEach((p, i) => {
        const x = W / 2 + (i - (rest.length - 1) / 2) * gap;
        drawFace(o, p.id, x, 410, 28);
        o.fillStyle = '#fff'; o.font = FONT(14); o.fillText(shortName(p.id), x, 454);
        o.fillStyle = '#ffd60a'; o.font = FONT(15); o.fillText('🥌 ' + p.pts, x, 474);
      });
      o.fillStyle = 'rgba(255,255,255,.6)'; o.font = FONT(16, 'normal'); o.fillText('⭐ Host kann am Handy eine Revanche starten', W / 2, HUD + H - 30);
      o.globalAlpha = 1;
    }

    function banner(o, text, y, px, col) {
      o.font = FONT(px); const w = o.measureText(text).width + 44, h = px + 18;
      rrect(o, W / 2 - w / 2, y, w, h, h / 2); o.fillStyle = 'rgba(8,20,34,.8)'; o.fill();
      o.textAlign = 'center'; o.textBaseline = 'middle'; o.fillStyle = col || '#ffd60a'; o.fillText(text, W / 2, y + h / 2 + 1);
    }

    return {
      event(e) {
        if (e.t === 'hit') { const n = Math.min(10, 3 + Math.round(e.v / 80)); for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = 40 + Math.random() * e.v * 0.35; fx.push({ k: 'ice', x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, life: 0.35 + Math.random() * 0.25 }); } }
        else if (e.t === 'out') fx.push({ k: 'text', x: Math.max(40, Math.min(W - 40, e.x)), y: 26, text: '💨 raus', col: colorOf(e.id), age: 0, life: 1.3 });
        else if (e.t === 'flick') fx.push({ k: 'ring', x: e.x, y: e.y, col: colorOf(e.id), age: 0, life: 0.4 });
        else if (e.t === 'score') scoredAt = clock;
        else if (e.t === 'over') overAt = clock;
        else if (e.t === 'deal') fx = [];
      },
      draw(o, sim, dt) {
        const st = sim.state, show = st.phase === 'show' || st.phase === 'over';
        clock += dt * 1000;
        if (!sheet) sheet = paintSheet();
        o.save();
        o.beginPath(); o.rect(0, HUD, W, H); o.clip();
        o.translate(0, HUD);
        o.drawImage(sheet, 0, 0);
        if (show) {   // the rings that count glow
          const k = 0.5 + 0.5 * Math.sin((clock - scoredAt) / 180);
          o.strokeStyle = 'rgba(255,214,10,' + (0.35 + 0.4 * k) + ')'; o.lineWidth = 5; o.beginPath(); o.arc(C.HOUSE.x, C.HOUSE.y, C.RINGS[2] + 3, 0, TAU); o.stroke();
        }
        // everybody's place on the base line: a stone waiting there means "you can push"
        if (st.phase === 'play' || st.phase === 'count') st.players.forEach(p => {
          const x = sim.startX(p.id), col = colorOf(p.id);
          o.beginPath(); o.arc(x, C.BASE_Y, C.R + 5, 0, TAU); o.setLineDash([6, 6]); o.lineWidth = 2.5; o.strokeStyle = col; o.stroke(); o.setLineDash([]);
          if (p.left > 0) stone(o, { x, y: C.BASE_Y, id: p.id }, p.reload > 0 || st.phase === 'count' ? 0.35 : 0.95);
          o.font = FONT(11); o.textAlign = 'center'; o.textBaseline = 'middle'; o.fillStyle = 'rgba(20,50,90,.85)'; o.fillText(shortName(p.id), x, C.BASE_Y + C.R + 13);
        });
        st.stones.forEach(s => { if (!s.out) stone(o, s, show && s.pts === 0 ? 0.45 : 1, show && s.near ? '#ffd60a' : null); });
        if (show) st.stones.forEach(s => {
          if (s.out || !s.pts) return;
          const k = Math.min(1, (clock - scoredAt) / 400), text = '+' + s.pts + (s.near ? ' 👑' : '');
          o.globalAlpha = k; o.font = FONT(20); o.textAlign = 'center'; o.textBaseline = 'middle'; o.lineWidth = 4; o.strokeStyle = 'rgba(8,20,34,.8)';
          o.strokeText(text, s.x, s.y - C.R - 12 - k * 4); o.fillStyle = s.near ? '#ffd60a' : '#fff'; o.fillText(text, s.x, s.y - C.R - 12 - k * 4); o.globalAlpha = 1;
        });
        fx = fx.filter(e => (e.age += dt) < e.life);
        fx.forEach(e => {
          const k = e.age / e.life; o.globalAlpha = 1 - k;
          if (e.k === 'ice') { e.x += e.vx * dt; e.y += e.vy * dt; o.fillStyle = '#fff'; o.fillRect(e.x - 1.5, e.y - 1.5, 3, 3); }
          else if (e.k === 'ring') { o.beginPath(); o.arc(e.x, e.y, C.R + 4 + k * 26, 0, TAU); o.lineWidth = 3; o.strokeStyle = e.col; o.stroke(); }
          else if (e.k === 'text') { o.font = FONT(16); o.textAlign = 'center'; o.textBaseline = 'middle'; o.lineWidth = 3; o.strokeStyle = 'rgba(8,20,34,.8)'; o.strokeText(e.text, e.x, e.y + k * 14); o.fillStyle = e.col; o.fillText(e.text, e.x, e.y + k * 14); }
          o.globalAlpha = 1;
        });

        if (st.phase === 'count') banner(o, '🥌 Kehre ' + st.round + ' von ' + st.rounds + '  ·  gleich geht es los', H / 2 + 60, 28);
        else if (st.phase === 'play' && st.round === 1 && st.left > C.ROUND_MS - 12000) banner(o, '📱 Am Handy nach vorn ziehen und loslassen  ·  Ringe 3 / 2 / 1  ·  am nächsten an der Mitte +' + C.NEAREST, H / 2 + 70, 16, '#fff');
        else if (st.phase === 'play' && st.players.every(p => p.left === 0)) banner(o, 'Alle Steine sind unterwegs …', H / 2 + 70, 16, '#fff');
        else if (st.phase === 'show') banner(o, st.players.some(p => p.gain && p.gain.pts > 0) ? '🥌 Kehre ' + st.round + ' ist gewertet' : '🥌 Kehre ' + st.round + ': kein Stein im Haus', H / 2 + 70, 22);
        o.restore();
        hud(o, sim);
        if (st.phase === 'over') podium(o, sim);
      }
    };
  }

  window.EisstockRender = { create, HUD };
})();
