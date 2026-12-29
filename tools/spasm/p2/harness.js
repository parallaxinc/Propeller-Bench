// The harness of the Spin2-to-PASM compiler: PNut-TS builds, the Virtual P2's own simulator (src/p2sim.js) runs, in Node.
// run(binary, done, maxClocks) -> the chip. Results are compared in hub memory (long[$40000][k], the mark at $40FF0)
// and by DEBUG through the app's test_program when a program is whole (tools/spasm/p2/dbg.js).
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '../../..');
if (!globalThis.__p2loaded) {
  globalThis.self = globalThis; globalThis.importScripts = () => {};
  const code = ['src/p2ops.js', 'src/bbparts.js', 'src/addons.js', 'src/p2sim.js'].map(f => fs.readFileSync(path.join(ROOT, f), 'utf8') + '\n').join('');
  vm.runInThisContext(code + '\nglobalThis.__P2 = globalThis.P2Sim;', { filename: 'p2sim-all.js' });
  vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'vendor/pnut-ts.browser.js'), 'utf8') + '\nglobalThis.__PNut = typeof PNutTS !== "undefined" ? PNutTS : self.PNutTS;', { filename: 'pnut-ts.js' });
  globalThis.__p2loaded = true;
}
const P2 = globalThis.__P2, PNutTS = globalThis.__PNut;
async function compile(name, src, extra, options) {
  const sources = Object.assign({ [name]: src }, extra || {});
  const r = await PNutTS.compile(sources, name, options || {});
  if (!r.ok) { const e = new Error('PNut-TS: ' + String(r.output || '').trim().split('\n').slice(-3).join(' / ')); e.output = r.output; throw e; }
  return r;
}
function run(binary, done, maxClocks, chunk) {
  const p = new P2(); p.load(binary); const end = maxClocks || 4e6; chunk = chunk || 20000;
  let t = 0; while (t < end) { t += chunk; p.run(t); if (p.halted || (done && done(p))) break; }
  return p;
}
const long = (p, a) => p.rdL(a) >>> 0;
module.exports = { compile, run, long, P2, PNutTS, ROOT };
if (require.main === module) (async () => {
  const src = `CON _clkfreq = 20_000_000\nPUB go() | i, x\n  repeat i from 1 to 100\n    x += i * i\n  long[$40000] := x\n  long[$40FF0] := $600D\n  repeat\n`;
  let t0 = Date.now(); const r = await compile('t.spin2', src); console.log('compile ms', Date.now() - t0, r.binary.length);
  t0 = Date.now(); const p = run(r.binary, p => long(p, 0x40FF0) === 0x600D, 4e6); console.log('run ms', Date.now() - t0, 'clocks', p.now, long(p, 0x40000));
  t0 = Date.now(); await compile('t.spin2', src); console.log('compile again ms', Date.now() - t0);
})();
