// ===== Schätzbörse rules: guess a number, then bet on whose guess is closest =====
// Runs in the browser (window.SchaetzRules) and in Node (tests). No drawing, no shell.
// One question goes guess → bet → reveal. Everybody types a number in secret; then all guesses lie open as
// cards, sorted, and everybody puts two chips on the cards they believe in. The card closest to the truth wins:
// its owners score, and every chip on it pays the card's odds (cards at the edges pay more than the middle).
// With fewer than four guesses the house fills up (an octopus, an owl, a robot: one of them is usually close).
(function (root) {
  const CONST = {
    CHIPS: 2,            // chips per player and question
    BEST: 3,             // points for owning the closest card
    EXACT: 2,            // on top of that for hitting the number exactly
    ODDS_MAX: 5,
    FILL_TO: 4,          // the house guesses until there are this many guesses
    READY_MS: 700,       // once everybody is done, the phase ends this soon
    REVEAL_MS: 10500,
    MAX: 999999999999
  };
  const HOUSE = [{ id: -1, name: 'Die Krake', icon: '🐙' }, { id: -2, name: 'Die Eule', icon: '🦉' }, { id: -3, name: 'Der Roboter', icon: '🤖' }];
  const SPREADS = [0.1, 0.35, 0.8], YEARS = [4, 25, 90];

  function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  // what a card pays per chip: 2 in the middle of the row, one more with every step outwards
  function oddsOf(i, n) { return Math.min(CONST.ODDS_MAX, 2 + Math.floor(Math.abs(i - (n - 1) / 2))); }
  // a number the way people guess it: two leading digits, the rest zeros
  function human(v) { v = Math.round(v); if (v < 100) return v; const m = Math.pow(10, Math.floor(Math.log10(v)) - 1); return Math.round(v / m) * m; }
  // 1665 → "1.665"; a year stays as it is
  function fmt(v, year) { const s = String(v); return year ? s : s.replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
  function valid(v) { return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= CONST.MAX; }

  function create(opts) {
    opts = opts || {};
    const rng = mulberry32(opts.seed === undefined ? (Math.random() * 1e9) | 0 : opts.seed);
    const questions = (opts.questions || []).slice();
    const house = opts.house !== false;
    const ms = Math.max(1, opts.sec || 30) * 1000;
    const state = {
      phase: 'guess', n: 0, total: questions.length, q: questions[0], final: false,
      left: ms, ms, since: 0, players: [], cards: [], winners: []
    };
    const fresh = (id) => ({ id, pts: 0, guess: null, bets: [], ready: false, gain: null });
    (opts.players || []).forEach(id => state.players.push(fresh(id)));
    const player = (id) => state.players.find(p => p.id === id) || null;
    const setFinal = () => { state.final = state.total > 1 && state.n === state.total - 1; };
    setFinal();

    function gauss() { let u = 0; while (u < 1e-9) u = rng(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.283185307 * rng()); }
    // one made-up guess around the truth; `wide` says how far off it tends to be (0 close, 2 wild)
    function houseGuess(q, wide, taken) {
      const year = q.k === 'jahr', hi = q.max !== undefined ? q.max : year ? new Date().getFullYear() : CONST.MAX, lo = q.a >= 1 ? 1 : 0;
      let v = q.a;
      for (let k = 0; k < 30; k++) {
        const grow = 1 + k * 0.15;
        v = year ? q.a + Math.round(YEARS[wide] * grow * gauss()) : human(q.a * Math.exp(SPREADS[wide] * grow * gauss()));
        v = Math.max(lo, Math.min(hi, v));
        if (!taken.has(v)) return v;
      }
      for (let d = 1; d < 1000; d++) { if (v + d <= hi && !taken.has(v + d)) return v + d; if (v - d >= lo && !taken.has(v - d)) return v - d; }
      return v;
    }

    function makeCards() {
      const list = state.players.filter(p => p.guess !== null).map(p => ({ id: p.id, v: p.guess }));
      if (house && state.q) {
        const taken = new Set(list.map(g => g.v)), order = [0, 1, 2];
        for (let i = 2; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = order[i]; order[i] = order[j]; order[j] = t; }
        for (let h = 0; h < HOUSE.length && list.length < CONST.FILL_TO; h++) {
          const v = houseGuess(state.q, order[h], taken);
          taken.add(v); list.push({ id: HOUSE[h].id, v });
        }
      }
      const by = new Map();
      list.forEach(g => { if (!by.has(g.v)) by.set(g.v, []); by.get(g.v).push(g.id); });
      const vals = Array.from(by.keys()).sort((a, b) => a - b);
      state.cards = vals.map((v, i) => ({ v, owners: by.get(v), odds: oddsOf(i, vals.length), win: false, chips: [] }));
    }

    function settle() {
      const a = state.q ? state.q.a : 0, mult = state.final ? 2 : 1;
      const best = state.cards.reduce((m, c) => Math.min(m, Math.abs(c.v - a)), Infinity);
      state.cards.forEach(c => { c.win = Math.abs(c.v - a) === best; c.chips = []; });
      state.players.forEach(p => {
        const g = { best: 0, exact: 0, chips: 0, mult, total: 0 };
        state.cards.forEach((c, i) => {
          if (c.win && c.owners.includes(p.id)) { g.best = CONST.BEST; if (c.v === a) g.exact = CONST.EXACT; }
          p.bets.forEach(b => { if (b === i) { c.chips.push(p.id); if (c.win) g.chips += c.odds; } });
        });
        g.total = (g.best + g.exact + g.chips) * mult;
        p.gain = g; p.pts += g.total;
      });
    }

    function everybody(test) { return state.players.length > 0 && state.players.every(test); }
    function hurry() {
      if (state.phase === 'guess' && everybody(p => p.guess !== null)) state.left = Math.min(state.left, CONST.READY_MS);
      if (state.phase === 'bet' && everybody(p => p.ready)) state.left = Math.min(state.left, CONST.READY_MS);
    }
    function ranking() { return state.players.slice().sort((a, b) => b.pts - a.pts || a.id - b.id); }

    function next(events) {
      if (state.phase === 'guess') {
        makeCards();
        state.phase = 'bet'; state.left = state.ms; state.since = 0;
        events.push({ t: 'bet' });
      } else if (state.phase === 'bet') {
        settle();
        state.phase = 'reveal'; state.left = CONST.REVEAL_MS; state.since = 0;
        events.push({ t: 'reveal', any: state.players.some(p => p.gain.total > 0) });
      } else if (state.phase === 'reveal') {
        if (state.n + 1 < state.total) {
          state.n++; state.q = questions[state.n]; setFinal();
          state.players.forEach(p => { p.guess = null; p.bets = []; p.ready = false; p.gain = null; });
          state.cards = [];
          state.phase = 'guess'; state.left = state.ms; state.since = 0;
          events.push({ t: 'ask' });
        } else {
          const top = Math.max(0, ...state.players.map(p => p.pts));
          state.winners = top > 0 ? state.players.filter(p => p.pts === top).map(p => p.id) : [];
          state.phase = 'over'; state.left = 0; state.since = 0;
          events.push({ t: 'over', winners: state.winners.slice() });
        }
      }
    }

    return {
      state, player, ranking,
      add(id) { if (!player(id)) state.players.push(fresh(id)); },
      remove(id) { state.players = state.players.filter(p => p.id !== id); hurry(); },
      // a guess is final; returns whether it was taken
      guess(id, v) {
        const p = player(id);
        if (!p || state.phase !== 'guess' || p.guess !== null || !valid(v)) return false;
        p.guess = v; hurry(); return true;
      },
      // which cards the chips lie on (indexes, one per chip); after `ready` nothing changes any more
      bet(id, list, ready) {
        const p = player(id);
        if (!p || state.phase !== 'bet' || p.ready) return false;
        p.bets = (Array.isArray(list) ? list : []).filter(i => Number.isInteger(i) && i >= 0 && i < state.cards.length).slice(0, CONST.CHIPS);
        p.ready = !!ready; hurry(); return true;
      },
      step(dt) {
        const events = [];
        if (state.phase === 'over' || !state.total) return events;
        const d = Math.max(0, Math.min(0.1, dt)) * 1000;
        state.left -= d; state.since += d;
        if (state.left <= 0) next(events);
        return events;
      }
    };
  }

  const api = { CONST, HOUSE, create, oddsOf, human, valid, fmt, mulberry32 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SchaetzRules = api;
})(typeof window !== 'undefined' ? window : globalThis);
