// compile every .spin2 the project has with two compiler bundles and compare everything they return
// (binary, listing, output, written files, lineMap), each plain / with DEBUG / with flash.
//   node tools/pnut-web/compare-bundles.js <bundle A> <bundle B> [examples shown per kind of difference]
// For a compiler update: keep the old vendor/pnut-ts.browser.js, build the new one, compare. Binaries and the
// lineMap should not differ unless the PNut-TS changelog says why.
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
const R = path.join(__dirname, '..', '..') + path.sep;
const load = f => { const sb = { console, TextEncoder, TextDecoder, atob, btoa, performance, queueMicrotask, BigInt, Uint8Array, setTimeout }; sb.globalThis = sb; vm.createContext(sb); vm.runInContext(fs.readFileSync(f, 'utf8'), sb); return sb.PNutTS; };
const A = load(process.argv[2]), B = load(process.argv[3]);
const dirs = ['bench', 'samples', 'tests/bench', 'tests/dbg', 'tests/fixtures', 'tests/ntsc', 'tests/sim', 'tests/vga', '../..'];
const h = v => v === undefined ? 'undef' : crypto.createHash('sha1').update(typeof v === 'string' ? v : Buffer.from(v)).digest('hex').slice(0, 10);
const sum = r => ({ ok: r.ok, binary: h(r.binary), n: r.binary ? r.binary.length : 0, listing: h(r.listing), output: r.output, lineMap: h(JSON.stringify(r.lineMap || null)), files: Object.keys(r.files).sort().map(k => k + ':' + h(r.files[k])).join(' '), flash: h(r.flashLoader) });
(async () => {
  let n = 0, same = 0, okA = 0, okB = 0, tA = 0, tB = 0; const diffs = {};
  for (const d of dirs) {
    const dir = path.join(R, d), all = {};
    for (const f of fs.readdirSync(dir)) if (/\.(spin2|bmp|bin|dat|txt)$/i.test(f) && fs.statSync(path.join(dir, f)).size < 3e6) all[f] = new Uint8Array(fs.readFileSync(path.join(dir, f)));
    for (const top of Object.keys(all).filter(f => f.endsWith('.spin2'))) for (const opt of [{}, { debug: true }, { flash: true }]) {
      let t = performance.now(); const a = sum(await A.compile(all, top, opt)); tA += performance.now() - t;
      t = performance.now(); const b = sum(await B.compile(all, top, opt)); tB += performance.now() - t;
      n++; okA += a.ok; okB += b.ok;
      const bad = Object.keys(a).filter(k => a[k] !== b[k]);
      if (!bad.length) same++;
      else { const key = bad.join(','); (diffs[key] ||= []).push(`${d}/${top} ${JSON.stringify(opt)}` + (bad.includes('output') ? `\n      A: ${a.output.trim().split('\n').pop().trim().slice(0, 160)}\n      B: ${b.output.trim().split('\n').pop().trim().slice(0, 160)}` : '') + (bad.includes('ok') ? `  ok ${a.ok} -> ${b.ok}` : '')); }
    }
  }
  console.log(`${n} compiles, ${same} identical; ok A ${okA}, B ${okB}; time A ${Math.round(tA)} ms, B ${Math.round(tB)} ms`);
  for (const [k, v] of Object.entries(diffs)) { console.log(`\ndiffer in [${k}]: ${v.length}`); for (const x of v.slice(0, +process.argv[4] || 8)) console.log('   ' + x); }
})();
