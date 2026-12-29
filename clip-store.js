// Fotosalat's video clips on the server. A clip never travels through the game's WebSocket: a video of a few
// megabytes as one text message would hold up every tap and vote of every phone while it passes, and building that
// text costs an iPhone the memory it is short of anyway. So the phone uploads the file as it is (a plain HTTP POST,
// with a progress bar), tells the TV the clip's name over the socket, and the TV plays it from here.
//   POST /api/clip                        → { clip, size }  the body is the video. From a phone (X-Device-Id and
//                                           X-Device-Secret, as the server handed them out) or the screen (X-Screen-Secret)
//   GET  /clips/<clip>                    → the video, with Range requests (seeking; Safari plays nothing without)
//   POST /api/clips/drop   {clips}        → {}               screen only: these clips are not needed any more
//   POST /api/clips/keep   {title, items} → { dir, files }   screen only (💾): copies [{clip, name}] into
//                                           videos/<title>-<date>/ on this computer, in this order
//   POST /api/clip/test                   → { bytes, ms }    dev-kamera.html: how fast does this phone upload? Thrown away
// Clips live in a temporary folder of this server run and are gone when it stops. Limits: CLIP_MAX bytes per clip,
// CLIP_TOTAL for all of them (the oldest go first), MAX_AGE. CLIP_KEEP_DIR moves the 💾 folder (the tests use that).
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const MAX = +process.env.CLIP_MAX || 250 << 20;          // a phone's 4K minute is about 350 MB; 30 s of full HD about 60 MB
const MAX_TOTAL = +process.env.CLIP_TOTAL || 3 * 1024 ** 3;
const MAX_COUNT = 400;
const MAX_AGE = 12 * 3600e3;
const MAX_JSON = 64 << 10;
// what a phone hands over, and what the TV is told it is. A QuickTime file (iPhone) is served as MP4: it is the
// same family of container, and browsers that shrug at video/quicktime play it as video/mp4.
const TYPES = { 'video/mp4': ['.mp4', 'video/mp4'], 'video/quicktime': ['.mov', 'video/mp4'], 'video/webm': ['.webm', 'video/webm'],
  'video/3gpp': ['.3gp', 'video/3gpp'], 'video/x-matroska': ['.mkv', 'video/webm'] };
const ID = /^[A-Za-z0-9_-]{16,40}$/;

module.exports = function clipStore(o) {
  const KEEP = path.resolve(process.env.CLIP_KEEP_DIR || path.join(o.rootDir, 'videos'));
  // left over from a server run that did not get to clean up (killed, crashed): older than a day, it is nobody's
  try {
    for (const d of fs.readdirSync(os.tmpdir())) {
      if (!d.startsWith('party-hub-clips-')) continue;
      const p = path.join(os.tmpdir(), d);
      try { if (Date.now() - fs.statSync(p).mtimeMs > 24 * 3600e3) fs.rmSync(p, { recursive: true, force: true }); } catch (e) {}
    }
  } catch (e) {}
  const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'party-hub-clips-'));
  const wipe = () => { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {} };
  process.on('exit', wipe);
  for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => { wipe(); process.exit(sig === 'SIGINT' ? 130 : 143); });

  const clips = new Map();       // clip → { file, mime, ext, size, at }
  let total = 0;
  function drop(id) {
    const c = clips.get(id);
    if (!c) return;
    clips.delete(id); total -= c.size;
    fs.unlink(c.file, () => {});
  }
  // the oldest go first when there are too many, too big together, or too old
  function trim() {
    const now = Date.now();
    for (const [id, c] of clips) if (total > MAX_TOTAL || clips.size > MAX_COUNT || now - c.at > MAX_AGE) drop(id); else break;
  }
  setInterval(trim, 10 * 60e3).unref();

  const json = (res, code, obj) => { if (res.headersSent) return; res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
  function body(req, done) {
    const parts = [];
    let n = 0, over = false;
    req.on('data', (c) => { if (over) return; n += c.length; if (n > MAX_JSON) { over = true; return; } parts.push(c); });
    req.on('end', () => { if (over) return done(null); try { done(JSON.parse(Buffer.concat(parts).toString('utf8'))); } catch (e) { done(null); } });
    req.on('error', () => done(null));
  }
  const slug = (s) => String(s || '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  const screen = (req) => o.isScreen(req.headers['x-screen-secret']);
  const phone = (req) => o.isPhone(parseInt(req.headers['x-device-id'], 10), req.headers['x-device-secret']);

  function upload(req, res) {
    const type = TYPES[String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase()];
    if (!type) { req.resume(); json(res, 415, { error: 'type' }); return; }
    if (+req.headers['content-length'] > MAX) { req.resume(); json(res, 413, { error: 'size', max: MAX }); return; }
    const id = crypto.randomBytes(16).toString('base64url'), file = path.join(DIR, id + type[0]);
    const out = fs.createWriteStream(file, { flags: 'wx' });
    let n = 0, failed = false;
    const fail = (code, err) => {
      if (failed) return;
      failed = true;
      req.unpipe(out); out.destroy(); fs.unlink(file, () => {});
      json(res, code, { error: err, max: MAX });
      req.resume();
    };
    req.on('data', (c) => { n += c.length; if (n > MAX) fail(413, 'size'); });
    req.on('aborted', () => fail(400, 'aborted'));
    req.on('error', () => fail(400, 'aborted'));
    out.on('error', () => fail(500, 'disk'));
    out.on('finish', () => {
      if (failed) return;
      if (!n) { fs.unlink(file, () => {}); json(res, 400, { error: 'empty' }); return; }
      clips.set(id, { file, mime: type[1], ext: type[0], size: n, at: Date.now() });
      total += n; trim();
      json(res, 200, { clip: id, size: n });
    });
    req.pipe(out);
  }

  function serve(req, res, id) {
    const c = ID.test(id) && clips.get(id);
    if (!c) { res.writeHead(404); res.end('Not found'); return; }
    const head = { 'Content-Type': c.mime, 'Accept-Ranges': 'bytes' };
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || '').trim());
    let start = 0, end = c.size - 1, code = 200;
    if (m && (m[1] !== '' || m[2] !== '')) {
      if (m[1] === '') { start = Math.max(0, c.size - +m[2]); }          // the last n bytes
      else { start = +m[1]; if (m[2] !== '') end = Math.min(+m[2], c.size - 1); }
      if (start > end || start >= c.size) { res.writeHead(416, { 'Content-Range': 'bytes */' + c.size }); res.end(); return; }
      code = 206; head['Content-Range'] = 'bytes ' + start + '-' + end + '/' + c.size;
    }
    head['Content-Length'] = end - start + 1;
    res.writeHead(code, head);
    if (req.method === 'HEAD') { res.end(); return; }
    const s = fs.createReadStream(c.file, { start, end });
    s.on('error', () => res.destroy());
    s.pipe(res);
  }

  function keep(req, res) {
    body(req, async (b) => {
      const items = b && Array.isArray(b.items) ? b.items.filter(it => it && clips.has(it.clip)) : [];
      if (!items.length) { json(res, 400, { error: 'nothing' }); return; }
      const d = new Date(), two = (x) => String(x).padStart(2, '0');
      const base = (slug(b.title) || 'fotosalat') + '-' + d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + '-' + two(d.getHours()) + two(d.getMinutes());
      try {
        fs.mkdirSync(KEEP, { recursive: true });
        let name = base, k = 2;
        while (fs.existsSync(path.join(KEEP, name))) name = base + '-' + k++;
        fs.mkdirSync(path.join(KEEP, name));
        let i = 0;
        for (const it of items) {
          const c = clips.get(it.clip);
          if (!c) continue;
          i++;
          await fs.promises.copyFile(c.file, path.join(KEEP, name, two(i) + (slug(it.name) ? '-' + slug(it.name) : '') + c.ext));
        }
        json(res, 200, { dir: path.relative(o.rootDir, path.join(KEEP, name)) || name, files: i });
      } catch (e) { json(res, 500, { error: 'disk' }); }
    });
  }

  // how fast is this phone's upload? Counted and thrown away
  function test(req, res) {
    let n = 0, t0 = 0, over = false;
    req.on('data', (c) => { if (!t0) t0 = Date.now(); n += c.length; if (n > MAX && !over) { over = true; json(res, 413, { error: 'size', max: MAX }); } });
    req.on('end', () => json(res, 200, { bytes: n, ms: t0 ? Date.now() - t0 : 0 }));
    req.on('error', () => {});
  }

  return function handle(req, res, urlPath) {
    if (urlPath.startsWith('/clips/') && (req.method === 'GET' || req.method === 'HEAD')) { serve(req, res, urlPath.slice(7)); return true; }
    if (req.method !== 'POST' || !urlPath.startsWith('/api/clip')) return false;
    if (urlPath === '/api/clip/test') { test(req, res); return true; }
    if (urlPath === '/api/clip') {
      if (!phone(req) && !screen(req)) { req.resume(); json(res, 403, { error: 'who' }); return true; }
      upload(req, res); return true;
    }
    if (urlPath === '/api/clips/drop' || urlPath === '/api/clips/keep') {
      if (!screen(req)) { req.resume(); json(res, 403, { error: 'who' }); return true; }
      if (urlPath === '/api/clips/keep') keep(req, res);
      else body(req, (b) => { (b && Array.isArray(b.clips) ? b.clips : []).forEach(id => { if (typeof id === 'string') drop(id); }); json(res, 200, {}); });
      return true;
    }
    return false;
  };
};
