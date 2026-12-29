// Simulator speed benchmark: node tests/bench/simbench.js [--hash] [--worker] [name...]
// Runs each program for a fixed number of simulated clocks and prints clocks/s and instructions/s.
// --hash: also prints a hash of every pin change, DAC level, the hub and every cog's registers / LUT at the end, so an
//         optimisation can be shown to change nothing (compare the hashes before and after).
// --worker: runs it inside the editor's worker (monitors, composite ring, HDMI sink attached), as the editor does.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { compileFiles, P2Sim } = require('../simrun.js');
let LREC = null;
const D = __dirname, A = process.argv.slice(2), HASH = A.includes('--hash'), WORKER = A.includes('--worker');
const pick = A.filter(a => !a.startsWith('--'));
const vgaDemo = () => fs.readFileSync(path.join(D, 'vga_text_demo.spin2'), 'latin1');
const BENCH = [
  { name: 'spin-loop', top: 'spin-loop.spin2', clocks: 60e6, note: '1 cog, Spin2 loop + pinwrite' },
  { name: 'pasm-toggle', top: 'pasm-toggle.spin2', clocks: 30e6, note: '1 cog, PASM toggling a pin every 2 instructions' },
  { name: 'audit-8cog', top: '../sim/audit.spin2', clocks: 15e6, note: '8 cogs' },
  { name: 'ntsc', top: 'NTSC_PAL_Demo.spin2', files: ['NTSC_PAL.spin2', 'mario720x480.bmp'], clocks: 30e6, note: 'NTSC/PAL interlaced, streamer + converter' },
  { name: 'smiley-ntsc', top: 'Smiley_NTSC.spin2', clocks: 30e6, note: 'NTSC, streamer + converter' },
  { name: 'hdtv-text', top: 'vga_text_demo.spin2', files: ['HDTV_1920x1080_text_135x160.spin2'], clocks: 30e6, note: '1080p text, streamer' },
  { name: 'hdmi-spiral', top: 'HDMI_Spiral_Demo_800x480.spin2', clocks: 30e6, note: 'HDMI 800x480' },
  { name: 'bench4-debug', top: 'bench4.spin2', clocks: 30e6, debug: true, note: 'USB + DEBUG' },
];
function hasher() {
  const h = crypto.createHash('sha1'); let n = 0;
  return { add(o) { h.update(JSON.stringify(o)); n++; }, addBuf(b) { h.update(Buffer.from(b.buffer, b.byteOffset, b.byteLength)); }, digest: () => h.digest('hex').slice(0, 12), get n() { return n; } };
}
async function one(b) {
  const hm = hasher();
  const files = {}; for (const f of [b.top, ...(b.files || [])]) files[path.basename(f)] = f.endsWith('.bmp') ? new Uint8Array(fs.readFileSync(path.join(D, f))) : fs.readFileSync(path.join(D, f), 'latin1').replace(/\bfield\b/g, 'field_');
  const r = await compileFiles(files, path.basename(b.top), { debug: !!b.debug });
  if (!r.binary) throw new Error(b.name + ': ' + JSON.stringify(r.errors || r).slice(0, 300));
  let p;
  if (WORKER) {
    // the worker's code in this realm, as a browser worker runs it (in a vm context every global lookup, Math
    // included, goes through the sandbox and runs ~100x slower)
    if (!globalThis.hdStart) {
      Object.assign(globalThis, { P2Sim, P2_OPCODES: require('../../src/p2ops.js'), self: globalThis, importScripts() {} });
      require('vm').runInThisContext(fs.readFileSync(path.join(D, '../../src/p2sim-worker.js'), 'utf8'), { filename: 'p2sim-worker.js' });
    }
    globalThis.postMessage = m => { if (HASH && m && m.type === 'monitor' && m.img) { hm.add([m.id, m.w, m.h]); hm.addBuf(m.img); } };
    p = new P2Sim(); globalThis.__p = p; require('vm').runInThisContext('p2 = __p; hdStart();');
  } else p = new P2Sim();
  if (A.includes('--listen')) p.auSink = (LREC = require('../../src/bbparts.js').listenRec()).note;      // (v242: with Listen's recorder on, as the page's thread has it)
  p.load(r.binary);
  const hp = hasher(), hd = hasher(); let seenLog = 0, seenDac = 0;
  const drain = () => {   // the entries added since last time (the logs drop their oldest when full)
    const lt = (p.logDropped || 0) + p.log.length;
    for (let i = Math.max(0, p.log.length - (lt - seenLog)); i < p.log.length; i++) { const e = p.log[i]; hp.add([e.t, e.o0, e.o1, e.d0, e.d1]); }
    seenLog = lt;
    if (p.dacLog) { const dt = p.dacTotal || 0; for (let i = Math.max(0, p.dacLog.length - (dt - seenDac)); i < p.dacLog.length; i++) { const e = p.dacLog[i]; hd.add([e.t, e.pin, e.v, e.lo, e.hi]); } seenDac = dt; }
  };
  const t0 = process.hrtime.bigint(); const i0 = p.instructions; let ser = '';
  const step = HASH ? 1e6 : 5e6;
  while (p.now < b.clocks) {
    p.run(Math.min(b.clocks, p.now + step));
    if (HASH) drain();
    if (p.serialOut && p.serialOut.length) { ser += p.serialOut.join ? p.serialOut.join('') : ''; }
    if (p.nextTime && p.nextTime() === Infinity) break;
  }
  const wall = Number(process.hrtime.bigint() - t0) / 1e9;
  const out = { name: b.name, clocks: p.now, wall: +wall.toFixed(3), mclk: +(p.now / wall / 1e6).toFixed(2), mips: +((p.instructions - i0) / wall / 1e6).toFixed(2), cogs: p.cogs.filter(c => c.running).length, note: b.note };
  if (HASH) {
    const hs = hasher(); hs.add(Array.from(p.hub || [])); for (const c of p.cogs) { hs.add(Array.from(c.reg || c.regs || [])); hs.add(Array.from(c.lut || [])); hs.add([c.pc, c.t, c.running]); }
    if (WORKER) out.monitors = hm.n + ':' + hm.digest();
    out.pins = hp.n + ':' + hp.digest(); out.dac = hd.n + ':' + hd.digest(); out.state = hs.digest(); out.instr = p.instructions;
  }
  return out;
}
module.exports = {}; if (require.main === module || process.env.SIMBENCH) (async () => {
  for (const b of BENCH) if (!pick.length || pick.includes(b.name)) {
    try { const o = await one(b); console.log(JSON.stringify(o)); } catch (e) { console.log(JSON.stringify({ name: b.name, error: e.message })); }
  }
})();
