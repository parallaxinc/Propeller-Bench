// dev harness: a debug Session on a simulated P1 in Node.  make(files, top, opts) -> { s, chip, bin, map, text(), pump }
const fs = require('fs'), vm = require('vm'), path = require('path');
const PB = process.env.PB || require('path').join(__dirname, '..', '..');
const OpenSpin = require(PB + '/vendor/openspin.browser.js');
const { P1 } = require(PB + '/src/p1sim.js');
const P1Chip = require(PB + '/tests/lib/p1chip.js');
const ctx = {}; vm.createContext(ctx); vm.runInContext(fs.readFileSync(PB + '/src/p1rom.js', 'utf8'), ctx);
const rom = new Uint8Array(Buffer.from(ctx.P1_ROM_B64, 'base64'));
function load() { delete require.cache[require.resolve(PB + '/src/p1dbg-image.js')]; delete require.cache[require.resolve(PB + '/src/p1debug.js')]; return require(PB + '/src/p1debug.js'); }
function compile(files, top) {
  const src = {}; for (const [n, t] of Object.entries(files)) src[n] = typeof t === 'string' ? new TextEncoder().encode(t) : t;
  const r = OpenSpin.compile(src, top); if (!r.ok) throw new Error('compile: ' + JSON.stringify(r.error) + '\n' + r.text.slice(-600)); return r;
}
async function make(files, top, o = {}) {
  const P1Debug = load();
  const src = {}; for (const [n, t] of Object.entries(files)) src[n] = new TextEncoder().encode(t);
  const plain = compile(files, top), link = P1Debug.linkFor(plain.binary);
  const b = P1Debug.build(top, src, { baud: link.baud, pasm: o.pasm }); if (b.error) throw new Error(b.error);
  const r = OpenSpin.compile(b.sources, b.top); if (!r.ok) throw new Error('debug compile: ' + JSON.stringify(r.error) + '\n' + r.text.slice(-800));
  const fin = P1Debug.finish(r.binary, r.map, { pasm: o.pasm }); if (fin.error) throw new Error(fin.error);
  const chip = P1Chip(P1, rom, fin.binary, { baud: link.baud, freq: o.freq });
  let out = '', on = true; const log = [], inq = [], lat = Math.round((o.latency === undefined ? 1 : o.latency) / 1000 * chip.freq);
  const s = new P1Debug.Session({ binary: r.binary, map: require(PB + "/src/solveview.js").mark(r.map, f => { const k = Object.keys(files).find(n => n.toLowerCase().replace(/\.spin$/, "") === String(f).toLowerCase().replace(/\.spin$/, "")); return k ? files[k] : ""; }, true), shims: b.shims, pasm: o.pasm, write: async bytes => { inq.push([chip.p.clk + lat, bytes]); }, text: bytes => { out += String.fromCharCode(...bytes); }, changed: () => { H.changes++; }, log: t => log.push(t),
    source: f => files[Object.keys(files).find(n => n.toLowerCase().replace(/\.spin$/, '') === String(f).toLowerCase().replace(/\.spin$/, ''))], Solver: require(PB + "/src/solve.js"), timeout: o.timeout || 400, scale: o.scale || 30, linger: 0, autoGap: 5 });
  const pump = () => { if (!on) return; const t = Date.now(); let n = 0; while (Date.now() - t < 10) { while (inq.length && inq[0][0] <= chip.p.clk) chip.write(inq.shift()[1]); const got = chip.run(inq.length ? Math.max(200, Math.min(20000, inq[0][0] - chip.p.clk)) : 20000); if (got.length) { s.feed(new Uint8Array(got)); break; } } setImmediate(pump); };
  const H = { s, chip, bin: r.binary, map: r.map, build: b, plain, P1Debug, log, changes: 0, text: () => out, stop: () => { on = false; s.close(); },
    waitStop: async (pred = () => true, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { for (const st of [...s.stopped.values(), ...(s.pstopped ? s.pstopped.values() : [])]) if (pred(st)) return st; await new Promise(r => setTimeout(r, 5)); } return null; },
    sleep: ms => new Promise(r => setTimeout(r, ms)) };
  setImmediate(pump);
  return H;
}
module.exports = { make, compile, OpenSpin, P1, P1Chip, rom, PB, load };
