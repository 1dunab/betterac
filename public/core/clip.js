// Party Hub Video-Knopf: holt ein Video aus der Kamera-App in die Seite und lädt es auf den Server.
// Wie beim Foto-Knopf (core/snap.js) geht das über ein Datei-Feld mit `capture`, weil die Live-Kamera nur über https
// geht. Anders als ein Foto lässt sich ein Video im Browser nicht einfach verkleinern (dafür bräuchte es WebCodecs,
// und die gibt es auch nur über https). Muss es auch nicht: im Heim-WLAN sind ein paar Megabyte in Sekunden oben.
// Das Video geht als Datei per HTTP an den Server (clip-store.js), nicht über die Spiel-Leitung, und der Fernseher
// spielt es von dort. Nur auf der Controller-Seite geladen.
//
// API:
//   Clip.bind(button, { facing, onOpen, onClip, onError })  Knopf öffnet die Kamera-App im Video-Modus (onOpen);
//                     ein Video kommt zurück: onClip({ file, url, type, size }) — url ist eine Blob-URL für die
//                     Vorschau, freigeben mit Clip.release(url)
//   Clip.upload(file, { id, secret, type, onProgress })     → Promise<{ clip, size }>; onProgress(0..1);
//                     promise.abort() bricht ab (der Fehler heißt dann AbortError)
//   Clip.typeOf(file)  der Video-Typ, auch wenn das Handy keinen nennt (nach der Endung)
//   Clip.mb(bytes)     "12,3 MB"
(function () {
  'use strict';
  const EXT = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', qt: 'video/quicktime', webm: 'video/webm', '3gp': 'video/3gpp', mkv: 'video/x-matroska' };
  const KNOWN = ['video/mp4', 'video/quicktime', 'video/webm', 'video/3gpp', 'video/x-matroska'];
  const Clip = {
    MAX_BYTES: 250 << 20,    // wie CLIP_MAX im Server: mehr ist eine Minute 4K, und dafür ist das Spiel nicht gedacht
    STALL_MS: 30000,         // so lange ohne Fortschritt, dann gilt der Upload als hängengeblieben

    typeOf(file) {
      const t = String(file.type || '').split(';')[0].toLowerCase();
      if (KNOWN.includes(t)) return t;
      const m = /\.([a-z0-9]+)$/i.exec(file.name || '');
      return (m && EXT[m[1].toLowerCase()]) || 'video/mp4';
    },
    mb(bytes) { return (bytes / 1048576).toFixed(bytes < 10485760 ? 1 : 0).replace('.', ',') + ' MB'; },
    release(url) { try { if (url) URL.revokeObjectURL(url); } catch (e) {} },

    bind(button, o) {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = 'video/*'; inp.setAttribute('capture', o.facing || 'environment');
      inp.setAttribute('data-clip', '');   // a video button's field, not a voice game's (their video is only for the sound)
      // nicht display:none — manche Handys öffnen die Kamera dann nicht
      inp.style.cssText = 'position:absolute; left:0; top:0; width:1px; height:1px; opacity:0; pointer-events:none;';
      document.body.appendChild(inp);
      button.addEventListener('click', () => { inp.value = ''; if (o.onOpen) o.onOpen(); inp.click(); });
      inp.addEventListener('change', () => {
        const file = inp.files && inp.files[0];
        if (!file) return;
        if (!file.size) { if (o.onError) o.onError('Das Video ist leer angekommen.'); return; }
        if (file.size > Clip.MAX_BYTES) { if (o.onError) o.onError('Das Video ist zu groß (' + Clip.mb(file.size) + '). Film kürzer, ein paar Sekunden reichen.'); return; }
        let url = null;
        try { url = URL.createObjectURL(file); } catch (e) {}
        o.onClip({ file, url, type: Clip.typeOf(file), size: file.size });
      });
      return inp;
    },

    upload(file, o) {
      const xhr = new XMLHttpRequest();
      let stall = null;
      const p = new Promise((ok, no) => {
        const err = (msg, name) => { clearTimeout(stall); const e = new Error(msg); if (name) e.name = name; no(e); };
        const kick = () => { clearTimeout(stall); stall = setTimeout(() => { stall = 'x'; xhr.abort(); }, Clip.STALL_MS); };
        xhr.open('POST', '/api/clip');
        xhr.setRequestHeader('Content-Type', o.type || Clip.typeOf(file));
        xhr.setRequestHeader('X-Device-Id', String(o.id));
        xhr.setRequestHeader('X-Device-Secret', o.secret || '');
        xhr.upload.onprogress = (e) => { kick(); if (e.lengthComputable && e.total && o.onProgress) o.onProgress(Math.min(1, e.loaded / e.total)); };
        xhr.onload = () => {
          clearTimeout(stall);
          let r = null;
          try { r = JSON.parse(xhr.responseText); } catch (e) {}
          if (xhr.status === 200 && r && typeof r.clip === 'string') { ok(r); return; }
          err(xhr.status === 413 ? 'Das Video ist zu groß. Film kürzer.'
            : xhr.status === 403 ? 'Der Fernseher kennt dieses Handy gerade nicht. Warte kurz und versuch es nochmal.'
            : xhr.status === 415 ? 'Das ist kein Video, das der Fernseher nimmt.'
            : 'Das Senden hat nicht geklappt (' + xhr.status + ').');
        };
        xhr.onerror = () => err('Das Senden hat nicht geklappt. Ist das WLAN noch da?');
        xhr.onabort = () => (stall === 'x' ? err('Das Senden hängt. Ist das WLAN noch da?') : err('abgebrochen', 'AbortError'));
        kick();
        xhr.send(file);
      });
      p.abort = () => { try { xhr.abort(); } catch (e) {} };
      return p;
    }
  };
  window.Clip = Clip;
})();
