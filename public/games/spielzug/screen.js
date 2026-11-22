// ===== Modul: SPIELZUG =======================================
// A coach's tactics board: everybody draws a route in secret, then all routes run at once. Rules: rules.js,
// picture: render.js. Phones get szPlan (the board to draw on), szRun, szShow, szEnd and szFx (a buzz),
// and send szRoute { p: [[x, y], …], ready }.
registerGame({ key: 'spielzug', screen: function () {
  const Rules = window.SpielzugRules;
  let rules = null, view = null, cfg = {}, lastT = 0, beeped = 0;
  const late = [];   // phones that joined since the last frame

  const ids = () => (rules ? rules.state.tokens.map(t => t.id) : []);
  const round = (pts) => pts.map(p => [Math.round(p[0]), Math.round(p[1])]);
  const place = (id) => { const rank = rules.ranking(), t = rules.token(id); return rank.findIndex(k => k.pts === t.pts) + 1; };
  // what a phone needs for the current phase (also after a reload)
  function tell(id) {
    const st = rules.state, t = rules.token(id);
    if (!t || !players[id]) return;
    const base = { turn: st.turn, turns: st.turns, pts: t.pts, place: place(id), of: st.tokens.length, host: id === hostId() };
    if (st.phase === 'plan') ac.message(id, Object.assign(base, {
      t: 'szPlan', ms: Math.max(0, Math.round(st.left)), me: id, color: players[id].color,
      tokens: st.tokens.map(k => [k.id, Math.round(k.x), Math.round(k.y), players[k.id] ? players[k.id].color : '#888', Array.from(nameOf(k.id))[0].toUpperCase()]),
      balls: st.balls.map(b => [Math.round(b.x), Math.round(b.y), b.v]), walls: st.walls,
      guards: st.guards.map(g => round(g.route)), route: round(t.route.slice(1)), ready: t.ready
    }));
    else if (st.phase === 'run') ac.message(id, Object.assign(base, { t: 'szRun' }));
    else if (st.phase === 'show') ac.message(id, Object.assign(base, { t: 'szShow', gain: t.gain }));
    else ac.message(id, Object.assign(base, { t: 'szEnd', won: st.winners.includes(id), winners: st.winners.map(nameOf) }));
  }
  const tellAll = () => ids().forEach(tell);

  function begin(idList) {
    rules = Rules.create({ players: idList, turns: cfg.zuege, planSec: cfg.zeit });
    view = SpielzugRender.create();
    lastT = performance.now(); beeped = 0;
    sfx('pop');
    tellAll();
  }

  function handle(e) {
    view.event(e, rules);
    if (e.t === 'plan') { beeped = 0; sfx('pop'); tellAll(); }
    else if (e.t === 'run') { sfx('whoosh'); tellAll(); }
    else if (e.t === 'show') tellAll();
    else if (e.t === 'ball') { sfx('coin'); ac.message(e.id, { t: 'szFx', k: 'ball' }); }
    else if (e.t === 'crash') { sfx('hit'); ac.message(e.a, { t: 'szFx', k: 'crash' }); ac.message(e.b, { t: 'szFx', k: 'crash' }); }
    else if (e.t === 'wall') { sfx('thud'); ac.message(e.id, { t: 'szFx', k: 'wall' }); }
    else if (e.t === 'tackle') { sfx('buzz'); ac.message(e.id, { t: 'szFx', k: 'tackle' }); }
    else if (e.t === 'over') {
      sfx(e.winners.length ? 'fanfare' : 'sad');
      if (e.winners.length) reportWinners(e.winners);
      tellAll();
    }
  }

  return {
    acceptsJoin: true,                 // who comes late gets a magnet: while the others plan they may draw too, during a run they wait for the next turn
    start(idList, c) { cfg = { zuege: (c && c.zuege) || 8, zeit: (c && c.zeit) || 25 }; begin(idList.slice()); },
    stop() { rules = null; view = null; },
    onConnect(id) { if (rules) { rules.add(id); late.push(id); } },   // its phone enters the game only after this call: tell it on the next frame
    canResume(id) { return !!rules && !!rules.token(id); },
    onReconnect(id) { tell(id); },
    onDisconnect(id) {
      if (!rules) return;
      rules.remove(id);
      if (!rules.state.tokens.length) endToLobby('');
      else if (rules.state.phase === 'over') tellAll();   // the host (who has the rematch button) may be somebody else now
    },
    onMessage(id, d) {
      if (!d || !rules || !rules.token(id)) return;
      if (d.t === 'szRoute' && rules.state.phase === 'plan') {
        const was = rules.token(id).ready;
        rules.setRoute(id, d.p, !!d.ready);
        if (d.ready && !was) sfx('tick');
      } else if (d.t === 'szAgain' && id === hostId() && rules.state.phase === 'over') begin(ids().filter(p => players[p]));
    },
    render() {
      if (!rules) return;
      while (late.length) tell(late.shift());
      const now = performance.now(), dt = Math.min(0.05, Math.max(0, (now - lastT) / 1000)); lastT = now;
      rules.step(dt).forEach(handle);
      if (!rules) return;
      // the last three seconds of planning tick
      const st = rules.state, s = Math.ceil(st.left / 1000);
      if (st.phase === 'plan' && s <= 3 && s >= 1 && s !== beeped && st.left > Rules.CONST.READY_MS) { beeped = s; sfx('beep'); }
      view.draw(ctx, rules, dt);
    },
    _debug() { return { rules, state: rules && rules.state }; }
  };
}});
