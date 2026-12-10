// ===== Bandsalat templates: packs from files (JSON or MIDI) → ready-made tracks for the Baukasten =====
// The file format is described for people in public/games/bandsalat/vorlagen/LIESMICH.md. No DOM, runs in Node.
// BandVorlagen.parsePack(json, file) → { name, file, style, items: [{ name, kind, spur }], sets, song, errors }
// BandVorlagen.parseMidi(bytes, file) → the same, one template per MIDI track
// BandVorlagen.songFile(band.exportSong(), …) → a pack object with a song in it (what 💾 Song merken writes)
(function (root) {
  const M = root.BandMusic || (typeof require === 'function' ? require('./music.js') : null);
  const SPB = M.SPB;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const mod = (a, n) => ((a % n) + n) % n;
  const MAX_ITEMS = 200, MAX_SETS = 40;

  const KIND_OF = { beat: 'beat', schlagzeug: 'beat', drums: 'beat', bass: 'bass', akkorde: 'akk', akk: 'akk', harmonie: 'akk', chords: 'akk',
    melodie: 'mel', mel: 'mel', lead: 'mel', melody: 'mel' };
  const FILE_KIND = { beat: 'beat', bass: 'bass', akk: 'akkorde', mel: 'melodie' };
  const KIND_LABEL = { beat: 'Beat', bass: 'Bass', akk: 'Akkorde', mel: 'Melodie' };
  const MODE_OF = { akkord: 'role', akkorde: 'role', akkordtoene: 'role', role: 'role', leiter: 'scale', tonleiter: 'scale', scale: 'scale',
    chromatisch: 'chroma', chroma: 'chroma', halbton: 'chroma', halbtoene: 'chroma', 'halbtöne': 'chroma' };
  const MODE_OUT = { role: 'akkord', scale: 'leiter', chroma: 'chromatisch' };
  const SCALE_OF = { moll: 'moll', natuerlich: 'moll', 'natürlich': 'moll', aeolisch: 'moll', harmonisch: 'harmonisch', 'harmonisch-moll': 'harmonisch',
    dorisch: 'dorisch', phrygisch: 'phrygisch', dur: 'dur', ionisch: 'dur', mixolydisch: 'mixolydisch' };
  const ROW_OF = {
    drum: { kick: 'kick', bd: 'kick', bassdrum: 'kick', snare: 'snare', sd: 'snare', clap: 'clap', cp: 'clap', klatschen: 'clap',
      hat: 'hat', hh: 'hat', hihat: 'hat', 'hi-hat': 'hat', openhat: 'openhat', oh: 'openhat', crash: 'crash', becken: 'crash' },
    role: { grund: 'grund', root: 'grund', '1': 'grund', terz: 'terz', third: 'terz', '3': 'terz', quinte: 'quinte', fifth: 'quinte', '5': 'quinte',
      wuerze: 'wuerze', 'würze': 'wuerze', sept: 'wuerze', septime: 'wuerze', '7': 'wuerze', okt: 'okt', oktave: 'okt', octave: 'okt', '8': 'okt' }
  };
  const KITS = ['soft', 'tight', 'hard', 'trance', 'dnb'], BASSES = ['round', 'pluck', 'acid', 'sub'];
  const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9äöüß]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'x';

  // ---- notes and keys: "a-moll", "F#-dur", "Am", "Bb" (H is B, as in German) ----
  const PC = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, h: 11, b: 11 };
  function notePc(letter, acc) { return mod(PC[letter.toLowerCase()] + (acc === '#' || acc === '♯' ? 1 : acc === 'b' || acc === '♭' ? -1 : 0), 12); }
  function parseKey(s) {
    const m = /^\s*([A-Ha-h])([#♯b♭]?)\s*-?\s*(moll|dur|minor|major|m)?\s*$/i.exec(String(s || ''));
    if (!m) return null;
    const minor = m[3] ? /^(moll|minor|m)$/i.test(m[3]) : m[1] === m[1].toLowerCase();
    return { pc: notePc(m[1], m[2]), minor };
  }
  // "Am", "F", "C#m7" (extras ignored), "Hdim" / "B°" (diminished), "Bm7b5" / "Bø" (half-diminished), "Caug" / "C+" (augmented)
  function parseChord(s, keyPc) {
    const m = /^\s*([A-Ha-h])([#♯b♭]?)(.*)$/.exec(String(s || ''));
    if (!m) return null;
    const rest = m[3].trim(), half = /^(m7b5|m7♭5|ø)/i.test(rest), dim = half || /^(dim|°)/i.test(rest), aug = !dim && /^(aug|\+)/i.test(rest);
    return { name: String(s).trim().slice(0, 8), root: mod(notePc(m[1], m[2]) - keyPc, 12), minor: !dim && !aug && /^m(?!aj)/.test(rest), dim, half, aug };
  }
  const chordSuffix = (c) => c.half ? 'm7b5' : c.dim ? 'dim' : c.aug ? 'aug' : c.minor ? 'm' : '';
  const keyName = (pc, minor) => M.noteName(pc, pc, minor) + (minor ? '-moll' : '-dur');
  // a "stil" object from a file → a style registered with music.js; returns its key, or null with a reason in errs
  function parseStyle(d, key, errs) {
    const k = parseKey(d.tonart || 'a-moll');
    if (!k) { errs.push('Stil: unbekannte Tonart „' + d.tonart + '“'); return null; }
    const chords = (Array.isArray(d.akkorde) ? d.akkorde : []).slice(0, M.MAX_CHORDS).map(c => parseChord(c, k.pc));
    if (!chords.length || chords.some(c => !c)) { errs.push('Stil: die Akkorde sind nicht lesbar (z. B. ["Am","F","C","G"])'); return null; }
    let scale7 = null;
    if (d.tonleiter !== undefined) {
      const sc = SCALE_OF[String(d.tonleiter).toLowerCase().trim()];
      if (sc) scale7 = M.SCALES7[sc]; else errs.push('Stil: unbekannte Tonleiter „' + d.tonleiter + '“ (moll, harmonisch, dorisch, phrygisch, dur, mixolydisch)');
    }
    M.addStyle(key, { label: d.name || key, bpm: d.tempo, pc: k.pc, minor: k.minor, chords, scale7,
      kit: KITS.includes(d.kit) ? d.kit : 'tight', bass: BASSES.includes(d.bass) ? d.bass : 'round', swing: d.swing, pump: d.pumpen, hall: d.hall });
    return key;
  }
  // a style → the "stil" of a file (built-in styles by name)
  function styleOut(key) {
    const s = M.STYLES[key];
    if (!s) return undefined;
    if (M.BUILTIN.includes(key)) return key;
    const pc = mod(s.key, 12), minor = s.scale === M.MINOR, out = { name: s.label, tempo: s.bpm, tonart: keyName(pc, minor) };
    const sc = Object.keys(M.SCALES7).find(k => M.SCALES7[k].join() === s.scale7.join());
    if (sc && sc !== (minor ? 'moll' : 'dur')) out.tonleiter = sc;
    return Object.assign(out, { akkorde: s.chords.map(c => M.noteName(pc + c.root, pc, minor) + chordSuffix(c)),
      kit: s.kit, bass: s.bass, swing: s.swing, pumpen: s.pump, hall: s.hall });
  }

  // ---- one row of steps: x note, X accent, = longer, . rest; spaces and | are skipped ----
  function parseSteps(str) {
    const notes = [];
    let n = 0, cur = null, bad = null;
    for (const c of String(str)) {
      if (c === ' ' || c === '|') continue;
      if (c === 'x' || c === 'X' || c === 'o') { cur = { s: n, len: 1, acc: c === 'X' }; notes.push(cur); }
      else if (c === '=' || c === '-') { if (cur && cur.s + cur.len === n) cur.len++; else bad = bad || '„' + c + '“ ohne Ton davor'; }
      else if (c === '.' || c === '_') cur = null;
      else { bad = bad || 'unbekanntes Zeichen „' + c + '“'; cur = null; }
      n++;
    }
    return { notes, n, bad };
  }
  function rowIndex(mode, rows, name) {
    const k = String(name).toLowerCase().trim();
    if (mode === 'drum') return M.BEAT_ROWS.indexOf(ROW_OF.drum[k]);
    if (mode === 'role') return M.ROLE_ROWS.indexOf(ROW_OF.role[k]);
    const d = /^\d+$/.test(k) ? +k : -1;
    if (mode === 'chroma') return d >= 0 && d < rows ? rows - 1 - d : -1;      // 0 is the key note
    return d >= 1 && d <= rows ? rows - d : -1;                                 // 1 is the key note
  }
  // a template from a file → a track. Throws with a German reason if it cannot be read at all
  function toSpur(t) {
    if (!t || typeof t !== 'object') throw new Error('keine Vorlage');
    const kind = KIND_OF[String(t.spur || '').toLowerCase()];
    if (!kind) throw new Error('„spur“ muss beat, bass, akkorde oder melodie sein');
    const mode = kind === 'beat' ? 'drum' : (MODE_OF[String(t.modus || '').toLowerCase()] || M.SPUR_MODE[kind]);
    const z = t.zeilen && typeof t.zeilen === 'object' ? t.zeilen : null;
    if (!z) throw new Error('„zeilen“ fehlt');
    const warn = [], parsed = [];
    let rows = mode === 'scale' ? 8 : mode === 'chroma' ? 13 : 0, longest = 0;
    if (mode === 'scale') for (const name in z) if (/^\d+$/.test(name) && +name > 8) rows = 15;
    if (mode === 'chroma') for (const name in z) if (/^\d+$/.test(name) && +name > 12) rows = 25;
    for (const name in z) {
      const p = parseSteps(z[name]), r = rowIndex(mode, rows || 99, name);
      if (p.bad) warn.push('Zeile „' + name + '“: ' + p.bad);
      if (r < 0) { warn.push('unbekannte Zeile „' + name + '“'); continue; }
      if (p.n) { parsed.push([r, p]); longest = Math.max(longest, p.n); }
    }
    let bars = [1, 2, 4, 8].includes(+t.takte) ? +t.takte : [1, 2, 4, 8].find(b => b * SPB >= longest) || 8;
    const sp = M.newSpur(kind, { mode, rows, bars, sound: t.klang, hold: t.halten === true, oct: t.oktave, vel: t.lautstaerke, name: t.name });
    const W = SPB * bars;
    for (const [r, p] of parsed) {
      if (W % p.n && p.n < W) warn.push('eine Zeile mit ' + p.n + ' Schritten passt nicht glatt in ' + bars + (bars > 1 ? ' Takte' : ' Takt'));
      for (let rep = 0; rep * p.n < W; rep++) for (const x of p.notes) { const s = rep * p.n + x.s; if (s < W) M.setNote(sp, r, s, x.len, x.acc); }
    }
    sp.warn = warn;
    return sp;
  }
  // a track → a template for a file
  function fromSpur(sp, name) {
    const t = { name: name || sp.name || KIND_LABEL[sp.kind], spur: FILE_KIND[sp.kind] };
    if (sp.kind !== 'beat') {
      t.modus = MODE_OUT[sp.mode]; t.klang = sp.sound;
      if (sp.oct) t.oktave = sp.oct;
      if (sp.hold) t.halten = true;
    }
    if (sp.vel !== 1) t.lautstaerke = Math.round(sp.vel * 100) / 100;
    t.takte = sp.bars; t.zeilen = {};
    const W = SPB * sp.bars;
    for (let r = 0; r < sp.rows; r++) {
      const ch = new Array(W).fill('.');
      let any = false;
      for (let s = 0; s < W; s++) {
        const l = sp.cells[r * W + s];
        if (!l) continue;
        any = true; ch[s] = sp.acc && sp.acc[r * W + s] ? 'X' : 'x';
        for (let k = 1; k < l && s + k < W; k++) ch[s + k] = '=';
      }
      if (!any) continue;
      const row = sp.mode === 'drum' ? M.BEAT_ROWS[r] : sp.mode === 'role' ? M.ROLE_ROWS[r] : String(sp.rows - r - (sp.mode === 'chroma' ? 1 : 0));
      let str = '';
      for (let b = 0; b < sp.bars; b++) str += (b ? '|' : '') + ch.slice(b * SPB, b * SPB + SPB).join('');
      t.zeilen[row] = str;
    }
    return t;
  }

  // ---- a pack ----
  function parsePack(data, file) {
    const pack = { name: '', file: file || '', style: null, items: [], sets: [], song: null, errors: [] };
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch (e) { pack.errors.push('kein gültiges JSON: ' + e.message); return pack; } }
    if (!data || typeof data !== 'object' || Array.isArray(data)) { pack.errors.push('kein Pack (ein JSON-Objekt mit "vorlagen")'); return pack; }
    pack.name = String(data.name || String(file || 'Pack').split('/').pop().replace(/\.json$/i, '')).slice(0, 60);
    if (typeof data.stil === 'string') { if (M.BUILTIN.includes(data.stil)) pack.style = data.stil; else pack.errors.push('unbekannter Stil „' + data.stil + '“'); }
    else if (data.stil && typeof data.stil === 'object') pack.style = parseStyle(data.stil, 'pack:' + slug(file || pack.name), pack.errors);
    (Array.isArray(data.vorlagen) ? data.vorlagen : []).slice(0, MAX_ITEMS).forEach((t, i) => {
      try {
        const sp = toSpur(t);
        if (!sp.name) sp.name = 'Vorlage ' + (i + 1);
        sp.warn.forEach(w => pack.errors.push(sp.name + ': ' + w));
        delete sp.warn;
        pack.items.push({ name: sp.name, kind: sp.kind, spur: sp });
      } catch (e) { pack.errors.push('Vorlage ' + (i + 1) + (t && t.name ? ' („' + t.name + '“)' : '') + ': ' + e.message); }
    });
    (Array.isArray(data.sets) ? data.sets : []).slice(0, MAX_SETS).forEach((s, i) => {
      if (!s || typeof s !== 'object') return;
      const set = { name: String(s.name || 'Set ' + (i + 1)).slice(0, 40), parts: {} };
      for (const key in s) {
        const kind = KIND_OF[key.toLowerCase()];
        if (!kind) continue;
        const at = pack.items.findIndex(it => it.kind === kind && it.name === s[key]);
        if (at >= 0) set.parts[kind] = at; else pack.errors.push('Set „' + set.name + '“: keine ' + KIND_LABEL[kind] + '-Vorlage „' + s[key] + '“');
      }
      if (Object.keys(set.parts).length) pack.sets.push(set);
    });
    if (data.song && typeof data.song === 'object') pack.song = parseSong(data.song, pack);
    return pack;
  }
  // the song part of a saved song: which templates play (and whose they were), the loops, tempo, grid, backing
  function parseSong(d, pack) {
    const spuren = (Array.isArray(d.spuren) ? d.spuren : []).map(x => {
      const it = x && pack.items[x.vorlage | 0];
      return it ? Object.assign({}, it.spur, { cells: it.spur.cells.slice(), acc: it.spur.acc ? it.spur.acc.slice() : null, wer: x.wer ? String(x.wer).slice(0, 30) : null, vi: x.vorlage | 0 }) : null;
    }).filter(Boolean);
    const loops = (Array.isArray(d.loops) ? d.loops : []).map(l => l && Array.isArray(l.noten) ? {
      inst: String(l.instrument || ''), sound: l.klang, bars: +l.takte, wer: l.wer ? String(l.wer).slice(0, 30) : null,
      events: l.noten.filter(Array.isArray).map(([pos, n, oct, dur]) => ({ pos: +pos || 0, n: n | 0, oct: oct | 0, dur: +dur || 0 })) } : null).filter(Boolean);
    return { name: pack.name, style: pack.style, bpm: +d.tempo || null, grid: { '16': 1, '8': 2, aus: 0 }[d.raster], backing: { aus: 'off', klick: 'click', beat: 'beat' }[d.begleitung], spuren, loops };
  }
  // band.exportSong() → the object 💾 Song merken writes. nameOf(owner) gives a player's name (owner -1: the loaded song's)
  function songFile(ex, o) {
    o = o || {};
    const nameOf = o.nameOf || (() => null);
    const file = { bandsalat: 1, name: String(o.name || 'Song').slice(0, 60), gespeichert: o.date || new Date().toISOString(), stil: styleOut(ex.style), vorlagen: [], song: {} };
    const spuren = [];
    ex.parts.forEach(p => {
      const wer = p.owner === M.SONG ? p.wer : nameOf(p.owner);
      const label = (wer ? wer + ' · ' : '') + (p.spur.name || KIND_LABEL[p.spur.kind]);
      spuren.push({ vorlage: file.vorlagen.length, wer: wer || undefined });
      file.vorlagen.push(fromSpur(p.spur, label.slice(0, 40)));
    });
    const r2 = (x) => Math.round(x * 100) / 100;
    file.song = { tempo: ex.bpm, raster: { 1: '16', 2: '8', 0: 'aus' }[ex.grid], begleitung: { off: 'aus', click: 'klick', beat: 'beat' }[ex.backing], spuren,
      loops: ex.loops.map(l => ({ wer: (l.owner === M.SONG ? l.wer : nameOf(l.owner)) || undefined, instrument: l.inst, klang: l.sound, takte: l.bars,
        noten: l.events.map(e => [r2(e.pos), e.n, e.oct, r2(e.dur || 0)]) })) };
    return file;
  }

  // ---- MIDI: one template per track (and channel); drums on channel 10 become beats ----
  const GM_DRUM = { 35: 'kick', 36: 'kick', 37: 'snare', 38: 'snare', 40: 'snare', 39: 'clap', 42: 'hat', 44: 'hat', 51: 'hat', 53: 'hat', 59: 'hat',
    46: 'openhat', 49: 'crash', 52: 'crash', 55: 'crash', 57: 'crash' };
  const KK_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  const KK_MINOR = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
  function readMidi(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const str = (p, n) => String.fromCharCode(...b.subarray(p, p + n));
    const u32 = (p) => ((b[p] << 24) >>> 0) + (b[p + 1] << 16) + (b[p + 2] << 8) + b[p + 3], u16 = (p) => (b[p] << 8) | b[p + 1];
    if (b.length < 14 || str(0, 4) !== 'MThd') throw new Error('keine MIDI-Datei');
    const format = u16(8), ntr = u16(10), div = u16(12);
    if (div & 0x8000) throw new Error('MIDI mit SMPTE-Zeit wird nicht unterstützt');
    const out = { format, ppq: div || 96, tempo: 0, key: null, notes: [], names: {} };
    let p = 8 + u32(4);
    for (let t = 0; t < ntr && p + 8 <= b.length; t++) {
      if (str(p, 4) !== 'MTrk') break;
      const end = Math.min(b.length, p + 8 + u32(p + 4));
      let q = p + 8, tick = 0, run = 0, guard = 0;
      const open = {};
      const vl = () => { let v = 0, c; do { c = b[q++]; v = (v << 7) | (c & 0x7f); } while (c & 0x80 && q < end); return v; };
      while (q < end && guard++ < 500000) {
        tick += vl();
        let st = b[q];
        if (st < 0x80) st = run; else { q++; if (st < 0xf0) run = st; }
        if (st === 0xff) {
          const type = b[q++], len = vl(), d = b.subarray(q, q + len);
          q += len;
          if (type === 0x51 && len === 3 && !out.tempo) out.tempo = 60e6 / ((d[0] << 16) | (d[1] << 8) | d[2]);
          else if (type === 0x59 && len >= 2 && !out.key) { const sf = d[0] > 127 ? d[0] - 256 : d[0]; out.key = { pc: mod(sf * 7 + (d[1] ? 9 : 0), 12), minor: !!d[1] }; }
          else if (type === 0x03 && len) out.names[t] = String.fromCharCode(...d).replace(/[^\x20-\x7e -ÿ]/g, '').trim().slice(0, 30);
          else if (type === 0x2f) break;
        } else if (st === 0xf0 || st === 0xf7) q += vl();
        else if (st >= 0x80) {
          const hi = st & 0xf0, chn = st & 15, d1 = b[q++], d2 = hi === 0xc0 || hi === 0xd0 ? 0 : b[q++], k = chn * 128 + d1;
          if (hi === 0x90 && d2 > 0) (open[k] = open[k] || []).push([tick, d2]);
          else if ((hi === 0x80 || hi === 0x90) && open[k] && open[k].length) {
            const [s, vel] = open[k].shift();
            if (out.notes.length < 20000) out.notes.push({ track: t, ch: chn, pitch: d1, start: s, end: Math.max(tick, s + 1), vel });
          }
        } else break;
      }
      p = end;
    }
    return out;
  }
  function detectKey(notes) {
    const h = new Array(12).fill(0);
    notes.forEach(n => { h[n.pitch % 12] += n.end - n.start; });
    let best = { score: -Infinity, pc: 9, minor: true };
    for (let pc = 0; pc < 12; pc++) for (const minor of [false, true]) {
      const prof = minor ? KK_MINOR : KK_MAJOR;
      let s = 0;
      for (let i = 0; i < 12; i++) s += h[mod(pc + i, 12)] * prof[i];
      if (s > best.score) best = { score: s, pc, minor };
    }
    return best;
  }
  // one chord per bar from the notes that sound in it: the diatonic triad that explains them best
  function detectChords(notes, key, barTicks, nBars) {
    const scale = key.minor ? M.MINOR7 : M.MAJOR7, triads = [];
    for (let d = 0; d < 7; d++) {
      const root = scale[d], third = mod(scale[(d + 2) % 7] - root, 12), fifth = mod(scale[(d + 4) % 7] - root, 12);
      if (fifth === 7 || fifth === 6) triads.push({ root, minor: third === 3 && fifth === 7, dim: fifth === 6 });
    }
    const seq = [];
    for (let bar = 0; bar < Math.min(nBars, 8); bar++) {
      const h = new Array(12).fill(0);
      let low = null;
      notes.forEach(n => {
        const s = Math.max(n.start, bar * barTicks), e = Math.min(n.end, (bar + 1) * barTicks);
        if (e <= s) return;
        h[mod(n.pitch - key.pc, 12)] += e - s;
        if (!low || n.pitch < low.pitch) low = n;
      });
      if (!h.some(Boolean)) { seq.push(null); continue; }
      let best = null;
      triads.forEach(c => {
        const tones = [c.root, c.root + M.third(c), c.root + M.fifth(c)].map(x => mod(x, 12));
        let sc = 0;
        for (let i = 0; i < 12; i++) sc += tones.includes(i) ? h[i] : -0.5 * h[i];
        if (low && mod(low.pitch - key.pc, 12) === c.root) sc *= 1.15;
        if (c.dim) sc *= 0.9;                                // a diminished chord only where nothing else fits
        if (!best || sc > best.sc) best = { sc, c };
      });
      seq.push(best.c);
    }
    if (!seq.some(Boolean)) return null;
    const filled = seq.map((c, i) => c || seq.find(Boolean));
    for (const p of [1, 2, 4]) if (filled.every((c, i) => i < p || (c.root === filled[i % p].root && M.quality(c) === M.quality(filled[i % p])))) return filled.slice(0, p);
    return filled;
  }
  function parseMidi(bytes, file) {
    const base = String(file || 'MIDI').split('/').pop().replace(/\.midi?$/i, '');
    const pack = { name: base.slice(0, 60), file: file || '', style: null, items: [], sets: [], song: null, errors: [] };
    let mid;
    try { mid = readMidi(bytes); } catch (e) { pack.errors.push(e.message); return pack; }
    if (!mid.notes.length) { pack.errors.push('keine Noten in der Datei'); return pack; }
    const step = mid.ppq / 4, barTicks = mid.ppq * 4, tonal = mid.notes.filter(n => n.ch !== 9);
    const key = mid.key || (tonal.length ? detectKey(tonal) : { pc: 9, minor: true });
    const nBars = Math.ceil(Math.max(...mid.notes.map(n => n.end)) / barTicks);
    const chords = (tonal.length && detectChords(tonal, key, barTicks, nBars)) ||
      (key.minor ? [[0, 1], [8, 0], [3, 0], [10, 0]] : [[0, 0], [7, 0], [9, 1], [5, 0]]).map(([root, minor]) => ({ root, minor: !!minor }));
    const styleKey = 'midi:' + slug(file || base);
    M.addStyle(styleKey, { label: '🎹 ' + base, bpm: Math.round(mid.tempo || 120), pc: key.pc, minor: key.minor, kit: 'tight', bass: 'round',
      chords: chords.map(c => Object.assign({}, c, { name: M.noteName(key.pc + c.root, key.pc, key.minor) + chordSuffix(c) })) });
    pack.style = styleKey;
    const style = M.STYLES[styleKey];
    // groups: per track and channel
    const groups = new Map();
    mid.notes.forEach(n => { const k = n.track * 16 + n.ch; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(n); });
    [...groups.entries()].slice(0, 16).forEach(([k, notes]) => {
      const tr = k >> 4, chn = k & 15, label = mid.names[tr] || (chn === 9 ? 'Schlagzeug' : 'Spur ' + (tr + 1));
      let kind, toRow;
      if (chn === 9) {
        kind = 'beat';
        toRow = (n) => { const v = GM_DRUM[n.pitch]; return v ? { r: M.BEAT_ROWS.indexOf(v) } : null; };
      } else {
        const avg = notes.reduce((s, n) => s + n.pitch, 0) / notes.length;
        const together = notes.filter(n => notes.some(o => o !== n && Math.abs(o.start - n.start) < step / 2)).length / notes.length;
        kind = avg < 48 ? 'bass' : together > 0.4 ? 'akk' : 'mel';
        // exact semitones above the key note of the track's register (chromatic mode): every written note comes back
        const lo = M.REG[kind] + mod(style.key - M.REG[kind], 12);
        const ds = notes.map(n => n.pitch - lo), dmin = Math.min(...ds), dmax = Math.max(...ds);
        const oct = clamp(Math.floor(dmin / 12), -2, 2), rows = dmax - 12 * oct > 12 ? 25 : 13;
        toRow = (n) => { let d = n.pitch - lo - 12 * oct; while (d > rows - 1) d -= 12; while (d < 0) d += 12; return { r: rows - 1 - d, oct, rows }; };
      }
      // up to 8 bars per template; a longer track becomes several, the same part only once
      const last = Math.max(...notes.map(n => n.end)), total = Math.ceil(last / barTicks), chunk = total > 8 ? 8 : [1, 2, 4, 8].find(x => x >= total);
      const seen = new Set();
      for (let c0 = 0; c0 < total && pack.items.length < 40; c0 += chunk) {
        const first = notes.find(n => n.ch !== 9) && toRow(notes[0]);
        const sp = M.newSpur(kind, kind === 'beat' ? { bars: chunk } : { mode: 'chroma', rows: first.rows, oct: first.oct, bars: chunk, sound: kind === 'bass' ? 'bass' : kind === 'akk' ? 'pad' : 'lead' });
        const W = SPB * chunk;
        notes.forEach(n => {
          const s = Math.round(n.start / step) - c0 * SPB, x = toRow(n);
          if (s < 0 || s >= W || !x || x.r < 0) return;
          M.setNote(sp, x.r, s, kind === 'beat' ? 1 : Math.max(1, Math.round((n.end - n.start) / step)), n.vel > 105);
        });
        if (M.spurEmpty(sp)) continue;
        const sig = sp.cells.join(',');
        if (seen.has(sig)) continue;
        seen.add(sig);
        sp.name = (label + (total > chunk ? ' (Takt ' + (c0 + 1) + '–' + Math.min(total, c0 + chunk) + ')' : '')).slice(0, 40);
        pack.items.push({ name: sp.name, kind, spur: sp });
      }
    });
    return pack;
  }

  // ---- what every Bandsalat has, without any file ----
  const BUILTIN = parsePack({ bandsalat: 1, name: '🧰 Grundausstattung', vorlagen: [
    { name: 'Gerader Beat', spur: 'beat', zeilen: { kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.' } },
    { name: 'Hip-Hop', spur: 'beat', zeilen: { kick: 'x.....x.x.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.' } },
    { name: 'Funky', spur: 'beat', zeilen: { kick: 'x..x..x...x.....', snare: '....x..x.x..x...', hat: 'x.x.x.x.x.x.x.x.', clap: '....x.......x...' } },
    { name: 'Halbes Tempo', spur: 'beat', zeilen: { kick: 'x.........x.....', snare: '........x.......', hat: 'x...x...x...x...', openhat: '..............x.' } },
    { name: 'Grundton auf Eins', spur: 'bass', zeilen: { grund: 'x=======....x===' } },
    { name: 'Achtel-Bass', spur: 'bass', zeilen: { grund: 'x.x.x.x.x.x.....', quinte: '............x.x.' } },
    { name: 'Hüpf-Bass', spur: 'bass', zeilen: { grund: 'x.....x.x.......', okt: '...x.......x..x.' } },
    { name: 'Akkord lang', spur: 'akkorde', klang: 'pad', zeilen: { grund: 'x===============', terz: 'x===============', quinte: 'x===============' } },
    { name: 'Akkord-Tupfer', spur: 'akkorde', klang: 'epiano', zeilen: { grund: 'x.....x...x.....', terz: 'x.....x...x.....', quinte: 'x.....x...x.....' } },
    { name: 'Hoch und runter', spur: 'melodie', modus: 'akkord', zeilen: { grund: 'x...........x...', terz: '..x.......x.....', quinte: '....x...x.......', okt: '......x.........', wuerze: '..............x.' } },
    { name: 'Treppe', spur: 'melodie', modus: 'akkord', zeilen: { grund: 'x.......x.......', terz: '...x.......x....', quinte: '......x.......x.' } },
    { name: 'Glöckchen', spur: 'melodie', modus: 'akkord', zeilen: { grund: 'x...x.......x...', quinte: '.......x........', okt: '..............x.' } },
    { name: 'Ruf', spur: 'melodie', modus: 'akkord', zeilen: { okt: 'x..x............', quinte: '......x.........', wuerze: '..........x.....', grund: '............x...' } }
  ] }, 'builtin');

  const api = { parsePack, parseMidi, readMidi, toSpur, fromSpur, songFile, parseKey, parseChord, parseSteps, styleOut, detectKey, BUILTIN, KIND_LABEL, FILE_KIND };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.BandVorlagen = api;
})(typeof window !== 'undefined' ? window : globalThis);
