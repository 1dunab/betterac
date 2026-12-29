// Party Hub: takes the sound out of a phone video so the browser can read it.
// An iPhone hands the page its videos as QuickTime .mov files, and Safari's decodeAudioData does not open that
// container (an Android .mp4 it does). The sound inside is plain AAC, though. This file finds the AAC track of an
// MP4/MOV file and wraps its frames anew: as a small audio-only .m4a (toM4A) or as an ADTS stream (toADTS),
// both of which every browser decodes. No DOM and no WebAudio, so it runs in Node (test-movaudio.js).
// Loaded by the controller page before core/mic.js.
(function (root) {
  'use strict';
  const RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
  const fourcc = (b, at) => String.fromCharCode(b[at], b[at + 1], b[at + 2], b[at + 3]);

  function fail(why) { const e = new Error(why); e.name = 'MovAudioError'; return e; }

  // the boxes between `from` and `to`: [{ type, at (start of the box), body (start of its content), end }]
  function boxes(b, dv, from, to) {
    const out = [];
    let at = from;
    while (at + 8 <= to) {
      let size = dv.getUint32(at), body = at + 8;
      const type = fourcc(b, at + 4);
      if (size === 1) {                       // 64-bit size
        if (at + 16 > to) break;
        size = dv.getUint32(at + 8) * 4294967296 + dv.getUint32(at + 12); body = at + 16;
      } else if (size === 0) size = to - at;  // up to the end
      if (size < body - at || at + size > to) break;
      out.push({ type, at, body, end: at + size });
      at += size;
    }
    return out;
  }
  const child = (b, dv, box, type) => boxes(b, dv, box.body, box.end).find(x => x.type === type) || null;
  function path(b, dv, box, types) { let x = box; for (const t of types) { x = x && child(b, dv, x, t); } return x; }

  // MPEG-4 descriptors have a tag byte and a length of 1 to 4 bytes, 7 bits each
  function descriptor(b, at, end) {
    if (at + 2 > end) return null;
    const tag = b[at]; let len = 0, i = at + 1;
    for (let k = 0; k < 4 && i < end; k++) { const v = b[i++]; len = (len << 7) | (v & 127); if (!(v & 128)) break; }
    return { tag, body: i, end: Math.min(end, i + len) };
  }
  // the AudioSpecificConfig inside an esds box (ES_Descriptor → DecoderConfigDescriptor → DecoderSpecificInfo)
  function ascFromEsds(b, at, end) {
    const es = descriptor(b, at + 4, end);              // after version and flags
    if (!es || es.tag !== 3) return null;
    let p = es.body + 2; const flags = b[p++];
    if (flags & 128) p += 2;                            // depends on another stream
    if (flags & 64) p += 1 + b[p];                      // URL
    if (flags & 32) p += 2;                             // OCR stream
    const dc = descriptor(b, p, es.end);
    if (!dc || dc.tag !== 4) return null;
    const oti = b[dc.body];
    const ds = descriptor(b, dc.body + 13, dc.end);
    if (!ds || ds.tag !== 5) return null;
    return { oti, asc: b.slice(ds.body, ds.end) };
  }
  // what the first bytes of an AudioSpecificConfig say
  function readAsc(asc) {
    let bit = 0;
    const read = (n) => { let v = 0; for (let i = 0; i < n; i++, bit++) v = (v << 1) | ((asc[bit >> 3] >> (7 - (bit & 7))) & 1); return v; };
    if (asc.length < 2) return null;
    let aot = read(5); if (aot === 31) aot = 32 + read(6);
    const sfi = read(4), rate = sfi === 15 ? read(24) : RATES[sfi];
    const channels = read(4);
    return { aot, sfi, rate, channels };
  }
  // look for a box of this type anywhere inside [from, to): QuickTime puts the esds in a 'wave' box, MP4 does not
  function find(b, dv, from, to, type) {
    for (let i = from; i + 8 <= to; i++) {
      if (b[i + 4] === type.charCodeAt(0) && b[i + 5] === type.charCodeAt(1) && b[i + 6] === type.charCodeAt(2) && b[i + 7] === type.charCodeAt(3)) {
        const size = dv.getUint32(i);
        if (size >= 12 && i + size <= to) return { at: i, body: i + 8, end: i + size };
      }
    }
    return null;
  }

  // Is this an MP4 or QuickTime file at all? (ftyp, or a movie that starts with one of the usual boxes)
  function looksLike(buf) {
    const b = new Uint8Array(buf.buffer ? buf.buffer : buf, buf.byteOffset || 0, Math.min(12, buf.byteLength));
    if (b.length < 8) return false;
    return ['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip'].includes(fourcc(b, 4));
  }

  // the ftyp's major brand: 'qt  ' for QuickTime (iPhone), 'isom', 'mp42', 'M4A ' …; '' without ftyp
  function brand(buf) {
    const b = new Uint8Array(buf.buffer ? buf.buffer : buf, buf.byteOffset || 0, Math.min(12, buf.byteLength));
    return b.length >= 12 && fourcc(b, 4) === 'ftyp' ? fourcc(b, 8) : '';
  }

  // The first AAC sound track: { rate, channels, aot, asc, timescale, frames: [Uint8Array], deltas: [[count, delta]] }
  function extract(buf) {
    const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const top = boxes(b, dv, 0, b.length), moov = top.find(x => x.type === 'moov');
    if (!moov) throw fail(top.length ? 'kein moov' : 'kein MP4/MOV');
    const kinds = [];
    for (const trak of boxes(b, dv, moov.body, moov.end).filter(x => x.type === 'trak')) {
      const mdia = child(b, dv, trak, 'mdia'), hdlr = mdia && child(b, dv, mdia, 'hdlr');
      if (!hdlr) continue;
      const handler = fourcc(b, hdlr.body + 8);
      const stbl = path(b, dv, mdia, ['minf', 'stbl']), stsd = stbl && child(b, dv, stbl, 'stsd');
      const entry = stsd && boxes(b, dv, stsd.body + 8, stsd.end)[0];
      kinds.push(handler + (entry ? '/' + entry.type : ''));
      if (handler !== 'soun' || !entry || entry.type !== 'mp4a') continue;
      const esds = find(b, dv, entry.body, entry.end, 'esds'), cfg = esds && ascFromEsds(b, esds.body, esds.end);
      if (!cfg || cfg.oti !== 0x40 && cfg.oti !== 0x66 && cfg.oti !== 0x67) continue;      // MPEG-4 or MPEG-2 AAC
      const info = readAsc(cfg.asc);
      if (!info || !info.rate) continue;
      const mdhd = child(b, dv, mdia, 'mdhd'), v1 = mdhd && b[mdhd.body] === 1;
      const timescale = mdhd ? dv.getUint32(mdhd.body + (v1 ? 20 : 12)) : info.rate;

      // sample tables: sizes, chunk offsets, samples per chunk, durations
      const stsz = child(b, dv, stbl, 'stsz'), stco = child(b, dv, stbl, 'stco'), co64 = child(b, dv, stbl, 'co64');
      const stsc = child(b, dv, stbl, 'stsc'), stts = child(b, dv, stbl, 'stts');
      if (!stsz || !(stco || co64) || !stsc) throw fail('Tonspur ohne Tabellen');
      const fixed = dv.getUint32(stsz.body + 4), n = dv.getUint32(stsz.body + 8);
      const size = (i) => fixed || dv.getUint32(stsz.body + 12 + 4 * i);
      const nc = dv.getUint32((stco || co64).body + 4);
      const offset = (i) => stco ? dv.getUint32(stco.body + 8 + 4 * i) : dv.getUint32(co64.body + 8 + 8 * i) * 4294967296 + dv.getUint32(co64.body + 12 + 8 * i);
      const ns = dv.getUint32(stsc.body + 4), runs = [];
      for (let i = 0; i < ns; i++) { const p = stsc.body + 8 + 12 * i; runs.push({ first: dv.getUint32(p), per: dv.getUint32(p + 4) }); }
      const frames = [];
      let s = 0;
      for (let r = 0; r < runs.length && s < n; r++) {
        const last = r + 1 < runs.length ? runs[r + 1].first - 1 : nc;
        for (let ch = runs[r].first; ch <= last && s < n; ch++) {
          let at = offset(ch - 1);
          for (let k = 0; k < runs[r].per && s < n; k++, s++) {
            const len = size(s);
            if (at + len > b.length) throw fail('Datei abgeschnitten');
            frames.push(b.subarray(at, at + len)); at += len;
          }
        }
      }
      if (!frames.length) throw fail('Tonspur leer');
      const deltas = [];
      if (stts) { const k = dv.getUint32(stts.body + 4); for (let i = 0; i < k; i++) deltas.push([dv.getUint32(stts.body + 8 + 8 * i), dv.getUint32(stts.body + 12 + 8 * i)]); }
      if (!deltas.length) deltas.push([frames.length, 1024]);
      return { rate: info.rate, channels: info.channels, aot: info.aot, asc: cfg.asc, timescale, frames, deltas };
    }
    // no sound track at all (the phone filmed without its microphone): a reason of its own, the phone says what to check
    const e = fail((kinds.some(k => k.indexOf('soun') === 0) ? 'kein AAC-Ton' : 'keine Tonspur') + ' (' + (kinds.join(', ') || 'keine Spuren') + ')');
    if (!kinds.some(k => k.indexOf('soun') === 0)) e.name = 'NoSound';
    throw e;
  }

  // ---------- writing ----------
  function writer(n) {
    const b = new Uint8Array(n), dv = new DataView(b.buffer); let at = 0;
    return {
      b, get at() { return at; },
      u8(v) { b[at++] = v; }, u16(v) { dv.setUint16(at, v); at += 2; }, u32(v) { dv.setUint32(at, v >>> 0); at += 4; },
      str(s) { for (let i = 0; i < s.length; i++) b[at++] = s.charCodeAt(i); },
      bytes(x) { b.set(x, at); at += x.length; }, zero(k) { at += k; },
      box(type, fn) { const start = at; at += 4; this.str(type); fn(); dv.setUint32(start, at - start); },
      full(type, version, flags, fn) { this.box(type, () => { this.u32((version << 24) | flags); fn(); }); }
    };
  }
  const MATRIX = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000];
  // a descriptor with a 4-byte length, as most muxers write them
  function desc(w, tag, len, fn) { w.u8(tag); w.u8(0x80 | (len >> 21) & 127); w.u8(0x80 | (len >> 14) & 127); w.u8(0x80 | (len >> 7) & 127); w.u8(len & 127); fn(); }

  // an audio-only .m4a: ftyp, moov (one track, one chunk), mdat
  function toM4A(t) {
    const n = t.frames.length, data = t.frames.reduce((s, f) => s + f.length, 0);
    const duration = t.deltas.reduce((s, d) => s + d[0] * d[1], 0), rate16 = Math.min(65535, t.rate);
    const w = writer(1024 + 8 * t.deltas.length + 4 * n + t.asc.length + data);
    let stcoAt = 0;
    w.box('ftyp', () => { w.str('M4A '); w.u32(0); w.str('M4A '); w.str('mp42'); w.str('isom'); });
    w.box('moov', () => {
      w.full('mvhd', 0, 0, () => { w.u32(0); w.u32(0); w.u32(t.timescale); w.u32(duration); w.u32(0x10000); w.u16(0x100); w.zero(10); MATRIX.forEach(v => w.u32(v)); w.zero(24); w.u32(2); });
      w.box('trak', () => {
        w.full('tkhd', 0, 7, () => { w.u32(0); w.u32(0); w.u32(1); w.u32(0); w.u32(duration); w.zero(8); w.u16(0); w.u16(0); w.u16(0x100); w.u16(0); MATRIX.forEach(v => w.u32(v)); w.u32(0); w.u32(0); });
        w.box('mdia', () => {
          w.full('mdhd', 0, 0, () => { w.u32(0); w.u32(0); w.u32(t.timescale); w.u32(duration); w.u16(0x55c4); w.u16(0); });
          w.full('hdlr', 0, 0, () => { w.u32(0); w.str('soun'); w.zero(12); w.str('Sound'); w.u8(0); });
          w.box('minf', () => {
            w.full('smhd', 0, 0, () => { w.u16(0); w.u16(0); });
            w.box('dinf', () => w.full('dref', 0, 0, () => { w.u32(1); w.full('url ', 0, 1, () => {}); }));
            w.box('stbl', () => {
              w.full('stsd', 0, 0, () => {
                w.u32(1);
                w.box('mp4a', () => {
                  w.zero(6); w.u16(1); w.zero(8); w.u16(t.channels || 2); w.u16(16); w.u16(0); w.u16(0); w.u32(rate16 * 65536);
                  w.full('esds', 0, 0, () => {
                    const dsi = 5 + t.asc.length, dcd = 13 + dsi, esd = 3 + 5 + dcd + 5 + 1;
                    desc(w, 3, esd, () => {
                      w.u16(1); w.u8(0);
                      desc(w, 4, dcd, () => { w.u8(0x40); w.u8(0x15); w.u8(0); w.u16(0x1800); w.u32(128000); w.u32(128000); desc(w, 5, t.asc.length, () => w.bytes(t.asc)); });
                      desc(w, 6, 1, () => w.u8(2));
                    });
                  });
                });
              });
              w.full('stts', 0, 0, () => { w.u32(t.deltas.length); t.deltas.forEach(d => { w.u32(d[0]); w.u32(d[1]); }); });
              w.full('stsc', 0, 0, () => { w.u32(1); w.u32(1); w.u32(n); w.u32(1); });
              w.full('stsz', 0, 0, () => { w.u32(0); w.u32(n); t.frames.forEach(f => w.u32(f.length)); });
              w.full('stco', 0, 0, () => { w.u32(1); stcoAt = w.at; w.u32(0); });
            });
          });
        });
      });
    });
    const mdat = w.at;
    w.box('mdat', () => t.frames.forEach(f => w.bytes(f)));
    new DataView(w.b.buffer).setUint32(stcoAt, mdat + 8);
    return w.b.slice(0, w.at);
  }

  // the same frames as ADTS: a 7-byte header before each. Only for the plain AAC kinds (Main, LC, SSR, LTP)
  function toADTS(t) {
    if (!(t.aot >= 1 && t.aot <= 4)) throw fail('AAC-Art ' + t.aot + ' passt nicht in ADTS');
    const sfi = RATES.indexOf(t.rate), ch = t.channels;
    if (sfi < 0 || !(ch >= 1 && ch <= 7)) throw fail('ADTS: ' + t.rate + ' Hz / ' + ch + ' Kanäle');
    const out = new Uint8Array(t.frames.reduce((s, f) => s + f.length + 7, 0));
    let at = 0;
    for (const f of t.frames) {
      const len = f.length + 7;
      out[at] = 0xff; out[at + 1] = 0xf1;
      out[at + 2] = ((t.aot - 1) << 6) | (sfi << 2) | (ch >> 2);
      out[at + 3] = ((ch & 3) << 6) | (len >> 11);
      out[at + 4] = (len >> 3) & 255;
      out[at + 5] = ((len & 7) << 5) | 0x1f;
      out[at + 6] = 0xfc;
      out.set(f, at + 7); at += len;
    }
    return out;
  }

  // which tracks a MP4/MOV file has, as handler/codec: ['vide/avc1', 'soun/mp4a'] (dev-kamera.html: H.264 or HEVC?)
  function tracks(buf) {
    const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const moov = boxes(b, dv, 0, b.length).find(x => x.type === 'moov'), out = [];
    if (!moov) return out;
    for (const trak of boxes(b, dv, moov.body, moov.end).filter(x => x.type === 'trak')) {
      const mdia = child(b, dv, trak, 'mdia'), hdlr = mdia && child(b, dv, mdia, 'hdlr');
      if (!hdlr) continue;
      const stbl = path(b, dv, mdia, ['minf', 'stbl']), stsd = stbl && child(b, dv, stbl, 'stsd');
      const entry = stsd && boxes(b, dv, stsd.body + 8, stsd.end)[0];
      out.push(fourcc(b, hdlr.body + 8) + (entry ? '/' + entry.type : ''));
    }
    return out;
  }

  const api = { looksLike, brand, extract, toM4A, toADTS, readAsc, tracks };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.MovAudio = api;
})(typeof window !== 'undefined' ? window : globalThis);
