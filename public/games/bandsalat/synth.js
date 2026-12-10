// ===== Bandsalat synth: every instrument made from oscillators and noise, no audio files =====
// BandSynth.create(ctx, out, kit, bass) → { hit(v, t, vel), on(sound, midi, t, vel) → { off(t) }, note(…, dur), applause(t), allOff(),
//   setStyle({ kit, bass, pump, hall, bpm }), out }
// Times are AudioContext times. Everything runs through one compressor, so eight people hammering do not clip.
// pump: everything but the drums ducks under each kick. hall: reverb and a dotted-eighth echo for the tonal voices.
// `out` is the end of the chain (after the compressor): the Mitschnitt records from there.
(function (root) {
  // ---- tunables ----
  const MAX_HELD = 20;        // sounding notes of keyboard and bass; the oldest one makes room
  const HOLD_MAX = 8;         // a held note ends by itself after this many seconds (a lost "finger up")
  const TRIM = 1.6;           // after the compressor (which makes up gain by itself): measured so that a full band stays below clipping
  const KITS = {
    soft: { lp: 6500, kickF: 46, kickDur: 0.38, snare: 0.13, hat: 0.7 },
    tight: { lp: 13000, kickF: 52, kickDur: 0.26, snare: 0.16, hat: 1 },
    hard: { lp: 17000, kickF: 50, kickDur: 0.34, snare: 0.18, hat: 1.1 },
    trance: { lp: 18000, kickF: 47, kickDur: 0.5, snare: 0.2, hat: 1, punch: true, bigClap: true },
    dnb: { lp: 19000, kickF: 56, kickDur: 0.24, snare: 0.24, hat: 1.15, punch: true, crack: true }
  };
  const BASSES = { round: { type: 'triangle', cut: 500, q: 1 }, pluck: { type: 'sawtooth', cut: 1100, q: 3 }, acid: { type: 'sawtooth', cut: 1900, q: 9 },
    sub: { type: 'sine', cut: 400, q: 0.7 } };
  const HALL_S = 2.6;         // reverb length
  const ECHO_FB = 0.32;       // echo feedback
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

  function create(ctx, out, kitName, bassName) {
    let kit = KITS[kitName] || KITS.tight, bassP = BASSES[bassName] || BASSES.round, pump = 0, hall = 0, bpm = 120;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -24; comp.knee.value = 12; comp.ratio.value = 12; comp.attack.value = 0.003; comp.release.value = 0.15;
    const bus = ctx.createGain(), trim = ctx.createGain();
    trim.gain.value = TRIM;
    bus.connect(comp); comp.connect(trim); trim.connect(out);
    const drumBus = ctx.createBiquadFilter(); drumBus.type = 'lowpass'; drumBus.frequency.value = kit.lp;
    drumBus.connect(bus);
    const duck = ctx.createGain();            // the tonal voices and their echoes; it ducks under the kick when the style pumps
    duck.connect(bus);
    let fx = null;                            // reverb and echo, built when a style first asks for them
    let grit = null;                          // the growl's distortion curve, made once
    function gritCurve() {
      if (grit) return grit;
      grit = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; grit[i] = Math.tanh(3.2 * x); }
      return grit;
    }
    function buildFx() {
      if (fx) return fx;
      const rev = ctx.createConvolver(), len = Math.round(ctx.sampleRate * HALL_S), ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
      rev.buffer = ir;
      const revIn = ctx.createGain(), revOut = ctx.createGain(), dly = ctx.createDelay(2), fb = ctx.createGain(), dlyLp = ctx.createBiquadFilter(), dlyIn = ctx.createGain();
      revOut.gain.value = 0.55; fb.gain.value = ECHO_FB; dlyLp.type = 'lowpass'; dlyLp.frequency.value = 3200;
      chain(revIn, rev, revOut, duck);
      chain(dlyIn, dly, dlyLp, fb, dly); dlyLp.connect(duck);
      fx = { revIn, dlyIn, dly };
      setEcho();
      return fx;
    }
    function setEcho() { if (fx) fx.dly.delayTime.setValueAtTime(Math.min(1.9, 3 * 15 / bpm), ctx.currentTime); }
    // the sidechain: a kick pulls the tonal voices down and lets them swell back within the beat
    function pumpAt(t) {
      if (!pump) return;
      const g = duck.gain;
      g.setValueAtTime(1 - pump, t + 0.005); g.setTargetAtTime(1, t + 0.03, 15 / bpm * 0.9);
    }
    let noiseBuf = null;
    const held = [];

    // ---- building blocks ----
    function osc(type, f, t, end) { const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.start(t); if (end) o.stop(end); return o; }
    function noise(t, end) {
      if (!noiseBuf) {
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
      s.start(t, Math.random() * 0.9); s.stop(end);
      return s;
    }
    function filt(type, f, q) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; if (q) b.Q.value = q; return b; }
    // gain that jumps up and dies away
    function decay(t, peak, dur, attack) {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + (attack || 0.003));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      return g;
    }
    const chain = (...n) => { for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]); };
    function sweep(type, f1, f2, t, dur, peak, slide, dest) {
      const o = osc(type, f1, t, t + dur + 0.05);
      o.frequency.exponentialRampToValueAtTime(f2, t + (slide || dur));
      chain(o, decay(t, peak, dur), dest || drumBus);
    }
    function hiss(t, dur, peak, type, f, q, attack, dest) { chain(noise(t, t + dur + 0.05), filt(type, f, q), decay(t, peak, dur, attack), dest || drumBus); }
    // a drum that also sounds into the hall
    function wet(amount) { if (!hall) return null; const g = ctx.createGain(); g.gain.value = amount * hall; g.connect(buildFx().revIn); return g; }

    // ---- drums and percussion: one-shots ----
    const HITS = {
      kick: (t, v) => {
        pumpAt(t);
        if (kit.punch) { sweep('sine', 190, kit.kickF, t, kit.kickDur, 1.05 * v, 0.09); hiss(t, 0.012, 0.3 * v, 'highpass', 3000); sweep('triangle', 1300, 200, t, 0.02, 0.18 * v); return; }
        sweep('sine', kit.kickF * 3.2, kit.kickF, t, kit.kickDur, 1.0 * v, 0.07); sweep('triangle', 900, 120, t, 0.03, 0.25 * v);
      },
      snare: (t, v) => {
        if (kit.crack) {      // drum'n'bass: a bright crack with a short body and a little room
          const w = wet(0.35);
          hiss(t, kit.snare, 1.0 * v, 'highpass', 1800); hiss(t, 0.05, 0.5 * v, 'bandpass', 4200, 1.5); sweep('triangle', 250, 185, t, 0.12, 0.7 * v);
          if (w) hiss(t, 0.1, 0.4 * v, 'highpass', 2000, 0, 0.002, w);
          return;
        }
        hiss(t, kit.snare, 0.9 * v, 'highpass', 1400); sweep('triangle', 210, 150, t, 0.1, 0.6 * v);
      },
      hat: (t, v) => hiss(t, 0.05, 0.4 * v * kit.hat, 'highpass', 7500),
      openhat: (t, v) => hiss(t, 0.3, 0.32 * v * kit.hat, 'highpass', 7000),
      tom: (t, v) => sweep('sine', 210, 100, t, 0.32, 0.85 * v, 0.2),
      crash: (t, v) => { hiss(t, 1.4, 0.55 * v, 'highpass', 4200); hiss(t, 0.5, 0.3 * v, 'bandpass', 9000, 2); },
      clap: (t, v) => {
        const big = kit.bigClap, w = big && wet(0.5);
        [0, 0.011, 0.023].concat(big ? [0.034] : []).forEach(d => hiss(t + d, 0.02, 0.5 * v, 'bandpass', 1500, 1.4));
        hiss(t + 0.03, big ? 0.24 : 0.17, 0.5 * v, 'bandpass', 1400, 1.2);
        if (w) hiss(t + 0.03, 0.12, 0.35 * v, 'bandpass', 1400, 1.2, 0.003, w);
      },
      shaker: (t, v) => hiss(t, 0.09, 0.3 * v, 'bandpass', 6500, 0.9, 0.028),
      tamb: (t, v) => { hiss(t, 0.14, 0.24 * v, 'highpass', 8500); [4300, 5750].forEach(f => chain(osc('square', f, t, t + 0.1), decay(t, 0.03 * v, 0.07), drumBus)); },
      cowbell: (t, v) => { const b = filt('bandpass', 800, 1.2), g = decay(t, 0.22 * v, 0.24); [545, 815].forEach(f => osc('square', f, t, t + 0.3).connect(b)); chain(b, g, drumBus); },
      click: (t, v) => chain(osc('square', 1500, t, t + 0.06), decay(t, 0.3 * v, 0.035), drumBus),
      clickhi: (t, v) => chain(osc('square', 2200, t, t + 0.06), decay(t, 0.4 * v, 0.045), drumBus)
    };

    // ---- keyboard sounds and the bass: a voice is sources → env (written once) → gate (closes on "finger up") ----
    // each builder returns the sources to stop and how long the release takes
    const VOICES = {
      piano(f, t, v, env, midi) {
        const d = Math.max(0.9, Math.min(2.6, 2.4 - (midi - 48) * 0.03));
        const lp = filt('lowpass', Math.min(9000, f * 5 + 1200));
        lp.frequency.exponentialRampToValueAtTime(Math.max(300, f * 1.5), t + 0.7);
        const src = [['triangle', 1, 1], ['sine', 2, 0.28], ['sine', 3, 0.09]].map(([type, m, g]) => { const o = osc(type, f * m, t), a = ctx.createGain(); a.gain.value = g; chain(o, a, lp); return o; });
        env.gain.linearRampToValueAtTime(0.5 * v, t + 0.005); env.gain.exponentialRampToValueAtTime(0.0008, t + d);
        lp.connect(env);
        return { src, rel: 0.14, rev: 0.2 };
      },
      epiano(f, t, v, env) {      // a little FM: the bell in the attack fades into a round tone
        const car = osc('sine', f, t), m = osc('sine', f, t), idx = ctx.createGain();
        idx.gain.setValueAtTime(f * 1.8, t); idx.gain.exponentialRampToValueAtTime(f * 0.2, t + 0.45);
        chain(m, idx); idx.connect(car.frequency);
        env.gain.linearRampToValueAtTime(0.42 * v, t + 0.005); env.gain.exponentialRampToValueAtTime(0.0008, t + 2.4);
        car.connect(env);
        return { src: [car, m], rel: 0.2, rev: 0.18, dly: 0.08 };
      },
      orgel(f, t, v, env) {
        const src = [[1, 0.5], [2, 0.32], [3, 0.16], [4, 0.08]].map(([m, g]) => { const o = osc('sine', f * m, t), a = ctx.createGain(); a.gain.value = g; chain(o, a, env); return o; });
        env.gain.linearRampToValueAtTime(0.3 * v, t + 0.014);
        return { src, rel: 0.07, rev: 0.12 };
      },
      synth(f, t, v, env) {
        const lp = filt('lowpass', 500, 4);
        lp.frequency.linearRampToValueAtTime(3400, t + 0.03); lp.frequency.exponentialRampToValueAtTime(1300, t + 0.45);
        const src = [-8, 8].map(c => { const o = osc('sawtooth', f, t); o.detune.value = c; o.connect(lp); return o; });
        env.gain.linearRampToValueAtTime(0.16 * v, t + 0.012); env.gain.exponentialRampToValueAtTime(0.11 * v, t + 0.5);
        lp.connect(env);
        return { src, rel: 0.18, rev: 0.15, dly: 0.12 };
      },
      glocken(f, t, v, env) {
        const o1 = osc('sine', f * 2, t), o2 = osc('sine', f * 2 * 2.76, t), a = decay(t, 0.3, 0.25, 0.002);
        o1.connect(env); chain(o2, a, env);
        env.gain.linearRampToValueAtTime(0.36 * v, t + 0.003); env.gain.exponentialRampToValueAtTime(0.0008, t + 1.4);
        return { src: [o1, o2], rel: 0.3, rev: 0.22, dly: 0.2 };
      },
      bass(f, t, v, env) {
        const lp = filt('lowpass', bassP.cut * 2.2, bassP.q);
        lp.frequency.exponentialRampToValueAtTime(Math.max(140, bassP.cut * 0.4), t + 0.28);
        const o = osc(bassP.type, f, t), sub = osc('sine', f, t), sg = ctx.createGain();
        sg.gain.value = 0.6;
        o.connect(lp); chain(sub, sg, env); lp.connect(env);
        env.gain.linearRampToValueAtTime(0.42 * v, t + 0.006); env.gain.exponentialRampToValueAtTime(0.26 * v, t + 0.3);
        return { src: [o, sub], rel: 0.09 };
      },
      // ---- the Baukasten's trance sounds ----
      supersaw(f, t, v, env) {     // seven detuned saws: the wall of trance chords
        const lp = filt('lowpass', Math.min(12000, f * 14), 0.7), hp = filt('highpass', 140);
        const src = [-26, -15, -6, 0, 6, 15, 26].map(c => { const o = osc('sawtooth', f, t); o.detune.value = c; o.connect(lp); return o; });
        chain(lp, hp, env);
        env.gain.linearRampToValueAtTime(0.07 * v, t + 0.006); env.gain.setTargetAtTime(0.055 * v, t + 0.04, 0.2);
        return { src, rel: 0.12, rev: 0.3, dly: 0.12 };
      },
      pluck(f, t, v, env) {        // a saw whose filter snaps shut: arpeggios
        const lp = filt('lowpass', Math.min(9000, f * 10 + 1500), 2);
        lp.frequency.setValueAtTime(lp.frequency.value, t); lp.frequency.exponentialRampToValueAtTime(Math.max(220, f * 1.2), t + 0.22);
        const src = [-7, 7].map(c => { const o = osc('sawtooth', f, t); o.detune.value = c; o.connect(lp); return o; });
        env.gain.linearRampToValueAtTime(0.2 * v, t + 0.003); env.gain.exponentialRampToValueAtTime(0.0008, t + 0.6);
        lp.connect(env);
        return { src, rel: 0.1, rev: 0.25, dly: 0.3 };
      },
      pad(f, t, v, env) {          // slow and wide
        const lp = filt('lowpass', Math.min(5000, f * 5), 0.8);
        const src = [-12, 0, 12].map(c => { const o = osc('sawtooth', f, t); o.detune.value = c; o.connect(lp); return o; });
        const tri = osc('triangle', f / 2, t), tg = ctx.createGain(); tg.gain.value = 0.6; chain(tri, tg, lp); src.push(tri);
        env.gain.linearRampToValueAtTime(0.085 * v, t + 0.35);
        lp.connect(env);
        return { src, rel: 0.7, rev: 0.4 };
      },
      lead(f, t, v, env) {         // two saws and a square, a little vibrato once the note stands
        const lp = filt('lowpass', Math.min(10000, f * 8), 1.5), vib = osc('sine', 5.5, t), vg = ctx.createGain();
        vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(f * 0.006, t + 0.35); vib.connect(vg);
        const src = [['sawtooth', -9], ['sawtooth', 9], ['square', 0]].map(([type, c]) => { const o = osc(type, f, t); o.detune.value = c; vg.connect(o.frequency); o.connect(lp); return o; });
        src.push(vib);
        env.gain.linearRampToValueAtTime(0.1 * v, t + 0.008); env.gain.setTargetAtTime(0.08 * v, t + 0.05, 0.15);
        lp.connect(env);
        return { src, rel: 0.15, rev: 0.25, dly: 0.22 };
      },
      sub(f, t, v, env) {
        const o = osc('sine', f, t), o2 = osc('triangle', f * 2, t), g2 = ctx.createGain();
        g2.gain.value = 0.1; chain(o2, g2, env); o.connect(env);
        env.gain.linearRampToValueAtTime(0.5 * v, t + 0.012);
        return { src: [o, o2], rel: 0.08 };
      },
      rollbass(f, t, v, env) {     // short and round: offbeat and rolling bass lines
        const lp = filt('lowpass', 1800, 3), o = osc('sawtooth', f, t), sub = osc('sine', f, t), sg = ctx.createGain();
        lp.frequency.setValueAtTime(1800, t); lp.frequency.exponentialRampToValueAtTime(220, t + 0.09); sg.gain.value = 0.7;
        o.connect(lp); chain(sub, sg, env); lp.connect(env);
        env.gain.linearRampToValueAtTime(0.4 * v, t + 0.004); env.gain.exponentialRampToValueAtTime(0.12 * v, t + 0.12);
        return { src: [o, sub], rel: 0.04 };
      },
      reese(f, t, v, env) {        // two detuned saws that slowly drift against each other, a sub below
        const lp = filt('lowpass', 900, 1.2), lfo = osc('sine', 0.35, t), lg = ctx.createGain();
        lg.gain.value = 350; chain(lfo, lg, lp.frequency);
        const src = [-18, 18].map(c => { const o = osc('sawtooth', f, t); o.detune.value = c; o.connect(lp); return o; });
        const sub = osc('sine', f, t), sg = ctx.createGain();
        sg.gain.value = 0.55; chain(sub, sg, env); lp.connect(env);
        env.gain.linearRampToValueAtTime(0.3 * v, t + 0.012);
        src.push(sub, lfo);
        return { src, rel: 0.08 };
      },
      growl(f, t, v, env) {        // drum'n'bass growl: distorted saw and square, a resonant filter wobbling in sixteenths
        const lp = filt('lowpass', 650, 8), lfo = osc('sine', bpm / 15, t), lg = ctx.createGain(), ws = ctx.createWaveShaper(), mix = ctx.createGain();
        lg.gain.value = 520; chain(lfo, lg, lp.frequency);
        ws.curve = gritCurve(); mix.gain.value = 0.55;
        const o1 = osc('sawtooth', f, t), o2 = osc('square', f * 1.004, t);
        o1.connect(mix); o2.connect(mix); chain(mix, ws, lp, env);
        const sub = osc('sine', f, t), sg = ctx.createGain();
        sg.gain.value = 0.5; chain(sub, sg, env);
        env.gain.linearRampToValueAtTime(0.26 * v, t + 0.01);
        return { src: [o1, o2, sub, lfo], rel: 0.06 };
      },
      acid(f, t, v, env) {         // a saw through a squealing filter
        const lp = filt('lowpass', 300 + 2600 * v, 14), o = osc('sawtooth', f, t);
        lp.frequency.setValueAtTime(lp.frequency.value, t); lp.frequency.exponentialRampToValueAtTime(260, t + 0.18);
        o.connect(lp); lp.connect(env);
        env.gain.linearRampToValueAtTime(0.3 * v, t + 0.004); env.gain.exponentialRampToValueAtTime(0.19 * v, t + 0.2);
        return { src: [o], rel: 0.05, dly: 0.1 };
      }
    };

    function on(sound, midi, t, vel) {
      const env = ctx.createGain(), gate = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      const vo = (VOICES[sound] || VOICES.piano)(mtof(midi), t, vel === undefined ? 1 : vel, env, midi);
      chain(env, gate, duck);
      if (hall) {
        const f = buildFx();
        if (vo.rev) { const g = ctx.createGain(); g.gain.value = vo.rev * hall; chain(gate, g, f.revIn); }
        if (vo.dly) { const g = ctx.createGain(); g.gain.value = vo.dly * Math.min(1, hall); chain(gate, g, f.dlyIn); }
      }
      const h = { done: false, off(at) {
        if (h.done) return;
        h.done = true;
        at = Math.max(at, t + 0.03);
        gate.gain.setValueAtTime(1, at); gate.gain.setTargetAtTime(0, at, vo.rel / 3);
        vo.src.forEach(o => { try { o.stop(at + vo.rel * 2 + 0.05); } catch (e) {} });
        const i = held.indexOf(h); if (i >= 0) held.splice(i, 1);
      } };
      vo.src.forEach(o => o.stop(t + HOLD_MAX + 1));         // the safety net; an earlier off() overrides it
      gate.gain.setValueAtTime(1, t); gate.gain.setTargetAtTime(0, t + HOLD_MAX, 0.1);
      held.push(h);
      if (held.length > MAX_HELD) held[0].off(ctx.currentTime);
      return h;
    }

    return {
      get kit() { return kit; }, held, out: trim,
      setStyle(o) {
        if (!o) return;
        if (KITS[o.kit]) { kit = KITS[o.kit]; drumBus.frequency.setValueAtTime(kit.lp, ctx.currentTime); }
        if (BASSES[o.bass]) bassP = BASSES[o.bass];
        pump = Math.max(0, Math.min(0.8, +o.pump || 0)); hall = Math.max(0, Math.min(1.5, +o.hall || 0));
        if (!pump) { duck.gain.cancelScheduledValues(ctx.currentTime); duck.gain.setValueAtTime(1, ctx.currentTime); }
        if (o.bpm) { bpm = o.bpm; setEcho(); }
        if (hall) buildFx();
      },
      hit(v, t, vel) { if (HITS[v]) HITS[v](Math.max(t, ctx.currentTime), vel === undefined ? 1 : vel); },
      on(sound, midi, t, vel) { return on(sound, midi, Math.max(t, ctx.currentTime), vel); },
      note(sound, midi, t, dur, vel) { t = Math.max(t, ctx.currentTime); on(sound, midi, t, vel).off(t + dur); },
      applause(t, dur) {
        const n = Math.round(dur * 60);
        for (let i = 0; i < n; i++) {
          const at = t + Math.random() * dur, fade = 1 - Math.pow((at - t) / dur, 2);
          chain(noise(at, at + 0.06), filt('bandpass', 900 + Math.random() * 2600, 1.2), decay(at, 0.14 * fade + 0.02, 0.03), drumBus);
        }
      },
      allOff() { held.slice().forEach(h => h.off(ctx.currentTime)); }
    };
  }

  root.BandSynth = { create, KITS, BASSES, MAX_HELD, HOLD_MAX };
})(window);
