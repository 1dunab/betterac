// ============ Controller-Modul: PAPAGEIENPOST ============
// Vor dem Spiel: Crew wählen, "Ich will Kapitän sein". Im Spiel: das 5×5-Brett. Der Kapitän sieht den Schatzplan
// nur, solange er "Plan zeigen" gedrückt hält, und schreibt die Post (ein Wort + Zahl). Die Crew tippt eine Stelle
// an und bestätigt: wer zuerst bestätigt, gräbt.
(function () {
  document.body.insertAdjacentHTML('beforeend', `
<style>
  #v-papageienpost { background:#14202b; }
  #v-papageienpost .bar { padding-right:120px; }
  #ppTeamsBox, #ppGameBox { flex:1; min-height:0; display:none; flex-direction:column; }
  #v-papageienpost[data-stage="teams"] #ppTeamsBox, #v-papageienpost[data-stage="game"] #ppGameBox { display:flex; }
  #ppTeamsBox { padding:0 12px 12px; gap:10px; overflow-y:auto; touch-action:pan-y; }
  #ppMine { font-size:20px; padding:14px; color:#fff; }
  #ppCapBtn.on { background:#ffd60a; color:#2a2000; }
  #ppLists { display:flex; gap:8px; }
  .ppList { flex:1; background:rgba(255,255,255,.06); border-radius:12px; padding:8px; border-top:4px solid #888; min-width:0; }
  .ppList h4 { margin:0 0 6px; font-size:14px; }
  .ppList div { font-size:15px; padding:3px 0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .ppList div.me { font-weight:800; }
  #ppHostTools { display:flex; gap:8px; }
  #ppGo { flex:none; font-size:20px; padding:14px; }
  #ppHostTools .btn { flex:1; padding:10px 6px; font-size:15px; }
  #ppWhy { text-align:center; }
  #ppStatus { margin:0 10px 6px; padding:8px 10px; border-radius:10px; background:rgba(255,255,255,.08); font-weight:700; font-size:15px; line-height:1.3; text-align:center; }
  #ppClueBox { display:none; margin:0 10px 6px; padding:8px; border-radius:12px; background:#f4e4bf; color:#3a2913; flex-direction:column; gap:6px; }
  #ppClueBox.on { display:flex; }
  #ppWord { max-width:none; font-size:20px; padding:10px 12px; border:2px solid #9b7a45; }
  #ppNums { display:grid; grid-template-columns:repeat(6, 1fr); gap:5px; }
  #ppNums button { border:none; border-radius:9px; padding:8px 0; font-size:18px; font-weight:800; background:#e3cf9f; color:#3a2913; }
  #ppNums button.sel { background:#3a2913; color:#ffd60a; }
  #ppErr { min-height:1.1em; font-size:13px; font-weight:700; color:#b8321f; text-align:center; }
  #ppSend { font-size:17px; padding:10px; }
  #ppSend:disabled { opacity:.45; }
  #ppGrid { flex:1; min-height:0; display:grid; grid-template-columns:repeat(5, 1fr); grid-template-rows:repeat(5, 1fr); gap:5px; padding:0 10px; }
  .ppCell { border:2px solid #9b7a45; border-radius:9px; background:#f4e4bf; color:#3a2913; font-weight:800; padding:2px; min-width:0; min-height:0;
            overflow:hidden; overflow-wrap:anywhere; line-height:1.1; font-size:13px; position:relative; }
  .ppCell.s { font-size:11px; } .ppCell.xs { font-size:9.5px; }
  .ppCell.k0 { background:#ff6b57; border-color:#b8321f; color:#fff; }
  .ppCell.k1 { background:#2fa3ff; border-color:#1166b3; color:#fff; }
  .ppCell.k2 { background:#cfb27a; border-color:#8a6d3b; color:#5a4325; }
  .ppCell.k3 { background:#1d1b22; border-color:#7b2cbf; color:#ddd; }
  .ppCell.open { opacity:.55; }
  .ppCell.plan { border-style:dashed; border-color:#fff; }
  .ppCell.pick { outline:3px solid #ffd60a; }
  .ppCell.can { box-shadow:0 0 0 2px rgba(255,214,10,.35) inset; }
  #ppTools { display:flex; gap:8px; padding:8px 10px 10px; }
  #ppTools .btn { flex:1; }
  #ppPlan { background:#7b2cbf; }
  #ppPlan.on { background:#ffd60a; color:#2a2000; }
  #ppEnd { display:none; flex-direction:column; gap:6px; margin:0 10px 6px; }
  #ppEnd.on { display:flex; }
  #ppSheet { position:fixed; left:0; right:0; bottom:0; display:none; flex-direction:column; gap:10px; padding:16px 14px 18px; background:#1f2e3c;
             border-radius:18px 18px 0 0; box-shadow:0 -6px 30px rgba(0,0,0,.6); z-index:50; }
  #ppSheet.on { display:flex; }
  #ppSheetText { font-size:20px; font-weight:800; text-align:center; }
  #ppSheet .row { display:flex; gap:10px; }
  #ppSheet .btn { flex:1; font-size:18px; }
</style>
<div id="v-papageienpost" class="view" data-stage="teams">
  <div class="bar" id="ppBar"><span class="word" id="ppTitle">🦜 Papageienpost</span><span id="ppTimer" class="timer"></span></div>
  <div id="ppTeamsBox">
    <div class="muted" id="ppTMode"></div>
    <button id="ppMine" class="btn"></button>
    <button id="ppCapBtn" class="btn">🎩 Ich will Kapitän sein</button>
    <div id="ppLists"></div>
    <div id="ppHostTools"><button id="ppShuffle" class="btn">🎲 Mischen</button><button id="ppModeBtn" class="btn"></button></div>
    <button id="ppGo" class="btn go">⛵ Ablegen</button>
    <div id="ppWhy" class="muted"></div>
  </div>
  <div id="ppGameBox">
    <div id="ppStatus"></div>
    <div id="ppClueBox">
      <input id="ppWord" type="text" maxlength="24" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="Ein Wort …">
      <div id="ppNums"></div>
      <div id="ppErr"></div>
      <button id="ppSend" class="btn go">🦜 Post abschicken</button>
    </div>
    <div id="ppEnd"><div class="big" id="ppEndBig" style="text-align:center"></div><button id="ppAgain" class="btn go" style="display:none">🔁 Revanche</button></div>
    <div id="ppGrid"></div>
    <div id="ppTools">
      <button id="ppPlan" class="btn">👁 Plan zeigen (halten)</button>
      <button id="ppStop" class="btn">✋ Aufhören</button>
    </div>
  </div>
  <div id="ppSheet"><div id="ppSheetText"></div><div class="row"><button id="ppNo" class="btn">Nein</button><button id="ppYes" class="btn go">⛏ Ja, graben</button></div></div>
</div>`);
  VIEWS.push('papageienpost');

  const R = window.PapageiRules;
  const TEAMS = R.TEAMS, INF = R.CONST.INF;
  const root = $('v-papageienpost');
  const buzz = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };
  const toScreen = (m) => ac.message(AirConsole.SCREEN, m);
  const NO = { wort: 'Nur ein einzelnes Wort, bitte (Buchstaben, ohne Leerzeichen).', brett: 'Das Wort liegt auf der Insel. Nimm ein anderes!', zahl: 'Wähle eine Zahl.', zug: 'Du bist gerade nicht dran.' };

  let S = null, T = null;          // the last ppState / ppTeams
  let holding = false, num = null, sending = false, sheet = null;   // sheet: { kind: 'dig'|'stop', i }

  const stage = (s) => { root.dataset.stage = s; };
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }

  // ---------- crew picking ----------
  function showTeams(d) {
    T = d; S = null; closeSheet();
    stage('teams'); stopTimer(); $('ppTimer').textContent = '';
    $('ppTitle').textContent = '🦜 Papageienpost';
    $('ppBar').style.background = '';
    const coop = d.mode === 'coop', tm = TEAMS[d.mine] || TEAMS[0];
    $('ppTMode').textContent = coop ? '🤝 Koop: alle in einer Crew gegen die Flut.' : '⚔️ Zwei Crews. Tippe auf deine Crew, um zu wechseln.';
    $('ppMine').textContent = coop ? '🦜 Eure Crew' : tm.icon + ' ' + tm.name + '  ⇄';
    $('ppMine').style.background = coop ? '#3a3a48' : tm.color;
    $('ppMine').disabled = coop;
    $('ppCapBtn').classList.toggle('on', !!d.cap);
    $('ppCapBtn').textContent = d.cap ? '🎩 Ich will Kapitän sein ✓' : '🎩 Ich will Kapitän sein';
    const box = $('ppLists'); box.innerHTML = '';
    (coop ? [0] : [0, 1]).forEach(t => {
      const l = el('div', 'ppList'); l.style.borderTopColor = TEAMS[t].color;
      l.appendChild(el('h4', '', coop ? '🦜 Crew' : TEAMS[t].icon + ' ' + TEAMS[t].name.replace('-Crew', '')));
      (d.lists[t] || []).forEach(p => l.appendChild(el('div', p.me ? 'me' : '', (p.cap ? '🎩 ' : '') + p.n)));
      if (!(d.lists[t] || []).length) l.appendChild(el('div', '', '—'));
      box.appendChild(l);
    });
    $('ppHostTools').style.display = d.host ? 'flex' : 'none';
    $('ppShuffle').style.display = coop ? 'none' : '';
    $('ppModeBtn').textContent = coop ? '⇄ Zwei Crews' : '⇄ Koop';
    $('ppGo').style.display = d.host ? '' : 'none';
    $('ppGo').disabled = !d.canStart; $('ppGo').style.opacity = d.canStart ? 1 : 0.45;
    $('ppWhy').textContent = d.why || (d.host ? '' : 'Der Host legt ab, sobald alle bereit sind.');
  }
  $('ppMine').addEventListener('click', () => { if (T && T.mode === 'teams') { buzz(15); toScreen({ t: 'ppTeam', team: 1 - T.mine }); } });
  $('ppCapBtn').addEventListener('click', () => { if (T) { buzz(15); toScreen({ t: 'ppCap', on: !T.cap }); } });
  $('ppShuffle').addEventListener('click', () => toScreen({ t: 'ppShuffle' }));
  $('ppModeBtn').addEventListener('click', () => { if (T) toScreen({ t: 'ppMode', mode: T.mode === 'coop' ? 'teams' : 'coop' }); });
  $('ppGo').addEventListener('click', () => { if (T && T.canStart) toScreen({ t: 'ppGo' }); });

  // ---------- the game ----------
  const myTurn = () => S && S.phase !== 'over' && S.team === S.turn;
  const canDig = () => myTurn() && S.phase === 'guess' && !S.captain;
  const canClue = () => myTurn() && S.phase === 'clue' && S.captain;
  const cards = () => S.words.map((w, i) => ({ w, open: S.open[i] !== null }));
  const nText = (n) => (n === INF ? '∞' : String(n));

  function statusText() {
    const tm = TEAMS[S.turn] || TEAMS[0], other = S.mode === 'teams' && S.team !== S.turn;
    if (S.phase === 'over') return '';
    if (S.phase === 'clue') {
      if (canClue()) return '🎩 Du bist dran: Schreib die Post! Halte „Plan zeigen“, um eure Truhen zu sehen.';
      if (other) return '🦜 Die ' + tm.name + ' bekommt gleich Post …';
      return '🎩 ' + (S.caps[S.turn] || 'Dein Kapitän') + ' schreibt die Post …';
    }
    const c = S.clue, clue = c ? '„' + c.w + '“ · ' + nText(c.n) : '';
    const left = c ? (c.left === INF ? 'beliebig oft' : 'noch ' + c.left + '×') : '';
    if (canDig()) return '🦜 ' + clue + '  ⛏ Tippe eine Stelle an (' + left + ')';
    if (other) return 'Die ' + tm.name + ' gräbt: ' + clue;
    return 'Deine Crew gräbt: ' + clue + ' (' + left + ')';
  }
  function endText() {
    const o = S.over;
    if (S.mode === 'coop') return o.winner === 0 ? '🏆 Schatz gehoben!' + (o.rekord ? ' 🏅 Rekord!' : '') : o.why === 'fluch' ? '☠️ Der Fluch!' : '🌊 Die Flut war schneller.';
    const won = o.winner === S.team;
    return (won ? '🏆 Gewonnen!' : '😵 Verloren.') + (o.why === 'fluch' ? (won ? ' Die anderen haben den Fluch geweckt.' : ' ☠️ Fluchgrab!') : '');
  }

  function drawGrid() {
    const g = $('ppGrid'); g.innerHTML = '';
    const showKey = S.key && (holding || S.phase === 'over');
    S.words.forEach((w, i) => {
      const b = el('button', 'ppCell', w);
      b.dataset.i = i;
      if (w.length > 9) b.classList.add('xs'); else if (w.length > 6) b.classList.add('s');
      const k = S.open[i];
      if (k !== null) { b.classList.add('k' + k); if (S.phase !== 'over') b.classList.add('open'); b.textContent = (k === 3 ? '☠️ ' : k === 2 ? '' : '💰 ') + w; }
      else if (showKey) { b.classList.add('k' + S.key[i], 'plan'); if (S.key[i] === 3) b.textContent = '☠️ ' + w; }
      else if (canDig()) b.classList.add('can');
      if (sheet && sheet.kind === 'dig' && sheet.i === i) b.classList.add('pick');
      g.appendChild(b);
    });
  }
  function render() {
    if (!S) return;
    const tm = TEAMS[S.team] || TEAMS[0];
    $('ppTitle').textContent = (S.mode === 'coop' ? '🦜 Crew' : tm.icon + ' ' + tm.name.replace('-Crew', '')) + (S.captain ? ' · 🎩' : '') +
      (S.hints ? ' · 🌊 ' + S.hints.left : '');
    $('ppBar').style.background = S.mode === 'coop' ? '' : 'linear-gradient(90deg,' + tm.color + '55, transparent)';
    $('ppStatus').textContent = statusText(); $('ppStatus').style.display = S.phase === 'over' ? 'none' : '';
    $('ppClueBox').classList.toggle('on', canClue());
    $('ppEnd').classList.toggle('on', S.phase === 'over');
    if (S.phase === 'over') { $('ppEndBig').textContent = endText(); $('ppAgain').style.display = S.host ? '' : 'none'; }
    $('ppPlan').style.display = S.captain && S.phase !== 'over' ? '' : 'none';
    $('ppPlan').classList.toggle('on', holding);
    $('ppStop').style.display = canDig() && S.picks > 0 ? '' : 'none';
    $('ppTools').style.display = $('ppPlan').style.display === 'none' && $('ppStop').style.display === 'none' ? 'none' : 'flex';
    showSend();
    drawGrid();
  }

  // ---------- the clue ----------
  ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '∞'].forEach(k => {
    const b = el('button', '', k); b.dataset.n = k === '∞' ? INF : k;
    b.addEventListener('click', () => { num = +b.dataset.n; buzz(10); showSend(); });
    $('ppNums').appendChild(b);
  });
  function showSend() {
    [...$('ppNums').children].forEach(b => b.classList.toggle('sel', num !== null && +b.dataset.n === num));
    const w = $('ppWord').value;
    const why = S && w.trim() ? R.checkClue(w, cards()) : null;
    if (!sending) $('ppErr').textContent = why ? NO[why] : '';
    $('ppSend').disabled = sending || !w.trim() || !!why || num === null;
    $('ppSend').textContent = sending ? '🦜 Der Papagei fliegt …' : '🦜 Post abschicken';
  }
  $('ppWord').addEventListener('input', showSend);
  function sendClue() {
    if (!canClue() || sending) return;
    const w = $('ppWord').value.trim();
    if (!w || num === null || R.checkClue(w, cards())) return;
    sending = true; showSend();
    try { $('ppWord').blur(); } catch (e) {}
    toScreen({ t: 'ppClue', w, n: num });
  }
  $('ppSend').addEventListener('click', sendClue);
  $('ppWord').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendClue(); });

  // ---------- digging ----------
  function openSheet(s) {
    sheet = s;
    $('ppSheetText').textContent = s.kind === 'dig' ? '„' + S.words[s.i] + '“ ausgraben?' : 'Für diese Post aufhören?';
    $('ppYes').textContent = s.kind === 'dig' ? '⛏ Ja, graben' : '✋ Ja, aufhören';
    $('ppSheet').classList.add('on');
    buzz(15); drawGrid();
  }
  function closeSheet() { sheet = null; $('ppSheet').classList.remove('on'); }
  $('ppGrid').addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('.ppCell');
    if (!b || !S || !canDig()) return;
    const i = +b.dataset.i;
    if (S.open[i] !== null) return;
    openSheet({ kind: 'dig', i });
  });
  $('ppStop').addEventListener('click', () => { if (canDig() && S.picks > 0) openSheet({ kind: 'stop' }); });
  $('ppNo').addEventListener('click', () => { closeSheet(); if (S) drawGrid(); });
  $('ppYes').addEventListener('click', () => {
    if (!sheet || !canDig()) { closeSheet(); return; }
    const s = sheet; closeSheet();
    buzz(40);
    if (s.kind === 'dig') { if (S.open[s.i] === null) toScreen({ t: 'ppDig', i: s.i }); }
    else toScreen({ t: 'ppStop' });
    if (S) drawGrid();
  });
  $('ppAgain').addEventListener('click', () => toScreen({ t: 'ppAgain' }));

  // ---------- holding the plan ----------
  function holdOn(e) { if (!S || !S.captain) return; e.preventDefault(); if (!holding) { holding = true; buzz(10); render(); } }
  function holdOff() { if (holding) { holding = false; if (S) render(); } }
  $('ppPlan').addEventListener('touchstart', holdOn, { passive: false });
  $('ppPlan').addEventListener('mousedown', holdOn);
  ['touchend', 'touchcancel'].forEach(n => document.addEventListener(n, holdOff));
  window.addEventListener('mouseup', holdOff);
  window.addEventListener('blur', holdOff);
  $('ppPlan').addEventListener('contextmenu', (e) => e.preventDefault());

  function onState(d) {
    const was = S;
    const newTurn = !was || was.turn !== d.turn || was.phase !== d.phase;
    S = d; T = null; stage('game');
    if (newTurn) { sending = false; if (d.phase === 'clue') { num = null; $('ppWord').value = ''; } }
    // the sheet goes when digging is no longer possible or somebody else dug that site
    if (sheet && (!canDig() || (sheet.kind === 'dig' && d.open[sheet.i] !== null))) closeSheet();
    if (canClue() && newTurn) buzz([40, 60, 40]);
    if (canDig() && newTurn) buzz(40);
    if (d.ms > 0 && d.phase === 'clue') startTimer(d.ms, $('ppTimer'), () => {});
    else { stopTimer(); $('ppTimer').textContent = ''; }
    if (d.phase === 'over' && (!was || was.phase !== 'over')) buzz(d.over && d.over.winner === d.team ? [60, 60, 120] : 200);
    render();
  }

  registerGame({ key: 'papageienpost', controller: {
    activate() {
      S = null; T = null; holding = false; num = null; sending = false; closeSheet();
      $('ppWord').value = ''; $('ppTimer').textContent = ''; stopTimer();
      $('ppTitle').textContent = '🦜 Papageienpost'; $('ppBar').style.background = '';
      $('ppLists').innerHTML = ''; $('ppTMode').textContent = 'Gleich geht es los …';
      $('ppHostTools').style.display = 'none'; $('ppGo').style.display = 'none'; $('ppWhy').textContent = '';
      stage('teams');
      showView('papageienpost');
    },
    onMessage(d) {
      if (typeof d.host === 'boolean') { myHost = d.host; updateAbort(); }
      if (d.t === 'ppTeams') showTeams(d);
      else if (d.t === 'ppState') onState(d);
      else if (d.t === 'ppNo') { sending = false; showSend(); $('ppErr').textContent = NO[d.why] || 'Das ging nicht.'; buzz(120); }
    }
  }});
})();
