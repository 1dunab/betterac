// ===== Papageienpost rules: dig sites, captains' clues, crews digging =====
// Runs in the browser (window.PapageiRules) and in Node (tests). No drawing, no shell, no clock, no Math.random.
// Contract: docs/PAPAGEIENPOST.md.
(function (root) {
  const CONST = {
    CARDS: 25,
    START: 9, OTHER: 8,          // chests of the starting crew / the other crew
    COOP_OWN: 8,                 // chests in co-op
    HINTS: { leicht: 9, normal: 7, schwer: 5 },
    MAX_WORD: 24,
    MAX_N: 9,
    INF: -1,                     // "∞" as a number and as digs left
    CUSTOM_MAX: 12, CUSTOM_LEN: 14
  };
  const LEER = 2, FLUCH = 3;
  const TEAMS = [
    { name: 'Korallen-Crew', icon: '🪸', color: '#ff6b57' },
    { name: 'Lagunen-Crew', icon: '🌊', color: '#2fa3ff' }
  ];

  function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function shuffleWith(rng, a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

  // the same word, whatever the case and however umlauts are typed
  function norm(w) {
    return String(w == null ? '' : w).trim().toLowerCase()
      .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');
  }
  const WORD_RE = /^[\p{L}\p{N}'’-]+$/u, LETTER_RE = /\p{L}/u;

  // own words from the settings: "Tante Erna, Pommes" or "Pommes Döner"
  function parseCustom(text) {
    const s = String(text || '').trim();
    if (!s) return [];
    const parts = /[,;\n]/.test(s) ? s.split(/[,;\n]+/) : s.split(/\s+/);
    const out = [], seen = new Set();
    parts.forEach(p => {
      const w = p.trim().replace(/\s+/g, ' ').slice(0, CONST.CUSTOM_LEN).trim();
      if (w && !seen.has(norm(w)) && out.length < CONST.CUSTOM_MAX) { seen.add(norm(w)); out.push(w); }
    });
    return out;
  }

  // is this a clue a captain may give for these cards? → null or the reason
  function checkClue(w, cards) {
    const s = String(w == null ? '' : w).trim();
    if (!s || s.length > CONST.MAX_WORD || !WORD_RE.test(s) || !LETTER_RE.test(s)) return 'wort';
    const n = norm(s);
    if ((cards || []).some(c => !c.open && norm(c.w) === n)) return 'brett';
    return null;
  }
  const validN = (n) => n === CONST.INF || (Number.isInteger(n) && n >= 0 && n <= CONST.MAX_N);

  // 25 words: the own ones first, then the pool; never the same word twice
  function pickWords(pool, custom, rng) {
    const out = [], seen = new Set();
    const take = (w) => { const k = norm(w); if (w && !seen.has(k) && out.length < CONST.CARDS) { seen.add(k); out.push(w); } };
    shuffleWith(rng, (custom || []).slice()).slice(0, CONST.CUSTOM_MAX).forEach(take);
    pool.forEach(take);
    return out;
  }

  function kindsFor(mode, start, fluch) {
    const k = [];
    const push = (kind, n) => { for (let i = 0; i < n; i++) k.push(kind); };
    if (mode === 'coop') push(0, CONST.COOP_OWN);
    else { push(start, CONST.START); push(1 - start, CONST.OTHER); }
    push(FLUCH, fluch);
    push(LEER, CONST.CARDS - k.length);
    return k;
  }

  // opts: { mode: 'teams'|'coop', crews: [[captain, ...diggers], [...]], pool: [words, in the order to use],
  //         custom: [words], fluch: 1..3, hints: 'leicht'|'normal'|'schwer', clueMs: 0 = no hourglass, seed, start }
  function create(opts) {
    opts = opts || {};
    const rng = mulberry32(opts.seed === undefined ? 1 : opts.seed);
    const mode = opts.mode === 'coop' ? 'coop' : 'teams';
    const fluch = Math.max(1, Math.min(3, (opts.fluch | 0) || 1));
    const start = mode === 'coop' ? 0 : (opts.start === 0 || opts.start === 1 ? opts.start : (rng() < 0.5 ? 0 : 1));
    const words = pickWords(opts.pool || [], opts.custom, rng);
    const kinds = shuffleWith(rng, kindsFor(mode, start, fluch));
    const cards = words.map((w, i) => ({ w, k: kinds[i], open: false, by: null, who: null }));
    const nCrews = mode === 'coop' ? 1 : 2;
    const crews = [];
    for (let t = 0; t < nCrews; t++) {
      const m = ((opts.crews || [])[t] || []).slice();
      crews.push({ captain: m.length ? m[0] : null, members: m });
    }
    const total = typeof opts.hints === 'number' ? opts.hints : (CONST.HINTS[opts.hints] || CONST.HINTS.normal);
    const clueMs = Math.max(0, opts.clueMs || 0);
    const state = {
      mode, phase: 'clue', turn: start, start, cards, crews,
      clue: null, picks: 0, log: [],
      found: mode === 'coop' ? [0] : [0, 0],
      need: mode === 'coop' ? [CONST.COOP_OWN] : (start === 0 ? [CONST.START, CONST.OTHER] : [CONST.OTHER, CONST.START]),
      hints: mode === 'coop' ? { left: total, total } : null,
      clueMs, clueLeft: clueMs,
      winner: null, why: null
    };
    if (cards.length < CONST.CARDS) { state.phase = 'over'; state.why = 'woerter'; }

    const crewOf = (id) => state.crews.findIndex(c => c.members.includes(id));
    const isCaptain = (id) => state.crews.some(c => c.captain === id);
    const fail = (why) => ({ ok: false, why, ev: [] });

    function over(ev, winner, why) {
      state.phase = 'over'; state.winner = winner; state.why = why; state.clue = null;
      ev.push({ t: 'over', winner, why });
    }
    function endTurn(ev, why) {
      state.clue = null; state.picks = 0; state.clueLeft = state.clueMs;
      if (state.mode === 'coop') {
        if (state.hints.left <= 0) { over(ev, -1, 'flut'); return; }
      } else state.turn = 1 - state.turn;
      state.phase = 'clue';
      ev.push({ t: 'turn', team: state.turn, why });
    }

    return {
      state, crewOf, isCaptain,
      // enough players to go on? two crews: 2 each; co-op: 2
      viable() {
        if (state.mode === 'coop') return state.crews[0].members.length >= 2;
        return state.crews.every(c => c.members.length >= 2);
      },
      // a late player: into the smaller crew, as a digger; returns the crew
      add(id) {
        if (crewOf(id) >= 0) return crewOf(id);
        let t = 0;
        state.crews.forEach((c, i) => { if (c.members.length < state.crews[t].members.length) t = i; });
        state.crews[t].members.push(id);
        if (state.crews[t].captain === null) state.crews[t].captain = id;
        return t;
      },
      // somebody left; a captain is replaced by the next crew member
      remove(id) {
        const ev = [], t = crewOf(id);
        if (t < 0) return ev;
        const c = state.crews[t];
        c.members = c.members.filter(m => m !== id);
        if (c.captain === id) {
          c.captain = c.members.length ? c.members[0] : null;
          if (c.captain !== null) ev.push({ t: 'captain', team: t, id: c.captain });
        }
        return ev;
      },
      clue(id, w, n) {
        if (state.phase !== 'clue' || state.crews[state.turn].captain !== id) return fail('zug');
        const why = checkClue(w, state.cards);
        if (why) return fail(why);
        if (!validN(n)) return fail('zahl');
        const word = String(w).trim(), ev = [];
        state.clue = { w: word, n, team: state.turn, left: n >= 1 ? n + 1 : CONST.INF };
        state.phase = 'guess'; state.picks = 0;
        state.log.push({ team: state.turn, w: word, n, picks: [] });
        if (state.hints) state.hints.left--;
        ev.push({ t: 'clue', team: state.turn, w: word, n, id });
        return { ok: true, ev };
      },
      dig(id, i) {
        if (state.phase !== 'guess' || crewOf(id) !== state.turn || isCaptain(id)) return fail('zug');
        if (!Number.isInteger(i) || i < 0 || i >= state.cards.length || state.cards[i].open) return fail('feld');
        const c = state.cards[i], me = state.turn, ev = [];
        c.open = true; c.by = me; c.who = id; state.picks++;
        state.log[state.log.length - 1].picks.push({ i, k: c.k });
        if (c.k === me) {
          state.found[me]++;
          ev.push({ t: 'dig', i, k: c.k, team: me, id, res: 'eigen' });
          if (state.found[me] >= state.need[me]) over(ev, me, 'alle');
          else if (state.clue.left !== CONST.INF && --state.clue.left <= 0) endTurn(ev, 'genug');
        } else if (c.k === 0 || c.k === 1) {
          state.found[c.k]++;
          ev.push({ t: 'dig', i, k: c.k, team: me, id, res: 'fremd' });
          if (state.found[c.k] >= state.need[c.k]) over(ev, c.k, 'geschenkt');
          else endTurn(ev, 'fremd');
        } else if (c.k === LEER) {
          ev.push({ t: 'dig', i, k: c.k, team: me, id, res: 'leer' });
          endTurn(ev, 'leer');
        } else {
          ev.push({ t: 'dig', i, k: c.k, team: me, id, res: 'fluch' });
          over(ev, state.mode === 'coop' ? -1 : 1 - me, 'fluch');
        }
        return { ok: true, ev };
      },
      // the crew stops digging; only after it dug at least once
      stop(id) {
        if (state.phase !== 'guess' || crewOf(id) !== state.turn || isCaptain(id) || state.picks < 1) return fail('zug');
        const ev = [];
        endTurn(ev, 'stopp');
        return { ok: true, ev };
      },
      // the hourglass for the clue
      step(dt) {
        const ev = [];
        if (state.phase !== 'clue' || !state.clueMs) return ev;
        state.clueLeft -= Math.max(0, Math.min(0.1, dt)) * 1000;
        if (state.clueLeft <= 0) {
          if (state.hints) { state.hints.left--; state.log.push({ team: state.turn, w: null, n: 0, picks: [] }); }
          ev.push({ t: 'zeit', team: state.turn });
          endTurn(ev, 'zeit');
        }
        return ev;
      }
    };
  }

  const api = { CONST, LEER, FLUCH, TEAMS, create, checkClue, norm, parseCustom, validN, mulberry32, shuffleWith };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PapageiRules = api;
})(typeof window !== 'undefined' ? window : globalThis);
