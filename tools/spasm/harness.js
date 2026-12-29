// The harness of the Spin-to-PASM compiler: a P1 program run in the simulator (the real ROM interpreter for bytecode)
const fs = require('fs'), path = require('path');
const { P1 } = require('../../src/p1sim.js');
const OpenSpin = require('../../vendor/openspin.browser.js');
const rom = new Uint8Array(fs.readFileSync(path.join(__dirname, '../../tests/p1rtl/p1rom.bin')));
function compile(name, src, extra) { const files = Object.assign({ [name]: Buffer.from(src, 'latin1') }, extra || {}); const r = OpenSpin.compile(files, name, {}); if (!r.binary) throw new Error('OpenSpin: ' + (r.error ? r.error.line + ':' + r.error.column + ' ' + r.error.message : r.text)); return r.binary; }
// runs until done(p) or maxClocks; returns the chip
// THE BOOTER'S TWO LONGS BELOW THE STACK ($FFF9FFFF twice): the chip's booter writes them, and a program whose first
// method ends comes back through them into the ROM, which stops the cog. The simulator's launch() takes the image as
// it is given: the app's Virtual P1 gives it one with the two longs in (src/p1sim-worker.js ramImage()); a .binary
// straight from the compiler has none, and then the interpreter goes on from address 0 (13 Dec 2026: found by the
// Propeller Tool's library objects run as programs). start() launches and writes them, as the chip has it.
function start(p, binary) { p.launch(binary); p.run(64); const d = (binary[10] | binary[11] << 8) - 8; if (d >= 0 && d + 8 <= 32768) for (let q = 0; q < 8; q++) p.ram[d + q] = [0xFF, 0xFF, 0xF9, 0xFF][q & 3]; return p; }
function run(binary, done, maxClocks, chunk) {
  const p = new P1(); p.setRom(rom); start(p, binary); const end = maxClocks || 4e6; chunk = chunk || 2000;
  while (p.clk < end) { p.run(chunk); if (done && done(p)) break; }
  return p;
}
const long = (p, a) => (p.ram[a] | p.ram[a + 1] << 8 | p.ram[a + 2] << 16 | p.ram[a + 3] << 24) >>> 0;
// a Spin file's text (UTF-16 with a byte order mark, or one byte a character)
function readText(f) { const b = fs.readFileSync(f); if (b[0] === 0xFF && b[1] === 0xFE) return b.slice(2).toString('utf16le'); return b.toString('latin1'); }
// the other .spin files beside a program: for OpenSpin (bytes) and for our compiler (text)
function siblings(f) { const dir = path.dirname(f), bytes = {}, text = {}; for (const n of fs.readdirSync(dir)) if (/\.spin$/i.test(n) && n !== path.basename(f)) { bytes[n] = fs.readFileSync(path.join(dir, n)); text[n] = readText(path.join(dir, n)); } return { bytes, text }; }
module.exports = { compile, run, start, long, P1, OpenSpin, rom, readText, siblings };
if (require.main === module) {
  const src = `CON\n  _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\nPUB main | i\n  repeat i from 0 to 5\n    long[$7000][i] := i * 7\n  long[$7020] := i\n  long[$7FF0] := $600D\nDAT\nx long @x, @x + 16\n`;
  const t0 = Date.now(), b = compile('t.spin', src), p = run(b, p => long(p, 0x7FF0) === 0x600D);
  console.log('clocks', p.clk, 'ms', Date.now() - t0, [0, 1, 2, 3, 4, 5, 8].map(i => long(p, 0x7000 + i * 4)), 'size', b.length);
}
