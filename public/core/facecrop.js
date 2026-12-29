// Party Hub Bildausschnitt: ein Foto (Selfie oder Bild aus der Galerie) wird zum runden Profilbild.
// Über dem Foto liegt ein Kreis; mit einem Finger verschieben, mit zwei Fingern, dem Regler oder dem Mausrad zoomen.
// Heraus kommt ein 160-px-JPEG als Daten-URL, wie es core/faces.js erwartet. Nur auf der Controller-Seite geladen.
//
// API:
//   FaceCrop.open(url, { onDone(url160), onCancel() })   Overlay über der ganzen Seite; url: das Foto (Daten-URL)
//   FaceCrop.start(w, h, D) / clamp(st) / source(st)      die Rechnung, ohne DOM (test-faces.js):
//     st = { w, h: Fotogröße in Pixeln, D: Kreisdurchmesser auf dem Schirm, z: Zoom ≥ 1, cx, cy: der Fotopunkt
//            unter der Kreismitte }; source(st) → { sx, sy, side }: das Quadrat im Foto, das zum Profilbild wird
(function () {
  'use strict';
  const OUT = 160, MAX_ZOOM = 4, QUALITY = 0.82, MAX_LEN = 55000;   // faces.js takes up to 60 000 characters

  const FaceCrop = {
    OUT, MAX_ZOOM,
    // screen pixels per photo pixel at zoom 1: the circle just spans the photo's short side
    base: (st) => st.D / Math.min(st.w, st.h),
    half: (st) => st.D / 2 / (FaceCrop.base(st) * st.z),                 // half the circle, in photo pixels
    clamp(st) {
      st.z = Math.min(MAX_ZOOM, Math.max(1, +st.z || 1));
      const h = FaceCrop.half(st);
      st.cx = Math.min(st.w - h, Math.max(h, +st.cx || 0));             // the circle never leaves the photo
      st.cy = Math.min(st.h - h, Math.max(h, +st.cy || 0));
      return st;
    },
    // portrait photos: the face usually sits a little above the middle
    start: (w, h, D) => FaceCrop.clamp({ w, h, D, z: 1, cx: w / 2, cy: h > w ? h * 0.42 : h / 2 }),
    source(st) { const h = FaceCrop.half(st); return { sx: st.cx - h, sy: st.cy - h, side: h * 2 }; },

    open(url, o) {
      o = o || {};
      close();
      const im = new Image();
      im.onload = () => show(im, o);
      im.onerror = () => { if (o.onCancel) o.onCancel('Das Bild konnte nicht gelesen werden.'); };
      im.src = url;
    }
  };

  let ui = null;
  function close() { if (ui) { ui.remove(); ui = null; } }

  function show(im, o) {
    const W = im.naturalWidth || im.width, H = im.naturalHeight || im.height;
    if (!W || !H) { if (o.onCancel) o.onCancel('Das Bild konnte nicht gelesen werden.'); return; }
    ui = document.createElement('div'); ui.id = 'faceCrop';
    ui.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.92);display:flex;flex-direction:column;' +
      'align-items:center;justify-content:center;gap:14px;padding:16px;box-sizing:border-box;touch-action:none;color:#fff;font-family:system-ui,sans-serif';
    ui.innerHTML = '<div style="font-size:17px;font-weight:700">Dein Profilbild</div>' +
      '<div style="font-size:13px;opacity:.7">Mit dem Finger verschieben, mit zwei Fingern oder dem Regler zoomen</div>' +
      '<canvas id="fcCanvas" style="touch-action:none;border-radius:14px;max-width:100%"></canvas>' +
      '<input id="fcZoom" type="range" min="1" max="' + MAX_ZOOM + '" step="0.01" value="1" style="width:min(80vw,360px)">' +
      '<div style="display:flex;gap:10px;width:min(90vw,380px)"><button id="fcCancel" class="btn" style="flex:1">Abbrechen</button>' +
      '<button id="fcOk" class="btn go" style="flex:1">✔ Übernehmen</button></div>';
    document.body.appendChild(ui);
    const cv = ui.querySelector('#fcCanvas'), zoom = ui.querySelector('#fcZoom');
    const S = Math.max(160, Math.min(420, (window.innerWidth || 360) - 32, (window.innerHeight || 640) - 230));
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    cv.style.width = cv.style.height = S + 'px'; cv.width = cv.height = Math.round(S * dpr);
    const ctx = cv.getContext && cv.getContext('2d');
    const st = FaceCrop.start(W, H, S * 0.9);

    function draw() {
      if (!ctx) return;
      const k = FaceCrop.base(st) * st.z;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#111'; ctx.fillRect(0, 0, S, S);
      ctx.drawImage(im, S / 2 - st.cx * k, S / 2 - st.cy * k, W * k, H * k);
      ctx.beginPath(); ctx.rect(0, 0, S, S); ctx.arc(S / 2, S / 2, st.D / 2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fill('evenodd');
      ctx.beginPath(); ctx.arc(S / 2, S / 2, st.D / 2, 0, Math.PI * 2);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
    }
    function zoomTo(z) { st.z = z; FaceCrop.clamp(st); zoom.value = st.z; draw(); }

    // one finger pans, two pinch (and pan by their middle)
    const ptr = new Map();
    let pinch = null;
    const mid = () => { const a = [...ptr.values()]; return { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2, d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1 }; };
    cv.addEventListener('pointerdown', (e) => {
      try { cv.setPointerCapture(e.pointerId); } catch (err) {}
      ptr.set(e.pointerId, { x: e.clientX, y: e.clientY });
      pinch = ptr.size === 2 ? Object.assign(mid(), { z: st.z }) : null;
    });
    cv.addEventListener('pointermove', (e) => {
      const p = ptr.get(e.pointerId);
      if (!p) return;
      const k = FaceCrop.base(st) * st.z;
      if (ptr.size === 1) { st.cx -= (e.clientX - p.x) / k; st.cy -= (e.clientY - p.y) / k; }
      p.x = e.clientX; p.y = e.clientY;
      if (ptr.size === 2 && pinch) {
        const m = mid();
        st.cx -= (m.x - pinch.x) / k; st.cy -= (m.y - pinch.y) / k;
        st.z = pinch.z * m.d / pinch.d;
        pinch.x = m.x; pinch.y = m.y;
      }
      FaceCrop.clamp(st); zoom.value = st.z; draw();
    });
    const up = (e) => { ptr.delete(e.pointerId); pinch = ptr.size === 2 ? Object.assign(mid(), { z: st.z }) : null; };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', (e) => { e.preventDefault(); zoomTo(st.z * Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
    zoom.addEventListener('input', () => zoomTo(+zoom.value));

    ui.querySelector('#fcCancel').addEventListener('click', () => { close(); if (o.onCancel) o.onCancel(); });
    ui.querySelector('#fcOk').addEventListener('click', () => {
      const c = document.createElement('canvas'), g = c.getContext && c.getContext('2d');
      if (!g) { close(); if (o.onCancel) o.onCancel('Das Bild konnte nicht zugeschnitten werden.'); return; }
      c.width = c.height = OUT;
      const r = FaceCrop.source(st);
      g.drawImage(im, r.sx, r.sy, r.side, r.side, 0, 0, OUT, OUT);
      let url = c.toDataURL('image/jpeg', QUALITY);
      if (url.length > MAX_LEN) url = c.toDataURL('image/jpeg', 0.6);
      close();
      if (url.indexOf('data:image/jpeg') !== 0) { if (o.onCancel) o.onCancel('Das Bild konnte nicht zugeschnitten werden.'); return; }
      if (o.onDone) o.onDone(url);
    });
    draw();
  }

  window.FaceCrop = FaceCrop;
})();
