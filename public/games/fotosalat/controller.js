// ============ Controller-Modul: FOTOSALAT ============
// Injiziert seine View selbst — controller.html muss nur das Skript einbinden (und core/snap.js für den Foto-Knopf).
// Der Fernseher sagt mit fsState, was dieses Handy gerade zeigen soll; das Handy malt nur danach. So findet
// es auch nach einem Neuladen zurück (manche Handys laden die Seite neu, während die Kamera-App offen ist).
(function () {
  document.body.insertAdjacentHTML('beforeend', `
<style>
  #v-fotosalat .bar { justify-content:flex-start; gap:12px; }
  #fsClock { min-width:0; text-align:left; color:#ffd60a; }
  #fsBody { flex:1; min-height:0; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:10px; padding:0 14px 14px; text-align:center; }
  #fsText { font-size:24px; font-weight:800; line-height:1.2; }
  /* The picture gets what is left between the texts and the buttons, and never more: fitPic() sizes it in pixels.
     (With max-height:100% a tall phone photo kept its own size, lay over the photo button and "Nicht mehr warten"
     and swallowed every tap.) overflow:hidden keeps the buttons free even before the picture is measured. */
  #fsPicWrap { flex:1 1 0; min-height:0; width:100%; display:flex; align-items:center; justify-content:center; overflow:hidden; }
  #fsPicBox { position:relative; display:flex; flex:none; }
  #fsPic { width:0; height:0; border-radius:12px; display:block; background:#000; }
  #fsCross { position:absolute; width:54px; height:54px; margin:-27px 0 0 -27px; border:3px solid #ffd60a; border-radius:50%; box-shadow:0 0 0 2px rgba(0,0,0,.6); pointer-events:none; display:none; }
  #fsRow { display:flex; gap:10px; align-items:center; width:100%; max-width:440px; }
  #fsMine { width:64px; height:64px; border-radius:10px; object-fit:cover; display:none; }
  #fsShoot { font-size:22px; padding:18px 16px; }
  #fsOpts { display:flex; flex-wrap:wrap; gap:8px; justify-content:center; width:100%; max-width:440px; }
  #fsOpts .btn { flex:1 1 40%; font-size:19px; padding:16px 10px; display:flex; align-items:center; justify-content:center; gap:8px; }
  #fsOpts .btn.sel { background:#ff2d55; }
  #fsHeart { font-size:64px; padding:24px 44px; border-radius:28px; background:rgba(255,255,255,.12); }
  #fsHeart.on { background:#ff2d55; }
  #fsNext, #fsAgain { width:100%; max-width:440px; flex:0; font-size:19px; }
</style>
<!-- FOTOSALAT -->
<div id="v-fotosalat" class="view">
  <div class="bar"><span class="word">📸 Fotosalat</span><span id="fsClock" class="timer"></span></div>
  <div id="fsBody">
    <div id="fsText"></div>
    <div id="fsSub" class="muted"></div>
    <div id="fsPicWrap"><div id="fsPicBox"><img id="fsPic" alt=""><div id="fsCross"></div></div></div>
    <div id="fsCap" class="muted"></div>
    <div id="fsRow"><img id="fsMine" alt=""><button id="fsShoot" class="btn go">📷 Foto machen</button></div>
    <div id="fsOpts"></div>
    <button id="fsHeart" class="btn">❤️</button>
    <button id="fsNext" class="btn">⏭ Weiter</button>
    <button id="fsAgain" class="btn go">🔁 Nochmal</button>
  </div>
</div>`);
  VIEWS.push('fotosalat');

  const SHOOT = ['pose', 'copy', 'task', 'zshoot', 'poker', 'smile', 'mouth'];
  const SELFIE = ['poker', 'smile', 'mouth'];       // face challenges: the camera app should open with the front camera
  const toScreen = (m) => ac.message(AirConsole.SCREEN, m);
  const vib = (p) => { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} };
  const show = (id, on, as) => { $(id).style.display = on ? (as || 'block') : 'none'; };

  // what this phone knows beyond the TV's word: the pose it was sent, its own last photo, and for which phase
  let s = null, tplUrl = null, mine = null, mineKey = null, busy = false, note = '';
  // Mini-Lächeln: the straight face stays on the phone for the smile that follows (lost on a reload, which only
  // costs the comparison on this phone; the TV has it)
  let poker = null, pokerKey = null;
  // shotKey: the phase the camera was opened for. The photo belongs to that phase, whatever the phone learns while the
  // camera app is open (it may come back to a fresh page state after a reconnect, or to a phase that is over).
  let shotKey = null;
  // the host's ⏭: sentTok is the moment a tap was sent for (no second one for the same moment); armTok/armAt: the
  // first of the two taps "stop waiting" needs while photos are still missing
  // (only a short block on the phone: the TV ignores a ⏭ for a moment that is past anyway, and a tap lost on the way
  // must not lock the button)
  let sentTok = null, sentTokAt = 0, armTok = null, armAt = 0;
  const ARM_MS = 4000, SENT_MS = 3000;
  const blocked = () => !!s && sentTok === s.tok && performance.now() - sentTokAt < SENT_MS;
  const armed = () => !!s && armTok === s.tok && performance.now() - armAt < ARM_MS;
  // The photo goes to the TV while the phone is just back from the camera app, which is exactly when its connection
  // is at its worst. So it is not "sent and forgotten": as long as the TV says it has none for this phase (done is
  // false in its fsState), the phone hands it in again.
  // If no fsState confirms it (done) within a few seconds, the phone asks the TV for its state, and the answer
  // brings the photo again if it is missing.
  let sentAt = 0, tries = 0, askT = null;
  function sendPhoto() {
    sentAt = performance.now(); tries++;
    toScreen({ t: 'fsPhoto', url: mine, key: mineKey });
    clearTimeout(askT);
    askT = setTimeout(() => { if (s && mine && mineKey === s.key && SHOOT.includes(s.phase) && !s.confirmed) toScreen({ t: 'fsHello' }); }, 3000);
  }

  function cross(f) {
    const on = !!(s && s.phase === 'zshoot' && mine && f);
    show('fsCross', on);
    if (on) { $('fsCross').style.left = f.x * 100 + '%'; $('fsCross').style.top = f.y * 100 + '%'; }
  }
  function picture(url) {
    show('fsPicWrap', !!url, 'flex');
    if (url && $('fsPic').getAttribute('src') !== url) $('fsPic').src = url;
    if (url) requestAnimationFrame(fitPic);          // after the layout of this render: the room left for the picture
  }
  // the picture as large as the room between texts and buttons allows, whole (also small pictures grow)
  function fitPic() {
    const img = $('fsPic'), wrap = $('fsPicWrap');
    if (wrap.style.display === 'none' || !img.naturalWidth || !img.naturalHeight) return;
    const W = wrap.clientWidth, H = wrap.clientHeight;
    if (!W || !H) return;
    const k = Math.min(W / img.naturalWidth, H / img.naturalHeight);
    img.style.width = Math.max(1, Math.floor(img.naturalWidth * k)) + 'px';
    img.style.height = Math.max(1, Math.floor(img.naturalHeight * k)) + 'px';
  }
  $('fsPic').addEventListener('load', fitPic);
  window.addEventListener('resize', () => requestAnimationFrame(fitPic));

  function render() {
    const d = s, shoot = SHOOT.includes(d.phase);
    if (mineKey !== d.key) { mine = null; mineKey = d.key; note = ''; }        // a new phase: the old photo is history
    if (d.phase === 'poker' && pokerKey !== d.key) poker = null;              // so is an older straight face
    let head = '', sub = '', cap = '', pic = null, opts = '', thumb = d.phase === 'copy' ? mine : null;
    if (shoot) startTimer(d.left, $('fsClock'), () => {}); else { stopTimer(); $('fsClock').textContent = ''; }

    if (d.phase === 'pose') { head = '🕺 Mach eine Pose vor!'; sub = 'Die anderen müssen sie gleich nachstellen.'; pic = mine; }
    else if (d.phase === 'copy') {
      head = '🖼️ Stell das nach!';
      if (d.tpl && d.tpl.art) { pic = d.tpl.art; cap = d.tpl.title + ' · ' + d.tpl.by; }
      else if (d.tpl) { pic = tplUrl; cap = 'Pose von ' + d.tpl.by; }
    }
    else if (d.phase === 'task') { head = '🏃 „' + d.task + '“'; sub = 'Finde es und fotografiere es!'; pic = mine; }
    else if (d.phase === 'zshoot') {
      head = '🔍 Fotografiere etwas hier im Raum'; pic = mine;
      sub = mine ? 'Tipp auf die Stelle, an der das Zoomen anfangen soll.' : 'Die anderen müssen es erraten, während der Fernseher herauszoomt.';
    }
    else if (d.phase === 'show') {
      head = d.mine ? (d.step ? '😎 Das ist deins!' : '🥁 Gleich bist du dran …') : '📺 Schau zum Fernseher';
      sub = d.i + ' von ' + d.n + (d.wertung && d.step && !d.mine ? ' · Gefällt es dir? Dann ein Herz!' : '');
    }
    else if (d.phase === 'gallery') {
      head = '📺 „' + d.task + '“';
      sub = d.wertung ? (d.options.length ? 'Welches Foto ist das beste?' : 'Die anderen stimmen ab.') : 'Schau zum Fernseher.';
      if (d.wertung) opts = d.options.map(o => '<button class="btn' + (d.voted === o.id ? ' sel' : '') + '" data-vote="' + o.id + '">' + (d.voted === o.id ? '❤️ ' : '') + Faces.html(o.id, 28) + o.name + '</button>').join('');
    }
    else if (d.phase === 'riddle') {
      if (d.solved !== null) { head = d.solved ? '✅ ' + d.solvedName + ' hat\'s erkannt!' : '🤷 Niemand hat\'s erkannt'; sub = 'Foto von ' + d.byName; }
      else if (d.owner) {
        head = '🤫 Dein Foto! Nichts verraten.'; sub = 'Wer hat es zuerst richtig gerufen?';
        opts = d.options.map(o => '<button class="btn" data-guess="' + o.id + '">' + Faces.html(o.id, 28) + o.name + '</button>').join('') + '<button class="btn" data-guess="0" style="flex-basis:100%">🤷 Niemand – auflösen</button>';
      } else { head = '🔍 Was ist das?'; sub = 'Ruf es laut! ' + d.byName + ' entscheidet, wer es zuerst hatte.'; }
    }
    else if (d.phase === 'poker') { head = '😐 Pokerface-Selfie'; sub = 'Ganz neutral schauen, gerade von vorn. Merk dir, wie du das Handy hältst.'; pic = mine; }
    else if (d.phase === 'smile') {
      const p = pokerKey === d.key - 1 ? poker : null;
      head = '🙂 Dein kleinstes Lächeln';
      sub = mine ? 'Sieht man es gerade noch? Sonst: 📷 Nochmal.' : 'Halt das Handy wie beim Pokerface und lächle nur ein winziges bisschen.';
      pic = mine || p; cap = !mine && p ? 'Dein Pokerface zum Vergleich' : '';
      thumb = mine && p;
    }
    else if (d.phase === 'judge') {
      if (d.step === 2) {
        const r = d.result;
        head = d.best.length ? (d.smallest ? '🏆 Dein Lächeln war das kleinste!' : '🏆 Kleinstes Lächeln: ' + d.bestNames.join(', ')) : '😐 Keins erkannt: alle zu klein!';
        sub = !r ? '' : r.ok ? 'Deins haben ' + r.yes + ' von ' + (r.yes + r.no) + ' gesehen.' : 'Deins hat keiner erkannt.';
      } else if (d.step === 1) {
        head = (d.mine ? 'Dein Lächeln: ' : d.byName + ': ') + (d.ok ? 'erkannt 🙂' : 'nicht erkannt 😐');
        sub = d.yes + ' Ja · ' + d.no + ' Nein';
      } else if (d.mine) { head = '🤫 Das bist du! Nicht verziehen.'; sub = 'Die anderen stimmen ab, ob sie ein Lächeln sehen.'; }
      else {
        head = '🙂 Lächelt ' + d.byName + '?'; sub = 'Schau genau zum Fernseher.';
        opts = [[1, '🙂 Ja, ich seh\'s'], [0, '😐 Nein, Pokerface']].map(([v, t]) => '<button class="btn' + (d.voted === !!v ? ' sel' : '') + '" data-smile="' + v + '">' + t + '</button>').join('');
      }
    }
    else if (d.phase === 'mouth') { head = '👄 Der kleinste Mund'; sub = mine ? 'Klein genug? Sonst: 📷 Nochmal.' : 'Selfie mit dem ganzen Gesicht im Bild. Mund so klein wie möglich!'; pic = mine; }
    else if (d.phase === 'mvote') {
      if (d.step === 1) {
        head = d.smallest ? '🏆 Dein Mund war der kleinste!' : d.best.length ? '👄 Kleinster Mund: ' + d.bestNames.join(', ') : '🤷 Keiner hat abgestimmt';
        sub = d.got === null ? '' : 'Du hast ' + d.got + (d.got === 1 ? ' Stimme' : ' Stimmen') + ' bekommen.';
      } else {
        head = '👄 Wer hat den kleinsten Mund?';
        sub = d.options.length ? 'Schau zum Fernseher und tipp an, wer. Du kannst noch umentscheiden.' : 'Die anderen stimmen ab.';
        opts = d.options.map(o => '<button class="btn' + (d.voted === o.id ? ' sel' : '') + '" data-vote="' + o.id + '">' + (d.voted === o.id ? '👄 ' : '') + Faces.html(o.id, 28) + o.name + '</button>').join('');
      }
    }
    else if (d.phase === 'over') {
      head = d.wertung ? (d.won ? '🏆 Du hast gewonnen!' : '📸 Das war\'s!') : '📸 Das war\'s!';
      sub = (d.wertung ? d.score + (d.score === 1 ? ' Punkt' : ' Punkte') + ' · ' : '') + (d.host ? 'Der 💾-Knopf am Fernseher speichert die Fotos.' : 'Der Host kann nochmal starten.');
    }

    $('fsText').textContent = head;
    $('fsSub').textContent = note || sub;
    $('fsCap').textContent = cap;
    picture(pic);
    cross(d.focus);
    show('fsRow', shoot, 'flex');
    if (shoot) {
      $('fsShoot').disabled = busy;
      $('fsShoot').textContent = busy ? '⏳ Einen Moment …' : (d.done ? '✅ Foto ist da · 📷 Nochmal' : '📷 Foto machen');
      $('fsShoot').style.background = d.done && !busy ? '#3a3a48' : ''; $('fsShoot').style.color = d.done && !busy ? '#fff' : '';
      show('fsMine', !!thumb);
      if (thumb) $('fsMine').src = thumb;
      shootInp.setAttribute('capture', SELFIE.includes(d.phase) ? 'user' : 'environment');
    }
    $('fsOpts').innerHTML = opts; show('fsOpts', !!opts, 'flex');
    show('fsHeart', d.phase === 'show' && d.wertung && d.step === 1 && !d.mine);
    $('fsHeart').classList.toggle('on', !!d.hearted);
    const nextText = { show: d.step ? '⏭ Nächstes Paar' : '⏭ Aufdecken', gallery: '⏭ Weiter', riddle: d.solved !== null && d.solved !== undefined ? '⏭ Nächstes Rätsel' : '⏭ Auflösen',
      judge: d.step === 0 ? '⏭ Auflösen' : d.step === 1 ? (d.i < d.n ? '⏭ Nächstes Lächeln' : '⏭ Ergebnis') : '⏭ Weiter',
      mvote: d.step === 0 ? '⏭ Auflösen' : '⏭ Weiter' }[d.phase]
      || (shoot ? (armed() ? '⚠️ Wirklich? Nochmal tippen (' + d.count + '/' + d.of + ' Fotos)' : '⏭ Nicht mehr warten (' + d.count + '/' + d.of + ')') : '');
    show('fsNext', d.host && !!nextText); $('fsNext').textContent = nextText;
    $('fsNext').disabled = blocked();
    $('fsNext').style.background = armed() ? '#ff9f0a' : '';
    show('fsAgain', d.host && d.phase === 'over');
  }

  // ---------- Foto-Knopf ----------
  const shootInp = window.Snap.bind($('fsShoot'), {
    onOpen() { shotKey = s && SHOOT.includes(s.phase) ? s.key : null; },
    onStart() {
      busy = true; note = '';
      // back from the camera app: the connection may have died meanwhile (iPhones do not always say the page was
      // hidden). Check it now, so the photo waits for a working socket instead of going nowhere.
      try { if (ac.checkConnection) ac.checkConnection(); } catch (e) {}
      if (s) render();
    },
    onPhoto(p) {
      busy = false;
      const key = shotKey !== null ? shotKey : (s && SHOOT.includes(s.phase) ? s.key : null);
      // too late: the phase the camera was opened for is over. Without word from the TV yet (the page has just
      // reconnected) the photo is sent anyway; the TV knows whether its phase is still running.
      if (key === null || (s && (s.key !== key || !SHOOT.includes(s.phase)))) { if (s) { note = 'Zu spät, die Runde ist schon vorbei.'; render(); } return; }
      mine = p.url; mineKey = key;
      if (s) { s.done = true; s.focus = { x: 0.5, y: 0.5 }; }
      if (s && s.phase === 'poker') { poker = p.url; pokerKey = key; }
      vib(30);
      tries = 0; sentAt = 0;
      sendPhoto();
      if (s) render();
    },
    onError(msg) { busy = false; note = '⚠️ ' + msg + ' Versuch es nochmal.'; if (s) render(); }
  });

  // Zoom-Rätsel: ein Tipp aufs eigene Foto setzt die Stelle, an der das Zoomen anfängt
  function setFocus(e) {
    if (!s || s.phase !== 'zshoot' || !mine) return;
    const t = e.changedTouches ? e.changedTouches[0] : e, r = $('fsPic').getBoundingClientRect();
    if (!r.width || !r.height) return;
    const x = Math.max(0, Math.min(1, (t.clientX - r.left) / r.width)), y = Math.max(0, Math.min(1, (t.clientY - r.top) / r.height));
    e.preventDefault();
    s.focus = { x, y }; cross(s.focus);
    toScreen({ t: 'fsFocus', x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000, key: s.key });
  }
  $('fsPicBox').addEventListener('touchstart', setFocus);
  $('fsPicBox').addEventListener('mousedown', setFocus);

  $('fsOpts').addEventListener('click', (e) => {
    const b = e.target.closest('.btn');
    if (!b) return;
    if (b.dataset.vote) { vib(15); toScreen({ t: 'fsVote', id: +b.dataset.vote, key: s && s.key }); }
    else if (b.dataset.guess !== undefined) { vib(15); toScreen({ t: 'fsGuess', id: +b.dataset.guess, tok: s && s.tok }); }
    else if (b.dataset.smile !== undefined) { vib(15); toScreen({ t: 'fsSmile', yes: b.dataset.smile === '1', tok: s && s.tok }); }
  });
  $('fsHeart').addEventListener('click', () => { vib(20); toScreen({ t: 'fsHeart', tok: s && s.tok }); });
  // ⏭ counts once per moment. "Stop waiting" while photos are still missing needs a second tap: it sits right under
  // the photo button, and a slip ends the round for everybody.
  $('fsNext').addEventListener('click', () => {
    if (!s || blocked()) return;
    if (SHOOT.includes(s.phase) && s.count < s.of && !armed()) {
      armTok = s.tok; armAt = performance.now(); vib(15); render();
      setTimeout(() => { if (s) render(); }, ARM_MS + 50);
      return;
    }
    armTok = null; sentTok = s.tok; sentTokAt = performance.now();
    toScreen({ t: 'fsNext', tok: s.tok });
    render();
    setTimeout(() => { if (s) render(); }, SENT_MS + 50);
  });
  $('fsAgain').addEventListener('click', () => toScreen({ t: 'fsAgain' }));

  registerGame({ key: 'fotosalat', controller: {
    activate() {
      // `mine` stays: activate also runs when the phone comes back into a running game (reconnect), and its photo
      // may not have reached the TV yet. A photo from an earlier phase is dropped by render (the key differs).
      s = null; tplUrl = null; busy = false; note = ''; clearTimeout(askT); sentTok = null; armTok = null;
      try { document.body.style.background = ''; } catch (e) {}
      $('fsText').textContent = '📸 Gleich geht\'s los …'; $('fsSub').textContent = ''; $('fsCap').textContent = ''; $('fsClock').textContent = '';
      ['fsPicWrap', 'fsRow', 'fsOpts', 'fsHeart', 'fsNext', 'fsAgain'].forEach(id => show(id, false));
      showView('fotosalat');
      toScreen({ t: 'fsHello' });            // the screen answers with what this phone should show
    },
    onMessage(d) {
      if (d.t === 'fsTpl') { tplUrl = d.url; if (s) render(); }
      else if (d.t === 'fsState') {
        const turn = !s || s.phase !== d.phase || s.i !== d.i || s.step !== d.step;
        s = d;
        // the TV has no photo of mine for this phase, but I took one: it got lost on the way. Again.
        if (SHOOT.includes(d.phase) && !d.done && mine && mineKey === d.key) {
          s.done = true;
          if (performance.now() - sentAt > 1200 && tries < 6) sendPhoto();
        } else if (d.done) s.confirmed = true;
        if (turn && (d.phase === 'show' || d.phase === 'judge') && d.mine && d.step === (d.phase === 'show' ? 1 : 0)) vib([60, 40, 60]);
        render();
      }
    }
  } });
})();
