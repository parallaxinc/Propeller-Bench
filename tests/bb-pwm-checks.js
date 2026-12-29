// The breadboard under a pin that changes inside a solver step (v178). Both solvers took a pin's drive averaged over
// each step: right for what an RC sees, wrong for an LED (an average below its forward voltage: dark, though the pin
// is at 3.3 V a quarter of the time) and for the window's voltage of that pin. Now: the P1's circuit steps at each
// edge while they are few a step; faster than that (both chips) the drive is still averaged for the capacitors, the
// LEDs' / diodes' currents are worked out for each drive the pins really had, by its time, and the window shows the
// voltages of this moment.
// Called from run.js; also alone: node tests/bb-pwm-checks.js   (no browser)
const path = require('path');
module.exports = async function (ctx, DIST, check) {
  const { compile, P2Sim } = require('./simrun.js'), C = require(path.join(__dirname, '..', 'src', 'p1circuit.js'));
  // ── the P1's solver, driven as the worker drives it (80 MHz) ──
  const FREQ = 80e6;
  const p1 = (text, drive, clocks, at) => {
    const c = C.build(P2Sim.parseBreadboard(text).parts, 0, FREQ); let out = 0, dir = 0;
    C.pinEdge(c, 0, 0, 0); C.step(c, 1, 1 / FREQ, FREQ);
    for (let t = 1; t <= clocks; t++) {
      const [o, d] = drive(t);
      if (o !== out || d !== dir) { C.pinEdge(c, t, o, d); out = o; dir = d; }
      if (c.dyn && (t - c.t0) % c.dtClk === 0 && t > 1) C.step(c, t, t / FREQ, FREQ);
      if (at) at(t, c);
    }
    return c;
  };
  const LED = 'r P16 A 220\nled A GND red\nr P2 GND 10k\nc P2 GND 100n', ledOf = v => { const q = v.parts.find(p => p.kind === 'led'); return q.glowI ?? q.i; };      // (v258-pre20: its glow is its 30 ms average, glowI; i is its current now)
  const P16 = 1 << 16, pwm = t => [(t % 8) < 2 ? P16 : 0, P16];                      // 2 clocks of 8 high: 25 %, far faster than the 80-clock step
  const on = ledOf(C.view(p1(LED, () => [P16, P16], 8e6), 8e6));
  const cf = p1(LED, pwm, 8e6), fast = ledOf(C.view(cf, 8e6));
  const slow = ledOf(C.view(p1(LED, t => [(t % 80000) < 20000 ? P16 : 0, P16], 8e6), 8e6));
  const hi = C.view(p1(LED, pwm, 8e6 + 1), 8e6 + 1).pins[16], lo = C.view(p1(LED, pwm, 8e6 + 4), 8e6 + 4).pins[16];
  check('breadboard, P1: an LED on a pin switching every few clocks glows by its duty (25 %: a quarter of its steady current; it was dark, the average being under its forward voltage), as on a slow PWM; the window\'s voltage of the pin is the level of the moment (about 3 V high, 0 V low)',
    on > 4.5e-3 && Math.abs(fast / on - 0.25) < 0.02 && Math.abs(slow / on - 0.25) < 0.02 && cf.dense === 1 && hi > 2.9 && lo < 0.05, { on, fast, slow, hi, lo, dense: cf.dense });
  // an edge inside a grid step: 1 nF through 1k + the pin's 45 ohms, the pin high from clock 1035 (the grid: every 10 clocks)
  const got = {}; let grid = 0;
  p1('r P2 n 1k\nc n GND 1n', t => [t >= 1035 ? 4 : 0, 4], 1200, (t, c) => { grid = c.dtClk; if (t === 1040 || t === 1100) got[t] = C.view(c, t).nodes.n; });
  const be = k => 3.3 * (1 - Math.pow(1 / (1 + 10 / FREQ / 1.045e-6), k));          // backward Euler, k whole steps of 10 clocks after one of 5
  const first = 3.3 * (5 / FREQ / 1.045e-6) / (1 + 5 / FREQ / 1.045e-6);
  check('breadboard, P1: a pin\'s edge inside a solver step is a step of its own (an RC charged from clock 1035 on a 10-clock grid: at 1040 it has had 5 clocks of the edge, not a half-driven 10)',
    grid === 10 && Math.abs(got[1040] - first) < 2e-3 && got[1100] > be(6) && got[1100] < be(7) + first, { grid, got, first, be6: be(6) });
  // a steady circuit is solved exactly as before (no edges: one solve a step)
  const rc = p1('r P2 n 10k\nc n GND 100n', () => [4, 4], 80000);
  check('breadboard, P1: without edges the steps are the grid\'s (10k / 100n charged for 1 ms: 3.3 V x (1 - e^-1) within the method\'s 1 %)', Math.abs(rc.x[rc.ref.n] - 3.3 * (1 - Math.exp(-1))) < 0.03 && rc.dense === 0, { n: rc.x[rc.ref.n] });
  // ── the P2: a pin high 2 clocks of 12 (drvh / drvl in a loop at 200 MHz), a red LED through 330 ohms ──
  const r = await compile('CON _clkfreq = 200_000_000\nDAT org\n drvl #8\n.l drvh #8\n drvl #8\n nop\n nop\n jmp #.l\n');
  const run = circ => { const p = new P2Sim(); p.load(r.binary); p.setCircuit(circ); p.run(200e6 * 0.06); return p; };
  const p = run('r P8 a 330\nled a GND red\nr P9 b 10k\nc b GND 100n');
  const seen = new Set(); let v;
  for (let k = 0; k < 24; k++) { p.run(p.now + 1); v = p.circView(); seen.add(Math.round(v.pins[8] * 10) / 10); }
  const led2 = ledOf(v), want = (3.3 - 1.8) / (330 + 20 + 15) / 6;                 // (LED rs 20, the pin's 15 ohms; a sixth of the time)
  check('breadboard, P2: an LED on a pin switching every few clocks glows by its duty (2 clocks of 12: 0.68 mA; it was dark), and the window\'s voltage of the pin is 0 V or about 3.2 V as the pin is at that clock',
    Math.abs(led2 - want) < 0.03e-3 && seen.size === 2 && seen.has(0) && [...seen].some(x => x > 3.1), { led2, want, seen: [...seen] });
  const q = run('r P8 n 10k\nc n GND 100n'); q.run(q.now + 200e6 * 0.02);
  const n = q.circView().nodes.n;
  check('breadboard, P2: the same pin into an RC still gives its average (3.3 V / 6)', Math.abs(n - 0.55) < 0.01, { n });

  // (v259; Chip, 21 Dec 2026, of the drawn LEDs on the Virtual P1: "The LEDs take maybe 1/2 second to turn off, as if they are some slow
  // incandescent source ... 30ms would be fine") The glow's average was over 30 ms of the CHIP's time: a run at a tenth of real time
  // dimmed its LEDs over 0.3 s of the watcher's. The window is now the caller's (the worker makes it 30 ms of the watcher's time), and
  // the P1's view takes the clock's frequency of now (a circuit with no steps kept the RC clock's of its build: its "now" ran 6.7x fast).
  {
    const c = C.build(P2Sim.parseBreadboard('r P16 A 220\nled A GND red').parts, 0, 12e6), T = t => t / 80e6;      // built under the boot's RC clock
    C.pinEdge(c, 0, 0, 0); C.step(c, 1, T(1), 80e6);
    C.pinEdge(c, 100, 1 << 16, 1 << 16); C.step(c, 101, T(101), 80e6);          // lit
    const off = 80e6 * 0.1; C.pinEdge(c, off, 0, 1 << 16); C.step(c, off + 1, T(off + 1), 80e6);      // dark at 0.1 s
    const at = off + 80e6 * 0.005, g = (win, f) => { const q = C.view(c, at, win, f).parts.find(p => p.kind === 'led'); return q.glowI; };      // 5 ms later
    const full = C.view(c, off - 1000, 0, 80e6).parts.find(p => p.kind === 'led').glowI, g30 = g(0, 80e6), g3 = g(0.003, 80e6), gBig = g(1, 80e6);
    check('breadboard, P1 (v259): 5 ms after its pin went low an LED\'s glow is 25/30 of what it was over the 30 ms window, nothing over a 3 ms window (a run at a tenth of real time: 30 ms of the watcher\'s), and a window is never longer than 30 ms - with the clock\'s frequency of now, not that of the circuit\'s build',
      full > 3e-3 && Math.abs(g30 / full - 25 / 30) < 0.01 && g3 < 1e-9 && Math.abs(gBig - g30) < 1e-12, { full, g30, g3, gBig });
    const r9 = await compile('CON _clkfreq = 200_000_000\nPUB go()\n  pinh(8)\n  waitms(50)\n  pinl(8)\n  repeat\n'), p3 = new P2Sim(), ledNow = w => p3.circView(w).parts.find(q => q.kind === 'led').glowI;
    p3.load(r9.binary); p3.setCircuit('r P8 A 220\nled A GND red'); p3.run(200e6 * 0.04); const f2 = ledNow();
    while (ledNow(1e-6) > 1e-4 && p3.now < 200e6 * 0.2) p3.run(p3.now + 200e6 * 0.0005);      // to where its current stops
    p3.run(p3.now + 200e6 * 0.005); const a30 = ledNow(), a3 = ledNow(0.003);
    check('breadboard, P2 (v259): the same - about 5 ms after its pin went low the LED still has most of its glow over 30 ms and none over a 3 ms window',
      f2 > 3e-3 && a30 / f2 > 0.7 && a30 / f2 < 0.87 && a3 < 1e-5, { f2, a30, a3 });
  }
};
if (require.main === module) (async () => {
  let pass = 0, fail = 0;
  const check = (name, ok, info) => { console.log(`  ${ok ? '✓' : '✗'} ${name}`); if (!ok) { fail++; if (info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 900)); } else pass++; };
  try { await module.exports(null, null, check); } catch (err) { console.log(err); fail++; }
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
