// Is vendor/openspin.browser.js (OpenSpin as WebAssembly) the compiler OpenSpin is natively? Every .spin file
// under a folder is compiled both ways - the native openspin run in the file's own folder, the WebAssembly one
// given that folder's files - and the exit status, the text printed and the binary must be the same.
//   node tests/openspin-compare.js <native openspin> <folder of .spin files> [--eeprom] [--unused]
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync } = require('child_process');
const OpenSpin = require('../vendor/openspin.browser.js');
const [native, dir] = process.argv.slice(2), flags = process.argv.slice(4);
const mode = flags.includes('--eeprom') ? '-e' : '-b', extra = flags.includes('--unused') ? ['-u'] : [];
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : /\.spin$/i.test(e.name) ? [path.join(d, e.name)] : []);
const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'osc-')), 'out');
const banner = t => t.replace(/^Version .*$/m, 'Version');
let same = 0, ok = 0, bad = [], t0 = Date.now(), tw = 0;
const dirCache = new Map();
for (const f of walk(dir)) {
  const d = path.dirname(f), name = path.basename(f);
  try { fs.unlinkSync(tmp); } catch {}
  const n = spawnSync(native, [mode, ...extra, '-o', tmp, name], { cwd: d, encoding: 'utf8', timeout: 20000 });
  const nb = fs.existsSync(tmp) ? fs.readFileSync(tmp) : null;
  if (!dirCache.has(d)) { const m = new Map(); for (const e of fs.readdirSync(d, { withFileTypes: true })) if (e.isFile()) m.set(e.name, { name: e.name, bytes: new Uint8Array(fs.readFileSync(path.join(d, e.name))) }); dirCache.set(d, m); if (dirCache.size > 4) dirCache.delete(dirCache.keys().next().value); }
  let w, err = null; const t = Date.now();
  try { w = OpenSpin.run([mode, ...extra, '-o', '__out__', name], dirCache.get(d), true); } catch (e) { err = String(e); w = { code: -1, out: err, written: new Map() }; }
  tw += Date.now() - t;
  const wb = w.written.get('__out__') ? Buffer.from(w.written.get('__out__').bytes) : null;
  const eq = n.status === w.code && banner(n.stdout) === banner(w.out) && (nb === null) === (wb === null) && (!nb || nb.equals(wb));
  if (eq) { same++; if (n.status === 0 && nb) ok++; } else bad.push({ f, ns: n.status, ws: w.code, nb: nb && nb.length, wb: wb && wb.length, no: n.stdout.slice(-200), wo: w.out.slice(-200), err });
}
console.log(`${same} of ${same + bad.length} files the same both ways (${ok} of them compile to a binary; the rest stop with the same error text); WebAssembly time ${tw} ms, all ${Date.now() - t0} ms`);
for (const b of bad.slice(0, 20)) console.log(JSON.stringify(b).slice(0, 700));
process.exit(bad.length ? 1 : 0);
