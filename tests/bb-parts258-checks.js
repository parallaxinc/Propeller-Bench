// (v258-pre1) THE BREADBOARD'S NEW PARTS AND SETTINGS, on both chips' solvers (Chip, 20 Dec 2026, of the diagram rework he agreed
// to between 04:13 and 05:36 - "Yes, but can you do them all without prompting me?"):
//   - a TOGGLE WITH TWO THROWS: switch COMMON UP DOWN [up|down] - the common joined to one throw or the other; a click throws it
//   - THE PHOTOTRANSISTOR (his "yes"): photo C E led=LED1 - its collector's current the LED's times ctr (100% unless written) - or,
//     with no LED, 2 mA at full light times the light set with the mouse; it falls away as C comes down to E
//   - A MODEL'S NAME BESIDE ANY PART, as in SPICE (05:11 "Can we just give a resistor an Rname next to it, like in SPICE?", 05:12
//     "yes"): part NAME KIND ... for c, l, led, ldr, asw, r with the kind's own settings; a name that reads as a value or a
//     designator is refused
//   - A DC GENERATOR IS A BENCH SUPPLY: 0.1 ohm unless written (05:20 "Yes, good idea."); the amplitude may be written ±1V or +-1V
//     and every figure with its unit
// Called from run.js; also alone: node tests/bb-parts258-checks.js
const path = require('path');
module.exports = async function bbParts258Checks(ctx, DIST, check) {
  const { compile, P2Sim } = require('./simrun.js'), C = require(path.join(__dirname, '..', 'src', 'p1circuit.js'));
  // ── the block's lines ──
  const pr = P2Sim.parseBreadboard(`part ELKO100 c 100u esr=0.1 v0=0
part LDR_GL55 ldr dark=2M bright=500
part HIBRITE led color=white vf=3.0
part R1 r 10k
part 4k7 r 4k7
C3: c a b ELKO100
ELKO100 x y
LDR1: ldr P0 GND LDR_GL55
D1: led P1 GND HIBRITE
SW1: switch c u d down
SW2: switch c u up
SW3: switch c u on
Q1: photo P2 GND led=d1
Q2: photo P3 GND light=40% ctr=200%
GEN1: gen out GND sine 1.65V ±1V 1kHz
GEN2: gen o2 GND square 1.65 +-0.5V 2kHz
G2: gen v5 GND dc 5
G3: gen v6 GND sine 0 1 1k
Q3: photo P4 GND led=NOPE`);
  const P = id => pr.parts.find(p => p.id === id) || {};
  check('(v258) the block: a part line for c, ldr, led (part ELKO100 c 100u esr=0.1 v0=0) is named where the value goes - c a b ELKO100, or ELKO100 a b - and gives that kind\'s settings (100 uF, 0.1 ohm); an LDR\'s dark / bright and an LED\'s colour and vf the same. A name that reads as a designator (R1) or a value (4k7) is refused',
    Math.abs(P('C3').c - 1e-4) < 1e-12 && P('C3').esr === 0.1 && P('C3').model === 'ELKO100' && P('C1').nets.join() === 'x,y' && Math.abs(P('C1').c - 1e-4) < 1e-12
    && P('LDR1').dark === 2e6 && P('LDR1').bright === 500 && P('D1').color === 'white' && P('D1').vf === 3 && pr.errors.filter(e => /cannot be called "(R1|4k7)"/.test(e.msg)).length === 2, { parts: pr.parts.map(p => [p.id, p.kind, p.model, p.c, p.esr, p.dark, p.color, p.vf]), errors: pr.errors });
  check('(v258) the block: a toggle with two throws - switch C U D [up|down]: three nodes, up unless down is written; the two-pin switch is as it was (on, or up, closes it)',
    P('SW1').nets.join() === 'c,u,d' && P('SW1').throws === 2 && P('SW1').on === false && P('SW2').on === true && !P('SW2').throws && P('SW3').on === true, { SW1: P('SW1'), SW2: P('SW2'), SW3: P('SW3') });
  check('(v258) the block: the phototransistor - photo C E led=NAME (the LED found by its name in any case: d1 is D1) [ctr=200%] [light=40%]; an LED that is not in the circuit is said',
    P('Q1').led === 'D1' && P('Q1').ctr === 1 && P('Q2').led === null && Math.abs(P('Q2').light - 0.4) < 1e-9 && P('Q2').ctr === 2 && pr.errors.some(e => /Q3: no LED is called NOPE/.test(e.msg)), { Q1: P('Q1'), Q2: P('Q2'), errors: pr.errors });
  check('(v258) the block: a generator\'s figures with their units and the amplitude written ±1V or +-0.5V; a dc generator is a bench supply - 0.1 ohm unless r= is written (the others keep 50)',
    JSON.stringify([P('GEN1').spec.kind, P('GEN1').spec.v, P('GEN1').spec.amp, P('GEN1').spec.f, P('GEN1').r]) === JSON.stringify(['sine', 1.65, 1, 1000, 50]) && P('GEN2').spec.amp === 0.5 && P('GEN2').spec.f === 2000 && P('G2').r === 0.1 && P('G3').r === 50,
    { GEN1: P('GEN1'), GEN2: P('GEN2'), G2: P('G2'), G3: P('G3') });

  // ── the solvers ──
  const CIRC = `SW1: switch P0 3V3 GND up
R1: r P1 a 220
LED1: led a GND red
R2: r 3V3 P2 10k
Q1: photo P2 GND led=LED1
R3: r 3V3 b 1k
Q3: photo b GND led=LED1 ctr=50%
R4: r 3V3 P4 10k
Q2: photo P4 GND light=0%
G1: gen v5 GND dc 5V
RL: r v5 GND 100
part ELKO100 c 100u esr=0.1 v0=0
C1: c v5 GND ELKO100`;
  const r = await compile('CON _clkfreq = 20_000_000\nPUB go()\n  pinl(1)\n  waitms(2)\n  pinh(1)\n  repeat\n');
  const p = new P2Sim(); p.load(r.binary); const errs = p.setCircuit(CIRC);
  p.run(20e6 * 0.0015); const v0 = p.circView();
  for (let k = 0; k < 400 && !p.log.some(e => e.o0 >>> 1 & 1); k++) p.run(p.now + 20000);      // (to P1's rise, then a millisecond on)
  p.run(p.now + 20e6 * 0.001); const v1 = p.circView();
  p.setPart('SW1', { on: false }); p.setPart('Q2', { light: 1 }); p.run(p.now + 20e6 * 0.001); const v2 = p.circView();
  const part = (v, id) => v.parts.find(q => q.id === id) || {};
  const iLed = (v1.nodes.P1 - v1.nodes.a) / 220, iQ3 = (3.3 - v1.nodes.b) / 1000;
  const o2 = { errs, before: { P0: v0.nodes.P0, P2: v0.nodes.P2, led: part(v0, 'LED1').i, v5: v0.nodes.v5 }, after: { P2: v1.nodes.P2, led: iLed, q1: part(v1, 'Q1'), b: v1.nodes.b, iQ3, P4: v1.nodes.P4 }, thrown: { P0: v2.nodes.P0, P4: v2.nodes.P4, q2: part(v2, 'Q2') } };
  check('(v258) the Virtual P2: the toggle up joins P0 to 3.3 V, thrown (a click: on false) to ground; the opto-coupler - P1 low, the LED dark, Q1 off and P2 pulled up to 3.3 V; P1 high, about 6 mA in the LED and Q1 pulls P2 down to its saturation (under 0.3 V, said "sat"); Q3 at ctr=50% into 1k takes HALF the LED\'s current (in the active region: within 2%); Q2 with no LED at no light leaves P4 high, turned to full light it pulls P4 down; the dc generator of 5 V into 100 ohms gives 4.995 V (its 0.1 ohm), with the capacitor named ELKO100 across it',
    !errs.length && Math.abs(v0.nodes.P0 - 3.3) < 0.01 && v0.nodes.P2 > 3.25 && (v0.nodes.P1 - v0.nodes.a) / 220 < 1e-6 && iLed > 0.004 && iLed < 0.008 && v1.nodes.P2 < 0.3 && part(v1, 'Q1').st === 'sat'
    && Math.abs(iQ3 - 0.5 * iLed) < 0.02 * iLed && v1.nodes.P4 > 3.25 && Math.abs(v2.nodes.P0) < 0.01 && v2.nodes.P4 < 0.3 && Math.abs(v0.nodes.v5 - 5 * 100 / 100.1) < 0.002, o2);
  // the P1's solver: the same circuit without the generator and the capacitor (solved at each change of a pin, as the P1's is)
  const P1C = CIRC.split('\n').filter(l => !/^(G1|RL|part|C1):?/.test(l)).join('\n');
  const c = C.build(P2Sim.parseBreadboard(P1C).parts, 0, 80e6);
  C.pinEdge(c, 0, 0, 1 << 1); C.step(c, 1, 1 / 80e6, 80e6); const w0 = C.view(c, 1);
  C.pinEdge(c, 100, 1 << 1, 1 << 1); C.step(c, 101, 101 / 80e6, 80e6); const w1 = C.view(c, 101);
  C.setPart(c, 'SW1', { on: false }); C.setPart(c, 'Q2', { light: 1 }); C.step(c, 200, 200 / 80e6, 80e6); const w2 = C.view(c, 200);
  const jLed = (w1.nodes.P1 - w1.nodes.a) / 220, jQ3 = (3.3 - w1.nodes.b) / 1000;
  check('(v258) the Virtual P1: the same - the toggle up and thrown, the opto-coupler off and on (P2 high, then pulled down; Q3 at ctr=50% half the LED\'s current), Q2\'s light turned up with the mouse',
    Math.abs(w0.nodes.P0 - 3.3) < 0.01 && w0.nodes.P2 > 3.25 && jLed > 0.003 && w1.nodes.P2 < 0.3 && Math.abs(jQ3 - 0.5 * jLed) < 0.02 * jLed && w1.nodes.P4 > 3.25 && Math.abs(w2.nodes.P0) < 0.01 && w2.nodes.P4 < 0.3,
    { before: { P0: w0.nodes.P0, P2: w0.nodes.P2 }, after: { P2: w1.nodes.P2, led: jLed, jQ3 }, thrown: { P0: w2.nodes.P0, P4: w2.nodes.P4 } });
  // (v258-pre14) a part the block leaves unnamed does not take a name written for another (the drawing's R1, read after it)
  { const r = P2Sim.parseBreadboard(['  gen    sig GND sine 1.65 1 1k', '  r      sig P0 1k', '  POT1:  pot    3V3 P0 GND 1k', '  R1:    r      P0 n1 220', '  LED1:  led    n1 GND red', '  R2: r P8 n2 220'].join('\n'));
    const ids = r.parts.map(q => q.id + ' ' + q.nets.join(' '));
    check('(v258-pre14) the block\'s unnamed r, written before the drawing\'s R1 and R2, is R3: no "two parts are called R1", and R1 is still P0 to n1',
      !r.errors.length && ids.includes('R3 sig P0') && ids.includes('R1 P0 n1') && ids.includes('R2 P8 n2'), { ids, errors: r.errors }); }
  // (v258-pre19) on the P1, an LED's shown current is its 30 ms average: its pin dropped, 40 ms on it is 0 (it had been a 30 ms
  // exponential, still about a quarter of a mA then)
  { const c = C.build(P2Sim.parseBreadboard('R2: r P8 n2 220\nLED2: led n2 GND green').parts, 0, 80e6);
    C.pinEdge(c, 1, 1 << 8, 1 << 8); C.step(c, 2, 2 / 80e6, 80e6); const T1 = 0.02 * 80e6; C.step(c, T1, T1 / 80e6, 80e6); const on = C.view(c, T1).parts.find(q => q.id === 'LED2').i;
    C.pinEdge(c, T1 + 1, 1 << 8, 0); C.step(c, T1 + 2, (T1 + 2) / 80e6, 80e6); const just = C.view(c, T1 + 2).parts.find(q => q.id === 'LED2'), T2 = T1 + 0.04 * 80e6, off = C.view(c, T2).parts.find(q => q.id === 'LED2').glowI;
    check('(v258-pre19, pre20) the Virtual P1: an LED whose pin goes low - its current now (i, what its label shows, as its resistor\'s) is 0 at once; its 30 ms average (glowI, its glow) still mA then and 0 40 ms later',
      on > 0.002 && Math.abs(off) < 1e-6 && Math.abs(just.i) < 1e-6 && just.glowI > 0.002, { on, off, just }); }
};
if (require.main === module) { let n = 0, bad = 0; module.exports(null, null, (name, ok, info) => { n++; if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + name.slice(0, 160) + (ok ? '' : '\n   ' + JSON.stringify(info))); }).then(() => console.log(n + ' checks, ' + bad + ' failed')); }
