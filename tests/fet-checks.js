// (v239) The breadboard's MOSFETs and PARTS BY NUMBER: nmos D G S / pmos D G S (or a part's name: ao3400a D G S), the
// square-law model with a drain resistance, three capacitances and the body diode (src/bbparts.js), every number of it
// from figures a data sheet states (fetFrom); a program's own parts in its block ("part NAME KIND key=value ...") for
// MOSFETs, transistors and diodes. On the Virtual P2's solver and the Virtual P1's.
// Chip, 6 Dec 2026: "The first MOSFET model should be one that AI can fill from a datasheet. The P1 needs devices, just
// like the P2 does."
// Called from run.js; also alone: node tests/fet-checks.js
const path = require('path');
module.exports = async function fetChecks(ctx, DIST, check) {
  const { compile, P2Sim } = require('./simrun.js'), C = require(path.join(__dirname, '..', 'src', 'p1circuit.js')), B = require(path.join(__dirname, '..', 'src', 'bbparts.js'));
  const near = (a, b, tol) => Math.abs(a - b) <= tol;

  // ── the block's lines ──
  const pr = P2Sim.parseBreadboard(['nmos out g GND', 'M9: ao3401a x y 3V3', 'pmos a b c AO3401A', 'nmos a b', 'nmos d g s IRLZ44N', 'nmos d g s AO3401A', 'pmos d g s type=BS250',
    'part MyFet nmos vth=1.2 rds=0.05@4.5 rds=0.08@2.5 ciss=300p coss=40p crss=20p vsd=0.75@1   \' a sheet', 'myfet d2 g2 GND', 'nmos d3 g3 GND MyFet', 'nmos d4 g4 GND NoSuch1', 'nmos d5 g5 GND type=NoSuch2'].join('\n'));
  const got = pr.parts.map(p => [p.id, p.kind, p.nets.join(' '), p.model]);
  check('MOSFETs (v239): the block\'s line - nmos / pmos drain gate source, a 2N7000 / BS250 unless a part is named (as a last word, as type=, or as the line\'s own keyword); named M1, M2 ... unless named; a line without all three legs is an error, a P-channel part on an nmos line is an error, an unknown part\'s name is an error; a part the block defines itself (part NAME KIND figures) is used by its name in any letter case',
    JSON.stringify(got) === JSON.stringify([['M1', 'nmos', 'out g GND', '2N7000'], ['M9', 'pmos', 'x y 3V3', 'AO3401A'], ['M2', 'pmos', 'a b c', 'AO3401A'], ['M3', 'nmos', 'd g s', 'IRLZ44N'], ['M4', 'pmos', 'd g s', 'BS250'], ['M5', 'nmos', 'd2 g2 GND', 'MyFet'], ['M6', 'nmos', 'd3 g3 GND', 'MyFet']])
    && pr.errors.length === 4 && /drain, gate and source/.test(pr.errors[0].msg) && /AO3401A is a P-channel/.test(pr.errors[1].msg) && pr.errors[2].line === 11 && pr.errors[3].line === 12 && /NoSuch2/.test(pr.errors[3].msg)
    && pr.defs.myfet && pr.defs.myfet.from === 'a sheet' && pr.parts[5].def === pr.defs.myfet.m && near(B.fetRon(pr.defs.myfet.m, 4.5), 0.05, 1e-9) && near(B.fetRon(pr.defs.myfet.m, 2.5), 0.08, 1e-9), { got, errors: pr.errors, defs: Object.keys(pr.defs) });

  // ── a part's line: what it takes, what it refuses, and what it says it assumed ──
  const D = l => B.definePart(l), e = l => D(l).error || '';
  const one = D('X1 nmos vth=2 rds=1@10'), g1 = D('X2 nmos vth=2 rds=1@10 gfs=0.5@0.2'), neg = D('X3 pmos vth=-0.9 rds=0.041@-10 rds=0.060@-2.5 vsd=-0.7@-1');
  const dio = D('1N5819 d vf=0.32@0.1 vf=0.45@1'), dio1 = D('DX d vf=0.3@0.01'), spice = D('DS d is=2.52n n=1.752 rs=0.568'), bjt = D('BC547B npn hfe=290@2m vbe=0.66@2m cobo=1.7p cibo=10p ft=300M');
  const o = {}, vAt = (md, i) => { let lo = 0, hi = 5; for (let k = 0; k < 60; k++) { const v = (lo + hi) / 2; B.diodeAt(md, v, o).i > i ? hi = v : lo = v; } return lo; };
  B.bjtAt(bjt.m, 0.66, 0.66 - 5, o);
  check('a part\'s line (v239, BBParts.definePart): a MOSFET needs its threshold and an RDS(on) with its gate voltage (or gfs with its current) and says so when one is missing; one RDS(on) alone is all taken as the channel\'s and the part SAYS it assumed that; with gfs beside it the rest is the drain\'s resistance; a P-channel\'s negative figures are taken as they stand in its sheet; a diode from two forward voltages goes through both (one alone: a 1N4148\'s curve through it, said), or from is / n / rs; a transistor from hfe, vbe at a current, cobo, cibo and ft has that gain and that vbe; an unknown key, a name without a kind and a kind\'s wrong key are refused by name',
    /threshold/.test(e('X nmos rds=1@4')) && /rds=ohms@vgs/.test(e('X nmos vth=1')) && /where it was measured/.test(e('X nmos vth=1 rds=3')) && /has no "foo"/.test(e('X nmos vth=1 foo=2')) && /needs its kind/.test(e('X vth=1')) && /has no "hfe"/.test(e('X d hfe=100')) && /do not lie/.test(e('X d vf=0.7@0.001 vf=0.2@1'))
    && one.m.rd === 0 && near(B.fetRon(one.m, 10), 1, 1e-9) && one.m.notes.some(n => /one RDS\(on\)/.test(n)) && g1.m.rd > 0.3 && near(g1.m.kp, 0.625, 1e-9) && near(B.fetRon(g1.m, 10), 1, 1e-9)
    && near(neg.m.vto, 0.9, 1e-12) && near(B.fetRon(neg.m, -10), 0.041, 1e-9) && near(B.fetRon(neg.m, 2.5), 0.060, 1e-9) && !neg.m.notes.some(n => /RDS|left out|gfs/.test(n))
    && near(vAt(dio.m, 0.1), 0.32, 1e-4) && near(vAt(dio.m, 1), 0.45, 1e-4) && near(vAt(dio1.m, 0.01), 0.3, 1e-4) && dio1.m.notes.length === 1 && near(vAt(spice.m, 0.01), 0.694, 2e-3)
    && bjt.m.bf === 290 && near(o.ic, 0.002, 2e-5) && near(o.ic / o.ib, 290, 1) && near(bjt.m.cjc, 1.7e-12, 1e-18) && near(bjt.m.tf, 1 / (2 * Math.PI * 300e6), 1e-15),
    { one: one.m, g1: g1.m, neg: neg.m, dio: dio.m, dio1: dio1.m, bjt: bjt.m, ic: o.ic, hfe: o.ic / o.ib });

  // ── the app's own parts: each one's RDS(on) against its data sheet's, by the model and IN A CIRCUIT on the P2's solver ──
  const r = await compile('CON _clkfreq = 20_000_000\nPUB go()\n  pinl(8)\n  waitms(20)\n  pinh(8)\n  repeat\n');
  const sim = circ => { const p = new P2Sim(); p.load(r.binary); const er = []; p.setCircuit(circ, er); return p; };
  const lib = Object.values(B.PARTS).filter(p => p.fig && p.m && p.m.fit), rows = [];      // (v258-pre2: the op-amps' and regulators' own lines are figures too, with no fit)
  for (const p of lib) for (const f of p.m.fit) {
    // the drain through a resistor that passes about 20 mA from 3.3 V at this RDS(on) - a small current, so the part is a resistance - and the gate held at the sheet's voltage by a supply
    const R = 150, pm = p.kind === 'pmos';
    const circ = pm ? `gen vg GND dc ${(3.3 - f.vgs).toFixed(3)} r=0.01\npmos d vg 3V3 ${p.name}\nr d GND ${R}` : `gen vg GND dc ${f.vgs} r=0.01\nnmos d vg GND ${p.name}\nr 3V3 d ${R}`;
    const s = sim(circ); s.run(20e6 * 0.01); const v = s.circView(), vd = v.nodes.d, ron = pm ? (3.3 - vd) / (vd / R) : vd / ((3.3 - vd) / R), q = v.parts.find(x => x.kind === p.kind);
    rows.push({ part: p.name, vgs: f.vgs, sheet: f.sheet, model: +f.model.toPrecision(4), circuit: +ron.toPrecision(4), st: q.st, off: +(100 * (ron / f.sheet - 1)).toFixed(1) });
  }
  const worst = rows.reduce((a, x) => Math.max(a, Math.abs(x.off)), 0);
  check('the app\'s MOSFETs by number (v239: 2N7000, BS170, BS250, IRLZ44N, AO3400A, AO3401A - each a line of its data sheet\'s figures): every RDS(on) the sheet states is read back IN A CIRCUIT (the gate held at the sheet\'s voltage, 20 mA through the part) within 20 % of the sheet - a part with one or two figures exactly, one with three as near as a drain resistance and a square law lie through them - and the circuit\'s reading is the model\'s own; each is "on" there',
    lib.length >= 6 && rows.length >= 12 && worst < 20 && rows.every(x => near(x.circuit, x.model, 5e-3 * x.model) && x.st === 'on') && rows.filter(x => ['2N7000', 'BS170', 'BS250'].includes(x.part)).every(x => Math.abs(x.off) < 0.5), { worst, rows });

  // ── circuits, P8 low then high, on both solvers ──
  const read = (v, node) => { const q = v.parts.find(x => x.kind === 'nmos' || x.kind === 'pmos'); return { st: q.st, v: +v.nodes[node].toFixed(5), i: +(q.i * 1e3).toFixed(4), vgs: +q.vgs.toFixed(3), ron: q.ron }; };
  const p1 = (circ, pin = 8) => {
    const c = C.build(P2Sim.parseBreadboard(circ).parts, 0, 80e6); let t = 1; C.pinEdge(c, 0, 0, 1 << pin);
    const run = n => { const end = t + n; if (!c.dyn) { C.step(c, end, end / 80e6, 80e6); t = end; return; } for (; t <= end; t++) if ((t - c.t0) % c.dtClk === 0) C.step(c, t, t / 80e6, 80e6); };
    run(16000); const lo = C.view(c, t); C.pinEdge(c, t, 1 << pin, 1 << pin); run(16000); return [lo, C.view(c, t), c];
  };
  const M = n => B.PARTS[n].m, ron33 = n => B.fetRon(M(n), 3.3);
  const CASES = [
    ['a 2N7000 switching 1k to GND from a 3.3 V pin: on, its 2.7 ohms leave 9 mV', 'nmos d P8 GND\nr 3V3 d 1k', 'd',
      (lo, hi) => lo.st === 'off' && near(lo.v, 3.3, 0.005) && hi.st === 'on' && near(hi.v, 3.3 * ron33('2n7000') / (1000 + ron33('2n7000')), 6e-4) && hi.v > 0.006 && hi.v < 0.012],
    ['an AO3400A switching 33 ohms (0.1 A): 21 milliohms at 3.3 V on the gate, 2 mV', 'nmos d P8 GND AO3400A\nr 3V3 d 33', 'd',
      (lo, hi) => lo.st === 'off' && hi.st === 'on' && near(hi.i, 100, 1.5) && near(hi.v, 0.1 * ron33('ao3400a'), 4e-4) && near(hi.ron, 0.0212, 0.0015)],
    ['an AO3401A switching 33 ohms to 3V3 (on while the pin is LOW)', 'pmos d P8 3V3 AO3401A\nr d GND 33', 'd',
      (lo, hi) => lo.st === 'on' && near(lo.v, 3.3 - 0.1 * ron33('ao3401a'), 6e-4) && near(lo.i, 100, 1.5) && hi.st === 'off' && near(hi.v, 0, 0.005)],
    ['a 2N7000 asked for more than 3.3 V on its gate lets through (1 ohm to 3V3): it LIMITS the current, at K / 2 (vgs - VTO)^2 = 0.35 A', 'nmos d P8 GND\nr 3V3 d 1', 'd',
      (lo, hi) => lo.st === 'off' && hi.st === 'lim' && near(hi.i, 1e3 * M('2n7000').kp / 2 * Math.pow(hi.vgs - 2.1, 2), 3) && hi.i > 300 && hi.i < 360 && near(hi.v, 3.3 - hi.i / 1e3, 0.01)],
    ['the body diode: a 2N7000 with gate and drain at GND and its source pulled up through 100 ohms conducts backwards at 0.76 V', 'r P8 s 100\nnmos GND GND s', 's',
      (lo, hi) => lo.st === 'off' && near(lo.v, 0, 0.005) && hi.st === 'rev' && hi.v > 0.70 && hi.v < 0.80],
    ['a source follower (AO3400A): the source sits a threshold and a little under the gate', 'nmos 3V3 P8 s AO3400A\nr s GND 1k', 's',
      (lo, hi) => near(lo.v, 0, 0.005) && hi.st === 'lim' && near(hi.v, 3.3 - 1.05 - Math.sqrt(2 * (hi.v / 1000) / M('ao3400a').kp), 0.01)],
    ['a part of the block\'s own, worked out from two RDS(on) figures: 68 milliohms at 3.3 V', 'part MyFet nmos vth=1.2 rds=0.05@4.5 rds=0.08@2.5 ciss=300p coss=40p crss=20p vsd=0.75@1\nmyfet d P8 GND\nr 3V3 d 33', 'd',
      (lo, hi) => lo.st === 'off' && hi.st === 'on' && near(hi.ron, 0.0612, 0.0015) && near(hi.v, 0.1 * hi.ron, 4e-4)],
  ];
  const all = [], bad = [];
  for (const [what, circ, node, ok] of CASES) {
    const p = sim(circ);
    while (!(p.pinsDir[0] >>> 8 & 1)) p.run(p.now + 20000);
    const a2 = read(p.circView(), node); p.run(p.now + 20e6 * 0.06); const b2 = read(p.circView(), node);
    const [l1, h1] = p1(circ), a1 = read(l1, node), b1 = read(h1, node);
    all.push({ what, P2: [a2, b2], P1: [a1, b1] });
    if (!ok(a2, b2)) bad.push({ chip: 'P2', what, low: a2, high: b2 });
    if (!ok(a1, b1)) bad.push({ chip: 'P1', what, low: a1, high: b1 });
  }
  check('MOSFETs (both chips\' solvers): a 2N7000 from a 3.3 V pin switches 1k with 9 mV left; an AO3400A switches 0.1 A through 21 milliohms; an AO3401A to 3V3 is on while the pin is low; a 2N7000 asked for more than its gate voltage allows limits the current at 0.35 A; the body diode conducts backwards at 0.76 V; a source follower sits a threshold under its gate; a part defined in the block from two RDS(on) figures is 61 milliohms at 3.3 V - and each is off the other way',
    !bad.length, bad.length ? bad : all);

  // ── a transistor and a diode by number, from the block's own part lines, in a circuit ──
  const bj = sim('part BC547B npn hfe=290@2m vbe=0.66@2m cobo=1.7p cibo=10p ft=300M\nr P8 b 100k\nnpn c b GND BC547B\nr 3V3 c 100'); bj.run(20e6 * 0.1);
  const bv = bj.circView(), q = bv.parts.find(x => x.kind === 'npn');
  const sd = sim('part SS14 d vf=0.32@0.1 vf=0.45@1\nr P8 a 33\nd a GND SS14'); sd.run(20e6 * 0.1); const sv = sd.circView(), ia = (sv.pins[8] - sv.nodes.a) / 33;
  const [, b1] = p1('part BC547B npn hfe=290@2m vbe=0.66@2m cobo=1.7p cibo=10p ft=300M\nr P8 b 100k\nnpn c b GND BC547B\nr 3V3 c 100'), q1 = b1.parts.find(x => x.kind === 'npn');
  check('parts by number for transistors and diodes too (v239): "npn c b GND BC547B" with the block\'s own BC547B (hfe 290) carries 290 times its base current on both solvers and is shown as a BC547B; a diode "SS14" defined by two forward voltages sits on its own curve in the circuit',
    q.model === 'BC547B' && q.st === 'on' && near(q.i / q.ib, 290, 3) && q1.model === 'BC547B' && near(q1.i / q1.ib, 290, 3) && near(sv.nodes.a, vAt(B.definePart('SS14 d vf=0.32@0.1 vf=0.45@1').m, ia), 2e-3) && sv.nodes.a > 0.25 && sv.nodes.a < 0.33,
    { p2: q, p1: q1, diode: { v: sv.nodes.a, i: ia } });

  // ── switching: the gate through a resistor takes the time its capacitances give ──
  const fast = await compile('CON _clkfreq = 200_000_000\nPUB go()\n  pinl(8)\n  waitms(1)\n  pinh(8)\n  repeat\n');
  const edge = (circ, node) => {         // seconds from the pin going high to the node passing 1.65 V; and its volts 20 us later
    const p = new P2Sim(); p.load(fast.binary); p.setCircuit(circ);
    while (!(p.pinsDir[0] >>> 8 & 1)) p.run(p.now + 2000);     // (pinl done: the pin rises 1 ms later)
    p.run(p.now + 0.00095 * 200e6);
    const at = name => { const c = p.circ; p.bbSync(c, p.now); return p.bbAt(c, c.ref[name], p.now); };      // (the node at this clock, not at the solver's last step)
    let t0 = -1; for (let k = 0; k < 20000 && t0 < 0; k++) { p.run(p.now + 2); if (p.circV(8, p.now) > 1.65) t0 = p.now; }
    const up = at(node) < 1.65; let t = -1;
    for (let k = 0; k < 8000 && t < 0; k++) { p.run(p.now + 2); const v = at(node); if (up ? v >= 1.65 : v <= 1.65) t = (p.now - t0) / 200e6; }
    p.run(p.now + 4000); return { t, end: p.circView().nodes[node] };
  };
  const tau = 1000 * 630e-12, tGate = tau * Math.log(3.3 / (3.3 - 1.05));          // the gate reaching the threshold through 1k: Ciss alone
  const s1 = edge('r P8 g 1k\nnmos d g GND AO3400A\nr 3V3 d 33', 'd'), s10 = edge('r P8 g 10k\nnmos d g GND AO3400A\nr 3V3 d 33', 'd'), s0 = edge('r P8 g 1\nnmos d g GND AO3400A\nr 3V3 d 33', 'd');
  check('MOSFET switching (v239): an AO3400A\'s gate through 1k from a pin - the drain (33 ohms to 3V3) passes half way some 0.3 us after the pin rose: the time Ciss (630 pF) takes to reach the threshold through 1k (0.24 us) and a little more for the gate-drain capacitance while the drain falls; through 10k it takes ten times as long, through 1 ohm almost none; it ends switched on',
    s1.t > tGate && s1.t < tGate * 1.7 && near(s10.t / s1.t, 10, 1.5) && s0.t < s1.t / 20 && s1.end < 0.01 && s10.end < 0.01, { tGate, s1, s10, s0 });

  // ── in the page: the Breadboard window draws it, its properties choose the part, "Add part" has it ──
  if (!ctx) return;
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', x => errs.push(x.message));
  await pg.setViewportSize({ width: 1500, height: 900 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2project && window.spin2build);
  const ev = (f, a) => pg.evaluate(f, a);
  const SRC = "{ breadboard\n  part MyFet nmos vth=1.2 rds=0.05@4.5 rds=0.08@2.5 ciss=300p coss=40p crss=20p vsd=0.75@1   ' a sheet\n  nmos   d8 P8 GND            ' the switch\n  r      3V3 d8 33\n  npn    c b GND\n  r      P9 b 10k\n  r      3V3 c 1k\n}\nCON _clkfreq = 20_000_000\nPUB go()\n  pinh(8)\n  pinh(9)\n  repeat\n";
  await ev(t => PropellerBench.open('fets.spin2', t, { top: true, replace: true }), SRC); await pg.waitForTimeout(200);
  await ev(() => PropellerBench.tool('live_p2', { action: 'start' })); await pg.waitForFunction(() => spin2vp2.active && spin2vp2.state && spin2vp2.state.seconds > 0.02, null, { timeout: 20000 });
  await ev(() => PropellerBench.tool('live_p2', { action: 'open', window: 'breadboard' })); await pg.waitForTimeout(900);
  const hit = (kind, id) => ev(([kind, id]) => { const h = spin2breadboard.hits.find(h => h.kind === kind && (!id || h.id === id)); return h && { x: h.cx, y: h.cy, tip: h.tip }; }, [kind, id]);
  const text = () => ev(() => spin2project.textOf('fets.spin2')), form = () => ev(() => { const f = document.querySelector('.bb-props'); return f && { head: f.querySelector('.bb-props-head').textContent, labels: [...f.querySelectorAll('label span')].map(x => x.textContent), opts: [...f.querySelectorAll('[data-k="flag"] option')].map(x => x.value), val: f.querySelector('[data-k="flag"]').value }; });
  const h0 = await hit('fet'), live0 = await ev(() => PropellerBench.tool('live_p2', { action: 'breadboard' }));
  await pg.mouse.click(h0.x, h0.y, { button: 'right' }); await pg.waitForTimeout(300); const f0 = await form();
  await ev(() => { const f = document.querySelector('.bb-props'); f.querySelector('[data-k="flag"]').value = 'MyFet'; f.querySelector('.ok').click(); }); await pg.waitForTimeout(700);
  const t1 = await text(), live1 = await ev(() => PropellerBench.tool('live_p2', { action: 'breadboard' })), h1 = await hit('fet');
  await pg.mouse.click(h1.x, h1.y, { button: 'right' }); await pg.waitForTimeout(300); const f1 = await form();
  await ev(() => { const f = document.querySelector('.bb-props'); f.querySelector('[data-k="flag"]').value = ''; f.querySelector('.ok').click(); }); await pg.waitForTimeout(500); const t2 = await text();
  const hb = await hit('bjt'); await pg.mouse.click(hb.x, hb.y, { button: 'right' }); await pg.waitForTimeout(300); const fb = await form();
  await ev(() => document.querySelector('.bb-props .ok').click()); await pg.waitForTimeout(400); const t3 = await text();
  const m1 = l => (l.parts.find(p => p.id === 'M1') || {});
  check('MOSFETs in the Breadboard window (v239): drawn with its part\'s name and its state, the hover saying what it is doing; its properties name drain, gate and source and offer the N-channel parts the app knows AND the block\'s own (MyFet) - not a P-channel one; choosing MyFet writes the name on the part\'s line and leaves the part\'s own line alone, and the running chip has it at once (2.7 ohms becomes 61 milliohms); choosing the kind\'s own takes the name off again; a transistor\'s properties left as they are do not write a name into its line',
    h0 && /2N7000 M1 \(N-channel MOSFET\): drain d8, gate P8, source GND/.test(h0.tip) && /switched on/.test(h0.tip) && m1(live0).part === '2N7000' && m1(live0).state === 'on'
    && f0 && /MOSFET 2N7000 \(N-channel\) M1/.test(f0.head) && ['Drain', 'Gate', 'Source', 'Part'].every(l => f0.labels.includes(l)) && f0.val === '' && ['2N7000', 'AO3400A', 'IRLZ44N', 'BS170', 'MyFet'].every(n => f0.opts.includes(n)) && !f0.opts.includes('AO3401A')
    && /\n  nmos   d8 P8 GND MyFet +' the switch\n/.test(t1) && /\n  part MyFet nmos vth=1\.2 /.test(t1) && m1(live1).part === 'MyFet' && near(m1(live1).ron_ohms, 0.0612, 0.001) && f1.val === 'MyFet'
    && t2 === SRC && fb && fb.val === '' && fb.opts.includes('2N3904') && !fb.opts.includes('2N3906') && t3 === SRC && !errs.length, { h0, live0: m1(live0), f0, t1, live1: m1(live1), f1, t2same: t2 === SRC, fb, t3same: t3 === SRC, errs });
  const add = await ev(() => { spin2project.openFile({ name: 'empty.spin2' }, new TextEncoder().encode('PUB go()\n  repeat\n'), { asTop: true }); document.querySelector('.bb-add').click(); const m = [...document.querySelectorAll('body > *')].pop(), its = [...m.querySelectorAll('*')].filter(x => /^MOSFET/.test(x.textContent) && !x.children.length); const n = its.length; if (its[0]) its[0].click(); return { n, text: spin2project.textOf('empty.spin2') }; });
  await pg.waitForTimeout(300); const perr = await ev(() => spin2breadboard.parsed ? spin2breadboard.parsed.errors : null);
  check('MOSFETs: "Add part" has an N-channel one switching a load to GND and a P-channel one switching it to 3V3, and writes the part\'s line (nmos dN PN GND AO3400A) with its load into the block',
    add.n === 2 && /nmos\s+d0 P0 GND AO3400A\s+'.*drain, gate, source/.test(add.text) && /r\s+3V3 d0 33/.test(add.text) && !errs.length, { add, perr, errs });
  await ev(() => spin2vp2.stop()); await pg.close();
};
if (require.main === module) (async () => {
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got, null, 1).slice(0, 5000))); };
  const { chromium } = require('playwright'); const b = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}), ctx = await b.newContext();
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
