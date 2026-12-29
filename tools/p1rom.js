// The P1's ROM ($8000..$FFFF) from the hex files of github.com/parallaxinc/Propeller_1_Design
// (hub_rom_low.hex = $8000..$BFFF, the font; hub_rom_high.hex = $C000..$FFFF: log, antilog, sine, booter, interpreter).
// The files are Intel hex of 4096 32-bit words each, a word's bytes most significant first.
//   node tools/p1rom.js <folder with the two hex files> [out.bin]     prints the sums bench/p1/p1bench1.spin prints
const fs = require('fs'), path = require('path');
function words(file) {
  const w = new Uint32Array(4096);
  for (const l of fs.readFileSync(file, 'latin1').split(/\r?\n/)) {
    if (l[0] !== ':' || l.slice(7, 9) !== '00') continue;
    const n = parseInt(l.slice(1, 3), 16), a = parseInt(l.slice(3, 7), 16);
    for (let k = 0; k < n / 4; k++) w[a + k] = parseInt(l.slice(9 + 8 * k, 17 + 8 * k), 16);
  }
  return w;
}
function rom(dir) {
  const out = new Uint8Array(32768), dv = new DataView(out.buffer);
  words(path.join(dir, 'hub_rom_low.hex')).forEach((v, i) => dv.setUint32(i * 4, v, true));
  words(path.join(dir, 'hub_rom_high.hex')).forEach((v, i) => dv.setUint32(16384 + i * 4, v, true));
  return out;
}
module.exports = { rom };
if (require.main === module) {
  const r = rom(process.argv[2]);
  if (process.argv[3]) fs.writeFileSync(process.argv[3], r);
  const hex = v => (v >>> 0).toString(16).toUpperCase().padStart(8, '0');
  for (const [name, a, b] of [['font', 0x8000, 0xC000], ['log', 0xC000, 0xD000], ['antilog', 0xD000, 0xE000], ['sine', 0xE000, 0xF002], ['code', 0xF002, 0x10000]]) {
    let s = 0, x = 0;
    for (let i = a; i < b; i++) { s = (s + r[i - 0x8000]) >>> 0; x = (((x << 1) | (x >>> 31)) ^ r[i - 0x8000]) >>> 0; }
    console.log(`BENCH rom ${name} sum $${hex(s)} rolxor $${hex(x)}`);
  }
  console.log('version byte at $FFFF:', r[0x7FFF], ' sine[$E000..]:', [0, 2, 4, 2048 * 2].map(i => r[0x6000 + i] | r[0x6001 + i] << 8).join(' '), ' log[0]:', r[0x4000] | r[0x4001] << 8);
}
