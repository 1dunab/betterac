// ===== Fotosalat rules: which mini-game runs when, who gets which picture, votes, the zoom riddle's points =====
// No DOM and no pictures, so it runs in Node (test-fotosalat.js). A photo is only a handle here (`ref`): the screen
// keeps the pictures. Time comes in from outside, in milliseconds.
//
// The game is a list of phases:
//   pose    everybody strikes a pose for the others to copy          (Nachmachen with the players' own poses)
//   copy    everybody re-enacts their picture: a painting or somebody else's pose
//   show    pair by pair: the original, then the copy next to it
//   task    scavenger hunt: everybody photographs what the TV asks for
//   gallery all photos of the hunt side by side
//   zshoot  everybody photographs something in the room for the zoom riddle
//   riddle  one photo after the other zooms out; the photographer says who called it first
//   poker   everybody takes a selfie with a straight face                    (Mini-Lächeln)
//   smile   and then one with the smallest smile they can manage
//   judge   one player after the other: the TV flickers between both selfies, the others vote "smiling or not";
//           the smile that was still recognised by the fewest wins the round
//   mouth   everybody takes a selfie with the smallest mouth they can make     (Kleinster Mund)
//   mvote   all of them side by side; everybody picks the smallest, then the result
//   vshoot  Filmdreh: everybody films a short clip, each their own task or all the same one
//   vdreh   Filmdreh, Reihum Regie: one phone films (the director), all the others act in it
//   kino    the clips on the TV, one after the other; the host can replay one, also in slow motion
//   over
// A clip is a handle (`ref`) like a photo. Reihum Regie has a marker `vround` in the plan, which turns into one
// (vdreh, kino) pair per player when the round starts: who is there then directs once.
(function (root) {
  // ---- tunables (honest guesses until real people have played) ----
  const GRACE_MS = 3000;          // everybody has delivered: this long for a last retake, then on
  const SHOW_ORIG_MS = 3500;      // the original alone before the copy appears
  const SHOW_MAX_MS = 30000;      // a pair stays until the host taps, at most this long
  const GALLERY_MS = 45000;
  const ZOOM_MS = 30000, SOLVED_MS = 5000, ZOOM_START = 14;      // the riddle starts 14× zoomed in
  const VOTE_MS = 20000;          // Mini-Lächeln: at most this long to vote on one smile
  const VOTE_GRACE_MS = 1500;     // everybody has voted: this long to change one's mind, then the verdict
  const VERDICT_MS = 4500;        // the verdict stays, then the next smile
  const PODIUM_MS = 15000;        // the round's smallest smile stays until the host taps, at most this long
  const WIN_POINTS = 3, SEEN_POINTS = 1;   // with scoring: the smallest smile, any other smile that was recognised
  const MOUTH_VOTE_MS = 30000;    // Kleinster Mund: at most this long to pick; everybody has picked: GRACE_MS more
  const VGRACE_MS = 5000;         // Filmdreh: everybody has delivered a clip: this long for a retake to start uploading
  const UP_STALE_MS = 15000;      // an upload counts as running while its phone reported progress this recently
  const UP_MAX_MS = 90000;        // the time is up: running uploads are waited for, at most this long
  const TITLE_MS = 2500;          // kino: the clip's task alone on the TV, then it plays
  const END_MS = 6000;            // kino: after a clip this long for 😂, a replay or the next one, then on
  const CLIP_MAX_MS = 120000;     // kino: a clip whose end the TV never reports (it did not load) stops after this long
  const VSHOOT = ['vshoot', 'vdreh'];
  const SHOOT = ['pose', 'copy', 'task', 'zshoot', 'poker', 'smile', 'mouth'].concat(VSHOOT);

  function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  // which phases a game consists of
  function planFor(cfg) {
    const p = [], R = cfg.runden;
    if (cfg.spiel === 'jagd') for (let r = 1; r <= R; r++) p.push({ kind: 'task', round: r }, { kind: 'gallery', round: r });
    else if (cfg.spiel === 'zoom') for (let r = 1; r <= R; r++) p.push({ kind: 'zshoot', round: r }, { kind: 'riddle', round: r });
    else if (cfg.spiel === 'laecheln') for (let r = 1; r <= R; r++) p.push({ kind: 'poker', round: r }, { kind: 'smile', round: r }, { kind: 'judge', round: r });
    else if (cfg.spiel === 'mund') for (let r = 1; r <= R; r++) p.push({ kind: 'mouth', round: r }, { kind: 'mvote', round: r });
    else if (cfg.spiel === 'film') for (let r = 1; r <= R; r++) { if (cfg.dreh === 'reihum') p.push({ kind: 'vround', round: r }); else p.push({ kind: 'vshoot', round: r }, { kind: 'kino', round: r }); }
    else if (cfg.spiel === 'mix') p.push({ kind: 'copy', src: 'art', round: 1 }, { kind: 'show', round: 1 }, { kind: 'task', round: 2 }, { kind: 'gallery', round: 2 }, { kind: 'zshoot', round: 3 }, { kind: 'riddle', round: 3 },
      { kind: 'poker', round: 4 }, { kind: 'smile', round: 4 }, { kind: 'judge', round: 4 }, { kind: 'mouth', round: 5 }, { kind: 'mvote', round: 5 });
    else {
      for (let r = 1; r <= R; r++) {
        const src = cfg.vorlagen === 'gemaelde' ? 'art' : cfg.vorlagen === 'posen' ? 'pose' : (r % 2 ? 'art' : 'pose');
        if (src === 'pose') p.push({ kind: 'pose', round: r });
        p.push({ kind: 'copy', src, round: r });
      }
      p.push({ kind: 'show', round: R });       // three rounds, then the big show
    }
    p.push({ kind: 'over' });
    return p;
  }

  function create(o) {
    const c = o.cfg || {};
    const cfg = {
      spiel: ['nachmachen', 'zoom', 'jagd', 'laecheln', 'mund', 'film', 'mix'].includes(c.spiel) ? c.spiel : 'nachmachen',
      vorlagen: ['mix', 'gemaelde', 'posen'].includes(c.vorlagen) ? c.vorlagen : 'mix',
      dreh: ['eigene', 'gleich', 'reihum'].includes(c.dreh) ? c.dreh : 'eigene',
      runden: clamp(c.runden | 0 || 3, 1, 6), zeit: clamp(c.zeit | 0 || 90, 10, 600), wertung: c.wertung === 'an' || c.wertung === true
    };
    const rng = mulberry32(o.seed === undefined ? 1 : o.seed);
    const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const plan = planFor(cfg);
    const st = { cfg, players: o.ids.slice(), score: {}, plan, at: -1, phase: null, pairs: [], poses: {}, last: null, galleries: [], riddles: [],
      pokers: {}, smiles: [], mouths: [], clips: [], lastTasks: {}, rounds: cfg.spiel === 'mix' ? 5 : cfg.runden, over: false, rev: 0 };
    st.players.forEach(id => { st.score[id] = 0; });
    const decks = { art: [], task: [], vtask: [] }, sizes = { art: o.arts || 1, task: o.tasks || 1, vtask: o.vtasks || 1 };
    function draw(kind) {           // no painting and no task twice, as long as the supply lasts
      if (!decks[kind].length) decks[kind] = shuffle(Array.from({ length: sizes[kind] }, (x, i) => i));
      return decks[kind].pop();
    }

    // who copies what. A pose never goes back to the player who struck it
    function deal(src) {
      const tpl = {};
      if (src === 'pose') {
        const owners = shuffle(Object.keys(st.poses).map(Number));
        if (owners.length >= 2) owners.forEach((id, i) => { const from = owners[(i + 1) % owners.length]; if (st.players.includes(id)) tpl[id] = { pose: st.poses[from], by: from }; });
        st.players.forEach(id => {
          const others = owners.filter(x => x !== id);
          if (!tpl[id] && others.length) { const from = others[Math.floor(rng() * others.length)]; tpl[id] = { pose: st.poses[from], by: from }; }
        });
      }
      st.players.forEach(id => { if (!tpl[id]) tpl[id] = { art: draw('art') }; });
      return tpl;
    }

    function build(item, now) {
      const until = now + cfg.zeit * 1000, base = { kind: item.kind, round: item.round };
      if (item.kind === 'pose') return Object.assign(base, { until, shots: {} });
      if (item.kind === 'copy') return Object.assign(base, { until, shots: {}, src: item.src, tpl: deal(item.src) });
      if (item.kind === 'task') return Object.assign(base, { until, shots: {}, task: draw('task') });
      if (item.kind === 'zshoot') return Object.assign(base, { until, shots: {}, focus: {} });
      if (item.kind === 'poker' || item.kind === 'smile' || item.kind === 'mouth') return Object.assign(base, { until, shots: {} });
      if (item.kind === 'vshoot') {
        const ph = Object.assign(base, { until, shots: {}, up: {} });
        if (cfg.dreh === 'gleich') ph.task = draw('vtask');
        else { ph.tasks = {}; st.players.forEach(id => { ph.tasks[id] = draw('vtask'); }); }
        return ph;
      }
      if (item.kind === 'vdreh') {
        if (!st.players.includes(item.dir)) { st.last = {}; return null; }       // the director has left: no turn, no clip
        return Object.assign(base, { until, shots: {}, up: {}, dir: item.dir, task: draw('vtask'), turn: item.turn, turns: item.turns });
      }
      if (item.kind === 'kino') {
        const items = shuffle(Object.keys(st.last || {}).map(Number)).map(id => ({ id, round: item.round, ref: st.last[id], task: st.lastTasks[id], laughs: [] }));
        if (!items.length) return null;
        items.forEach(it => st.clips.push(it));
        return Object.assign(base, { items, i: 0, step: 0, stepAt: now, plays: 0, slow: false });
      }
      if (item.kind === 'mvote') {
        const items = shuffle(Object.keys(st.last || {}).map(Number)).map(id => ({ id, round: item.round, ref: st.last[id], votes: 0 }));
        if (!items.length) return null;
        items.forEach(it => st.mouths.push(it));
        const m = Object.assign(base, { items, votes: {}, step: 0, stepAt: now, until: now + MOUTH_VOTE_MS, best: [] });
        hurryMouth(m, now);
        return m;
      }
      if (item.kind === 'judge') {
        const items = shuffle(Object.keys(st.last || {}).map(Number)).map(id => ({ id, round: item.round, poker: st.pokers[id], smile: st.last[id], votes: {}, yes: 0, no: 0, ok: false }));
        if (!items.length) return null;
        items.forEach(it => st.smiles.push(it));
        const j = Object.assign(base, { items, i: 0, step: 0, stepAt: now, until: now, best: [] });
        openVote(j, now);
        return j;
      }
      if (item.kind === 'show') {
        const list = st.pairs.filter(p => !p.shown);
        return list.length ? Object.assign(base, { list, i: 0, step: 0, stepAt: now }) : null;
      }
      if (item.kind === 'gallery') {
        const items = shuffle(Object.keys(st.last || {}).map(Number)).map(id => ({ id, ref: st.last[id] }));
        if (!items.length) return null;
        const g = Object.assign(base, { task: st.lastTask, items, votes: {}, until: now + GALLERY_MS });
        st.galleries.push(g);
        return g;
      }
      if (item.kind === 'riddle') {
        const items = shuffle(Object.keys(st.last || {}).map(Number)).map(id => Object.assign({ id }, st.last[id]));
        if (!items.length) return null;
        items.forEach(it => st.riddles.push(it));
        return Object.assign(base, { items, i: 0, startAt: now, solved: null });
      }
      st.over = true;
      return base;
    }
    // on to the next phase; one with nothing to show (nobody took a photo) is skipped
    function next(now) {
      do {
        st.at++;
        while (plan[st.at].kind === 'vround') plan.splice(st.at, 1, ...turns(plan[st.at].round));
        st.phase = build(plan[st.at], now);
      } while (!st.phase);
      st.rev++;
    }
    // Reihum Regie: everybody who is there when the round starts directs once, and their clip shows right after
    function turns(round) {
      const ids = st.players.slice();
      return [].concat(...ids.map((dir, k) => [{ kind: 'vdreh', round, dir, turn: k + 1, turns: ids.length }, { kind: 'kino', round }]));
    }
    // a photo phase ends: keep what was delivered for the phase that shows it
    function close(now) {
      const ph = st.phase;
      if (ph.kind === 'pose') st.poses = ph.shots;
      else if (ph.kind === 'copy') Object.keys(ph.shots).map(Number).forEach(id => st.pairs.push({ round: ph.round, by: id, tpl: ph.tpl[id], shot: ph.shots[id], hearts: [], shown: false }));
      else if (ph.kind === 'task') { st.last = ph.shots; st.lastTask = ph.task; }
      else if (ph.kind === 'zshoot') { st.last = {}; for (const id in ph.shots) st.last[id] = Object.assign({ ref: ph.shots[id] }, ph.focus[id] || { x: 0.5, y: 0.5 }); }
      else if (ph.kind === 'poker') st.pokers = ph.shots;
      else if (ph.kind === 'smile' || ph.kind === 'mouth') st.last = ph.shots;
      else if (VSHOOT.includes(ph.kind)) {
        st.last = ph.shots; st.lastTasks = {};
        for (const id in ph.shots) st.lastTasks[id] = ph.tasks ? ph.tasks[id] : ph.task;
      }
      else if (ph.kind === 'gallery') { if (cfg.wertung) for (const v in ph.votes) st.score[ph.votes[v]] = (st.score[ph.votes[v]] || 0) + 1; }
      next(now);
    }
    function showOn(now) {
      const ph = st.phase;
      if (ph.step === 0) { ph.step = 1; ph.stepAt = now; st.rev++; return; }
      ph.list[ph.i].shown = true;
      if (++ph.i >= ph.list.length) { next(now); return; }
      ph.step = 0; ph.stepAt = now; st.rev++;
    }
    function riddleOn(now) {
      const ph = st.phase;
      if (++ph.i >= ph.items.length) { next(now); return; }
      ph.startAt = now; ph.solved = null; st.rev++;
    }
    const allIn = (ph) => ph.kind === 'vdreh' ? ph.shots[ph.dir] !== undefined : st.players.length > 0 && st.players.every(id => ph.shots[id] !== undefined);
    const hurry = (ph, now) => { if (allIn(ph)) ph.until = Math.min(ph.until, now + (VSHOOT.includes(ph.kind) ? VGRACE_MS : GRACE_MS)); };

    // ---- Filmdreh ----
    // a phone reports how far its upload is; while any is running, the time being up does not end the phase
    const uploading = (ph, now) => Object.keys(ph.up).some(k => now - ph.up[k].at < UP_STALE_MS);
    function kinoOn(now) {
      const ph = st.phase;
      if (++ph.i >= ph.items.length) { next(now); return; }
      ph.step = 0; ph.stepAt = now; ph.plays = 0; ph.slow = false; st.rev++;
    }
    function kinoEnd(ph, now) { ph.step = 2; ph.stepAt = now; st.rev++; }

    // ---- Mini-Lächeln: one smile after the other ----
    // who votes on a smile: everybody who is still there, except whose smile it is
    const voters = (it) => st.players.filter(p => p !== it.id);
    const allVoted = (it) => voters(it).every(p => it.votes[p] !== undefined);
    function hurryVote(ph, now) { if (ph.step === 0 && allVoted(ph.items[ph.i])) ph.until = Math.min(ph.until, now + VOTE_GRACE_MS); }
    function openVote(ph, now) { ph.step = 0; ph.stepAt = now; ph.until = now + VOTE_MS; hurryVote(ph, now); }
    // A smile counts as recognised when at least as many saw it as did not (a tie is "just about").
    const share = (it) => it.yes / (it.yes + it.no);
    function verdict(ph, now) {
      const it = ph.items[ph.i];
      it.yes = 0; it.no = 0;
      for (const v in it.votes) { if (it.votes[v]) it.yes++; else it.no++; }
      it.ok = it.yes > 0 && it.yes >= it.no;
      ph.step = 1; ph.stepAt = now; st.rev++;
    }
    // after the last verdict: the recognised smile with the smallest share of yes votes is the round's smallest smile
    function podium(ph, now) {
      const seen = ph.items.filter(it => it.ok), low = Math.min(...seen.map(share));
      ph.best = seen.filter(it => share(it) === low).map(it => it.id);
      if (cfg.wertung) seen.forEach(it => { st.score[it.id] = (st.score[it.id] || 0) + (ph.best.includes(it.id) ? WIN_POINTS : SEEN_POINTS); });
      ph.step = 2; ph.stepAt = now; st.rev++;
    }
    // ---- Kleinster Mund: everybody picks one photo, not their own ----
    const mouthVoters = (ph) => st.players.filter(p => ph.items.some(it => it.id !== p));
    function hurryMouth(ph, now) { if (ph.step === 0 && mouthVoters(ph).every(p => ph.votes[p] !== undefined)) ph.until = Math.min(ph.until, now + GRACE_MS); }
    // most votes wins; with scoring every vote is a point, as in the hunt's gallery
    function mouthResult(ph, now) {
      ph.items.forEach(it => { it.votes = 0; });
      for (const v in ph.votes) { const it = ph.items.find(x => x.id === ph.votes[v]); if (it) it.votes++; }
      const top = Math.max(0, ...ph.items.map(it => it.votes));
      ph.best = top > 0 ? ph.items.filter(it => it.votes === top).map(it => it.id) : [];
      if (cfg.wertung) ph.items.forEach(it => { st.score[it.id] = (st.score[it.id] || 0) + it.votes; });
      ph.step = 1; ph.stepAt = now; st.rev++;
    }
    function mouthOn(now) { if (st.phase.step === 0) mouthResult(st.phase, now); else next(now); }
    function judgeOn(now) {
      const ph = st.phase;
      if (ph.step === 0) verdict(ph, now);
      else if (ph.step === 1) { if (ph.i + 1 < ph.items.length) { ph.i++; openVote(ph, now); st.rev++; } else podium(ph, now); }
      else next(now);
    }

    const game = {
      state: st, cfg,
      start(now) { next(now); },

      // a photo arrives. A second one replaces the first. Returns the replaced handle, so the screen can drop that picture
      photo(id, ref, now) {
        const ph = st.phase;
        if (!ph || !SHOOT.includes(ph.kind) || VSHOOT.includes(ph.kind) || !st.players.includes(id)) return { ok: false };
        const old = ph.shots[id];
        ph.shots[id] = ref;
        if (ph.kind === 'zshoot') delete ph.focus[id];        // a new photo: the zoom starts in the middle again
        hurry(ph, now); st.rev++;
        return { ok: true, old };
      },
      // Filmdreh: a clip arrives (in Reihum Regie only the director's). A second one replaces the first
      clip(id, ref, now) {
        const ph = st.phase;
        if (!ph || !VSHOOT.includes(ph.kind) || !st.players.includes(id) || (ph.kind === 'vdreh' && ph.dir !== id)) return { ok: false };
        const old = ph.shots[id];
        ph.shots[id] = ref; delete ph.up[id];
        hurry(ph, now); st.rev++;
        return { ok: true, old };
      },
      // Filmdreh: how far this phone's upload is (0..1). Only the first report changes what the phones see
      upload(id, p, now) {
        const ph = st.phase;
        if (!ph || !VSHOOT.includes(ph.kind) || !st.players.includes(id) || (ph.kind === 'vdreh' && ph.dir !== id)) return false;
        const fresh = !ph.up[id];
        ph.up[id] = { p: clamp(+p || 0, 0, 1), at: now };
        if (fresh) st.rev++;
        return true;
      },
      uploads(now) { const ph = st.phase; return ph && ph.up ? Object.keys(ph.up).filter(k => now - ph.up[k].at < UP_STALE_MS).map(k => ({ id: +k, p: ph.up[k].p })) : []; },
      // kino: the TV says the clip has played to its end
      ended(now) {
        const ph = st.phase;
        if (!ph || ph.kind !== 'kino' || ph.step !== 1) return false;
        kinoEnd(ph, now);
        return true;
      },
      // kino, the host: once more, or once more in slow motion
      replay(slow, now) {
        const ph = st.phase;
        if (!ph || ph.kind !== 'kino' || ph.step === 0) return false;
        ph.step = 1; ph.stepAt = now; ph.plays++; ph.slow = !!slow; st.rev++;
        return true;
      },
      // kino: 😂. Everybody's first laugh at somebody else's clip counts (a point, with scoring); 'fun' is any other
      // laugh, which only flies over the TV
      laugh(id) {
        const ph = st.phase, it = ph && ph.kind === 'kino' && ph.step > 0 ? ph.items[ph.i] : null;
        if (!it || !st.players.includes(id)) return false;
        if (it.id === id || it.laughs.includes(id)) return 'fun';
        it.laughs.push(id);
        if (cfg.wertung) st.score[it.id] = (st.score[it.id] || 0) + 1;
        st.rev++;
        return 'point';
      },
      // zoom riddle: where on the photo the zoom starts (0..1)
      focus(id, x, y) {
        const ph = st.phase;
        if (!ph || ph.kind !== 'zshoot' || ph.shots[id] === undefined || !(x >= 0 && x <= 1 && y >= 0 && y <= 1)) return false;
        ph.focus[id] = { x, y };
        return true;
      },
      heart(id) {
        const ph = st.phase, p = ph && ph.kind === 'show' && ph.step === 1 ? ph.list[ph.i] : null;
        if (!cfg.wertung || !p || p.by === id || !st.players.includes(id) || p.hearts.includes(id)) return false;
        p.hearts.push(id); st.score[p.by] = (st.score[p.by] || 0) + 1; st.rev++;
        return true;
      },
      // the hunt's gallery (scoring only) and Kleinster Mund (always: the vote is the game). A vote can be changed
      vote(id, target, now) {
        const ph = st.phase;
        if (ph && ph.kind === 'mvote') {
          if (ph.step !== 0 || id === target || !st.players.includes(id) || !ph.items.some(it => it.id === target)) return false;
          ph.votes[id] = target; hurryMouth(ph, now); st.rev++;
          return true;
        }
        if (!cfg.wertung || !ph || ph.kind !== 'gallery' || id === target || !st.players.includes(id) || !ph.items.some(it => it.id === target)) return false;
        ph.votes[id] = target; st.rev++;
        return true;
      },
      // zoom riddle: the photographer says who called it first (0: nobody, show it)
      guess(id, who, now) {
        const ph = st.phase, it = ph && ph.kind === 'riddle' ? ph.items[ph.i] : null;
        who = who | 0;
        if (!it || ph.solved || it.id !== id || who === id || (who && !st.players.includes(who))) return false;
        const p = game.progress(now);
        ph.solved = { by: who, at: now };
        if (cfg.wertung && who) { st.score[who] = (st.score[who] || 0) + (p < 1 / 3 ? 3 : p < 2 / 3 ? 2 : 1); st.score[id] = (st.score[id] || 0) + 1; }
        st.rev++;
        return true;
      },
      // Mini-Lächeln: does this player see a smile on the current pair? Can be changed until the verdict
      smileVote(id, yes, now) {
        const ph = st.phase, it = ph && ph.kind === 'judge' && ph.step === 0 ? ph.items[ph.i] : null;
        if (!it || it.id === id || !st.players.includes(id)) return false;
        it.votes[id] = !!yes;
        hurryVote(ph, now); st.rev++;
        return true;
      },
      progress(now) { const ph = st.phase; return ph && ph.kind === 'riddle' ? clamp((now - ph.startAt) / ZOOM_MS, 0, 1) : 0; },
      zoom(now) { const ph = st.phase; return !ph || ph.kind !== 'riddle' || ph.solved ? 1 : Math.pow(ZOOM_START, 1 - game.progress(now)); },

      // the host's "weiter": do not wait any longer / next pair / next riddle
      skip(now) {
        const ph = st.phase;
        if (!ph || st.over) return;
        if (SHOOT.includes(ph.kind) || ph.kind === 'gallery') close(now);
        else if (ph.kind === 'show') showOn(now);
        else if (ph.kind === 'riddle') { if (ph.solved) riddleOn(now); else { ph.solved = { by: 0, at: now }; st.rev++; } }
        else if (ph.kind === 'judge') judgeOn(now);
        else if (ph.kind === 'mvote') mouthOn(now);
        else if (ph.kind === 'kino') kinoOn(now);
      },
      step(now) {
        const ph = st.phase;
        if (!ph || st.over) return;
        if (VSHOOT.includes(ph.kind)) {
          if (now < ph.until) return;
          const busy = uploading(ph, now) && now < ph.until + UP_MAX_MS;
          if (!busy) close(now);
          else if (!ph.waiting) { ph.waiting = true; st.rev++; }     // the phones say what everybody is waiting for
        }
        else if (SHOOT.includes(ph.kind) || ph.kind === 'gallery') { if (now >= ph.until) close(now); }
        else if (ph.kind === 'show') { if (now - ph.stepAt >= (ph.step ? SHOW_MAX_MS : SHOW_ORIG_MS)) showOn(now); }
        else if (ph.kind === 'riddle') {
          if (!ph.solved) { if (now - ph.startAt >= ZOOM_MS) { ph.solved = { by: 0, at: now }; st.rev++; } }
          else if (now - ph.solved.at >= SOLVED_MS) riddleOn(now);
        }
        else if (ph.kind === 'judge') {
          if (ph.step === 0 ? now >= ph.until : now - ph.stepAt >= (ph.step === 1 ? VERDICT_MS : PODIUM_MS)) judgeOn(now);
        }
        else if (ph.kind === 'mvote') { if (ph.step === 0 ? now >= ph.until : now - ph.stepAt >= PODIUM_MS) mouthOn(now); }
        else if (ph.kind === 'kino') {
          if (ph.step === 0) { if (now - ph.stepAt >= TITLE_MS) { ph.step = 1; ph.stepAt = now; st.rev++; } }
          else if (ph.step === 1) { if (now - ph.stepAt >= CLIP_MAX_MS * (ph.slow ? 2 : 1)) kinoEnd(ph, now); }
          else if (now - ph.stepAt >= END_MS) kinoOn(now);
        }
      },

      // who comes later takes part from the running phase on; in a copy phase they get a painting.
      // Who was here before (their phone dropped out and came back) keeps the picture they were given: their photo
      // of it may already be in.
      join(id) {
        if (st.players.includes(id)) return;
        st.players.push(id); st.score[id] = st.score[id] || 0;
        if (st.phase && st.phase.kind === 'copy' && !st.phase.tpl[id]) st.phase.tpl[id] = { art: draw('art') };
        if (st.phase && st.phase.kind === 'vshoot' && st.phase.tasks && st.phase.tasks[id] === undefined) st.phase.tasks[id] = draw('vtask');
        st.rev++;
      },
      // who leaves: their photos stay in the show
      leave(id, now) {
        if (!st.players.includes(id)) return;
        st.players = st.players.filter(x => x !== id);
        if (st.phase && st.phase.up) delete st.phase.up[id];
        if (st.phase && st.phase.kind === 'vdreh' && st.phase.dir === id) { close(now); return; }    // the director has gone: next turn
        if (st.phase && SHOOT.includes(st.phase.kind)) hurry(st.phase, now);
        if (st.phase && st.phase.kind === 'judge') hurryVote(st.phase, now);
        if (st.phase && st.phase.kind === 'mvote') hurryMouth(st.phase, now);
        st.rev++;
      },
      winners() {
        if (!cfg.wertung) return [];
        const best = Math.max(0, ...st.players.map(id => st.score[id] || 0));
        return best > 0 ? st.players.filter(id => st.score[id] === best) : [];
      },

      // what one phone needs to know (the screen adds names and pictures)
      view(id, now) {
        const ph = st.phase, v = { phase: ph.kind, round: ph.round || 0, rounds: st.rounds, wertung: cfg.wertung, spiel: cfg.spiel, in: st.players.includes(id) };
        if (SHOOT.includes(ph.kind)) {
          v.left = Math.max(0, ph.until - now); v.done = ph.shots[id] !== undefined;
          v.count = st.players.filter(p => ph.shots[p] !== undefined).length; v.of = st.players.length;
          if (ph.kind === 'copy') v.tpl = ph.tpl[id] || null;
          if (ph.kind === 'task') v.task = ph.task;
          if (ph.kind === 'zshoot') v.focus = ph.focus[id] || { x: 0.5, y: 0.5 };
          if (ph.kind === 'vshoot') v.task = ph.tasks ? ph.tasks[id] : ph.task;
          if (ph.kind === 'vdreh') {
            v.task = ph.task; v.by = ph.dir; v.mine = ph.dir === id; v.turn = ph.turn; v.turns = ph.turns;
            v.count = ph.shots[ph.dir] !== undefined ? 1 : 0; v.of = 1;
          }
          if (VSHOOT.includes(ph.kind)) { v.dreh = cfg.dreh; v.wait = !!ph.waiting; }
        } else if (ph.kind === 'kino') {
          const it = ph.items[ph.i];
          v.i = ph.i + 1; v.n = ph.items.length; v.step = ph.step; v.by = it.id; v.mine = it.id === id; v.task = it.task;
          v.laughed = it.laughs.includes(id); v.laughs = it.laughs.length; v.slow = ph.slow; v.plays = ph.plays; v.dreh = cfg.dreh;
        } else if (ph.kind === 'show') {
          const p = ph.list[ph.i];
          v.i = ph.i + 1; v.n = ph.list.length; v.step = ph.step; v.mine = p.by === id; v.by = p.by; v.hearted = p.hearts.includes(id);
        } else if (ph.kind === 'gallery') {
          v.task = ph.task; v.voted = ph.votes[id] || 0; v.options = ph.items.filter(it => it.id !== id).map(it => it.id);
        } else if (ph.kind === 'riddle') {
          const it = ph.items[ph.i];
          v.i = ph.i + 1; v.n = ph.items.length; v.by = it.id; v.owner = it.id === id; v.solved = ph.solved ? ph.solved.by : null;
          v.options = st.players.filter(p => p !== it.id);
        } else if (ph.kind === 'judge') {
          v.i = ph.i + 1; v.n = ph.items.length; v.step = ph.step;
          if (ph.step < 2) {
            const it = ph.items[ph.i], vs = voters(it);
            v.by = it.id; v.mine = it.id === id; v.voted = it.votes[id] === undefined ? null : it.votes[id];
            v.count = vs.filter(p => it.votes[p] !== undefined).length; v.of = vs.length;
            if (ph.step === 1) { v.yes = it.yes; v.no = it.no; v.ok = it.ok; }
          } else {
            const it = ph.items.find(x => x.id === id);
            v.best = ph.best.slice(); v.smallest = ph.best.includes(id); v.result = it ? { yes: it.yes, no: it.no, ok: it.ok } : null;
          }
        } else if (ph.kind === 'mvote') {
          const vs = mouthVoters(ph), it = ph.items.find(x => x.id === id);
          v.step = ph.step;
          if (ph.step === 0) {
            v.voted = ph.votes[id] || 0; v.options = ph.items.filter(x => x.id !== id).map(x => x.id);
            v.count = vs.filter(p => ph.votes[p] !== undefined).length; v.of = vs.length;
          } else { v.best = ph.best.slice(); v.smallest = ph.best.includes(id); v.got = it ? it.votes : null; }
        } else if (ph.kind === 'over') { v.score = st.score[id] || 0; v.won = game.winners().includes(id); }
        return v;
      }
    };
    return game;
  }

  const api = { create, planFor, mulberry32, GRACE_MS, SHOW_ORIG_MS, SHOW_MAX_MS, GALLERY_MS, ZOOM_MS, SOLVED_MS, ZOOM_START,
    VOTE_MS, VOTE_GRACE_MS, VERDICT_MS, PODIUM_MS, WIN_POINTS, SEEN_POINTS, MOUTH_VOTE_MS,
    VGRACE_MS, UP_STALE_MS, UP_MAX_MS, TITLE_MS, END_MS, CLIP_MAX_MS, VSHOOT };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.FotoRules = api;
})(typeof window !== 'undefined' ? window : globalThis);
