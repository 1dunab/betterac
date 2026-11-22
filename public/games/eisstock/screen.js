// ===== Modul: EISSTOCK =======================================
// Everybody slides stones onto the same ice at the same time. Rules: sim.js, picture: render.js.
// Phones get esState (phase, stones left, points, the push that reaches the house from their place) and esFx (a buzz),
// and send esFlick { x, y, p } (direction on the phone, power 0 … 1) and esAgain.
registerGame({ key: 'eisstock', screen: function () {
  const Sim = window.EisstockSim;
  let sim = null, view = null, cfg = {}, lastT = 0, beeped = 0, lastHit = 0;
  const late = [];   // phones that joined since the last frame

  const ids = () => (sim ? sim.state.players.map(p => p.id) : []);
  const place = (id) => { const rank = sim.ranking(), p = sim.player(id); return rank.findIndex(k => k.pts === p.pts) + 1; };
  // what a phone needs to know right now (also after a reload)
  function tell(id) {
    const st = sim.state, p = sim.player(id);
    if (!p || !players[id]) return;
    const aim = sim.target(id);
    const d = { t: 'esState', phase: st.phase, ms: Math.max(0, Math.round(st.left)), round: st.round, rounds: st.rounds, per: st.perRound, reload: Sim.CONST.RELOAD_MS,
      left: p.left, pts: p.pts, place: place(id), of: st.players.length, gain: p.gain, host: id === hostId(), color: players[id].color,
      // the push that reaches the centre of the house from this player's place: the phone draws the house there
      ang: Math.round(aim.ang * 1000) / 1000, need: Math.round(aim.need * 1000) / 1000 };
    if (st.phase === 'over') { d.winners = st.winners.map(nameOf); d.won = st.winners.includes(id); }
    ac.message(id, d);
  }
  const tellAll = () => ids().forEach(tell);

  function begin(idList) {
    sim = Sim.create({ players: idList, rounds: cfg.kehren, stones: cfg.steine });
    view = EisstockRender.create();
    lastT = performance.now(); beeped = 0;
    sfx('pop');
    tellAll();
  }

  function handle(e) {
    view.event(e, sim);
    const now = performance.now();
    if (e.t === 'go') { sfx('go'); tellAll(); }
    else if (e.t === 'hit') { if (now - lastHit > 70) { lastHit = now; sfx(e.v > 260 ? 'hit' : 'tick'); } }
    else if (e.t === 'board') { if (now - lastHit > 70) { lastHit = now; sfx('thud'); } }
    else if (e.t === 'out') { sfx('splash'); ac.message(e.id, { t: 'esFx', k: 'out' }); }
    else if (e.t === 'score') { sfx(e.any ? 'coin' : 'buzz'); tellAll(); }
    else if (e.t === 'deal') { beeped = 0; sfx('pop'); tellAll(); }
    else if (e.t === 'over') { sfx(e.winners.length ? 'fanfare' : 'sad'); if (e.winners.length) reportWinners(e.winners); tellAll(); }
  }

  return {
    acceptsJoin: true,                 // who comes late gets a place on the base line and stones for this end
    start(idList, c) { cfg = { kehren: (c && c.kehren) || 4, steine: (c && c.steine) || 3 }; begin(idList.slice()); },
    stop() { sim = null; view = null; },
    onConnect(id) { if (sim) { sim.add(id); late.push(id); } },   // its phone enters the game only after this call: tell it on the next frame
    canResume(id) { return !!sim && !!sim.player(id); },
    onReconnect(id) { tell(id); },
    onDisconnect(id) {
      if (!sim) return;
      sim.remove(id);
      if (!sim.state.players.length) endToLobby('');
      else tellAll();                  // places on the base line shift, and the host may be somebody else now
    },
    onMessage(id, d) {
      if (!d || !sim || !sim.player(id)) return;
      if (d.t === 'esFlick') { const e = sim.flick(id, d.x, d.y, d.p); if (e) { view.event(e, sim); sfx('whoosh'); tell(id); } }
      else if (d.t === 'esAgain' && id === hostId() && sim.state.phase === 'over') begin(ids().filter(p => players[p]));
    },
    render() {
      if (!sim) return;
      if (late.length) { late.length = 0; tellAll(); }   // a newcomer shifts everybody's place
      const now = performance.now(), dt = Math.min(0.05, Math.max(0, (now - lastT) / 1000)); lastT = now;
      sim.step(dt).forEach(handle);
      if (!sim) return;
      const st = sim.state, s = Math.ceil(st.left / 1000);
      if (st.phase === 'play' && s <= 5 && s >= 1 && s !== beeped && st.players.some(p => p.left > 0)) { beeped = s; sfx('beep'); }
      view.draw(ctx, sim, dt);
    },
    _debug() { return { sim, state: sim && sim.state }; }
  };
}});
