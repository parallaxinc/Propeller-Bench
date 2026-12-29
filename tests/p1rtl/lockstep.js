// step() (the fast edge) against stepRef() (every register every clock) on the same program: the pins after every
// half step and the whole state (tests/p1rtl/jsrun.js digest) every <every> clocks must agree.
//   node tests/p1rtl/lockstep.js <eeprom image> clocks [every=1] [launch=1] [rxwave file]
const fs = require('fs'), path = require('path');
const { P1 } = require('../../src/p1sim.js');
const { digest } = require('./jsrun.js');
function lockstep(rom, image, clocks, { every = 1, launch = true, rxWave = null, blank = false, silicon = false } = {}) {
  const mk = () => { const p = new P1(); p.silicon = silicon; p.setRom(rom); p.setEeprom(blank ? new Uint8Array(32768).fill(0xFF) : image); if (launch) p.launch(image); if (rxWave) p.rxWave = rxWave; p.halfPins = true; return p; };
  const a = mk(), b = mk(), pa = [], pb = [];
  a.onPins = (t, o, d) => pa.push(t + ' ' + o + ' ' + d); b.onPins = (t, o, d) => pb.push(t + ' ' + o + ' ' + d);
  for (let c = 0; c < clocks; c++) {
    a.stepRef(); b.step();
    if (pa.length !== pb.length || (pa.length && pa[pa.length - 1] !== pb[pb.length - 1])) return { clk: a.clk, why: 'pins', ref: pa.slice(-3), fast: pb.slice(-3) };
    if (c % every === 0) { const x = digest(a), y = digest(b); if (x !== y) return { clk: a.clk, why: 'state', ref: x, fast: y }; }
    if (pa.length > 1000) { pa.length = 0; pb.length = 0; }
  }
  return null;
}
module.exports = { lockstep };
if (require.main === module) {
  const [ee, clocks, every, launch] = process.argv.slice(2);
  const rom = new Uint8Array(fs.readFileSync(path.join(__dirname, 'p1rom.bin')));
  const t0 = Date.now();
  const r = lockstep(rom, new Uint8Array(fs.readFileSync(ee)), +clocks, { every: +(every || 1), launch: launch !== '0' });
  console.log(r ? 'DIFFERS: ' + JSON.stringify(r).slice(0, 1500) : `the same for ${(+clocks).toLocaleString()} clocks (${Date.now() - t0} ms)`);
  process.exit(r ? 1 : 0);
}
