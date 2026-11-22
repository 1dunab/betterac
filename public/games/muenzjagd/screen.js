// ===== Modul: MÜNZJAGD =======================================
// Jump'n'run on one screen: everybody chases the same coin. Rules: sim.js, picture: render.js, levels: levels.js.
// Phones send mjIn { x: -1|0|1, j: 0|1 } and get mjState (phase, coins, place) and mjFx (a buzz).
registerGame({ key: 'muenzjagd', screen: function () {
  const Sim = window.MuenzjagdSim;
  let sim = null, view = null, cfg = {}, lastT = 0, lastLevel = null;
  const late = [];   // phones that joined since the last frame

  const ids = () => (sim ? sim.state.players.map(p => p.id) : []);
  function tell(id) {
    const p = sim && sim.player(id);
    if (!p || !players[id]) return;
    const st = sim.state, rank = sim.ranking();
    ac.message(id, {
      t: 'mjState', phase: st.phase, coins: p.coins, target: st.target, place: rank.indexOf(p) + 1, of: rank.length,
      color: players[id].color, host: id === hostId(), won: st.winner === id, winner: st.winner === null ? '' : nameOf(st.winner)
    });
  }
  const tellAll = () => ids().forEach(tell);

  function begin(idList) {
    // "Zufallswelt": any world but the one just played
    let level = cfg.welt;
    if (!Sim.LEVELS[level]) { const pool = Sim.KEYS.filter(k => k !== lastLevel); level = pool[Math.floor(Math.random() * pool.length)]; }
    lastLevel = level;
    sim = Sim.create({ players: idList, level, target: cfg.ziel });
    view = MuenzjagdRender.create();
    lastT = performance.now();
    sfx('beep');
    tellAll();
  }

  function handle(e) {
    view.event(e, sim);
    if (e.t === 'beep') sfx('beep');
    else if (e.t === 'go') { sfx('go'); tellAll(); }
    else if (e.t === 'jump') sfx('tick');
    else if (e.t === 'spring') sfx('powerup');
    else if (e.t === 'fall') sfx('whoosh');
    else if (e.t === 'stomp') {
      sfx('thud');
      ac.message(e.id, { t: 'mjFx', k: 'flat' }); ac.message(e.by, { t: 'mjFx', k: 'stomp' });
    } else if (e.t === 'coin') {
      sfx('coin');
      ac.message(e.id, { t: 'mjFx', k: 'coin' });
      tellAll();
    } else if (e.t === 'win') {
      sfx('fanfare');
      reportWinners([e.id]);
      tellAll();
    }
  }

  return {
    acceptsJoin: true,                 // who comes late gets a figure and plays along
    start(idList, c) { cfg = { welt: (c && c.welt) || 'zufall', ziel: (c && c.ziel) || 10 }; begin(idList.slice()); },
    stop() { sim = null; view = null; },
    onConnect(id) { if (sim) { sim.add(id); late.push(id); } },   // its phone enters the game only after this call: tell it on the next frame
    canResume(id) { return !!sim && !!sim.player(id); },
    onReconnect(id) { tell(id); },
    onDisconnect(id) {
      if (!sim) return;
      sim.remove(id);
      if (!sim.state.players.length) endToLobby('');
      else tellAll();                  // places changed, and the host (who has the rematch button) may be somebody else now
    },
    onMessage(id, d) {
      if (!d || !sim || !sim.player(id)) return;
      if (d.t === 'mjIn') sim.input(id, clamp(+d.x || 0, -1, 1), !!d.j);
      else if (d.t === 'mjAgain' && id === hostId() && sim.state.phase === 'over') begin(ids().filter(p => players[p]));
    },
    render() {
      if (!sim) return;
      while (late.length) tell(late.shift());
      const now = performance.now(), dt = Math.min(0.05, Math.max(0, (now - lastT) / 1000)); lastT = now;
      sim.step(dt).forEach(handle);
      if (sim) view.draw(ctx, sim, dt);
    },
    _debug() { return { sim, state: sim && sim.state }; }
  };
}});
