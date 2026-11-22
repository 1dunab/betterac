// ===== Münzjagd simulation: tiles, running and jumping, the coin, stomping, bots =====
// No DOM, so it runs in Node (test-muenzjagd.js). Fixed ticks of 1/120 s, one seed for everything random.
// Positions are pixels of the 960 × 544 world; a figure's (x, y) is the middle of its feet. The world wraps
// sideways, and who falls out at the bottom comes back in at the top.
(function (root) {
  const LV = root.MuenzjagdLevels || require('./levels.js');
  const T = LV.T, COLS = LV.COLS, ROWS = LV.ROWS, W = COLS * T, H = ROWS * T;

  // ---- tunables (honest guesses until real people have played) ----
  const PW = 20, PH = 34;                                  // a figure's box
  const GRAVITY = 2200, JUMP_V = 715, HOP_CUT = 0.45, MAX_FALL = 900;   // a full jump reaches about 116 px (3.6 tiles)
  const RUN = 250, ACC_GROUND = 2600, ACC_AIR = 1600, FRICTION = 2400, AIR_FRICTION = 500;
  const COYOTE = 0.09, BUFFER = 0.12;                      // s: jump a moment after the edge / a moment before landing
  const SPRING_V = 1000;                                   // about 7 tiles up
  const STOMP_V = 520, STOMP_BAND = 14, STOMP_SPEED = 120, SQUASH_MS = 1200, SAFE_MS = 900;
  const COIN_R = 13, PER_COIN = 4;                         // one coin on the field per four figures
  const COUNT_MS = 3000, NEXT_COIN_MS = 450, FAR = 280;    // a new coin appears this far from everybody, if it can
  const TOP_FALL = 420;                                    // fastest fall when coming back in at the top
  const STEP = 1 / 120;

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const mod = (a, n) => ((a % n) + n) % n;
  const wrapDx = (a, b) => { const d = mod(a - b, W); return d > W / 2 ? d - W : d; };   // the short way from b to a
  const approach = (v, to, by) => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));

  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  // a level's rows → tiles to collide with, coin places and starting places
  function parse(key) {
    const def = LV.LEVELS[key] || LV.LEVELS[LV.KEYS[0]], spots = [], spawns = [];
    const grid = def.rows.map((row, r) => row.split('').map((ch, c) => {
      if (ch === 'o') spots.push({ x: c * T + T / 2, y: r * T + T / 2 });
      if (ch === 'p') spawns.push({ x: c * T + T / 2, y: (r + 1) * T });
      return ch === '#' || ch === '=' || ch === '^' ? ch : '.';
    }));
    return { key: LV.LEVELS[key] ? key : LV.KEYS[0], label: def.label, grid, spots, spawns };
  }

  // o: { players: [ids], level, target, seed }
  function create(o) {
    const rng = mulberry32((o.seed === undefined ? Date.now() : o.seed) | 0);
    const level = parse(o.level);
    const tile = (c, r) => (r < 0 || r >= ROWS ? '.' : level.grid[r][mod(c, COLS)]);
    const state = {
      level: level.key, phase: 'count', time: 0, count: COUNT_MS, target: Math.max(1, o.target | 0 || 10),
      players: [], coins: [], due: [], lastSpot: -1, winner: null
    };
    let out = [], acc = 0;
    const player = (id) => state.players.find(p => p.id === id) || null;

    function add(id) {
      if (player(id)) return player(id);
      // the starting place with the most room around it
      const room = (s) => Math.min(Infinity, ...state.players.map(p => Math.hypot(wrapDx(s.x, p.x), s.y - p.y)));
      const sp = level.spawns.slice().sort((a, b) => room(b) - room(a))[0];
      const p = {
        id, x: sp.x, y: sp.y, vx: 0, vy: 0, dir: sp.x < W / 2 ? 1 : -1, ground: true,
        ix: 0, jump: false, press: false, rising: false, coyote: 0, buffer: 0,
        squash: 0, safe: 0, coins: 0, stomps: 0, run: 0
      };
      state.players.push(p);
      return p;
    }
    function remove(id) { state.players = state.players.filter(p => p.id !== id); }
    function input(id, ix, jump) {
      const p = player(id);
      if (!p) return;
      p.ix = ix > 0.3 ? 1 : ix < -0.3 ? -1 : 0;
      jump = !!jump;
      if (jump && !p.jump) p.press = true;
      p.jump = jump;
    }

    function move(p, h, playing) {
      const ms = h * 1000, stunned = p.squash > 0;
      if (stunned) { p.squash -= ms; if (p.squash <= 0) { p.squash = 0; p.safe = SAFE_MS; } }
      else if (p.safe > 0) p.safe = Math.max(0, p.safe - ms);
      const free = playing && !stunned, ix = free ? p.ix : 0;
      if (ix) { p.vx = approach(p.vx, ix * RUN, (p.ground ? ACC_GROUND : ACC_AIR) * h); p.dir = ix; }
      else p.vx = approach(p.vx, 0, (p.ground ? FRICTION : AIR_FRICTION) * h);
      if (stunned) p.vx = 0;

      // jumping: a press counts a moment before landing, the ground a moment after leaving it
      p.coyote = p.ground ? COYOTE : Math.max(0, p.coyote - h);
      if (p.press) { p.press = false; p.buffer = free ? BUFFER : 0; } else p.buffer = Math.max(0, p.buffer - h);
      if (free && p.buffer > 0 && p.coyote > 0) {
        p.vy = -JUMP_V; p.ground = false; p.coyote = 0; p.buffer = 0; p.rising = true;
        out.push({ t: 'jump', id: p.id });
      }
      if (p.rising && (!p.jump || p.vy >= 0)) { if (p.vy < 0) p.vy *= HOP_CUT; p.rising = false; }   // let go early: a short hop
      p.vy = Math.min(MAX_FALL, p.vy + GRAVITY * h);

      // sideways: solid tiles stop, platforms and springs do not
      let nx = p.x + p.vx * h;
      if (p.vx !== 0) {
        const c = Math.floor((nx + Math.sign(p.vx) * PW / 2) / T);
        const r0 = Math.floor((p.y - PH) / T), r1 = Math.floor((p.y - 0.01) / T);
        for (let r = r0; r <= r1; r++) if (tile(c, r) === '#') {
          nx = p.vx > 0 ? c * T - PW / 2 - 0.01 : (c + 1) * T + PW / 2 + 0.01; p.vx = 0; break;
        }
      }
      if (p.ground) p.run += Math.abs(nx - p.x);
      p.x = nx;

      // up and down
      let ny = p.y + p.vy * h;
      const was = p.ground, c0 = Math.floor((p.x - PW / 2 + 0.5) / T), c1 = Math.floor((p.x + PW / 2 - 0.5) / T);
      p.ground = false;
      if (p.vy > 0) {
        // land on what the feet come down onto from above (that is what lets you jump up through a platform)
        const r = Math.floor(ny / T);
        if (p.y <= r * T + 0.01) for (let c = c0; c <= c1; c++) {
          const t = tile(c, r);
          if (t === '#' || t === '=') {
            if (!was && p.vy > 300) out.push({ t: 'land', id: p.id });
            ny = r * T; p.vy = 0; p.ground = true; break;
          }
        }
      } else if (p.vy < 0) {
        const r = Math.floor((ny - PH) / T);
        for (let c = c0; c <= c1; c++) if (tile(c, r) === '#') { ny = (r + 1) * T + PH + 0.01; p.vy = 0; p.rising = false; break; }
      }
      if (p.ground && tile(Math.floor(p.x / T), Math.floor((ny - 1) / T)) === '^') {
        p.vy = -SPRING_V; p.ground = false; p.rising = false; p.coyote = 0;
        out.push({ t: 'spring', id: p.id });
      }
      if (ny - PH > H) { ny = 0; p.vy = Math.min(p.vy, TOP_FALL); out.push({ t: 'fall', id: p.id }); }
      p.y = ny;
      p.x = mod(p.x, W);
    }

    // who comes down on somebody's head flattens them for a moment and bounces off. Only somebody who is
    // falling does that: jumping up into the feet of somebody standing above must not flatten the jumper
    function stomps() {
      for (const a of state.players) for (const b of state.players) {
        if (a === b || a.squash > 0 || b.squash > 0 || b.safe > 0) continue;
        const top = b.y - PH;
        if (a.vy > STOMP_SPEED && a.vy > b.vy && a.y >= top - 2 && a.y <= top + STOMP_BAND && Math.abs(wrapDx(a.x, b.x)) < PW) {
          b.squash = SQUASH_MS; b.vx = 0; b.rising = false;
          a.y = top; a.vy = -(a.jump ? JUMP_V * 0.92 : STOMP_V); a.ground = false; a.rising = false; a.stomps++;
          out.push({ t: 'stomp', by: a.id, id: b.id });
        }
      }
    }

    function placeCoin() {
      const free = level.spots.map((s, i) => i).filter(i => i !== state.lastSpot && !state.coins.some(k => k.spot === i));
      if (!free.length) return;
      const dist = (i) => Math.min(Infinity, ...state.players.map(p => Math.hypot(wrapDx(level.spots[i].x, p.x), level.spots[i].y - (p.y - PH / 2))));
      const far = free.filter(i => dist(i) >= FAR);
      const pick = far.length ? far[Math.floor(rng() * far.length)] : free.sort((a, b) => dist(b) - dist(a))[0];
      const s = level.spots[pick];
      state.coins.push({ x: s.x, y: s.y, spot: pick, born: state.time });
      out.push({ t: 'newcoin', x: s.x, y: s.y });
    }
    function coins() {
      for (let i = state.coins.length - 1; i >= 0; i--) {
        const k = state.coins[i];
        let who = null, best = COIN_R;
        for (const p of state.players) {
          if (p.squash > 0) continue;
          const d = Math.hypot(Math.max(0, Math.abs(wrapDx(p.x, k.x)) - PW / 2), k.y - clamp(k.y, p.y - PH, p.y));
          if (d < best) { best = d; who = p; }
        }
        if (!who) continue;
        state.coins.splice(i, 1); state.lastSpot = k.spot; who.coins++;
        out.push({ t: 'coin', id: who.id, n: who.coins, x: k.x, y: k.y });
        if (who.coins >= state.target) { state.phase = 'over'; state.winner = who.id; state.due = []; out.push({ t: 'win', id: who.id }); return; }
        state.due.push(state.time + NEXT_COIN_MS);
      }
      const want = Math.max(1, Math.ceil(state.players.length / PER_COIN));
      while (state.coins.length + state.due.length < want) state.due.push(state.time);
      state.due = state.due.filter(at => { if (at > state.time) return true; if (state.coins.length < want) placeCoin(); return false; });
    }

    function tick() {
      state.time += STEP * 1000;
      if (state.phase === 'count') {
        const before = Math.ceil(state.count / 1000);
        state.count -= STEP * 1000;
        if (state.count <= 0) { state.count = 0; state.phase = 'play'; out.push({ t: 'go' }); }
        else if (Math.ceil(state.count / 1000) < before) out.push({ t: 'beep' });
      }
      const playing = state.phase === 'play';
      for (const p of state.players) move(p, STEP, playing);
      if (playing) { stomps(); coins(); }
    }

    const sim = {
      state, level, tile, player, add, remove, input,
      // advance by dt seconds; returns what happened: jump, land, spring, fall, stomp, coin, newcoin, beep, go, win
      step(dt) {
        acc += Math.min(0.1, dt);
        while (acc >= STEP) { tick(); acc -= STEP; }
        const ev = out; out = [];
        return ev;
      },
      ranking: () => state.players.slice().sort((a, b) => b.coins - a.coins || b.stomps - a.stomps || a.id - b.id),
      // a simple bot presses the buttons for one figure (dev page, cover picture, tests). Call a few times a second.
      think(id) {
        const p = player(id);
        if (!p) return;
        const b = p.bot || (p.bot = { wander: 0, dir: 1, checkAt: 0, best: Infinity });
        const k = state.coins.slice().sort((m, n) => Math.abs(wrapDx(m.x, p.x)) + Math.abs(m.y - p.y) * 1.5 - Math.abs(wrapDx(n.x, p.x)) - Math.abs(n.y - p.y) * 1.5)[0];
        if (!k) { input(id, 0, false); return; }
        const dx = wrapDx(k.x, p.x), up = (p.y - PH / 2) - k.y, far = Math.abs(dx) + Math.abs(up);
        // no progress for a while: run somewhere else, jumping
        if (state.time >= b.checkAt) {
          if (far > b.best - 24) { b.wander = state.time + 900 + rng() * 900; b.dir = rng() < 0.5 ? -1 : 1; }
          b.best = far; b.checkAt = state.time + 2200;
        }
        let ix = Math.abs(dx) > 8 ? Math.sign(dx) : 0, hop = false;
        if (state.time < b.wander) { ix = b.dir; hop = true; }
        else if (up > 28) { hop = true; if (!ix) ix = b.dir; }                       // the coin is higher: up through the platforms
        else if (up < -28 && Math.abs(dx) < 40) ix = b.dir;                         // it is below: off the edge
        const ahead = Math.floor((p.x + ix * (PW / 2 + 10)) / T), feet = Math.floor((p.y - 1) / T);
        if (ix && tile(ahead, feet) === '#') hop = true;                             // a wall
        if (ix && feet === ROWS - 2 && tile(ahead, feet + 1) === '.' && up > -28) hop = true;   // a gap in the floor
        input(id, ix, (hop && p.ground) || (p.jump && p.vy < 0));
      }
    };
    (o.players || []).forEach(add);
    return sim;
  }

  const api = {
    CONST: { T, COLS, ROWS, W, H, PW, PH, GRAVITY, JUMP_V, RUN, SPRING_V, STOMP_V, SQUASH_MS, SAFE_MS, COIN_R, PER_COIN, COUNT_MS, NEXT_COIN_MS, FAR, STEP },
    LEVELS: LV.LEVELS, KEYS: LV.KEYS, create, parse, wrapDx, mulberry32
  };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.MuenzjagdSim = api;
})(typeof window !== 'undefined' ? window : globalThis);
