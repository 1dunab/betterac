// ============ Controller-Modul: FOTOSALAT ============
// Injiziert seine View selbst — controller.html muss nur das Skript einbinden (und core/snap.js für den Foto-Knopf,
// core/clip.js für den Video-Knopf).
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
  #fsShoot, #fsFilm { font-size:22px; padding:18px 16px; }
  #fsResend { flex:none; font-size:18px; padding:18px 14px; }
  #fsVid { width:0; height:0; border-radius:12px; display:block; background:#000; }
  #fsLaugh { font-size:64px; padding:20px 44px; border-radius:28px; background:rgba(255,255,255,.12); }
  #fsLaugh.on { background:#ffd60a; }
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
    <div id="fsPicWrap"><div id="fsPicBox"><img id="fsPic" alt=""><video id="fsVid" playsinline muted controls preload="metadata"></video><div id="fsCross"></div></div></div>
    <div id="fsCap" class="muted"></div>
    <div id="fsRow"><img id="fsMine" alt=""><button id="fsShoot" class="btn go">📷 Foto machen</button><button id="fsFilm" class="btn go">🎥 Video aufnehmen</button><button id="fsResend" class="btn">📤 Nochmal senden</button></div>
    <div id="fsOpts"></div>
    <button id="fsHeart" class="btn">❤️</button>
    <button id="fsLaugh" class="btn">😂</button>
    <button id="fsNext" class="btn">⏭ Weiter</button>
    <button id="fsAgain" class="btn go">🔁 Nochmal</button>
  </div>
</div>`);
  VIEWS.push('fotosalat');

  const PHOTO = ['pose', 'copy', 'task', 'zshoot', 'poker', 'smile', 'mouth'];
  const VSHOOT = ['vshoot', 'vdreh'];               // Filmdreh: the phases a clip is filmed in
  const SHOOT = PHOTO.concat(VSHOOT);               // everything with a clock and "Nicht mehr warten"
  const SELFIE = ['poker', 'smile', 'mouth'];       // face challenges: the camera app should open with the front camera
  const PLAY_MAX_S = 40;                            // as in screen.js: the TV plays a clip this long at most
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

  // ---------- Filmdreh: my clip ----------
  // { key, file, url (the preview on this phone), type, size, id (its name on the server once uploaded), up (the running
  // upload), p (0..1), err }. The file goes to the server by HTTP (core/clip.js); the TV only hears the clip's name.
  // That name is handed in again like a photo while the TV says it has none for this phase.
  let clip = null, upBeat = null, upSentAt = 0, upSentP = 0;
  function dropClip() {
    if (!clip) return;
    if (clip.up) clip.up.abort();
    Clip.release(clip.url);
    clip = null; clearInterval(upBeat);
    const v = $('fsVid'); try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) {}
  }
  function sendClip() {
    sentAt = performance.now(); tries++;
    toScreen({ t: 'fsClip', clip: clip.id, key: clip.key });
    clearTimeout(askT);
    askT = setTimeout(() => { if (s && clip && clip.id && clip.key === s.key && VSHOOT.includes(s.phase) && !s.confirmed) toScreen({ t: 'fsHello' }); }, 3000);
  }
  // the TV hears how far the upload is: it shows it, and it waits for it when the time is up
  function upTell(force) {
    const c = clip, now = performance.now();
    if (!c || !c.up || (!force && c.p - upSentP < 0.1 && now - upSentAt < 3000)) return;
    upSentAt = now; upSentP = c.p;
    toScreen({ t: 'fsUp', key: c.key, p: Math.round(c.p * 100) / 100 });
  }
  function startUpload() {
    const c = clip;
    c.err = ''; c.p = 0; c.id = null; tries = 0; sentAt = 0;
    c.up = Clip.upload(c.file, { id: ac.device_id, secret: ac._secret, type: c.type, onProgress(p) { if (clip !== c) return; c.p = p; upTell(); if (s && Math.round(p * 100) !== c.pct) { c.pct = Math.round(p * 100); render(); } } });
    upTell(true);
    clearInterval(upBeat); upBeat = setInterval(() => upTell(), 3000);     // also while no progress comes (slow Wi-Fi)
    c.up.then((r) => {
      if (clip !== c) return;
      c.up = null; c.id = r.clip; clearInterval(upBeat); vib(30);
      sendClip();          // also when the phone has not heard yet that the phase is over: the TV says so and drops the clip
      if (s) { if (s.key === c.key) s.done = true; render(); }
    }, (e) => {
      if (clip !== c || (e && e.name === 'AbortError')) return;
      c.up = null; c.err = (e && e.message) || 'Das Senden hat nicht geklappt.'; clearInterval(upBeat);
      if (s) render();
    });
  }

  function cross(f) {
    const on = !!(s && s.phase === 'zshoot' && mine && f);
    show('fsCross', on);
    if (on) { $('fsCross').style.left = f.x * 100 + '%'; $('fsCross').style.top = f.y * 100 + '%'; }
  }
  // the picture, or with `vid` my clip's preview, in the room between the texts and the buttons
  function picture(url, vid) {
    show('fsPicWrap', !!(url || vid), 'flex');
    show('fsPic', !vid); show('fsVid', !!vid);
    if (url && !vid && $('fsPic').getAttribute('src') !== url) $('fsPic').src = url;
    if (vid && $('fsVid').getAttribute('src') !== vid) $('fsVid').src = vid;
    if (url || vid) requestAnimationFrame(fitPic);   // after the layout of this render: the room left for the picture
  }
  // the picture as large as the room between texts and buttons allows, whole (also small pictures grow)
  function fitPic() {
    const wrap = $('fsPicWrap'), vid = $('fsVid').style.display !== 'none', el = vid ? $('fsVid') : $('fsPic');
    const w0 = vid ? el.videoWidth : el.naturalWidth, h0 = vid ? el.videoHeight : el.naturalHeight;
    if (wrap.style.display === 'none' || !w0 || !h0) return;
    const W = wrap.clientWidth, H = wrap.clientHeight;
    if (!W || !H) return;
    const k = Math.min(W / w0, H / h0);
    el.style.width = Math.max(1, Math.floor(w0 * k)) + 'px';
    el.style.height = Math.max(1, Math.floor(h0 * k)) + 'px';
  }
  $('fsPic').addEventListener('load', fitPic);
  // my clip's length is known: who filmed longer than the TV plays is told so
  $('fsVid').addEventListener('loadedmetadata', () => {
    fitPic();
    const d = $('fsVid').duration;
    if (clip && isFinite(d) && d > PLAY_MAX_S) { clip.long = Math.round(d); if (s) render(); }
  });
  window.addEventListener('resize', () => requestAnimationFrame(fitPic));

  function render() {
    const d = s, shoot = SHOOT.includes(d.phase), film = VSHOOT.includes(d.phase);
    if (mineKey !== d.key) { mine = null; mineKey = d.key; note = ''; }        // a new phase: the old photo is history
    if (clip && clip.key !== d.key) dropClip();                               // and so is an older clip
    let vid = null;
    if (d.phase === 'poker' && pokerKey !== d.key) poker = null;              // so is an older straight face
    let head = '', sub = '', cap = '', pic = null, opts = '', thumb = d.phase === 'copy' ? mine : null;
    if (shoot && !d.wait) startTimer(d.left, $('fsClock'), () => {}); else { stopTimer(); $('fsClock').textContent = d.wait ? '📤' : ''; }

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
    else if (film) {
      const dir = d.phase === 'vdreh', mineTurn = !dir || d.mine;
      head = dir ? (d.mine ? '🎬 Du führst Regie!' : '🎬 ' + d.byName + ' führt Regie') : '🎬 Filmdreh';
      cap = d.task ? '„' + d.task + '“' : '';
      if (!mineTurn) sub = 'Spiel mit! ' + d.byName + ' filmt.';
      else if (clip && clip.up) sub = '📤 Dein Clip wird gesendet …';
      else if (clip && clip.err) sub = '⚠️ ' + clip.err;
      else if (d.done) sub = clip && clip.long ? 'Dein Clip ist ' + clip.long + ' s lang. Der Fernseher zeigt nur die ersten ' + PLAY_MAX_S + ' s.' : 'Gut so? Sonst: 🎥 Nochmal.';
      else sub = dir ? 'Alle anderen spielen mit. Ein paar Sekunden reichen.' : d.dreh === 'gleich' ? 'Alle filmen dasselbe. Holt euch Helfer, ein paar Sekunden reichen.' : 'Das ist deine Aufgabe. Hol dir Helfer, ein paar Sekunden reichen.';
      if (d.wait) sub = '📤 Die Zeit ist um, der Fernseher wartet noch auf Uploads.' + (clip && clip.up ? ' Deiner läuft.' : '');
      vid = clip && clip.key === d.key ? clip.url : null;
    }
    else if (d.phase === 'kino') {
      const reihum = d.dreh === 'reihum';
      head = d.mine ? (reihum ? '🎬 Deine Regie läuft!' : '🍿 Dein Clip läuft!') : '🍿 Kino! Schau zum Fernseher';
      sub = (reihum ? 'Regie: ' : 'gefilmt von ') + d.byName + (d.n > 1 ? ' · Clip ' + d.i + ' von ' + d.n : '');
      cap = d.task ? '„' + d.task + '“' : '';
      if (d.host && d.step > 0) opts = '<button class="btn" data-kino="again">🔁 Nochmal</button><button class="btn" data-kino="slow">🐢 Zeitlupe</button>';
    }
    else if (d.phase === 'over') {
      head = d.wertung ? (d.won ? '🏆 Du hast gewonnen!' : '📸 Das war\'s!') : '📸 Das war\'s!';
      sub = (d.wertung ? d.score + (d.score === 1 ? ' Punkt' : ' Punkte') + ' · ' : '') + (d.host ? 'Der 💾-Knopf am Fernseher speichert ' + (d.spiel === 'film' ? 'die Clips auf dem Computer.' : 'die Fotos.') : 'Der Host kann nochmal starten.');
    }

    $('fsText').textContent = head;
    $('fsSub').textContent = note || sub;
    $('fsCap').textContent = cap;
    picture(pic, vid);
    cross(d.focus);
    const filming = film && (d.phase !== 'vdreh' || d.mine);
    show('fsRow', (shoot && !film) || filming, 'flex');
    show('fsShoot', !film, 'block'); show('fsFilm', filming, 'block'); show('fsResend', filming && !!clip && !!clip.err && !clip.up, 'block');
    if (filming) {
      const up = clip && clip.up;
      $('fsFilm').disabled = !!up;
      $('fsFilm').textContent = up ? '📤 Wird gesendet … ' + Math.round(clip.p * 100) + ' %' : d.done ? '✅ Clip ist da · 🎥 Nochmal' : clip && clip.err ? '🎥 Nochmal filmen' : '🎥 Video aufnehmen';
      $('fsFilm').style.background = d.done && !up ? '#3a3a48' : ''; $('fsFilm').style.color = d.done && !up ? '#fff' : '';
      show('fsMine', false);
    }
    else if (shoot && !film) {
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
    show('fsLaugh', d.phase === 'kino' && d.step > 0);
    $('fsLaugh').classList.toggle('on', !!d.laughed);
    const nextText = { show: d.step ? '⏭ Nächstes Paar' : '⏭ Aufdecken', gallery: '⏭ Weiter', riddle: d.solved !== null && d.solved !== undefined ? '⏭ Nächstes Rätsel' : '⏭ Auflösen',
      judge: d.step === 0 ? '⏭ Auflösen' : d.step === 1 ? (d.i < d.n ? '⏭ Nächstes Lächeln' : '⏭ Ergebnis') : '⏭ Weiter',
      mvote: d.step === 0 ? '⏭ Auflösen' : '⏭ Weiter', kino: d.i < d.n ? '⏭ Nächster Clip' : '⏭ Weiter' }[d.phase]
      || (shoot ? (armed() ? '⚠️ Wirklich? Nochmal tippen (' + d.count + '/' + d.of + (film ? ' Clips)' : ' Fotos)') : '⏭ Nicht mehr warten (' + d.count + '/' + d.of + ')') : '');
    show('fsNext', d.host && !!nextText); $('fsNext').textContent = nextText;
    $('fsNext').disabled = blocked();
    $('fsNext').style.background = armed() ? '#ff9f0a' : '';
    show('fsAgain', d.host && d.phase === 'over');
  }

  // ---------- Foto-Knopf ----------
  const shootInp = window.Snap.bind($('fsShoot'), {
    onOpen() { shotKey = s && PHOTO.includes(s.phase) ? s.key : null; },
    onStart() {
      busy = true; note = '';
      // back from the camera app: the connection may have died meanwhile (iPhones do not always say the page was
      // hidden). Check it now, so the photo waits for a working socket instead of going nowhere.
      try { if (ac.checkConnection) ac.checkConnection(); } catch (e) {}
      if (s) render();
    },
    onPhoto(p) {
      busy = false;
      const key = shotKey !== null ? shotKey : (s && PHOTO.includes(s.phase) ? s.key : null);
      // too late: the phase the camera was opened for is over. Without word from the TV yet (the page has just
      // reconnected) the photo is sent anyway; the TV knows whether its phase is still running.
      if (key === null || (s && (s.key !== key || !PHOTO.includes(s.phase)))) { if (s) { note = 'Zu spät, die Runde ist schon vorbei.'; render(); } return; }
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

  // ---------- Video-Knopf (Filmdreh) ----------
  let filmKey = null;          // like shotKey: the phase the camera was opened for
  window.Clip.bind($('fsFilm'), {
    onOpen() { filmKey = s && VSHOOT.includes(s.phase) ? s.key : null; },
    onClip(c) {
      try { if (ac.checkConnection) ac.checkConnection(); } catch (e) {}      // back from the camera app, see the photo button
      const key = filmKey !== null ? filmKey : (s && VSHOOT.includes(s.phase) ? s.key : null);
      if (key === null || (s && (s.key !== key || !VSHOOT.includes(s.phase)))) { Clip.release(c.url); if (s) { note = 'Zu spät, die Runde ist schon vorbei.'; render(); } return; }
      dropClip();
      clip = { key, file: c.file, url: c.url, type: c.type, size: c.size, id: null, up: null, p: 0, err: '', long: 0 };
      note = '';
      if (s && s.key === key) s.done = false;      // the new clip is not at the TV yet
      startUpload();
      if (s) render();
    },
    onError(msg) { note = '⚠️ ' + msg; if (s) render(); }
  });
  $('fsResend').addEventListener('click', () => { if (clip && !clip.up && clip.err) { startUpload(); render(); } });
  $('fsLaugh').addEventListener('click', () => { vib(10); toScreen({ t: 'fsLaugh', key: s && s.key, i: s && s.i }); });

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
    else if (b.dataset.kino) { vib(15); toScreen({ t: 'fsKino', what: b.dataset.kino, tok: s && s.tok }); }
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
      ['fsPicWrap', 'fsRow', 'fsOpts', 'fsHeart', 'fsLaugh', 'fsNext', 'fsAgain'].forEach(id => show(id, false));
      showView('fotosalat');
      toScreen({ t: 'fsHello' });            // the screen answers with what this phone should show
    },
    onMessage(d) {
      if (d.t === 'fsTpl') { tplUrl = d.url; if (s) render(); }
      else if (d.t === 'fsState') {
        const turn = !s || s.phase !== d.phase || s.i !== d.i || s.step !== d.step;
        s = d;
        // the TV has no photo of mine for this phase, but I took one: it got lost on the way. Again.
        if (PHOTO.includes(d.phase) && !d.done && mine && mineKey === d.key) {
          s.done = true;
          if (performance.now() - sentAt > 1200 && tries < 6) sendPhoto();
        } else if (VSHOOT.includes(d.phase) && !d.done && clip && clip.id && clip.key === d.key) {
          s.done = true;            // the same for a clip that is uploaded: only its name goes again
          if (performance.now() - sentAt > 1200 && tries < 6) sendClip();
        } else if (d.done) s.confirmed = true;
        if (turn && (d.phase === 'show' || d.phase === 'judge') && d.mine && d.step === (d.phase === 'show' ? 1 : 0)) vib([60, 40, 60]);
        render();
      }
    }
  } });
})();
