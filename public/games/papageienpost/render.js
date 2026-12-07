// ===== Papageienpost: the picture =====
// Island, dig sites, crew panels, the parrot and its voice, on the shell's 960×600 canvas. → window.PapageiRender
// Reads the rules' state, never changes it. Uses the shell's drawFace / shortName (stubbed on dev pages).
// The treasure map is never drawn before the end (Mitschauen mirrors this canvas).
(function () {
  const W = 960, H = 600;
  const BX = 192, BY = 70, CW = 576 / 5, CH = 522 / 5, CARD_W = 104, CARD_H = 72;
  const STRIP = { x: 192, y: 8, w: 576, h: 54 };
  const PERCH = { x: 224, y: 42 };
  const PANEL_W = 168, PANEL_X = [10, 782], PANEL_Y = 70;
  const DIG_MS = 700, POP_MS = 260, QUIP_MS = 2100, FLY_MS = 1000, SHAKE_MS = 650;
  const TEAM = [
    { name: 'Korallen-Crew', icon: '🪸', color: '#ff6b57', dark: '#b8321f', deep: '#8f2516' },
    { name: 'Lagunen-Crew', icon: '🌊', color: '#2fa3ff', dark: '#1166b3', deep: '#0c4a85' }
  ];
  const INK = '#3a2913', PARCH = '#f4e4bf', PARCH_EDGE = '#9b7a45';
  const FONT = (px, w) => (w || 'bold') + ' ' + px + 'px system-ui,sans-serif';
  const QUIPS = {
    eigen: ['Gold! Gold! Krah!', 'Volltreffer, Matrosen!', 'Kraah! Das funkelt!', 'Schatz! Schatz!'],
    fremd: ['Krah! Falsche Truhe!', 'Das ist fremdes Gold!', 'Kraah! Geschenkt!'],
    leer: ['Kraah! Nur Sand!', 'Leeres Loch!', 'Nix drin! Krah!', 'Sand, Sand, Sand!'],
    fluch: ['KRAAAH! DER FLUCH!', 'Verflucht! Verflucht!'],
    zeit: ['Krah! Zu langsam!', 'Die Sanduhr ist leer!']
  };
  const NUM_WORD = ['Null', 'Eins', 'Zwei', 'Drei', 'Vier', 'Fünf', 'Sechs', 'Sieben', 'Acht', 'Neun'];

  function fit(c, text, max, px, weight) {
    let f = px;
    c.font = FONT(f, weight);
    while (f > 9 && c.measureText(text).width > max) { f -= 1; c.font = FONT(f, weight); }
    return f;
  }
  function rrect(c, x, y, w, h, r) {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  const face = (c, id, x, y, r, ring) => { try { if (typeof drawFace === 'function') drawFace(c, id, x, y, r, ring); } catch (e) {} };
  const short = (id) => { try { return typeof shortName === 'function' ? shortName(id) : String(id); } catch (e) { return String(id); } };

  // ---------- the parrot's voice ----------
  const synth = (typeof window !== 'undefined' && window.speechSynthesis && typeof window.SpeechSynthesisUtterance === 'function') ? window.speechSynthesis : null;
  let voice = null, voiceOn = true;
  function pickVoice() {
    try {
      const vs = (synth && synth.getVoices()) || [];
      const de = vs.filter(v => /^de([-_]|$)/i.test(v.lang || ''));
      voice = de.sort((a, b) => (/google/i.test(b.name) ? 1 : 0) - (/google/i.test(a.name) ? 1 : 0))[0] || null;
    } catch (e) { voice = null; }
  }
  try { pickVoice(); if (synth && synth.addEventListener) synth.addEventListener('voiceschanged', pickVoice); } catch (e) {}
  function speak(text) {
    if (!synth || !voiceOn || !text) return;
    try {
      synth.cancel();
      const u = new window.SpeechSynthesisUtterance(text);
      u.lang = (voice && voice.lang) || 'de-DE';
      if (voice) u.voice = voice;
      u.pitch = 1.9; u.rate = 1.12; u.volume = 1;
      synth.speak(u);
    } catch (e) {}
  }

  // ---------- small pictures ----------
  function chest(c, x, y, w, body, open) {
    const h = w * 0.72;
    c.save(); c.translate(x, y);
    if (open) { c.fillStyle = '#ffd60a'; c.beginPath(); c.ellipse(0, -h * 0.18, w * 0.42, h * 0.22, 0, 0, Math.PI * 2); c.fill(); }
    c.fillStyle = body; c.strokeStyle = '#3b2410'; c.lineWidth = Math.max(1, w / 16);
    rrect(c, -w / 2, -h * 0.1, w, h * 0.6, w * 0.08); c.fill(); c.stroke();
    if (!open) { c.beginPath(); c.moveTo(-w / 2, -h * 0.1); c.quadraticCurveTo(0, -h * 0.62, w / 2, -h * 0.1); c.closePath(); c.fill(); c.stroke(); }
    c.fillStyle = '#e8b730';
    c.fillRect(-w / 2, h * 0.08, w, w / 12);
    c.fillRect(-w * 0.08, -h * 0.05, w * 0.16, h * 0.3);
    c.restore();
  }
  function parrot(c, x, y, s, flap, facing) {
    c.save(); c.translate(x, y); c.scale((facing || 1) * s, s);
    c.fillStyle = '#1f5fbf'; c.beginPath(); c.moveTo(-6, 8); c.lineTo(-24, 40); c.lineTo(-15, 43); c.lineTo(3, 13); c.closePath(); c.fill();
    c.fillStyle = '#e8322a'; c.beginPath(); c.moveTo(-1, 9); c.lineTo(-14, 46); c.lineTo(-5, 46); c.lineTo(7, 12); c.closePath(); c.fill();
    c.fillStyle = '#e8322a'; c.beginPath(); c.ellipse(0, 0, 13, 18, -0.35, 0, Math.PI * 2); c.fill();
    c.save(); c.translate(-3, -6); c.rotate(-0.35 - flap);
    c.fillStyle = '#f5c518'; c.beginPath(); c.ellipse(-2, 7, 8, 12, 0.15, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#2bb24c'; c.beginPath(); c.ellipse(-4, 13, 7, 11, 0.2, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#1f5fbf'; c.beginPath(); c.ellipse(-6, 20, 6, 11, 0.25, 0, Math.PI * 2); c.fill();
    c.restore();
    c.fillStyle = '#e8322a'; c.beginPath(); c.arc(6, -18, 10.5, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#f6efe6'; c.beginPath(); c.ellipse(10, -17, 6.5, 5.5, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#111'; c.beginPath(); c.arc(10.5, -18, 2.2, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#e9e0cc'; c.beginPath(); c.moveTo(14, -22); c.quadraticCurveTo(25, -21, 22, -9); c.quadraticCurveTo(19, -14, 14, -13); c.closePath(); c.fill();
    c.fillStyle = '#2b2b2b'; c.beginPath(); c.moveTo(14, -13); c.quadraticCurveTo(20, -12, 18, -8); c.lineTo(13, -10); c.closePath(); c.fill();
    c.strokeStyle = '#6b6b6b'; c.lineWidth = 2.5; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-3, 16); c.lineTo(-4, 22); c.moveTo(4, 16); c.lineTo(4, 22); c.stroke();
    c.restore();
  }
  function palm(c, x, y, s, lean) {
    c.save(); c.translate(x, y); c.scale(s, s);
    c.strokeStyle = '#7a5530'; c.lineWidth = 7; c.lineCap = 'round';
    c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(lean * 0.6, -30, lean, -58); c.stroke();
    c.strokeStyle = '#5e4024'; c.lineWidth = 1.5;
    for (let i = 1; i < 6; i++) { const t = i / 6, px = lean * t * t * 0.9, py = -58 * t; c.beginPath(); c.moveTo(px - 4, py); c.lineTo(px + 4, py + 2); c.stroke(); }
    c.translate(lean, -58);
    c.fillStyle = '#2e7d32';
    for (let k = 0; k < 6; k++) {
      const a = -Math.PI / 2 + (k - 2.5) * 0.62;
      c.save(); c.rotate(a + Math.PI / 2);
      c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(14, -6, 34, 10); c.quadraticCurveTo(14, 2, 0, 0); c.fill();
      c.restore();
    }
    c.fillStyle = '#5b3a1e'; [[-3, 3], [3, 4], [0, 6]].forEach(([a, b]) => { c.beginPath(); c.arc(a, b, 3.2, 0, Math.PI * 2); c.fill(); });
    c.restore();
  }
  function compass(c, x, y, r) {
    c.save(); c.translate(x, y);
    c.fillStyle = 'rgba(244,228,191,.9)'; c.strokeStyle = PARCH_EDGE; c.lineWidth = 2;
    c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fill(); c.stroke();
    for (let k = 0; k < 8; k++) {
      const big = k % 2 === 0, len = big ? r * 0.85 : r * 0.5;
      c.save(); c.rotate(k * Math.PI / 4);
      c.fillStyle = big ? INK : '#9b7a45';
      c.beginPath(); c.moveTo(0, -len); c.lineTo(r * 0.13, 0); c.lineTo(-r * 0.13, 0); c.closePath(); c.fill();
      c.restore();
    }
    c.fillStyle = '#b8321f'; c.font = FONT(Math.round(r * 0.36)); c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('N', 0, -r - 10);
    c.restore();
  }
  function ship(c, x, y, s) {
    c.save(); c.translate(x, y); c.scale(s, s);
    c.fillStyle = '#6d4424'; c.beginPath(); c.moveTo(-34, 0); c.lineTo(34, 0); c.lineTo(24, 14); c.lineTo(-26, 14); c.closePath(); c.fill();
    c.strokeStyle = '#3b2410'; c.lineWidth = 3; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -52); c.stroke();
    c.fillStyle = '#f3ead6'; c.beginPath(); c.moveTo(3, -48); c.quadraticCurveTo(26, -30, 3, -8); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(-3, -44); c.quadraticCurveTo(-22, -28, -3, -10); c.closePath(); c.fill();
    c.fillStyle = '#1d1b22'; c.fillRect(0, -60, 16, 9);
    c.restore();
  }

  // ---------- the island, drawn once per game ----------
  function islandPath(c, pts, cx, cy, k) {
    c.beginPath();
    pts.forEach((p, i) => { const x = cx + p[0] * k, y = cy + p[1] * k; if (i) c.lineTo(x, y); else c.moveTo(x, y); });
    c.closePath();
  }
  function buildBackground(rng) {
    const cnv = document.createElement('canvas'); cnv.width = W; cnv.height = H;
    const c = cnv.getContext('2d');
    if (!c) return cnv;
    const sea = c.createLinearGradient(0, 0, 0, H);
    sea.addColorStop(0, '#0e5a85'); sea.addColorStop(1, '#073752');
    c.fillStyle = sea; c.fillRect(0, 0, W, H);
    c.strokeStyle = 'rgba(255,255,255,.10)'; c.lineWidth = 2;
    for (let i = 0; i < 70; i++) {
      const x = rng() * W, y = rng() * H, w = 10 + rng() * 18;
      c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + w / 2, y - 4, x + w, y); c.stroke();
    }
    const cx = 480, cy = 334, a = 352, b = 300, p = 3.2, ph = [rng() * 6, rng() * 6, rng() * 6], pts = [];
    for (let i = 0; i < 160; i++) {
      const t = i / 160 * Math.PI * 2, ct = Math.cos(t), sn = Math.sin(t);
      let r = Math.pow(Math.pow(Math.abs(ct) / a, p) + Math.pow(Math.abs(sn) / b, p), -1 / p);
      r *= 1 + 0.03 * Math.sin(3 * t + ph[0]) + 0.02 * Math.sin(5 * t + ph[1]) + 0.012 * Math.sin(11 * t + ph[2]);
      pts.push([ct * r, sn * r]);
    }
    c.fillStyle = 'rgba(64,170,190,.45)'; islandPath(c, pts, cx, cy, 1.09); c.fill();
    c.fillStyle = 'rgba(110,205,205,.55)'; islandPath(c, pts, cx, cy, 1.04); c.fill();
    c.fillStyle = '#ecd398'; islandPath(c, pts, cx, cy, 1); c.fill();
    c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 3; islandPath(c, pts, cx, cy, 1.012); c.stroke();
    const g = c.createRadialGradient(cx, cy, 40, cx, cy, 360);
    g.addColorStop(0, '#5fa04a'); g.addColorStop(1, '#3e7a34');
    c.fillStyle = g; islandPath(c, pts, cx, cy, 0.9); c.fill();
    c.save(); islandPath(c, pts, cx, cy, 0.89); c.clip();
    for (let i = 0; i < 90; i++) {
      c.fillStyle = rng() < 0.5 ? 'rgba(40,90,32,.55)' : 'rgba(120,170,80,.35)';
      c.beginPath(); c.arc(cx - 330 + rng() * 660, cy - 290 + rng() * 580, 6 + rng() * 16, 0, Math.PI * 2); c.fill();
    }
    c.restore();
    palm(c, 160, 62, 0.9, -14); palm(c, 806, 58, 0.85, 16); palm(c, 150, 612, 1, -10); palm(c, 812, 610, 1, 12);
    compass(c, 92, 528, 40);
    ship(c, 872, 538, 1);
    const v = c.createRadialGradient(W / 2, H / 2, 260, W / 2, H / 2, 640);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.35)');
    c.fillStyle = v; c.fillRect(0, 0, W, H);
    return cnv;
  }

  function create() {
    let T = 0, bg = null, spots = [], anim = {}, quips = [], parts = [], shakeUntil = -1, coins = [];
    let bird = { x: PERCH.x, y: PERCH.y, fx: PERCH.x, fy: PERCH.y, t0: -1e9, hop: -1e9 };
    let landedClue = true;               // the strip shows the clue only once the parrot has landed
    let capPos = [{ x: 60, y: 180 }, { x: 830, y: 180 }];
    let overAt = -1;

    function ensureBg(seed) {
      const rng = window.PapageiRules.mulberry32((seed >>> 0) || 1);
      bg = buildBackground(rng);
      spots = [];
      for (let i = 0; i < 25; i++) {
        const col = i % 5, row = Math.floor(i / 5);
        spots.push({ x: BX + CW * (col + 0.5) + (rng() - 0.5) * 8, y: BY + CH * (row + 0.5) + (rng() - 0.5) * 7, a: (rng() - 0.5) * 0.07 });
      }
    }
    ensureBg(1);

    const flying = () => T - bird.t0 < FLY_MS;
    function birdPos() {
      const k = Math.min(1, (T - bird.t0) / FLY_MS), e = k * k * (3 - 2 * k);
      return { x: bird.fx + (PERCH.x - bird.fx) * e, y: bird.fy + (PERCH.y - bird.fy) * e - Math.sin(Math.PI * k) * 70, k };
    }
    function quip(i, kind) {
      const pool = QUIPS[kind] || ['Krah!'], text = pool[Math.floor(Math.random() * pool.length)];
      quips = quips.filter(q => q.i !== i);
      quips.push({ i, text, t0: T + (i >= 0 ? DIG_MS : 0) });
      bird.hop = T + (i >= 0 ? DIG_MS : 0);
      return text;
    }
    function sandBurst(i) {
      const s = spots[i];
      for (let k = 0; k < 18; k++) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4, v = 90 + Math.random() * 160;
        parts.push({ x: s.x + (Math.random() - 0.5) * 30, y: s.y + 10, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.7 + Math.random() * 0.4, age: 0, col: Math.random() < 0.6 ? '#e6c98a' : '#b9965a' });
      }
    }
    function confetti(team) {
      coins = [];
      for (let k = 0; k < 70; k++) coins.push({ x: Math.random() * W, y: -20 - Math.random() * 400, vy: 120 + Math.random() * 140, r: 5 + Math.random() * 5, s: Math.random() * 6, col: team === null ? '#ffd60a' : (Math.random() < 0.6 ? '#ffd60a' : TEAM[team].color) });
    }

    // ---------- pieces of the picture ----------
    function card(c, st, i, reveal) {
      const s = spots[i], cd = st.cards[i], an = anim[i];
      let dx = 0, sc = 1, open = cd.open;
      if (an) {
        const t = T - an;
        if (t < DIG_MS) { open = false; dx = Math.sin(t / 18) * 4 * (1 - t / DIG_MS); }
        else if (t < DIG_MS + POP_MS) sc = 1 + 0.16 * Math.sin(Math.PI * (t - DIG_MS) / POP_MS);
      }
      c.save(); c.translate(s.x + dx, s.y); c.rotate(s.a); c.scale(sc, sc);
      const x = -CARD_W / 2, y = -CARD_H / 2;
      c.fillStyle = 'rgba(0,0,0,.28)'; rrect(c, x + 3, y + 5, CARD_W, CARD_H, 9); c.fill();
      c.textAlign = 'center'; c.textBaseline = 'middle';
      if (!open) {
        const pg = c.createLinearGradient(0, y, 0, y + CARD_H);
        pg.addColorStop(0, '#fbefd2'); pg.addColorStop(1, '#e8d3a4');
        c.fillStyle = pg; rrect(c, x, y, CARD_W, CARD_H, 9); c.fill();
        c.strokeStyle = PARCH_EDGE; c.lineWidth = 2; c.stroke();
        c.strokeStyle = 'rgba(155,122,69,.35)'; c.lineWidth = 1.5;
        c.beginPath(); c.moveTo(x + 8, y + CARD_H - 12); c.lineTo(x + 16, y + CARD_H - 4); c.moveTo(x + 16, y + CARD_H - 12); c.lineTo(x + 8, y + CARD_H - 4); c.stroke();
        // at the end the map may be seen: the covered sites take their colour, half-transparent
        if (reveal) { c.globalAlpha = 0.55; kindFace(c, cd, x, y, true); c.globalAlpha = 1; }
        c.fillStyle = reveal && cd.k !== 2 ? '#fff' : INK; fit(c, cd.w, CARD_W - 12, 19); c.fillText(cd.w, 0, -1);
      } else {
        kindFace(c, cd, x, y, false);
        c.fillStyle = cd.k === 2 ? 'rgba(58,41,19,.75)' : 'rgba(255,255,255,.92)';
        fit(c, cd.w, CARD_W - 12, 14); c.fillText(cd.w, 0, CARD_H / 2 - 12);
        if (cd.who !== null && cd.who !== undefined) face(c, cd.who, CARD_W / 2 - 9, -CARD_H / 2 + 9, 10, '#fff');
      }
      c.restore();
    }
    function kindFace(c, cd, x, y, ghost) {
      if (cd.k === 0 || cd.k === 1) {
        const tm = TEAM[cd.k], g = c.createLinearGradient(0, y, 0, y + CARD_H);
        g.addColorStop(0, tm.color); g.addColorStop(1, tm.deep);
        c.fillStyle = g; rrect(c, x, y, CARD_W, CARD_H, 9); c.fill();
        if (!ghost) chest(c, 0, -6, 38, '#8a5a2b', true);
      } else if (cd.k === 2) {
        c.fillStyle = '#cfb27a'; rrect(c, x, y, CARD_W, CARD_H, 9); c.fill();
        if (!ghost) { c.fillStyle = '#5a4325'; c.beginPath(); c.ellipse(0, -6, 26, 11, 0, 0, Math.PI * 2); c.fill(); c.fillStyle = '#3d2c17'; c.beginPath(); c.ellipse(0, -4, 19, 7, 0, 0, Math.PI * 2); c.fill(); }
      } else {
        c.fillStyle = '#1d1b22'; rrect(c, x, y, CARD_W, CARD_H, 9); c.fill();
        c.strokeStyle = '#7b2cbf'; c.lineWidth = 2; c.stroke();
        if (!ghost) { c.font = FONT(30, 'normal'); c.fillText('☠️', 0, -7); }
      }
    }

    function panel(c, st, t, info) {
      const x = PANEL_X[t], tm = TEAM[t], crew = st.crews[t], active = st.phase !== 'over' && st.turn === t;
      const diggers = crew.members.filter(m => m !== crew.captain);
      const rows = Math.max(1, Math.ceil(diggers.length / 4)), logs = st.log.filter(l => l.team === t).slice(-4);
      const h = 238 + rows * 46 + Math.max(1, logs.length) * 20;
      c.save();
      if (!active && st.phase !== 'over') c.globalAlpha = 0.72;
      if (active) { c.shadowColor = tm.color; c.shadowBlur = 22 + 8 * Math.sin(T / 300); }
      c.fillStyle = PARCH; rrect(c, x, PANEL_Y, PANEL_W, h, 14); c.fill();
      c.shadowBlur = 0;
      c.strokeStyle = active ? tm.color : PARCH_EDGE; c.lineWidth = active ? 4 : 2; c.stroke();
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = tm.dark; fit(c, tm.icon + ' ' + tm.name, PANEL_W - 14, 17); c.fillText(tm.icon + ' ' + tm.name, x + PANEL_W / 2, PANEL_Y + 20);
      // chests: still buried in colour, found ones open
      const left = st.need[t] - st.found[t];
      c.fillStyle = INK; c.font = FONT(34, '900'); c.fillText(String(left), x + 40, PANEL_Y + 64);
      c.font = FONT(13); c.textAlign = 'left'; c.fillText(left === 1 ? 'Truhe' : 'Truhen', x + 64, PANEL_Y + 56); c.fillText('vergraben', x + 64, PANEL_Y + 72);
      for (let k = 0; k < st.need[t]; k++) {
        const cx = x + 22 + (k % 5) * 31, cy = PANEL_Y + 104 + Math.floor(k / 5) * 24;
        chest(c, cx, cy, 22, k < st.found[t] ? '#b9a27a' : tm.color, k < st.found[t]);
      }
      // the captain
      let y = PANEL_Y + 160;
      if (crew.captain !== null) {
        face(c, crew.captain, x + 30, y, 21, active && st.phase === 'clue' ? '#ffd60a' : tm.color);
        capPos[t] = { x: x + 30, y };
        c.textAlign = 'left'; c.fillStyle = tm.dark; c.font = FONT(12); c.fillText('🎩 Kapitän', x + 58, y - 9);
        c.fillStyle = INK; fit(c, short(crew.captain), PANEL_W - 64, 16); c.fillText(short(crew.captain), x + 58, y + 9);
      }
      // the diggers
      y += 40;
      c.textAlign = 'center';
      if (!diggers.length) { c.fillStyle = 'rgba(58,41,19,.6)'; c.font = FONT(12, '600'); c.fillText('keine Gräber da', x + PANEL_W / 2, y + 12); }
      diggers.forEach((id, k) => {
        const fx = x + 24 + (k % 4) * 40, fy = y + 14 + Math.floor(k / 4) * 46;
        face(c, id, fx, fy, 14, tm.color);
        c.fillStyle = INK; fit(c, short(id), 38, 10, '600'); c.fillText(short(id), fx, fy + 23);
      });
      // the crew's last clues: word, number, what came up
      y += rows * 46 + 12;
      c.strokeStyle = 'rgba(155,122,69,.5)'; c.lineWidth = 1; c.beginPath(); c.moveTo(x + 12, y - 6); c.lineTo(x + PANEL_W - 12, y - 6); c.stroke();
      if (!logs.length) { c.fillStyle = 'rgba(58,41,19,.55)'; c.font = FONT(12, '600'); c.fillText('noch keine Post', x + PANEL_W / 2, y + 8); }
      logs.forEach((l, k) => {
        const ly = y + 8 + k * 20;
        c.textAlign = 'left'; c.fillStyle = INK;
        const label = l.w === null ? '⏳ Zeit' : l.w + ' ' + (l.n === -1 ? '∞' : l.n);
        fit(c, label, 84, 13); c.fillText(label, x + 12, ly);
        l.picks.forEach((p, j) => {
          c.fillStyle = p.k === 0 || p.k === 1 ? TEAM[p.k].color : p.k === 2 ? '#cfb27a' : '#1d1b22';
          c.beginPath(); c.arc(x + 104 + j * 11, ly, 4.5, 0, Math.PI * 2); c.fill();
        });
      });
      c.restore();
    }
    function tide(c, st, info) {
      const x = PANEL_X[1], h = 330, hs = st.hints;
      c.save();
      c.fillStyle = PARCH; rrect(c, x, PANEL_Y, PANEL_W, h, 14); c.fill();
      c.strokeStyle = PARCH_EDGE; c.lineWidth = 2; c.stroke();
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = '#0c4a85'; c.font = FONT(18); c.fillText('🌊 Die Flut', x + PANEL_W / 2, PANEL_Y + 22);
      const gx = x + 24, gy = PANEL_Y + 46, gw = 44, gh = 210, used = 1 - hs.left / hs.total;
      c.fillStyle = '#e8d3a4'; rrect(c, gx, gy, gw, gh, 10); c.fill();
      c.save(); rrect(c, gx, gy, gw, gh, 10); c.clip();
      const wy = gy + gh * (1 - used), wg = c.createLinearGradient(0, wy, 0, gy + gh);
      wg.addColorStop(0, '#5cc6cf'); wg.addColorStop(1, '#0c4a85');
      c.fillStyle = wg; c.beginPath(); c.moveTo(gx, wy);
      for (let k = 0; k <= 10; k++) c.lineTo(gx + k * gw / 10, wy + Math.sin(T / 260 + k) * 2.5);
      c.lineTo(gx + gw, gy + gh); c.lineTo(gx, gy + gh); c.closePath(); c.fill();
      c.restore();
      c.strokeStyle = PARCH_EDGE; c.lineWidth = 2; rrect(c, gx, gy, gw, gh, 10); c.stroke();
      c.fillStyle = INK; c.font = FONT(40, '900'); c.fillText(String(hs.left), x + 116, PANEL_Y + 110);
      c.font = FONT(13); c.fillText(hs.left === 1 ? 'Hinweis' : 'Hinweise', x + 116, PANEL_Y + 140); c.fillText('bis zur Flut', x + 116, PANEL_Y + 156);
      c.font = FONT(12, '600'); c.fillStyle = 'rgba(58,41,19,.75)';
      c.fillText('von ' + hs.total, x + 116, PANEL_Y + 186);
      if (info && info.rekord !== null && info.rekord !== undefined) { c.fillText('🏅 Rekord:', x + 116, PANEL_Y + 222); c.fillText(info.rekord + ' übrig', x + 116, PANEL_Y + 238); }
      c.font = FONT(13); c.fillStyle = INK; c.fillText(info && info.level ? info.level : '', x + PANEL_W / 2, PANEL_Y + 296);
      c.restore();
    }

    function strip(c, st, info) {
      c.save();
      c.fillStyle = 'rgba(0,0,0,.25)'; rrect(c, STRIP.x + 3, STRIP.y + 4, STRIP.w, STRIP.h, 14); c.fill();
      c.fillStyle = PARCH; rrect(c, STRIP.x, STRIP.y, STRIP.w, STRIP.h, 14); c.fill();
      c.strokeStyle = PARCH_EDGE; c.lineWidth = 2; c.stroke();
      c.strokeStyle = '#6d4424'; c.lineWidth = 5; c.lineCap = 'round';
      c.beginPath(); c.moveTo(PERCH.x - 26, PERCH.y + 23); c.lineTo(PERCH.x + 22, PERCH.y + 21); c.stroke();
      const mid = STRIP.x + 60 + (STRIP.w - 70) / 2, tm = TEAM[st.turn] || TEAM[0];
      c.textAlign = 'center'; c.textBaseline = 'middle';
      if (st.phase === 'clue') {
        const cap = st.crews[st.turn].captain, text = '🎩 ' + (cap !== null ? short(cap) : 'Kapitän') + ' schreibt die Post …';
        c.fillStyle = tm.dark; fit(c, text, STRIP.w - 90, 22); c.fillText(text, mid, STRIP.y + (st.clueMs ? 23 : 28));
        if (st.clueMs) {
          const k = Math.max(0, st.clueLeft / st.clueMs), bw = 300;
          c.fillStyle = 'rgba(58,41,19,.18)'; rrect(c, mid - bw / 2, STRIP.y + 40, bw, 7, 3.5); c.fill();
          c.fillStyle = k < 0.25 ? '#e8322a' : tm.color; rrect(c, mid - bw / 2, STRIP.y + 40, Math.max(7, bw * k), 7, 3.5); c.fill();
        }
      } else if (st.phase === 'guess' && st.clue) {
        if (!landedClue) { c.fillStyle = INK; c.font = FONT(22); c.fillText('🦜 Die Post fliegt …', mid, STRIP.y + 28); }
        else {
          const word = st.clue.w.toUpperCase(), n = st.clue.n === -1 ? '∞' : String(st.clue.n);
          c.fillStyle = tm.dark; const f = fit(c, word, STRIP.w - 250, 32, '900');
          c.fillText(word, mid - 30, STRIP.y + 28);
          const wv = c.measureText(word).width, bx = mid - 30 + wv / 2 + 28;
          c.fillStyle = tm.color; c.beginPath(); c.arc(bx, STRIP.y + 28, 19, 0, Math.PI * 2); c.fill();
          c.fillStyle = '#fff'; c.font = FONT(n === '∞' ? 26 : 24, '900'); c.fillText(n, bx, STRIP.y + 29);
          const lt = st.clue.left === -1 ? '⛏ beliebig' : '⛏ noch ' + st.clue.left;
          c.fillStyle = 'rgba(58,41,19,.75)'; c.font = FONT(14); c.textAlign = 'right';
          c.fillText(lt, STRIP.x + STRIP.w - 14, STRIP.y + 28);
          void f;
        }
      } else if (st.phase === 'over') {
        c.fillStyle = INK; c.font = FONT(22); c.fillText('🦜 Die Post ist zugestellt.', mid, STRIP.y + 28);
      }
      c.restore();
    }

    function drawBird(c) {
      const p = flying() ? birdPos() : { x: PERCH.x, y: PERCH.y, k: 1 };
      const hopT = T - bird.hop, hop = hopT >= 0 && hopT < 500 ? Math.sin(Math.PI * hopT / 500) * 10 : 0;
      const flap = flying() ? Math.sin(T / 45) * 0.9 : (hop ? Math.sin(T / 40) * 0.5 : Math.sin(T / 900) * 0.05);
      const bob = flying() ? 0 : Math.sin(T / 700) * 1.2;
      parrot(c, p.x, p.y - hop + bob, 0.95, flap, flying() && bird.fx > PERCH.x ? -1 : 1);
    }
    function drawQuips(c) {
      quips = quips.filter(q => T - q.t0 < QUIP_MS);
      quips.forEach(q => {
        if (T < q.t0) return;
        const s = q.i >= 0 ? spots[q.i] : { x: PERCH.x + 140, y: PERCH.y + 70 }, k = Math.min(1, (T - q.t0) / 160);
        const above = q.i < 0 || q.i >= 5, by = above ? s.y - CARD_H / 2 - 26 : s.y + CARD_H / 2 + 26;
        c.save(); c.globalAlpha = Math.min(1, (QUIP_MS - (T - q.t0)) / 300);
        c.font = FONT(16, '800');
        const tw = c.measureText('🦜 ' + q.text).width + 22, bx = Math.max(8, Math.min(W - tw - 8, s.x - tw / 2));
        c.translate(bx + tw / 2, by); c.scale(k, k);
        c.fillStyle = '#fffdf5'; c.strokeStyle = INK; c.lineWidth = 2;
        rrect(c, -tw / 2, -16, tw, 32, 14); c.fill(); c.stroke();
        c.beginPath();
        const tx = Math.max(-tw / 2 + 12, Math.min(tw / 2 - 12, s.x - (bx + tw / 2)));
        if (above) { c.moveTo(tx - 7, 15); c.lineTo(tx, 26); c.lineTo(tx + 7, 15); } else { c.moveTo(tx - 7, -15); c.lineTo(tx, -26); c.lineTo(tx + 7, -15); }
        c.fill();
        c.fillStyle = INK; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('🦜 ' + q.text, 0, 1);
        c.restore();
      });
    }
    function drawParts(c, dt) {
      parts = parts.filter(p => (p.age += dt) < p.life);
      parts.forEach(p => {
        p.vy += 420 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        c.globalAlpha = 1 - p.age / p.life; c.fillStyle = p.col; c.fillRect(p.x, p.y, 4, 4);
      });
      c.globalAlpha = 1;
      coins.forEach(p => {
        p.y += p.vy * dt; p.s += dt * 6;
        if (p.y > H + 20) { p.y = -20; p.x = Math.random() * W; }
        c.fillStyle = p.col; c.beginPath(); c.ellipse(p.x, p.y, p.r * Math.abs(Math.cos(p.s)) + 1, p.r, 0, 0, Math.PI * 2); c.fill();
      });
    }
    function endBanner(c, st, info) {
      const k = Math.min(1, (T - overAt) / 400);
      c.save(); c.globalAlpha = k;
      const bw = 560, bh = 170, x = (W - bw) / 2, y = 205;
      c.fillStyle = 'rgba(0,0,0,.35)'; rrect(c, x + 5, y + 7, bw, bh, 18); c.fill();
      c.fillStyle = PARCH; rrect(c, x, y, bw, bh, 18); c.fill();
      const col = st.winner === 0 || st.winner === 1 ? TEAM[st.winner].color : '#1d1b22';
      c.strokeStyle = col; c.lineWidth = 5; c.stroke();
      c.textAlign = 'center'; c.textBaseline = 'middle';
      const t = info.title || '', sub = info.sub || '';
      c.fillStyle = st.winner === 0 || st.winner === 1 ? TEAM[st.winner].dark : INK;
      fit(c, t, bw - 40, 34, '900'); c.fillText(t, W / 2, y + 50);
      c.fillStyle = INK; fit(c, sub, bw - 40, 18, '600'); c.fillText(sub, W / 2, y + 95);
      c.fillStyle = 'rgba(58,41,19,.7)'; c.font = FONT(15, '600');
      c.fillText('⭐ Der Host startet am Handy die Revanche', W / 2, y + 138);
      c.restore();
    }

    return {
      setVoice(on) { voiceOn = !!on; if (!voiceOn && synth) { try { synth.cancel(); } catch (e) {} } },
      speak,
      begin(seed) {
        ensureBg(seed); anim = {}; quips = []; parts = []; coins = []; overAt = -1; landedClue = true;
        bird = { x: PERCH.x, y: PERCH.y, fx: PERCH.x, fy: PERCH.y, t0: -1e9, hop: -1e9 };
      },
      // a rules event; returns what the parrot says (for the voice), or ''
      event(e, st) {
        if (e.t === 'clue') {
          const from = capPos[e.team] || capPos[0];
          bird.fx = from.x; bird.fy = from.y; bird.t0 = T; landedClue = false;
          return '';
        }
        if (e.t === 'dig') {
          anim[e.i] = T; sandBurst(e.i);
          if (e.res === 'fluch') shakeUntil = T + DIG_MS + SHAKE_MS;
          return quip(e.i, e.res);
        }
        if (e.t === 'zeit') return quip(-1, 'zeit');
        if (e.t === 'over') { overAt = T + DIG_MS + 300; confetti(st.winner === -1 ? null : st.winner); if (st.winner === -1) coins = []; return ''; }
        return '';
      },
      // the clue, as the parrot croaks it
      clueLine(w, n) { return 'Krah! ' + w + '! ' + (n === -1 ? 'Unendlich' : NUM_WORD[n] || String(n)) + '!'; },
      // has the parrot landed since the last clue? (once: the screen speaks the clue then)
      landedNow() { if (!landedClue && !flying()) { landedClue = true; return true; } return false; },
      digBusy() { return Object.keys(anim).some(i => T - anim[i] < DIG_MS); },
      draw(c, st, info, dt) {
        T += Math.max(0, Math.min(0.1, dt)) * 1000;
        c.save();
        if (T < shakeUntil && T > shakeUntil - SHAKE_MS) c.translate((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 10);
        if (bg) c.drawImage(bg, 0, 0); else { c.fillStyle = '#0b4f7a'; c.fillRect(0, 0, W, H); }
        const reveal = st.phase === 'over' && T >= overAt;
        for (let i = 0; i < st.cards.length; i++) card(c, st, i, reveal);
        panel(c, st, 0, info);
        if (st.mode === 'coop') tide(c, st, info); else panel(c, st, 1, info);
        strip(c, st, info);
        drawParts(c, dt);
        drawQuips(c);
        drawBird(c);
        if (T < shakeUntil && T > shakeUntil - SHAKE_MS) { c.fillStyle = 'rgba(90,0,120,' + (0.35 * (shakeUntil - T) / SHAKE_MS) + ')'; c.fillRect(-20, -20, W + 40, H + 40); }
        if (st.phase === 'over' && T >= overAt) endBanner(c, st, info);
        c.restore();
      },
      // crew picking before the game. model: { mode, lists: [[{ id, cap }], ...], why, canStart }
      drawTeams(c, model, dt) {
        T += Math.max(0, Math.min(0.1, dt)) * 1000;
        if (bg) c.drawImage(bg, 0, 0);
        c.fillStyle = 'rgba(4,20,34,.55)'; c.fillRect(0, 0, W, H);
        c.save();
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillStyle = PARCH; rrect(c, 230, 18, 500, 74, 16); c.fill(); c.strokeStyle = PARCH_EDGE; c.lineWidth = 2; c.stroke();
        c.fillStyle = INK; c.font = FONT(34, '900'); c.fillText('Papageienpost', W / 2 + 26, 46);
        c.font = FONT(15, '600'); c.fillStyle = 'rgba(58,41,19,.8)';
        c.fillText(model.mode === 'coop' ? '🤝 Koop: eine Crew gegen die Flut' : '⚔️ Zwei Crews, eine Insel', W / 2 + 26, 76);
        parrot(c, 286, 56 + Math.sin(T / 600) * 2, 0.9, Math.sin(T / 900) * 0.05, 1);
        const boards = model.mode === 'coop' ? [0] : [0, 1];
        let bottom = 0;
        boards.forEach((t, bi) => {
          const bw = model.mode === 'coop' ? 420 : 360, x = model.mode === 'coop' ? (W - bw) / 2 : (bi === 0 ? 100 : 500), y = 118, list = model.lists[t] || [];
          const tm = TEAM[t], rows = Math.max(1, list.length), h = 70 + Math.min(8, rows) * 44;
          bottom = Math.max(bottom, y + h);
          c.fillStyle = PARCH; rrect(c, x, y, bw, h, 16); c.fill();
          c.strokeStyle = tm.color; c.lineWidth = 4; c.stroke();
          c.fillStyle = tm.dark; c.font = FONT(22, '900'); c.textAlign = 'center';
          c.fillText(model.mode === 'coop' ? '🦜 Eure Crew' : tm.icon + ' ' + tm.name, x + bw / 2, y + 30);
          if (!list.length) { c.fillStyle = 'rgba(58,41,19,.6)'; c.font = FONT(15, '600'); c.fillText('noch niemand an Bord', x + bw / 2, y + 82); }
          list.slice(0, 8).forEach((p, k) => {
            const py = y + 78 + k * 44;
            face(c, p.id, x + 36, py, 17, tm.color);
            c.textAlign = 'left'; c.fillStyle = INK; fit(c, short(p.id), bw - 120, 19); c.fillText(short(p.id), x + 64, py);
            if (p.cap) { c.textAlign = 'right'; c.font = FONT(14); c.fillStyle = tm.dark; c.fillText('🎩 will Kapitän sein', x + bw - 14, py); }
          });
          if (list.length > 8) { c.textAlign = 'center'; c.fillStyle = INK; c.font = FONT(14); c.fillText('+ ' + (list.length - 8) + ' weitere', x + bw / 2, y + h - 10); }
        });
        // how it goes, while there is room for it
        const RULES = model.mode === 'coop'
          ? ['🎩 Der Kapitän sieht den Schatzplan und schickt ein Wort + eine Zahl.', '⛏ Die Crew gräbt passende Stellen aus. Wer zuerst bestätigt, gräbt.', '🌊 Findet alle 8 Truhen, bevor die Hinweise ausgehen. ☠️ Fluchgrab = verloren.']
          : ['🎩 Jeder Kapitän sieht den Schatzplan und schickt ein Wort + eine Zahl.', '⛏ Die Crew gräbt passende Stellen aus. Wer zuerst bestätigt, gräbt.', '🏆 Wer zuerst alle Truhen hat, gewinnt. ☠️ Das Fluchgrab verliert sofort.'];
        const ry = bottom + 18;
        if (ry + 104 <= 518) {
          c.fillStyle = 'rgba(244,228,191,.92)'; rrect(c, 150, ry, 660, 104, 14); c.fill();
          c.textAlign = 'left'; c.fillStyle = INK;
          RULES.forEach((line, k) => { fit(c, line, 620, 17, '700'); c.fillText(line, 172, ry + 24 + k * 28); });
        }
        c.textAlign = 'center';
        c.fillStyle = PARCH; rrect(c, 180, 530, 600, 52, 14); c.fill();
        c.fillStyle = INK; c.font = FONT(18, '800');
        c.fillText(model.canStart ? '📱 Crew am Handy wählen. Der Host legt ab ⛵' : '📱 ' + (model.why || 'Crew am Handy wählen'), W / 2, 556);
        c.restore();
      },
      _debug() { return { anim, quips, bird, landedClue, T }; }
    };
  }

  window.PapageiRender = { create, TEAM, speak };
})();
