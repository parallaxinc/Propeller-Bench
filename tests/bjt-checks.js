// The breadboard's transistors: npn C B E / pnp C B E - a 2N3904 / 2N3906 (also written 2n3904 / 2n3906). Since v181
// by their equations (src/bbparts.js: Gummel-Poon with the usual SPICE numbers, the gain moving with the current;
// hfe= fixes it) - v179's were three straight pieces. On the Virtual P2's solver and the Virtual P1's, and in the window.
// Also here: the diodes' and LEDs' real curves (v181).
// Called from run.js; also alone: node tests/bjt-checks.js
const path = require('path');
module.exports = async function bjtChecks(ctx, DIST, check) {
  const { compile, P2Sim } = require('./simrun.js'), C = require(path.join(__dirname, '..', 'src', 'p1circuit.js'));
  const pr = P2Sim.parseBreadboard('npn c b GND\nT9: 2n3906 x y 3V3 hfe=80\n2N3904 c2 b2 e2 200\npnp a b');
  check('transistors: the block\'s line - npn / pnp (or 2n3904 / 2n3906) collector base emitter, the part\'s own gain unless given (hfe=80, or a number); named Q1, Q2 ... unless named; a line without all three is an error',
    JSON.stringify(pr.parts.map(p => [p.id, p.kind, p.nets.join(' '), p.hfe, p.model])) === JSON.stringify([['Q1', 'npn', 'c b GND', null, '2N3904'], ['T9', 'pnp', 'x y 3V3', 80, '2N3906'], ['Q2', 'npn', 'c2 b2 e2', 200, '2N3904']]) && pr.errors.length === 1 && /collector, base and emitter/.test(pr.errors[0].msg), pr);
  // circuits, P8 low then high, on both solvers: what(low, high) -> ok. A reading: { st, v (the node), ic, ib (mA), b (the base's volts), led (mA) }
  const B = require(path.join(__dirname, '..', 'src', 'bbparts.js'));
  const near = (a, b, tol) => Math.abs(a - b) <= tol;
  const CASES = [
    ['a switch to GND with 10k into the base and a 1k load: saturated, 0.08 V left on the collector', 'r P8 b 10k\nnpn c b GND\nr 3V3 c 1k', 'c',
      (lo, hi) => lo.st === 'off' && near(lo.v, 3.3, 0.01) && hi.st === 'sat' && hi.v > 0.04 && hi.v < 0.13 && near(hi.ic, (3.3 - hi.v), 0.01) && near(hi.b, 0.70, 0.03)],
    ['100k into the base, a 100 ohm load: active, its gain the 2N3904\'s at 4 mA (about 150)', 'r P8 b 100k\n2n3904 c b GND\nr 3V3 c 100', 'c',
      (lo, hi) => lo.st === 'off' && hi.st === 'on' && hi.ic / hi.ib > 135 && hi.ic / hi.ib < 170 && near(hi.v, 3.3 - 0.1 * hi.ic, 0.005)],
    ['the same with hfe=50: 50 x the base current', 'r P8 b 100k\nnpn c b GND hfe=50\nr 3V3 c 100', 'c', (lo, hi) => hi.st === 'on' && near(hi.ic / hi.ib, 50, 1.5)],
    ['a PNP switching to 3V3 (on while the pin is low)', 'r P8 b 10k\npnp c b 3V3\nr c GND 1k', 'c', (lo, hi) => lo.st === 'sat' && lo.v > 3.2 && lo.v < 3.28 && hi.st === 'off' && near(hi.v, 0, 0.01)],
    ['an emitter follower: the emitter 0.69 V under the base', 'r P8 b 10k\nnpn 3V3 b e\nr e GND 1k', 'e', (lo, hi) => lo.st === 'off' && near(lo.v, 0, 0.01) && hi.st === 'on' && near(hi.b - hi.v, 0.69, 0.03)],
    ['an LED and its resistor as the load: 5.8 mA', 'r P8 b 10k\nnpn c b GND\nr 3V3 a 220\nled a c red', 'c', (lo, hi) => lo.st === 'off' && hi.st === 'sat' && near(hi.ic, 5.76, 0.15)],
  ];
  const r = await compile('CON _clkfreq = 20_000_000\nPUB go()\n  pinl(8)\n  waitms(20)\n  pinh(8)\n  repeat\n');
  const read = (v, node) => { const q = v.parts.find(x => x.kind === 'npn' || x.kind === 'pnp'); return { st: q.st, v: +v.nodes[node].toFixed(4), ic: +(q.i * 1e3).toFixed(4), ib: +(q.ib * 1e3).toFixed(5), b: +v.nodes.b.toFixed(4) }; };
  // the P1's solver, stepped on its grid: 100 us with P8 low, 100 us with it high
  const p1 = (circ, node, pin = 8) => {
    const c = C.build(P2Sim.parseBreadboard(circ).parts, 0, 80e6); let t = 1; C.pinEdge(c, 0, 0, 1 << pin);
    const run = n => { const end = t + n; if (!c.dyn) { C.step(c, end, end / 80e6, 80e6); t = end; return; } for (; t <= end; t++) if ((t - c.t0) % c.dtClk === 0) C.step(c, t, t / 80e6, 80e6); };
    run(8000); const lo = C.view(c, t); C.pinEdge(c, t, 1 << pin, 1 << pin); run(8000); return [lo, C.view(c, t), c];
  };
  const got = [], bad = [];
  for (const [what, circ, node, ok] of CASES) {
    const p = new P2Sim(); p.load(r.binary); p.setCircuit(circ);
    while (!(p.pinsDir[0] >>> 8 & 1)) p.run(p.now + 20000);
    const a2 = read(p.circView(), node); p.run(p.now + 20e6 * 0.06); const b2 = read(p.circView(), node);
    const [l1, h1] = p1(circ, node), a1 = read(l1, node), b1 = read(h1, node);
    got.push({ what, P2: [a2, b2], P1: [a1, b1] });
    if (!ok(a2, b2)) bad.push({ chip: 'P2', what, low: a2, high: b2 });
    if (!ok(a1, b1)) bad.push({ chip: 'P1', what, low: a1, high: b1 });
  }
  check('transistors (both chips\' solvers): a switch to GND saturates with under 0.13 V left; with 100k into the base it is active at the 2N3904\'s own gain (about 150 at 4 mA), or at hfe= when given; a PNP to 3V3 is on while the pin is low; an emitter follower sits 0.69 V under its base; an LED as the load carries 5.8 mA - and each is off the other way',
    !bad.length, bad.length ? bad : got);
  // the gain moves with the current, as the data sheet's curve: the model's hfe at 0.1, 1, 10 and 100 mA
  const o = {}, hfe = (type, ic) => { const m = B.bjtModel(type); let lo = 0, hi = 1.2; for (let k = 0; k < 60; k++) { const v = (lo + hi) / 2; B.bjtAt(m, v, v - 2, o).ic > ic ? hi = v : lo = v; } B.bjtAt(m, lo, lo - 2, o); return Math.round(o.ic / o.ib); };
  const g4 = [1e-4, 1e-3, 1e-2, 0.1].map(i => hfe('2N3904', i)), g6 = [1e-4, 1e-3, 1e-2, 0.1].map(i => hfe('2N3906', i));
  check('transistors: the gain moves with the collector current as the parts\' do (2N3904: about 95 at 0.1 mA, 133 at 1 mA, 160 at 10 mA, 100 at 100 mA - the data sheet\'s minimums are 40, 70, 100, 30; 2N3906: 180, 178, 161, 80 against 60, 80, 100, 30)',
    g4.every((x, i) => near(x, [95, 133, 160, 100][i], 6) && x > [40, 70, 100, 30][i]) && g6.every((x, i) => near(x, [180, 178, 161, 80][i], 6) && x > [60, 80, 100, 30][i]), { g4, g6 });
  // diodes and LEDs by their curves: the voltage across each at the current a 330 ohm resistor from a high pin gives
  const dio = [];
  for (const [what, line, lo, hi] of [['red LED', 'led a GND red', 1.86, 1.94], ['green LED', 'led a GND green', 2.14, 2.24], ['1N4148', 'd a GND', 0.63, 0.70], ['Schottky', 'd a GND schottky', 0.17, 0.22], ['vf=0.3', 'd a GND vf=0.3', 0.26, 0.31]]) {
    const circ = 'r P8 a 330\n' + line, p = new P2Sim(); p.load(r.binary); p.setCircuit(circ); p.run(20e6 * 0.3);
    const v2 = p.circView(), [, h1] = p1(circ, 'a'), a2 = v2.nodes.a, a1 = h1.nodes.a, i2 = (v2.pins[8] - a2) / 330;
    dio.push({ what, P2: +a2.toFixed(3), mA: +(i2 * 1e3).toFixed(2), P1: +a1.toFixed(3), ok: a2 > lo && a2 < hi && a1 > lo && a1 < hi && near(v2.parts[1].i, i2, 2e-5) });
  }
  const m = B.DIODES['1n4148'], vAt = (md, i) => { let lo = 0, hi = 5; for (let k = 0; k < 60; k++) { const v = (lo + hi) / 2; B.diodeAt(md, v, o).i > i ? hi = v : lo = v; } return +lo.toFixed(3); };
  const curve = { d: [1e-3, 1e-2, 0.1].map(i => vAt(m, i)), red: [1e-3, 1e-2, 2e-2].map(i => vAt(B.led(1.8), i)) };
  check('diodes and LEDs by their curves, both solvers: through 330 ohms from a pin a red LED has 1.9 V, a green one 2.2 V, a 1N4148 0.67 V, a Schottky (1N5817) 0.2 V, a diode given vf=0.3 just under that; the 1N4148 is 0.58 / 0.69 / 0.85 V at 1 / 10 / 100 mA, the red LED 1.81 / 2.00 / 2.12 V at 1 / 10 / 20 mA (it was one voltage and a resistance)',
    dio.every(d => d.ok) && JSON.stringify(curve.d) === '[0.584,0.694,0.849]' && JSON.stringify(curve.red) === '[1.809,2,2.116]', { dio, curve });
  if (!ctx) return;
  // ── the window: drawn with its state, in "Add part", its gain in its properties ──
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2 && window.spin2project);
  const e = (fn, arg) => pg.evaluate(fn, arg);
  const SRC = 'CON _clkfreq = 20_000_000\nPUB go()\n  pinh(8)\n  repeat\n{ breadboard\n  r P8 b 10k\n  npn c b GND\n  r 3V3 c 1k\n}\n';
  await e(src => { const db = document.getElementById('bp-debug'); if (db.checked) db.click(); spin2project.openFile({ name: 'bjt.spin2' }, new TextEncoder().encode(src), { asTop: true }); }, SRC);
  await e(() => spin2vp2.simulate());
  await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.circ && spin2vp2.state.circ.parts.some(p => p.kind === 'npn' && p.st === 'sat'), null, { timeout: 40000 });
  await e(() => document.getElementById('vp2-breadboard').click()); await pg.waitForTimeout(600);
  const hit = (kind, id) => e(([kind, id]) => { const h = spin2breadboard.hits.find(h => h.kind === kind && (!id || h.id === id)); return h && { x: h.cx, y: h.cy, tip: h.tip }; }, [kind, id]);
  const h = await hit('bjt');
  check('transistors: the Breadboard window draws it and its hint says what it is doing (2N3904 Q1, collector c, base b, emitter GND - saturated, with its collector and base currents)',
    h && /2N3904 Q1 \(NPN\): collector c, base b, emitter GND\./.test(h.tip) && /saturated/.test(h.tip) && /collector 3\.2\d? ?mA/.test(h.tip.replace(/\s+/g, ' ')), h);
  await e(() => spin2vp2.stop());
  // its properties: the gain, written as hfe=
  await pg.mouse.click(h.x, h.y, { button: 'right' }); await pg.waitForTimeout(300);
  const form = await e(() => { const f = document.querySelector('.bb-props'); return f && { head: f.querySelector('.bb-props-head').textContent, labels: [...f.querySelectorAll('label span')].map(x => x.textContent) }; });
  await e(() => { const f = document.querySelector('.bb-props'); f.querySelector('[data-k="o:hfe"]').value = '80'; f.querySelector('.ok').click(); }); await pg.waitForTimeout(300);
  const t1 = await e(() => spin2project.textOf('bjt.spin2'));
  check('transistors: its properties name its ends Collector / Base / Emitter and its gain; Apply writes the gain into its line (hfe=80)',
    form && /2N3904/.test(form.head) && ['Collector', 'Base', 'Emitter', 'Gain (hfe)'].every(l => form.labels.includes(l)) && /npn c b GND hfe=80/.test(t1.replace(/[ \t]+/g, ' ')), { form, line: (t1.match(/.*npn.*/) || [])[0] });
  // Add part: both, each with its base resistor and a load
  const add = await e(async () => {
    spin2project.openFile({ name: 'empty2.spin2' }, new TextEncoder().encode('PUB go()\n  repeat\n'), { asTop: true });
    const pick = re => { document.querySelector('.bb-add').click(); const m = [...document.querySelectorAll('body > *')].pop(); const it = [...m.querySelectorAll('*')].find(x => re.test(x.textContent) && !x.children.length); if (it) it.click(); return !!it; };
    const a = pick(/2N3904/); await new Promise(r => setTimeout(r, 200)); const b = pick(/2N3906/); await new Promise(r => setTimeout(r, 200));
    const text = spin2project.textOf('empty2.spin2'), S = Breadboard.sim(), bb = S.findBreadboard(text), ps = bb ? S.parseBreadboard(bb.text) : { parts: [], errors: [1] };
    return { a, b, kinds: ps.parts.map(p => p.kind).join(' '), errors: ps.errors.length, text: bb && bb.text };
  });
  check('transistors: "Add part" has the 2N3904 and the 2N3906, each written with its base resistor and a load (r, npn, r and r, pnp, r: lines that parse)', add.a && add.b && add.kinds === 'r npn r r pnp r' && !add.errors, add);
  check('transistors: no page errors', !errs.length, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  let pass = 0, fail = 0;
  const check = (name, ok, info) => { console.log(`  ${ok ? '✓' : '✗'} ${name}`); if (!ok) { fail++; if (info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 1400)); } else pass++; };
  const { chromium } = require('playwright'); const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
  try { await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); } catch (err) { console.log(err); fail++; }
  await browser.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
