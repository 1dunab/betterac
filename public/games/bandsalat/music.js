// ===== Bandsalat rules: styles, scales, chords, the bar clock, the grid, loops and the Baukasten's tracks =====
// No DOM and no sound, so it runs in Node (test-bandsalat.js). Time comes in from outside, in seconds.
// A step is a sixteenth; 16 steps are a bar; one chord per bar, the chords of a style go round (1 to 8 of them).
(function (root) {
  // ---- tunables (honest guesses until real people have played) ----
  const SPB = 16, BARS = 4;          // BARS: the built-in styles' round of chords
  const COMP = 0.04;                 // a tap is assumed to have happened this many seconds before it arrives at the TV
  const MAX_LOOPS = 3;               // recorded loops per player
  const REC_GAP = 2;                 // a recording starts at the next bar line that is at least this many steps away
  const BPM_MIN = 60, BPM_MAX = 180;
  const MIN_HOLD = 0.5;              // shortest held note, in steps
  const SLEEP = 4 * SPB;             // more steps than this in one go: the tab slept, the gap is skipped
  const VEL = { live: 1, loop: 0.8, seq: 0.8, song: 0.8, backing: 0.4, finale: 1 };
  const MAX_BARS = 8;                // longest Baukasten track
  const MAX_LEN = 64;                // longest note in a track, in steps
  const MAX_CHORDS = 8;
  const SONG = -1;                   // owner of a loaded song's tracks and loops: nobody, they stay when people go

  const DRUMS = ['kick', 'snare', 'hat', 'openhat', 'tom', 'crash'];
  const PERC = ['shaker', 'tamb', 'cowbell', 'clap'];
  const KEY_SOUNDS = ['piano', 'epiano', 'orgel', 'synth', 'glocken'];
  // n: how many pads; hold: the note lasts as long as the finger stays down
  const INSTS = { drums: { n: 6 }, keys: { n: 10, hold: true }, bass: { n: 5, hold: true }, perc: { n: 4 }, seq: { n: 0 } };

  // ---- the Baukasten: four tracks per player ----
  // drum: one row per drum. role: the tones of the bar's chord (they follow the chords, nothing can sound wrong).
  // scale: the seven steps of the key's scale, fixed tones (8 rows: one octave and the next key note, or 15: two).
  // chroma: every semitone above the key note, for notes written off a real song (13 rows: one octave, or 25: two).
  const KINDS = ['beat', 'bass', 'akk', 'mel'];
  const BEAT_ROWS = ['crash', 'openhat', 'hat', 'clap', 'snare', 'kick'];   // top to bottom on the phone
  const ROLE_ROWS = ['okt', 'wuerze', 'quinte', 'terz', 'grund'];          // top to bottom; role = 4 - row
  const SPUR_MODE = { beat: 'drum', bass: 'role', akk: 'role', mel: 'scale' };
  const SPUR_SOUNDS = { beat: [], bass: ['bass', 'sub', 'acid', 'rollbass', 'reese', 'growl'], akk: ['pad', 'supersaw', 'pluck', 'epiano', 'orgel', 'piano'],
    mel: ['glocken', 'lead', 'pluck', 'synth', 'supersaw', 'piano'] };
  const REG = { bass: 28, akk: 52, mel: 64 };   // a track's key note (scale) or chord root (role) sits in the octave from here
  const NOTE_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'H'];   // German: H is B
  const SHARP_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'H'];

  const MINOR = [0, 3, 5, 7, 10], MAJOR = [0, 2, 4, 7, 9];              // five-note scales for the live keyboard
  // seven-note scales for the Baukasten; a style uses natural minor or major unless its pack names another
  const SCALES7 = { moll: [0, 2, 3, 5, 7, 8, 10], harmonisch: [0, 2, 3, 5, 7, 8, 11], dorisch: [0, 2, 3, 5, 7, 9, 10],
    phrygisch: [0, 1, 3, 5, 7, 8, 10], dur: [0, 2, 4, 5, 7, 9, 11], mixolydisch: [0, 2, 4, 5, 7, 9, 10] };
  const MINOR7 = SCALES7.moll, MAJOR7 = SCALES7.dur;
  // a chord: root in semitones above the key note; q: 1 minor, 'dim' diminished, 'half' half-diminished (m7♭5), 'aug' augmented
  const ch = (name, root, q) => ({ name, root, minor: q === 1 || q === true, dim: q === 'dim' || q === 'half', half: q === 'half', aug: q === 'aug' });
  const quality = (c) => c.half ? 'half' : c.dim ? 'dim' : c.aug ? 'aug' : c.minor ? 1 : 0;
  const pat = (s) => s.split('').map(c => c === 'x' ? 1 : 0);
  // swing: odd sixteenths come late. pump: how deep everything but the drums ducks under a kick. hall: reverb and echo
  const STYLES = {
    lofi: { label: '☕ Lofi', bpm: 80, swing: 0.18, key: 57, scale: MINOR, kit: 'soft', bass: 'round',
      chords: [ch('Am', 0, 1), ch('F', 8), ch('C', 3), ch('Em', 7, 1)],
      beat: { kick: pat('x.....x...x.....'), snare: pat('....x.......x...'), hat: pat('x.x.x.x.x.x.x.x.') } },
    funk: { label: '🕺 Funk', bpm: 104, swing: 0.1, key: 52, scale: MINOR, kit: 'tight', bass: 'pluck',
      chords: [ch('Em', 0, 1), ch('G', 3), ch('A', 5), ch('C', 8)],
      beat: { kick: pat('x..x......x.....'), snare: pat('....x.......x...'), hat: pat('x.x.x.x.x.x.x.x.') } },
    techno: { label: '🔊 Techno', bpm: 126, swing: 0, key: 53, scale: MINOR, kit: 'hard', bass: 'acid',
      chords: [ch('Fm', 0, 1), ch('Fm', 0, 1), ch('D♭', 8), ch('E♭', 10)],
      beat: { kick: pat('x...x...x...x...'), snare: pat('................'), hat: pat('..x...x...x...x.') } },
    lager: { label: '🔥 Lagerfeuer', bpm: 96, swing: 0.06, key: 60, scale: MAJOR, kit: 'tight', bass: 'round',
      chords: [ch('C', 0), ch('G', 7), ch('Am', 9, 1), ch('F', 5)],
      beat: { kick: pat('x.......x.x.....'), snare: pat('....x.......x...'), hat: pat('x...x...x...x...') } },
    trance: { label: '🌀 Trance', bpm: 138, swing: 0, key: 57, scale: MINOR, kit: 'trance', bass: 'sub', pump: 0.5, hall: 1,
      chords: [ch('Am', 0, 1), ch('F', 8), ch('C', 3), ch('G', 10)],
      beat: { kick: pat('x...x...x...x...'), hat: pat('..x...x...x...x.') } }
  };
  const BUILTIN = Object.keys(STYLES);

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const mod = (a, n) => ((a % n) + n) % n;

  function finishStyle(s) {
    s.scale7 = s.scale7 || (s.scale === MAJOR ? MAJOR7 : MINOR7);
    s.swing = s.swing || 0; s.pump = s.pump || 0; s.hall = s.hall || 0;
    if (!s.beat) s.beat = { kick: pat('x...x...x...x...'), hat: pat('..x...x...x...x.') };
    return s;
  }
  BUILTIN.forEach(k => finishStyle(STYLES[k]));
  // a style from a template pack: { label, bpm, pc (key note 0..11), minor, scale7 (optional), chords: [{ name, root (0..11 above
  // the key), minor, dim, half, aug }], kit, bass, swing, pump, hall }. Its key note lands in the same octave as the built-in ones.
  function addStyle(key, d) {
    if (!d || !Array.isArray(d.chords) || !d.chords.length) return null;
    STYLES[key] = finishStyle({ label: String(d.label || key).slice(0, 40), bpm: clamp(Math.round(+d.bpm || 120), BPM_MIN, BPM_MAX),
      swing: clamp(+d.swing || 0, 0, 0.3), key: 52 + mod((d.pc | 0) - 4, 12), scale: d.minor === false ? MAJOR : MINOR,
      scale7: Array.isArray(d.scale7) && d.scale7.length === 7 && d.scale7[0] === 0 && d.scale7.every((x, i) => i === 0 || (x > d.scale7[i - 1] && x < 12)) ? d.scale7.slice() : null,
      kit: d.kit || 'tight', bass: d.bass || 'round', pump: clamp(+d.pump || 0, 0, 0.8), hall: clamp(+d.hall || 0, 0, 1.5),
      chords: d.chords.slice(0, MAX_CHORDS).map(c => ch(String(c.name || '?').slice(0, 8), mod(c.root | 0, 12), quality(c))), pack: true });
    return STYLES[key];
  }

  function keyMidi(style, deg, oct) { return style.key + style.scale[mod(deg, 5)] + 12 * Math.floor(deg / 5) + 12 * (oct || 0); }
  // role: 0 root, 1 third, 2 fifth, 3 spice (the seventh in minor, the sixth in major, the diminished seventh), 4 octave
  const third = (c) => (c.minor || c.dim ? 3 : 4), fifth = (c) => (c.dim ? 6 : c.aug ? 8 : 7);
  const roleStep = (c, role) => [0, third(c), fifth(c), c.half ? 10 : c.dim ? 9 : c.minor ? 10 : 9, 12][clamp(role | 0, 0, 4)];
  function bassMidi(style, ci, role) {
    const c = style.chords[ci];
    let base = style.key + c.root;
    while (base >= 41) base -= 12;
    return base + roleStep(c, role);
  }
  // which of the ten keyboard keys belong to a chord (the phone lights them up)
  function chordKeys(style, ci) {
    const c = style.chords[ci], tones = [c.root, c.root + third(c), c.root + fifth(c)].map(x => mod(x, 12));
    const out = [];
    for (let d = 0; d < 10; d++) if (tones.includes(mod(style.scale[d % 5], 12))) out.push(d);
    return out;
  }
  const inReg = (m, lo) => lo + mod(m - lo, 12);
  // a note's name as the key spells it: flats in F, B♭, E♭, A♭, D♭, G♭ major and their minor keys, else sharps
  function noteName(pc, keyPc, minor) { return ([5, 10, 3, 8, 1, 6].includes(mod(keyPc + (minor ? 3 : 0), 12)) ? NOTE_NAMES : SHARP_NAMES)[mod(pc, 12)]; }
  // the pitch of row r of a track during chord ci
  function spurMidi(style, sp, ci, r) {
    const up = 12 * (sp.oct || 0);
    if (sp.mode === 'role') {
      const role = 4 - r, c = style.chords[ci];
      if (sp.kind === 'bass') return bassMidi(style, ci, role) + up;
      return inReg(style.key + c.root, REG[sp.kind]) + roleStep(c, role) + up;
    }
    const d = sp.rows - 1 - r;
    if (sp.mode === 'chroma') return inReg(style.key, REG[sp.kind]) + d + up;
    return inReg(style.key, REG[sp.kind]) + style.scale7[d % 7] + 12 * Math.floor(d / 7) + up;
  }
  // what the phone writes next to each row
  function spurLabels(style, sp) {
    if (sp.mode === 'drum') return ['Becken', 'HH offen', 'Hi-Hat', 'Clap', 'Snare', 'Kick'];
    if (sp.mode === 'role') return ['Okt', 'Würze', 'Quinte', 'Terz', 'Grund'];
    const out = [], minor = style.scale === MINOR;
    for (let r = 0; r < sp.rows; r++) {
      const d = sp.rows - 1 - r;
      out.push(sp.mode === 'chroma' ? noteName(style.key + d, style.key, minor) + (d >= 24 ? '″' : d >= 12 ? '′' : '')
        : noteName(style.key + style.scale7[d % 7], style.key, minor) + (d >= 14 ? '″' : d >= 7 ? '′' : ''));
    }
    return out;
  }

  // ---- tracks ----
  function newSpur(kind, o) {
    o = o || {};
    const mode = kind === 'beat' ? 'drum' : (['role', 'scale', 'chroma'].includes(o.mode) ? o.mode : SPUR_MODE[kind]);
    const rows = mode === 'drum' ? BEAT_ROWS.length : mode === 'role' ? ROLE_ROWS.length : mode === 'chroma' ? (o.rows === 25 ? 25 : 13) : (o.rows === 15 ? 15 : 8);
    const bars = [1, 2, 4, 8].includes(o.bars) ? o.bars : 1;
    const sounds = SPUR_SOUNDS[kind];
    return { kind, mode, rows, bars, cells: new Array(rows * SPB * bars).fill(0), acc: null,
      sound: sounds.includes(o.sound) ? o.sound : (sounds[0] || null), hold: !!o.hold, oct: clamp(o.oct | 0, -2, 2),
      vel: o.vel > 0 ? clamp(+o.vel, 0.2, 1) : 1, name: o.name ? String(o.name).slice(0, 40) : null, mute: false };
  }
  const isSpur = (sp) => !!sp && KINDS.includes(sp.kind) && Array.isArray(sp.cells) && sp.cells.length === sp.rows * SPB * sp.bars;
  const spurEmpty = (sp) => !sp.cells.some(Boolean);
  const spurCount = (sp) => sp.cells.filter(Boolean).length;
  function clearSpur(sp) { sp.cells.fill(0); sp.acc = null; sp.name = null; }
  // a note at (r, s): it cuts a longer note of the same row that is still sounding there, and ends before the next one
  function setNote(sp, r, s, len, accent) {
    const W = SPB * sp.bars, row = r * W;
    if (!len) { sp.cells[row + s] = 0; if (sp.acc) sp.acc[row + s] = 0; return; }
    for (let b = s - 1; b >= 0 && b >= s - MAX_LEN; b--) if (sp.cells[row + b]) { if (b + sp.cells[row + b] > s) sp.cells[row + b] = s - b; break; }
    let l = clamp(len | 0, 1, Math.min(MAX_LEN, W - s));
    for (let a = s + 1; a < s + l; a++) if (sp.cells[row + a]) { l = a - s; break; }
    sp.cells[row + s] = l;
    if (accent) { if (!sp.acc) sp.acc = new Array(sp.cells.length).fill(0); sp.acc[row + s] = 1; }
    else if (sp.acc) sp.acc[row + s] = 0;
  }
  // longer: the bars repeat; shorter: cut (and notes cut at the end)
  function resize(sp, bars) {
    const W0 = SPB * sp.bars, W = SPB * bars, cells = new Array(sp.rows * W).fill(0), acc = sp.acc ? new Array(sp.rows * W).fill(0) : null;
    for (let r = 0; r < sp.rows; r++) for (let s = 0; s < W; s++) {
      const src = r * W0 + (s % W0);
      if (sp.cells[src]) cells[r * W + s] = Math.min(sp.cells[src], W - s);
      if (acc) acc[r * W + s] = sp.acc[src];
    }
    sp.bars = bars; sp.cells = cells; sp.acc = acc;
  }
  // how many steps a note of a holding track lasts: up to the next note of the track
  function holdSteps(sp, step) {
    const W = SPB * sp.bars, col = mod(Math.round(step), W);
    for (let d = 1; d < W; d++) { const c = (col + d) % W; for (let r = 0; r < sp.rows; r++) if (sp.cells[r * W + c]) return d; }
    return W;
  }
  function encSpur(style, sp) {
    const W = SPB * sp.bars, on = [];
    for (let r = 0; r < sp.rows; r++) for (let s = 0; s < W; s++) { const l = sp.cells[r * W + s]; if (l) on.push(sp.acc && sp.acc[r * W + s] ? [r, s, l, 1] : [r, s, l]); }
    return { mode: sp.mode, rows: sp.rows, bars: sp.bars, sound: sp.sound, hold: sp.hold, oct: sp.oct, name: sp.name, lab: spurLabels(style, sp), on };
  }
  function copySpur(sp) { return Object.assign({}, sp, { cells: sp.cells.slice(), acc: sp.acc ? sp.acc.slice() : null }); }

  function create(o) {
    o = o || {};
    const styleKey = STYLES[o.style] ? o.style : 'lofi';
    let style = STYLES[styleKey];
    const grid = o.grid === 0 || o.grid === 2 ? o.grid : 1;        // 1: sixteenths, 2: eighths, 0: off
    const backing = ['off', 'click', 'beat'].includes(o.backing) ? o.backing : 'click';
    const tr = { bpm: style.bpm, t0: o.t || 0, s0: 0 };
    const st = { styleKey, style, grid, backing, players: {}, order: [], loops: [], song: null, over: false, finalAt: null, bar: 0 };
    let cursor = 0, lastBar = -1, nextId = 1;

    const stepDur = () => 15 / tr.bpm;
    const stepOf = (t) => tr.s0 + (t - tr.t0) / stepDur();
    // off-beat sixteenths come a little late when the style swings
    function timeOf(step) {
      const r = Math.round(step), odd = Math.abs(step - r) < 1e-6 && (r & 1);
      return tr.t0 + (step - tr.s0 + (odd ? style.swing : 0)) * stepDur();
    }
    const chordAt = (step) => mod(Math.floor(step / SPB), style.chords.length);
    const loopsOf = (id) => st.loops.filter(l => l.owner === id);

    // one sounding note, ready for the synth and the stage. h: height in the player's lane, 0 low to 1 high
    function mk(owner, inst, n, step, src, x) {
      x = x || {};
      const ci = chordAt(step + 1e-6);
      const e = { t: timeOf(step), step, owner, inst, n, src, vel: VEL[src] || 1 };
      if (inst === 'drums') { e.v = DRUMS[n]; e.h = n / 5; }
      else if (inst === 'perc') { e.v = PERC[n]; e.h = n / 3; }
      else if (inst === 'backing' || inst === 'click') { e.v = x.v; e.h = 0; }
      else if (inst === 'keys') { e.sound = x.sound || 'piano'; e.midi = keyMidi(style, n, x.oct); e.h = clamp((n + 5 + 5 * (x.oct || 0)) / 19, 0, 1); }
      else if (inst === 'bass') { e.sound = 'bass'; e.midi = bassMidi(style, ci, n); e.h = n / 4; }
      if (x.dur) e.dur = x.dur * stepDur();
      return e;
    }
    // a note of a Baukasten track
    function spurNote(owner, sp, r, step, len, accent) {
      const e = { t: timeOf(step), step, owner, inst: sp.kind, n: r, src: owner === SONG ? 'song' : 'seq',
        vel: Math.min(1, VEL.seq * sp.vel * (accent ? 1.25 : 1)), h: (sp.rows - 1 - r) / (sp.rows - 1) };
      if (sp.mode === 'drum') e.v = BEAT_ROWS[r];
      else {
        e.sound = sp.sound; e.midi = spurMidi(style, sp, chordAt(step + 1e-6), r);
        e.dur = Math.max(0.5, (sp.hold ? holdSteps(sp, step) : len) - 0.1) * stepDur();
      }
      return e;
    }
    function spurNotes(owner, sp, s, notes) {
      if (sp.mute) return;
      const W = SPB * sp.bars, col = mod(s, W);
      for (let r = 0; r < sp.rows; r++) { const len = sp.cells[r * W + col]; if (len) notes.push(spurNote(owner, sp, r, s, len, sp.acc && sp.acc[r * W + col])); }
    }

    function collect(from, to, notes) {
      // tracks and the backing sit on whole steps
      for (let s = Math.ceil(from); s < to; s++) {
        const col = mod(s, SPB);
        for (const id of st.order) { const sp = st.players[id].spuren; for (const k of KINDS) spurNotes(id, sp[k], s, notes); }
        if (st.song) for (const sp of st.song.spuren) spurNotes(SONG, sp, s, notes);
        if (backing === 'click' && col % 4 === 0) notes.push(mk(0, 'click', 0, s, 'backing', { v: col ? 'click' : 'clickhi' }));
        else if (backing === 'beat') for (const v in style.beat) if (style.beat[v][col]) notes.push(mk(0, 'backing', 0, s, 'backing', { v }));
      }
      // loops play from their second round on: the first one was the recording itself
      for (const l of st.loops) for (const e of l.events) {
        const k = Math.max(1, Math.ceil((from - l.start - e.pos) / l.len));
        for (let abs = l.start + e.pos + k * l.len; abs < to; abs += l.len) {
          if (e.skip !== undefined && abs <= e.skip) continue;
          notes.push(mk(l.owner, l.inst, e.n, abs, 'loop', { oct: e.oct, sound: l.sound, dur: INSTS[l.inst].hold ? (e.dur || 1) : 0 }));
        }
      }
    }

    function makeLoop(p, r) {
      r.loop = { id: nextId++, owner: p.id, inst: r.inst, sound: r.sound, start: r.start, len: r.len, events: r.events };
      st.loops.push(r.loop);
    }

    function barInfo(t) {
      const s = stepOf(t), ci = chordAt(s), n = style.chords.length;
      return { bar: ci, abs: Math.floor(s / SPB), chord: style.chords[ci].name, next: style.chords[(ci + 1) % n].name, hi: chordKeys(style, ci),
        bpm: tr.bpm, stepMs: Math.round(stepDur() * 1e4) / 10, pos: Math.round(mod(s, SPB) * 100) / 100 };
    }
    const spurOf = (id, k) => { const p = st.players[id]; return p && KINDS.includes(k) ? p.spuren[k] : null; };

    const band = {
      state: st, tr, stepOf, timeOf, stepDur, chordAt, loopsOf, barInfo,
      get style() { return style; },

      join(id) {
        if (st.players[id]) return st.players[id];
        st.order.push(id);
        const spuren = {};
        KINDS.forEach(k => { spuren[k] = newSpur(k); });
        return (st.players[id] = { id, inst: null, sound: 'piano', oct: 0, len: 1, held: {}, last: {}, rec: null, notes: 0, flash: null, spuren });
      },
      // a player who leaves takes their loops and tracks along. Returns the held notes to let go
      leave(id, t) {
        const offs = band.releaseAll(id, t);
        st.order = st.order.filter(x => x !== id); delete st.players[id];
        st.loops = st.loops.filter(l => l.owner !== id);
        return offs;
      },
      pick(id, inst, t) {
        const p = st.players[id];
        if (!p || (inst !== null && !INSTS[inst])) return [];
        const offs = band.releaseAll(id, t);
        if (p.rec && p.rec.inst !== inst) p.rec = null;
        p.inst = inst; p.last = {};
        return offs;
      },
      set(id, o) {
        const p = st.players[id];
        if (!p || !o) return;
        if (KEY_SOUNDS.includes(o.sound)) p.sound = o.sound;
        if (o.oct === -1 || o.oct === 0 || o.oct === 1) p.oct = o.oct;
        if (o.len === 1 || o.len === 2 || o.len === 4) p.len = o.len;
      },

      // a pad goes down. Returns the notes to play now (none, or one)
      noteOn(id, n, t) {
        const p = st.players[id], I = p && INSTS[p.inst];
        n = n | 0;
        if (!I || st.over || !(n >= 0 && n < I.n)) return [];
        const inst = p.inst, raw = stepOf(t - COMP);
        const slot = grid ? Math.round(raw / grid) * grid : Math.round(raw * 100) / 100;
        if (grid && p.last[n] === slot) return [];           // twice on the same grid line is once
        p.last[n] = slot;
        const e = mk(id, inst, n, slot, 'live', { oct: p.oct, sound: p.sound });
        e.t = Math.max(t, e.t);                              // the nearest grid line may already be over: then now
        let ev = null;
        const r = p.rec;
        if (r && r.inst === inst) {
          const rel = slot - r.start;
          let pos = null, skip;
          if (rel >= -0.5 && rel < r.len - 0.5) pos = Math.max(0, rel);
          else if (rel >= r.len - 0.5 && rel < r.len + 0.5) { pos = 0; skip = r.start + r.len; }   // early for the next "one"
          if (pos !== null && !r.events.some(x => x.pos === pos && x.n === n && x.oct === p.oct)) {
            ev = { pos, n, oct: p.oct, dur: 0 };
            if (skip !== undefined) ev.skip = skip;
            r.events.push(ev);
          }
        }
        if (I.hold) { e.hold = id + ':' + n; p.held[n] = { slot, when: e.t, ev }; }
        p.notes++;
        return [e];
      },
      noteOff(id, n, t) {
        const p = st.players[id], h = p && p.held[n];
        if (!h) return null;
        delete p.held[n];
        const dur = Math.max(MIN_HOLD, stepOf(t - COMP) - h.slot);
        if (h.ev) h.ev.dur = Math.min(dur, SPB * 4);
        return { hold: id + ':' + n, t: Math.max(t, h.when + MIN_HOLD * stepDur()) };
      },
      releaseAll(id, t) {
        const p = st.players[id];
        return p ? Object.keys(p.held).map(n => band.noteOff(id, +n, t)).filter(Boolean) : [];
      },

      // ⏺: record from the next bar line, for as many bars as the player chose. Pressed again: forget it
      rec(id, t) {
        const p = st.players[id];
        if (!p || st.over) return 'no';
        if (p.rec) { p.rec = null; return 'cancel'; }
        if (!INSTS[p.inst] || p.inst === 'seq') return 'no';
        if (loopsOf(id).length >= MAX_LOOPS) return 'full';
        p.rec = { start: Math.ceil((stepOf(t) + REC_GAP) / SPB) * SPB, len: p.len * SPB, inst: p.inst, sound: p.sound, events: [], on: false, loop: null };
        return 'armed';
      },
      del(id, loopId) {
        const n = st.loops.length;
        st.loops = st.loops.filter(l => !(l.owner === id && l.id === loopId));
        return st.loops.length < n;
      },

      // ---- the Baukasten: four tracks per player ----
      // on: 0 switches the note at (r, s) off; 1 (or a length in steps) puts one there
      cell(id, k, r, s, on) {
        const sp = spurOf(id, k);
        r = r | 0; s = s | 0;
        if (!sp || !(r >= 0 && r < sp.rows && s >= 0 && s < SPB * sp.bars)) return false;
        const len = on === true ? 1 : clamp(on | 0, 0, MAX_LEN);
        if (len && !sp.cells[r * SPB * sp.bars + s]) st.players[id].notes++;   // building a pattern counts on the end screen too
        setNote(sp, r, s, len, false);
        sp.name = null;
        return true;
      },
      spurClear(id, k) { const sp = spurOf(id, k); if (sp) clearSpur(sp); return !!sp; },
      spurBars(id, k, n) { const sp = spurOf(id, k); if (!sp || ![1, 2, 4, 8].includes(n) || n === sp.bars) return false; resize(sp, n); return true; },
      spurSound(id, k, s) { const sp = spurOf(id, k); if (!sp || !SPUR_SOUNDS[k].includes(s)) return false; sp.sound = s; return true; },
      spurHold(id, k, on) { const sp = spurOf(id, k); if (!sp || k === 'beat') return false; sp.hold = !!on; return true; },
      spurOct(id, k, d) { const sp = spurOf(id, k); if (!sp || k === 'beat') return false; sp.oct = clamp(sp.oct + (d > 0 ? 1 : -1), -2, 2); return true; },
      // chord tones ⇄ scale ⇄ semitones: the rows mean something else, so the track starts empty
      spurMode(id, k, mode) {
        const sp = spurOf(id, k);
        if (!sp || k === 'beat' || !['role', 'scale', 'chroma'].includes(mode) || mode === sp.mode) return false;
        st.players[id].spuren[k] = newSpur(k, { mode, bars: sp.bars, sound: sp.sound, hold: sp.hold, oct: sp.oct });
        return true;
      },
      // a ready-made track (from vorlagen.js) replaces this one
      spurLoad(id, k, tpl) {
        const p = st.players[id];
        if (!p || !isSpur(tpl) || tpl.kind !== k) return false;
        const sp = copySpur(tpl); sp.mute = false;
        p.spuren[k] = sp; p.notes += spurCount(sp);
        return true;
      },

      // ---- a saved song: its tracks and loops play in a lane of their own ----
      exportSong() {
        const parts = [];
        for (const id of st.order) for (const k of KINDS) { const sp = st.players[id].spuren[k]; if (!spurEmpty(sp)) parts.push({ owner: id, spur: copySpur(sp) }); }
        if (st.song) st.song.spuren.forEach(sp => { if (!sp.mute && !spurEmpty(sp)) parts.push({ owner: SONG, spur: copySpur(sp), wer: sp.wer }); });
        const loops = st.loops.map(l => ({ owner: l.owner, inst: l.inst, sound: l.sound, bars: l.len / SPB, wer: l.wer,
          events: l.events.map(e => ({ pos: e.pos, n: e.n, oct: e.oct, dur: e.dur })) }));
        return { style: st.styleKey, bpm: tr.bpm, grid: st.grid, backing: st.backing, parts, loops };
      },
      // song: { name, style, bpm, spuren: [track + wer], loops: [{ inst, sound, bars, events, wer }] }
      songLoad(song, t) {
        if (!song) return false;
        if (song.style && STYLES[song.style]) band.setStyle(song.style, t);
        if (song.bpm) band.setBpm(song.bpm, t);
        st.loops = st.loops.filter(l => l.owner !== SONG);
        const spuren = (song.spuren || []).filter(isSpur).slice(0, 32).map(sp => Object.assign(copySpur(sp), { mute: false, wer: sp.wer || null }));
        st.song = { name: String(song.name || 'Song').slice(0, 60), spuren };
        const next = Math.ceil(stepOf(t) / SPB - 1e-9) * SPB;
        (song.loops || []).slice(0, 24).forEach(l => {
          if (!INSTS[l.inst] || l.inst === 'seq' || ![1, 2, 4].includes(l.bars) || !Array.isArray(l.events)) return;
          const len = l.bars * SPB, I = INSTS[l.inst];
          const events = l.events.filter(e => e && e.pos >= 0 && e.pos < len && (e.n | 0) >= 0 && (e.n | 0) < I.n).slice(0, 256)
            .map(e => ({ pos: +e.pos, n: e.n | 0, oct: clamp(e.oct | 0, -1, 1), dur: clamp(+e.dur || 0, 0, SPB * 4) }));
          if (events.length) st.loops.push({ id: nextId++, owner: SONG, inst: l.inst, sound: KEY_SOUNDS.includes(l.sound) ? l.sound : 'piano', start: next - len, len, events, wer: l.wer || null });
        });
        return true;
      },
      songMute(i, on) { const sp = st.song && st.song.spuren[i]; if (!sp) return false; sp.mute = !!on; return true; },
      songOff() { st.song = null; st.loops = st.loops.filter(l => l.owner !== SONG); },

      // ---- host ----
      tempo(delta, t) { return band.setBpm(tr.bpm + (delta | 0), t); },
      setBpm(bpm, t) {
        const s = stepOf(t);
        tr.bpm = clamp(Math.round(+bpm) || tr.bpm, BPM_MIN, BPM_MAX); tr.s0 = s; tr.t0 = t;
        return tr.bpm;
      },
      // another style mid-song: its chords, kit and tempo from now on, the steps run on
      setStyle(key, t) {
        if (!STYLES[key] || st.over) return false;
        style = STYLES[key]; st.style = style; st.styleKey = key;
        band.setBpm(style.bpm, t);
        return true;
      },
      clear() {
        st.loops = []; st.song = null;
        for (const id of st.order) { const p = st.players[id]; p.rec = null; KINDS.forEach(k => clearSpur(p.spuren[k])); }
      },
      finale(t) {
        if (st.over || st.finalAt !== null) return;
        st.finalAt = Math.ceil((stepOf(t) + 1) / SPB) * SPB;
        for (const id of st.order) st.players[id].rec = null;
      },

      // Call every frame. `ahead`: seconds to look ahead, so that the synth gets its notes before they are due.
      // Returns the notes of loops, tracks and backing, the bar lines crossed and whose phone needs news.
      advance(t, ahead) {
        const out = { notes: [], bars: [], changed: [], finale: false };
        if (st.over) return out;
        const now = stepOf(t), to = stepOf(t + (ahead || 0));
        if (to - cursor > SLEEP) cursor = to - 1;
        if (st.finalAt !== null && to >= st.finalAt) {
          collect(cursor, st.finalAt, out.notes);
          const at = st.finalAt, c0 = style.chords[0];
          [0, third(c0), fifth(c0), 12].forEach(x => {
            const e = mk(0, 'keys', 0, at, 'finale', { sound: 'piano', dur: 28 });
            e.midi = style.key + c0.root + x; e.h = 0; out.notes.push(e);
          });
          const b = mk(0, 'bass', 0, at, 'finale', { dur: 24 }); b.midi = bassMidi(style, 0, 0); out.notes.push(b);
          ['crash', 'kick'].forEach(v => out.notes.push(mk(0, 'backing', 0, at, 'finale', { v })));
          st.over = true; st.overT = timeOf(at); out.finale = true;
          for (const id of st.order) out.changed.push(id);
          cursor = to;
          return out;
        }
        // a recording becomes a loop as soon as the look-ahead reaches its end: in time for the second round
        for (const id of st.order) { const p = st.players[id], r = p.rec; if (r && !r.loop && r.events.length && to >= r.start + r.len) makeLoop(p, r); }
        collect(cursor, to, out.notes);
        cursor = to;
        for (const id of st.order) {
          const p = st.players[id], r = p.rec;
          if (!r) continue;
          if (!r.on && now >= r.start) { r.on = true; out.changed.push(id); }
          if (now >= r.start + r.len) {
            if (!r.loop && r.events.length) makeLoop(p, r);
            p.rec = null; p.flash = r.loop ? 'loop' : 'empty'; out.changed.push(id);
          }
        }
        const bar = Math.floor(now / SPB);
        if (bar !== lastBar) { lastBar = bar; st.bar = bar; out.bars.push(barInfo(t)); }
        return out;
      },

      // what a player's phone needs to know about them
      you(id, t) {
        const p = st.players[id];
        if (!p) return null;
        const d = stepDur() * 1000, r = p.rec, flash = p.flash, spuren = {};
        p.flash = null;
        KINDS.forEach(k => { spuren[k] = encSpur(style, p.spuren[k]); });
        return { inst: p.inst, sound: p.sound, oct: p.oct, len: p.len, notes: p.notes, flash,
          full: loopsOf(id).length >= MAX_LOOPS,
          loops: loopsOf(id).map(l => ({ id: l.id, inst: l.inst, bars: l.len / SPB })),
          rec: r ? { on: r.on, inMs: Math.max(0, Math.round((r.start - stepOf(t)) * d)), lenMs: Math.round(r.len * d) } : null,
          spuren };
      }
    };
    return band;
  }

  const api = { SPB, BARS, COMP, MAX_LOOPS, BPM_MIN, BPM_MAX, MAX_BARS, MAX_LEN, MAX_CHORDS, SONG, STYLES, BUILTIN, INSTS, DRUMS, PERC,
    KEY_SOUNDS, KINDS, BEAT_ROWS, ROLE_ROWS, SPUR_MODE, SPUR_SOUNDS, REG, MINOR, MAJOR, MINOR7, MAJOR7, SCALES7, NOTE_NAMES, noteName, third, fifth, quality,
    keyMidi, bassMidi, chordKeys, spurMidi, spurLabels, newSpur, setNote, isSpur, spurEmpty, spurCount, addStyle, create };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.BandMusic = api;
})(typeof window !== 'undefined' ? window : globalThis);
