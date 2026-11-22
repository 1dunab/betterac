// ===== Spielzug rules: the board, routes, the turn (plan → run → show), balls, crashes, defenders, bots =====
// No DOM, so it runs in Node (test-spielzug.js); the phones load it too, to measure the ink the same way.
// Every turn everybody draws a route for their magnet in secret; then all routes run at the same time.
// Board units are pixels of a 960 × 540 board. Fixed ticks of 1/120 s, one seed for everything random.
(function (root) {
  // ---- tunables (honest guesses until real people have played) ----
  const W = 960, H = 540;
  const TOKEN_R = 20, BALL_R = 11, GUARD_R = 22;
  const SPEED = 170, INK = 600;                 // px/s, and how long a route may be: about 3.5 s of running
  const GUARD_SPEED = SPEED * 0.8, GUARD_INK = INK * 0.8, GUARD_FROM = 3, GUARD_TWO = 6;   // turn numbers
  const GOLD = 0.15, GOLD_PTS = 3;              // share of golden balls, and what one is worth
  const READY_MS = 600, SHOW_MS = 2200, RUN_MAX_MS = INK / SPEED * 1000 + 500;
  const APART = 6;                              // after a crash the two stand this far apart
  const MAX_POINTS = 160, MIN_STEP = 3;
  const STEP = 1 / 120;
  // what stands on the board (x, y, w, h). The ring where magnets start stays free.
  const LAYOUTS = {
    frei: [],
    block: [[410, 215, 140, 110]],
    gassen: [[300, 140, 34, 190], [626, 210, 34, 190]],
    ecken: [[250, 150, 80, 50], [630, 150, 80, 50], [250, 340, 80, 50], [630, 340, 80, 50]]
  };

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  // does a circle touch a wall?
  const hitsWall = (walls, x, y, r) => walls.some(([wx, wy, ww, wh]) => Math.hypot(x - clamp(x, wx, wx + ww), y - clamp(y, wy, wy + wh)) < r);
  const lengthOf = (pts) => { let l = 0; for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return l; };
  // where somebody is after `d` pixels along a route
  function along(pts, d) {
    for (let i = 1; i < pts.length; i++) {
      const seg = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      if (d <= seg) { const k = seg ? d / seg : 0; return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k]; }
      d -= seg;
    }
    return pts[pts.length - 1].slice();
  }
  // A drawn route, made safe: it starts at the magnet, stays on the board, and ends where the ink runs out.
  // raw: [[x, y], …] as the phone sends it (anything else is dropped)
  function clip(raw, from, ink) {
    const out = [[from[0], from[1]]];
    let left = ink === undefined ? INK : ink;
    for (const p of (Array.isArray(raw) ? raw : [])) {
      if (!Array.isArray(p) || !isFinite(p[0]) || !isFinite(p[1]) || out.length >= MAX_POINTS || left <= 0) continue;
      const last = out[out.length - 1], x = clamp(+p[0], TOKEN_R, W - TOKEN_R), y = clamp(+p[1], TOKEN_R, H - TOKEN_R);
      const d = Math.hypot(x - last[0], y - last[1]);
      if (d < MIN_STEP) continue;
      if (d <= left) { out.push([x, y]); left -= d; }
      else { out.push([last[0] + (x - last[0]) * left / d, last[1] + (y - last[1]) * left / d]); left = 0; }
    }
    return out;
  }

  // o: { players: [ids], turns, planSec, seed, layout }
  function create(o) {
    const rng = mulberry32((o.seed === undefined ? Date.now() : o.seed) | 0);
    const keys = Object.keys(LAYOUTS), layout = LAYOUTS[o.layout] ? o.layout : keys[Math.floor(rng() * keys.length)];
    const walls = LAYOUTS[layout];
    const state = {
      layout, walls, phase: 'plan', turn: 1, turns: Math.max(1, o.turns | 0 || 8), planMs: Math.max(5, o.planSec | 0 || 25) * 1000,
      left: 0, tokens: [], balls: [], guards: [], winners: []
    };
    let out = [], acc = 0;
    let touching = [];   // who already touched when the run began ("a|b", "g0|a"): that does not count until they part
    const token = (id) => state.tokens.find(t => t.id === id) || null;

    // a free place: off the walls, away from magnets, balls and defenders
    function freeSpot(r, gap) {
      for (let n = 0; n < 200; n++) {
        const x = 40 + rng() * (W - 80), y = 40 + rng() * (H - 80), g = n < 120 ? gap : gap / 2;
        if (hitsWall(walls, x, y, r + 8)) continue;
        if (state.tokens.some(t => Math.hypot(t.x - x, t.y - y) < g + TOKEN_R)) continue;
        if (state.balls.some(b => Math.hypot(b.x - x, b.y - y) < g * 0.7)) continue;
        if (state.guards.some(q => Math.hypot(q.x - x, q.y - y) < g + GUARD_R)) continue;
        return [x, y];
      }
      return [W / 2, 40];
    }
    function add(id) {
      if (token(id)) return token(id);
      const [x, y] = freeSpot(TOKEN_R, 70);
      const t = { id, x, y, pts: 0, gain: 0, route: [[x, y]], len: 0, dist: 0, ready: false, st: 'idle', tackled: false };
      state.tokens.push(t);
      return t;
    }
    function remove(id) {
      state.tokens = state.tokens.filter(t => t.id !== id);
      // the others may all be ready now
      if (state.phase === 'plan' && state.tokens.length && state.tokens.every(t => t.ready)) state.left = Math.min(state.left, READY_MS);
    }

    function fillBalls() {
      const want = clamp(state.tokens.length + 1, 3, 7);
      while (state.balls.length < want) { const [x, y] = freeSpot(BALL_R, 80); state.balls.push({ x, y, v: rng() < GOLD ? GOLD_PTS : 1 }); }
    }
    // a defender's route for this turn: two straight legs that keep clear of the walls. Everybody sees it while planning.
    function guardRoute(g) {
      const pts = [[g.x, g.y]];
      let left = GUARD_INK;
      for (let leg = 0; leg < 2 && left > 60; leg++) {
        const from = pts[pts.length - 1];
        for (let n = 0; n < 30; n++) {
          const x = 50 + rng() * (W - 100), y = 50 + rng() * (H - 100), d = Math.hypot(x - from[0], y - from[1]);
          if (d < 140 || d > left) continue;
          let clear = true;
          for (let s = 0; s <= d && clear; s += 8) if (hitsWall(walls, from[0] + (x - from[0]) * s / d, from[1] + (y - from[1]) * s / d, GUARD_R + 4)) clear = false;
          if (!clear || hitsWall(walls, x, y, GUARD_R + 4)) continue;
          pts.push([x, y]); left -= d; break;
        }
      }
      g.route = pts; g.len = lengthOf(pts); g.dist = 0;
    }
    function plan() {
      state.phase = 'plan'; state.left = state.planMs;
      state.tokens.forEach(t => { t.route = [[t.x, t.y]]; t.len = 0; t.dist = 0; t.gain = 0; t.ready = false; t.st = 'idle'; t.tackled = false; });
      const guards = state.turn >= GUARD_TWO ? 2 : state.turn >= GUARD_FROM ? 1 : 0;
      while (state.guards.length < guards) { const [x, y] = freeSpot(GUARD_R, 150); state.guards.push({ x, y, route: [[x, y]], len: 0, dist: 0 }); }
      state.guards.forEach(guardRoute);
      fillBalls();
      out.push({ t: 'plan', turn: state.turn });
    }
    function setRoute(id, raw, ready) {
      const t = token(id);
      if (!t || state.phase !== 'plan') return null;
      t.route = clip(raw, [t.x, t.y]); t.len = lengthOf(t.route);
      if (ready !== undefined) setReady(id, ready);
      return t.route;
    }
    function setReady(id, ready) {
      const t = token(id);
      if (!t || state.phase !== 'plan') return;
      t.ready = !!ready;
      // everybody is ready: a short breath, then off they go
      if (state.tokens.every(k => k.ready)) state.left = Math.min(state.left, READY_MS);
    }
    function run() {
      state.phase = 'run'; state.left = RUN_MAX_MS;
      state.tokens.forEach(t => { t.st = t.len > 0 ? 'move' : 'idle'; t.dist = 0; });
      touching = [];
      state.tokens.forEach((a, i) => {
        state.tokens.forEach((b, j) => { if (j > i && Math.hypot(a.x - b.x, a.y - b.y) < TOKEN_R * 2) touching.push(a.id + '|' + b.id); });
        state.guards.forEach((g, k) => { if (Math.hypot(a.x - g.x, a.y - g.y) < TOKEN_R + GUARD_R) touching.push('g' + k + '|' + a.id); });
      });
      out.push({ t: 'run' });
    }
    // true while two that touched at the start of the run still touch
    function still(key, apart) {
      const i = touching.indexOf(key);
      if (i < 0) return false;
      if (apart) touching.splice(i, 1);
      return !apart;
    }
    function lose(t) { const lost = Math.min(1, t.pts); t.pts -= lost; t.gain -= lost; return lost; }

    function runTick() {
      const h = STEP;
      for (const t of state.tokens) {
        if (t.st !== 'move') continue;
        const d = Math.min(t.len, t.dist + SPEED * h), [x, y] = along(t.route, d);
        // a wall stops the run (who was pushed against one may leave it again)
        if (hitsWall(walls, x, y, TOKEN_R) && !hitsWall(walls, t.x, t.y, TOKEN_R)) { t.st = 'wall'; out.push({ t: 'wall', id: t.id, x: t.x, y: t.y }); continue; }
        t.x = x; t.y = y; t.dist = d;
        if (d >= t.len) t.st = 'done';
      }
      for (const g of state.guards) {
        if (g.dist >= g.len) continue;
        g.dist = Math.min(g.len, g.dist + GUARD_SPEED * h);
        [g.x, g.y] = along(g.route, g.dist);
      }
      // two magnets touch: both stop where they are (a little apart, so they do not stick together next turn)
      for (let i = 0; i < state.tokens.length; i++) for (let j = i + 1; j < state.tokens.length; j++) {
        const a = state.tokens[i], b = state.tokens[j];
        if (a.st !== 'move' && b.st !== 'move') continue;
        let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
        if (still(a.id + '|' + b.id, d >= TOKEN_R * 2) || d >= TOKEN_R * 2) continue;
        if (d < 0.001) { dx = 1; dy = 0; d = 1; }
        const push = (TOKEN_R * 2 + APART - d) / 2;
        for (const [t, k] of [[a, -1], [b, 1]]) {
          const x = clamp(t.x + k * dx / d * push, TOKEN_R, W - TOKEN_R), y = clamp(t.y + k * dy / d * push, TOKEN_R, H - TOKEN_R);
          if (!hitsWall(walls, x, y, TOKEN_R)) { t.x = x; t.y = y; }
        }
        a.st = b.st = 'crash';
        out.push({ t: 'crash', a: a.id, b: b.id, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      }
      // a defender touches a magnet (also one that is standing in its way): stop, and a point is gone
      for (const [k, g] of state.guards.entries()) for (const t of state.tokens) {
        const apart = Math.hypot(t.x - g.x, t.y - g.y) >= TOKEN_R + GUARD_R;
        if (still('g' + k + '|' + t.id, apart) || apart || t.tackled) continue;
        t.tackled = true; t.st = 'tackle';
        out.push({ t: 'tackle', id: t.id, lost: lose(t), x: t.x, y: t.y });
      }
      // balls: who touches one first has it
      for (let i = state.balls.length - 1; i >= 0; i--) {
        const b = state.balls[i];
        let who = null, best = TOKEN_R + BALL_R;
        for (const t of state.tokens) { const d = Math.hypot(t.x - b.x, t.y - b.y); if (d < best) { best = d; who = t; } }
        if (!who) continue;
        state.balls.splice(i, 1); who.pts += b.v; who.gain += b.v;
        out.push({ t: 'ball', id: who.id, v: b.v, x: b.x, y: b.y });
      }
      if (!state.tokens.some(t => t.st === 'move') && state.guards.every(g => g.dist >= g.len)) state.left = 0;
    }

    function tick() {
      const ms = STEP * 1000;
      if (state.phase === 'over') return;
      if (state.phase === 'run') runTick();
      state.left -= ms;
      if (state.left > 0) return;
      if (state.phase === 'plan') run();
      else if (state.phase === 'run') { state.phase = 'show'; state.left = SHOW_MS; out.push({ t: 'show' }); }
      else if (state.turn >= state.turns) {
        const top = Math.max(0, ...state.tokens.map(t => t.pts));
        state.phase = 'over'; state.left = 0; state.winners = top > 0 ? state.tokens.filter(t => t.pts === top).map(t => t.id) : [];
        out.push({ t: 'over', winners: state.winners.slice() });
      } else { state.turn++; plan(); }
    }

    const r = {
      state, token, add, remove, setRoute, setReady,
      // advance by dt seconds; returns what happened: plan, run, wall, crash, tackle, ball, show, over
      step(dt) {
        acc += Math.min(0.1, dt);
        while (acc >= STEP) { tick(); acc -= STEP; }
        const ev = out; out = [];
        return ev;
      },
      ranking: () => state.tokens.slice().sort((a, b) => b.pts - a.pts || a.id - b.id),
      // a simple bot's route (dev page, cover picture, tests): to the nearest ball, then on to the next while the ink lasts
      botRoute(id) {
        const t = token(id);
        if (!t) return [];
        const pts = [], todo = state.balls.slice();
        let at = [t.x, t.y], left = INK;
        while (todo.length && left > 0) {
          todo.sort((a, b) => Math.hypot(a.x - at[0], a.y - at[1]) - Math.hypot(b.x - at[0], b.y - at[1]));
          // not always the nearest: or all bots would meet at the same ball every turn
          const b = todo.splice(todo.length > 1 && rng() < 0.3 ? 1 : 0, 1)[0];
          pts.push([b.x, b.y]); left -= Math.hypot(b.x - at[0], b.y - at[1]); at = [b.x, b.y];
        }
        return pts;
      }
    };
    // magnets start on a ring around the middle
    (o.players || []).forEach((id, i, all) => {
      const a = -Math.PI / 2 + i * Math.PI * 2 / all.length, t = add(id);
      const x = W / 2 + Math.cos(a) * 380, y = H / 2 + Math.sin(a) * 200;
      if (!hitsWall(walls, x, y, TOKEN_R + 8)) { t.x = x; t.y = y; }
    });
    plan();
    out = [];
    return r;
  }

  const api = {
    CONST: { W, H, TOKEN_R, BALL_R, GUARD_R, SPEED, INK, GUARD_FROM, GUARD_TWO, GOLD_PTS, READY_MS, SHOW_MS, RUN_MAX_MS, APART, STEP },
    LAYOUTS, create, clip, lengthOf, along, hitsWall, mulberry32
  };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.SpielzugRules = api;
})(typeof window !== 'undefined' ? window : globalThis);
