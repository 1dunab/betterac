// Party Hub Gesichter: das Selfie eines Spielers als Avatar auf dem Fernseher.
// Das Handy schickt ein kleines quadratisches JPEG als Daten-URL (shellFace, siehe controller.html); die Shell
// legt es hier ab, und jedes Spiel malt es mit drawFace(). Wer kein Selfie hat, bekommt seine Farbe mit dem
// Anfangsbuchstaben — Spiele rufen drawFace() also ohne nachzufragen. Nur auf der Screen-Seite geladen.
//
// API:
//   Faces.set(id, url)                 Bild setzen; null/ungültig entfernt es. Gibt zurück, ob jetzt eins da ist.
//   Faces.has(id)                      true, sobald das Bild geladen ist und gemalt werden kann
//   drawFace(ctx, id, x, y, r, ring)   Kreis mit Radius r um (x, y); ring: Randfarbe (Standard: Spielerfarbe),
//                                      false = ohne Rand
(function () {
  'use strict';
  const MAX_LEN = 60000;                                   // a 160 px JPEG is about 8 KB; this is generous
  const OK = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/;
  const faces = {};                                        // id -> { url, im }
  const who = (id) => (typeof players !== 'undefined' && players[id]) || null;

  const Faces = {
    valid: (url) => typeof url === 'string' && url.length <= MAX_LEN && OK.test(url),
    set(id, url) {
      if (!Faces.valid(url)) { delete faces[id]; return false; }
      if (!faces[id] || faces[id].url !== url) { const im = new Image(); im.src = url; faces[id] = { url, im }; }
      return true;
    },
    url: (id) => (faces[id] ? faces[id].url : null),
    has(id) { const f = faces[id]; return !!f && f.im.complete && f.im.naturalWidth > 0; },
    draw(o, id, x, y, r, ring) {
      const p = who(id), col = p ? p.color : '#888';
      o.save();
      o.beginPath(); o.arc(x, y, r, 0, Math.PI * 2); o.fillStyle = col; o.fill();
      if (Faces.has(id)) {
        o.clip();
        o.drawImage(faces[id].im, x - r, y - r, r * 2, r * 2);
      } else if (r >= 7) {
        const ch = Array.from(p && p.name ? p.name : '?')[0].toUpperCase();
        o.fillStyle = 'rgba(0,0,0,.55)'; o.textAlign = 'center'; o.textBaseline = 'middle';
        o.font = 'bold ' + Math.round(r * 1.15) + 'px system-ui,sans-serif'; o.fillText(ch, x, y + r * 0.06);
      }
      o.restore();
      if (ring !== false && Faces.has(id)) {
        o.beginPath(); o.arc(x, y, r, 0, Math.PI * 2);
        o.strokeStyle = ring || col; o.lineWidth = Math.max(1.5, r * 0.16); o.stroke();
      }
    }
  };
  // a painted stand-in selfie (data URL) for the dev pages, where nobody holds a phone: k picks skin, hair and mood
  Faces.demo = function (k) {
    const c = document.createElement('canvas'), o = c.getContext('2d'), S = 160;
    c.width = c.height = S;
    const skin = ['#f2c9a0', '#d9a066', '#8d5a3b', '#f7dbc0', '#c68642', '#e8b88a'][k % 6], hair = ['#3b2a1a', '#d8a13a', '#111', '#a8421f', '#6b6b76', '#5a3a8a'][k % 6];
    o.fillStyle = ['#7fb7d9', '#d9c27f', '#9ad19a', '#d99ab0', '#b0a0d8', '#d9a07f'][k % 6]; o.fillRect(0, 0, S, S);
    o.fillStyle = hair; o.beginPath(); o.arc(80, 74, 58, 0, 6.3); o.fill();
    o.fillStyle = skin; o.beginPath(); o.ellipse(80, 92, 46, 54, 0, 0, 6.3); o.fill();
    o.fillStyle = hair; o.beginPath(); o.ellipse(80, 44, 50, 22 + (k % 3) * 5, 0, Math.PI, 0); o.fill();
    o.fillStyle = '#fff'; [62, 98].forEach(x => { o.beginPath(); o.arc(x, 86, 9, 0, 6.3); o.fill(); });
    o.fillStyle = '#222'; [62, 98].forEach(x => { o.beginPath(); o.arc(x + (k % 3) - 1, 87, 4.5, 0, 6.3); o.fill(); });
    o.strokeStyle = '#7a2a2a'; o.lineWidth = 5; o.lineCap = 'round';
    o.beginPath(); if (k % 4 === 3) o.arc(80, 128, 14, Math.PI * 1.15, Math.PI * 1.85); else o.arc(80, 106, 20, Math.PI * 0.2, Math.PI * 0.8); o.stroke();
    return c.toDataURL('image/jpeg', 0.8);
  };
  window.Faces = Faces;
  window.drawFace = Faces.draw;
})();
