// Bandsalat's files on the server: the template folder, saved songs and Mitschnitte (recordings of a jam).
//   GET  /api/bandsalat/vorlagen            → { files: ['games/bandsalat/vorlagen/trance.json', …] } (.json, .mid, .midi)
//   GET  /games/bandsalat/vorlagen/<file>   → a file of that folder
//   POST /api/bandsalat/song                → writes a song (JSON) to vorlagen/songs/   → { file }
//   POST /api/bandsalat/mitschnitt?name=&ext= → writes a recording to mitschnitte/       → { url }
//   GET  /mitschnitte/<file>                → the recording, as a download
// Writing needs the screen's secret (header X-Screen-Secret): only the TV that runs the game saves.
// BANDSALAT_VORLAGEN and BANDSALAT_MITSCHNITTE move the folders (the tests use that).
const fs = require('fs');
const path = require('path');

const MAX_SONG = 1 << 20;            // bytes of one saved song
const MAX_TAKE = 400 << 20;          // bytes of one recording (an hour of Opus is about 60 MB)
const MAX_FILES = 500;
const TAKE_TYPES = { webm: 'audio/webm', m4a: 'audio/mp4', ogg: 'audio/ogg' };
const URL_BASE = 'games/bandsalat/vorlagen';

module.exports = function bandsalatStore(o) {
  const VORLAGEN = path.resolve(process.env.BANDSALAT_VORLAGEN || path.join(o.publicDir, 'games', 'bandsalat', 'vorlagen'));
  const SONGS = path.join(VORLAGEN, 'songs');
  const TAKES = path.resolve(process.env.BANDSALAT_MITSCHNITTE || path.join(o.rootDir, 'mitschnitte'));

  const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
  const inside = (dir, p) => p === dir || p.startsWith(dir + path.sep);
  const slug = (s) => String(s || '').toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50);

  function list() {
    const out = [];
    (function walk(dir, rel, depth) {
      let names = [];
      try { names = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
      names.sort((a, b) => a.name.localeCompare(b.name));
      for (const d of names) {
        if (out.length >= MAX_FILES || d.name.startsWith('.')) continue;
        if (d.isDirectory() && depth < 3) walk(path.join(dir, d.name), rel + d.name + '/', depth + 1);
        else if (d.isFile() && /\.(json|midi?)$/i.test(d.name)) out.push(URL_BASE + '/' + rel + d.name);
      }
    })(VORLAGEN, '', 0);
    return out;
  }
  // the body, at most `max` bytes; null when there was more
  function body(req, max, done) {
    const parts = [];
    let n = 0, over = false;
    req.on('data', (c) => { if (over) return; n += c.length; if (n > max) { over = true; return; } parts.push(c); });
    req.on('end', () => done(over ? null : Buffer.concat(parts)));
    req.on('error', () => done(null));
  }
  function count(dir) { try { return fs.readdirSync(dir).length; } catch (e) { return 0; } }

  return function handle(req, res, urlPath) {
    if (urlPath === '/api/bandsalat/vorlagen' && req.method === 'GET') { json(res, 200, { files: list() }); return true; }

    if (urlPath.startsWith('/' + URL_BASE + '/') && req.method === 'GET') {
      let rel;
      try { rel = decodeURIComponent(urlPath.slice(URL_BASE.length + 2)); } catch (e) { res.writeHead(400); res.end(); return true; }
      const file = path.normalize(path.join(VORLAGEN, rel));
      if (!inside(VORLAGEN, file) || !/\.(json|midi?|md)$/i.test(file)) { res.writeHead(404); res.end('Not found'); return true; }
      fs.readFile(file, (err, data) => {
        if (err) { res.writeHead(404); res.end('Not found'); return; }
        res.writeHead(200, { 'Content-Type': /\.json$/i.test(file) ? 'application/json; charset=utf-8' : /\.md$/i.test(file) ? 'text/plain; charset=utf-8' : 'audio/midi' });
        res.end(data);
      });
      return true;
    }

    if (urlPath === '/api/bandsalat/song' && req.method === 'POST') {
      if (!o.isScreen(req.headers['x-screen-secret'])) { json(res, 403, { error: 'nur der Fernseher darf speichern' }); req.resume(); return true; }
      body(req, MAX_SONG, (buf) => {
        let song = null;
        try { song = buf && JSON.parse(buf.toString('utf8')); } catch (e) {}
        if (!song || typeof song !== 'object' || song.bandsalat !== 1 || !song.song) { json(res, 400, { error: 'kein Bandsalat-Song' }); return; }
        if (count(SONGS) >= MAX_FILES) { json(res, 507, { error: 'zu viele Songs' }); return; }
        const name = (slug(song.name) || 'song') + '.json';
        try {
          fs.mkdirSync(SONGS, { recursive: true });
          fs.writeFileSync(path.join(SONGS, name), JSON.stringify(song, null, 1));
        } catch (e) { json(res, 500, { error: e.message }); return; }
        json(res, 200, { file: URL_BASE + '/songs/' + name });
      });
      return true;
    }

    if (urlPath === '/api/bandsalat/mitschnitt' && req.method === 'POST') {
      if (!o.isScreen(req.headers['x-screen-secret'])) { json(res, 403, { error: 'nur der Fernseher darf speichern' }); req.resume(); return true; }
      const q = new URLSearchParams(req.url.split('?')[1] || ''), ext = q.get('ext'), name = slug(q.get('name')) || 'bandsalat';
      if (!TAKE_TYPES[ext]) { json(res, 400, { error: 'unbekanntes Format' }); req.resume(); return true; }
      body(req, MAX_TAKE, (buf) => {
        if (!buf || !buf.length) { json(res, 413, { error: 'leer oder zu groß' }); return; }
        if (count(TAKES) >= MAX_FILES) { json(res, 507, { error: 'zu viele Mitschnitte' }); return; }
        const file = name + '.' + ext;
        try {
          fs.mkdirSync(TAKES, { recursive: true });
          fs.writeFileSync(path.join(TAKES, file + '.part'), buf);
          fs.renameSync(path.join(TAKES, file + '.part'), path.join(TAKES, file));
        } catch (e) { json(res, 500, { error: e.message }); return; }
        json(res, 200, { url: '/mitschnitte/' + file, bytes: buf.length });
      });
      return true;
    }

    if (urlPath.startsWith('/mitschnitte/') && req.method === 'GET') {
      const name = path.basename(urlPath), m = /^[a-z0-9-]+\.(webm|m4a|ogg)$/.exec(name);
      if (!m) { res.writeHead(404); res.end('Not found'); return true; }
      const file = path.join(TAKES, name);
      fs.stat(file, (err, st) => {
        if (err || !st.isFile()) { res.writeHead(404); res.end('Not found'); return; }
        res.writeHead(200, { 'Content-Type': TAKE_TYPES[m[1]], 'Content-Length': st.size, 'Content-Disposition': 'attachment; filename="' + name + '"' });
        fs.createReadStream(file).pipe(res);
      });
      return true;
    }
    return false;
  };
};
