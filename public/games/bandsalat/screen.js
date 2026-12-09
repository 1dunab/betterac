// ============ Screen-Modul: BANDSALAT ============
// Jedes Handy ist ein Instrument, der Fernseher ist die Anlage. Regeln, Takt und Loops: music.js (läuft in Node),
// Vorlagen-Dateien: vorlagen.js, Klang: synth.js. Diese Datei ist der Kleber: Handy-Protokoll, die Uhr, die Bühne,
// die Vorlagen-Packs aus dem Ordner, Song merken und der Mitschnitt.
registerGame({ key: 'bandsalat', screen: function () {
  const W = 960, H = 600;
  const AHEAD = 0.12;                 // seconds the loops are handed to the synth before they are due
  const EMO = { drums: '🥁', keys: '🎹', bass: '🎸', perc: '🔔', seq: '🎛️' };
  const GRIDS = { '16': 1, '8': 2, aus: 0 }, BACKINGS = { aus: 'off', klick: 'click', beat: 'beat' };
  const GRID_NAMES = { 1: 'Sechzehntel', 2: 'Achtel', 0: 'frei' }, BACK_NAMES = { off: 'aus', click: 'Klick', beat: 'leiser Beat' };
  const REC_MAX_S = 90 * 60;          // the Mitschnitt stops after this long (memory)
  const FONT = (px, w) => (w || 'bold') + ' ' + px + 'px system-ui,sans-serif';
  const mod = (a, n) => ((a % n) + n) % n;
  const now = () => performance.now() / 1000;

  let M = null, V = null, band = null, cfg = {}, started = false;
  let audio = null, synth = null, holds = {};
  let shown = [], toasts = [], hits = {};          // notes on the stage, messages, when each player last played
  let packs = [], songPack = -1, busy = false;     // template packs (index = what the phones name), the pack of the song in the lane

  function grabAudio() {
    if (synth || !window.BandSynth || !sfx.audio) return;
    audio = sfx.audio();
    if (audio) { try { synth = BandSynth.create(audio.ctx, audio.out, band.style.kit, band.style.bass); styleToSynth(); } catch (e) { audio = null; synth = null; } }
  }
  function styleToSynth() { if (synth) synth.setStyle({ kit: band.style.kit, bass: band.style.bass, pump: band.style.pump, hall: band.style.hall, bpm: band.tr.bpm }); }
  const toAudio = (t) => audio.ctx.currentTime + (t - now());

  function play(e) {
    shown.push(e);
    if (!synth) return;
    const at = toAudio(e.t);
    if (e.v) synth.hit(e.v, at, e.vel);
    else if (e.hold) { if (holds[e.hold]) holds[e.hold].off(at); holds[e.hold] = synth.on(e.sound, e.midi, at, e.vel); }
    else synth.note(e.sound, e.midi, at, e.dur || 0.2, e.vel);
  }
  function release(off) {
    if (!off || !holds[off.hold]) return;
    holds[off.hold].off(toAudio(off.t)); delete holds[off.hold];
  }

  const ids = () => band.state.order;
  function sendYou(id) {
    const y = band.you(id, now());
    if (!y) return;
    const song = band.state.song;
    ac.message(id, Object.assign(y, { t: 'bsYou', host: id === hostId(), over: band.state.over, style: band.style.label, styleKey: band.state.styleKey, bpm: band.tr.bpm,
      song: song ? song.name : null, take: takeInfo() }));
  }
  function sendBar(info, id) { const m = Object.assign({ t: 'bsBar' }, info); (id === undefined ? ids() : [id]).forEach(i => ac.message(i, m)); }
  const sendAll = () => ids().forEach(sendYou);
  function hello(id) { sendYou(id); sendBar(band.barInfo(now()), id); }
  function toast(text, color) { toasts.push({ text, color: color || '#fff', until: performance.now() + 2600 }); if (toasts.length > 3) toasts.shift(); }

  function newBand(keep) {
    band = M.create({ style: cfg.stil, grid: GRIDS[cfg.raster], backing: BACKINGS[cfg.begleitung], t: now() });
    shown = []; holds = {}; hits = {};
    (keep || []).forEach(k => { band.join(k.id); band.pick(k.id, k.inst, now()); band.set(k.id, k); });
    styleToSynth();
  }

  // ---------- Vorlagen: the packs in the folder ----------
  // GET /api/bandsalat/vorlagen lists the files; JSON packs and MIDI files are read here. The built-in pack is always there.
  async function loadPacks() {
    const list = [V.BUILTIN];
    try {
      if (!window.fetch) throw 0;
      const r = await fetch('/api/bandsalat/vorlagen');
      const files = r.ok ? ((await r.json()).files || []) : [];
      for (const f of files.slice(0, 200)) {
        try {
          const res = await fetch('/' + f);
          if (!res.ok) continue;
          const pack = /\.midi?$/i.test(f) ? V.parseMidi(new Uint8Array(await res.arrayBuffer()), f) : V.parsePack(await res.text(), f);
          if (pack.errors.length) console.warn('Bandsalat-Vorlagen ' + f + ': ' + pack.errors.slice(0, 5).join(' · '));
          if (pack.items.length) list.push(pack);
        } catch (e) { console.warn('Bandsalat-Vorlagen ' + f + ': ' + (e && e.message)); }
      }
    } catch (e) {}
    // saved songs last, the newest first
    const songs = list.filter(p => p.song).sort((a, b) => b.file.localeCompare(a.file));
    if (started) packs = list.filter(p => !p.song).concat(songs);
  }
  function listFor(k) {
    return packs.map((pk, p) => ({ p, name: pk.name, song: !!pk.song, style: pk.style && M.STYLES[pk.style] ? M.STYLES[pk.style].label : null,
      items: pk.items.map((it, i) => it.kind === k ? [i, it.name, it.spur.bars] : null).filter(Boolean),
      sets: pk.sets.map((s, j) => [j, s.name]) })).filter(x => x.items.length || x.sets.length);
  }
  // a player takes over a part of the song in the lane: the lane stops playing it
  function takeOver(id, p, i) {
    const song = band.state.song;
    if (p !== songPack || !song) return;
    song.spuren.forEach((sp, k) => { if (sp.vi === i && !sp.mute) { band.songMute(k, true); toast('🎛️ ' + shortName(id) + ' übernimmt ' + (sp.name || 'eine Spur')); } });
  }
  function loadOne(id, k, p, i) {
    const pk = packs[p], it = pk && pk.items[i];
    if (!it || it.kind !== k || !band.spurLoad(id, k, it.spur)) return false;
    takeOver(id, p, i);
    return true;
  }
  function styleList() {
    const seen = new Set(), out = [];
    M.BUILTIN.concat(packs.map(p => p.style)).forEach(k => { if (k && M.STYLES[k] && !seen.has(k)) { seen.add(k); out.push([k, M.STYLES[k].label]); } });
    return out;
  }
  function setStyle(key, t) {
    if (!band.setStyle(key, t)) return;
    styleToSynth();
    toast('🎨 ' + band.style.label + ' · ' + band.tr.bpm + ' BPM', '#ffd60a');
    sendAll(); sendBar(band.barInfo(t));
  }

  // ---------- Song merken ----------
  function songName(raw) {
    const d = new Date(), two = (x) => String(x).padStart(2, '0');
    return String(raw || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 40) || 'Song vom ' + d.getDate() + '.' + (d.getMonth() + 1) + '. ' + two(d.getHours()) + ':' + two(d.getMinutes());
  }
  async function songSave(id, raw) {
    if (busy) return;
    const name = songName(raw), file = V.songFile(band.exportSong(), { name, nameOf: (k) => k > 0 ? nameOf(k) : null });
    if (!file.vorlagen.length && !file.song.loops.length) { ac.message(id, { t: 'bsNote', text: 'Es läuft noch nichts, das man merken könnte.' }); return; }
    busy = true;
    let saved = null;
    try {
      const r = await fetch('/api/bandsalat/song', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Screen-Secret': ac._screenSecret || '' }, body: JSON.stringify(file) });
      if (r.ok) saved = (await r.json()).file;
    } catch (e) {}
    busy = false;
    if (!started) return;
    if (saved) {
      const pack = V.parsePack(file, saved);
      packs = packs.filter(p => p.file !== saved).concat([pack]);
      toast('💾 Song „' + name + '“ gemerkt', '#30d158');
      ac.message(id, { t: 'bsNote', text: '💾 „' + name + '“ ist gemerkt. Laden: 📂 Song laden.' });
    } else {
      offerDownload(new Blob([JSON.stringify(file, null, 1)], { type: 'application/json' }), name + '.json');
      toast('💾 Song als Datei am Fernseher gespeichert');
      ac.message(id, { t: 'bsNote', text: 'Der Server konnte den Song nicht merken. Er wurde am Fernseher als Datei gespeichert.' });
    }
  }
  function songLoad(p, t) {
    const pk = packs[p];
    if (!pk || !pk.song) return;
    const song = Object.assign({}, pk.song, { style: pk.style });
    if (!band.songLoad(song, t)) return;
    songPack = p;
    styleToSynth();
    toast('📼 „' + pk.name + '“ läuft', '#ffd60a');
    sendAll(); sendBar(band.barInfo(t));
  }

  // ---------- Mitschnitt: what comes out of the speakers, recorded from the start ----------
  const take = { mr: null, chunks: [], type: '', t0: 0, name: '', url: null, saving: false, played: false, savedAt: 0 };
  function recStart() {
    if (take.mr || !synth || !synth.out || !window.MediaRecorder || !audio.ctx.createMediaStreamDestination) return;
    try {
      const dest = audio.ctx.createMediaStreamDestination();
      synth.out.connect(dest);
      const ok = (x) => { try { return MediaRecorder.isTypeSupported(x); } catch (e) { return false; } };
      const type = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'].find(ok) || '';
      const mr = new MediaRecorder(dest.stream, type ? { mimeType: type, audioBitsPerSecond: 160000 } : undefined);
      take.type = mr.mimeType || type || 'audio/webm';
      take.chunks = []; take.t0 = Date.now(); take.url = null; take.played = false;
      const d = new Date(), two = (x) => String(x).padStart(2, '0');
      take.name = 'bandsalat-' + d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + '-' + two(d.getHours()) + two(d.getMinutes());
      mr.ondataavailable = (e) => { if (e.data && e.data.size) take.chunks.push(e.data); };
      mr.start(1000);
      take.mr = mr;
    } catch (e) { take.mr = null; }
  }
  const takeSec = () => take.mr ? Math.round((Date.now() - take.t0) / 1000) : 0;
  function takeInfo() { return take.mr ? { on: take.mr.state === 'recording', sec: takeSec(), url: take.url, saving: take.saving } : null; }
  function offerDownload(blob, name) {
    try { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); } catch (e) {}
  }
  async function recSave(quiet) {
    if (!take.mr || take.saving || !take.chunks.length) return;
    take.saving = true;
    if (!quiet) sendAll();
    try { if (take.mr.state === 'recording') take.mr.requestData(); } catch (e) {}
    await new Promise(r => setTimeout(r, 400));
    const blob = new Blob(take.chunks, { type: take.type }), ext = /mp4/.test(take.type) ? 'm4a' : /ogg/.test(take.type) ? 'ogg' : 'webm';
    let url = null;
    try {
      const r = await fetch('/api/bandsalat/mitschnitt?name=' + encodeURIComponent(take.name) + '&ext=' + ext,
        { method: 'POST', headers: { 'Content-Type': take.type.split(';')[0], 'X-Screen-Secret': ac._screenSecret || '' }, body: blob });
      if (r.ok) url = (await r.json()).url;
    } catch (e) {}
    take.saving = false; take.savedAt = Date.now();
    if (url) { take.url = url; toast('💾 Mitschnitt gespeichert (' + Math.round(blob.size / 1e5) / 10 + ' MB)', '#30d158'); }
    else { offerDownload(blob, take.name + '.' + ext); toast('💾 Mitschnitt am Fernseher heruntergeladen'); }
    if (started) sendAll();
  }

  // ---------- Bühne ----------
  function drawHeader(c, s) {
    const col = mod(s, 16), beat = Math.floor(col / 4), ci = band.chordAt(s), chords = band.style.chords, n = chords.length;
    c.textBaseline = 'middle'; c.textAlign = 'left';
    c.fillStyle = '#fff'; c.font = FONT(26); c.fillText('🎶 Bandsalat', 18, 34);
    c.fillStyle = 'rgba(255,255,255,.65)'; c.font = FONT(16, 'normal');
    c.fillText(band.style.label + ' · ' + band.tr.bpm + ' BPM', 20, 66);
    // the chords of the round, the current one lit and filling up
    const gap = n > 4 ? 6 : 8, bw = n > 4 ? Math.floor((540 - (n - 1) * gap) / n) : 100, x0 = (W - n * bw - (n - 1) * gap) / 2;
    c.textAlign = 'center';
    chords.forEach((ch, i) => {
      const x = x0 + i * (bw + gap), cur = i === ci && !band.state.over;
      rr(c, x, 18, bw, 56, 12); c.fillStyle = cur ? '#ffd60a' : 'rgba(255,255,255,.08)'; c.fill();
      if (cur) { c.save(); rr(c, x, 18, bw, 56, 12); c.clip(); c.fillStyle = 'rgba(0,0,0,.16)'; c.fillRect(x, 18, bw * col / 16, 56); c.restore(); }
      c.fillStyle = cur ? '#10141a' : 'rgba(255,255,255,.8)'; c.font = FONT(n > 4 ? 22 : 28); c.fillText(ch.name, x + bw / 2, 47);
    });
    for (let i = 0; i < 4; i++) {
      const on = i === beat && !band.state.over, r = on ? 14 - (col % 4) : 9;
      c.beginPath(); c.arc(790 + i * 42, 46, r, 0, Math.PI * 2);
      c.fillStyle = on ? (i === 0 ? '#ff9f0a' : '#fff') : 'rgba(255,255,255,.18)'; c.fill();
    }
    if (take.mr && take.mr.state === 'recording') {
      const sec = takeSec();
      c.textAlign = 'right'; c.font = FONT(14); c.fillStyle = Math.floor(s / 8) % 2 ? '#ff453a' : 'rgba(255,69,58,.6)';
      c.fillText('⏺ Mitschnitt ' + Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'), W - 18, 80);
    }
  }

  function drawLanes(c, s, t) {
    const song = band.state.song, list = (song ? [M.SONG] : []).concat(ids());
    const top = 100, area = H - 46 - top, lh = Math.min(86, area / Math.max(1, list.length)), h = lh - 6;
    const gx = 214, cw = (W - 20 - gx) / 16, col = mod(s, 16), nh = Math.max(4, Math.min(10, h / 5));
    c.textBaseline = 'middle';
    list.forEach((id, i) => {
      const y = top + i * lh, isSong = id === M.SONG, p = isSong ? null : band.state.players[id];
      const color = isSong ? '#ffd60a' : (players[id] && players[id].color) || '#fff';
      const lit = Math.max(0, 1 - (t - (hits[id] || -9)) / 0.25);
      rr(c, 10, y, W - 20, h, 10); c.fillStyle = 'rgba(255,255,255,' + (0.045 + 0.06 * lit) + ')'; c.fill();
      c.fillStyle = 'rgba(255,255,255,.035)';
      c.fillRect(gx, y, 4 * cw, h); c.fillRect(gx + 8 * cw, y, 4 * cw, h);
      c.fillStyle = color; rr(c, 10, y, 7, h, 3); c.fill();
      c.textAlign = 'left'; c.fillStyle = '#fff';
      const label = isSong ? song.name : shortName(id);
      fitFont(c, label, isSong ? 140 : 96, Math.min(20, h * 0.5)); c.fillText(label, 26, y + h / 2);
      if (isSong) {
        const on = song.spuren.filter(sp => !sp.mute).length;
        c.font = FONT(Math.min(14, h * 0.4)); c.fillStyle = 'rgba(255,255,255,.7)'; c.fillText('📼 ' + on, 172, y + h / 2);
      } else {
        c.font = FONT(Math.min(26, h * 0.6)); c.fillText(EMO[p.inst] || '🤔', 128, y + h / 2);
        const nl = band.loopsOf(id).length;
        c.font = FONT(Math.min(14, h * 0.4));
        if (p.rec) { c.fillStyle = p.rec.on || Math.floor(t * 4) % 2 ? '#ff453a' : 'rgba(255,69,58,.35)'; c.fillText(p.rec.on ? '⏺ REC' : '⏺ gleich', 164, y + h / 2); }
        else if (nl) { c.fillStyle = 'rgba(255,255,255,.7)'; c.fillText('🔁' + nl, 168, y + h / 2); }
        if (!p.inst && !nl && !shown.some(n => n.owner === id)) {
          c.fillStyle = 'rgba(255,255,255,.4)'; c.font = FONT(Math.min(15, h * 0.4), 'normal'); c.fillText('sucht sich am Handy ein Instrument aus…', gx + 12, y + h / 2);
        }
      }
    });
    // what sounded during the last bar: a note stays for one round and fades
    for (const n of shown) {
      const i = list.indexOf(n.owner), age = s - n.step;
      if (i < 0 || age < 0) continue;
      const y = top + i * lh, fresh = age < 0.7, x = gx + mod(n.step, 16) * cw;
      c.globalAlpha = fresh ? 1 : Math.max(0.12, 0.7 - 0.55 * age / 16);
      c.fillStyle = fresh ? '#fff' : n.owner === M.SONG ? '#ffd60a' : (players[n.owner] && players[n.owner].color) || '#fff';
      rr(c, x + 2, y + 4 + (1 - n.h) * (h - 8 - nh), Math.max(6, cw - 4), nh, 3); c.fill();
    }
    c.globalAlpha = 1;
    if (!band.state.over) { c.fillStyle = 'rgba(255,255,255,.55)'; c.fillRect(gx + col * cw - 1, top - 4, 2, list.length * lh + 2); }
  }

  function drawOver(c) {
    c.fillStyle = 'rgba(8,6,16,.82)'; c.fillRect(0, 0, W, H);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = '#ffd60a'; c.font = FONT(60); c.fillText('🎬 Das war\'s!', W / 2, 120);
    c.fillStyle = 'rgba(255,255,255,.75)'; c.font = FONT(22, 'normal');
    c.fillText(band.style.label + ' · ' + (band.state.bar + 1) + ' Takte', W / 2, 176);
    const rows = ids().map(id => band.state.players[id]).sort((a, b) => b.notes - a.notes).slice(0, 8);
    c.font = FONT(24);
    rows.forEach((p, i) => {
      c.fillStyle = (players[p.id] && players[p.id].color) || '#fff';
      c.fillText((EMO[p.inst] || '🎵') + ' ' + shortName(p.id) + ' · ' + p.notes + (p.notes === 1 ? ' Ton' : ' Töne'), W / 2, 236 + i * 36);
    });
    c.fillStyle = 'rgba(255,255,255,.6)'; c.font = FONT(17, 'normal');
    c.fillText(take.url ? '💾 Der Mitschnitt liegt auf den Handys zum Herunterladen' : take.saving ? '💾 Mitschnitt wird gespeichert…' : '⭐ Host kann am Handy eine Zugabe starten', W / 2, H - 50);
  }

  function draw(t) {
    const c = ctx, s = band.stepOf(t), kick = 1 - (mod(s, 4)) / 4;
    c.fillStyle = '#12101c'; c.fillRect(0, 0, W, H);
    const g = c.createRadialGradient(W / 2, 40, 20, W / 2, 40, 620);
    g.addColorStop(0, 'rgba(150,110,255,' + (band.state.over ? 0.1 : 0.1 + 0.12 * kick * kick) + ')'); g.addColorStop(1, 'rgba(150,110,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    shown = shown.filter(n => s - n.step < 16);
    drawHeader(c, s);
    drawLanes(c, s, t);

    c.textBaseline = 'middle'; c.font = FONT(13, 'normal'); c.fillStyle = 'rgba(255,255,255,.55)';
    c.textAlign = 'left'; c.fillText('Raster: ' + GRID_NAMES[band.state.grid] + ' · Begleitung: ' + BACK_NAMES[band.state.backing], 14, H - 14);
    c.textAlign = 'right'; c.fillText('Host am Handy: Tempo, 🎨 Stil, 💾 Song merken, 🧹 alles aus, 🎬 Finale', W - 14, H - 14);

    const ms = performance.now();
    toasts = toasts.filter(x => x.until > ms);
    c.textAlign = 'center'; c.font = FONT(22);
    toasts.forEach((x, i) => { c.globalAlpha = clamp((x.until - ms) / 400, 0, 1); c.fillStyle = 'rgba(10,8,20,.8)'; rr(c, W / 2 - 260, H - 96 - i * 40, 520, 34, 17); c.fill(); c.fillStyle = x.color; c.fillText(x.text, W / 2, H - 79 - i * 40); });
    c.globalAlpha = 1;

    if (band.state.over && t >= band.state.overT + 1.2) drawOver(c);
    // without a click on this page the browser keeps the sound locked: say so, or the game seems broken
    const quiet = band.state.over ? null : !synth ? '🔇 Kein Ton: einmal auf diese Seite klicken oder eine Taste drücken' : (sfx.muted ? '🔇 Der Ton ist stumm: 🔊 oben anklicken' : null);
    if (quiet) {
      c.textAlign = 'center'; c.font = FONT(24);
      rr(c, W / 2 - 400, H - 100, 800, 60, 20); c.fillStyle = Math.floor(t * 2) % 2 ? '#ff453a' : '#c2281f'; c.fill();
      c.fillStyle = '#fff'; c.fillText(quiet, W / 2, H - 70);
    }
  }

  // ---------- phone messages ----------
  // the Baukasten: k is one of beat, bass, akk, mel
  function onSpur(id, d, t) {
    const k = d.k;
    if (d.t === 'bsCell') { if (!band.cell(id, k, d.r, d.s, d.on)) return false; }   // the answer shows the phone where a longer note got cut
    else if (d.t === 'bsSpurClear') band.spurClear(id, k);
    else if (d.t === 'bsBars') band.spurBars(id, k, d.n | 0);
    else if (d.t === 'bsSound') band.spurSound(id, k, d.s);
    else if (d.t === 'bsHold') band.spurHold(id, k, !!d.on);
    else if (d.t === 'bsOct') band.spurOct(id, k, d.d);
    else if (d.t === 'bsMode') band.spurMode(id, k, d.m);
    else if (d.t === 'bsVorlagen') { ac.message(id, { t: 'bsList', k, packs: listFor(k) }); return false; }
    else if (d.t === 'bsLoad') { if (!loadOne(id, k, d.p | 0, d.i | 0)) return false; }
    else if (d.t === 'bsLoadSet') {
      const pk = packs[d.p | 0], set = pk && pk.sets[d.j | 0];
      if (!set) return false;
      for (const kind in set.parts) loadOne(id, kind, d.p | 0, set.parts[kind]);
    } else return null;
    return true;
  }
  function onHost(id, d, t) {
    if (d.t === 'bsTempo') { band.tempo(d.d > 0 ? 4 : -4, t); styleToSynth(); sendAll(); sendBar(band.barInfo(t)); }
    else if (d.t === 'bsClear') { band.clear(); songPack = -1; toast('🧹 Alle Loops und Muster sind aus'); sendAll(); }
    else if (d.t === 'bsFinale') { band.finale(t); toast('🎬 Letzter Takt!', '#ffd60a'); }
    else if (d.t === 'bsStyles') ac.message(id, { t: 'bsStyleList', list: styleList(), cur: band.state.styleKey });
    else if (d.t === 'bsStyle') setStyle(String(d.key), t);
    else if (d.t === 'bsSongs') ac.message(id, { t: 'bsSongList', list: packs.map((pk, p) => pk.song ? [p, pk.name] : null).filter(Boolean) });
    else if (d.t === 'bsSongLoad') songLoad(d.p | 0, t);
    else if (d.t === 'bsSongOff') { band.songOff(); songPack = -1; toast('📼 Song ist aus'); sendAll(); }
    else if (d.t === 'bsSave') songSave(id, d.name);
    else if (d.t === 'bsTake') recSave();
  }

  return {
    acceptsJoin: true,          // who comes later picks an instrument and plays along
    start(idList, config) {
      M = window.BandMusic; V = window.BandVorlagen;
      if (!M || !V) { endToLobby('Bandsalat konnte nicht geladen werden 😢'); return; }
      cfg = config || {};
      packs = [V.BUILTIN]; songPack = -1;
      newBand();
      idList.forEach(id => band.join(id));
      started = true; toasts = [];
      sendAll(); sendBar(band.barInfo(now()));
      loadPacks();
    },
    stop() {
      if (synth) synth.allOff();
      // a jam that was played is not lost when the host aborts: the Mitschnitt goes to the folder first
      const mr = take.mr, end = () => { try { if (mr && mr.state !== 'inactive') mr.stop(); } catch (e) {} };
      if (mr && take.played && !take.url && takeSec() > 20) recSave(true).then(end); else end();
      take.mr = null;
      started = false; holds = {};
    },
    onConnect(id) { if (started) band.join(id); },         // the phone says hello as soon as it is in the game
    onDisconnect(id) {
      if (!started || !band.state.players[id]) return;
      band.leave(id, now()).forEach(release);
      if (!ids().length) { endToLobby('Die Band ist nach Hause gegangen.'); return; }
      sendAll();                                            // the host may have changed
    },
    canResume(id) { return started && !!band.state.players[id]; },
    onReconnect(id) { hello(id); },
    onMessage(id, d) {
      if (!d || !started || !band.state.players[id]) return;
      const t = now(), host = id === hostId();
      if (d.t === 'bsHello') hello(id);
      else if (d.t === 'bsOn') { const n = band.noteOn(id, d.n, t); if (n.length) { hits[id] = t; take.played = true; } n.forEach(play); }
      else if (d.t === 'bsOff') release(band.noteOff(id, d.n | 0, t));
      else if (d.t === 'bsPick') { band.pick(id, d.inst === null ? null : String(d.inst), t).forEach(release); sendYou(id); }
      else if (d.t === 'bsSet') band.set(id, d);
      else if (d.t === 'bsRec') { band.rec(id, t); sendYou(id); }
      else if (d.t === 'bsDel') { band.del(id, d.id | 0); sendYou(id); }
      else if (/^bs(Cell|SpurClear|Bars|Sound|Hold|Oct|Mode|Vorlagen|Load|LoadSet)$/.test(d.t)) { take.played = true; if (onSpur(id, d, t)) sendYou(id); }
      else if (!host) return;
      else if (d.t === 'bsAgain' && band.state.over) {
        // the encore keeps instruments, the Baukasten tracks and the song in the lane
        const keep = ids().map(k => { const p = band.state.players[k]; return { id: k, inst: p.inst, sound: p.sound, oct: p.oct, len: p.len, spuren: p.spuren }; });
        const style = band.state.styleKey, bpm = band.tr.bpm, song = band.state.song;
        newBand(keep);
        if (style !== band.state.styleKey) band.setStyle(style, now());
        band.setBpm(bpm, now());
        keep.forEach(k => M.KINDS.forEach(kind => band.spurLoad(k.id, kind, k.spuren[kind])));
        if (song) band.songLoad({ name: song.name, spuren: song.spuren.filter(sp => !sp.mute) }, now());
        styleToSynth();
        toast('🎶 Zugabe!', '#30d158');
        sendAll(); sendBar(band.barInfo(now()));
      }
      else if (!band.state.over || d.t === 'bsTake' || d.t === 'bsSave') onHost(id, d, t);
    },
    render() {
      if (!started) return;
      const t = now();
      grabAudio();
      if (synth && !take.mr) recStart();             // also for the next game on this page
      const out = band.advance(t, AHEAD);
      out.notes.forEach(play);
      out.bars.forEach(b => sendBar(b));
      if (out.finale) {
        const at = band.state.overT;
        Object.keys(holds).forEach(k => release({ hold: k, t: at }));
        if (synth) synth.applause(toAudio(at + 0.9), 3.6);
        if (take.mr) setTimeout(() => { if (started && band.state.over) recSave(); }, Math.max(0, (at - t) * 1000) + 5500);
      }
      if (take.mr && takeSec() > REC_MAX_S && take.mr.state === 'recording') { const mr = take.mr; recSave().then(() => { try { mr.stop(); } catch (e) {} }); }
      out.changed.forEach(sendYou);
      draw(t);
    },
    _debug() { return { band, state: band && band.state, synth, shown, holds, packs, take }; }
  };
}});
