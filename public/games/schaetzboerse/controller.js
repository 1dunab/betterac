// ============ Controller-Modul: SCHÄTZBÖRSE ============
// Erst eine Zahl tippen (eigener Ziffernblock, damit keine Handy-Tastatur die Frage verdeckt), dann zwei Chips
// auf die offenen Tipps setzen, dann das Ergebnis. Das Ergebnis wartet, bis der Zeiger am Fernseher steht.
(function () {
  document.body.insertAdjacentHTML('beforeend', `
<style>
  #sbQ { margin:0 12px 8px; padding:10px 12px; border-radius:12px; background:rgba(255,255,255,.08); font-weight:700; font-size:17px; line-height:1.25; }
  #sbAsk, #sbBet, #sbMsg { flex:1; min-height:0; display:none; flex-direction:column; }
  #v-schaetzboerse[data-stage="ask"] #sbAsk, #v-schaetzboerse[data-stage="bet"] #sbBet, #v-schaetzboerse[data-stage="msg"] #sbMsg { display:flex; }
  #sbNumBox { margin:0 12px; padding:8px 12px; border-radius:12px; background:#fdf9ec; color:#14183a; text-align:center; }
  #sbNum { font-size:34px; font-weight:800; min-height:1.2em; }
  #sbUnit { font-size:14px; opacity:.7; min-height:1.2em; }
  #sbKeys { flex:1; min-height:0; display:grid; grid-template-columns:repeat(3, 1fr); gap:8px; padding:10px 12px; }
  #sbKeys .btn { font-size:24px; padding:0; min-height:44px; }
  #sbSend { margin:0 12px 12px; flex:none; }
  #sbCards { flex:1; min-height:0; overflow-y:auto; padding:0 12px; display:flex; flex-direction:column; gap:8px; }
  .sbCard { display:flex; align-items:center; gap:10px; width:100%; text-align:left; border:3px solid transparent; border-radius:12px; padding:9px 12px; background:#fdf9ec; color:#14183a; font:inherit; }
  .sbCard.mine { border-color:#ffd60a; }
  .sbCard .v { font-size:24px; font-weight:800; }
  .sbCard .who { flex:1; font-size:13px; opacity:.75; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  .sbCard .odds { font-weight:800; background:#1b2a5c; color:#ffd60a; border-radius:10px; padding:3px 8px; }
  .sbCard .put { min-width:44px; text-align:right; font-size:18px; }
  #sbStatus { text-align:center; padding:8px 12px 2px; min-height:1.3em; }
  #sbTools { display:flex; gap:8px; padding:8px 12px 12px; }
  #sbTools .btn { flex:1; }
  #sbSub { white-space:pre-line; line-height:1.5; }
</style>
<!-- SCHÄTZBÖRSE -->
<div id="v-schaetzboerse" class="view" data-stage="msg">
  <div class="bar"><span class="word" id="sbTitle">💰 Schätzbörse</span><span id="sbPts" class="muted"></span><span id="sbTimer" class="timer"></span></div>
  <div id="sbQ"></div>
  <div id="sbAsk">
    <div id="sbNumBox"><div id="sbNum">–</div><div id="sbUnit"></div></div>
    <div id="sbKeys"></div>
    <button id="sbSend" class="btn go">✓ Tipp abgeben</button>
  </div>
  <div id="sbBet">
    <div id="sbCards"></div>
    <div id="sbStatus" class="muted"></div>
    <div id="sbTools">
      <button id="sbUndo" class="btn">↺ Chips zurück</button>
      <button id="sbDone" class="btn go">✓ Fertig</button>
    </div>
  </div>
  <div id="sbMsg">
    <div class="center"><div class="big" id="sbBig"></div><div class="muted" id="sbSub"></div>
      <button id="sbAgain" class="btn go" style="display:none; flex:none">🔁 Nochmal</button></div>
  </div>
</div>`);
  VIEWS.push('schaetzboerse');

  const R = window.SchaetzRules, MAX_DIGITS = 12;
  const buzz = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };
  const root = $('v-schaetzboerse');
  let digits = '', sent = null;          // what is typed; what has been handed in
  let bet = null, mine = [], locked = false, year = false, unit = '';
  let showT = null;

  const stage = (s) => { root.dataset.stage = s; };
  const fmt = (v) => R.fmt(v, year);
  const withUnit = (v) => fmt(v) + (unit ? ' ' + unit : '');
  function msg(big, sub) { stage('msg'); $('sbBig').textContent = big; $('sbSub').textContent = sub || ''; }
  function head(d) {
    year = !!d.year; unit = d.u || '';
    $('sbTitle').textContent = (d.final ? '🔥 Finale ' : '💰 Frage ') + d.n + '/' + d.total;
    $('sbPts').textContent = d.pts + ' P' + (d.of > 1 ? ' · Platz ' + d.place : '');
    $('sbQ').textContent = d.q || ''; $('sbQ').style.display = d.q ? '' : 'none';
  }

  // ---- typing the guess ----
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0', '⌫'].forEach(k => {
    const b = document.createElement('button');
    b.className = 'btn'; b.textContent = k; b.dataset.k = k;
    b.addEventListener('click', () => {
      if (k === '⌫') digits = digits.slice(0, -1);
      else if (digits.length + k.length <= MAX_DIGITS && !(digits === '' && k === '000')) digits = digits === '0' ? (k === '000' ? '0' : k) : digits + k;
      else buzz(30);
      showNum();
    });
    $('sbKeys').appendChild(b);
  });
  function showNum() {
    $('sbNum').textContent = digits === '' ? '–' : fmt(Number(digits));
    $('sbUnit').textContent = year ? 'Jahr' : unit;
    $('sbSend').disabled = digits === '';
  }
  function sendGuess() {
    if (sent !== null || digits === '') return;
    sent = Number(digits);
    msg('Dein Tipp: ' + withUnit(sent), 'Warte auf die anderen …');
    ac.message(AirConsole.SCREEN, { t: 'sbGuess', v: sent });
  }
  $('sbSend').addEventListener('click', sendGuess);

  // ---- putting the chips down ----
  function showCards() {
    const box = $('sbCards'), left = bet.chips - mine.length;
    box.innerHTML = '';
    bet.cards.forEach((c, i) => {
      const b = document.createElement('button'), n = mine.filter(k => k === i).length;
      b.className = 'sbCard' + (c[3] ? ' mine' : ''); b.dataset.i = i; b.disabled = locked;
      [['v', fmt(c[0])], ['who', c[1] + (c[3] ? ' · dein Tipp' : '')], ['odds', '×' + c[2]], ['put', '🪙'.repeat(n)]].forEach(([cls, text]) => {
        const s = document.createElement('span'); s.className = cls; s.textContent = text; b.appendChild(s);
      });
      b.addEventListener('click', () => {
        if (locked) return;
        if (mine.length >= bet.chips) { buzz(40); return; }
        mine.push(i); buzz(15); sendChips(false); showCards();
      });
      box.appendChild(b);
    });
    $('sbStatus').textContent = locked ? '✓ Gesetzt. Warte auf die anderen …'
      : left > 0 ? 'Tippe auf den Tipp, der am nächsten liegt. Noch ' + left + (left === 1 ? ' Chip' : ' Chips') + ' 🪙' : 'Alle Chips liegen. Fertig?';
    $('sbUndo').style.display = locked ? 'none' : ''; $('sbDone').style.display = locked ? 'none' : '';
    $('sbUndo').disabled = !mine.length;
  }
  function sendChips(ready) { ac.message(AirConsole.SCREEN, { t: 'sbChips', c: mine.slice(), ready: !!ready }); }
  $('sbUndo').addEventListener('click', () => { if (locked || !bet) return; mine = []; sendChips(false); showCards(); });
  $('sbDone').addEventListener('click', () => { if (locked || !bet) return; locked = true; sendChips(true); showCards(); });
  $('sbAgain').addEventListener('click', () => ac.message(AirConsole.SCREEN, { t: 'sbAgain' }));

  function showGain(d) {
    const g = d.gain, lines = [];
    if (d.guess !== null && d.guess !== undefined) lines.push('Dein Tipp: ' + withUnit(d.guess));
    if (g) {
      if (g.best) lines.push('🎯 Bester Tipp +' + g.best);
      if (g.exact) lines.push('💯 Volltreffer +' + g.exact);
      if (g.chips) lines.push('🪙 Chips +' + g.chips);
      if (g.total > 0 && g.mult > 1) lines.push('🔥 Finale: mal ' + g.mult);
      lines.push(g.total > 0 ? 'Diese Frage: +' + g.total : 'Diese Frage: nichts 🙈');
      if (g.total > 0) buzz([40, 50, 90]);
    } else lines.push('Bei der nächsten Frage bist du dabei.');
    if (d.info) lines.push('', d.info);
    msg('✅ ' + withUnit(d.a), lines.join('\n'));
    $('sbPts').textContent = d.pts + ' P' + (d.of > 1 ? ' · Platz ' + d.place : '');
  }

  registerGame({ key: 'schaetzboerse', controller: {
    activate() {
      digits = ''; sent = null; bet = null; mine = []; locked = false; clearTimeout(showT);
      stopTimer(); $('sbTimer').textContent = ''; $('sbPts').textContent = ''; $('sbTitle').textContent = '💰 Schätzbörse';
      $('sbQ').style.display = 'none'; $('sbAgain').style.display = 'none';
      msg('Gleich geht es los …', '');
      showView('schaetzboerse');
    },
    onMessage(d) {
      if (typeof d.host === 'boolean') { myHost = d.host; updateAbort(); }
      if (d.t !== 'sbAsk' && d.t !== 'sbBet' && d.t !== 'sbShow' && d.t !== 'sbEnd') return;
      clearTimeout(showT); $('sbAgain').style.display = 'none';
      const before = $('sbPts').textContent;   // the points as they were: the reveal on the TV comes first
      head(d);
      if (d.t === 'sbAsk') {
        digits = ''; sent = d.mine === null || d.mine === undefined ? null : d.mine;
        if (sent !== null) msg('Dein Tipp: ' + withUnit(sent), 'Warte auf die anderen …');
        else { stage('ask'); showNum(); buzz(40); }
        // a moment early, so that a number still being typed reaches the TV before its clock runs out
        startTimer(Math.max(0, d.ms - 300), $('sbTimer'), () => { if (sent === null) { if (digits !== '') sendGuess(); else msg('⏰ Zeit um', 'Du kannst trotzdem gleich Chips setzen.'); } });
      } else if (d.t === 'sbBet') {
        bet = d; mine = (d.mine || []).slice(); locked = !!d.ready;
        stage('bet'); showCards();
        if (!locked) buzz(40);
        startTimer(Math.max(0, d.ms - 300), $('sbTimer'), () => { if (!locked) { locked = true; showCards(); } });
      } else if (d.t === 'sbShow') {
        stopTimer(); $('sbTimer').textContent = '';
        if (d.wait > 0) { msg('👀 Schau auf den Fernseher!', ''); $('sbPts').textContent = before; showT = setTimeout(() => showGain(d), d.wait); }
        else showGain(d);
      } else {
        stopTimer(); $('sbTimer').textContent = ''; $('sbQ').style.display = 'none';
        $('sbTitle').textContent = '💰 Schätzbörse';
        const w = d.winners || [];
        msg(d.won ? (w.length > 1 ? '🤝 Unentschieden, du bist vorn dabei!' : '🏆 DU gewinnst!')
          : w.length ? '🏆 ' + (w.length > 1 ? w.slice(0, -1).join(', ') + ' & ' + w[w.length - 1] + ' gewinnen.' : w[0] + ' gewinnt.') : '🤷 Niemand hat gepunktet.',
          d.pts + (d.pts === 1 ? ' Punkt' : ' Punkte') + (d.of > 1 ? ' · Platz ' + d.place + ' von ' + d.of : ''));
        $('sbAgain').style.display = d.host ? '' : 'none';
      }
    }
  }});
})();
