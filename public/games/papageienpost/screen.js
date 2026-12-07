// ===== Modul: PAPAGEIENPOST ==================================
// Crews dig on a treasure island; captains send one-word clues by parrot. Rules: rules.js, picture and voice:
// render.js, words: woerter.js, contract: docs/PAPAGEIENPOST.md.
// First the crews are picked on the phones (ppTeams), then the game runs (ppState to everybody after every change).
registerGame({ key: 'papageienpost', screen: function () {
  const R = window.PapageiRules;
  const SEND_AFTER_DIG = 750;          // phones learn a dig's result once the TV has shown it
  let cfg = {}, mode = 'teams', phase = 'teams';
  let order = [], teamOf = {}, wantCap = new Set();
  const stints = {};                   // how often somebody has been captain (rematches rotate)
  let rules = null, view = null, lastT = 0, sendAt = 0, rekordNeu = false, beeped = 0;
  let later = [];                      // [{ at, fn }]: sounds and words that wait for the dig animation
  const late = [];                     // phones that joined since the last frame

  const send = (id, m) => { try { ac.message(id, m); } catch (e) {} };
  const now = () => performance.now();
  const after = (ms, fn) => later.push({ at: now() + ms, fn });
  const TEAM = R.TEAMS;

  // ---------- crew picking ----------
  const count = (t) => order.filter(id => teamOf[id] === t).length;
  function balance() {
    const ids = shuffle(order.slice());
    ids.forEach((id, i) => { teamOf[id] = i % 2; });
  }
  function startCheck() {
    if (mode === 'coop') return order.length >= 2 ? null : 'Koop braucht mindestens 2 Spieler.';
    if (order.length < 4) return 'Zwei Crews brauchen mindestens 4 Spieler. Koop geht ab 2.';
    if (count(0) < 2 || count(1) < 2) return 'Jede Crew braucht mindestens 2 Spieler.';
    return null;
  }
  function listsFor(me) {
    const one = (p) => ({ id: p, n: shortName(p), cap: wantCap.has(p), me: p === me });
    if (mode === 'coop') return [order.map(one), []];
    return [0, 1].map(t => order.filter(id => teamOf[id] === t).map(one));
  }
  function teamsFor(id) {
    const why = startCheck();
    return { t: 'ppTeams', mode, mine: mode === 'coop' ? 0 : teamOf[id], cap: wantCap.has(id),
      lists: listsFor(id).map(l => l.map(p => ({ n: p.n, cap: p.cap, me: p.me }))), host: id === hostId(), canStart: !why, why: why || '' };
  }
  const sendTeams = () => order.forEach(id => send(id, teamsFor(id)));

  function chooseCaptain(members) {
    const vol = members.filter(id => wantCap.has(id)), pool = vol.length ? vol : members;
    const least = Math.min.apply(null, pool.map(id => stints[id] || 0));
    const c = pool.filter(id => (stints[id] || 0) === least);
    return c[Math.floor(Math.random() * c.length)];
  }

  // words this TV has not dealt yet (remembered across evenings)
  function wordPool() {
    const all = window.PapageiWoerter || [];
    let used = [];
    try { used = JSON.parse(localStorage.getItem('ppUsed') || '[]'); } catch (e) {}
    if (!Array.isArray(used)) used = [];
    const usedSet = new Set(used);
    let fresh = all.filter(w => !usedSet.has(w));
    if (fresh.length < 25) { used = []; fresh = all.slice(); }
    return { pool: shuffle(fresh).concat(shuffle(all.slice())), used };
  }
  function loadRekord() { try { return JSON.parse(localStorage.getItem('ppRekord') || '{}') || {}; } catch (e) { return {}; } }

  function go() {
    if (startCheck()) return;
    const crews = (mode === 'coop' ? [order.slice()] : [0, 1].map(t => order.filter(id => teamOf[id] === t))).map(m => {
      const cap = chooseCaptain(m);
      stints[cap] = (stints[cap] || 0) + 1;
      return [cap].concat(m.filter(id => id !== cap));
    });
    const { pool, used } = wordPool(), seed = (Math.random() * 0xffffffff) >>> 0;
    rules = R.create({ mode, crews, pool, custom: R.parseCustom(cfg.eigene), fluch: +cfg.fluch || 1, hints: cfg.koop,
      clueMs: (+cfg.sanduhr || 0) * 1000, seed });
    if (rules.state.phase === 'over') { rules = null; endToLobby('Keine Wörter gefunden.'); return; }
    try { localStorage.setItem('ppUsed', JSON.stringify(used.concat(rules.state.cards.map(c => c.w)))); } catch (e) {}
    view.begin(seed);
    phase = 'game'; sendAt = 0; later = []; rekordNeu = false; beeped = 0;
    sfx('whoosh');
    sendAll();
  }

  // ---------- the game → phones ----------
  function stateFor(id) {
    const st = rules.state, cap = rules.isCaptain(id), over = st.phase === 'over';
    return {
      t: 'ppState', mode: st.mode, team: rules.crewOf(id), captain: cap, host: id === hostId(), phase: st.phase, turn: st.turn,
      words: st.cards.map(c => c.w),
      open: st.cards.map(c => (c.open ? c.k : null)),
      key: cap || over ? st.cards.map(c => c.k) : null,
      clue: st.clue ? { w: st.clue.w, n: st.clue.n, left: st.clue.left } : null,
      picks: st.picks, found: st.found.slice(), need: st.need.slice(), hints: st.hints ? { left: st.hints.left, total: st.hints.total } : null,
      ms: st.clueMs && st.phase === 'clue' ? Math.max(0, Math.round(st.clueLeft)) : 0,
      caps: st.crews.map(c => (c.captain !== null ? nameOf(c.captain) : '')),
      over: over ? { winner: st.winner, why: st.why, rekord: rekordNeu } : null
    };
  }
  const members = () => (rules ? rules.state.crews.reduce((a, c) => a.concat(c.members), []) : []);
  const sendAll = () => members().forEach(id => send(id, stateFor(id)));
  function tell(id) {
    if (phase === 'teams') { if (order.includes(id)) send(id, teamsFor(id)); }
    else if (rules && rules.crewOf(id) >= 0) send(id, stateFor(id));
  }

  // what the TV says at the end
  function endInfo() {
    const st = rules.state, info = {};
    const left = st.need[0] - st.found[0];
    if (st.mode === 'coop') {
      if (st.winner === 0) { info.title = '🏆 Schatz gehoben!'; info.sub = 'Mit ' + st.hints.left + (st.hints.left === 1 ? ' Hinweis' : ' Hinweisen') + ' übrig.' + (rekordNeu ? ' 🏅 Neuer Rekord!' : ''); }
      else if (st.why === 'fluch') { info.title = '☠️ Der Fluch hat euch erwischt!'; info.sub = 'Noch ' + left + ' Truhen lagen im Sand.'; }
      else { info.title = '🌊 Die Flut war schneller.'; info.sub = 'Noch ' + left + ' Truhen lagen im Sand.'; }
    } else {
      const w = TEAM[st.winner], l = TEAM[1 - st.winner];
      info.title = '🏆 ' + w.name + ' hebt den Schatz!';
      info.sub = st.why === 'fluch' ? '☠️ Die ' + l.name + ' hat das Fluchgrab geöffnet.'
        : st.why === 'geschenkt' ? 'Die ' + l.name + ' hat ihr die letzte Truhe ausgegraben.' : 'Alle Truhen ausgegraben.';
    }
    return info;
  }
  function info() {
    const st = rules.state, out = st.phase === 'over' ? endInfo() : {};
    if (st.mode === 'coop') {
      const r = loadRekord()[cfg.koop];
      out.rekord = typeof r === 'number' ? r : null;
      out.level = { leicht: '🌴 Leicht', normal: '⛵ Normal', schwer: '🌋 Schwer' }[cfg.koop] || '';
    }
    return out;
  }

  const SOUND = { eigen: 'coin', fremd: 'buzz', leer: 'thud', fluch: 'explosion' };
  function handle(ev) {
    let digged = false;
    ev.forEach(e => {
      const said = view.event(e, rules.state);
      if (e.t === 'clue') { sfx('whoosh'); }
      else if (e.t === 'dig') {
        digged = true; sfx('hit');
        after(700, () => { sfx(SOUND[e.res] || 'pop'); if (e.res === 'fluch') sfx('sad'); view.speak(said); });
      } else if (e.t === 'zeit') { sfx('buzz'); view.speak(said); }
      else if (e.t === 'captain') stints[e.id] = (stints[e.id] || 0) + 1, setBanner('🎩 ' + nameOf(e.id) + ' ist jetzt Kapitän der ' + TEAM[e.team].name + '.', 4000);
      else if (e.t === 'over') {
        const st = rules.state;
        if (st.winner === 0 || st.winner === 1) reportWinners(st.crews[st.winner].members.slice());
        if (st.mode === 'coop' && st.winner === 0) {
          const rk = loadRekord(), old = rk[cfg.koop];
          if (typeof old !== 'number' || st.hints.left > old) { rk[cfg.koop] = st.hints.left; rekordNeu = true; try { localStorage.setItem('ppRekord', JSON.stringify(rk)); } catch (err) {} }
        }
        after(1000, () => { sfx(st.winner === -1 ? 'sad' : 'fanfare'); view.speak(st.winner === -1 ? 'Krah! Alles verloren!' : 'Krah! Reich! Reich!'); });
      }
    });
    if (digged) sendAt = now() + SEND_AFTER_DIG; else sendAll();
  }

  return {
    acceptsJoin: true,
    start(ids, c) {
      c = c || {};
      cfg = { modus: c.modus || 'teams', fluch: c.fluch || '1', koop: c.koop || 'normal', sanduhr: c.sanduhr || '0', eigene: c.eigene || '', stimme: c.stimme || 'on' };
      mode = cfg.modus === 'coop' ? 'coop' : 'teams';
      order = ids.slice(); teamOf = {}; wantCap = new Set(); balance();
      phase = 'teams'; rules = null;
      view = PapageiRender.create(); view.setVoice(cfg.stimme !== 'off'); view.begin((Math.random() * 0xffffffff) >>> 0);
      lastT = now();
      sendTeams();
    },
    stop() { if (view) view.setVoice(false); rules = null; later = []; },
    onConnect(id) {
      if (phase === 'teams') { if (!order.includes(id)) { order.push(id); teamOf[id] = count(1) < count(0) ? 1 : 0; } }
      else if (rules) rules.add(id);
      late.push(id);            // its phone enters the game only after this call: tell it on the next frame
    },
    canResume(id) { return phase === 'teams' ? order.includes(id) : !!rules && rules.crewOf(id) >= 0; },
    onReconnect(id) { tell(id); },
    onDisconnect(id) {
      if (phase === 'teams') {
        order = order.filter(o => o !== id); delete teamOf[id]; wantCap.delete(id);
        if (!order.length) endToLobby(''); else sendTeams();
        return;
      }
      if (!rules) return;
      const ev = rules.remove(id);
      if (!members().length) { endToLobby(''); return; }
      if (rules.state.phase !== 'over' && !rules.viable()) { endToLobby('🦜 Zu wenige Piraten an Bord.'); return; }
      handle(ev);
    },
    onMessage(id, d) {
      if (!d || typeof d.t !== 'string') return;
      if (phase === 'teams') {
        if (!order.includes(id)) return;
        const host = id === hostId();
        if (d.t === 'ppTeam' && mode === 'teams' && (d.team === 0 || d.team === 1)) { teamOf[id] = d.team; sfx('tick'); }
        else if (d.t === 'ppCap') { if (d.on) wantCap.add(id); else wantCap.delete(id); sfx('tick'); }
        else if (d.t === 'ppShuffle' && host) { balance(); sfx('whoosh'); }
        else if (d.t === 'ppMode' && host && (d.mode === 'teams' || d.mode === 'coop')) {
          mode = d.mode;
          if (mode === 'teams' && (count(0) === 0 || count(1) === 0)) balance();
          sfx('tick');
        } else if (d.t === 'ppGo' && host) { go(); return; }
        else return;
        sendTeams();
        return;
      }
      if (!rules || rules.crewOf(id) < 0) return;
      let r = null;
      if (d.t === 'ppClue') {
        r = rules.clue(id, typeof d.w === 'string' ? d.w : '', typeof d.n === 'number' ? d.n : NaN);
        if (!r.ok) { send(id, { t: 'ppNo', why: r.why }); return; }
      } else if (d.t === 'ppDig') r = rules.dig(id, d.i);
      else if (d.t === 'ppStop') r = rules.stop(id);
      else if (d.t === 'ppAgain' && id === hostId() && rules.state.phase === 'over') {
        // back to the crew phase with the same crews; new captains unless somebody volunteers
        const st = rules.state;
        order = members().filter(p => players[p]);
        teamOf = {};
        st.crews.forEach((c, t) => c.members.forEach(m => { teamOf[m] = t; }));
        if (mode === 'coop') balance();
        wantCap = new Set(); rules = null; phase = 'teams'; later = [];
        view.begin((Math.random() * 0xffffffff) >>> 0);
        sendTeams();
        return;
      }
      if (r && r.ok) handle(r.ev);
    },
    render() {
      const t = now(), dt = Math.min(0.05, Math.max(0, (t - lastT) / 1000)); lastT = t;
      while (late.length) { const id = late.shift(); if (phase === 'teams') sendTeams(); else tell(id); }
      if (later.length) { const due = later.filter(l => l.at <= t); later = later.filter(l => l.at > t); due.forEach(l => l.fn()); }
      if (!view) return;
      if (phase === 'teams') {
        const lists = listsFor(null).map(l => l.map(p => ({ id: p.id, cap: p.cap })));
        const why = startCheck();
        view.drawTeams(ctx, { mode, lists, why, canStart: !why }, dt);
        return;
      }
      if (!rules) return;
      const ev = rules.step(dt);
      if (ev.length) handle(ev);
      if (!rules) return;
      const st = rules.state;
      if (sendAt && t >= sendAt) { sendAt = 0; sendAll(); }
      if (view.landedNow() && st.clue) { sfx('pop'); view.speak(view.clueLine(st.clue.w, st.clue.n)); }
      if (st.phase === 'clue' && st.clueMs) {
        const s = Math.ceil(st.clueLeft / 1000);
        if (s <= 5 && s >= 1 && s !== beeped) { beeped = s; sfx('beep'); }
      } else beeped = 0;
      view.draw(ctx, st, info(), dt);
    },
    _debug() { return { phase, mode, order, teamOf, wantCap, stints, rules, state: rules && rules.state, view }; }
  };
}});
