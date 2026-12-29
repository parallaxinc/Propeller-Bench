// Decode a pin's async serial output (8N1, idle high) from "P <clock> <out> <dir>" lines: node serial.js file pin clocksPerBit
const fs = require('fs');
function decode(lines, pin, cpb) {
  const ev = [];
  for (const l of lines) { const m = /^P (\d+) ([0-9A-F]{8}) ([0-9A-F]{8})$/.exec(l); if (!m) continue; const out = parseInt(m[2], 16), dir = parseInt(m[3], 16);
    const v = (dir >>> pin & 1) ? (out >>> pin & 1) : 1; if (!ev.length || ev[ev.length - 1][1] !== v) ev.push([+m[1], v]); }
  const lvl = t => { let v = 1; for (const [c, x] of ev) { if (c > t) break; v = x; } return v; };
  let s = '', i = 0;
  while (i < ev.length) {
    if (ev[i][1] !== 0) { i++; continue; }
    const t0 = ev[i][0]; let b = 0;
    for (let k = 0; k < 8; k++) b |= lvl(t0 + cpb * (1.5 + k)) << k;
    s += String.fromCharCode(b);
    const end = t0 + cpb * 9.5; while (i < ev.length && ev[i][0] < end) i++;
  }
  return s;
}
module.exports = { decode };
if (require.main === module) { const [f, pin, cpb] = process.argv.slice(2); process.stdout.write(decode(fs.readFileSync(f, 'latin1').split('\n'), +pin, +cpb)); }
