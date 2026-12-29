// The breadboard's solving since v181 (both chips): capacitors and inductors by the trapezoidal rule (an RC on its
// exact curve, an LC tank that keeps ringing), backward Euler and short steps after anything abrupt, a capacitor's
// series resistance (esr=), an inductor's saturation (isat=). The parts' own curves: tests/bjt-checks.js. (A "fast"
// setting with the old straight-line parts was built and measured - no faster on three examples - and taken out
// again on Chip's word: there is one way of solving.)
// Called from run.js; also alone: node tests/solver-checks.js
const path = require('path');
module.exports = async function solverChecks(ctx, DIST, check) {
  const { compile, P2Sim } = require('./simrun.js'), C = require(path.join(__dirname, '..', 'src', 'p1circuit.js'));
  const near = (a, b, tol) => Math.abs(a - b) <= tol;
  const idle = (await compile('CON _clkfreq = 20_000_000\nPUB go()\n  repeat\n')).binary, high = (await compile('CON _clkfreq = 20_000_000\nPUB go()\n  pinh(8)\n  repeat\n')).binary;
  const p2 = (bin, circ) => { const p = new P2Sim(); p.load(bin); const errs = p.setCircuit(circ); return Object.assign(p, { errs }); };
  // the P1's solver on its grid: f(clock, circuit) at each step
  const p1 = (circ, clocks, at, drive) => {
    const pr = P2Sim.parseBreadboard(circ), c = C.build(pr.parts, 0, 80e6); if (drive) C.pinEdge(c, 0, drive[0], drive[1]);
    for (let t = 1; t <= clocks; t++) { if (c.dyn ? (t - c.t0) % c.dtClk === 0 : t === clocks) C.step(c, t, t / 80e6, 80e6); if (at) at(t, c); }
    return c;
  };
  // 1. an RC: 10k / 100n from 3V3, read at 0.5, 1, 2 and 3 ms
  const RC = 'r 3V3 n 10k\nc n GND 100n', want = [0.5, 1, 2, 3].map(ms => 3.3 * (1 - Math.exp(-ms)));
  const q = p2(idle, RC), g2 = [0.5, 1, 2, 3].map(ms => { q.run(20e6 * ms / 1000); return q.circView().nodes.n; });
  const g1 = []; p1(RC, 240000, (t, c) => { if ([40000, 80000, 160000, 240000].includes(t)) g1.push(c.x[c.ref.n]); });
  check('solver: a capacitor charges on its exact curve (10k / 100n: 1.298, 2.086, 2.853, 3.136 V at 0.5, 1, 2, 3 ms - within 1 mV on the P2, 2 mV on the P1; the trapezoidal rule; backward Euler\'s steps were a few mV late)',
    g2.every((v, i) => near(v, want[i], 1e-3)) && g1.every((v, i) => near(v, want[i], 2e-3)), { want, P2: g2, P1: g1 });
  // 2. an LC tank: 100 nF charged to 2 V across 1 mH with a 0.1 ohm winding (Q = 1000: 0.3 % a period)
  const LC = 'c n GND 100n v0=2\nl n GND 1m r=0.1';
  const peaks = get => { const pk = []; let prev = 2, up = false; get(v => { if (up && v < prev) pk.push(prev); up = v > prev; prev = v; }); return pk; };
  const k2 = peaks(f => { const p = p2(idle, LC); for (let k = 1; k <= 4000; k++) { p.run(k * 4); f(p.circView().nodes.n); } });
  const k1 = peaks(f => p1(LC, 80 * 800, (t, c) => { if ((t - c.t0) % c.dtClk === 0) f(c.x[c.ref.n]); }));
  check('solver: an LC tank keeps ringing (100 nF at 2 V across 1 mH, 0.1 ohm: the tenth peak is still over 1.9 V on both chips - the winding alone takes 0.3 % a period; with backward Euler it was gone in a few periods); and a capacitor\'s v0 is where the P2\'s circuit starts (it was lost)',
    k2.length >= 10 && k2[9] > 1.9 && k2[9] < 1.97 && k1.length >= 10 && k1[9] > 1.9 && k1[9] < 1.97, { P2: k2.slice(0, 10).map(v => +v.toFixed(3)), P1: k1.slice(0, 10).map(v => +v.toFixed(3)) });
  // 3. a capacitor's series resistance: 1 uF with esr=10 behind 100 ohms from a pin going high jumps to 10 / (100 + pin + 10) of 3.3 V at once
  const ESR = 'r P8 n 100\nc n GND 1u esr=10'; let e1 = 0;
  p1(ESR, 2000, (t, c) => { if (t === 800) C.pinEdge(c, t, 1 << 8, 1 << 8); if (t === 880) e1 = c.x[c.ref.n]; }, [0, 1 << 8]);
  check('solver: a capacitor\'s series resistance (esr=): 1 uF with 10 ohms behind 100 ohms from a P1 pin going high stands at 3.3 V x 10 / 155 = 0.21 V a microsecond later (without esr: 0.02 V)', near(e1, 3.3 * 10 / 155 + 0.02, 0.012), { e1 });
  // 4. an inductor's saturation: 1 mH with isat=50m from a pin through 10 ohms - at 50 mA the inductance is half, the current climbs twice as fast for the voltage left
  const SAT = 'r P8 a 10\nl a GND 1m r=0.5 isat=50m'; const tr = [];
  p1(SAT, 8000, (t, c) => { if ((t - c.t0) % c.dtClk === 0) tr.push([c.x[c.ind[0].k], c.x[c.ref.a]]); }, [1 << 8, 1 << 8]);
  const slope = at => { const j = tr.findIndex(r => r[0] >= at); return j > 0 ? (tr[j][0] - tr[j - 1][0]) / ((tr[j][1] + tr[j - 1][1]) / 2 - 0.5 * (tr[j][0] + tr[j - 1][0]) / 2) : 0; };   // di per step, per volt across the inductance
  const s0 = slope(0.005), s50 = slope(0.05);
  check('solver: an inductor\'s saturation (isat=): at 50 mA a 1 mH inductor with isat=50m has half its inductance - its current climbs twice as fast per volt as at 5 mA', s0 > 0 && near(s50 / s0, 2, 0.15), { s0, s50, ratio: s50 / s0 });
  if (!ctx) return;
  // ── the Scope ──
  const pg = await ctx.newPage(); const perr = []; pg.on('pageerror', e => perr.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2 && window.spin2project);
  const e = (fn, arg) => pg.evaluate(fn, arg);
  // the Scope's volts / div go to 10 V
  const vd = await e(() => { spin2scope.open && spin2scope.open(); const s = document.querySelector('#sc-win .sc-vdiv'), o = document.querySelector('#sc-win .sc-off'); return s ? { v: [...s.options].map(x => +x.value), w: o.getBoundingClientRect().width } : null; });
  check('Scope: volts / div go on to 5, 10, 20, 50, 100 and 200 V (the breadboard reaches past 3.3 V; generators to 400 V since v190), and the position box is wide enough for its number beside the arrows (70 px)', vd && [5, 10, 20, 50].every(x => vd.v.includes(x)) && vd.v[vd.v.length - 1] === 200 && vd.v.includes(100) && vd.w >= 68 && !perr.length, { vd, perr });
  await pg.close();
};
if (require.main === module) (async () => {
  let pass = 0, fail = 0;
  const check = (name, ok, info) => { console.log(`  ${ok ? '✓' : '✗'} ${name}`); if (!ok) { fail++; if (info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 1400)); } else pass++; };
  const { chromium } = require('playwright'); const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
  try { await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); } catch (err) { console.log(err); fail++; }
  await browser.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
