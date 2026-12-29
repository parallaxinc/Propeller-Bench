// (v242) ANY PIN OF AN ADD-ON ON A CHIP PIN OR A NODE. Chip, 7 Dec 2026, after the refresher on "logic pins as nodes":
// "Yep, we need that to work". The { addon } block chooses pin by pin:
//   a LOGIC pin on a breadboard node by its name (SER=d1, OE=GND, a tie to 3V3) - in: 1 above 1.85 V, 0 below 1.45 V,
//   between them what it was, an edge at the solver's step; out: 0 / 3.3 V behind 25 ohm, open-drain lets go, a pull-up
//   is 10 k to 3.3 V - and a pin that carries volts (node: true) straight on a chip pin (AN=P3).
// The add-on's code is the same either way. Both chips, through the tools an AI uses (no page).
// Called from run.js; also alone: node tests/lpin-checks.js
const path = require('path'), fs = require('fs'), os = require('os');
module.exports = async function lpinChecks(ctx, DIST, check) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-lpin-')), bench = require(path.join(__dirname, '..', 'tools', 'bench-headless.js')).create({ dir }), VA = require('../src/addons.js');
  const near = (a, b, tol) => Math.abs(a - b) <= tol;
  // an inverter with every kind of pin: IN -> OUT (push-pull) and OD (open-drain with a pull-up) are its opposite; AN carries
  // volts (2.5 V behind 1 k while IN is 0, 1 V while it is 1); EN is an input that idles high
  const LGC = `addon({ about: { name: 'lgc', describes: 'an inverter, for the checks', use: 'IN, OUT; any pin may go on a chip pin or a node' },
  pins: [{ name: 'IN', dir: 'in' }, { name: 'OUT', dir: 'out', drive: 'push-pull', optional: true }, { name: 'OD', dir: 'out', drive: 'open-drain', pull: 'up', optional: true },
         { name: 'EN', dir: 'in', idle: 1, optional: true }, { name: 'AN', node: true, optional: true }],
  make(s, wired) { return { n: 0, last: -1, t: [], lv: [], en: [], wired }; },
  edge(st, t, pin, level) { if (pin === 'EN') { st.en.push(level); return; } st.n++; st.last = level; st.t.push(t); st.lv.push(level);
    return [{ pin: 'OUT', level: level ? 0 : 1 }, { pin: 'OD', level: level ? 0 : 1 }, { pin: 'AN', volts: level ? 1 : 2.5, ohms: 1000 }]; },
  view(st) { return { n: st.n, last: st.last, t: st.t.slice(0, 8), lv: st.lv.slice(0, 8).join(''), en: st.en.join(''), wired: st.wired }; } });`;
  const put = await bench.tool('addon', { action: 'put', source: LGC });
  const P1H = 'CON _clkmode = xtal1 + pll16x\n    _xinfreq = 5_000_000\n', P2H = 'CON _clkfreq = 20_000_000\n';
  const run = async (chip, head, body, clocks) => { const r = await bench.tool('test_program', { source: head + (chip === 'p1' ? P1H : P2H) + body, chip, clocks }); const A = {}; for (const a of r.addons || []) A[a.name] = a; return { A, e: r.error || r.addonsBlockErrors || null }; };

  // ── 1. a chain through nodes: chip -> A -> node x -> B -> nodes y (a load), z (open-drain), and B's volts pin on a chip pin, read back by the chip into C ──
  { const BLK = '{ breadboard\n  r y GND 75\n  r z GND 90k\n}\n{ addon lgc A IN=P0 OUT=x }\n{ addon lgc B IN=x OUT=y OD=z AN=P3 }\n{ addon lgc C IN=P4 }\n';
    // P0 high, low, high, then the level asked - the chip copying P3 to P4 all the while
    const b1 = lvl => 'PUB go\n  dira[0]~~\n  dira[4]~~\n  outa[0]~~\n  copy\n  outa[0]~\n  copy\n  outa[0]~~\n  copy\n  outa[0] := ' + lvl + '\n  repeat\n    outa[4] := ina[3]\nPRI copy\n  repeat 100\n    outa[4] := ina[3]\n';
    const b2 = lvl => 'PUB go()\n  pinh(0)\n  copy()\n  pinl(0)\n  copy()\n  pinh(0)\n  copy()\n  pinw(0, ' + lvl + ')\n  repeat\n    pinw(4, pinr(3))\nPRI copy()\n  repeat 100\n    pinw(4, pinr(3))\n';
    const R = {};
    for (const chip of ['p1', 'p2']) { R[chip] = {}; for (const lvl of [1, 0]) { const r = await run(chip, BLK, (chip === 'p1' ? b1 : b2)(lvl), chip === 'p1' ? 80e6 * 0.04 : 20e6 * 0.04); const A = r.A, N = n => A[n] && A[n].nodes || {};
      R[chip][lvl] = { e: r.e, a: A.A && A.A.view.lv, b: A.B && A.B.view.lv, c: A.C && A.C.view.lv, x: N('A').OUT && N('A').OUT.volts, y: N('B').OUT && N('B').OUT.volts, z: N('B').OD && N('B').OD.volts, an: N('B').AN && N('B').AN.volts, anOn: N('B').AN && N('B').AN.node, inOn: N('B').IN && N('B').IN.node,
        puts: N('B').OUT && N('B').OUT.puts, wired: A.B && A.B.view.wired, warn: [A.A, A.B, A.C].map(q => q && (q.warning || q.error) || '').join('') }; } }
    // P0 high: A.OUT 0 -> x 0 -> B sees 0 -> B.OUT 1: 3.3 V behind 25 ohm into 75 ohm = 2.475 V; B.OD lets go: 10 k up, 90 k down = 2.97 V; AN 2.5 V on P3 -> the chip reads 1 -> C sees 1
    const hi = q => q && !q.e && near(q.x, 0, 0.01) && near(q.y, 3.3 * 75 / 100, 0.005) && near(q.z, 3.3 * 90 / 100, 0.005) && near(q.an, 2.5, 0.01) && q.c === '1' && q.anOn === 'P3' && q.inOn === 'x' && q.puts && q.puts.volts === 3.3 && q.puts.ohms === 25 && q.warn === '';
    // P0 low: x 3.3 V -> B sees 1 -> B.OUT 0 behind 25 ohm: y 0; B.OD pulls low: z ~ 0 (25 ohm against 10 k); AN 1 V -> the chip reads 0 -> C sees 0
    const lo = q => q && !q.e && near(q.x, 3.3, 0.01) && near(q.y, 0, 0.005) && near(q.z, 0, 0.005) && near(q.an, 1, 0.01) && q.c === '10' && q.warn === '';
    const ok = c => hi(R[c][1]) && lo(R[c][0]) && R[c][1].a === '101' && R[c][1].b === '10' && R[c][0].a === '1010' && R[c][0].b === '101' && R[c][1].wired && R[c][1].wired.IN === 'x' && R[c][1].wired.AN === 'P3';
    check('add-ons, ANY PIN ON A CHIP PIN OR A NODE (v242; Chip, 7 Dec 2026: "Yep, we need that to work"), on the Virtual P1 and the Virtual P2 alike, the add-on\'s code the same: add-on A on P0 drives node x, add-on B LISTENS on x (a logic input on a node: its edges are A\'s, turned over) and drives nodes - a push-pull output is 3.3 V behind 25 ohm (2.475 V into 75 ohm) or 0 V, an open-drain one with a pull-up lets go to 10 k up (2.97 V against 90 k) or pulls to 0 (its pull-up is there while it does not drive) - and B\'s pin that carries volts is put straight on chip pin P3 (AN=P3): the chip reads 2.5 V as 1 and 1 V as 0, copies it to P4, and add-on C sees each change there; make() is told what each pin is on (IN: "x", AN: "P3"); no warning',
      put && !put.error && ok('p1') && ok('p2'), { put: put && put.error, R }); }

  // ── 2. a slow edge: one edge, at the crossing (hysteresis); the times against a second add-on on the chip pin itself ──
  { const BLK = '{ breadboard\n  r P0 a 10k\n  c a GND 100n\n}\n{ addon lgc F IN=P0 }\n{ addon lgc S IN=a }\n';
    const b1 = 'PUB go\n  dira[0]~~\n  waitcnt(clkfreq / 200 + cnt)\n  outa[0]~~\n  waitcnt(clkfreq / 100 + cnt)\n  outa[0]~\n  repeat\n', b2 = 'PUB go()\n  pinl(0)\n  waitms(5)\n  pinh(0)\n  waitms(10)\n  pinl(0)\n  repeat\n';
    const R = {}, tau = 10e3 * 100e-9, up = tau * Math.log(3.3 / (3.3 - 1.85)), dn = tau * Math.log(3.3 / 1.45);
    for (const chip of ['p1', 'p2']) { const r = await run(chip, BLK, chip === 'p1' ? b1 : b2, chip === 'p1' ? 80e6 * 0.05 : 20e6 * 0.06), F = r.A.F && r.A.F.view, S = r.A.S && r.A.S.view;
      R[chip] = { e: r.e, f: F && F.lv, s: S && S.lv, dUp: F && S && S.t[0] - F.t[0], dDn: F && S && S.t[1] - F.t[1] }; }
    const ok = q => q && !q.e && q.f === '10' && q.s === '10' && near(q.dUp, up, up * 0.03) && near(q.dDn, dn, dn * 0.03);
    check('add-ons, a logic INPUT on a node behind an RC (10 k, 100 n): the slow edge is ONE edge - 1 once the node is above 1.85 V, 0 once it is below 1.45 V, between them what it was - told at the time the node crosses: 0.82 ms after the chip pin\'s own edge (tau ln(3.3 / 1.45), rising and falling alike), within 3 % on both chips',
      ok(R.p1) && ok(R.p2), { R, up, dn }); }

  // ── 3. ties, an input that idles high, runs of pins, and what is said of a wrong name ──
  { const BLK = '{ breadboard\n  r q GND 10k\n  r P1 e 1k\n}\n{ addon lgc H IN=3V3 OUT=q }\n{ addon lgc G IN=GND EN=e }\n{ addon lgc X IN=9x }\n';
    const R = {};
    for (const chip of ['p1', 'p2']) { const r = await run(chip, BLK, chip === 'p1' ? 'PUB go\n  dira[1]~~\n  waitcnt(clkfreq / 1000 + cnt)\n  outa[1]~~\n  repeat\n' : 'PUB go()\n  pinl(1)\n  waitms(1)\n  pinh(1)\n  repeat\n', chip === 'p1' ? 80e6 * 0.01 : 20e6 * 0.03), A = r.A;
      R[chip] = { e: r.e, h: A.H && A.H.view, q: A.H && A.H.nodes && A.H.nodes.OUT.volts, g: A.G && A.G.view, x: A.X && (A.X.warning || A.X.error) }; }
    const def = { pins: [0, 1, 2, 3].map(i => ({ name: 'Q' + i, dir: 'out' })).concat([{ name: 'V', node: true }]) }, B = VA.parseBlock('{ addon k  Q0..Q3=led1 V=P7 }'), C = VA.connect(def, B.list[0]);
    // H: tied to 3V3 - one edge to 1 at time 0, so OUT 0. G: tied to GND - no edge; its EN (idles high, a 10 k pull-up of its own) on node e, which P1 holds low through 1 k and then drives high: 0 then 1
    const ok = q => q && q.h && q.h.lv === '1' && q.h.t[0] === 0 && near(q.q, 0, 0.005) && q.g && q.g.n === 0 && q.g.en === '01' && /IN=9x: IN goes on a chip pin \(IN=P8\) or on a breadboard node by its name/.test(q.x || '');
    check('add-ons, a pin TIED: a logic input on 3V3 is told one edge to 1 at time 0, one on GND none; an input that idles high, on a node the chip then pulls low and drives high, is told 0 then 1; a run of logic pins on nodes is written as a run of chip pins is (Q0..Q3=led1: led1 .. led4) and a pin that carries volts takes a P number (V=P7: the net P7); a name that is neither (IN=9x) is said so, with both ways to write it',
      ok(R.p1) && ok(R.p2) && !B.errors.length && C.lnodes.Q0 === 'led1' && C.lnodes.Q3 === 'led4' && C.nodes.V === 'P7' && !C.errors.length, { R, C, be: B.errors }); }
  // ── 4. an add-on written before any of this, its outputs on the breadboard's LEDs: the 74HC595, untouched (its demo, both chips) ──
  { const put5 = await bench.tool('addon', { action: 'put', source: fs.readFileSync(path.join(__dirname, 'addons', '74HC595.addon.txt'), 'utf8') }), R = {};
    for (const [chip, file, clocks] of [['p2', '74HC595_LEDs_demo.spin2', 20e6 * 0.1], ['p1', '74HC595_LEDs_demo.spin', 80e6 * 0.1]]) {
      const r = await bench.tool('test_program', { source: fs.readFileSync(path.join(__dirname, 'addons', file), 'utf8'), chip, clocks }), a = r.addons && r.addons[0], bb = r.breadboard || {};
      R[chip] = { e: r.error || r.addonsBlockErrors || (a && (a.warning || a.error)) || null, view: a && a.view, q: a && a.nodes && [0, 1, 2, 3, 4, 5, 6, 7].map(i => +a.nodes['Q' + i].volts.toFixed(2)).join(' '), ma: (bb.parts || []).filter(p => p.kind === 'led').map(p => +(+p.avgCurrent_mA).toFixed(1)).join(' '), oe: a && a.nodes && a.nodes.OE.node, pins: a && Object.keys(a.pins || {}).join(' ') }; }
    const ok = q => q && !q.e && q.view && q.view.outputs === 0xA5 && q.view.enabled === true && q.q === '3.2 0 3.2 0 0 3.2 0 3.2' && /^3\.[89] 0 3\.[89] 0 0 3\.[89] 0 3\.[89]$/.test(q.ma) && q.oe === 'GND' && q.pins === 'SER SRCLK RCLK';
    check('add-ons, the 74HC595 as it was written (logic pins, not a line changed) with its eight OUTPUTS ON BREADBOARD NODES - each a LAMP sub-circuit, 330 ohm and a red LED - its OE tied to GND and its serial output on a node of its own (tests/addons/74HC595_LEDs_demo.spin2 and .spin): the program shifts $A5 in on three chip pins and the LEDs of the ones light, 3.9 mA each (the average over the look: 3.8 on the P1, which starts later) from 3.2 V on the node, the others dark - on the Virtual P2 and the Virtual P1',
      put5 && !put5.error && ok(R.p2) && ok(R.p1), R); }
  // ── 5. (v242-pre2) the solver passes over idle steps with add-ons on the circuit too - and what is seen is what every step gives ──
  { const { compile, P2Sim } = require('./simrun.js'), src = fs.readFileSync(path.join(__dirname, 'addons', '74HC595_LEDs_demo.spin2'), 'utf8'), A5 = fs.readFileSync(path.join(__dirname, 'addons', '74HC595.addon.txt'), 'utf8'), circ = /\{ breadboard\n([\s\S]*?)\n\}/.exec(src)[1], r = await compile(src), R = {};
    for (const [key, blk] of [['listens', '{ addon 74HC595 SER=P8 SRCLK=P9 RCLK=P10 OE=GND QHS=qhs Q0..Q7=q0 }'], ['ahead', '{ addon 74HC595 SER=P8 SRCLK=P9 RCLK=P10 OE=P11 QHS=qhs Q0..Q7=q0 }']]) { R[key] = {};
      for (const every of [0, 1]) { const was = P2Sim.BB_EVERY_STEP; P2Sim.BB_EVERY_STEP = every;
        try { const p = new P2Sim(); p.load(r.binary); p.setAddons(VA.resolve(VA.parseBlock(blk).list, () => A5).addons); p.setCircuit(circ, []); let steps = 0; const o = p.bbStep.bind(p); p.bbStep = function (...a) { steps++; return o(...a); };
          const seen = []; for (let k = 1; k <= 8; k++) { p.run(20e6 * 0.07 * k); const v = p.circView(); seen.push([0, 1, 2, 3, 4, 5, 6, 7].map(i => v.nodes['q' + i].toFixed(4)).join(' ') + ' ' + p.addonsNow()[0].view.outputs); }
          R[key][every] = { steps, seen: seen.join(' | ') }; } finally { P2Sim.BB_EVERY_STEP = was; } } }
    const ok = q => q[0].seen === q[1].seen && /3\.20/.test(q[0].seen) && q[0].steps < 3000 && q[1].steps > 200000;
    check('breadboard, the solver passes over steps in which nothing moves WITH ADD-ONS ON THE CIRCUIT (v242-pre2; Chip, 8 Dec 2026: "Did the pins being nodes slow down the simulation?" - it had: any add-on on a node made the P2\'s solver take every step, the 74HC595 LED demo 1.8 million of them for two seconds): the demo over 0.56 s, looked at eight times, takes under 3,000 steps where it took hundreds of thousands, and every node\'s volts and the register\'s outputs at each look are those of taking every step, to the digit - the add-on that listens on a node (OE=GND) and the one that does not (OE on a chip pin) alike',
      ok(R.listens) && ok(R.ahead), R); }
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { }
};
if (require.main === module) (async () => {
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got, null, 1).slice(0, 6000))); };
  await module.exports(null, null, check); console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
})();
