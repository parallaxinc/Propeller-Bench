// (v241) SUB-CIRCUITS in the breadboard block: "sub NAME node node ..." to "end" is a circuit of the block's own with
// named nodes; a line "U1: NAME P3 m1 vmot" uses it. P2.parseBreadboard EXPANDS each use into ordinary parts (U1.R1 on
// U1.g ...), so both chips' solvers, the window, the scope and an AI's runs get parts as they always did.
// Chip, 7 Dec 2026: "go" (to: sub ... end in the breadboard block, used like any part; inner parts drawn as U1.R1).
// (pre2) Chip, 12:48: "Could subcircuits appear on the breadboard as blocks, but then clicking them shows their guts?" - 13:02: "go".
// Called from run.js; also alone: node tests/sub-checks.js
const path = require('path');
module.exports = async function subChecks(ctx, DIST, check) {
  const { compile, P2Sim } = require('./simrun.js'), C = require(path.join(__dirname, '..', 'src', 'p1circuit.js'));
  const near = (a, b, tol) => Math.abs(a - b) <= tol;

  // ── the block's lines ──
  const pr = P2Sim.parseBreadboard([
    "sub DIV top mid          ' a divider with a filter",   // 1
    '  r top mid 10k',                                       // 2
    '  r mid GND 10k',                                       // 3
    '  c mid x 100n',                                        // 4
    '  RX: r x GND 1k',                                      // 5
    'end',                                                   // 6
    'sub TWO a b',                                           // 7
    '  DIV a n',                                             // 8
    '  D2: DIV n b',                                         // 9
    'end',                                                   // 10
    'U1: DIV 3V3 P0',                                        // 11
    'DIV vin P1',                                            // 12
    'TWO P2 P3',                                             // 13
    'r P4 GND 1k',                                           // 14
  ].join('\n'));
  const got = pr.parts.map(p => [p.id, p.kind, p.nets.join(' '), p.line, p.sub || '', p.of || '']);
  const want = [
    ['U1.R1', 'r', '3V3 P0', 2, 'U1', 'DIV'], ['U1.R2', 'r', 'P0 GND', 3, 'U1', 'DIV'], ['U1.C1', 'c', 'P0 U1.x', 4, 'U1', 'DIV'], ['U1.RX', 'r', 'U1.x GND', 5, 'U1', 'DIV'],
    ['U2.R1', 'r', 'vin P1', 2, 'U2', 'DIV'], ['U2.R2', 'r', 'P1 GND', 3, 'U2', 'DIV'], ['U2.C1', 'c', 'P1 U2.x', 4, 'U2', 'DIV'], ['U2.RX', 'r', 'U2.x GND', 5, 'U2', 'DIV'],
    ['U3.U1.R1', 'r', 'P2 U3.n', 2, 'U3.U1', 'DIV'], ['U3.U1.R2', 'r', 'U3.n GND', 3, 'U3.U1', 'DIV'], ['U3.U1.C1', 'c', 'U3.n U3.U1.x', 4, 'U3.U1', 'DIV'], ['U3.U1.RX', 'r', 'U3.U1.x GND', 5, 'U3.U1', 'DIV'],
    ['U3.D2.R1', 'r', 'U3.n P3', 2, 'U3.D2', 'DIV'], ['U3.D2.R2', 'r', 'P3 GND', 3, 'U3.D2', 'DIV'], ['U3.D2.C1', 'c', 'P3 U3.D2.x', 4, 'U3.D2', 'DIV'], ['U3.D2.RX', 'r', 'U3.D2.x GND', 5, 'U3.D2', 'DIV'],
    ['R1', 'r', 'P4 GND', 14, '', '']];
  check('sub-circuits (v241): "sub NAME nodes ... end" in the breadboard block is not parts on the board - a line that begins with its name uses it, and each use is expanded into ordinary parts: named U1.R1 (the use\'s name, then the part\'s own or the usual one), its named nodes the nodes the line gives, its other nodes its own (U1.x), GND as the board\'s; a use without a name is U2, U3; a sub may use another (U3.U1.R1, U3.n between them); each part keeps the line of the sub it was written on',
    JSON.stringify(got) === JSON.stringify(want) && !pr.errors.length
    && JSON.stringify(pr.subs) === JSON.stringify([{ name: 'DIV', nodes: ['top', 'mid'], params: [], line: 1, end: 6, uses: 4 }, { name: 'TWO', nodes: ['a', 'b'], params: [], line: 7, end: 10, uses: 1 }])
    && pr.insts.map(i => i.id + '=' + i.of).join(' ') === 'U1=DIV U2=DIV U3=TWO U3.U1=DIV U3.D2=DIV', { got, errors: pr.errors, subs: pr.subs, insts: pr.insts });

  const E = t => P2Sim.parseBreadboard(t).errors.map(e => e.line + ': ' + e.msg);
  const e1 = E('sub DIV a b\n r a b 1k\nend\nDIV P5'), e2 = E('sub BAD q\n zork q GND\nend'), e3 = E('sub LOOP a\n LOOP a\nend\nLOOP P1'), e4 = E('sub r a b\n r a b 1k\nend'),
    e5 = E('sub X a P3\nend'), e6 = E('sub X a\n r a GND 1k'), e7 = E('end'), e8 = E('sub X a\n r a GND 1k\nend\nsub X b\nend'), e9 = E('sub X a\n r a GND 1k\nend\nX P1 r=5'),
    e10 = E('sub X a\n r a GND\nend\nX P1\nX P2'), e11 = E('sub X a\n sub Y b\n r a GND 1k\nend'), e12 = E('sub X a a\nend'), e13 = E('sub X\nend');
  const pd = P2Sim.parseBreadboard("sub F d g\n part MyFet nmos vth=1.2 rds=0.05@4.5 rds=0.08@2.5 ciss=300p coss=40p crss=20p vsd=0.75@1\n myfet d g GND\nend\nF out P8\nnmos o2 P9 GND MyFet");
  check('sub-circuits: what is wrong is said, with its line - the wrong number of nodes on a use; a bad line inside a sub (said once, as "in sub NAME", though it is used twice; and said when nothing uses it); a sub that uses itself; a sub called as a part is; a pin as one of its nodes; no end; an end alone; two of a name; key=value on a use; a sub inside a sub; a node named twice; no nodes. A part line inside a sub is the block\'s as anywhere',
    /^4: DIV has 2 nodes \(a b\): 1 given$/.test(e1[0]) && e1.length === 1 && e2.length === 1 && /^2: in sub BAD: unknown part "zork"/.test(e2[0]) && /sub-circuit it defines/.test(e2[0])
    && e3.length === 1 && /^2: in sub LOOP: .*does LOOP use itself/.test(e3[0]) && /^1: a sub-circuit cannot be called "r"/.test(e4[0]) && /^1: P3 is the board's own/.test(e5[0])
    && e6.length === 1 && /^1: sub X has no end$/.test(e6[0]) && /^1: end, with no sub before it$/.test(e7[0]) && /^4: two sub-circuits are called X$/.test(e8[0]) && /^4: X is a sub-circuit with no values of its own: its line gives its nodes only \(X a\)$/.test(e9[0])
    && e10.length === 1 && /^2: in sub X: a resistor needs its value/.test(e10[0]) && /^2: sub X is still open/.test(e11[0]) && /^1: sub X names a twice$/.test(e12[0]) && /^1: sub X needs at least one node/.test(e13[0])
    && !pd.errors.length && pd.parts.length === 2 && pd.parts[0].id === 'U1.M1' && pd.parts[0].model === 'MyFet' && pd.parts[1].model === 'MyFet',
    { e1, e2, e3, e4, e5, e6, e7, e8, e9, e10, e11, e12, e13, pd: pd.errors });

  // ── (pre7) values: a sub's own after its nodes (name=what it is), a use's in their place, $name in the sub's lines ──
  {
    const pv = P2Sim.parseBreadboard('sub DIV top mid r=10k c=100n v=0.3\n r top mid $r\n c mid GND $c\n d mid GND vf=$v\nend\nsub TWO a b r=1k\n DIV a n r=$r\n DIV n b\nend\nU1: DIV 3V3 P0\nU2: DIV vin P1 r=4k7 C=1u\nTWO P2 P3 r=22k');
    const g = id => pv.parts.find(q => q.id === id) || {}, near1 = (a, b) => Math.abs(a - b) <= 1e-9 * Math.abs(b);
    const bad = t => P2Sim.parseBreadboard(t).errors.map(e => e.line + ': ' + e.msg);
    const b1 = bad('sub X a r=1k\n r a GND $q\nend\nX P1\nX P2 z=3\nX P3 r=\nsub Y r=1k a\nend\nsub Z a r=1 R=2\nend\nsub W a r=1k b\nend');
    check('values handed to a use (v241-pre7): "sub DIV top mid r=10k c=100n" names the sub\'s values after its nodes with what each is; its lines write one as $r - as a value, inside key=value (vf=$v), and on a use of another sub (DIV a n r=$r); a use gives its own (U2: DIV vin P1 r=4k7 C=1u - the name in either case) and the rest are the sub\'s; a use inside a use is handed its own. Said: a $name the sub has not; a value on a use the sub has not (with those it has); a value with nothing after =; a value before any node; one twice; a node after a value',
      !pv.errors.length && g('U1.R1').r === 10000 && near1(g('U1.C1').c, 100e-9) && g('U1.D1').vf === 0.3 && g('U2.R1').r === 4700 && near1(g('U2.C1').c, 1e-6) && g('U3.U1.R1').r === 22000 && g('U3.U2.R1').r === 10000
      && JSON.stringify(pv.subs[0].params) === JSON.stringify([{ name: 'r', def: '10k' }, { name: 'c', def: '100n' }, { name: 'v', def: '0.3' }]) && pv.insts[1].vals.r === '4k7' && pv.insts[1].vals.c === '1u' && pv.insts[0].vals.r === '10k'
      && b1.length === 6 && /^7: sub Y needs at least one node/.test(b1[0]) && /^9: sub Z has R twice/.test(b1[1]) && /^11: sub W: its nodes come first, then its values \(b is after r=\)/.test(b1[2]) && /^2: in sub X: \$q is not a value of this sub/.test(b1[3]) && /^5: X has no value "z" \(it has: r=1k\)/.test(b1[4]) && /^6: r= needs its value \(r=1k\)/.test(b1[5]),
      { errors: pv.errors, parts: pv.parts.map(q => [q.id, q.r || q.c || q.vf]), subs: pv.subs, vals: pv.insts.map(i => i.vals), b1 });
  }

  // ── the same circuit written with a sub and written out: the same volts, on both chips' solvers ──
  // two inverting stages with a load each (an N-channel switch, its gate resistor, a pull-up) and an RC behind the second
  const SUB = ['sub INV in out', '  r in g 1k', '  nmos out g GND AO3400A', '  r 3V3 out 330', '  c g GND 1n', 'end', 'A: INV P8 mid', 'B: INV mid res', 'r res f 10k', 'c f GND 10n'].join('\n');
  const FLAT = ['r P8 ag 1k', 'nmos mid ag GND AO3400A', 'r 3V3 mid 330', 'c ag GND 1n', 'r mid bg 1k', 'nmos res bg GND AO3400A', 'r 3V3 res 330', 'c bg GND 1n', 'r res f 10k', 'c f GND 10n'].join('\n');
  const MAP = { mid: 'mid', res: 'res', f: 'f', 'A.g': 'ag', 'B.g': 'bg' };
  const r = await compile('CON _clkfreq = 20_000_000\nPUB go()\n  pinl(8)\n  waitms(20)\n  pinh(8)\n  repeat\n');
  const p2 = circ => { const p = new P2Sim(); p.load(r.binary); const er = []; p.setCircuit(circ, er); while (!(p.pinsDir[0] >>> 8 & 1)) p.run(p.now + 20000); p.run(p.now + 20e6 * 0.01); const lo = p.circView(); p.run(p.now + 20e6 * 0.06); return [lo, p.circView(), er]; };
  const p1 = circ => {
    const c = C.build(P2Sim.parseBreadboard(circ).parts, 0, 80e6); let t = 1; C.pinEdge(c, 0, 0, 1 << 8);
    const run = n => { const end = t + n; if (!c.dyn) { C.step(c, end, end / 80e6, 80e6); t = end; return; } for (; t <= end; t++) if ((t - c.t0) % c.dtClk === 0) C.step(c, t, t / 80e6, 80e6); };
    run(80e6 * 0.002); const lo = C.view(c, t); C.pinEdge(c, t, 1 << 8, 1 << 8); run(80e6 * 0.002); return [lo, C.view(c, t)];
  };
  const rows = [], bad = [];
  for (const [chip, f] of [['P2', p2], ['P1', p1]]) {
    const [sl, sh] = f(SUB), [fl, fh] = f(FLAT);
    for (const [when, s, fv] of [['low', sl, fl], ['high', sh, fh]]) for (const k in MAP) {
      const a = s.nodes[k], b = fv.nodes[MAP[k]]; rows.push({ chip, when, node: k, sub: a, flat: b });
      if (!(typeof a === 'number' && typeof b === 'number' && near(a, b, 1e-9))) bad.push({ chip, when, node: k, sub: a, flat: b });
    }
    const ids = sh.parts.map(p => p.id).join(' ');
    if (ids !== 'A.R1 A.M1 A.R2 A.C1 B.R1 B.M1 B.R2 B.C1 R1 C1') bad.push({ chip, ids });
    // and it does what two inverters do: P8 low - mid high, res low; P8 high - mid low, res high (f follows res)
    if (!(sl.nodes.mid > 3.2 && sl.nodes.res < 0.05 && sh.nodes.mid < 0.05 && sh.nodes.res > 3.2 && near(sh.nodes.f, sh.nodes.res, 0.02))) bad.push({ chip, low: sl.nodes, high: sh.nodes });
  }
  check('a circuit written with a sub-circuit used twice (an inverting stage: a gate resistor, an AO3400A, its load, a capacitor on the gate) gives the very volts of the same circuit written out part by part - every node, the stages\' own inner ones too (A.g, B.g), with P8 low and with P8 high, on the Virtual P2\'s solver and the Virtual P1\'s; the view names the parts A.R1 .. B.C1; and it inverts twice',
    !bad.length && rows.length === 20, bad.length ? bad : rows);

  // ── (pre3) NOTHING MOVING: the P2's solver passes over whole steps while no input changes and the circuit is steady ──
  // Chip, 7 Dec 2026, of the demo (two MOSFET stages, their gate resistors making steps of 80 ns): "when I press the
  // buttons, it takes several seconds for the LEDs to light" - it ran at a fifth of real time, sitting still.
  {
    const progs = [await compile('CON _clkfreq = 20_000_000\nPUB go()\n  pinh(9)\n  repeat\n    pint(8)\n    waitms(3)\n'),
      await compile('CON _clkfreq = 20_000_000\nPUB go() | d\n  pinstart(8, P_OE | P_PWM_SAWTOOTH, 1 | 200 << 16, 0)\n  repeat\n    repeat d from 0 to 200 step 40\n      wypin(8, d)\n      waitms(2)\n')];
    const circs = ['r P8 g 1k\nnmos mid g GND AO3400A\nr 3V3 mid 330\nr mid g2 1k\nnmos o g2 GND\nr 3V3 o 330\nc g2 GND 1n\nled o GND red\nbutton P9 k\nr k a 220\nled a GND green',
      'r P8 a 10k\nc a GND 100n\nr a b 4k7\nc b GND 10n\nnpn q b GND\nr 3V3 q 1k', 'r P8 g 100\nnmos sw g GND AO3400A\nl 3V3 sw 1m\nd sw out schottky\nc out GND 1u\nr out GND 1k'];
    const runs = [], diff = [];
    for (let a = 0; a < progs.length; a++) for (let b = 0; b < circs.length; b++) {
      const go = every => { P2Sim.BB_EVERY_STEP = every; const p = new P2Sim(); p.load(progs[a].binary); p.setCircuit(circs[b]); let n = 0; const push = p.bbPush; p.bbPush = function (c, t) { n++; return push.call(this, c, t); };
        const out = []; for (let k = 0; k < 300; k++) { if (b === 0 && (k === 100 || k === 200)) p.setPart('BTN1', { pressed: k === 100 }); p.run(p.now + 20e6 * 0.00005 + (k % 7) * 3); out.push(Object.values(p.circView().nodes).join(',')); } return { out, n }; };
      const e = go(true), j = go(false); P2Sim.BB_EVERY_STEP = false;
      const d = e.out.findIndex((x, k) => x !== j.out[k]); runs.push({ prog: a, circ: b, steps: e.n, with: j.n }); if (d >= 0) diff.push({ prog: a, circ: b, at: d, every: e.out[d], jump: j.out[d] });
    }
    // the demo's own case: a pin toggling four times a second into MOSFET stages - a quarter of a second of it
    P2Sim.BB_EVERY_STEP = false;
    const pd = new P2Sim(); pd.load((await compile('CON _clkfreq = 20_000_000\nPUB go()\n  pinh(9)\n  repeat\n    pint(8)\n    waitms(250)\n')).binary); pd.setCircuit(SUB + '\nbutton P9 k\nr k a2 220\nled a2 GND green');
    let nd = 0; { const push = pd.bbPush; pd.bbPush = function (c, t) { nd++; return push.call(this, c, t); }; }
    for (let k = 0; k < 50; k++) { pd.run(pd.now + 20e6 * 0.005); pd.circView(); } const v0 = pd.circView(); pd.setPart('BTN1', { pressed: true }); pd.run(pd.now + 20e6 * 0.05); const v1 = pd.circView();
    const ledI = v => v.parts.find(q => q.kind === 'led').i;
    check('the Virtual P2\'s solver passes over the steps in which nothing moves (v241-pre3): every node\'s volts are THE SAME NUMBERS, to the last bit, with the steps taken one by one and with them passed over - a pin toggling and a PWM changing its duty, into two MOSFET stages with an LED and a button pressed and let go, an RC ladder into a transistor, a boost converter - 300 readings each; the toggling case, read every 50 us, takes fewer steps; a quarter of a second of the demo\'s circuit (a pin toggling four times a second) is under a tenth of the nearly four million steps it was; and a button pressed in it lights its LED within 50 ms of the chip\'s time',
      !diff.length && runs.length === 6 && runs[0].with < runs[0].steps * 0.8 && runs.every(r => r.with <= r.steps) && nd < 400000 && !(ledI(v0) > 1e-6) && ledI(v1) > 0.004,
      { diff: diff.slice(0, 2), runs, demoSteps: nd, led: [ledI(v0), ledI(v1)] });
  }

  // ── (pre5) the same for the Virtual P1's solver: a stretch like the one before, which moved nothing, is not solved ──
  // (it had no such way out at all: the demo's circuit ran at five thousandths of real time on the Virtual P1)
  {
    const circs = ['r P8 g 1k\nnmos mid g GND AO3400A\nr 3V3 mid 330\nr mid g2 1k\nnmos o g2 GND\nr 3V3 o 330\nc g2 GND 1n\nled o GND red\nbutton P9 k\nr k a 220\nled a GND green',
      'r P8 a 10k\nc a GND 100n\nr a b 4k7\nc b GND 10n\nnpn q b GND\nr 3V3 q 1k', 'r P8 g 100\nnmos sw g GND AO3400A\nl 3V3 sw 1m\nd sw out schottky\nc out GND 1u\nr out GND 1k'];
    const run = (circ, every, skipping) => { C.everyStep(every); const c = C.build(P2Sim.parseBreadboard(circ).parts, 0, 80e6); let t = 1, out = 1 << 9, n = 0, sk = 0; C.pinEdge(c, 0, out, (1 << 8) | (1 << 9)); const res = [];
      for (let k = 0; k < 16; k++) { const end = t + 80e6 * 0.0004 + (k % 5) * 7, first = t + ((c.dtClk - ((t - c.t0) % c.dtClk)) % c.dtClk);
        for (t = first; t <= end; t += c.dtClk) {
          if (skipping && c.still) { const g = c.t0 + Math.floor((end - c.t0) / c.dtClk) * c.dtClk; if (g > t && C.skip(c, g, g / 80e6, 80e6)) { sk++; t = g; continue; } }      // (as the worker does: on to the last grid clock before the next change)
          C.step(c, t, t / 80e6, 80e6); n++; }
        if (k === 5) C.setPart(c, 'BTN1', { pressed: true }); if (k === 11) C.setPart(c, 'BTN1', { pressed: false });
        out ^= 1 << 8; C.pinEdge(c, t, out, (1 << 8) | (1 << 9)); const v = C.view(c, t); res.push(Object.values(v.nodes).concat(v.parts.map(p => p.i || 0))); }
      return { res, n, sk, still: c.still }; };
    const rows = []; let worst = 0;
    for (const circ of circs) { const e = run(circ, true, false), q = run(circ, false, false), k = run(circ, false, true); C.everyStep(false);
      let d1 = 0, d2 = 0; e.res.forEach((r, i) => r.forEach((v, j) => { d1 = Math.max(d1, Math.abs(v - q.res[i][j])); d2 = Math.max(d2, Math.abs(q.res[i][j] - k.res[i][j])); }));
      worst = Math.max(worst, d1); rows.push({ everyStep: e.n, steps: k.n, passedOver: k.sk, againstEvery: d1, skipAgainstStepped: d2 }); }
    check('the Virtual P1\'s solver leaves a stretch unsolved when it is like the one before and that one moved nothing (v241-pre5): against solving every stretch, every node\'s volts and every part\'s current agree within a nanovolt / nanoamp over 16 pin changes with a button pressed and let go (MOSFET stages, an RC ladder into a transistor, a boost converter); and a still circuit taken on to a later grid clock in one go (P1Circuit.skip, as the worker does while the chip runs on) is THE SAME NUMBERS as stepping it there, the LEDs\' glow too, in a small part of the steps',
      worst < 1e-9 && rows.every(r => r.skipAgainstStepped === 0) && rows[0].passedOver >= 10 && rows[0].steps < rows[0].everyStep / 4,
      { worst, rows });
  }

  // ── in the page: the Breadboard window draws a use's parts, works their controls, and leaves their line to the block ──
  if (!ctx) return;
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', x => errs.push(x.message));
  await pg.setViewportSize({ width: 1500, height: 900 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2project && window.spin2build);
  const ev = (f, a) => pg.evaluate(f, a);
  const SRC = "{ breadboard\n  sub LAMP in          ' a switch and an LED\n    button in k\n    r k a 220\n    led a GND green\n  end\n  L1: LAMP P8\n  L2: LAMP P9\n  r P10 GND 1k\n}\nCON _clkfreq = 20_000_000\nPUB go()\n  pinh(8)\n  pinh(9)\n  repeat\n";
  await ev(t => PropellerBench.open('subs.spin2', t, { top: true, replace: true }), SRC); await pg.waitForTimeout(200);
  await ev(() => PropellerBench.tool('live_p2', { action: 'start' })); await pg.waitForFunction(() => spin2vp2.active && spin2vp2.state && spin2vp2.state.seconds > 0.02, null, { timeout: 20000 });
  await ev(() => PropellerBench.tool('live_p2', { action: 'open', window: 'breadboard' })); await ev(() => { const w = document.getElementById('bb-win'); w.style.left = '380px'; w.style.top = '50px'; w.style.right = 'auto'; }); await pg.waitForTimeout(900);
  const hit = (kind, id) => ev(([kind, id]) => { const h = spin2breadboard.hits.find(h => h.kind === kind && (!id || h.id === id)); return h && { x: h.cx, y: h.cy, tip: h.tip }; }, [kind, id]);
  const text = () => ev(() => spin2project.textOf('subs.spin2'));
  const live = () => ev(() => PropellerBench.tool('live_p2', { action: 'breadboard' }));
  // (pre6: a use is closed until it is opened - the two lamps are opened here, by a click on each box)
  for (const id of ['L1', 'L2']) { const h = await ev(id => { const h = spin2breadboard.hits.filter(h => h.kind === 'sub' && h.id === id).pop(); return h && { x: h.cx, y: h.cy }; }, id); await pg.mouse.click(h.x, h.y); await pg.waitForTimeout(250); }
  const hp = await hit('part', 'L1.R1'), hr = await hit('part', 'R1'), l0 = await live();
  // a right-click on a sub's part opens no properties; selected, Delete is off; the board's own part still has both
  await pg.mouse.click(hp.x, hp.y, { button: 'right' }); await pg.waitForTimeout(250);
  const noForm = await ev(() => !document.querySelector('.bb-props')), delOff = await ev(() => document.querySelector('.bb-del').disabled);
  await ev(() => document.querySelector('.bb-del').click()); await pg.waitForTimeout(200); const t1 = await text();
  await pg.mouse.click(hr.x, hr.y, { button: 'right' }); await pg.waitForTimeout(250);
  const ownForm = await ev(() => { const f = document.querySelector('.bb-props'); return f ? f.querySelector('.bb-props-head').textContent : null; }), delOn = await ev(() => !document.querySelector('.bb-del').disabled);
  await ev(() => { const f = document.querySelector('.bb-props'); if (f) f.querySelector('.no').click(); });
  // the button of one use, pressed: its LED lights, the other use's does not
  const hb = await hit('button', 'L1.BTN1');
  await pg.mouse.move(hb.x, hb.y); await pg.mouse.down(); await pg.waitForTimeout(700); const l1 = await live(); await pg.mouse.up(); await pg.waitForTimeout(500); const l2 = await live();
  const led = (l, id) => { const p = (l.parts || []).find(q => q.id === id); return p ? p.avgCurrent_mA : null; };
  const ids = (l0.parts || []).map(p => p.id).join(' ');
  check('sub-circuits in the Breadboard window (v241): each use\'s parts are drawn under their names (L1.BTN1 L1.R1 L1.LED1, L2. ...), the hover of one says which use and which sub it is of and where its line is; a right-click on it opens no properties and Delete is off for it (its line is the sub\'s, shared by every use: the program\'s text is left as it was) - the board\'s own part beside it has both; pressing L1\'s button lights L1\'s LED and not L2\'s, and an AI\'s breadboard reading names them the same way',
    ids === 'L1.BTN1 L1.R1 L1.LED1 L2.BTN1 L2.R1 L2.LED1 R1' && hp && /L1\.R1: a part of L1, a LAMP sub-circuit/.test(hp.tip) && /line 4 of the block/.test(hp.tip)
    && noForm && delOff && t1 === SRC && /R1/.test(ownForm || '') && delOn
    && led(l1, 'L1.LED1') > 2 && !(led(l1, 'L2.LED1') > 0.01) && !(led(l2, 'L1.LED1') > 0.01) && (await text()) === SRC && !errs.length,
    { ids, hp, noForm, delOff, t1same: t1 === SRC, ownForm, delOn, l1: (l1.parts || []).filter(p => /LED/.test(p.id)), l2: (l2.parts || []).filter(p => /LED/.test(p.id)), errs });

  // ── (pre2) a use is ONE BOX until it is opened ──
  const SRC2 = "{ breadboard\n  sub INV in out\n    r in g 1k\n    nmos out g GND AO3400A\n    r 3V3 out 330\n  end\n  sub PAIR a b\n    INV a n\n    INV n b\n  end\n  A: INV P8 mid\n  PAIR mid res\n  r res GND 10k\n}\nCON _clkfreq = 20_000_000\nPUB go()\n  pinh(8)\n  repeat\n";
  await ev(() => spin2vp2.stop()); await pg.waitForTimeout(200);
  await ev(t => PropellerBench.open('boxes.spin2', t, { top: true, replace: true }), SRC2); await pg.waitForTimeout(200);
  await ev(() => PropellerBench.tool('live_p2', { action: 'start' })); await pg.waitForFunction(() => spin2vp2.active && spin2vp2.state && spin2vp2.state.seconds > 0.02, null, { timeout: 20000 });
  await ev(() => PropellerBench.tool('live_p2', { action: 'open', window: 'breadboard' })); await ev(() => { const w = document.getElementById('bb-win'); w.style.left = '380px'; w.style.top = '50px'; w.style.right = 'auto'; }); await pg.waitForTimeout(900);
  const cols = () => ev(() => spin2breadboard.hits.filter(h => h.kind === 'part' || (h.kind === 'sub' && !h.open)).map(h => (h.kind === 'sub' ? '[' + h.id + ']' : h.id)).join(' '));
  const heads = () => ev(() => spin2breadboard.hits.filter(h => h.kind === 'sub' && h.open).map(h => h.id).join(' '));
  const box = id => ev(id => { const h = spin2breadboard.hits.filter(h => h.kind === 'sub' && h.id === id).pop(); return h && { x: h.cx, y: h.cy, tip: h.tip, open: h.open }; }, id);
  const tap = async id => { const h = await box(id); await pg.mouse.click(h.x, h.y); await pg.waitForTimeout(300); return h; };
  const c0 = await cols(), cw0 = await ev(() => document.querySelector('#bb-win canvas').offsetWidth), lv = await live();
  const bA = await tap('A'), c1 = await cols(), h1 = await heads();
  await tap('U1'); const c2 = await cols(), h2 = await heads();
  await tap('U1.U2'); const c3 = await cols(), h3 = await heads(), cw3 = await ev(() => document.querySelector('#bb-win canvas').offsetWidth);
  const hd = await tap('U1'); const c4 = await cols(), h4 = await heads();        // (the header of the opened U1: closed again, what is in it with it)
  await tap('U1'); const c5 = await cols();                                        // (opened once more: U1.U2 is still open inside it)
  check('a sub-circuit\'s use is ONE BOX in the Breadboard window (v241-pre2): three uses (one of them a pair of two) are three columns, not nine parts, and the reading an AI gets still lists all nine; the box\'s hover says its nodes with their volts and what is inside; a click opens it in place (its parts, a header over them), a use inside a use is a box inside the opened one and opens the same way; a click on an opened one\'s header closes it, what was open inside staying so for the next time; the program\'s text is not touched',
    c0 === '[A] [U1] R1' && (lv.parts || []).length === 10 && bA && !bA.open && /A: a INV sub-circuit - in on P8 \(3\.30 V\), out on mid \(0\.00 V\)\. Inside: R1 M1 R2\. Click to open it, right-click for its name and nodes\./.test(bA.tip)
    && c1 === 'A.R1 A.M1 A.R2 [U1] R1' && h1 === 'A' && c2 === 'A.R1 A.M1 A.R2 [U1.U1] [U1.U2] R1' && h2 === 'A U1'
    && c3 === 'A.R1 A.M1 A.R2 [U1.U1] U1.U2.R1 U1.U2.M1 U1.U2.R2 R1' && h3 === 'A U1 U1.U2' && cw3 > cw0 && hd.open && /opened\. Click here to close it/.test(hd.tip)
    && c4 === 'A.R1 A.M1 A.R2 [U1] R1' && h4 === 'A' && c5 === c3 && (await ev(() => spin2project.textOf('boxes.spin2'))) === SRC2 && !errs.length,
    { c0, n: (lv.parts || []).length, bA, c1, h1, c2, h2, c3, h3, cw0, cw3, hd, c4, h4, c5, errs });

  // ── (pre6) the window's tools for sub-circuits ──
  {
  const SRC3 = "{ breadboard\n  sub LAMP in r=220    ' a switch and an LED\n    button in k\n    r k a $r\n    led a GND green\n  end\n  K1: LAMP P8\n  r P10 n1 1k          ' to be made a sub\n  c n1 GND 100n\n  r n1 P11 10k\n}\nCON _clkfreq = 20_000_000\nPUB go()\n  pinh(8)\n  repeat\n";
  await ev(() => spin2vp2.stop()); await pg.waitForTimeout(200);
  await ev(t => PropellerBench.open('tools.spin2', t, { top: true, replace: true }), SRC3); await pg.waitForTimeout(200);
  await ev(() => PropellerBench.tool('live_p2', { action: 'start' })); await pg.waitForFunction(() => spin2vp2.active && spin2vp2.state && spin2vp2.state.seconds > 0.02, null, { timeout: 20000 });
  await ev(() => PropellerBench.tool('live_p2', { action: 'open', window: 'breadboard' })); await ev(() => { const w = document.getElementById('bb-win'); w.style.left = '380px'; w.style.top = '50px'; w.style.right = 'auto'; }); await pg.waitForTimeout(900);
  const txt = () => ev(() => spin2project.textOf('tools.spin2'));
  // a closed box has its button on its face: pressed there, the LED inside lights
  const fb = await hit('button', 'K1.BTN1'); await pg.mouse.move(fb.x, fb.y); await pg.mouse.down(); await pg.waitForTimeout(700); const lf = await live(); await pg.mouse.up(); await pg.waitForTimeout(300);
  const closedCols = await cols();
  // Add part: the block's sub is in the menu, and a new one to start from
  const menu = await ev(() => { document.querySelector('.bb-add').click(); const m = document.querySelector('.bb-menu'); const its = [...m.querySelectorAll('button')].map(x => x.textContent); [...m.querySelectorAll('button')].find(x => /^Sub-circuit LAMP/.test(x.textContent)).click(); return its.filter(t => /ub-circuit/.test(t)); });
  await pg.waitForTimeout(400); const t1 = await txt();
  // a use's properties (a right-click on its box): another name, another node
  const bU = await box('U1'); await pg.mouse.click(bU.x, bU.y, { button: 'right' }); await pg.waitForTimeout(300);
  const form = await ev(() => { const f = document.querySelector('.bb-props'); return f && { head: f.querySelector('.bb-props-head').textContent, labels: [...f.querySelectorAll('label span')].map(x => x.textContent), vals: [...f.querySelectorAll('input')].map(x => x.value) }; });
  await ev(() => { const f = document.querySelector('.bb-props'); f.querySelector('[data-k="name"]').value = 'L2'; f.querySelector('[data-k="net0"]').value = 'P9'; f.querySelector('[data-k="val0"]').value = '470'; f.querySelector('.ok').click(); }); await pg.waitForTimeout(400); const t2 = await txt(), r2 = (P2Sim.parseBreadboard(P2Sim.findBreadboard(t2).text).parts.find(q => q.id === 'L2.R1') || {}).r;
  // ... a node that is no node: said in the form, nothing written
  const bL2 = await box('L2'); await pg.mouse.click(bL2.x, bL2.y, { button: 'right' }); await pg.waitForTimeout(300);
  const errSaid = await ev(() => { const f = document.querySelector('.bb-props'); f.querySelector('[data-k="net0"]').value = '9x!'; f.querySelector('.ok').click(); const e = f.querySelector('.bb-props-err').textContent; f.querySelector('.no').click(); return e; }); const t2b = await txt();
  // Delete with the use selected (the right-click selected it)
  await pg.mouse.click(bL2.x, bL2.y, { button: 'right' }); await pg.waitForTimeout(250); await ev(() => { document.querySelector('.bb-props .no').click(); document.querySelector('.bb-del').click(); }); await pg.waitForTimeout(400); const t3 = await txt();
  // Make sub…: three parts selected (a click, two Shift-clicks), named in the app's own box
  const mk0 = await ev(() => document.querySelector('.bb-mksub').disabled);
  for (const [id, sh] of [['R1', false], ['C1', true], ['R2', true]]) { const h = await hit('part', id); if (sh) await pg.keyboard.down('Shift'); await pg.mouse.click(h.x, h.y); if (sh) await pg.keyboard.up('Shift'); await pg.waitForTimeout(150); }
  const mk1 = await ev(() => document.querySelector('.bb-mksub').disabled);
  await ev(() => document.querySelector('.bb-mksub').click()); await pg.waitForTimeout(400);
  const asked = await ev(() => { const d = document.querySelector('.ui-ask-input'); if (!d) return null; const v = d.value, title = document.querySelector('.ui-ask-title').textContent; d.value = 'RCNET'; const ok = document.querySelector('.ui-ask-btns button.main'); if (ok) ok.click(); return { v, ok: !!ok, title }; });
  await pg.waitForTimeout(600); const t4 = await txt(), lv4 = await live(), c4 = await cols();
  check('the Breadboard window\'s tools for sub-circuits (v241-pre6): a closed box has its button on its face - held, the LED inside lights, the box staying one column; "Add part" lists the block\'s sub (with its nodes) and a new one to start from, and adds a use on a free pin; a right-click on a use\'s box gives its name, a field for each of the sub\'s nodes and one for each of its values (pre7) - Apply writes its line with the value, a bad node is said in the form and nothing written; Delete takes a selected use\'s line out; three parts selected (Shift-click) and Make sub… - named in the app\'s own box - become "sub RCNET io1 io2 ... end" with one use where they stood: their pins are its nodes, the node only they share stays inside it, and the running circuit has them as U1.R1, U1.C1, U1.R2',
    fb && /a push button in K1 - hold to press it/.test(fb.tip) && lf.parts.find(q => q.id === 'K1.LED1').avgCurrent_mA > 2 && closedCols === '[K1] R1 C1 R2'
    && menu.length === 2 && /^Sub-circuit LAMP \(in\)$/.test(menu[0]) && /\n  U1: LAMP P0\n\}/.test(t1)
    && form && form.head === 'Sub-circuit LAMP U1' && form.labels.join() === 'Name,in,r' && form.vals.join() === 'U1,P0,' && /\n  L2: LAMP   P9 r=470\n\}/.test(t2) && r2 === 470 && /not a pin|node/.test(errSaid) && t2b === t2
    && t3 === SRC3 && mk0 === true && mk1 === false && asked && /^SUB1$/.test(asked.v) && asked.ok
    && /\n  sub RCNET io1 io2\n    r io1 n1 1k          ' to be made a sub\n    c n1 GND 100n\n    r n1 io2 10k\n  end\n  U1: RCNET P10 P11\n\}/.test(t4)
    && c4 === '[K1] [U1]' && ['U1.R1', 'U1.C1', 'U1.R2'].every(id => lv4.parts.some(q => q.id === id)) && !errs.length,
    { r2, tip: fb && fb.tip, led: lf.parts.find(q => q.id === 'K1.LED1'), closedCols, menu, t1: t1.slice(0, 260), form, t2: t2.slice(0, 260), errSaid, t3same: t3 === SRC3, mk0, mk1, asked, t4: t4.slice(0, 420), c4, errs });
    // (pre9) Make add-on, in the use's form: the sub goes to the add-ons, the program uses it from there
    await ev(() => PropellerBench.tool('addon', { action: 'remove', name: 'RCNET' })).catch(() => {});
    const bR = await box('U1'); await pg.mouse.click(bR.x, bR.y, { button: 'right' }); await pg.waitForTimeout(300);
    const hasBtn = await ev(() => { const b = document.querySelector('.bb-props .mkao'); if (!b) return false; b.click(); return true; }); await pg.waitForTimeout(900);
    const t5 = await txt(), lv5 = await live(), c5 = await cols(), lst = await ev(() => PropellerBench.tool('addon', { action: 'list' })), got = await ev(() => window.spin2addons.get('RCNET')), said = await ev(() => document.querySelector('#bb-win .bb-info').textContent);
    const again = await ev(() => PropellerBench.tool('addon', { action: 'check', source: window.spin2addons.get('RCNET') }));
    check('Make add-on (v241-pre9), in a use\'s form: the block\'s sub becomes an add-on that is a circuit, kept in the person\'s add-ons (it passes the add-on check; its text has the sub\'s lines and says how a program uses it); the program uses it from there - the sub\'s lines and its use are out of the breadboard block, an { addon RCNET U1 io1=P10 io2=P11 } block stands ahead of it - and the running circuit is what it was (U1.R1, U1.C1, U1.R2; two boxes); the window says where it went',
      hasBtn && /^\{ addon RCNET U1  io1=P10 io2=P11 \}\n\{ breadboard\n/.test(t5) && !/sub RCNET/.test(t5) && !/U1: RCNET/.test(t5) && /sub LAMP in r=220/.test(t5)
      && typeof got === 'string' && /circuit: `\n    sub RCNET io1 io2\n      r io1 n1 1k/.test(got) && /\{ addon RCNET U1  io1=P10 io2=P11 \}/.test(got) && again.ok
      && JSON.stringify(lst).includes('RCNET') && c5 === '[K1] [U1]' && ['U1.R1', 'U1.C1', 'U1.R2'].every(id => lv5.parts.some(q => q.id === id)) && /RCNET is one of your add-ons now/.test(said) && !errs.length,
      { hasBtn, t5: t5.slice(0, 300), got: (got || '').slice(0, 900), again: again.problems, c5, said, errs });
    await ev(() => PropellerBench.tool('addon', { action: 'remove', name: 'RCNET' })).catch(() => {});
  }

  // ── (pre8) A SUB-CIRCUIT AS AN ADD-ON FILE: about + circuit, no code; { addon HALFBRIDGE U1 in=P8 out=m1 vm=3V3 } ──
  {
    const fs = require('fs'), V = require(path.join(__dirname, '..', 'src', 'addons.js')), VA = V.VAddons || V;
    const HB = fs.readFileSync(path.join(__dirname, 'addons', 'HALFBRIDGE.addon.txt'), 'utf8'), DEMO = fs.readFileSync(path.join(__dirname, 'addons', 'HALFBRIDGE_demo.spin2'), 'utf8');
    const lib = n => /^halfbridge$/i.test(n) ? HB : /^74hc595$/i.test(n) ? fs.readFileSync(path.join(__dirname, 'addons', '74HC595.addon.txt'), 'utf8') : null;
    const C = VA.circuits(DEMO, lib), P = P2Sim.parseBreadboard(P2Sim.findBreadboard(DEMO).text.replace(/\s*$/, '') + '\n' + C.text);
    const C2 = VA.circuits('{ addon HALFBRIDGE  in=P8 out=? }\n{ addon HALFBRIDGE B in=P1 out=o vm=3V3 r=47 q=1 }\n{ addon 74HC595 SER=P8 }\n{ addon NOSUCH X a=P1 }', lib);
    const R = VA.resolve(VA.parseBlock(DEMO + '\n{ addon 74HC595 SER=P8 SRCLK=P9 RCLK=P10 OE=P11 Q0..Q7=P16 }').list, lib);
    const bad1 = VA.compile("addon({ about: { name: 'X' }, circuit: `r a b 1k` });"), bad2 = VA.compile("addon({ about: { name: 'X' }, circuit: `sub X a\n r a GND 1k\nend`, make() { return {}; } });");
    check('a sub-circuit as an add-on file (v241-pre8): an add-on that is about + circuit (one sub\'s lines, in backticks) and no code; the program\'s { addon HALFBRIDGE U1 in=P8 out=m1 vm=3V3 } blocks become breadboard lines - the sub once, a use for each block with its nodes in the sub\'s order (a chip pin or a node\'s name) and its values - which read, after the program\'s own block, as any sub-circuit: U1.R1, U1.M1, U1.M2 on U1.g; such an add-on is NOT handed to a simulator as a device (a 74HC595 beside it is); a node left on nothing, a key it has not, are said; a circuit with no sub, or with code beside it, is refused',
      /^\s*sub HALFBRIDGE in out vm r=100/.test(C.text) && /\nU1: HALFBRIDGE P8 m1 3V3\nU2: HALFBRIDGE P9 m2 3V3$/.test(C.text) && !C.errors.length && C.uses.length === 2
      && !P.errors.length && ['R1', 'LED1', 'LED2', 'U1.R1', 'U1.M1', 'U1.M2', 'U2.R1', 'U2.M1', 'U2.M2'].join() === P.parts.map(q => q.id).join() && P.parts.find(q => q.id === 'U1.M2').nets.join(' ') === 'm1 U1.g 3V3' && P.parts.find(q => q.id === 'U1.R1').r === 100
      && C2.errors.length === 2 && /\{ addon HALFBRIDGE \}: out, vm are on nothing yet/.test(C2.errors[0]) && /\{ addon HALFBRIDGE B \}: it has no q \(its nodes: in out vm; its values: r=100\)/.test(C2.errors[1]) && /\nB: HALFBRIDGE P1 o 3V3 r=47$/.test(C2.text)
      && R.addons.length === 1 && R.addons[0].type === '74HC595' && !R.errors.length
      && /no "sub NAME node/.test(bad1.error || '') && /a circuit has no make/.test(bad2.error || ''),
      { text: C.text, errors: C.errors, parts: P.parts.map(q => q.id), perr: P.errors, C2, R: R.addons.map(a => a.type), bad1: bad1.error, bad2: bad2.error });
    // in the page: checked and kept by the addon tool, run with its demo, read by an AI, shown as boxes
    await ev(() => spin2vp2.stop()); await pg.waitForTimeout(200);
    const chk = await ev(t => PropellerBench.tool('addon', { action: 'check', source: t }), HB), put = await ev(t => PropellerBench.tool('addon', { action: 'put', source: t }), HB);
    const chkBad = await ev(t => PropellerBench.tool('addon', { action: 'check', source: t }), HB.replace('nmos out g GND AO3400A', 'nmos out g GND NOSUCHFET').replace('end`', 'end\n    r in GND 1k`'));
    await ev(t => PropellerBench.open('hb.spin2', t, { top: true, replace: true }), DEMO); await pg.waitForTimeout(300);
    await ev(() => PropellerBench.tool('live_p2', { action: 'start' })); await pg.waitForFunction(() => spin2vp2.active && spin2vp2.state && spin2vp2.state.seconds > 0.05, null, { timeout: 20000 });
    await ev(() => PropellerBench.tool('live_p2', { action: 'open', window: 'breadboard' })); await ev(() => { const w = document.getElementById('bb-win'); w.style.left = '380px'; w.style.top = '50px'; w.style.right = 'auto'; }); await pg.waitForTimeout(900);
    // (v258-pre21: the flaky one under load - one sample 900 ms after the start could catch the LEDs' averages still rising while a
    // loaded machine had run only a little of the circuit: the reading is waited for, up to 15 s, until one LED is lit and the other dark)
    const ledsSet = v => { const a = (v && v.parts || []).find(x => x.id === 'LED1'), b = (v && v.parts || []).find(x => x.id === 'LED2'); return a && b && Math.max(a.avgCurrent_mA, b.avgCurrent_mA) > 8 && Math.min(a.avgCurrent_mA, b.avgCurrent_mA) < 0.01; };
    let lv = await live(); for (const t0 = Date.now(); !ledsSet(lv) && Date.now() - t0 < 15000;) { await pg.waitForTimeout(250); lv = await live(); }
    const cc = await cols(), bx = await box('U1'), tp = await ev(() => PropellerBench.tool('test_program', { clocks: 20e6 * 0.1 }));
    // (pre9) a right-click on its box: the { addon } block's nodes and values as a form - a value set there is written
    // into the block and is the running circuit's
    await pg.mouse.click(bx.x, bx.y, { button: 'right' }); await pg.waitForTimeout(250);
    const aform = await ev(() => { const f = document.querySelector('.bb-props'); return f && { head: f.querySelector('.bb-props-head').textContent, labels: [...f.querySelectorAll('label span')].map(x => x.textContent), vals: [...f.querySelectorAll('input')].map(x => x.value) }; });
    await ev(() => { const f = document.querySelector('.bb-props'); f.querySelector('[data-k="val0"]').value = '470'; f.querySelector('.ok').click(); }); await pg.waitForTimeout(900);
    const noProps = /\{ addon HALFBRIDGE U1  in=P8 out=m1 vm=3V3 r=470 \}/.test(await ev(() => spin2project.textOf('hb.spin2')));
    const tipR = (await box('U1')).tip, lit = id => { const q = (lv.parts || []).find(x => x.id === id); return q ? q.avgCurrent_mA : null; };
    const tb = tp && tp.breadboard ? JSON.stringify(tp.breadboard) : JSON.stringify(tp || {});
    check('an add-on that is a circuit, in the page: addon check reads it as the breadboard does (a part that is not, a line outside its sub: said, with the line) and put keeps it; its demo - two half bridges as an H bridge, an LED each way between them - runs: one LED lit with some 12 mA, the other dark, the parts U1.R1 .. U2.M2 in an AI\'s reading and in test_program\'s; the Breadboard window has the two as boxes (a right-click gives the { addon } block\'s nodes and values as a form: a value set there is written into the block and is the running circuit\'s)',
      chk.ok && put.ok && put.kept && (put.has || {}).circuit === true && !chkBad.ok && chkBad.problems.some(x => /circuit, line \d+: in sub HALFBRIDGE: /.test(x)) && chkBad.problems.some(x => /parts outside its sub/.test(x))
      && cc === 'R1 LED1 LED2 [U1] [U2]' && Math.max(lit('LED1'), lit('LED2')) > 8 && Math.min(lit('LED1'), lit('LED2')) < 0.01 && ['U1.R1', 'U1.M1', 'U1.M2', 'U2.M2'].every(id => lv.parts.some(q => q.id === id))
      && /U1\.M1/.test(tb) && /right-click for its nodes and values \(its \{ addon \} block\)/.test(bx.tip) && aform && aform.head === 'Add-on HALFBRIDGE U1' && aform.labels.join() === 'in,out,vm,r' && aform.vals.join() === 'P8,m1,3V3,' && noProps && /r=470/.test(tipR) && !errs.length,
      { chk, put: { ok: put.ok, kept: put.kept, has: put.has }, chkBad: chkBad.problems, cc, leds: [lit('LED1'), lit('LED2')], tb: tb.slice(0, 300), tip: bx.tip, aform, noProps, tipR, errs });
    await ev(() => PropellerBench.tool('addon', { action: 'remove', name: 'HALFBRIDGE' })).catch(() => {});
  }
  await ev(() => spin2vp2.stop()); await pg.close();
};
if (require.main === module) (async () => {
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got, null, 1).slice(0, 5000))); };
  const { chromium } = require('playwright'); const b = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}), ctx = await b.newContext();
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
