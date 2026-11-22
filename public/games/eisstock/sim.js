// ===== Eisstock simulation: everybody slides stones onto the same sheet of ice at the same time =====
// Runs in the browser (window.EisstockSim) and in Node (tests). No drawing, no shell.
// A sheet of ice seen from above, the house (three rings) in its upper half. Every player has a place on the
// base line at the bottom and a few stones per end. Stones slide, slow down, knock each other away, bounce off
// the side boards and are lost if they leave the sheet at the far end. When all stones lie still, every stone
// touching a ring scores (3 / 2 / 1 from the inside out) and the stone closest to the centre gets a bonus.
(function (root) {
  const CONST = {
    W: 960, H: 540, STEP: 1 / 120,
    R: 20,                               // a stone
    HOUSE: { x: 480, y: 178 },
    RINGS: [30, 72, 118], PTS: [3, 2, 1], NEAREST: 2,
    BASE_Y: 492,                         // where stones start
    VMIN: 150, VMAX: 700,                // speed of the gentlest and of the hardest push
    FRICTION: 230,                       // px/s² the ice takes away
    BOUNCE: 0.9, BOARD: 0.55,            // what is left after stone hits stone / stone hits board
    MAX_ANGLE: 1.2,                      // how far off straight ahead a push may point (rad)
    RELOAD_MS: 900,                      // until the next stone is ready
    COUNT_MS: 2500, ROUND_MS: 40000, SETTLE_MS: 700, SHOW_MS: 5500,
    STILL: 6                             // slower than this is lying still
  };

  function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  // which ring a stone at this distance from the centre touches (0 inner … 2 outer, −1 none)
  function ringOf(d) { for (let i = 0; i < CONST.RINGS.length; i++) if (d - CONST.R <= CONST.RINGS[i]) return i; return -1; }
  // where the n places on the base line are
  const slotX = (slot, n) => CONST.W * (slot + 1) / (n + 1);

  function create(opts) {
    opts = opts || {};
    const C = CONST;
    const state = {
      phase: 'count', round: 1, rounds: Math.max(1, opts.rounds || 4), perRound: Math.max(1, opts.stones || 3),
      left: C.COUNT_MS, still: 0, stones: [], players: [], winners: [], acc: 0, serial: 0
    };
    const fresh = (id) => ({ id, pts: 0, left: state.perRound, reload: 0, gain: null });
    (opts.players || []).forEach(id => state.players.push(fresh(id)));
    const player = (id) => state.players.find(p => p.id === id) || null;
    // places rotate by one every end, so that nobody keeps the edge
    const slotOf = (id) => { const i = state.players.findIndex(p => p.id === id), n = state.players.length; return i < 0 ? 0 : (i + state.round - 1) % n; };
    const startX = (id) => slotX(slotOf(id), state.players.length);
    const moving = () => state.stones.some(s => !s.out && Math.hypot(s.vx, s.vy) > C.STILL);

    function score(events) {
      const live = state.stones.filter(s => !s.out);
      let best = Infinity;
      live.forEach(s => { s.d = Math.hypot(s.x - C.HOUSE.x, s.y - C.HOUSE.y); s.ring = ringOf(s.d); s.pts = s.ring < 0 ? 0 : C.PTS[s.ring]; s.near = false; if (s.ring >= 0) best = Math.min(best, s.d); });
      live.forEach(s => { if (s.ring >= 0 && s.d <= best + 1e-6) { s.near = true; s.pts += C.NEAREST; } });
      state.players.forEach(p => {
        const mine = live.filter(s => s.id === p.id);
        p.gain = { pts: mine.reduce((a, s) => a + s.pts, 0), stones: mine.filter(s => s.pts > 0).length, near: mine.some(s => s.near) };
        p.pts += p.gain.pts;
      });
      state.phase = 'show'; state.left = C.SHOW_MS;
      events.push({ t: 'score', any: state.players.some(p => p.gain.pts > 0) });
    }

    function collide(events) {
      const list = state.stones;
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        if (a.out || b.out) continue;
        let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
        if (d >= C.R * 2) continue;
        if (d < 1e-6) { dx = 1; dy = 0; d = 1; }
        const nx = dx / d, ny = dy / d, push = (C.R * 2 - d) / 2;
        a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push;
        const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (rel >= 0) continue;                       // already moving apart
        const k = -(1 + C.BOUNCE) * rel / 2;
        a.vx -= k * nx; a.vy -= k * ny; b.vx += k * nx; b.vy += k * ny;
        if (-rel > 40) events.push({ t: 'hit', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, v: -rel });
      }
    }

    function tick(events) {
      const dt = C.STEP;
      if (state.phase === 'count') { state.left -= dt * 1000; if (state.left <= 0) { state.phase = 'play'; state.left = C.ROUND_MS; state.still = 0; events.push({ t: 'go' }); } return; }
      if (state.phase === 'show') {
        state.left -= dt * 1000;
        if (state.left <= 0) {
          if (state.round >= state.rounds) {
            const top = Math.max(0, ...state.players.map(p => p.pts));
            state.winners = top > 0 ? state.players.filter(p => p.pts === top).map(p => p.id) : [];
            state.phase = 'over'; state.left = 0;
            events.push({ t: 'over', winners: state.winners.slice() });
          } else {
            state.round++; state.stones = []; state.phase = 'count'; state.left = C.COUNT_MS;
            state.players.forEach(p => { p.left = state.perRound; p.reload = 0; p.gain = null; });
            events.push({ t: 'deal' });
          }
        }
        return;
      }
      if (state.phase !== 'play') return;
      state.left -= dt * 1000;
      state.players.forEach(p => { p.reload = Math.max(0, p.reload - dt * 1000); });
      state.stones.forEach(s => {
        if (s.out) return;
        const v = Math.hypot(s.vx, s.vy);
        if (v > 0) { const nv = Math.max(0, v - C.FRICTION * dt); s.vx *= nv / v; s.vy *= nv / v; }
        s.x += s.vx * dt; s.y += s.vy * dt;
        if (s.x < C.R) { s.x = C.R; if (s.vx < 0) { if (-s.vx > 60) events.push({ t: 'board', x: s.x, y: s.y }); s.vx *= -C.BOARD; } }
        if (s.x > C.W - C.R) { s.x = C.W - C.R; if (s.vx > 0) { if (s.vx > 60) events.push({ t: 'board', x: s.x, y: s.y }); s.vx *= -C.BOARD; } }
        if (s.y > C.H - C.R) { s.y = C.H - C.R; if (s.vy > 0) { if (s.vy > 60) events.push({ t: 'board', x: s.x, y: s.y }); s.vy *= -C.BOARD; } }
        if (s.y < 0) { s.out = true; s.vx = s.vy = 0; events.push({ t: 'out', id: s.id, x: s.x }); }
      });
      collide(events);
      // time up: stones not pushed yet stay in the hand
      if (state.left <= 0) state.players.forEach(p => { p.left = 0; });
      if (state.players.every(p => p.left === 0) && !moving()) { state.still += dt * 1000; if (state.still >= C.SETTLE_MS) score(events); } else state.still = 0;
    }

    return {
      state, player, slotOf, startX, moving,
      add(id) { if (player(id)) return; const p = fresh(id); if (state.phase !== 'count' && state.phase !== 'play') p.left = 0; state.players.push(p); },
      remove(id) { state.players = state.players.filter(p => p.id !== id); state.stones = state.stones.filter(s => s.id !== id); },
      // push a stone: (dx, dy) is the direction on the phone (up is towards the house), power 0 … 1
      flick(id, dx, dy, power) {
        const p = player(id);
        if (!p || state.phase !== 'play' || p.left <= 0 || p.reload > 0) return null;
        if (![dx, dy, power].every(v => typeof v === 'number' && isFinite(v)) || power <= 0) return null;
        const ang = clamp(Math.atan2(dx, -dy), -C.MAX_ANGLE, C.MAX_ANGLE), sp = C.VMIN + clamp(power, 0, 1) * (C.VMAX - C.VMIN);
        const s = { n: ++state.serial, id, x: startX(id), y: C.BASE_Y, vx: Math.sin(ang) * sp, vy: -Math.cos(ang) * sp, out: false, pts: 0, near: false, ring: -1, d: 0 };
        state.stones.push(s);
        p.left--; p.reload = C.RELOAD_MS; state.still = 0;
        return { t: 'flick', id, x: s.x, y: s.y, power: clamp(power, 0, 1) };
      },
      // the push that would stop a stone from this player's place in the centre of the house: angle off straight ahead, power
      target(id) {
        const dx = C.HOUSE.x - startX(id), dy = C.BASE_Y - C.HOUSE.y, dist = Math.hypot(dx, dy);
        return { ang: Math.atan2(dx, dy), need: clamp((Math.sqrt(2 * C.FRICTION * dist) - C.VMIN) / (C.VMAX - C.VMIN), 0, 1) };
      },
      ranking() { return state.players.slice().sort((a, b) => b.pts - a.pts || a.id - b.id); },
      step(dt) {
        const events = [];
        if (state.phase === 'over') return events;
        state.acc += Math.max(0, Math.min(0.1, dt));
        while (state.acc >= C.STEP) { state.acc -= C.STEP; tick(events); if (state.phase === 'over') break; }
        return events;
      },
      // for the dev pages' bots: a push that would stop at the centre of the house, give or take
      aim(id, rng) {
        const r = rng || Math.random, x = startX(id), dx = C.HOUSE.x - x + (r() - 0.5) * 150, dy = C.HOUSE.y - C.BASE_Y + (r() - 0.5) * 150;
        const dist = Math.hypot(dx, dy), v = Math.sqrt(2 * C.FRICTION * dist) * (0.85 + r() * 0.4);
        return { x: dx / dist, y: dy / dist, p: clamp((v - C.VMIN) / (C.VMAX - C.VMIN), 0.02, 1) };
      }
    };
  }

  const api = { CONST, create, ringOf, slotX, mulberry32 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.EisstockSim = api;
})(typeof window !== 'undefined' ? window : globalThis);
