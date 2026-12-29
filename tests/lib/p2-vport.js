// A serial port onto the Virtual P2 (for tests/memtool-checks.js): bytes go to the async receive smart pin on P63
// (the simulator's serialIn), what the transmit pin P62 sends is collected (onSerial). The flash is the simulated
// W25Q128 ('real' timing: its erase and program times pass). restart(): a reset and the same load again, the flash kept.
const path = require('path');
module.exports = function (root, binary, timing = 'real', card = null) {
  const P2 = require(path.join(root, 'src/p2sim.js'));
  let p, got, starts = 0, mem = null;
  const start = () => { p = new P2(); p.setFlash(timing, mem); mem = p.fl.mem; if (card) p.setSd(timing, card); got = []; starts++; p.onSerial = (pin, b) => { if (pin === 62) got.push(b & 255); }; p.load(binary); };
  start();
  const step = clocks => p.run(p.now + clocks);
  return {
    get p() { return p; }, get starts() { return starts; }, get mem() { return mem; },
    restart() { start(); },
    // (64 bytes at a time, and their time run before the next: serialIn keeps a pin's IN history in 512 entries, two a
    //  byte, and loses the first of a longer run - a limit of the simulator's, found here, v186)
    async write(bytes) { const all = Array.from(bytes);
      for (let i = 0; i < all.length; i += 64) { const part = all.slice(i, i + 64);
        for (let k = 0; k < 400 && !p.serialIn(63, part); k++) step(p.freq / 2000);      // (not listening yet: half a millisecond more)
        if (i + 64 < all.length) { const sp = p.smart[63], per = (sp.x >>> 26) ? (sp.x >>> 16) : Math.max(1, (sp.x >>> 10) / 64); step(Math.ceil(per * 10 * part.length)); } } },
    async read(n, ms) { const end = p.now + ms / 1000 * p.freq; while (got.length < n && p.now < end) step(Math.min(20000, end - p.now)); return Uint8Array.from(got.splice(0, n)); },
    async setBaud() {},
  };
};
