// Bench batches without the browser: compile each bench/*.spin2 variant (one per BENCH-CLOCKS entry) into
// DIR/NAME-<MHz>.binary for tools/p2run.py to run on a P2, and compare DIR/NAME-<MHz>.txt results with the simulator.
//   node tools/bench-jobs.js make DIR [bench5 bench7 ...]     (default: every batch)
//   node tools/bench-jobs.js compare DIR [names...]           (prints mismatches; writes DIR/NAME-<MHz>.sim.txt)
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');
const sandbox = { console, TextEncoder, TextDecoder, atob, btoa, performance, queueMicrotask, setTimeout, clearTimeout, URL };
sandbox.globalThis = sandbox; vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(root, 'vendor/pnut-ts.browser.js'), 'utf8'), sandbox);
global.P2_OPCODES = require(path.join(root, 'src/p2ops.js'));
const P2 = require(path.join(root, 'src/p2sim.js'));

const directive = (src, name) => { const m = new RegExp(`^'\\s*${name}\\s+(.+)$`, 'm').exec(src); return m ? m[1].trim().split(/\s+/) : []; };
function variants(file) {
  const src = fs.readFileSync(path.join(root, 'bench', file + '.spin2'), 'utf8');
  const clks = directive(src, 'BENCH-CLOCKS').map(c => +c.replace(/_/g, '')).filter(Boolean);
  const wires = directive(src, 'BENCH-WIRES').map(w => w.split('-').map(Number));
  const highs = []; for (const r of directive(src, 'BENCH-FLOAT-HIGH')) { const [a, b = a] = r.split('-').map(Number); for (let i = a; i <= b; i++) highs.push(i); }
  const spread = directive(src, 'BENCH-ADC-SPREAD')[0] || null, debug = !/^'\s*BENCH-NODEBUG\b/m.test(src);   // (BENCH-NODEBUG: built without DEBUG; the bench prints through its own serial pin)
  return (clks.length ? clks : [0]).map(clk => ({ name: `${file}-${clk / 1e6 | 0}`, clk, wires, highs, spread, debug, limit: +(directive(src, 'BENCH-LIMIT')[0] || '4e8').replace(/_/g, ''),   /* (BENCH-LIMIT: the clocks the simulator may run - a bench that waits for CT's rollover) */
    src: clk ? src.replace(/(_clkfreq\s*=\s*)[\d_]+/i, '$1' + clk) : src }));
}
async function compile(v) {
  const r = await sandbox.PNutTS.compile({ [v.name + '.spin2']: new TextEncoder().encode(v.src) }, v.name + '.spin2', { debug: v.debug !== false });
  if (!r.binary) throw new Error(v.name + ': ' + JSON.stringify(r.errors || r).slice(0, 400));
  return r.binary;
}
const lines = t => t.split('\n').map(l => l.replace(/^Cog\d\s+/, '').trim()).filter(l => /^BENCH\d* /.test(l) && !/START|DONE/.test(l));
function simulate(binary, v) {
  const p = new P2(); let out = '';
  p.onSerial = (pin, b) => { if (pin === 62) out += String.fromCharCode(b); };
  p.setWires(v.wires); for (const h of v.highs) p.setInput(h, 1);
  if (v.spread) p.setAdcSpread(v.spread);
  // (the pin log is trimmed as it grows, keeping its last 100k clocks: the pads' solver reads the drivers' levels from
  // it, and emptying it outright lost a weak edge that spanned the moment - bench69's odd repeats, v81)
  p.load(binary); while (!/BENCH DONE/.test(out) && p.now < (v.limit || 4e8)) { p.run(p.now + 2e6); const L = p.log, cut = p.now - 1e5; let k = 0; while (k + 1 < L.length && L[k + 1].t <= cut) k++; if (k) L.splice(0, k); }
  return out;
}
module.exports = { variants, compile, simulate, lines };
if (require.main === module) (async () => {
  const [cmd, dir, ...only] = process.argv.slice(2);
  if (!cmd || !dir) { console.log('usage: node tools/bench-jobs.js make|compare DIR [bench names]'); process.exit(1); }
  const files = fs.readdirSync(path.join(root, 'bench')).filter(f => /^bench\d+\.spin2$/.test(f)).map(f => f.replace('.spin2', ''))
    .filter(f => !only.length || only.some(o => f === o || o.startsWith(f + '-')));
  fs.mkdirSync(dir, { recursive: true });
  for (const f of files) for (const v of variants(f)) {
    if (only.length && !only.some(o => o === f || o === v.name)) continue;
    if (cmd === 'make') { fs.writeFileSync(path.join(dir, v.name + '.binary'), await compile(v)); console.log('made', v.name); continue; }
    const res = path.join(dir, v.name + '.txt');
    if (!fs.existsSync(res)) continue;
    const sim = simulate(await compile(v), v); fs.writeFileSync(path.join(dir, v.name + '.sim.txt'), sim);
    const a = lines(fs.readFileSync(res, 'latin1')), b = lines(sim), n = Math.max(a.length, b.length);
    const bad = []; for (let i = 0; i < n; i++) if (a[i] !== b[i]) bad.push([a[i], b[i]]);
    console.log(`${v.name}: ${n - bad.length} of ${n} lines match`);
    for (const [x, y] of bad.slice(0, +(process.env.SHOW || 4))) console.log('  P2  ' + x + '\n  SIM ' + y);
  }
})();
