// The Smart pin window opened late (a warm start, P2.prototype.rtlSeedWave): a waveform pin's replayed registers must
// equal those of a replay watched from the load (exact), clock by clock - pulse, transition, NCO frequency / duty,
// PWM sawtooth / triangle at several base periods and opening clocks.
// usage: node tests/sim/rtl-warm.js [B ...]      (prints the pins / clocks that differ)
const { compile, P2Sim } = require('../simrun.js');
const PINS = [0, 4, 8, 10, 12, 14];
const src = B => `CON _clkfreq = 200_000_000
DAT org
 wrpin ##P_NCO_FREQ | P_OE, #0
 wxpin #${B}, #0
 wypin ##$0800_0123, #0
 dirh #0
 wrpin ##P_PWM_SAWTOOTH | P_OE, #4
 wxpin ##(10 << 16) | ${B}, #4
 wypin #4, #4
 dirh #4
 wrpin ##P_PULSE | P_OE, #8
 wxpin ##(${Math.max(1, B >> 1)} << 16) | ${B}, #8
 dirh #8
 wypin ##100000, #8
 wrpin ##P_TRANSITION | P_OE, #10
 wxpin #${B}, #10
 dirh #10
 wypin ##100000, #10
 wrpin ##P_NCO_DUTY | P_OE, #12
 wxpin #${B}, #12
 wypin ##$5000_0007, #12
 dirh #12
 wrpin ##P_PWM_TRIANGLE | P_OE, #14
 wxpin ##(9 << 16) | ${B}, #14
 wypin #3, #14
 dirh #14
 jmp #$
`;
const regs = s => [s.xq >>> 0, s.zq >>> 0, s.sq & 1, s.yq >>> 0, s.out, s.pin_in].join(',');
// per B: { n: clocks compared, ok: clocks equal, bad: [first differences] }
async function check(Bs = [1, 2, 3, 5, 7, 10, 13, 16], N = 120) {
  const E = P2Sim.RTL_EXACT, res = {};
  for (const B of Bs) {
    const r = await compile(src(B)), q = new P2Sim(); q.load(r.binary);
    while (!((q.pinsDir[0] >>> 14) & 1)) q.run(q.now + 100);
    const o = res[B] = { n: 0, ok: 0, bad: [] };
    for (const dT of [777, 3001, 9000 + B]) {
      const T = Math.floor(q.now) + dT;
      for (const pin of PINS) {
        const p = new P2Sim(); p.load(r.binary); p.rtlWatch(pin); p.run(T); p.rtlRun(T);
        const w = new P2Sim(); w.load(r.binary); w.run(T);
        try { P2Sim.RTL_EXACT = 0; w.rtlWatch(pin); } finally { P2Sim.RTL_EXACT = E; }
        w.rtlRun(T);
        for (let t = T; t <= T + N; t++) {
          if (t > T) { p.run(t); p.rtlRun(t); w.run(t); w.rtlRun(t); }
          const a = regs(p.rtl.s), b = regs(w.rtl.s); o.n++;
          if (a === b) o.ok++; else if (o.bad.length < 8 && !o.bad.some(x => x.pin === pin)) o.bad.push({ pin, dT, at: t - T, exact: a, warm: b });
        }
      }
    }
  }
  return res;
}
module.exports = { check };
if (require.main === module) (async () => {
  const Bs = process.argv.slice(2).map(Number).filter(Boolean);
  const res = await check(Bs.length ? Bs : undefined);
  for (const [B, o] of Object.entries(res)) { console.log(`B ${B}: ${o.ok} / ${o.n}`); for (const x of o.bad) console.log('  ', JSON.stringify(x)); }
})().catch(e => { console.error(e); process.exit(1); });
