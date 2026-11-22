// ===== Modul: MASKENBALL =====================================
// Jewel thieves hiding among identical guests. Rules: sim.js, picture: render.js.
// Phones get mbState (phase, jewels, masks left, whether they are exposed or out), mbMap (where everybody
// stands and which figure is theirs: at the start of a round and when they ask) and mbFx (a buzz),
// and send mbIn { x, y } (the stick), mbHit (tear a mask off), mbWhere (show me the map) and mbAgain.
registerGame({ key: 'maskenball', screen: function () {
  const Sim = window.MaskenballSim;
  let sim = null, view = null, cfg = {}, lastT = 0, beeped = 0;
  const late = [];   // phones that joined since the last frame

  const ids = () => (sim ? sim.state.players.map(p => p.id) : []);
  // what a phone needs to know right now (also after a reload)
  function tell(id) {
    const st = sim.state, p = sim.player(id);
    if (!p || !players[id]) return;
    const d = { t: 'mbState', phase: st.phase, ms: Math.max(0, Math.round(st.left)), round: st.round, target: st.target, wins: p.wins,
      gems: p.gems, shots: p.shots, exposed: p.exposed, out: p.out, by: p.by !== null ? nameOf(p.by) : '', waiting: p.waiting,
      host: id === hostId(), color: players[id].color };
    if (st.phase === 'show') { d.winners = st.roundWinners.map(nameOf); d.reason = st.reason; d.won = st.roundWinners.includes(id); }
    if (st.phase === 'over') { d.winners = st.winners.map(nameOf); d.won = st.winners.includes(id); }
    ac.message(id, d);
  }
  const tellAll = () => ids().forEach(tell);
  function map(id) {
    const snap = sim.snapshot(id);
    ac.message(id, { t: 'mbMap', figs: snap.figs, me: snap.me, cases: sim.state.cases.map(c => [c.x, c.y]) });
  }
  const fx = (id, k) => ac.message(id, { t: 'mbFx', k });

  function begin(idList) {
    sim = Sim.create({ players: idList, roundSec: cfg.zeit, wins: cfg.siege });
    view = MaskenballRender.create();
    lastT = performance.now(); beeped = 0;
    sfx('pop');
    ids().forEach(id => { tell(id); map(id); });
  }

  function handle(e) {
    view.event(e, sim);
    if (e.t === 'go') { sfx('go'); tellAll(); }
    else if (e.t === 'ding') { sfx('coin'); tell(e.id); fx(e.id, 'ding'); }
    else if (e.t === 'strike') { sfx(e.hit === 'none' ? 'whoosh' : 'hit'); tell(e.id); fx(e.id, e.hit === 'none' ? 'miss' : e.hit === 'guest' ? 'guest' : 'hit'); }
    else if (e.t === 'exposed') { sfx('buzz'); tell(e.id); }
    else if (e.t === 'out') { sfx('sad'); tell(e.id); fx(e.id, 'out'); }
    else if (e.t === 'round') { sfx(e.winners.length ? 'powerup' : 'buzz'); tellAll(); }
    else if (e.t === 'deal') { beeped = 0; sfx('pop'); ids().forEach(id => { tell(id); map(id); }); }
    else if (e.t === 'over') { sfx('fanfare'); reportWinners(e.winners); tellAll(); }
  }

  return {
    acceptsJoin: true,                 // who comes late points a spotlight until the next round deals them in
    start(idList, c) { cfg = { siege: (c && c.siege) || 3, zeit: (c && c.zeit) || 90 }; begin(idList.slice()); },
    stop() { sim = null; view = null; },
    onConnect(id) { if (sim) { sim.add(id); late.push(id); } },   // its phone enters the game only after this call: tell it on the next frame
    canResume(id) { return !!sim && !!sim.player(id); },
    onReconnect(id) { tell(id); if (sim.state.phase === 'count') map(id); },
    onDisconnect(id) {
      if (!sim) return;
      sim.remove(id).forEach(handle);
      if (!sim) return;
      if (!sim.state.players.length) endToLobby('');
      else if (sim.state.phase === 'over') tellAll();   // the host (who has the rematch button) may be somebody else now
    },
    onMessage(id, d) {
      if (!d || !sim || !sim.player(id)) return;
      if (d.t === 'mbIn') sim.input(id, d.x, d.y);
      else if (d.t === 'mbHit') sim.strike(id).forEach(handle);
      else if (d.t === 'mbWhere') { const p = sim.player(id); if (!p.out && !p.waiting && (sim.state.phase === 'play' || sim.state.phase === 'count')) map(id); }
      else if (d.t === 'mbAgain' && id === hostId() && sim.state.phase === 'over') begin(ids().filter(p => players[p]));
    },
    render() {
      if (!sim) return;
      while (late.length) tell(late.shift());
      const now = performance.now(), dt = Math.min(0.05, Math.max(0, (now - lastT) / 1000)); lastT = now;
      sim.step(dt).forEach(handle);
      if (!sim) return;
      const st = sim.state, s = Math.ceil(st.left / 1000);
      if (st.phase === 'count' && s <= 3 && s >= 1 && s !== beeped) { beeped = s; sfx('beep'); }
      view.draw(ctx, sim, dt);
    },
    _debug() { return { sim, state: sim && sim.state }; }
  };
}});
