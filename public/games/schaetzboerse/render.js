// ===== Schätzbörse picture: the question, the guesses as cards, and a pointer that runs to the truth =====
// Draws a SchaetzRules game onto the shell's 2D canvas (960 × 600). While everybody guesses, cards lie face
// down; while everybody bets they lie open, sorted; in the reveal the chips land, a pointer runs along the
// row counting up and stops where the truth lies, and the closest card lights up.
(function () {
  const R = window.SchaetzRules, C = R.CONST, W = 960, H = 600, HUD = 56;
  const T_CHIPS = 900, T_STOP = 4800;      // reveal: until here the chips land / the pointer runs
  const CARD_Y = 214, CARD_H = 196, GAP = 12;
  const FONT = (px, w) => (w || 'bold') + ' ' + px + 'px system-ui,sans-serif';
  const TAU = Math.PI * 2;
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const house = (id) => R.HOUSE.find(h => h.id === id);
  const who = (id) => (house(id) ? house(id).name : shortName(id));

  function rrect(o, x, y, w, h, r) { o.beginPath(); o.moveTo(x + r, y); o.arcTo(x + w, y, x + w, y + h, r); o.arcTo(x + w, y + h, x, y + h, r); o.arcTo(x, y + h, x, y, r); o.arcTo(x, y, x + w, y, r); o.closePath(); }
  function wrap(o, text, maxW) {
    const lines = []; let cur = '';
    text.split(' ').forEach(w => { const t = cur ? cur + ' ' + w : w; if (cur && o.measureText(t).width > maxW) { lines.push(cur); cur = w; } else cur = t; });
    if (cur) lines.push(cur);
    return lines;
  }
  // a player's selfie, or the house animal
  function face(o, id, x, y, r, ring) {
    const h = house(id);
    if (!h) { drawFace(o, id, x, y, r, ring); return; }
    o.beginPath(); o.arc(x, y, r, 0, TAU); o.fillStyle = '#2b3558'; o.fill(); o.lineWidth = Math.max(2, r / 8); o.strokeStyle = ring || '#7d8bc4'; o.stroke();
    o.font = FONT(Math.round(r * 1.15)); o.textAlign = 'center'; o.textBaseline = 'middle'; o.fillStyle = '#fff'; o.fillText(h.icon, x, y + r * 0.08);
  }

  // where n cards lie in a row: their width and their centres
  function row(n) {
    const cw = Math.min(170, (W - 60 - (n - 1) * GAP) / Math.max(1, n)), total = n * cw + (n - 1) * GAP, x0 = (W - total) / 2;
    return { cw, step: cw + GAP, xs: Array.from({ length: n }, (v, i) => x0 + cw / 2 + i * (cw + GAP)) };
  }
  // the pointer's way: (x, value) pairs from left to right, and the x where the truth lies
  function track(cards, lay, a) {
    const n = cards.length;
    if (!n) return null;
    const lo = Math.min(a, cards[0].v), hi = Math.max(a, cards[n - 1].v), pad = Math.max(1, (hi - lo) * 0.25, a * 0.1);
    const pts = [[lay.xs[0] - lay.step * 0.95, Math.max(0, lo - pad)]];
    if (a < cards[0].v) pts.push([Math.max(26, lay.xs[0] - lay.step * 0.55), a]);
    cards.forEach((c, i) => pts.push([lay.xs[i], c.v]));
    if (a > cards[n - 1].v) pts.push([Math.min(W - 26, lay.xs[n - 1] + lay.step * 0.55), a]);
    let tx = pts[pts.length - 1][0];
    for (let i = 1; i < pts.length; i++) if (a <= pts[i][1]) {
      const p = pts[i - 1], q = pts[i];
      tx = q[1] > p[1] ? p[0] + (q[0] - p[0]) * (a - p[1]) / (q[1] - p[1]) : q[0];
      break;
    }
    return { pts, x0: pts[0][0], tx };
  }
  function valueAt(tr, x) {
    const pts = tr.pts;
    for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) {
      const p = pts[i - 1], q = pts[i];
      return q[0] > p[0] ? p[1] + (q[1] - p[1]) * (x - p[0]) / (q[0] - p[0]) : q[1];
    }
    return pts[pts.length - 1][1];
  }

  function paintBack() {
    const cnv = document.createElement('canvas'); cnv.width = W; cnv.height = H;
    const o = cnv.getContext('2d');
    const g = o.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#16224a'); g.addColorStop(1, '#0a0f24');
    o.fillStyle = g; o.fillRect(0, 0, W, H);
    o.strokeStyle = 'rgba(255,255,255,.035)'; o.lineWidth = 1;
    for (let x = 0; x <= W; x += 48) { o.beginPath(); o.moveTo(x, HUD); o.lineTo(x, H); o.stroke(); }
    for (let y = HUD; y <= H; y += 48) { o.beginPath(); o.moveTo(0, y); o.lineTo(W, y); o.stroke(); }
    // a share price wandering upwards
    o.beginPath(); let y = 470;
    for (let x = -10, i = 0; x <= W + 20; x += 24, i++) { y += ((i * 37) % 11 - 5.6) * 6; y = Math.max(140, Math.min(520, y)); if (i) o.lineTo(x, y); else o.moveTo(x, y); }
    o.strokeStyle = 'rgba(48,209,88,.13)'; o.lineWidth = 3; o.lineJoin = 'round'; o.stroke();
    return cnv;
  }

  function create() {
    let clock = 0, back = null, overAt = 0;
    const year = (st) => !!(st.q && st.q.k === 'jahr');
    const num = (st, v) => R.fmt(v, year(st));

    function hud(o, st) {
      o.fillStyle = '#0d1430'; o.fillRect(0, 0, W, HUD);
      o.textAlign = 'left'; o.textBaseline = 'middle'; o.fillStyle = '#fff'; o.font = FONT(20); o.fillText('💰 Schätzbörse', 14, 21);
      o.fillStyle = 'rgba(255,255,255,.55)'; o.font = FONT(13, 'normal'); o.fillText('Frage ' + (st.n + 1) + ' von ' + st.total, 16, 43);
      if (st.final) { rrect(o, 196, 14, 150, 28, 14); o.fillStyle = '#ffd60a'; o.fill(); o.fillStyle = '#3a2c00'; o.font = FONT(15); o.textAlign = 'center'; o.fillText('FINALE · alles ×2', 271, 29); }
      if (st.phase === 'guess' || st.phase === 'bet') {
        const s = Math.ceil(st.left / 1000), k = clamp01(st.left / st.ms);
        o.textAlign = 'right'; o.fillStyle = s <= 5 ? '#ff6b61' : '#fff'; o.font = FONT(30); o.fillText(String(s), W - 18, HUD / 2 + 1);
        o.fillStyle = 'rgba(255,255,255,.1)'; o.fillRect(0, HUD, W, 5);
        o.fillStyle = s <= 5 ? '#ff453a' : '#ffd60a'; o.fillRect(0, HUD, W * k, 5);
      }
    }

    function question(o, st) {
      rrect(o, 30, 68, W - 60, 106, 16); o.fillStyle = 'rgba(255,255,255,.07)'; o.fill();
      let lines = [], px = 34;
      for (; px >= 20; px -= 4) { o.font = FONT(px); lines = wrap(o, st.q.q, W - 110); if (lines.length <= (px > 26 ? 2 : 3)) break; }
      o.fillStyle = '#fff'; o.textAlign = 'center'; o.textBaseline = 'middle';
      const lh = px * 1.2, y0 = 121 - (lines.length - 1) * lh / 2;
      lines.forEach((l, i) => o.fillText(l, W / 2, y0 + i * lh));
    }

    // a card lying face down: somebody has guessed
    function cardBack(o, x, y, w, h, id) {
      rrect(o, x - w / 2, y, w, h, 12); o.fillStyle = '#243a7a'; o.fill(); o.lineWidth = 3; o.strokeStyle = '#ffd60a'; o.stroke();
      o.fillStyle = 'rgba(255,214,10,.9)'; o.font = FONT(Math.min(64, w * 0.6)); o.textAlign = 'center'; o.textBaseline = 'middle'; o.fillText('?', x, y + h / 2 - 12);
      face(o, id, x, y + h - 4, 20);
      o.fillStyle = '#fff'; o.font = FONT(13); o.fillText(who(id), x, y + h + 30);
    }

    function card(o, st, c, x, w, state) {   // state: 'open' | 'win' | 'lose'
      const lift = state === 'win' ? -8 : 0, y = CARD_Y + lift;
      o.save();
      if (state === 'lose') o.globalAlpha = 0.5;
      if (state === 'win') { o.shadowColor = '#ffd60a'; o.shadowBlur = 30; }
      rrect(o, x - w / 2, y, w, CARD_H, 12); o.fillStyle = '#fdf9ec'; o.fill();
      o.shadowBlur = 0;
      o.lineWidth = state === 'win' ? 5 : 2; o.strokeStyle = state === 'win' ? '#ffd60a' : 'rgba(0,0,0,.25)'; o.stroke();
      // what a chip on this card pays
      rrect(o, x - 24, y + 10, 48, 24, 12); o.fillStyle = '#1b2a5c'; o.fill();
      o.fillStyle = '#ffd60a'; o.font = FONT(15); o.textAlign = 'center'; o.textBaseline = 'middle'; o.fillText('×' + c.odds, x, y + 23);
      const text = num(st, c.v);
      o.fillStyle = '#14183a'; fitFont(o, text, w - 14, 40); o.fillText(text, x, y + 70);
      if (st.q.u) { o.fillStyle = 'rgba(20,24,58,.6)'; fitFont(o, st.q.u, w - 12, 14); o.fillText(st.q.u, x, y + 98); }
      // whose guess it is
      const own = c.owners, r = own.length > 1 ? 15 : 21, sp = Math.min(r * 2 + 4, (w - 2 * r - 10) / Math.max(1, own.length - 1));
      own.forEach((id, i) => face(o, id, x + (i - (own.length - 1) / 2) * sp, y + 138, r));
      const names = own.map(who).join(', ');
      o.fillStyle = '#14183a'; fitFont(o, names, w - 12, 14); o.fillText(names, x, y + 176);
      o.restore();
    }

    function chips(o, c, x, w, k, win) {
      const n = c.chips.length;
      if (!n) return;
      const sp = Math.min(27, (w - 26) / Math.max(1, n - 1));
      c.chips.forEach((id, i) => {
        const t = clamp01(k * 1.6 - i * 0.12), cx = x + (i - (n - 1) / 2) * sp, cy = CARD_Y - 16 - (1 - t) * (1 - t) * 60 + (win ? -8 : 0);
        if (t <= 0) return;
        o.globalAlpha = t;
        o.beginPath(); o.arc(cx, cy, 14.5, 0, TAU); o.fillStyle = '#ffd60a'; o.fill();
        face(o, id, cx, cy, 11.5, false);
        o.globalAlpha = 1;
      });
    }

    function board(o, rules) {
      const st = rules.state, list = st.players.slice().sort((a, b) => a.id - b.id), shown = st.phase !== 'reveal' || st.since >= T_STOP;
      const cw = Math.min(160, (W - 16) / Math.max(1, list.length)), x0 = (W - cw * list.length) / 2;
      const top = Math.max(1, ...list.map(p => p.pts));
      list.forEach((p, i) => {
        const x = x0 + i * cw, y = 536, pts = shown || !p.gain ? p.pts : p.pts - p.gain.total;
        rrect(o, x + 3, y, cw - 6, 56, 12); o.fillStyle = shown && p.pts === top && p.pts > 0 ? 'rgba(255,214,10,.16)' : 'rgba(255,255,255,.07)'; o.fill();
        drawFace(o, p.id, x + 28, y + 28, 19);
        o.textAlign = 'left'; o.textBaseline = 'middle'; o.fillStyle = '#fff'; fitFont(o, shortName(p.id), cw - 98, 14); o.fillText(shortName(p.id), x + 53, y + 19);
        let note = '', col = 'rgba(255,255,255,.5)';
        if (st.phase === 'guess') { note = p.guess !== null ? '✓ getippt' : '🤔 überlegt'; if (p.guess !== null) col = '#30d158'; }
        else if (st.phase === 'bet') { note = p.ready ? '✓ gesetzt' : '🪙 setzt'; if (p.ready) col = '#30d158'; }
        else if (st.phase === 'reveal' && shown && p.gain) { note = p.gain.total > 0 ? '+' + p.gain.total : '±0'; if (p.gain.total > 0) col = '#30d158'; }
        o.font = FONT(st.phase === 'reveal' ? 15 : 11, st.phase === 'reveal' ? 'bold' : 'normal'); o.fillStyle = col; o.fillText(note, x + 53, y + 39);
        o.textAlign = 'right'; o.fillStyle = '#ffd60a'; o.font = FONT(22); o.fillText(String(pts), x + cw - 14, y + 29);
      });
    }

    function podium(o, rules) {
      const st = rules.state, rank = rules.ranking(), wins = st.winners.map(id => rules.player(id)).filter(Boolean), k = clamp01((clock - overAt) / 500);
      o.fillStyle = 'rgba(8,10,26,' + 0.93 * k + ')'; o.fillRect(0, 0, W, H);
      o.globalAlpha = k; o.textAlign = 'center'; o.textBaseline = 'middle';
      const gapW = Math.min(170, 600 / Math.max(1, wins.length));
      wins.forEach((p, i) => drawFace(o, p.id, W / 2 + (i - (wins.length - 1) / 2) * gapW, 180, wins.length > 1 ? 50 : 62, '#ffd60a'));
      const title = !wins.length ? '🤷 Niemand hat gepunktet' : wins.length === 1 ? '🏆 ' + nameOf(wins[0].id) + ' gewinnt!' : '🤝 Unentschieden: ' + wins.slice(0, -1).map(p => nameOf(p.id)).join(', ') + ' & ' + nameOf(wins[wins.length - 1].id);
      o.fillStyle = '#ffd60a'; fitFont(o, title, W - 120, 46); o.fillText(title, W / 2, 292);
      if (wins.length) { o.font = FONT(18); o.fillText('💰 ' + wins[0].pts + (wins[0].pts === 1 ? ' Punkt' : ' Punkte'), W / 2, 334); }
      const rest = rank.filter(p => !wins.includes(p)).slice(0, 7), gap = Math.min(120, (W - 80) / Math.max(1, rest.length));
      rest.forEach((p, i) => {
        const x = W / 2 + (i - (rest.length - 1) / 2) * gap;
        drawFace(o, p.id, x, 410, 28);
        o.fillStyle = '#fff'; o.font = FONT(14); o.fillText(shortName(p.id), x, 454);
        o.fillStyle = '#ffd60a'; o.font = FONT(15); o.fillText('💰 ' + p.pts, x, 474);
      });
      o.fillStyle = 'rgba(255,255,255,.6)'; o.font = FONT(16, 'normal'); o.fillText('⭐ Host kann am Handy eine Revanche starten', W / 2, H - 30);
      o.globalAlpha = 1;
    }

    return {
      T_STOP,
      event(e) { if (e.t === 'over') overAt = clock; },
      draw(o, rules, dt) {
        const st = rules.state;
        clock += dt * 1000;
        if (!back) back = paintBack();
        o.drawImage(back, 0, 0);
        hud(o, st);
        if (!st.q) return;
        question(o, st);
        o.textAlign = 'center'; o.textBaseline = 'middle';

        if (st.phase === 'guess') {
          const done = st.players.filter(p => p.guess !== null), lay = row(Math.max(done.length, 1)), w = Math.min(lay.cw, 110);
          o.fillStyle = '#ffd60a'; o.font = FONT(30); o.fillText('🤔 Was schätzt ihr? Tippt eure Zahl ins Handy.', W / 2, 222);
          o.fillStyle = 'rgba(255,255,255,.7)'; o.font = FONT(18, 'normal');
          o.fillText(year(st) ? 'Gesucht: eine Jahreszahl' : 'Gesucht: ' + st.q.u, W / 2, 258);
          done.forEach((p, i) => cardBack(o, lay.xs[i], 300 + Math.sin(clock / 500 + i) * 3, w, 150, p.id));
          if (!done.length) { o.fillStyle = 'rgba(255,255,255,.35)'; o.font = FONT(16, 'normal'); o.fillText('Noch hat niemand getippt …', W / 2, 380); }
        } else if (st.cards.length) {
          const lay = row(st.cards.length), reveal = st.phase !== 'bet', stopped = reveal && (st.phase === 'over' || st.since >= T_STOP);
          st.cards.forEach((c, i) => card(o, st, c, lay.xs[i], lay.cw, !stopped ? 'open' : c.win ? 'win' : 'lose'));
          if (reveal) st.cards.forEach((c, i) => chips(o, c, lay.xs[i], lay.cw, st.phase === 'over' ? 1 : clamp01(st.since / T_CHIPS), stopped && c.win));
          const y = CARD_Y + CARD_H + 10;
          if (!reveal) {
            o.fillStyle = '#ffd60a'; o.font = FONT(24); o.fillText('🪙 Setzt eure ' + C.CHIPS + ' Chips am Handy: Welcher Tipp liegt am nächsten?', W / 2, y + 36);
            o.fillStyle = 'rgba(255,255,255,.65)'; o.font = FONT(15, 'normal');
            o.fillText('Die nächste Karte zahlt pro Chip ihren Faktor · bester Tipp +' + C.BEST + ' · Volltreffer +' + C.EXACT + ' dazu' + (st.final ? ' · im Finale alles doppelt' : ''), W / 2, y + 70);
          } else {
            // the pointer runs along the row, counting, and stops at the truth
            const tr = track(st.cards, lay, st.q.a), k = stopped ? 1 : clamp01((st.since - T_CHIPS) / (T_STOP - T_CHIPS)), e = 1 - Math.pow(1 - k, 2.6);
            const x = tr.x0 + (tr.tx - tr.x0) * e, v = stopped ? st.q.a : Math.round(valueAt(tr, x));
            o.strokeStyle = 'rgba(255,255,255,.18)'; o.lineWidth = 2; o.beginPath(); o.moveTo(20, y + 4); o.lineTo(W - 20, y + 4); o.stroke();
            if (st.phase === 'over' || st.since >= T_CHIPS) {
              o.fillStyle = stopped ? '#30d158' : '#ffd60a';
              o.beginPath(); o.moveTo(x, y - 4); o.lineTo(x - 13, y + 18); o.lineTo(x + 13, y + 18); o.closePath(); o.fill();
              const text = (stopped ? '✅ ' : '') + num(st, v) + (st.q.u ? ' ' + st.q.u : '');
              o.font = FONT(stopped ? 30 : 26); const tw = o.measureText(text).width + 28, tx = Math.max(tw / 2 + 12, Math.min(W - tw / 2 - 12, x));
              rrect(o, tx - tw / 2, y + 22, tw, 42, 21); o.fillStyle = stopped ? '#30d158' : 'rgba(255,214,10,.95)'; o.fill();
              o.fillStyle = stopped ? '#062a10' : '#3a2c00'; o.fillText(text, tx, y + 44);
            } else { o.fillStyle = 'rgba(255,255,255,.7)'; o.font = FONT(20); o.fillText('Die Chips liegen …', W / 2, y + 40); }
            if (stopped && st.q.i) { o.fillStyle = 'rgba(255,255,255,.85)'; fitFont(o, st.q.i, W - 80, 18); o.fillText(st.q.i, W / 2, y + 88); }
          }
        } else {
          o.fillStyle = '#30d158'; o.font = FONT(40); o.fillText('✅ ' + num(st, st.q.a) + (st.q.u ? ' ' + st.q.u : ''), W / 2, 300);
          o.fillStyle = 'rgba(255,255,255,.7)'; o.font = FONT(20, 'normal'); o.fillText('Niemand hat getippt.', W / 2, 350);
        }
        board(o, rules);
        if (st.phase === 'over') podium(o, rules);
      }
    };
  }

  window.SchaetzRender = { create, HUD, T_STOP, track, valueAt, row };
})();
