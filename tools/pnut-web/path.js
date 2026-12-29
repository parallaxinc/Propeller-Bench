// Stand-in for Node's `path` (POSIX flavour) in the browser build of PNut-TS. Relative paths resolve under /work.
function tidy(parts, absolute) {
  const r = [];
  for (const p of parts) {
    if (!p || p === '.') continue;
    if (p === '..') { if (r.length && r[r.length - 1] !== '..') r.pop(); else if (!absolute) r.push('..'); }
    else r.push(p);
  }
  return r;
}
const path = {
  sep: '/',
  delimiter: ':',
  isAbsolute: p => p.startsWith('/'),
  normalize(p) {
    if (!p) return '.';
    const abs = p.startsWith('/'), trail = p.endsWith('/');
    let s = tidy(p.split('/'), abs).join('/');
    if (!s && !abs) s = '.';
    if (s && trail) s += '/';
    return (abs ? '/' : '') + s;
  },
  join: (...a) => path.normalize(a.filter(x => x !== '').join('/') || '.'),
  resolve(...a) {
    let r = '';
    for (let i = a.length - 1; i >= 0 && !r.startsWith('/'); i--) if (a[i]) r = a[i] + (r ? '/' + r : '');
    if (!r.startsWith('/')) r = '/work' + (r ? '/' + r : '');
    const n = path.normalize(r);
    return n.length > 1 && n.endsWith('/') ? n.slice(0, -1) : n;
  },
  dirname(p) {
    if (!p) return '.';
    const s = p.replace(/\/+$/, ''), i = s.lastIndexOf('/');
    return i < 0 ? '.' : i === 0 ? '/' : s.slice(0, i);
  },
  basename(p, ext) {
    let s = p.replace(/\/+$/, '');
    s = s.slice(s.lastIndexOf('/') + 1);
    if (ext && s.endsWith(ext) && s !== ext) s = s.slice(0, -ext.length);
    return s;
  },
  extname(p) {
    const b = path.basename(p), i = b.lastIndexOf('.');
    return i <= 0 ? '' : b.slice(i);
  },
  relative(from, to) {
    const a = path.resolve(from).split('/').filter(Boolean), b = path.resolve(to).split('/').filter(Boolean);
    let i = 0;
    while (i < a.length && i < b.length && a[i] === b[i]) i++;
    return [...Array(a.length - i).fill('..'), ...b.slice(i)].join('/');
  },
  parse(p) {
    const base = path.basename(p), ext = path.extname(p);
    return { root: p.startsWith('/') ? '/' : '', dir: path.dirname(p), base, ext, name: ext ? base.slice(0, -ext.length) : base };
  },
  format(o) { return (o.dir ? o.dir + '/' : '') + (o.base || (o.name || '') + (o.ext || '')); }
};
path.posix = path;
module.exports = path;
