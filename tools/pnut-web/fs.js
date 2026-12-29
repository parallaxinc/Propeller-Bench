// Stand-in for Node's `fs` in the browser build of PNut-TS: files live in a Map (path -> Buffer).
// _files and _put are for the entry (tools/pnut-web/entry.ts), which loads the sources and reads the results.
const { Buffer } = require('./buffer');
const path = require('./path');
const files = new Map();
const key = p => path.resolve(String(p));
const isDir = k => {
  if (k === '/') return true;
  const d = k.endsWith('/') ? k : k + '/';
  for (const f of files.keys()) if (f.startsWith(d)) return true;
  return false;
};
const enoent = p => Object.assign(new Error(`ENOENT: no such file or directory, '${p}'`), { code: 'ENOENT' });
const fs = {
  _files: files,
  _put(p, data) { files.set(key(p), typeof data === 'string' ? Buffer.from(data, 'latin1') : Buffer.from(data)); },
  existsSync: p => { const k = key(p); return files.has(k) || isDir(k); },
  readFileSync(p, opt) {
    const k = key(p);
    if (!files.has(k)) throw enoent(p);
    const b = files.get(k), e = typeof opt === 'string' ? opt : opt && opt.encoding;
    return e ? b.toString(e) : Buffer.from(b);
  },
  writeFileSync(p, data, opt) {
    const e = typeof opt === 'string' ? opt : opt && opt.encoding;
    files.set(key(p), typeof data === 'string' ? Buffer.from(data, e || 'utf8') : Buffer.from(data));
  },
  statSync(p) {
    const k = key(p);
    if (files.has(k)) return { size: files.get(k).length, isFile: () => true, isDirectory: () => false, mtimeMs: 0, mtime: new Date(0) };
    if (isDir(k)) return { size: 0, isFile: () => false, isDirectory: () => true, mtimeMs: 0, mtime: new Date(0) };
    throw enoent(p);
  },
  mkdirSync() {},
  unlinkSync(p) { files.delete(key(p)); },
  rmSync(p) {
    const k = key(p);
    for (const f of [...files.keys()]) if (f === k || f.startsWith(k + '/')) files.delete(f);
  },
  readdirSync(p) {
    const d = key(p).replace(/\/?$/, '/'), names = new Set();
    for (const f of files.keys()) if (f.startsWith(d)) names.add(f.slice(d.length).split('/')[0]);
    return [...names];
  },
  readFile(p, opt, cb) {
    const done = typeof opt === 'function' ? opt : cb;
    try { done(null, fs.readFileSync(p, typeof opt === 'function' ? undefined : opt)); } catch (e) { done(e); }
  },
  createWriteStream(p) {
    let text = '';
    return {
      write(s) { text += s; return true; },
      end() { fs.writeFileSync(p, text); },
      on() { return this; },
      close() { fs.writeFileSync(p, text); }
    };
  }
};
module.exports = fs;
