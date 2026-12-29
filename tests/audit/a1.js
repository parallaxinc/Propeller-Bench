// A1: the engine is repeatable - the same program to the same clock, however the run is sliced and whatever is
// watched (Smart pin replays, FIFO data kept, views taken on the way), ends in the same state and the same logs.
// Logs are compared pin by pin (each pin's driven level over time; each DAC pin's level over time).
const { P2Sim, PROGS, sha, stateHash } = require('./lib.js');
const pick = process.argv.slice(2);
function runOne(bin, T, mode) {
  const p = new P2Sim(); p.dacTrace = true; p.load(bin);
  let seenLog = 0, seenDac = 0;
  const ev = [], dv = [];   // ev[global index] = entry copy
  const drain = () => {
    if (p.flushWaves) p.flushWaves();
    const dropped = p.logDropped || 0;
    if (p.logRewritten != null) { const g = dropped + p.logRewritten; if (g < seenLog) { seenLog = g; ev.length = g; } p.logRewritten = null; }
    const lt = dropped + p.log.length;
    for (let g = seenLog; g < lt; g++) { const e = p.log[g - dropped]; if (!e) { ev[g] = null; continue; } ev[g] = [e.t, e.o0, e.o1, e.d0, e.d1]; }
    seenLog = lt;
    if (p.dacLog) { const dt = p.dacTotal || 0; for (let i = Math.max(0, p.dacLog.length - (dt - seenDac)); i < p.dacLog.length; i++) { const e = p.dacLog[i]; dv.push([e.t, e.pin, e.v, e.lo, e.hi]); } seenDac = dt; }
  };
  if (mode === 'watch') { p.rtlWatchSet([0, 2, 4, 6, 8, 16, 17]); p.xfrWatch([0, 1, 2, 3]); }
  let k = 0, seed = 12345;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7FFFFFFF) / 0x7FFFFFFF;
  while (p.now < T && !p.halted) {
    const before = p.now;
    if (mode === 'tick' || mode === 'watch') p.run(Math.min(T, p.now + 40000), 200000);
    else if (mode === 'big') p.run(Math.min(T, p.now + 150000));
    else if (mode === 'odd') p.run(Math.min(T, p.now + 1 + Math.floor(rnd() * 7000)), 1 + Math.floor(rnd() * 3000));
    else if (mode === 'clock') p.run(Math.min(T, p.now + 1));
    if (mode === 'watch') { p.rtlRun(p.now); if (!(k++ % 7)) { for (let c = 0; c < 4; c++) { p.xfrView(c, p.now, 256); p.cscView(c, p.now, 128); } p.pinRows([0, 5, 16], p.seconds() - 1e-5, p.seconds(), 200, { clk: true, full: true }); } }
    drain();
    if (p.now === before && p.nextTime() === Infinity) break;
  }
  drain();
  // per pin: [t, level (0 / 1, -1 undriven)] where it changes
  const pins = Array.from({ length: 64 }, () => []), cur = new Int8Array(64).fill(-2);
  for (const e of ev) { if (!e) continue; for (let q = 0; q < 64; q++) { const w = q >> 5, b = q & 31, d = ((w ? e[4] : e[3]) >>> b) & 1, o = ((w ? e[2] : e[1]) >>> b) & 1, v = d ? o : -1; if (v !== cur[q]) { const L = pins[q]; if (L.length && L[L.length - 1][0] === e[0]) L[L.length - 1][1] = v; else L.push([e[0], v]); cur[q] = v; } } }
  const dacs = Array.from({ length: 64 }, () => []);
  for (const e of dv) { const L = dacs[e[1]], s = JSON.stringify(e.slice(2)); if (!L.length || L[L.length - 1][1] !== s) L.push([e[0], s]); }
  return { mode, now: p.now, ins: p.instructions, state: stateHash(p), pins, dacs, n: ev.length, nd: dv.length, modes: p.smart.map(s => s.mode >>> 0), busy: p.waveBusy || 0 };
}
(async () => {
  const T = { smart: 600000, xfr: 500000, csc: 400000, rgb8: 400000, smiley: 3e6, ntsc: 3e6, vga: 3e6, hdmi: 3e6, modes: 2e6, spin: 2e6, audit: 2e6 };
  for (const name of Object.keys(PROGS)) if (!pick.length || pick.includes(name)) {
    const r = await PROGS[name](); const res = [];
    for (const mode of ['tick', 'big', 'odd', 'watch'].concat(T[name] <= 600000 ? ['clock'] : [])) res.push(runOne(r.binary, T[name], mode));
    const a = res[0]; let out = [];
    for (const b of res.slice(1)) {
      if (b.state !== a.state || b.now !== a.now || b.ins !== a.ins) out.push(`${b.mode}: STATE differs`);
      const bp = [], bd = [];
      for (let q = 0; q < 64; q++) {
        const A = a.pins[q], B = b.pins[q]; let i = 0; while (i < A.length && i < B.length && A[i][0] === B[i][0] && A[i][1] === B[i][1]) i++;
        if (i < A.length || i < B.length) bp.push(`P${q} (mode $${a.modes[q].toString(16)}; ${A.length} | ${B.length} edges; first at #${i}: ${JSON.stringify(A.slice(i, i + 2))} | ${JSON.stringify(B.slice(i, i + 2))})`);
        const C = a.dacs[q], D = b.dacs[q]; i = 0; while (i < C.length && i < D.length && C[i][0] === D[i][0] && C[i][1] === D[i][1]) i++;
        if (i < C.length || i < D.length) bd.push(`P${q} (mode $${a.modes[q].toString(16)}; ${C.length} | ${D.length}; first at #${i}: ${JSON.stringify(C.slice(i, i + 2))} | ${JSON.stringify(D.slice(i, i + 2))})`);
      }
      if (bp.length) out.push(`${b.mode}: pin log differs on ${bp.length} pins:\n      ` + bp.slice(0, 6).join('\n      '));
      if (bd.length) out.push(`${b.mode}: DAC log differs on ${bd.length} pins:\n      ` + bd.slice(0, 6).join('\n      '));
    }
    console.log(name, out.length ? 'DIFFERS' : 'same', `(now ${a.now} ins ${a.ins} state ${a.state} log ${a.n} dac ${a.nd} busy ${a.busy})`, out.length ? '\n   ' + out.join('\n   ') : '');
  }
})().catch(e => console.log('ERR', e.stack));
