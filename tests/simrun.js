// Compile a Spin2 file with the bundled PNut-TS and run it on the P2 simulator (Node).
// usage: node tests/simrun.js file.spin2 [simulated ms] [-d]
const vm = require('vm'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const sb = { console, TextEncoder, TextDecoder, atob, btoa, performance, queueMicrotask, setTimeout }; sb.globalThis = sb; vm.createContext(sb);
vm.runInContext(fs.readFileSync(path.join(root, 'vendor/pnut-ts.browser.js'), 'utf8'), sb);
const P2Sim = require(path.join(root, 'src/p2sim.js'));
async function compile(src, opts = {}) {
  const r = await sb.PNutTS.compile({ 'a.spin2': src }, 'a.spin2', opts);
  if (!r.ok) throw new Error(r.output);
  return r;
}
// several files: { name: text or bytes }, the top file's name
async function compileFiles(files, top, opts = {}) {
  const r = await sb.PNutTS.compile(files, top, opts);
  if (!r.ok) throw new Error(r.output);
  return r;
}
module.exports = { compile, compileFiles, P2Sim };
if (require.main === module) (async () => {
  const src = fs.readFileSync(process.argv[2], 'latin1'), ms = +(process.argv[3] || 1000);
  const r = await compile(src, { debug: process.argv.includes('-d') });
  const p = new P2Sim(); p.load(r.binary);
  const t0 = Date.now(); let until = 0;
  while (p.now < 1e12 && !p.halted) {
    const clocks = p.freq * ms / 1000;
    if (p.now >= clocks) break;
    p.run(Math.min(clocks, p.now + 1e6));
    if (Date.now() - t0 > 20000) { console.log('wall-clock limit'); break; }
    if (p.nextTime() === Infinity) { console.log('all cogs stopped/waiting'); break; }
  }
  console.log(`simulated ${(p.now / p.freq * 1000).toFixed(1)} ms at ${p.freq / 1e6} MHz, ${p.instructions.toLocaleString()} instructions, ${Date.now() - t0} ms wall`);
  console.log('cogs:', p.cogs.map(c => c.running ? `${c.id}@${c.pc.toString(16)}` : '-').join(' '));
  console.log('pin changes:', p.log.length);
  for (const e of p.log.slice(0, 12)) console.log(`  t=${(e.t / p.freq * 1000).toFixed(3)}ms dir=${e.d0.toString(16)} out=${e.o0.toString(16)}`);
})().catch(e => console.log('ERR', e.message));
