// src/p1sim.js run as tests/p1rtl/p1tb.cpp runs the RTL, printing the same lines (P: pin changes, S: state digests).
//   node tests/p1rtl/jsrun.js rom.bin eeprom.bin clocks [every=10000] [rx=0] [busyClocks=60000] [ext=0] [launch=0]
const fs = require('fs'), path = require('path');
const { P1 } = require(path.join(__dirname, '../../src/p1sim.js'));
const hex = (v, n = 8) => (v >>> 0).toString(16).toUpperCase().padStart(n, '0');
const fnv = (h, v) => { for (let k = 0; k < 4; k++) { h = Math.imul(h ^ (v & 255), 16777619) >>> 0; v >>>= 8; } return h; };
function digest(p) {
  let h = 2166136261;
  const R = p.ram;
  for (let k = 0; k < 8192; k++) h = fnv(h, (R[k * 4] | R[k * 4 + 1] << 8 | R[k * 4 + 2] << 16 | R[k * 4 + 3] << 24) >>> 0);
  let s = `S ${p.clk} hub ${hex(h)} cnt ${hex(p.cnt)} cfg ${hex(p.cfg, 2)} ena ${hex(p.cogEna, 2)} locks ${hex(p.lockE, 2)}/${hex(p.lockState, 2)} busq ${hex(p.busq)}`;
  for (const g of p.cogs) {
    let r = 2166136261; for (let k = 0; k < 512; k++) r = fnv(r, g.ram[k]);
    const pf = t => hex(Math.floor(t.pll / 16) >>> 0);
    s += ` | ${g.id} m${hex(g.m, 2)} p${hex(g.p, 3)} r${g.run} c${g.c} z${g.z} ix${hex(g.ix)} s${hex(g.s)} d${hex(g.d)} o${hex(g.outa)} i${hex(g.dira)} ram${hex(r)}` +
      ` ca${hex(g.a.ctr)}/${hex(g.a.frq)}/${hex(g.a.phs)}/${pf(g.a)} cb${hex(g.b.ctr)}/${hex(g.b.frq)}/${hex(g.b.phs)}/${pf(g.b)}` +
      ` v${hex(g.vid)}/${hex(g.scl)}/${hex(g.pixels)}/${hex(g.colors)}`;
  }
  return s;
}
module.exports = { digest };
if (require.main === module) {
  const a = process.argv.slice(2);
  const p = new P1(); p.silicon = false;      // (the RTL, not the chip where it differs)
  p.setRom(new Uint8Array(fs.readFileSync(a[0])));
  p.setEeprom(new Uint8Array(fs.readFileSync(a[1])));
  const clocks = +a[2], every = a[3] !== undefined ? +a[3] : 10000;
  if (a[4] && fs.existsSync(a[4])) p.rxWave = fs.readFileSync(a[4], 'latin1').trim().split('\n').map(l => l.split(' ').map(Number)); else p.rx = +(a[4] || 0); if (a[5]) p.eeprom.busyClocks = +a[5]; p.ext = +(a[6] || 0) >>> 0;
  if (+(a[7] || 0)) p.launch(new Uint8Array(fs.readFileSync(a[1])));
  const out = [];
  p.halfPins = true;
  p.onPins = (clk, o, d) => out.push(`P ${clk} ${hex(o)} ${hex(d)}`);
  p._lastOut = 0xFFFFFFFF; p._lastDir = 0xFFFFFFFF;      // (the testbench prints the first state too)
  const t0 = Date.now();
  for (let c = 0; c < clocks; c++) {
    p.step();
    if (every && p.clk % every === 0) out.push(digest(p));
    if (out.length > 4096) { process.stdout.write(out.join('\n') + '\n'); out.length = 0; }
  }
  if (process.env.P1RTL_END) { const R = p.ram; out.push(`E ${hex((R[0x7FFC] | R[0x7FFD] << 8 | R[0x7FFE] << 16 | R[0x7FFF] << 24) >>> 0)}`); }
  process.stdout.write(out.join('\n') + (out.length ? '\n' : ''));
  process.stderr.write(`${clocks} clocks in ${Date.now() - t0} ms\n`);
}
