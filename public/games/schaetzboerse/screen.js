// ===== Modul: SCHÄTZBÖRSE =====================================
// Guess a number, then bet on whose guess is closest. Rules: rules.js, picture: render.js, questions: fragen.js.
// Phones get sbAsk (the question), sbBet (the cards to bet on), sbShow (what it brought) and sbEnd,
// and send sbGuess { v }, sbChips { c: [card, card], ready } and sbAgain.
registerGame({ key: 'schaetzboerse', screen: function () {
  const Rules = window.SchaetzRules;
  let rules = null, view = null, cfg = {}, lastT = 0, beeped = 0, rang = false;
  const late = [];   // phones that joined since the last frame

  // questions this TV has not asked yet (remembered across evenings); at most every fourth one asks for a year
  function pick(n) {
    const pool = window.SchaetzFragen || [];
    let used = [];
    try { used = JSON.parse(localStorage.getItem('sbUsed') || '[]'); } catch (e) {}
    if (!Array.isArray(used)) used = [];
    const all = pool.map((q, i) => i);
    let fresh = all.filter(i => !used.includes(i));
    if (fresh.length < n) { used = []; fresh = all; }
    shuffle(fresh);
    const maxYears = Math.ceil(n / 4), chosen = [];
    let years = 0;
    fresh.forEach(i => { if (chosen.length < n && (pool[i].k !== 'jahr' || years++ < maxYears)) chosen.push(i); });
    fresh.forEach(i => { if (chosen.length < n && !chosen.includes(i)) chosen.push(i); });
    try { localStorage.setItem('sbUsed', JSON.stringify(used.concat(chosen))); } catch (e) {}
    return chosen.map(i => pool[i]);
  }

  const ids = () => (rules ? rules.state.players.map(p => p.id) : []);
  const place = (id) => { const rank = rules.ranking(), p = rules.player(id); return rank.findIndex(k => k.pts === p.pts) + 1; };
  const ownerName = (id) => { const h = Rules.HOUSE.find(k => k.id === id); return h ? h.icon + ' ' + h.name : nameOf(id); };
  // what a phone needs for the current phase (also after a reload)
  function tell(id) {
    const st = rules.state, p = rules.player(id);
    if (!p || !players[id]) return;
    const base = { n: st.n + 1, total: st.total, final: st.final, pts: p.pts, place: place(id), of: st.players.length, host: id === hostId(),
      q: st.q.q, u: st.q.u, year: st.q.k === 'jahr' };
    if (st.phase === 'guess') ac.message(id, Object.assign(base, { t: 'sbAsk', ms: Math.max(0, Math.round(st.left)), mine: p.guess }));
    else if (st.phase === 'bet') ac.message(id, Object.assign(base, {
      t: 'sbBet', ms: Math.max(0, Math.round(st.left)), chips: Rules.CONST.CHIPS, mine: p.bets, ready: p.ready,
      cards: st.cards.map(c => [c.v, c.owners.map(ownerName).join(', '), c.odds, c.owners.includes(id)])
    }));
    else if (st.phase === 'reveal') ac.message(id, Object.assign(base, { t: 'sbShow', a: st.q.a, info: st.q.i || '', gain: p.gain, guess: p.guess, wait: Math.max(0, view.T_STOP - st.since) }));
    else ac.message(id, Object.assign(base, { t: 'sbEnd', won: st.winners.includes(id), winners: st.winners.map(nameOf) }));
  }
  const tellAll = () => ids().forEach(tell);

  function begin(idList) {
    const questions = pick(cfg.fragen);
    if (!questions.length) { endToLobby('Keine Fragen gefunden.'); return; }
    rules = Rules.create({ players: idList, questions, sec: cfg.zeit });
    view = SchaetzRender.create();
    lastT = performance.now(); beeped = 0; rang = false;
    sfx('pop');
    tellAll();
  }

  function handle(e) {
    view.event(e, rules);
    beeped = 0;
    if (e.t === 'ask') { sfx('pop'); tellAll(); }
    else if (e.t === 'bet') { sfx('whoosh'); tellAll(); }
    else if (e.t === 'reveal') { rang = false; tellAll(); }
    else if (e.t === 'over') {
      sfx(e.winners.length ? 'fanfare' : 'sad');
      if (e.winners.length) reportWinners(e.winners);
      tellAll();
    }
  }

  return {
    acceptsJoin: true,                 // who comes late may guess or bet right away
    start(idList, c) { cfg = { fragen: (c && c.fragen) || 7, zeit: (c && c.zeit) || 30 }; begin(idList.slice()); },
    stop() { rules = null; view = null; },
    onConnect(id) { if (rules) { rules.add(id); late.push(id); } },   // its phone enters the game only after this call: tell it on the next frame
    canResume(id) { return !!rules && !!rules.player(id); },
    onReconnect(id) { tell(id); },
    onDisconnect(id) {
      if (!rules) return;
      rules.remove(id);
      if (!rules.state.players.length) endToLobby('');
      else if (rules.state.phase === 'over') tellAll();   // the host (who has the rematch button) may be somebody else now
    },
    onMessage(id, d) {
      if (!d || !rules || !rules.player(id)) return;
      if (d.t === 'sbGuess') { if (rules.guess(id, d.v)) sfx('tick'); }
      else if (d.t === 'sbChips') { const was = rules.player(id).ready; if (rules.bet(id, d.c, d.ready) && d.ready && !was) sfx('tick'); }
      else if (d.t === 'sbAgain' && id === hostId() && rules.state.phase === 'over') begin(ids().filter(p => players[p]));
    },
    render() {
      if (!rules) return;
      while (late.length) tell(late.shift());
      const now = performance.now(), dt = Math.min(0.05, Math.max(0, (now - lastT) / 1000)); lastT = now;
      rules.step(dt).forEach(handle);
      if (!rules) return;
      const st = rules.state, s = Math.ceil(st.left / 1000);
      // the last three seconds tick; the reveal rings when the pointer stops
      if ((st.phase === 'guess' || st.phase === 'bet') && s <= 3 && s >= 1 && s !== beeped && st.left > Rules.CONST.READY_MS) { beeped = s; sfx('beep'); }
      if (st.phase === 'reveal' && !rang && st.since >= view.T_STOP) { rang = true; sfx(st.players.some(p => p.gain && p.gain.total > 0) ? 'coin' : 'buzz'); }
      view.draw(ctx, rules, dt);
    },
    _debug() { return { rules, state: rules && rules.state }; }
  };
}});
