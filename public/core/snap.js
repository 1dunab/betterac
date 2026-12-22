// Party Hub Foto-Knopf: holt ein Foto vom Handy in die Seite — über die Kamera-App, nicht über die Live-Kamera.
// Die Live-Kamera (getUserMedia) gibt der Browser nur über https frei; ein Datei-Feld mit `capture` geht auch
// im Heim-WLAN über http. Nur auf der Controller-Seite geladen.
//
// API:
//   Snap.bind(button, { facing, onOpen, onStart, onPhoto, onError })
//                     Knopf öffnet die Kamera-App (onOpen); ein Foto kommt zurück (onStart), fertig: onPhoto({ url, w, h })
//                     dazu max, quality, square                wie bei shrink
//   Snap.shrink(file, max, quality, square)                    Bild verkleinern → { url (JPEG-Daten-URL), w, h };
//                                                              square: auf die Mitte quadratisch zuschneiden
(function () {
  'use strict';
  const Snap = {
    MAX: 720,          // längste Seite in Pixeln: scharf genug für den Fernseher, klein genug für eine Nachricht
    QUALITY: 0.72,     // JPEG; ein Foto wiegt damit etwa 30 bis 100 KB
    TIMEOUT: 30000,    // so lange darf das Verkleinern dauern, dann gilt es als gescheitert (der Knopf hängt sonst)

    // Ein Handyfoto ist entpackt 50 bis 200 MB groß (12 bis 48 Megapixel). Was davon übrig bleibt (ImageBitmap,
    // Blob-URL, Canvas), wird hier sofort freigegeben: Safari auf dem iPhone räumt es sonst erst spät weg, und nach
    // ein paar Fotos wirft iOS die Seite aus dem Speicher, während die Kamera offen ist (das Foto ist dann weg).
    async shrink(file, max, quality, square) {
      let src = null, blobUrl = null;
      // dreht Hochkant-Fotos richtig herum; ältere Browser kennen die Option nicht und nehmen den <img>-Weg
      if (window.createImageBitmap) { try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { src = null; } }
      if (!src) src = await new Promise((ok, no) => {
        const im = new Image();
        im.onload = () => ok(im); im.onerror = () => no(new Error('Das Foto konnte nicht gelesen werden.'));
        im.src = blobUrl = URL.createObjectURL(file);
      });
      const c = document.createElement('canvas');
      try {
        if (square) {
          const side = Math.min(src.width, src.height);
          c.width = c.height = Math.max(1, Math.min(max || Snap.MAX, side));
          c.getContext('2d').drawImage(src, (src.width - side) / 2, (src.height - side) / 2, side, side, 0, 0, c.width, c.height);
        } else {
          const k = Math.min(1, (max || Snap.MAX) / Math.max(src.width, src.height));
          c.width = Math.max(1, Math.round(src.width * k)); c.height = Math.max(1, Math.round(src.height * k));
          c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
        }
        const url = c.toDataURL('image/jpeg', quality || Snap.QUALITY);
        // a browser that cannot write JPEG hands back PNG, which the TV refuses: say so instead of losing the photo
        if (url.indexOf('data:image/jpeg') !== 0) throw new Error('Das Foto konnte nicht verkleinert werden.');
        return { url, w: c.width, h: c.height };
      } finally {
        try { if (src && src.close) src.close(); } catch (e) {}
        try { if (blobUrl) URL.revokeObjectURL(blobUrl); } catch (e) {}
        c.width = c.height = 0;
      }
    },

    bind(button, o) {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = 'image/*'; inp.setAttribute('capture', o.facing || 'environment');
      // nicht display:none — manche Handys öffnen die Kamera dann nicht
      inp.style.cssText = 'position:absolute; left:0; top:0; width:1px; height:1px; opacity:0; pointer-events:none;';
      document.body.appendChild(inp);
      button.addEventListener('click', () => { inp.value = ''; if (o.onOpen) o.onOpen(); inp.click(); });
      inp.addEventListener('change', async () => {
        const file = inp.files && inp.files[0];
        if (!file) return;
        if (o.onStart) o.onStart();
        let timer = null;
        const late = new Promise((ok, no) => { timer = setTimeout(() => no(new Error('Das Foto hat zu lange gebraucht.')), Snap.TIMEOUT); });
        try { const p = await Promise.race([Snap.shrink(file, o.max, o.quality, o.square), late]); clearTimeout(timer); o.onPhoto(p); }
        catch (e) { clearTimeout(timer); if (o.onError) o.onError((e && e.message) || 'Das Foto konnte nicht gelesen werden.'); }
      });
      return inp;
    }
  };
  window.Snap = Snap;
})();
