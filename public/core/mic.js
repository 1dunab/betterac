// Party Hub Mikrofon: holt eine kurze Sprachaufnahme vom Handy in die Seite. Nur auf der Controller-Seite geladen.
//
// Zwei Wege, weil der Browser das Live-Mikrofon (getUserMedia) nur über https oder localhost freigibt:
//   live   Mic.start({ onEnd, onError }) / Mic.stop()   nimmt direkt auf, höchstens Mic.MAX_MS lang
//   Datei  Mic.fileInput({ kind, onStart, onClip, onError })   ein verstecktes Datei-Feld; .click() öffnet die
//          Aufnahme-App des Handys (kind 'audio') oder die Kamera für ein kurzes Video (kind 'video'), aus dem
//          der Ton gelesen wird. Geht auch im Heim-WLAN über http. iPhone-Videos (.mov) kann Safari nicht direkt
//          lesen: dann wird die Tonspur mit core/movaudio.js ausgepackt und neu verpackt (vorher laden).
// Beide liefern { x: Float32Array, rate }: rohe Samples, ungeschnitten.
(function () {
  'use strict';
  const WHY = { NotAllowedError: 'Das Mikrofon ist nicht erlaubt.', NotFoundError: 'Kein Mikrofon gefunden.', NotReadableError: 'Das Mikrofon ist gerade belegt.',
    SecurityError: 'Der Browser sperrt das Mikrofon.', EncodingError: 'Der Browser kann diese Aufnahme nicht lesen.',
    NoSound: 'Das Video hat keinen Ton: das Handy hat ohne Mikrofon gefilmt.' };
  // where to look on an iPhone when its camera films without sound (Safari's microphone setting)
  const NO_SOUND_IOS = ' Prüf am iPhone: Einstellungen → Apps → Safari → Mikrofon („Fragen“ oder „Erlauben“), dann nochmal.';
  const why = (e) => WHY[e && e.name] || 'Die Aufnahme hat nicht geklappt.';
  const reason = (e) => !e ? 'Fehler' : String(e.name && e.name !== 'Error' ? e.name : e.message || 'Fehler').slice(0, 60);
  let ctx = null, rec = null;
  // Reading a file needs no running audio: an OfflineAudioContext decodes without waking the phone's audio system.
  // (A live AudioContext started right before the camera opens is not needed on the phone, and on an iPhone it is a
  // suspect for videos filmed without sound.)
  function decoder() {
    const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (Off) { try { return new Off(1, 1, 44100); } catch (e) {} }
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    return ctx;
  }

  const Mic = {
    MAX_MS: 4500,
    // iPhones bieten für Ton keine Aufnahme-App an, wohl aber die Kamera
    ios: /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1),
    canLive() { return window.isSecureContext === true && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia); },
    recording() { return !!rec; },
    audio() {
      if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    },

    async start(o) {
      if (rec) return;
      let stream;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false } }); }
      catch (e) { o.onError(why(e)); return; }
      const a = Mic.audio(), src = a.createMediaStreamSource(stream), proc = a.createScriptProcessor(4096, 1, 1), mute = a.createGain(), chunks = [];
      mute.gain.value = 0;
      proc.onaudioprocess = (e) => chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
      src.connect(proc); proc.connect(mute); mute.connect(a.destination);
      const timer = setTimeout(() => Mic.stop(), Mic.MAX_MS);
      rec = { end() {
        clearTimeout(timer);
        src.disconnect(); proc.disconnect(); proc.onaudioprocess = null;
        stream.getTracks().forEach(t => t.stop());
        const n = chunks.reduce((s, c) => s + c.length, 0), x = new Float32Array(n);
        let at = 0; for (const c of chunks) { x.set(c, at); at += c.length; }
        o.onEnd({ x, rate: a.sampleRate });
      } };
      if (o.onStart) o.onStart();
    },
    stop() { if (rec) { const r = rec; rec = null; r.end(); } },

    // Liest eine aufgenommene Datei. Das Format des Handys versteht decodeAudioData meistens; ein iPhone-Video
    // (QuickTime .mov) nicht. Bei MP4/MOV wird darum auch die ausgepackte Tonspur versucht, als .m4a und als ADTS.
    // Klappt nichts, steht in error.detail, was versucht wurde und woran es lag: das zeigt das Handy an.
    async decodeFile(file) {
      const data = file.arrayBuffer ? await file.arrayBuffer() : await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsArrayBuffer(file); });
      const MA = window.MovAudio, iso = !!MA && MA.looksLike(data), tries = [], why = [];
      const raw = { name: 'direkt', bytes: () => data.slice(0) };          // decodeAudioData gibt den Puffer nicht zurück
      if (iso) {
        let track = null;
        try { track = MA.extract(data); }
        catch (e) {
          why.push('Tonspur: ' + e.message);
          if (e.name === 'NoSound') {            // nothing to read, whichever way
            const err = new Error('nosound'); err.name = 'NoSound';
            err.detail = (file.type || 'ohne Typ') + ', ' + Math.round((data.byteLength || 0) / 1024) + ' KB · ' + why.join(' · ');
            throw err;
          }
        }
        if (track) tries.push({ name: 'm4a', bytes: () => MA.toM4A(track).buffer }, { name: 'adts', bytes: () => MA.toADTS(track).buffer });
      }
      // QuickTime zuerst auf dem Weg, der auf dem iPhone geht; alles andere zuerst so, wie es kommt
      if (iso && MA.brand(data) === 'qt  ') tries.push(raw); else tries.unshift(raw);
      for (const t of tries) {
        try {
          const bytes = t.bytes();
          const buf = await new Promise((ok, no) => { const p = decoder().decodeAudioData(bytes, ok, no); if (p && p.catch) p.catch(no); });
          if (!buf || buf.length < buf.sampleRate * 0.05) throw { name: 'leer' };
          const x = new Float32Array(buf.length);
          for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) x[i] += d[i] / buf.numberOfChannels; }
          return { x, rate: buf.sampleRate };
        } catch (e) { why.push(t.name + ': ' + reason(e)); }
      }
      const kb = Math.round((data.byteLength || 0) / 1024);
      const err = new Error('decode'); err.name = 'EncodingError';
      err.detail = (file.type || 'ohne Typ') + ', ' + (kb > 2048 ? (kb / 1024).toFixed(1) + ' MB' : kb + ' KB') + (iso ? ', ' + (MA.brand(data) || 'mp4').trim() : '') + ' · ' + why.join(' · ');
      throw err;
    },
    fileInput(o) {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = o.kind === 'video' ? 'video/*' : 'audio/*'; inp.setAttribute('capture', o.kind === 'video' ? 'user' : '');
      // nicht display:none — manche Handys öffnen die Aufnahme-App dann nicht
      inp.style.cssText = 'position:absolute; left:0; top:0; width:1px; height:1px; opacity:0; pointer-events:none;';
      document.body.appendChild(inp);
      inp.addEventListener('change', async () => {
        const file = inp.files && inp.files[0];
        if (!file) return;
        if (o.onStart) o.onStart();
        try { o.onClip(await Mic.decodeFile(file)); }
        catch (e) {
          const msg = e && e.name === 'NoSound' ? WHY.NoSound + (Mic.ios ? NO_SOUND_IOS : ' Nochmal versuchen.')
            : e && e.name === 'EncodingError' ? WHY.EncodingError : 'Die Aufnahme konnte nicht gelesen werden.';
          o.onError(msg + ' (' + (e && e.detail || reason(e)) + ')');      // das Kleingedruckte hilft bei der Fehlersuche
        }
      });
      return inp;
    }
  };
  window.Mic = Mic;
})();
