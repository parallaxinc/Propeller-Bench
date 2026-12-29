// (v258-pre2) THE OP-AMP, THE COMPARATORS AND THE VOLTAGE REGULATOR - parts of the breadboard's solvers (src/bbparts.js: ampI, vregI),
// on both chips. Chip, 20 Dec 2026, 02:23: "Yes, lets do the comparator and vreg, too." - and what he was told and agreed to: each is a
// built-in part; "the op-amp's step response and a follower's / an inverting stage's figures are CHECKED AGAINST KNOWN ONES before it
// is called right (a unit of its own)". THE KNOWN FIGURES:
//   - a follower's output is its input (to within its offset and 1 / its open-loop gain);
//   - an inverting stage's is ref - (R2 / R1) (in - ref);
//   - a single-pole op-amp's closed-loop step: a follower's small step rises 10 - 90% in 2.2 / (2 pi GBW) (0.35 us at 1 MHz); a stage of
//     noise gain 1 + R2 / R1, in 2.2 (1 + R2 / R1) / (2 pi GBW); a large step is slew-limited - 10 - 90% of 2 V at 0.6 V/us is 2.67 us;
//   - an LM358 cannot swing within 1.5 V of its upper supply (its data sheet);
//   - an open-collector comparator's low output is its pull-up and its saturation resistance dividing the supply;
//   - a regulator holds its output while its input is high enough, follows the input less its dropout below that, and limits its current.
// Called from run.js; also alone: node tests/bb-amps-checks.js
const path = require('path');
module.exports = async function bbAmpsChecks(ctx, DIST, check) {
  const { compile, P2Sim } = require('./simrun.js'), C = require(path.join(__dirname, '..', 'src', 'p1circuit.js'));
  // ── the block's lines ──
  const pr = P2Sim.parseBreadboard(`U1: opamp a b c
U2: opamp a b c V5 VN LM358
U3: comp a b c oc
U4: comp a b c LM393
U5: vreg x y 3.3V
U6: vreg x y GND LM1117-3.3
U7: vreg x y g 5
part MYAMP opamp gain=90dB gbw=2M sr=1V/us vos=1m
U8: opamp a b c MYAMP
U9: opamp a b`);
  const P = id => pr.parts.find(p => p.id === id) || {};
  check('(v258) the block\'s lines: opamp IN+ IN- OUT [VCC VEE] [part] - the supplies 3V3 and GND unless both are given, an ordinary rail-to-rail op-amp (1 MHz, 1 V/us) unless a part is named (LM358, or the block\'s own: part MYAMP opamp gain=90dB gbw=2M sr=1V/us); comp the same, oc for an open-collector one (LM393 is); vreg IN OUT [GND] [volts] [part] - 3.3V is its output, not the rail; a hidden inner node for each op-amp and comparator (~U1.int), never a node of the circuit\'s; an op-amp with two ends is said',
    P('U1').nets.join() === 'a,b,c,3V3,GND' && P('U1').inner === '~U1.int' && P('U1').def.gbw === 1e6 && P('U2').nets.join() === 'a,b,c,V5,VN' && P('U2').model === 'LM358' && P('U2').def.hi === 1.5
    && P('U3').def.oc === 1 && P('U4').def.oc === 1 && P('U4').model === 'LM393' && P('U5').nets.join() === 'x,y,GND' && P('U5').def.v === 3.3 && P('U6').def.drop === 1.1 && P('U7').nets.join() === 'x,y,g' && P('U7').def.v === 5
    && Math.abs(P('U8').def.a0 - Math.pow(10, 4.5)) < 1e-6 && P('U8').def.gbw === 2e6 && P('U8').def.sr === 1e6 && pr.errors.length === 1 && /U9|op-amp needs/.test(pr.errors[0].msg), { parts: pr.parts.map(p => [p.id, p.nets.join(' '), p.model, p.inner]), errors: pr.errors });

  const r = await compile('CON _clkfreq = 200_000_000\nPUB go()\n  repeat\n');
  const dc = (circ, sec = 0.0005) => { const p = new P2Sim(); p.load(r.binary); const e = p.setCircuit(circ); p.run(20e6 * 0.02 + 200e6 * sec); const v = p.circView(); v.errs = e; return v; };
  // from a rising edge of node 'in' (found by sampling every 100 ns), the node's values over `span` seconds
  const edge = (circ, node, span, n) => { const p = new P2Sim(); p.load(r.binary); p.setCircuit(circ); p.run(400000); let prev = p.circView().nodes.in;
    for (let k = 0; k < 4000; k++) { p.run(p.now + 20); const v = p.circView().nodes.in; if (v > prev + 1e-3) break; prev = v; }
    const T0 = p.now, pts = []; for (let k = 0; k < n; k++) { p.run(T0 + Math.round(k * span * p.freq / n)); pts.push([(p.now - T0) / p.freq, p.circView().nodes[node]]); } return pts; };
  const t1090 = (pts, lo, hi) => { const a = lo + 0.1 * (hi - lo), b = lo + 0.9 * (hi - lo); let ta = null, tb = null; for (const [t, v] of pts) { if (ta === null && (hi > lo ? v >= a : v <= a)) ta = t; if (tb === null && (hi > lo ? v >= b : v <= b)) tb = t; } return ta === null || tb === null ? NaN : tb - ta; };
  const near = (a, b, rel) => Math.abs(a - b) <= rel * Math.abs(b);

  // ── the op-amp at rest ──
  const f1 = dc('G1: gen in GND dc 1.0\nU1: opamp in out out\nRL: r out GND 10k'), f2 = dc('G1: gen in GND dc 1.0\nU1: opamp in out out LM358\nRL: r out GND 10k'), f3 = dc('G1: gen in GND dc 2.5\nU1: opamp in out out LM358\nRL: r out GND 10k');
  const inv = dc('GR: gen ref GND dc 1.65\nG1: gen in GND dc 1.85\nR1: r in n 10k\nR2: r n out 20k\nU1: opamp ref n out'), sat = dc('GR: gen ref GND dc 1.65\nG1: gen in GND dc 0.6\nR1: r in n 10k\nR2: r n out 20k\nU1: opamp ref n out');
  check('(v258) THE OP-AMP AT REST, against what is known: a follower of 1.000 V gives 1.000 V (an ordinary one: 1 / its gain of 100 000 off); an LM358 follower gives 1 V and its offset (3 mV); an LM358 cannot swing past 3.3 - 1.5 = 1.8 V (a follower of 2.5 V stops there - its data sheet); an inverting stage of 20k / 10k about 1.65 V: 1.85 V in gives 1.65 - 2 x 0.2 = 1.25 V; 0.6 V in would want 3.75 V and gives its upper rail less its 20 mV',
    Math.abs(f1.nodes.out - 1 / (1 + 1e-5)) < 1e-5 && Math.abs(f2.nodes.out - 1.003) < 2e-4 && Math.abs(f3.nodes.out - 1.8) < 0.005 && Math.abs(inv.nodes.out - 1.25) < 1e-4 && Math.abs(sat.nodes.out - 3.28) < 0.01 && !f1.errs.length,
    { follower: f1.nodes.out, lm358: f2.nodes.out, lm358_25: f3.nodes.out, inverting: inv.nodes.out, saturated: sat.nodes.out });
  // ── its step response ──
  const s1 = t1090(edge('G1: gen in GND square 1.6 0.05 10k\nU1: opamp in out out MCP6002\nRL: r out GND 10k', 'out', 2e-6, 400), 1.55, 1.65);
  const s2 = t1090(edge('G1: gen in GND square 1.65 1 10k\nU1: opamp in out out MCP6002\nRL: r out GND 10k', 'out', 6e-6, 600), 0.65, 2.65);
  const s3 = t1090(edge('GR: gen ref GND dc 1.65\nG1: gen in GND square 1.65 0.01 10k\nR1: r in n 10k\nR2: r n out 100k\nU1: opamp ref n out MCP6002', 'out', 12e-6, 600), 1.75, 1.55);
  const w1 = 2.2 / (2 * Math.PI * 1e6), w3 = 2.2 * 11 / (2 * Math.PI * 1e6), w2 = 1.6 / 0.6e6;
  check('(v258) THE OP-AMP\'S STEP RESPONSE, against what is known (an MCP6002: 1 MHz, 0.6 V/us): a follower\'s 0.1 V step rises 10 - 90% in 2.2 / (2 pi GBW) = 0.350 us; a 2 V step is slew-limited - 1.6 V at 0.6 V/us = 2.67 us; an inverting stage of gain 10 (noise gain 11) in 2.2 x 11 / (2 pi GBW) = 3.85 us - each within 10% (the solver steps at a fifth of 1 / (2 pi GBW), by backward Euler)',
    near(s1, w1, 0.1) && near(s2, w2, 0.05) && near(s3, w3, 0.1), { small: s1, want: w1, slew: s2, wantSlew: w2, x10: s3, wantX10: w3 });

  // ── the comparators ──
  const c1 = dc('G1: gen a GND dc 1.5\nGB: gen b GND dc 1.65\nU1: comp a b o LM393\nRP: r 3V3 o 5.1k'), c2 = dc('G1: gen a GND dc 1.8\nGB: gen b GND dc 1.65\nU1: comp a b o LM393\nRP: r 3V3 o 5.1k');
  const c3 = dc('G1: gen a GND dc 1.8\nGB: gen b GND dc 1.65\nU1: comp a b o MCP6541\nRL: r o GND 10k'), c4 = dc('G1: gen a GND dc 1.5\nGB: gen b GND dc 1.65\nU1: comp a b o MCP6541\nRL: r o 3V3 10k');
  const lo393 = 3.3 * 62 / (62 + 5100);
  const e5 = edge('GB: gen b GND dc 1.65\nG1: gen in GND square 1.65 0.005 10k\nU1: comp in b out LM393\nRP: r 3V3 out 5.1k', 'out', 4e-6, 400).find(q => q[1] > 1.65);
  const e100 = edge('GB: gen b GND dc 1.65\nG1: gen in GND square 1.65 0.1 10k\nU1: comp in b out LM393\nRP: r 3V3 out 5.1k', 'out', 2e-6, 400).find(q => q[1] > 1.65);
  const want5 = 1.3e-6 * (0.5 + 1.65) / 3.0 * 0.005 / 0.007;      // (its sheet's 1.3 us is for 3 V of travel at a 5 V supply; here 2.15 V, and 5 mV + its 2 mV offset)
  check('(v258) THE COMPARATORS: an LM393 (open collector) with 5.1k up to 3.3 V - in+ below in-, its output pulled down to 3.3 x 62 / 5162 = 40 mV (its 62 ohms: 250 mV at 4 mA, its sheet); above, it lets go and the pull-up takes it to 3.3 V; at 5 mV overdrive it answers in its sheet\'s 1.3 us scaled to this supply and overdrive (within 20%), at 100 mV in under its 0.3 us; an MCP6541 (push-pull) drives its output to within 0.2 V of either rail into 10k',
    Math.abs(c1.nodes.o - lo393) < 0.003 && c2.nodes.o > 3.29 && Math.abs(c3.nodes.o - 3.1) < 0.02 && Math.abs(c4.nodes.o - 0.2) < 0.02 && e5 && near(e5[0], want5, 0.2) && e100 && e100[0] < 0.3e-6,
    { lm393: [c1.nodes.o, c2.nodes.o, lo393], mcp6541: [c3.nodes.o, c4.nodes.o], t5: e5 && e5[0], want5, t100: e100 && e100[0] });

  // ── the regulator ──
  const g1 = dc('G1: gen v5 GND dc 5\nU1: vreg v5 o GND LM1117-3.3\nRL: r o GND 100'), g2 = dc('G1: gen v4 GND dc 4\nU1: vreg v4 o GND LM1117-3.3\nRL: r o GND 100');
  const g3 = dc('G1: gen v5 GND dc 5\nU1: vreg v5 o GND LM1117-3.3\nRL: r o GND 0.1'), g4 = dc('G1: gen v GND dc 3.4\nU1: vreg v o MCP1700-3.3\nRL: r o GND 1k'), g5 = dc('G1: gen v GND dc 9\nU1: vreg v o GND LM7805\nRL: r o GND 50');
  const u = (v, id) => v.parts.find(p => p.id === id) || {};
  check('(v258) THE REGULATOR: an LM1117-3.3 from 5 V into 100 ohms holds 3.300 V (within its 1 mV load regulation and the solver\'s 0.5 mV), regulating; from 4 V it is in dropout - 4 V less its 1.1 V, 2.9 V; shorted (0.1 ohm) it gives its current limit, 1.2 A; an MCP1700-3.3 from 3.4 V gives 3.4 - 0.178 V; an LM7805 from 9 V gives 5 V; the current the regulator takes from its input is its load\'s and its own (5 mA)',
    Math.abs(g1.nodes.o - 3.3) < 0.0015 && u(g1, 'U1').st === 'regulating' && Math.abs(g2.nodes.o - 2.9) < 0.01 && u(g2, 'U1').st === 'dropout' && Math.abs(g3.nodes.o / 0.1 - 1.2) < 0.02 && u(g3, 'U1').st === 'current limit'
    && Math.abs(g4.nodes.o - (3.4 - 0.178)) < 0.01 && Math.abs(g5.nodes.o - 5) < 0.002 && Math.abs((5 - g1.nodes.v5) / 0.1 - (3.3 / 100 + 0.005)) < 0.0015,
    { lm1117: [g1.nodes.o, u(g1, 'U1').st, g2.nodes.o, u(g2, 'U1').st, g3.nodes.o / 0.1, u(g3, 'U1').st], mcp1700: g4.nodes.o, lm7805: g5.nodes.o, takes: (5 - g1.nodes.v5) / 0.1 });

  // ── the P1's solver: the same parts ──
  const p1 = circ => { const c = C.build(P2Sim.parseBreadboard(circ).parts, 0, 80e6); for (let t = 1; t <= 80 * 300; t++) if ((t - c.t0) % c.dtClk === 0) C.step(c, t, t / 80e6, 80e6); return C.view(c, 80 * 300); };
  const q1 = p1('G1: gen in GND dc 1.0\nU1: opamp in out out\nRL: r out GND 10k'), q2 = p1('GR: gen ref GND dc 1.65\nG1: gen in GND dc 1.85\nR1: r in n 10k\nR2: r n out 20k\nU1: opamp ref n out'), q3 = p1('G1: gen v5 GND dc 5\nU1: vreg v5 o GND LM1117-3.3\nRL: r o GND 100');
  const q4 = p1('G1: gen a GND dc 1.5\nGB: gen b GND dc 1.65\nU1: comp a b o LM393\nRP: r 3V3 o 5.1k');
  check('(v258) the Virtual P1\'s solver has them too: the follower (1.000 V), the inverting stage (1.25 V), the regulator (3.300 V), the LM393 pulled down; the inner nodes are not among the nodes it shows',
    Math.abs(q1.nodes.out - 1) < 1e-4 && Math.abs(q2.nodes.out - 1.25) < 1e-3 && Math.abs(q3.nodes.o - 3.3) < 0.002 && Math.abs(q4.nodes.o - lo393) < 0.005 && !Object.keys(q1.nodes).some(k => k[0] === '~') && q1.parts.find(p => p.id === 'U1').nets.length === 5,
    { follower: q1.nodes.out, inverting: q2.nodes.out, vreg: q3.nodes.o, lm393: q4.nodes.o, nodes: Object.keys(q1.nodes) });

  // ── (v258-pre2) THE DEMO'S CIRCUIT (Op_Amp_Demo): an op-amp powered from a regulator with nothing else on it, a comparator against a pot,
  // a slow sine. Found while making the demo: the regulator unloaded went back and forth across its knee for ever (the op-amp's output
  // left at -59 V), and the op-amp's 30 ns steps ran a slow sine at a seventieth of real time - now its long steps (1 us) while its
  // inner node is still, its short ones only after a step where it moved (or with a generator that has edges)
  { const p = new P2Sim(); p.load(r.binary); const e = p.setCircuit('U2: opamp n2 fb P1 V5 GND MCP6002\ngen n2 GND sine 0.8 0.5 5\ngen n1 GND dc 9\nU3: vreg n1 V5 GND LM7805\nr P1 fb 10k\nr fb GND 10k\nU1: comp n2 ref P0 MCP6541\npot 3V3 ref GND 10k 30%\nr P0 n3 220\nled n3 GND red');
    const T0 = Date.now(), at = sec => { p.run(Math.round(200e6 * sec)); return p.circView(); }, a = at(0.05), b = at(0.15), ms = Date.now() - T0;
    check('(v258-pre2) THE DEMO\'S CIRCUIT: U2 (an MCP6002, gain 2) powered from U3 (an LM7805 from 9 V, nothing else on it) gives twice the sine at its peak and its trough (within 2 mV); V5 is 5.00 V; U1 (an MCP6541 against a pot at 30%, 0.99 V) is high at the peak (LED1 on) and low at the trough; the steps are long (1 us) - 0.15 s of it in ' + ms + ' ms',
      !e.length && Math.abs(a.nodes.P1 - 2 * a.nodes.n2) < 0.002 && Math.abs(b.nodes.P1 - 2 * b.nodes.n2) < 0.002 && a.nodes.n2 > 1.25 && b.nodes.n2 < 0.35 && Math.abs(a.nodes.V5 - 5) < 0.005
      && a.nodes.P0 > 2.9 && b.nodes.P0 < 0.25 && b.dt >= 1e-6 && ms < 60000, { a: a.nodes, b: b.nodes, dt: b.dt, ms, e });
  }
};
if (require.main === module) { let n = 0, bad = 0; module.exports(null, null, (name, ok, info) => { n++; if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + name.slice(0, 150) + (ok ? '' : '\n   ' + JSON.stringify(info))); }).then(() => console.log(n + ' checks, ' + bad + ' failed')); }
