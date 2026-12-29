// A serial port onto the Virtual P1 (for tests/memtool-checks.js): bytes go in on P31 as a waveform, P30 is decoded.
// The program is launched as the ROM's booter would leave it; restart() is a reset and the same load again (the
// EEPROM's contents stay), with the port back at 115,200. The port's shape is MemTool's: write, read, setBaud.
const path = require('path');
module.exports = function (root, rom, binary) {
  const { P1 } = require(path.join(root, 'src/p1sim.js'));
  const im = new Uint8Array(32768); im.set(binary); const d = im[10] | im[11] << 8; for (const a of [d - 4, d - 8]) { im[a] = 0xFF; im[a + 1] = 0xFF; im[a + 2] = 0xF9; im[a + 3] = 0xFF; }
  const FREQ = 80e6; let p, baud, rxEnd, lvl, edges, got, ei, busyTo, starts = 0;
  const start = keep => {
    p = new P1(); p.setRom(rom); if (keep) p.eeprom.mem.set(keep); p.launch(im);
    baud = 115200; rxEnd = 0; lvl = 1; edges = []; got = []; ei = 0; busyTo = -1; starts++;
    p.rxWave = []; p.rxWaveI = 0; p.rx = 1;
    p.onPins = (clk, out, dir) => { const tx = (dir >>> 30 & 1) ? (out >>> 30 & 1) : 1; if (tx !== lvl) { lvl = tx; edges.push([clk, tx]); } };
  };
  start(null);
  const levelAt = t => { let v = 1; for (let i = edges.length - 1; i >= 0; i--) if (edges[i][0] <= t) { v = edges[i][1]; break; } return v; };
  const decode = () => { const cpb = FREQ / baud;
    for (; ei < edges.length; ei++) { const [t, v] = edges[ei]; if (v !== 0 || t < busyTo) continue; if (p.clk < t + cpb * 9.6) return;
      let b = 0; for (let k = 0; k < 8; k++) b |= levelAt(t + cpb * (k + 1.5)) << k; got.push(b); busyTo = t + cpb * 9.5; } };
  return {
    get p() { return p; }, get baud() { return baud; }, get starts() { return starts; },
    restart() { start(p.eeprom.mem.slice()); },
    async write(bytes) { const cpb = FREQ / baud; let t = Math.max(p.clk + 2, rxEnd); const put = (at, v) => p.rxWave.push([Math.round(at), v]);
      for (const b of bytes) { put(t, 0); for (let k = 0; k < 8; k++) put(t + cpb * (k + 1), b >> k & 1); put(t + cpb * 9, 1); t += cpb * 10; } rxEnd = Math.ceil(t); },
    async read(n, ms) { const end = p.clk + ms / 1000 * FREQ; while (got.length < n && p.clk < end) { p.run(Math.min(4000, end - p.clk)); decode(); } return Uint8Array.from(got.splice(0, n)); },
    async setBaud(b) { baud = b; },
  };
};
