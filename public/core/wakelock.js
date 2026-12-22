// Hält das Display wach — auf beiden Seiten wichtig: Handys dimmen mitten in
// Zuschau-Phasen (Spion!), TVs starten Bildschirmschoner.
// Zwei Wege, weil die Wake-Lock-API einen Secure Context verlangt (https oder
// localhost) — über plain-http im LAN (Fernseher, Handys) gibt es sie NICHT:
//   1. navigator.wakeLock, wo verfügbar (Screen auf localhost, https-Setups).
//      Der Browser gibt die Sperre von selbst wieder frei (Tab versteckt,
//      Energiesparen): dann wird sie neu geholt.
//   2. sonst (oder wenn die Anfrage scheitert) ein stummes Loop-Video
//      (NoSleep-Trick). Chrome hält den Bildschirm für ein stummes Video nur
//      wach, wenn es mehr als 20 % des Fensters bedeckt und zu 75 % sichtbar
//      ist (blink VideoWakeLock) — darum liegt es fast durchsichtig über das
//      ganze Fenster, hinter allem, ohne Klicks abzufangen. Ein 2x2-Video
//      hält seit Chrome 113 nichts mehr wach.
//      Stumme Videos dürfen ohne Geste starten; wo der Browser trotzdem eine
//      will, startet es bei der ersten Berührung/Taste.
// Alle 20 s wird nachgesehen, ob Sperre bzw. Video noch laufen.
(function () {
  var lock = null, pending = false, video = null;
  var hasApi = 'wakeLock' in navigator;
  var visible = function () { return document.visibilityState !== 'hidden'; };

  function requestLock() {
    if (lock || pending || !visible()) return;
    pending = true;
    navigator.wakeLock.request('screen').then(function (l) {
      pending = false; lock = l;
      if (video && !video.paused) { try { video.pause(); } catch (e) {} }
      l.addEventListener('release', function () {
        if (lock !== l) return;
        lock = null;
        if (visible()) setTimeout(keepAwake, 500);   // vom System entzogen, nicht vom Tab-Wechsel: neu holen
      });
    }, function () { pending = false; playVideo(); });
  }

  function playVideo() {
    if (!visible() || !document.body) return;
    if (!video) {
      video = document.createElement('video');
      video.setAttribute('playsinline', '');
      video.setAttribute('muted', '');
      video.setAttribute('aria-hidden', 'true');
      video.setAttribute('disablepictureinpicture', '');
      video.setAttribute('disableremoteplayback', '');
      video.muted = true;
      video.loop = true;
      video.tabIndex = -1;
      video.style.cssText = 'position:fixed; left:0; top:0; width:100vw; height:100vh; object-fit:cover; opacity:0.01; pointer-events:none; z-index:-1;';
      video.src = 'data:video/mp4;base64,AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAM5bW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAA+gAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAmN0cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAA+gAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAIAAAACAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAAPoAAAAAAABAAAAAAHbbWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAAAoAAAAKABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAABhm1pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAAUZzdGJsAAAAunN0c2QAAAAAAAAAAQAAAKphdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAAIAAgBIAAAASAAAAAAAAAABFUxhdmM2MC4zMS4xMDIgbGlieDI2NAAAAAAAAAAAAAAAGP//AAAAMGF2Y0MBQsAe/+EAGGdCwB7ZH4iIwEQAAAMABAAAAwAoPFi5IAEABWjLg8sgAAAAEHBhc3AAAAABAAAAAQAAABRidHJ0AAAAAAAAFUgAABVIAAAAGHN0dHMAAAAAAAAAAQAAAAUAAAgAAAAAFHN0c3MAAAAAAAAAAQAAAAEAAAAcc3RzYwAAAAAAAAABAAAAAQAAAAUAAAABAAAAKHN0c3oAAAAAAAAAAAAAAAUAAAKDAAAACgAAAAoAAAAJAAAACQAAABRzdGNvAAAAAAAAAAEAAANpAAAAYnVkdGEAAABabWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAbWRpcmFwcGwAAAAAAAAAAAAAAAAtaWxzdAAAACWpdG9vAAAAHWRhdGEAAAABAAAAAExhdmY2MC4xNi4xMDAAAAAIZnJlZQAAArFtZGF0AAACcAYF//9s3EXpvebZSLeWLNgg2SPu73gyNjQgLSBjb3JlIDE2NCByMzEwOCAzMWUxOWY5IC0gSC4yNjQvTVBFRy00IEFWQyBjb2RlYyAtIENvcHlsZWZ0IDIwMDMtMjAyMyAtIGh0dHA6Ly93d3cudmlkZW9sYW4ub3JnL3gyNjQuaHRtbCAtIG9wdGlvbnM6IGNhYmFjPTAgcmVmPTMgZGVibG9jaz0xOjA6MCBhbmFseXNlPTB4MToweDExMSBtZT1oZXggc3VibWU9NyBwc3k9MSBwc3lfcmQ9MS4wMDowLjAwIG1peGVkX3JlZj0xIG1lX3JhbmdlPTE2IGNocm9tYV9tZT0xIHRyZWxsaXM9MSA4eDhkY3Q9MCBjcW09MCBkZWFkem9uZT0yMSwxMSBmYXN0X3Bza2lwPTEgY2hyb21hX3FwX29mZnNldD0tMiB0aHJlYWRzPTEgbG9va2FoZWFkX3RocmVhZHM9MSBzbGljZWRfdGhyZWFkcz0wIG5yPTAgZGVjaW1hdGU9MSBpbnRlcmxhY2VkPTAgYmx1cmF5X2NvbXBhdD0wIGNvbnN0cmFpbmVkX2ludHJhPTAgYmZyYW1lcz0wIHdlaWdodHA9MCBrZXlpbnQ9MjUwIGtleWludF9taW49NSBzY2VuZWN1dD00MCBpbnRyYV9yZWZyZXNoPTAgcmNfbG9va2FoZWFkPTQwIHJjPWNyZiBtYnRyZWU9MSBjcmY9MjMuMCBxY29tcD0wLjYwIHFwbWluPTAgcXBtYXg9NjkgcXBzdGVwPTQgaXBfcmF0aW89MS40MCBhcT0xOjEuMDAAgAAAAAtliIQEfJigADYjgAAAAAZBmjgI+oAAAAAGQZpUAj6gAAAABUGaYBD1AAAABUGagD/U';
      document.body.appendChild(video);
    }
    if (!video.paused) return;
    try {
      var p = video.play();
      if (p && p.catch) p.catch(function () {});
    } catch (e) {}
  }

  function keepAwake() {
    if (!visible()) return;
    if (hasApi && !lock) requestLock();
    else if (!hasApi) playVideo();
  }

  // Start sofort (stummes Video darf ohne Geste), sonst bei der ersten Geste
  if (document.body) keepAwake(); else document.addEventListener('DOMContentLoaded', keepAwake);
  ['touchend', 'mousedown', 'keydown', 'click'].forEach(function (ev) {
    document.addEventListener(ev, keepAwake, true);
  });
  document.addEventListener('visibilitychange', keepAwake);
  window.addEventListener('pageshow', keepAwake);
  setInterval(function () {
    keepAwake();
    // die Sperre fehlt (abgelehnt) und das Video steht: nochmal anwerfen
    if (hasApi && !lock && video && video.paused) playVideo();
  }, 20000);
})();
