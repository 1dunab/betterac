// ===== Maskenball simulation: jewel thieves hiding among identical guests =====
// Runs in the browser (window.MaskenballSim) and in Node (tests). No drawing, no shell.
// A ballroom full of masked guests who all look the same. Every player steers one of them and nobody else
// knows which. Walk past all five show cases to take a jewel from each (a case chimes when a player takes
// from it: a hint for everybody who is watching). Tear the mask off a figure you suspect: a player is out for
// the round, a harmless guest faints and YOUR mask comes off instead. First to five jewels wins the round,
// or whoever is the last one standing, or whoever has the most jewels when the time is up.
(function (root) {
  const CONST = {
    W: 960, H: 540, PAD: 26,       // the hall; figures keep PAD away from the walls
    STEP: 1 / 120,
    SPEED: 80,                     // everybody strolls at the same pace
    DEAD: 0.35,                    // how far the stick has to be pushed
    CASE_R: 36,                    // this close to a show case takes its jewel
    REACH: 48,                     // how far an arm reaches for a mask
    SHOTS: 2,                      // masks a player may tear off per round
    STRIKE_CD: 900,
    COUNT_MS: 4000, SHOW_MS: 5000,
    FAINT_MS: 2600,                // a fainted guest lies this long, then a new one walks in
    SPOT_SPEED: 260                // the spotlight of somebody who is out
  };
  // five show cases: a pentagon, clear of the walls
  const CASES = [[480, 96], [806, 214], [690, 446], [270, 446], [154, 214]];

  function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  // how many figures are in the hall, players included
  const crowd = (n) => clamp(16 + n * 2, 18, 32);

  function create(opts) {
    opts = opts || {};
    const rng = mulberry32(opts.seed === undefined ? (Math.random() * 1e9) | 0 : opts.seed);
    const C = CONST, rnd = (a, b) => a + rng() * (b - a);
    const state = {
      phase: 'count', round: 0, left: C.COUNT_MS, roundMs: Math.max(10, opts.roundSec || 90) * 1000, target: Math.max(1, opts.wins || 3),
      figs: [], players: [], cases: CASES.map(c => ({ x: c[0], y: c[1] })), roundWinners: [], reason: '', winners: [], acc: 0, clock: 0
    };
    const player = (id) => state.players.find(p => p.id === id) || null;
    const freshPlayer = (id) => ({ id, fig: -1, gems: CASES.map(() => false), n: 0, shots: C.SHOTS, exposed: false, out: false, by: null, wins: 0, ix: 0, iy: 0, cd: 0, spot: { x: C.W / 2, y: C.H / 2 }, waiting: false });
    (opts.players || []).forEach(id => state.players.push(freshPlayer(id)));

    const spotFree = () => ({ x: rnd(C.PAD + 20, C.W - C.PAD - 20), y: rnd(C.PAD + 30, C.H - C.PAD - 10) });
    // where a guest strolls next: often up to a show case, like somebody admiring it (or stealing from it)
    function aim(f) {
      if (rng() < 0.38) {
        const c = state.cases[Math.floor(rng() * state.cases.length)], a = rng() * 6.283, d = rnd(8, C.CASE_R + 14);
        f.tx = clamp(c.x + Math.cos(a) * d, C.PAD, C.W - C.PAD); f.ty = clamp(c.y + Math.sin(a) * d, C.PAD, C.H - C.PAD);
      } else { const p = spotFree(); f.tx = p.x; f.ty = p.y; }
    }
    function guest(x, y) { const f = { x, y, vx: 0, vy: 0, face: rng() < 0.5 ? 1 : -1, pid: 0, st: 'ok', t: 0, wait: rnd(0.2, 3.2), tx: x, ty: y, walk: false }; return f; }

    function deal() {
      state.round++; state.phase = 'count'; state.left = C.COUNT_MS; state.roundWinners = []; state.reason = '';
      const total = crowd(state.players.length);
      state.figs = [];
      for (let i = 0; i < total; i++) {
        // not on top of a show case, and not on top of each other
        let p = spotFree();
        for (let k = 0; k < 40 && (state.cases.some(c => Math.hypot(c.x - p.x, c.y - p.y) < C.CASE_R + 30) || state.figs.some(f => Math.hypot(f.x - p.x, f.y - p.y) < 34)); k++) p = spotFree();
        state.figs.push(guest(p.x, p.y));
      }
      const order = state.figs.map((f, i) => i);
      for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = order[i]; order[i] = order[j]; order[j] = t; }
      state.players.forEach((p, i) => {
        p.fig = order[i]; state.figs[p.fig].pid = p.id;
        p.gems = CASES.map(() => false); p.n = 0; p.shots = C.SHOTS; p.exposed = false; p.out = false; p.by = null; p.ix = 0; p.iy = 0; p.cd = 0; p.waiting = false;
        p.spot = { x: state.figs[p.fig].x, y: state.figs[p.fig].y };
      });
    }
    deal();

    const alive = () => state.players.filter(p => !p.out && !p.waiting);
    function endRound(winners, reason, events) {
      state.phase = 'show'; state.left = C.SHOW_MS; state.roundWinners = winners.map(p => p.id); state.reason = reason;
      winners.forEach(p => { p.wins++; });
      events.push({ t: 'round', winners: state.roundWinners.slice(), reason });
    }
    function judge(events) {
      if (state.phase !== 'play') return;
      const done = state.players.filter(p => !p.out && p.n >= CASES.length);
      if (done.length) { endRound(done, 'gems', events); return; }
      const live = alive(), playing = state.players.filter(p => !p.waiting);
      if (playing.length >= 2 && live.length === 1) { endRound(live, 'last', events); return; }
      if (playing.length >= 1 && live.length === 0) { endRound([], 'none', events); return; }
      if (state.left <= 0) {
        const top = Math.max(0, ...live.map(p => p.n)), best = live.filter(p => p.n === top);
        endRound(top > 0 && best.length === 1 ? best : [], 'time', events);
      }
    }

    function tick(events) {
      const dt = C.STEP;
      state.clock += dt * 1000;
      if (state.phase === 'count') {
        state.left -= dt * 1000;
        if (state.left <= 0) { state.phase = 'play'; state.left = state.roundMs; events.push({ t: 'go' }); }
        return;
      }
      if (state.phase === 'show') {
        state.left -= dt * 1000;
        if (state.left <= 0) {
          const top = Math.max(0, ...state.players.map(p => p.wins));
          if (top >= state.target) {
            state.winners = state.players.filter(p => p.wins === top).map(p => p.id);
            state.phase = 'over'; state.left = 0;
            events.push({ t: 'over', winners: state.winners.slice() });
          } else { deal(); events.push({ t: 'deal' }); }
        }
        return;
      }
      if (state.phase !== 'play') return;
      state.left -= dt * 1000;
      // guests stroll, stop, stroll on
      state.figs.forEach(f => {
        if (f.st === 'down') { f.t -= dt * 1000; f.vx = f.vy = 0; if (f.t <= 0 && !f.pid) { const side = rng() < 0.5; Object.assign(f, guest(side ? C.PAD : C.W - C.PAD, rnd(C.H * 0.3, C.H * 0.8)), { wait: 0 }); aim(f); f.walk = true; } return; }
        if (f.pid) return;
        if (!f.walk) { f.vx = f.vy = 0; f.wait -= dt; if (f.wait <= 0) { aim(f); f.walk = true; } return; }
        const dx = f.tx - f.x, dy = f.ty - f.y, d = Math.hypot(dx, dy);
        if (d < C.SPEED * dt) { f.x = f.tx; f.y = f.ty; f.walk = false; f.wait = rng() < 0.25 ? rnd(0.15, 0.6) : rnd(0.6, 3.4); f.vx = f.vy = 0; return; }
        f.vx = dx / d * C.SPEED; f.vy = dy / d * C.SPEED;
        f.x += f.vx * dt; f.y += f.vy * dt;
        if (Math.abs(f.vx) > 8) f.face = f.vx > 0 ? 1 : -1;
      });
      // players: the same pace, wherever the stick points
      state.players.forEach(p => {
        p.cd = Math.max(0, p.cd - dt * 1000);
        const m = Math.hypot(p.ix, p.iy);
        if (p.out || p.waiting) {
          if (m > C.DEAD) { p.spot.x = clamp(p.spot.x + p.ix / m * C.SPOT_SPEED * dt, 0, C.W); p.spot.y = clamp(p.spot.y + p.iy / m * C.SPOT_SPEED * dt, 0, C.H); }
          return;
        }
        const f = state.figs[p.fig];
        if (!f) return;
        if (m > C.DEAD) {
          f.vx = p.ix / m * C.SPEED; f.vy = p.iy / m * C.SPEED;
          f.x = clamp(f.x + f.vx * dt, C.PAD, C.W - C.PAD); f.y = clamp(f.y + f.vy * dt, C.PAD, C.H - C.PAD);
          if (Math.abs(f.vx) > 8) f.face = f.vx > 0 ? 1 : -1;
        } else f.vx = f.vy = 0;
        state.cases.forEach((c, i) => {
          if (!p.gems[i] && Math.hypot(c.x - f.x, c.y - f.y) <= C.CASE_R) { p.gems[i] = true; p.n++; events.push({ t: 'ding', id: p.id, c: i, x: c.x, y: c.y, n: p.n }); }
        });
      });
      judge(events);
    }

    return {
      state, player, alive, crowd,
      add(id) {
        if (player(id)) return;
        const p = freshPlayer(id);
        p.waiting = true;   // in from the next round; until then: a spotlight
        state.players.push(p);
      },
      // the figure of somebody who leaves walks on as a guest
      remove(id) {
        const p = player(id);
        if (!p) return [];
        const f = state.figs[p.fig];
        if (f && f.pid === id) { f.pid = 0; if (f.st === 'ok') { f.walk = false; f.wait = rnd(0.3, 1.5); } else f.t = Math.min(f.t, C.FAINT_MS); }
        state.players = state.players.filter(k => k !== p);
        const events = [];
        judge(events);
        return events;
      },
      input(id, ix, iy) {
        const p = player(id);
        if (!p) return;
        p.ix = typeof ix === 'number' && isFinite(ix) ? clamp(ix, -1, 1) : 0;
        p.iy = typeof iy === 'number' && isFinite(iy) ? clamp(iy, -1, 1) : 0;
      },
      // tear the mask off the nearest figure within reach
      strike(id) {
        const p = player(id), events = [];
        if (!p || state.phase !== 'play' || p.out || p.waiting || p.cd > 0 || p.shots <= 0) return events;
        const me = state.figs[p.fig];
        let best = null, bd = C.REACH;
        state.figs.forEach(f => { if (f === me || f.st !== 'ok') return; const d = Math.hypot(f.x - me.x, f.y - me.y); if (d <= bd) { bd = d; best = f; } });
        p.cd = C.STRIKE_CD;
        if (!best) { events.push({ t: 'strike', id, x: me.x, y: me.y, hit: 'none' }); return events; }
        p.shots--;
        me.face = best.x >= me.x ? 1 : -1;
        best.st = 'down'; best.t = C.FAINT_MS; best.vx = best.vy = 0;
        if (best.pid) {
          const v = player(best.pid);
          v.out = true; v.by = id; v.spot = { x: best.x, y: best.y }; best.t = Infinity;
          events.push({ t: 'strike', id, x: me.x, y: me.y, tx: best.x, ty: best.y, hit: 'player', target: v.id });
          events.push({ t: 'out', id: v.id, by: id });
        } else {
          p.exposed = true;
          events.push({ t: 'strike', id, x: me.x, y: me.y, tx: best.x, ty: best.y, hit: 'guest' });
          events.push({ t: 'exposed', id });
        }
        judge(events);
        return events;
      },
      // where everybody stands, and which one is `id` (for the phone's little map)
      snapshot(id) {
        const p = player(id);
        return { figs: state.figs.map(f => [Math.round(f.x), Math.round(f.y)]), me: p && !p.waiting ? p.fig : -1 };
      },
      ranking() { return state.players.slice().sort((a, b) => b.wins - a.wins || a.id - b.id); },
      step(dt) {
        const events = [];
        if (state.phase === 'over') return events;
        state.acc += Math.max(0, Math.min(0.1, dt));
        while (state.acc >= C.STEP) { state.acc -= C.STEP; tick(events); if (state.phase === 'over') break; }
        return events;
      },
      // a guest's idea of where to go, for the dev pages' bots: the nearest show case not yet robbed
      think(id) {
        const p = player(id), f = p && state.figs[p.fig];
        if (!p || !f || p.out || p.waiting) return [0, 0];
        let best = null, bd = Infinity;
        state.cases.forEach((c, i) => { if (p.gems[i]) return; const d = Math.hypot(c.x - f.x, c.y - f.y); if (d < bd) { bd = d; best = c; } });
        if (!best) return [0, 0];
        return [(best.x - f.x) / bd, (best.y - f.y) / bd];
      }
    };
  }

  const api = { CONST, CASES, create, crowd, mulberry32 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MaskenballSim = api;
})(typeof window !== 'undefined' ? window : globalThis);
