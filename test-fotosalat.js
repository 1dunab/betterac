// Rule tests for Fotosalat: rules.js — the order of the mini-games, dealing pictures, hearts and votes,
// the zoom riddle, joining and leaving. No DOM, no pictures: a photo is just a number here.
const R = require('./public/games/fotosalat/rules.js');
const ART = require('./public/games/fotosalat/art.js');
const TASKS = require('./public/games/fotosalat/tasks.js');
const fs = require('fs');

let checks = 0;
function fail(msg) { console.error('FEHLER: ' + msg); process.exitCode = 1; }
function ok(cond, msg) { checks++; if (!cond) fail(msg); }
function eq(a, b, msg) { checks++; if (a !== b) fail(msg + ' (expected ' + b + ', got ' + a + ')'); }

const mk = (cfg, ids, seed) => { const g = R.create({ ids: ids || [1, 2, 3], cfg: Object.assign({ zeit: 60 }, cfg), arts: ART.length, tasks: TASKS.length, seed: seed || 5 }); g.start(0); return g; };
const kinds = (cfg) => R.planFor(cfg).map(p => p.kind + (p.src ? ':' + p.src : '')).join(' ');
let photoNo = 100;
const shoot = (g, ids, now) => ids.forEach(id => g.photo(id, ++photoNo, now));

// ---- the data ----
ok(ART.length >= 24, 'at least 24 paintings: eight players, three rounds, no painting twice');
ART.forEach(a => ok(a.title && a.by && a.year && a.w > 0 && a.h > 0 && fs.existsSync('./public/games/fotosalat/art/' + a.f), 'painting ' + a.f + ' is there with title and painter'));
eq(new Set(ART.map(a => a.f)).size, ART.length, 'no painting twice in the list');
ok(TASKS.length >= 50 && new Set(TASKS).size === TASKS.length && TASKS.every(t => typeof t === 'string' && t.length > 3 && t.length < 60), 'at least 50 different hunt tasks, short enough for the TV');

// ---- the order of phases ----
eq(kinds({ spiel: 'nachmachen', vorlagen: 'gemaelde', runden: 3 }), 'copy:art copy:art copy:art show over', 'paintings: three rounds, then the show');
eq(kinds({ spiel: 'nachmachen', vorlagen: 'posen', runden: 2 }), 'pose copy:pose pose copy:pose show over', 'own poses: strike one, copy one');
eq(kinds({ spiel: 'nachmachen', vorlagen: 'mix', runden: 3 }), 'copy:art pose copy:pose copy:art show over', 'mixed: painting, pose, painting');
eq(kinds({ spiel: 'jagd', runden: 2 }), 'task gallery task gallery over', 'the hunt');
eq(kinds({ spiel: 'zoom', runden: 1 }), 'zshoot riddle over', 'the zoom riddle');
eq(kinds({ spiel: 'laecheln', runden: 2 }), 'poker smile judge poker smile judge over', 'Mini-Lächeln: a straight face, the smallest smile, the vote');
eq(kinds({ spiel: 'mund', runden: 2 }), 'mouth mvote mouth mvote over', 'Kleinster Mund: one selfie, one vote');
eq(kinds({ spiel: 'mix', runden: 5 }), 'copy:art show task gallery zshoot riddle poker smile judge mouth mvote over', 'the mixed bag: one round of each');

// ---- Nachmachen with paintings ----
{
  const g = mk({ spiel: 'nachmachen', vorlagen: 'gemaelde', runden: 3, wertung: 'an' }), st = g.state;
  eq(st.phase.kind, 'copy', 'starts with copying'); eq(st.rounds, 3, 'three rounds');
  const seen = new Set();
  for (let r = 1, t0 = 0; r <= 3; r++, t0 += 40000 + R.GRACE_MS) {      // each round starts when the one before closed
    const tpl = st.phase.tpl;
    eq(st.phase.round, r, 'round ' + r);
    [1, 2, 3].forEach(id => { ok(tpl[id].art >= 0 && tpl[id].art < ART.length && !seen.has(tpl[id].art), 'everybody gets a painting nobody had yet'); seen.add(tpl[id].art); });
    const v = g.view(1, t0);
    ok(v.phase === 'copy' && v.tpl.art === tpl[1].art && v.left === 60000 && !v.done && v.of === 3, 'the phone knows its painting and the time');
    shoot(g, [1, 2], t0 + 1000);
    g.step(t0 + 30000);
    eq(st.phase.kind + st.phase.round, 'copy' + r, 'two of three delivered: still waiting');
    eq(g.view(1, t0 + 30000).done, true, 'the phone knows it has delivered'); eq(g.view(3, t0 + 30000).count, 2, 'and how many have');
    const first = st.phase.shots[1], again = g.photo(1, ++photoNo, t0 + 31000);
    ok(again.ok && again.old === first && st.phase.shots[1] === photoNo, 'a second photo replaces the first');
    shoot(g, [3], t0 + 40000);
    eq(st.phase.until, t0 + 40000 + R.GRACE_MS, 'everybody delivered: a short grace period');
    g.step(t0 + 40000 + R.GRACE_MS - 1); eq(st.phase.round, r, 'not yet');
    g.step(t0 + 40000 + R.GRACE_MS);
  }
  eq(st.phase.kind, 'show', 'after three rounds: the show'); eq(st.pairs.length, 9, 'nine pairs');
  ok(!g.photo(1, 1, 300000).ok, 'no photos during the show');
  // the show: original alone, then the copy; hearts only for others, only once, only when the copy is visible
  let now = 300000;
  const p0 = st.phase.list[0], other = [1, 2, 3].find(id => id !== p0.by);
  eq(st.phase.step, 0, 'first the original alone');
  ok(!g.heart(other), 'no heart before the copy is shown');
  g.step(now + R.SHOW_ORIG_MS);
  eq(st.phase.step, 1, 'then the copy appears by itself');
  ok(!g.heart(p0.by), 'no heart for your own photo'); ok(g.heart(other), 'a heart for somebody else\'s'); ok(!g.heart(other), 'only one');
  eq(st.score[p0.by], 1, 'a heart is a point');
  const v = g.view(p0.by, now), vo = g.view(other, now);
  ok(v.mine && !vo.mine && vo.hearted && v.i === 1 && v.n === 9 && v.step === 1, 'the phones know whose pair is up');
  g.skip(now);
  eq(st.phase.i, 1, 'the host taps: next pair'); eq(st.phase.step, 0, 'original first again');
  g.skip(now); eq(st.phase.step, 1, 'the host can also reveal early');
  now += 100; g.step(now + R.SHOW_MAX_MS); eq(st.phase.i, 2, 'a pair nobody taps away goes by itself');
  for (let i = 0; i < 40 && st.phase.kind === 'show'; i++) g.skip(now);
  eq(st.phase.kind, 'over', 'after the last pair: over'); ok(st.over, 'flag');
  eq(g.winners().join(), String(p0.by), 'the one heart wins');
  ok(g.view(p0.by, now).won && !g.view(other, now).won && g.view(p0.by, now).score === 1, 'the phones know who won');
  g.skip(now); g.step(now + 1e7); eq(st.phase.kind, 'over', 'over stays over');
}
{
  // nobody delivers: the round has no pairs, the show is skipped
  const g = mk({ spiel: 'nachmachen', vorlagen: 'gemaelde', runden: 1 });
  g.step(60000);
  eq(g.state.phase.kind, 'over', 'no photos at all: straight to the end');
  // without scoring: no hearts, no winner
  const h = mk({ spiel: 'nachmachen', vorlagen: 'gemaelde', runden: 1 });
  shoot(h, [1, 2, 3], 0); h.skip(10); h.skip(20);
  ok(!h.heart(1) && !h.heart(2) && !h.heart(3) && h.winners().length === 0, 'scoring off: no hearts, nobody wins');
}

// ---- Nachmachen with own poses ----
for (let seed = 1; seed <= 30; seed++) {
  const g = mk({ spiel: 'nachmachen', vorlagen: 'posen', runden: 1 }, [1, 2, 3, 4], seed), st = g.state;
  eq(st.phase.kind, 'pose', 'first everybody strikes a pose');
  g.photo(1, 11, 0); g.photo(2, 12, 0); g.photo(3, 13, 0); g.photo(4, 14, 0);
  g.skip(100);
  const tpl = st.phase.tpl;
  ok(st.phase.kind === 'copy' && [1, 2, 3, 4].every(id => tpl[id].pose && tpl[id].by !== id && tpl[id].pose === 10 + tpl[id].by), 'seed ' + seed + ': everybody copies somebody else\'s pose');
  eq(new Set([1, 2, 3, 4].map(id => tpl[id].by)).size, 4, 'seed ' + seed + ': every pose is copied once');
}
{
  // only some strike a pose
  let g = mk({ spiel: 'nachmachen', vorlagen: 'posen', runden: 1 }, [1, 2, 3]);
  g.photo(2, 12, 0); g.skip(100);
  let tpl = g.state.phase.tpl;
  ok(tpl[1].by === 2 && tpl[3].by === 2 && tpl[2].art !== undefined, 'one pose only: the others copy it, its owner gets a painting');
  g = mk({ spiel: 'nachmachen', vorlagen: 'posen', runden: 1 }, [1, 2, 3]);
  g.skip(100);
  ok([1, 2, 3].every(id => g.state.phase.tpl[id].art !== undefined), 'no pose at all: paintings for everybody');
  g = mk({ spiel: 'nachmachen', vorlagen: 'posen', runden: 1 }, [1, 2, 3]);
  g.photo(1, 11, 0); g.photo(2, 12, 0); g.leave(2, 50); g.skip(100);
  tpl = g.state.phase.tpl;
  ok(!tpl[2] && tpl[1].by === 2 && [1, 2].includes(tpl[3].by), 'somebody left after posing: the pose is still copied, they get none');
  // the pair remembers which pose it copied
  g.photo(1, 21, 200); g.skip(300);
  const p = g.state.phase.list[0];
  ok(g.state.phase.kind === 'show' && p.by === 1 && p.shot === 21 && p.tpl.pose === 12 && p.tpl.by === 2, 'the show pairs the pose with its copy');
}

// ---- the hunt ----
{
  const g = mk({ spiel: 'jagd', runden: 2, wertung: 'an' }), st = g.state;
  const t1 = st.phase.task;
  ok(st.phase.kind === 'task' && t1 >= 0 && t1 < TASKS.length && g.view(1, 0).task === t1, 'a task for everybody');
  shoot(g, [1, 3], 1000);
  g.step(60000);
  eq(st.phase.kind, 'gallery', 'time is up: the gallery'); eq(st.phase.items.length, 2, 'with the two photos that came');
  eq(g.view(2, 60000).options.slice().sort().join(), '1,3', 'who took none can vote for both'); eq(g.view(1, 60000).options.join(), '3', 'nobody can vote for themselves');
  ok(!g.vote(1, 1) && !g.vote(1, 2) && !g.vote(9, 1), 'not for yourself, not for somebody without a photo, not by a stranger');
  ok(g.vote(1, 3) && g.vote(2, 3) && g.vote(3, 1), 'votes');
  ok(g.vote(2, 1), 'a vote can be changed'); eq(g.view(2, 60000).voted, 1, 'the phone knows its vote');
  eq(st.score[1] + st.score[3], 0, 'votes count when the gallery closes');
  g.skip(61000);
  ok(st.score[1] === 2 && st.score[3] === 1, 'counted');
  ok(st.phase.kind === 'task' && st.phase.round === 2 && st.phase.task !== t1, 'second round: another task');
  g.step(61000 + 60000);
  eq(st.phase.kind, 'over', 'nobody found anything: no gallery');
  eq(g.winners().join(), '1', 'winner');
  const u = mk({ spiel: 'jagd', runden: 1 });
  shoot(u, [1, 2], 0); u.skip(1);
  ok(!u.vote(1, 2), 'scoring off: no votes');
  u.step(1 + R.GALLERY_MS); eq(u.state.phase.kind, 'over', 'the gallery closes by itself');
}

// ---- the zoom riddle ----
{
  const g = mk({ spiel: 'zoom', runden: 1, wertung: 'an' }, [1, 2, 3]), st = g.state;
  eq(st.phase.kind, 'zshoot', 'first everybody photographs something');
  ok(!g.focus(1, 0.2, 0.2), 'no zoom point before the photo');
  shoot(g, [1, 2], 0);
  ok(g.focus(1, 0.2, 0.8) && !g.focus(1, 2, 0.5), 'the zoom point, inside the photo only');
  eq(JSON.stringify(g.view(1, 0).focus), '{"x":0.2,"y":0.8}', 'the phone gets it back'); eq(g.view(2, 0).focus.x, 0.5, 'default: the middle');
  g.photo(1, 77, 10); eq(g.view(1, 10).focus.x, 0.5, 'a new photo starts in the middle again');
  g.focus(1, 0.2, 0.8);
  g.skip(1000);
  eq(st.phase.kind, 'riddle', 'then the riddles'); eq(st.phase.items.length, 2, 'two photos');
  let it = st.phase.items[0];
  const mine = it.id === 1 ? it : st.phase.items[1];
  ok(mine.ref === 77 && mine.x === 0.2 && mine.y === 0.8, 'photo and zoom point travel together');
  eq(Math.round(g.zoom(1000)), R.ZOOM_START, 'starts zoomed in'); ok(g.zoom(1000 + R.ZOOM_MS / 2) < R.ZOOM_START / 2 && g.zoom(1000 + R.ZOOM_MS / 2) > 1, 'zooms out');
  const owner = it.id, a = [1, 2, 3].find(x => x !== owner);
  const v = g.view(owner, 1000), va = g.view(a, 1000);
  ok(v.owner && !va.owner && v.options.length === 2 && !v.options.includes(owner) && va.by === owner && v.solved === null, 'the photographer gets the others to choose from');
  ok(!g.guess(a, a, 2000) && !g.guess(owner, owner, 2000) && !g.guess(owner, 9, 2000), 'only the photographer decides, never for themselves or a stranger');
  ok(g.guess(owner, a, 1000 + R.ZOOM_MS * 0.2), 'called early');
  ok(st.score[a] === 3 && st.score[owner] === 1, 'early: three points, one for the photo');
  eq(g.zoom(1000 + R.ZOOM_MS * 0.2), 1, 'solved: the whole photo'); eq(g.view(a, 0).solved, a, 'the phones know who got it');
  ok(!g.guess(owner, a, 9000), 'once');
  g.step(1000 + R.ZOOM_MS * 0.2 + R.SOLVED_MS);
  eq(st.phase.i, 1, 'next riddle');
  it = st.phase.items[1];
  const t0 = st.phase.startAt;
  g.step(t0 + R.ZOOM_MS - 1); eq(st.phase.solved, null, 'runs');
  g.step(t0 + R.ZOOM_MS); eq(st.phase.solved.by, 0, 'nobody called it: shown anyway');
  const before = JSON.stringify(st.score);
  ok(!g.guess(it.id, a, t0 + R.ZOOM_MS + 1) && JSON.stringify(st.score) === before, 'too late for points');
  g.step(t0 + R.ZOOM_MS + R.SOLVED_MS);
  eq(st.phase.kind, 'over', 'over');
  // points by thirds; "nobody" gives none; the host can move on
  const h = mk({ spiel: 'zoom', runden: 1, wertung: 'an' }, [1, 2]);
  shoot(h, [1, 2], 0); h.skip(0);
  let o = h.state.phase.items[0].id, x = o === 1 ? 2 : 1;
  h.guess(o, x, R.ZOOM_MS * 0.5); eq(h.state.score[x], 2, 'middle third: two points');
  h.skip(R.ZOOM_MS); eq(h.state.phase.i, 1, 'host: next riddle');
  o = h.state.phase.items[1].id; x = o === 1 ? 2 : 1;
  h.skip(R.ZOOM_MS + 5); eq(h.state.phase.solved.by, 0, 'host on an open riddle: show it');
  ok(!h.guess(o, x, R.ZOOM_MS + 6), 'then it is closed');
  h.skip(R.ZOOM_MS + 7); eq(h.state.phase.kind, 'over', 'and on');
}

// ---- the mixed bag, joining and leaving ----
{
  const g = mk({ spiel: 'mix' }, [1, 2]), st = g.state;
  eq(st.rounds, 5, 'five rounds');
  g.join(3); g.join(3);
  ok(st.players.length === 3 && st.phase.tpl[3].art !== undefined && ![st.phase.tpl[1].art, st.phase.tpl[2].art].includes(st.phase.tpl[3].art), 'a latecomer gets a painting of their own right away');
  shoot(g, [1, 2], 0);
  eq(st.phase.until, 60000, 'with the latecomer missing there is no hurry');
  g.leave(3, 500);
  eq(st.phase.until, 500 + R.GRACE_MS, 'they leave: now everybody has delivered');
  ok(!g.photo(3, 1, 600).ok, 'who left cannot send photos');
  g.step(500 + R.GRACE_MS);
  eq(st.phase.kind, 'show', 'the show of this one round'); eq(st.phase.list.length, 2, 'two pairs');
  g.leave(st.phase.list[0].by, 4000);
  eq(st.phase.list.length, 2, 'who leaves stays in the show');
  g.skip(4000); g.skip(4000); g.skip(4000); g.skip(4000);
  eq(st.phase.kind, 'task', 'then the hunt');
  shoot(g, st.players, 5000); g.skip(5001);
  eq(st.phase.kind, 'gallery', 'gallery'); g.skip(5002);
  eq(st.phase.kind, 'zshoot', 'then the zoom riddle'); shoot(g, st.players, 6000); g.skip(6001);
  eq(st.phase.kind, 'riddle', 'riddle'); g.skip(6002); g.skip(6003);
  eq(st.phase.kind, 'poker', 'then the smallest smile'); shoot(g, st.players, 7000); g.skip(7001);
  eq(st.phase.kind, 'smile', 'smile'); shoot(g, st.players, 7002); g.skip(7003);
  eq(st.phase.kind, 'judge', 'judge'); for (let i = 0; i < 10 && st.phase.kind === 'judge'; i++) g.skip(7004 + i);
  eq(st.phase.kind, 'mouth', 'then the smallest mouth'); shoot(g, st.players, 8000); g.skip(8001);
  eq(st.phase.kind, 'mvote', 'mvote'); g.skip(8002); g.skip(8003);
  eq(st.phase.kind, 'over', 'over');
}

// ---- Mini-Lächeln ----
{
  const g = mk({ spiel: 'laecheln', runden: 2, wertung: 'an' }, [1, 2, 3, 4]), st = g.state;
  eq(st.phase.kind, 'poker', 'first the straight face');
  ok(g.view(1, 0).phase === 'poker' && g.view(1, 0).left === 60000, 'a photo phase like the others');
  g.photo(1, 11, 0); g.photo(2, 12, 0); g.photo(3, 13, 0);         // Dino takes no straight face
  g.skip(100);
  eq(st.phase.kind, 'smile', 'then the smallest smile');
  ok(!g.smileVote(2, true, 100), 'no voting while the photos are taken');
  g.photo(1, 21, 200); g.photo(2, 22, 200); g.photo(4, 24, 200);   // Cleo takes no smile
  g.skip(300);
  let ph = st.phase;
  eq(ph.kind, 'judge', 'then the vote'); eq(ph.items.length, 3, 'only who smiled is judged');
  const byId = {}; ph.items.forEach(it => { byId[it.id] = it; });
  ok(byId[1].poker === 11 && byId[1].smile === 21 && byId[4].poker === undefined && byId[4].smile === 24 && !byId[3], 'each smile with its own straight face, if there is one');
  eq(st.smiles.length, 3, 'the smiles are kept for the album');
  eq(ph.step, 0, 'voting'); eq(ph.until, 300 + R.VOTE_MS, 'with a time limit');
  const o = ph.items[0].id, others = [1, 2, 3, 4].filter(x => x !== o);
  let v = g.view(o, 300), vo = g.view(others[0], 300);
  ok(v.mine && !vo.mine && vo.by === o && vo.voted === null && vo.count === 0 && vo.of === 3 && v.i === 1 && v.n === 3, 'the phones know whose smile it is and who has voted');
  ok(!g.smileVote(o, true, 400), 'nobody votes on their own smile'); ok(!g.smileVote(9, true, 400), 'nor a stranger');
  ok(g.smileVote(others[0], true, 400) && g.smileVote(others[1], false, 400), 'votes');
  eq(g.view(others[1], 400).voted, false, 'the phone knows its vote');
  ok(g.smileVote(others[1], true, 500), 'a vote can be changed');
  eq(ph.until, 300 + R.VOTE_MS, 'one voter missing: no hurry');
  g.smileVote(others[2], false, 600);
  eq(ph.until, 600 + R.VOTE_GRACE_MS, 'everybody has voted: a moment to change one\'s mind');
  g.step(600 + R.VOTE_GRACE_MS - 1); eq(ph.step, 0, 'not yet');
  g.step(600 + R.VOTE_GRACE_MS);
  ok(ph.step === 1 && ph.items[0].yes === 2 && ph.items[0].no === 1 && ph.items[0].ok, 'the verdict: two of three saw it');
  vo = g.view(others[2], 2200);
  ok(vo.yes === 2 && vo.no === 1 && vo.ok === true, 'the phones get the verdict');
  ok(!g.smileVote(others[2], true, 2200), 'no votes after the verdict');
  let t = 2100 + R.VERDICT_MS;
  g.step(t); ok(ph.i === 1 && ph.step === 0 && ph.until === t + R.VOTE_MS, 'the next smile after a moment');
  // the second smile: a tie is "just about recognised"
  let it = ph.items[1], vs = [1, 2, 3, 4].filter(x => x !== it.id);
  g.smileVote(vs[0], true, t); g.smileVote(vs[1], false, t);
  g.step(t + R.VOTE_MS);
  ok(ph.step === 1 && it.yes === 1 && it.no === 1 && it.ok, 'time is up: the votes so far count, a tie is recognised');
  g.skip(t + R.VOTE_MS + 1); eq(ph.i, 2, 'the host can move on');
  // the third: nobody sees it
  it = ph.items[2]; vs = [1, 2, 3, 4].filter(x => x !== it.id);
  vs.forEach(x => g.smileVote(x, false, t + R.VOTE_MS + 2));
  g.skip(t + R.VOTE_MS + 3);
  ok(ph.step === 1 && it.yes === 0 && !it.ok, 'the host reveals early: nobody saw it');
  g.skip(t + R.VOTE_MS + 4);
  eq(ph.step, 2, 'after the last verdict: the smallest smile');
  const tie = ph.items[1].id;
  eq(ph.best.join(), String(tie), 'the recognised smile with the fewest yes votes wins');
  ok(st.score[tie] === R.WIN_POINTS && st.score[o] === R.SEEN_POINTS && st.score[it.id] === 0, 'points: the smallest, the other recognised one, nothing for the unseen');
  ok(g.view(tie, 0).best.join() === String(tie) && g.view(tie, 0).result.ok && !g.view(it.id, 0).result.ok && g.view(3, 0).result === null, 'the phones know the winner and their own result');
  g.step(t + R.VOTE_MS + 4 + R.PODIUM_MS - 1); eq(st.phase.kind, 'judge', 'the podium stays');
  g.step(t + R.VOTE_MS + 4 + R.PODIUM_MS);
  ok(st.phase.kind === 'poker' && st.phase.round === 2, 'round two starts with a new straight face');
  t = 100000;
  g.photo(1, 31, t); g.photo(2, 32, t); g.skip(t);
  g.photo(1, 41, t); g.photo(2, 42, t); g.skip(t);
  ph = st.phase;
  ok(ph.kind === 'judge' && ph.items.every(x => x.poker === 30 + x.id), 'round two judges against round two\'s straight faces');
  // somebody leaves while the others vote: they no longer hold the vote up
  it = ph.items[0]; vs = [1, 2, 3, 4].filter(x => x !== it.id);
  g.smileVote(vs[0], true, t); g.smileVote(vs[1], true, t);
  g.leave(vs[2], t + 10);
  eq(ph.until, t + 10 + R.VOTE_GRACE_MS, 'the last missing voter leaves: on');
  g.skip(t + 20); g.skip(t + 21);
  it = ph.items[1]; g.skip(t + 22); g.skip(t + 23);
  ok(ph.step === 2 && ph.best.join() === String(ph.items[0].id), 'nobody voted on the other: not recognised');
  g.skip(t + 24);
  eq(st.phase.kind, 'over', 'over');
  eq(g.winners().join(), String(tie), 'the overall winner');
  // nobody smiles: the judge is skipped; scoring off: votes, verdicts and a smallest smile, but no points
  const n = mk({ spiel: 'laecheln', runden: 1 }, [1, 2]);
  n.photo(1, 1, 0); n.skip(0); n.skip(1);
  eq(n.state.phase.kind, 'over', 'no smiles: nothing to vote on');
  const u = mk({ spiel: 'laecheln', runden: 1 }, [1, 2, 3]);
  u.skip(0); shoot(u, [1, 2, 3], 1); u.skip(2);
  ok(u.state.phase.kind === 'judge' && u.smileVote(u.state.phase.items[0].id === 1 ? 2 : 1, true, 3), 'scoring off: still a vote, it is the game');
  for (let i = 0; i < 8; i++) u.skip(4 + i);
  ok(u.state.over && [1, 2, 3].every(id => u.state.score[id] === 0) && u.winners().length === 0, 'but no points and no winner');
}

// ---- Kleinster Mund ----
{
  const g = mk({ spiel: 'mund', runden: 2, wertung: 'an' }, [1, 2, 3, 4]), st = g.state;
  eq(st.phase.kind, 'mouth', 'first the selfie');
  ok(!g.vote(2, 1, 0), 'no voting before the photos');
  g.photo(1, 11, 0); g.photo(2, 12, 0); g.photo(3, 13, 0);          // Dino takes none
  g.skip(100);
  let ph = st.phase;
  ok(ph.kind === 'mvote' && ph.items.length === 3 && ph.step === 0 && ph.until === 100 + R.MOUTH_VOTE_MS, 'then all mouths side by side, with a time limit');
  eq(st.mouths.length, 3, 'kept for the album');
  let v = g.view(1, 100), v4 = g.view(4, 100);
  ok(v.options.slice().sort().join() === '2,3' && v4.options.slice().sort().join() === '1,2,3' && v.voted === 0 && v.of === 4 && v.count === 0, 'everybody picks from the others\' photos, also who took none');
  ok(!g.vote(1, 1, 200) && !g.vote(1, 4, 200) && !g.vote(9, 1, 200), 'not yourself, not somebody without a photo, not a stranger');
  ok(g.vote(1, 2, 200) && g.vote(2, 3, 200) && g.vote(3, 2, 200), 'votes, with scoring off or on');
  eq(g.view(1, 200).voted, 2, 'the phone knows its pick');
  ok(g.vote(1, 3, 300), 'a pick can be changed');
  eq(ph.until, 100 + R.MOUTH_VOTE_MS, 'one missing: no hurry');
  g.vote(4, 2, 400);
  eq(ph.until, 400 + R.GRACE_MS, 'everybody has picked: a moment to change one\'s mind');
  g.step(400 + R.GRACE_MS);
  ok(ph.step === 1 && ph.best.slice().sort().join() === '2,3', 'a tie: both win');
  ok(st.score[2] === 2 && st.score[3] === 2 && st.score[1] === 0, 'with scoring a vote is a point');
  v = g.view(2, 500);
  ok(v.smallest && v.got === 2 && v.best.length === 2 && g.view(4, 500).got === null, 'the phones know the result');
  ok(!g.vote(1, 2, 600), 'no votes after the result');
  g.step(400 + R.GRACE_MS + R.PODIUM_MS - 1); eq(st.phase.kind, 'mvote', 'the result stays');
  g.step(400 + R.GRACE_MS + R.PODIUM_MS);
  ok(st.phase.kind === 'mouth' && st.phase.round === 2, 'round two');
  // nobody votes, the time runs out: no winner; who leaves no longer holds the vote up
  g.photo(1, 21, 30000); g.photo(2, 22, 30000); g.skip(30001);
  ph = st.phase;
  g.vote(1, 2, 30002); g.vote(3, 1, 30002); g.vote(4, 1, 30002);
  eq(ph.until, 30001 + R.MOUTH_VOTE_MS, 'Ben has not picked yet');
  g.leave(2, 30010);
  eq(ph.until, 30010 + R.GRACE_MS, 'Ben leaves: on');
  g.skip(30020);
  ok(ph.best.join() === '1' && ph.items.find(it => it.id === 2).votes === 1, 'the vote of who left still counts');
  g.skip(30030);
  eq(st.phase.kind, 'over', 'over');
  const u = mk({ spiel: 'mund', runden: 1 }, [1, 2]);
  shoot(u, [1, 2], 0); u.skip(1);
  u.step(1 + R.MOUTH_VOTE_MS);
  ok(u.state.phase.step === 1 && u.state.phase.best.length === 0, 'nobody picked: no smallest mouth');
  u.skip(2 + R.MOUTH_VOTE_MS);
  ok(u.state.over && u.winners().length === 0, 'scoring off: nobody wins the game');
}

// ---- a phone drops out in the middle of a copy and comes back: same picture, its photo still counts ----
{
  const g = mk({ spiel: 'nachmachen', vorlagen: 'posen', runden: 1 }, [1, 2, 3]), st = g.state;
  shoot(g, [1, 2, 3], 0); g.step(R.GRACE_MS);
  eq(st.phase.kind, 'copy', 'the poses are in, now the copies');
  const before = JSON.stringify(st.phase.tpl[2]);
  ok(st.phase.tpl[2].pose !== undefined, 'player 2 copies a pose');
  g.photo(2, 77, 100); g.leave(2, 200); g.join(2);
  eq(JSON.stringify(st.phase.tpl[2]), before, 'back again: still the same pose to copy');
  g.skip(300);
  const pair = st.pairs.find(p => p.by === 2);
  ok(pair && pair.shot === 77 && JSON.stringify(pair.tpl) === before, 'the photo taken before the drop pairs with that pose');
}

// ---- many players, many rounds: paintings run out only then, and the supply starts again ----
{
  const g = mk({ spiel: 'nachmachen', vorlagen: 'gemaelde', runden: 6 }, [1, 2, 3, 4, 5, 6, 7, 8]);
  const seen = [];
  for (let r = 0; r < 6; r++) { seen.push(...Object.values(g.state.phase.tpl).map(t => t.art)); g.skip(r); }
  eq(new Set(seen.slice(0, 24)).size, 24, 'eight players, three rounds: 24 different paintings');
  ok(seen.every(a => a >= 0 && a < ART.length), 'after that they come round again');
}

// ================= Filmdreh =================
const VTASKS = require('./public/games/fotosalat/vtasks.js');
ok(VTASKS.length >= 40 && new Set(VTASKS).size === VTASKS.length && VTASKS.every(t => typeof t === 'string' && t.length > 10 && t.length <= 110), 'at least 40 different clip tasks, two lines on the TV at most');
eq(kinds({ spiel: 'film', dreh: 'eigene', runden: 2 }), 'vshoot kino vshoot kino over', 'Filmdreh: film, then the cinema');
eq(kinds({ spiel: 'film', dreh: 'gleich', runden: 1 }), 'vshoot kino over', 'all the same task: the same phases');
eq(kinds({ spiel: 'film', dreh: 'reihum', runden: 2 }), 'vround vround over', 'Reihum Regie: one marker per round, the turns come when it starts');
const mkv = (cfg, ids, seed) => { const g = R.create({ ids: ids || [1, 2, 3], cfg: Object.assign({ zeit: 60, spiel: 'film' }, cfg), arts: ART.length, tasks: TASKS.length, vtasks: VTASKS.length, seed: seed || 5 }); g.start(0); return g; };
let clipNo = 500;
{ // ---- each their own task ----
  const g = mkv({ dreh: 'eigene', runden: 2, wertung: 'an' }), st = g.state;
  ok(g.cfg.dreh === 'eigene' && R.create({ ids: [1], cfg: { spiel: 'film', dreh: 'quatsch' } }).cfg.dreh === 'eigene', 'eigene is the default and what an unknown value becomes');
  eq(st.phase.kind, 'vshoot', 'start: filming');
  const t = st.phase.tasks;
  ok(Object.keys(t).length === 3 && new Set(Object.values(t)).size === 3 && Object.values(t).every(x => x >= 0 && x < VTASKS.length), 'everybody gets a task of their own');
  eq(g.view(2, 1000).task, t[2], 'the phone is told its own task');
  ok(g.view(2, 1000).dreh === 'eigene' && g.view(2, 1000).wait === false && g.view(2, 1000).left === 59000, 'and how the round works, and its time');
  ok(!g.photo(1, 1, 10).ok, 'a photo does not count in a video round');
  let r = g.clip(1, ++clipNo, 10);
  ok(r.ok && r.old === undefined && st.phase.shots[1] === clipNo, 'a clip arrives');
  r = g.clip(1, ++clipNo, 20);
  ok(r.ok && r.old === clipNo - 1, 'a second clip replaces the first and hands back the old one');
  g.join(4);
  ok(st.phase.tasks[4] >= 0 && !Object.values(t).slice(0, 3).includes(st.phase.tasks[4]), 'a latecomer gets a task too, none of the others\'');
  g.leave(4, 30);
  g.clip(2, ++clipNo, 1000); g.clip(3, ++clipNo, 1000);
  eq(st.phase.until, 1000 + R.VGRACE_MS, 'everybody has a clip: a few seconds for a retake, then on');
  g.step(1000 + R.VGRACE_MS);
  eq(st.phase.kind, 'kino', 'the cinema');
  const k = st.phase;
  ok(k.items.length === 3 && k.items.every(it => it.task === t[it.id] && it.ref >= 500 && it.round === 1) && k.step === 0, 'three clips, each with its task');
  ok(st.clips.length === 3, 'they are kept for 💾');
  const v0 = g.view(k.items[0].id, 7000);
  ok(v0.phase === 'kino' && v0.i === 1 && v0.n === 3 && v0.step === 0 && v0.mine === true && v0.task === k.items[0].task, 'the phones know which clip is on');
  ok(g.laugh(1) === false, 'no 😂 during the title');
  ok(!g.ended(7000), 'and no end of a clip that is not playing');
  g.step(6000 + R.TITLE_MS);
  eq(k.step, 1, 'after the title the clip plays');
  const owner = k.items[0].id, other = [1, 2, 3].find(x => x !== owner), third = [1, 2, 3].find(x => x !== owner && x !== other);
  eq(g.laugh(owner), 'fun', 'laughing at your own clip only flies over the TV');
  eq(g.laugh(other), 'point', 'a laugh from somebody else counts');
  eq(g.laugh(other), 'fun', 'once per clip');
  eq(st.score[owner], 1, 'with scoring: a point per laughing player');
  ok(g.replay(true, 9000) && k.step === 1 && k.slow === true && k.plays === 1, 'the host replays it in slow motion');
  ok(g.ended(12000) && k.step === 2, 'the TV says it has played to the end');
  ok(g.view(third, 12000).laughs === 1 && g.view(other, 12000).laughed === true && g.view(third, 12000).laughed === false, 'the phones know who laughed');
  eq(g.laugh(third), 'point', 'laughing after the end still counts');
  ok(g.replay(false, 13000) && k.step === 1 && !k.slow && k.plays === 2, 'once more at normal speed');
  g.ended(14000); g.step(14000 + R.END_MS);
  ok(k.i === 1 && k.step === 0 && k.plays === 0 && !k.slow, 'a while after the end: the next clip, from its title');
  g.step(14000 + R.END_MS + R.TITLE_MS);
  g.step(14000 + R.END_MS + R.TITLE_MS + R.CLIP_MAX_MS);
  eq(k.step, 2, 'a clip whose end never comes stops after a while');
  g.skip(200000);
  eq(k.i, 2, 'the host skips to the next clip');
  g.skip(200001);
  ok(st.phase.kind === 'vshoot' && st.phase.round === 2, 'after the last clip: round 2');
  ok(Object.values(st.phase.tasks).every(x => !Object.values(t).includes(x)), 'with new tasks');
}
{ // ---- all the same task; uploads are waited for ----
  const g = mkv({ dreh: 'gleich', runden: 1 }), st = g.state, ph = st.phase;
  ok(ph.task >= 0 && ph.tasks === undefined && [1, 2, 3].every(id => g.view(id, 0).task === ph.task), 'everybody films the same task');
  ok(g.upload(1, 0.3, 50000) && !g.upload(9, 0.3, 50000), 'a player reports their upload; a stranger does not');
  const rev = st.rev;
  g.upload(1, 0.5, 58000);
  eq(st.rev, rev, 'progress reports do not bother the phones');
  ok(g.uploads(58000).length === 1 && g.uploads(58000)[0].p === 0.5, 'the TV sees the running upload');
  g.step(60000);
  ok(st.phase === ph && ph.waiting === true && g.view(2, 60000).wait === true && st.rev > rev, 'time is up while an upload runs: the round waits, and the phones are told');
  g.upload(1, 0.9, 70000);
  g.step(80000);
  eq(st.phase, ph, 'still waiting while progress comes in');
  g.step(70000 + R.UP_STALE_MS);
  ok(st.phase.kind === 'over', 'no word from the upload for a while: on (nobody had a clip, so no cinema)');
  const g2 = mkv({ dreh: 'gleich', runden: 1 });
  g2.clip(2, ++clipNo, 100);
  for (let t = 50000; t < 60000 + R.UP_MAX_MS; t += 5000) { g2.upload(1, 0.1, t); g2.step(t); }
  eq(g2.state.phase.kind, 'vshoot', 'an upload that keeps running is waited for …');
  g2.upload(1, 0.1, 60000 + R.UP_MAX_MS); g2.step(60000 + R.UP_MAX_MS);
  ok(g2.state.phase.kind === 'kino' && g2.state.phase.items.length === 1, '… but not forever');
  const g3 = mkv({ dreh: 'gleich', runden: 1 });
  g3.clip(1, ++clipNo, 100); g3.upload(2, 0.5, 59000); g3.step(60000);
  ok(g3.state.phase.kind === 'vshoot', 'the time is up, Ben is still uploading');
  g3.clip(2, ++clipNo, 61000); g3.leave(3, 61000);
  ok(g3.state.phase.until === 60000 && g3.uploads(61000).length === 0, 'his clip arrives, Cleo leaves');
  g3.step(61001);
  ok(g3.state.phase.kind === 'kino' && g3.state.phase.items.every(it => it.task === g3.state.lastTasks[it.id]), 'nothing to wait for: the cinema, all with the same task');
}
{ // ---- Reihum Regie ----
  const g = mkv({ dreh: 'reihum', runden: 2, wertung: 'an' }, [1, 2, 3]), st = g.state;
  let ph = st.phase;
  ok(ph.kind === 'vdreh' && ph.dir === 1 && ph.turn === 1 && ph.turns === 3 && ph.task >= 0, 'the first player directs');
  const v1 = g.view(1, 0), v2 = g.view(2, 0);
  ok(v1.mine && !v2.mine && v2.by === 1 && v2.task === ph.task && v2.turn === 1 && v2.turns === 3 && v2.of === 1 && v2.count === 0, 'everybody sees who directs and the task');
  ok(!g.clip(2, ++clipNo, 10).ok && !g.upload(2, 0.5, 10), 'an actor cannot hand in a clip');
  ok(!g.photo(1, 1, 10).ok, 'nor a photo');
  g.clip(1, ++clipNo, 1000);
  ok(ph.until === 1000 + R.VGRACE_MS && g.view(3, 1000).count === 1, 'the director\'s clip is in: a few seconds, then on');
  g.step(1000 + R.VGRACE_MS);
  ok(st.phase.kind === 'kino' && st.phase.items.length === 1 && st.phase.items[0].id === 1 && st.phase.items[0].task === ph.task, 'right away the cinema, with that one clip');
  g.join(4);
  g.skip(10000);
  ph = st.phase;
  ok(ph.kind === 'vdreh' && ph.dir === 2 && ph.turn === 2, 'the next director');
  g.skip(11000);
  ok(st.phase.kind === 'vdreh' && st.phase.dir === 3, 'nobody filmed: no cinema, the next director');
  g.leave(3, 12000);
  ok(st.phase.kind === 'vdreh' && st.phase.round === 2 && st.phase.dir === 1, 'the director leaves: their turn is over, round 2 begins');
  ph = st.phase;
  ok(ph.turns === 3 && JSON.stringify(st.plan.filter(p => p.kind === 'vdreh' && p.round === 2).map(p => p.dir)) === '[1,2,4]', 'round 2: who is there directs, the latecomer too');
  g.leave(2, 12500);
  g.skip(13000);
  ok(st.phase.kind === 'vdreh' && st.phase.dir === 4, 'a director who left before their turn is skipped');
  g.clip(4, ++clipNo, 14000); g.skip(14001);
  eq(st.phase.kind, 'kino', 'Dino\'s clip');
  g.skip(14002);
  ok(st.phase.kind === 'over', 'the end');
}
{ // ---- a clip phase that nobody delivers to has no cinema; kino taps from nobody ----
  const g = mkv({ dreh: 'eigene', runden: 1 });
  ok(g.replay(false, 0) === false && g.ended(0) === false && g.laugh(1) === false, 'replay, end and 😂 only in the cinema');
  g.skip(10);
  eq(g.state.phase.kind, 'over', 'no clips: straight to the end');
}

console.log(process.exitCode ? '❌ Fotosalat-Regeln fehlgeschlagen' : '✅ Fotosalat: ' + checks + ' Regel-Checks bestanden');
