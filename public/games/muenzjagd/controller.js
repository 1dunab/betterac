// ============ Controller-Modul: MÜNZJAGD ============
// Links laufen (◀ ▶, der Daumen darf rutschen), rechts springen (halten = höher). Tastatur am Schreibtisch:
// A/D oder Pfeile, Leertaste/W springt. Gesendet wird nur, was sich ändert: mjIn { x, j }.
(function () {
  document.body.insertAdjacentHTML('beforeend', `
<style>
  #mjPad { flex:1; min-height:0; display:flex; gap:10px; padding:4px 10px 10px; touch-action:none; }
  #mjMove { flex:1.25; display:flex; gap:6px; }
  #mjMove > div, #mjJump { flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; border-radius:22px;
          font-size:46px; font-weight:800; background:#2c2c3a; border:3px solid var(--mj-col, #555); color:#fff; }
  #mjJump { background:linear-gradient(180deg, #3a3350, #24202f); font-size:54px; }
  #mjJump small { font-size:15px; opacity:.7; letter-spacing:1px; margin-top:4px; }
  #mjMove > div.on, #mjJump.on { background:var(--mj-col, #888); filter:brightness(1.15); }
  #mjPad.off { opacity:.45; }
  #mjStatus { text-align:center; padding:0 14px 8px; min-height:1.3em; }
</style>
<!-- MÜNZJAGD -->
<div id="v-muenzjagd" class="view">
  <div class="bar"><span class="word" id="mjTitle">🪙 Münzjagd</span><span id="mjCoins" class="timer"></span></div>
  <div id="mjStatus" class="muted"></div>
  <div id="mjPad">
    <div id="mjMove"><div id="mjL" data-dir="-1">◀</div><div id="mjR" data-dir="1">▶</div></div>
    <div id="mjJump">⬆<small>SPRINGEN</small></div>
  </div>
  <button id="mjAgain" class="btn go" style="display:none; margin:0 14px 14px; font-size:18px">🔁 Nochmal</button>
</div>`);
  VIEWS.push('muenzjagd');

  const playing = () => $('v-muenzjagd').classList.contains('on');
  const buzz = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };
  let dir = 0, jump = false, moveTouch = null, jumpTouch = null, keys = {}, sentX = 0, sentJ = false;

  function send() {
    const x = dir || ((keys.r ? 1 : 0) - (keys.l ? 1 : 0)), j = jump || !!keys.j;
    $('mjL').classList.toggle('on', x < 0); $('mjR').classList.toggle('on', x > 0); $('mjJump').classList.toggle('on', j);
    if (x === sentX && j === sentJ) return;
    if (j && !sentJ) buzz(10);
    sentX = x; sentJ = j;
    ac.message(AirConsole.SCREEN, { t: 'mjIn', x, j: j ? 1 : 0 });
  }
  // which half the thumb is on: by where it is (so it can slide across), else by what it touched
  function sideAt(x, target) {
    const r = $('mjR').getBoundingClientRect();
    if (r.width > 0) return x >= r.left - 3 ? 1 : -1;
    const el = target && target.closest ? target.closest('[data-dir]') : null;
    return el ? +el.dataset.dir : 0;
  }
  const move = $('mjMove'), jb = $('mjJump');
  move.addEventListener('touchstart', (e) => { e.preventDefault(); const t = e.changedTouches[0]; moveTouch = t.identifier; dir = sideAt(t.clientX, e.target); send(); });
  move.addEventListener('touchmove', (e) => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === moveTouch) { dir = sideAt(t.clientX, e.target); send(); } });
  const moveEnd = (e) => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === moveTouch) { moveTouch = null; dir = 0; send(); } };
  move.addEventListener('touchend', moveEnd); move.addEventListener('touchcancel', moveEnd);
  jb.addEventListener('touchstart', (e) => { e.preventDefault(); jumpTouch = e.changedTouches[0].identifier; jump = true; send(); });
  const jumpEnd = (e) => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === jumpTouch) { jumpTouch = null; jump = false; send(); } };
  jb.addEventListener('touchend', jumpEnd); jb.addEventListener('touchcancel', jumpEnd);
  // mouse, for testing at a desk
  let mouse = null;
  move.addEventListener('mousedown', (e) => { e.preventDefault(); mouse = 'move'; dir = sideAt(e.clientX, e.target); send(); });
  jb.addEventListener('mousedown', (e) => { e.preventDefault(); mouse = 'jump'; jump = true; send(); });
  window.addEventListener('mouseup', () => { if (mouse === 'move') dir = 0; else if (mouse === 'jump') jump = false; else return; mouse = null; send(); });
  const KEY = { ArrowLeft: 'l', a: 'l', A: 'l', ArrowRight: 'r', d: 'r', D: 'r', ArrowUp: 'j', w: 'j', W: 'j', ' ': 'j' };
  document.addEventListener('keydown', (e) => { if (!playing() || !KEY[e.key]) return; e.preventDefault(); keys[KEY[e.key]] = true; send(); });
  document.addEventListener('keyup', (e) => { if (!playing() || !KEY[e.key]) return; keys[KEY[e.key]] = false; send(); });

  $('mjAgain').addEventListener('click', () => ac.message(AirConsole.SCREEN, { t: 'mjAgain' }));

  function reset() { dir = 0; jump = false; moveTouch = jumpTouch = mouse = null; keys = {}; sentX = 0; sentJ = false; ['mjL', 'mjR', 'mjJump'].forEach(k => $(k).classList.remove('on')); }

  registerGame({ key: 'muenzjagd', controller: {
    activate() {
      reset();
      $('mjCoins').textContent = ''; $('mjAgain').style.display = 'none';
      $('mjStatus').textContent = 'Gleich geht es los …';
      $('mjPad').classList.add('off');
      showView('muenzjagd');
    },
    onMessage(d) {
      if (d.t === 'mjState') {
        $('mjPad').style.setProperty('--mj-col', d.color || '#888');
        $('mjCoins').textContent = '🪙 ' + d.coins + ' / ' + d.target;
        $('mjPad').classList.toggle('off', d.phase !== 'play');
        $('mjAgain').style.display = d.phase === 'over' && d.host ? 'block' : 'none';
        if (d.phase === 'count') { reset(); $('mjStatus').textContent = 'Gleich geht es los … schnapp dir die Münze!'; }
        else if (d.phase === 'play') $('mjStatus').textContent = d.of > 1 ? 'Platz ' + d.place + ' von ' + d.of : 'Hol dir die Münze!';
        else $('mjStatus').textContent = d.won ? '🏆 DU gewinnst!' : '🏆 ' + d.winner + ' gewinnt. Du: Platz ' + d.place + '.';
        if (typeof d.host === 'boolean') { myHost = d.host; updateAbort(); }
      } else if (d.t === 'mjFx') {
        if (d.k === 'coin') buzz([30, 40, 60]);
        else if (d.k === 'flat') { buzz(250); $('mjStatus').textContent = '🥾 Platt! Gleich geht es weiter …'; }
        else if (d.k === 'stomp') buzz(40);
      }
    }
  }});
})();
