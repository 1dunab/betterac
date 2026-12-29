// Party Hub Gesichter: das Profilbild eines Spielers (Selfie oder Bild aus der Galerie) als Avatar.
// Das Handy schickt ein kleines quadratisches JPEG als Daten-URL (shellFace, siehe controller.html); die Shell
// legt es hier ab, und jedes Spiel malt es mit drawFace() oder setzt Faces.html() in sein HTML. Wer kein Bild hat,
// bekommt seine Farbe mit dem Anfangsbuchstaben — Spiele fragen also nicht nach, ob es eins gibt.
// Geladen auf dem Fernseher (screen.html, dort kennt die Shell `players`) und auf dem Handy (controller.html: der
// Fernseher schickt die Bilder mit `shell faces`, dazu Namen und Farben, die landen in Faces.known()).
//
// API:
//   Faces.set(id, url)                 Bild setzen; null/ungültig entfernt es. Gibt zurück, ob jetzt eins da ist.
//   Faces.has(id)                      true, sobald das Bild geladen ist und gemalt werden kann
//   Faces.url(id)                      die Daten-URL oder null
//   drawFace(ctx, id, x, y, r, ring)   Canvas: Kreis mit Radius r um (x, y); ring: Randfarbe (Standard: Spielerfarbe),
//                                      false = ohne Rand
//   Faces.html(id, px, o)              HTML: ein runder <span class="pf"> mit px Durchmesser, Bild oder Farbe mit
//                                      Anfangsbuchstabe (per CSS: der Span hat keinen Text, textContent eines Knopfs
//                                      bleibt der Name). Kommt das Bild später, erscheint es von selbst (CSS-Regel).
//                                      o (optional): { name, color, ring } überschreibt, was Faces über id weiß;
//                                      ring: true = Rand in der Spielerfarbe, '#hex' = diese Farbe
//   Faces.known(map)                   Handy: { id: [name, color] } — wer wie heißt (die Shell füllt das)
(function () {
  'use strict';
  const MAX_LEN = 60000;                                   // a 160 px JPEG is about 8 KB; this is generous
  const OK = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/;
  const faces = {};                                        // id -> { url, im }
  let known = {};                                          // phone: id -> { name, color }
  // the screen's shell has players[id] = { name, color, … }; a phone has what the shell told it (Faces.known)
  const who = (id) => {
    const p = typeof players !== 'undefined' && players && !Array.isArray(players) ? players[id] : null;
    return (p && p.color) ? p : (known[id] || null);
  };
  const initial = (p) => Array.from(p && p.name ? String(p.name) : '?')[0].toUpperCase();
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

  // DOM: one style sheet with a rule per face, so a span written before its picture arrived shows it as soon as it is here
  let sheet = null;
  function css() {
    if (typeof document === 'undefined' || !document.head) return;
    if (!sheet) {
      sheet = document.createElement('style'); sheet.id = 'pfFaces';
      document.head.appendChild(sheet);
    }
    let s = '.pf{display:inline-block;flex:none;vertical-align:middle;box-sizing:border-box;border-radius:50%;overflow:hidden;' +
      'background:var(--pfc,#888) center/cover no-repeat;color:rgba(0,0,0,.55);font-weight:bold;font-family:system-ui,sans-serif;' +
      'text-align:center;user-select:none}.pf::before{content:attr(data-i)}';
    Object.keys(faces).forEach((id) => { s += '.pf-' + id + '{background-image:url(' + faces[id].url + ')}.pf-' + id + '::before{content:none}'; });
    sheet.textContent = s;
  }

  const Faces = {
    valid: (url) => typeof url === 'string' && url.length <= MAX_LEN && OK.test(url),
    set(id, url) {
      if (!Faces.valid(url)) { if (faces[id]) { delete faces[id]; css(); } return false; }
      if (!faces[id] || faces[id].url !== url) { const im = new Image(); im.src = url; faces[id] = { url, im }; css(); }
      return true;
    },
    // phone: forget every picture (the screen sends the whole set again)
    clear() { Object.keys(faces).forEach((id) => { delete faces[id]; }); css(); },
    known(map) {
      const k = {};
      Object.keys(map || {}).forEach((id) => { const v = map[id]; if (v) k[id] = { name: String(v[0] || ''), color: String(v[1] || '#888') }; });
      known = k;
    },
    html(id, px, o) {
      o = o || {};
      const p = who(id) || {}, col = o.color || p.color || '#888', size = Math.max(8, Math.round(px || 32));
      const bw = o.ring ? Math.max(2, Math.round(size * 0.07)) : 0;
      const ch = size >= 14 ? esc(initial({ name: o.name || p.name })) : '';
      // the initial comes from CSS (data-i): the span adds no text, so a button's textContent stays the name
      return '<span class="pf pf-' + (id | 0) + '" data-i="' + ch + '" aria-hidden="true" style="--pfc:' + esc(col) +
        ';width:' + size + 'px;height:' + size + 'px;line-height:' + (size - 2 * bw) + 'px;font-size:' + Math.round(size * 0.5) + 'px;' +
        (bw ? 'border:' + bw + 'px solid ' + esc(o.ring === true ? col : o.ring) + ';' : '') + '"></span>';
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
        const ch = initial(p);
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
  css();                                                   // the .pf base rule, before any picture arrives
})();
