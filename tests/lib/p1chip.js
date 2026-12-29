// A simulated P1 on a serial wire (for the real-P1 debugger's checks): src/p1sim.js running an image, the bytes
// written to it arriving on P31 as 8N1 at `baud`, the bytes it sends on P30 read back the same way. Time is the
// chip's clock: run(clocks) moves it on and returns what it sent meanwhile.
(function (root) {
  function P1Chip(P1, romBytes, image, { baud = 115200, freq, turn = 1 } = {}) {
    const p = new P1(); p.setRom(romBytes); p.launch(image);
    const f = freq || ((image[0] | image[1] << 8 | image[2] << 16 | image[3] << 24) >>> 0), cpb = f / baud;
    p.rx = 1; p.rxWave = []; p.rxWaveI = 0;
    let rxEnd = 0, level = 0, frame = null; const got = [];
    const flush = now => {
      while (frame && now >= frame.t0 + cpb * 9.5) {
        const fr = frame, lvl = t => { let v = 1; for (const [c, x] of fr.edges) { if (c > t) break; v = x; } return v; };
        let b = 0; for (let k = 0; k < 8; k++) b |= lvl(fr.t0 + cpb * (1.5 + k)) << k;
        if (lvl(fr.t0 + cpb * 9.5)) got.push(b);
        const after = fr.edges.filter(([c]) => c > fr.t0 + cpb * 9.5); frame = null; level = 1;
        for (const [c, x] of after) edge(c, x);
      }
    };
    function edge(t, x) { flush(t); if (frame) frame.edges.push([t, x]); else if (level === 1 && x === 0) frame = { t0: t, edges: [[t, 0]] }; level = x; }
    let last = 0;
    // (let go, P30 reads low here: on a QuickStart it sinks low within a fifth of a second, and the port sees breaks)
    p.onPins = (clk, out, dir) => { const tx = (dir >>> 30 & 1) ? (out >>> 30 & 1) : 0; if (tx !== last) { last = tx; edge(clk, tx); } };
    return {
      p, cpb, freq: f,
      // (v230-pre9) WHAT IS WRITTEN REACHES THE PIN `turn` MILLISECONDS ON (1: a real USB adapter takes 1 to 16). With none, the app's next request
      // could begin inside the stop bit of the answer's last byte, or in the bit times the kernel lets the line come to rest after stop news -
      // which no serial link does, and which cost checks their requests (steps a line off, a held PASM cog past its WAITCNT)
      write(bytes) { let t = Math.max(p.clk + 2 + Math.round(turn * f / 1000), rxEnd); const put = (at, v) => p.rxWave.push([Math.round(at), v]);
        for (const b of bytes) { put(t, 0); for (let k = 0; k < 8; k++) put(t + cpb * (k + 1), b >> k & 1); put(t + cpb * 9, 1); t += cpb * 10; } rxEnd = Math.ceil(t);
        if (p.rxWaveI > 4096) { p.rxWave.splice(0, p.rxWaveI); p.rxWaveI = 0; } },
      run(clocks) { p.run(clocks); flush(p.clk); return got.splice(0); },
      get p30() { return last; },
    };
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = P1Chip; else root.P1Chip = P1Chip;
})(typeof self !== 'undefined' ? self : this);
