// Tests for public/core/movaudio.js (the sound out of a phone video, wrapped anew as .m4a and as ADTS) and for
// the way core/mic.js reads a recorded file with it.
// The videos in test-media/ were made with ffmpeg the way an iPhone writes them (QuickTime, AAC mono 44.1 kHz,
// moov after mdat), once with moov in front and stereo 48 kHz, and once without any sound.
// If ffmpeg is installed, the rewrapped sound is also decoded and compared with the original.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const M = require('./public/core/movaudio.js');

let fails = 0, passes = 0;
const ok = (c, msg) => { if (c) passes++; else { fails++; console.log('  ✗ ' + msg); } };
const eq = (a, b, msg) => ok(a === b, msg + ' (got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b) + ')');
const media = (f) => new Uint8Array(fs.readFileSync(path.join(__dirname, 'test-media', f)));
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
const throws = (fn) => { try { fn(); return null; } catch (e) { return e; } };

// ---- the iPhone-like video ----
{
  const buf = media('voice-iphone.mov');
  ok(M.looksLike(buf) && M.looksLike(buf.buffer), 'an iPhone video is an MP4/MOV file');
  ok(!M.looksLike(new Uint8Array([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 0, 0])) && !M.looksLike(new Uint8Array(4)), 'an mp3 or a scrap is not');
  eq(M.brand(buf), 'qt  ', 'QuickTime brand'); eq(M.brand(new Uint8Array(4)), '', 'no brand without ftyp');
  const t = M.extract(buf);
  eq(t.rate, 44100, 'sample rate from the AAC config'); eq(t.channels, 1, 'mono'); eq(t.aot, 2, 'AAC-LC');
  eq(t.frames.length, 45, 'every AAC frame of the sound track (ffprobe counts 45)');
  eq(t.timescale, 44100, 'timescale of the sound track');
  eq(t.deltas.reduce((s, d) => s + d[0], 0), 45, 'one duration per frame');

  // the .m4a: a file of its own, read back it has the same frames
  const m4a = M.toM4A(t), back = M.extract(m4a);
  eq(String.fromCharCode(...m4a.subarray(4, 12)), 'ftypM4A ', 'the .m4a starts with an M4A ftyp');
  ok(back.frames.length === t.frames.length && back.frames.every((f, i) => same(f, t.frames[i])), 'the .m4a holds exactly the same frames');
  ok(back.rate === t.rate && back.channels === t.channels && same(back.asc, t.asc), 'and the same AAC config');
  ok(m4a.length < buf.length, 'without the picture it is smaller');
  eq(M.brand(m4a), 'M4A ', 'and its brand is M4A');

  // ADTS: a 7-byte header before every frame
  const adts = M.toADTS(t);
  eq(adts.length, t.frames.reduce((s, f) => s + f.length + 7, 0), 'ADTS: frames plus 7 bytes each');
  let at = 0, good = true;
  for (const f of t.frames) {
    const len = ((adts[at + 3] & 3) << 11) | (adts[at + 4] << 3) | (adts[at + 5] >> 5);
    if (adts[at] !== 0xff || (adts[at + 1] & 0xf6) !== 0xf0 || len !== f.length + 7 || !same(adts.subarray(at + 7, at + len), f)) good = false;
    if (((adts[at + 2] >> 2) & 15) !== 4 || (((adts[at + 2] & 1) << 2) | (adts[at + 3] >> 6)) !== 1) good = false;   // 44.1 kHz is index 4; mono
    at += len;
  }
  ok(good, 'every ADTS header has the sync word, the right length, rate and channels');
}

// ---- moov in front, stereo ----
{
  const t = M.extract(media('voice-faststart.mov'));
  ok(t.rate === 48000 && t.channels === 2 && t.frames.length === 48, 'moov before mdat, stereo 48 kHz: 48 frames');
  ok(M.extract(M.toM4A(t)).frames.length === 48, 'its .m4a reads back');
}

// ---- what cannot work ----
{
  const e = throws(() => M.extract(media('silent-video.mov')));
  ok(e && e.name === 'NoSound' && /keine Tonspur/.test(e.message) && /vide/.test(e.message), 'a video without a sound track says so (NoSound), and which tracks it has: ' + (e && e.message));
  ok(throws(() => M.extract(new Uint8Array(100))), 'zeros are no movie');
  ok(JSON.stringify(M.tracks(media('voice-iphone.mov'))) === '["vide/avc1","soun/mp4a"]' && M.tracks(media('silent-video.mov')).every(t => !/^soun/.test(t)) && M.tracks(new Uint8Array(100)).length === 0,
    'tracks() lists what a file has (dev-kamera.html tells H.264 from HEVC with it)');
  const cut = media('voice-iphone.mov'), half = cut.subarray(0, cut.length >> 1);
  ok(throws(() => M.extract(half)), 'half a file (moov at the end is missing) fails cleanly');
  ok(throws(() => M.toADTS({ aot: 5, rate: 44100, channels: 2, frames: [] })), 'HE-AAC does not fit into ADTS');
}

// ---- core/mic.js reading a file, with a stand-in decoder that behaves like Safari or Chrome ----
// Safari's decodeAudioData refuses a QuickTime file but reads .m4a; the phone must find that way by itself.
async function micReads(fileName, type, accepts) {
  const vm = require('vm'), tried = [];
  const kindOf = (b) => String.fromCharCode(...b.subarray(4, 8)) === 'ftyp' ? String.fromCharCode(...b.subarray(8, 12)) : b[0] === 0xff ? 'adts' : '?';
  class FakeAudio {
    constructor() { this.state = 'running'; this.sampleRate = 48000; }
    decodeAudioData(buf, ok, no) {
      const kind = kindOf(new Uint8Array(buf)); tried.push(kind);
      setTimeout(() => accepts.includes(kind) ? ok({ length: 4800, sampleRate: 48000, numberOfChannels: 2, getChannelData: () => new Float32Array(4800).fill(0.25) }) : no(Object.assign(new Error('nope'), { name: 'EncodingError' })), 1);
    }
  }
  const box = { navigator: { userAgent: 'test', platform: 'test', maxTouchPoints: 0 }, isSecureContext: false, AudioContext: FakeAudio, module: undefined, console };
  box.window = box;
  vm.createContext(box);
  for (const f of ['public/core/movaudio.js', 'public/core/mic.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, f), 'utf8'), box, { filename: f });
  const bytes = typeof fileName === 'string' ? media(fileName) : fileName;
  const file = { type, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) };
  try { const r = await box.Mic.decodeFile(file); return { r, tried }; } catch (e) { return { e, tried }; }
}
async function micTests() {
  let x = await micReads('voice-iphone.mov', 'video/quicktime', ['M4A ']);
  ok(x.r && x.r.rate === 48000 && x.r.x.length === 4800 && Math.abs(x.r.x[0] - 0.25) < 1e-6, 'Safari-like: an iPhone video is read through the .m4a');
  eq(x.tried.join(), 'M4A ', 'a QuickTime file goes straight to the .m4a');
  x = await micReads('voice-iphone.mov', 'video/quicktime', ['adts']);
  ok(x.r && x.tried.join() === 'M4A ,adts', 'if the .m4a fails too: ADTS');
  x = await micReads(M.toM4A(M.extract(media('voice-faststart.mov'))), 'audio/mp4', ['M4A ']);
  ok(x.r && x.tried.join() === 'M4A ', 'a recorder app\'s .m4a is read as it is, first');
  x = await micReads('voice-faststart.mov', 'video/quicktime', ['qt  ']);
  ok(x.r && x.tried.join() === 'M4A ,adts,qt  ', 'a browser that reads QuickTime itself still gets there');
  x = await micReads('voice-iphone.mov', 'video/quicktime', []);
  ok(x.e && x.e.name === 'EncodingError' && x.tried.length === 3, 'nothing works: an EncodingError after three tries');
  ok(x.e && /video\/quicktime/.test(x.e.detail) && /KB/.test(x.e.detail) && /m4a: EncodingError/.test(x.e.detail) && /adts: EncodingError/.test(x.e.detail) && /direkt: EncodingError/.test(x.e.detail), 'and the detail says what was tried: ' + (x.e && x.e.detail));
  x = await micReads('silent-video.mov', 'video/quicktime', ['M4A ']);
  ok(x.e && x.e.name === 'NoSound' && /keine Tonspur \(vide/.test(x.e.detail) && x.tried.length === 0, 'a video without a sound track: NoSound at once, the detail lists its tracks');
}

// ---- decoded by ffmpeg, if it is there: the rewrapped sound is the original sound ----
let ffmpeg = true;
try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); } catch (e) { ffmpeg = false; }
if (ffmpeg) {
  const tmp = fs.mkdtempSync(path.join(require('os').tmpdir(), 'movaudio-'));
  const pcm = (file) => { const b = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', file, '-f', 'f32le', '-ac', '1', '-ar', '16000', '-'], { maxBuffer: 1e8 }); return new Float32Array(b.buffer, b.byteOffset, b.length >> 2); };
  // the copy has no edit list, so it starts with the encoder's priming: find the best shift, then compare
  const diff = (ref, x) => { let best = Infinity; for (let s = 0; s <= 800; s++) { let d = 0, e = 0; const n = Math.min(ref.length, x.length - s) - 400; for (let i = 400; i < n; i++) { d += Math.abs(ref[i] - x[i + s]); e += Math.abs(ref[i]); } best = Math.min(best, d / e); } return best; };
  for (const f of ['voice-iphone.mov', 'voice-faststart.mov']) {
    const t = M.extract(media(f)), ref = pcm(path.join(__dirname, 'test-media', f));
    fs.writeFileSync(path.join(tmp, 'a.m4a'), M.toM4A(t)); fs.writeFileSync(path.join(tmp, 'a.aac'), M.toADTS(t));
    ok(diff(ref, pcm(path.join(tmp, 'a.m4a'))) < 0.06, f + ': the .m4a sounds like the video');
    ok(diff(ref, pcm(path.join(tmp, 'a.aac'))) < 0.06, f + ': the ADTS stream sounds like the video');
  }
  fs.rmSync(tmp, { recursive: true, force: true });
} else console.log('  (ffmpeg not found: decoding not compared)');

micTests().then(() => {
  console.log((fails ? '✗ ' : '✓ ') + 'movaudio: ' + passes + ' passed, ' + fails + ' failed');
  process.exit(fails ? 1 : 0);
});
