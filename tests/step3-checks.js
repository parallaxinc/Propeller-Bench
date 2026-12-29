// v193, STEP 3 OF THE PLAN, its last parts - through the P1's worker (src/p1sim-worker.js), no page:
// (1) the pin log keeps a pin's time inside the clock (the Scope measures a 100 MHz PLL pin as 10 ns);
// (b) a node behind a part on a fast P1 pin is shown as it swings, stretch by stretch, not as the solver's average;
// (c) the Scope's older breadboard entries are placed by their own seconds - right across a CLKSET.
// Called from run.js; also alone: node tests/step3-checks.js
const fs = require('fs'), path = require('path'), vm = require('vm');
module.exports = async function step3Checks(ctx, DIST, check) {
  const OpenSpin = require('../vendor/openspin.browser.js'), P2 = require('../src/p2sim.js');
  if (!globalThis.BBParts) globalThis.BBParts = require('../src/bbparts.js');
  const compile = (name, src) => { const r = OpenSpin.compile({ [name]: Buffer.from(src) }, name, {}); if (!r.binary) throw new Error(name + ': ' + JSON.stringify(r).slice(0, 600)); return new Uint8Array(r.binary); };
  const worker = (src, circuit, clocks) => {
    const msgs = [], w = { console, self: {}, postMessage(m) { msgs.push(m); }, importScripts() {}, setTimeout, clearTimeout, performance, atob, BBParts: globalThis.BBParts, P1Sim: require('../src/p1sim.js'), P1Circuit: require('../src/p1circuit.js') };
    w.globalThis = w; vm.createContext(w);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'p1rom.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, '..', 'src', 'p1sim-worker.js'), 'utf8'), w);
    const send = d => w.onmessage({ data: d });
    send({ type: 'load', run: 1, image: compile('a.spin', src).buffer.slice(0), mode: 'launch', paused: true, baud: 115200, silicon: true });
    if (circuit) send({ type: 'circuit', parts: P2.parseBreadboard(circuit).parts });
    for (let left = clocks; left > 0; left -= 200000) send({ type: 'clock', n: Math.min(left, 200000) });
    // a capture of channel `pin` over [from, to) seconds: its columns' lows and highs, and the period between rises through `level`
    const cap = (pin, from, to, cols, level) => {
      w.__a = { pin, from, to, cols, level };
      const c = vm.runInContext('scopeSet({ ch: [__a.pin], trig: { ch: 0, edge: "rise", level: __a.level }, win: __a.to - __a.from, cols: __a.cols, run: true }); scCapture(__a.from, __a.to, null)', w);
      return { mn: [...c.ch[0].mn], mx: [...c.ch[0].mx], period: c.meas.period, kind: c.ch[0].kind, now: c.at };
    };
    return { cap, send };
  };
  const pll = (mhz, pin) => `CON _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\nPUB go\n  dira[${pin}] := 1\n  frqa := ${Math.round(mhz / 1280 * 2 ** 32)}\n  ctra := %00010_111 << 23 | ${pin}\n  repeat\n`;
  const ok = v => v === v, lo = a => Math.min(...a.filter(ok)), hi = a => Math.max(...a.filter(ok));
  // ── (1) the time inside the clock reaches the Scope ──
  { const W = worker(pll(100, 0), null, 400000), c = W.cap(0, W.cap(0, 0, 1e-6, 16, 1.65).now - 2e-6, W.cap(0, 0, 1e-6, 16, 1.65).now - 2e-6 + 400e-9, 400, 1.65);
    check('P1 Scope, a pin from a counter\'s PLL at 100 MHz (above the 80 MHz clock): the worker\'s pin log keeps each edge\'s time inside the clock, so the Scope measures its period as 10 ns (v192: the times were cut to whole clocks - edges on top of each other)',
      c.kind === 'dig' && Math.abs(c.period - 10e-9) < 0.05e-9 && lo(c.mn) === 0 && Math.abs(hi(c.mx) - 3.3) < 0.01, { period: c.period, kind: c.kind }); }
  // ── (b) a node behind a part on a fast pin ──
  { const W = worker(pll(10, 0), 'r P0 mid 1k\nr mid GND 1k\nr P0 f 10k\nc f GND 100n', 1600000), now = W.cap('mid', 0, 1e-6, 16, 0.8).now;
    const wide = W.cap('mid', now - 2e-3, now - 1e-3, 500, 0.8), wf = W.cap('f', now - 2e-3, now - 1e-3, 500, 0.8), z = W.cap('mid', now - 1e-3, now - 1e-3 + 500e-9, 500, 0.8);
    const zs = z.mn.map((a, i) => z.mx[i] - a < 0.05 ? (a > 0.8 ? 'H' : 'L') : 'e').join('').replace(/(.)\1*/g, (m, ch) => ch + m.length + ' ');
    const flat = z.mn.filter((a, i) => z.mx[i] - a < 0.05).length;
    check('Fast pin, P1: a divider on a pin toggling at 10 MHz (faster than the breadboard steps: the solver takes the average) is SHOWN over a wide column as it swings, 0 .. 1.61 V (v192: its average, about 0.8 V); zoomed in to 1 ns a column it is a square wave of 100 ns (flat high, flat low); the RC filter beside it stays at its mean',
      wide.kind === 'node' && lo(wide.mn) < 0.01 && Math.abs(hi(wide.mx) - 1.614) < 0.01 && wide.mn.filter(ok).every(v => v < 0.01) && hi(wf.mx) - lo(wf.mn) < 0.02 && Math.abs(lo(wf.mn) - 1.65) < 0.05
      && Math.abs(z.period - 100e-9) < 1e-9 && flat > 480 && lo(z.mn) < 0.01 && Math.abs(hi(z.mx) - 1.614) < 0.01, { wide: [lo(wide.mn), hi(wide.mx)], f: [lo(wf.mn), hi(wf.mx)], period: z.period, flat, zs: zs.slice(0, 200) }); }
  // ── (c) times across a change of the clock ──
  { const src = 'CON _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\nPUB go | t\n  dira[0] := 1\n  t := cnt\n  repeat 10\n    !outa[0]\n    waitcnt(t += 160_000)\n  clkset(%0_1_1_01_011, 5_000_000)\n  t := cnt\n  repeat\n    !outa[0]\n    waitcnt(t += 10_000)\n';
    const W = worker(src, 'r P0 mid 1k\nr mid GND 1k', 1600000 + 200000), a = W.cap('mid', 4e-3, 16e-3, 600, 0.8), b = W.cap('mid', 30e-3, 42e-3, 600, 0.8);
    const edges = c => c.mn.reduce((n, v, i) => n + (i && ok(v) && ok(c.mn[i - 1]) && (v > 0.8) !== (c.mn[i - 1] > 0.8) ? 1 : 0), 0);
    check('P1 Scope across a CLKSET (80 MHz, then 5 MHz): a breadboard node toggling every 2 ms before the change is still shown so afterwards - a capture of 4 .. 16 ms taken at 60 ms has its 6 edges, 4 ms a period (v192 placed the older entries with the present rate\'s map: 16 times too far back), and one after the change the same',
      a.now > 0.05 && edges(a) === 6 && Math.abs(a.period - 4e-3) < 2e-5 && edges(b) === 6 && Math.abs(b.period - 4e-3) < 2e-5, { now: a.now, ea: edges(a), pa: a.period, eb: edges(b), pb: b.period }); }
};
if (require.main === module) (async () => {
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 1500))); };
  try { await module.exports(null, null, check); } catch (e) { console.log(e); bad++; }
  console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
})();
