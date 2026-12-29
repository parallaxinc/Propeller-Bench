// (17 Dec 2026, v254) AN ADD-ON'S INPUT THAT IS TOLD WHEN THE PIN FLOATS: pins: [{ name, dir: 'in', float: true }] - its edge's
// level is 0 or 1 while the Propeller drives the pin and null while it does not. From ctwardell's add-on for the P2 Eval LED
// matrix (64006C, Charlieplexed: each line high, low or floating), which had to put a resistor network on the breadboard
// to tell a floating line from a driven one ("an add-on input only sees 0 or 1"); his first suggestion was this.
// src/addons.js (the pin's check), src/p2sim.js (devNote, moLevel, aoRun1), src/p1sim.js (the add-ons' edges).
// tests/fixtures/matrix64006: his add-on with its 16 sensing inputs made 8 float: true ones, and two of his programs with
// the breadboard block taken out - NOT in tests/addons (that folder goes into the release's zip; this one is his to publish).
// Called from run.js; also alone: node tests/addon-float-checks.js
const path = require('path'), fs = require('fs'), os = require('os');
const AO = `addon({
  about: { name: 'tri', describes: 'notes what its two inputs are told', from: 'a test', use: \`a test\` },
  pins: [{ name: 'A', dir: 'in', float: true }, { name: 'B', dir: 'in' }],
  make() { return { a: '', b: '' }; },
  status: { a: { is: 'what A was told, in order' } },
  edge(s, t, pin, level) { var c = level === null ? 'Z' : level === 1 ? 'H' : level === 0 ? 'L' : '?'; if (pin === 'A') s.a += c; else s.b += c; },
  view(s) { return { a: s.a, b: s.b }; },
});`;
const P2PROG = "{ addon tri A=P4 B=P5 }\nCON _clkfreq = 20_000_000\nPUB go()\n  pinhigh(4)\n  pinhigh(5)\n  waitms(1)\n  pinlow(4)\n  pinlow(5)\n  waitms(1)\n  pinfloat(4)\n  pinfloat(5)\n  waitms(1)\n  pinlow(4)\n  waitms(1)\n  pinhigh(4)\n  waitms(1)\n  pinfloat(4)\n  repeat\n";
const P1PROG = "{ addon tri A=P4 B=P5 }\nCON\n  _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\nPUB go\n  outa[4..5] := %11\n  dira[4..5] := %11\n  waitcnt(clkfreq / 1000 + cnt)\n  outa[4..5] := %00\n  waitcnt(clkfreq / 1000 + cnt)\n  dira[4..5] := %00\n  waitcnt(clkfreq / 1000 + cnt)\n  dira[4] := 1\n  waitcnt(clkfreq / 1000 + cnt)\n  outa[4] := 1\n  waitcnt(clkfreq / 1000 + cnt)\n  dira[4] := 0\n  repeat\n";
module.exports = async function addonFloatChecks(ctx, DIST, check) {
  const VA = require(path.join(__dirname, '..', 'src', 'addons.js'));
  const bad = t => { const r = VA.compile(t); return r.error || ''; };
  const e1 = bad("addon({ about: { name: 'x' }, pins: [{ name: 'A', dir: 'out', float: true }], make() { return {}; } });"), e2 = bad("addon({ about: { name: 'x' }, pins: [{ name: 'A', dir: 'in', float: true, idle: 1 }], make() { return {}; } });"), e3 = bad("addon({ about: { name: 'x' }, pins: [{ name: 'A', dir: 'in', float: 1 }], make() { return {}; } });"), ok = bad("addon({ about: { name: 'x' }, pins: [{ name: 'A', dir: 'in', float: true }], make() { return {}; }, edge() {} });");
  check('float: true is for an input: on an output, with idle: 1, or as anything but true the add-on is refused with the reason; on an input it is taken',
    /float: true is for an input/.test(e1) && /do not go together/.test(e2) && /float is true or left out/.test(e3) && !ok, { e1, e2, e3, ok });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-float-')), bench = require(path.join(__dirname, '..', 'tools', 'bench-headless.js')).create({ dir });
  const put = await bench.tool('addon', { action: 'put', source: AO });
  const v = async (source, chip, clocks) => { const tp = await bench.tool('test_program', { source, chip, clocks }), A = (tp.addons || [])[0] || {}; return { ...(A.view || {}), err: tp.error || A.error || null }; };
  const p2 = await v(P2PROG, 'p2', 400000), p1 = await v(P1PROG, 'p1', 80000000 / 10);
  check('an input with float: true is told the pin\'s three states on the Virtual P2 - high, low, FLOATING (null), low, high, floating - while the plain input beside it is told only high and low (floating reads its idle, 0: nothing new to tell)',
    put.ok === true && p2.a === 'HLZLHZ' && p2.b === 'HL' && !p2.err, { put: put.ok, p2 });
  check('the same on the Virtual P1 (OUTA / DIRA): high, low, floating, low, high, floating', p1.a === 'HLZLHZ' && p1.b === 'HL' && !p1.err, { p1 });
  // ctwardell's LED matrix with no network on the breadboard
  const F = n => fs.readFileSync(path.join(__dirname, 'fixtures', 'matrix64006', n), 'utf8');
  const putM = await bench.tool('addon', { action: 'put', source: F('LEDMatrix64006.addon.txt') });
  const trail = await bench.tool('test_program', { source: F('bouncing_trail.spin2'), chip: 'p2', clocks: 100000000 }), tv = ((trail.addons || [])[0] || {}).view || {};
  const duty = (tv.duty || []).filter(x => x > 0).sort((a, b) => b - a);
  const smile = await bench.tool('test_program', { source: F('smiley_scroll.spin2'), chip: 'p2', clocks: 400000000, expect: [{ addon: 'LEDMatrix64006', status: 'frame', reaches: '3C 42 A5 81 A5 5A 3C' }] });
  const sx = ((smile.expect || {}).results || [])[0] || {};
  check('the P2 Eval LED matrix (64006C) add-on with its 8 lines straight on P0..P7 and NOTHING on the breadboard: the bouncing trail lights 5 LEDs whose on-times are the program\'s 200 / 60 / 18 / 6 / 2 us in each ms, and the scrolling face is seen whole (3C 42 A5 81 A5 5A 3C)',
    putM.ok === true && tv.count === 5 && duty.length === 5 && Math.abs(duty[0] - 0.2) < 0.015 && Math.abs(duty[1] - 0.06) < 0.002 && Math.abs(duty[2] - 0.018) < 0.001 && Math.abs(duty[3] - 0.006) < 0.0008 && Math.abs(duty[4] - 0.002) < 0.0008 && /Z/.test(tv.lines || '') && sx.ok === true,
    { putM: putM.ok || putM, count: tv.count, duty, lines: tv.lines, sx, err: trail.error || smile.error });
  // ── (v255-pre8) ctwardell's findings in the forum's #631, after trying the float inputs of v254 ──
  // 1. a pin driven through a drive that is "float" is not driven
  const hf = await v("{ addon tri A=P4 B=P5 }\nCON _clkfreq = 20_000_000\nPUB go()\n  wrpin(4, P_HIGH_FLOAT | P_LOW_15K)\n  pinhigh(4)\n  waitms(1)\n  pinlow(4)\n  waitms(1)\n  wrpin(4, P_LOW_FLOAT)\n  waitms(1)\n  pinhigh(4)\n  waitms(1)\n  wrpin(4, P_HIGH_FLOAT)\n  repeat\n", 'p2', 400000);
  check('P_HIGH_FLOAT AND P_LOW_FLOAT: with wrpin(4, P_HIGH_FLOAT | P_LOW_15K) a pinhigh drives nothing - the float: true input is told nothing (it was told 1) - and pinlow is a low; with P_LOW_FLOAT that low floats at the WRPIN itself (null), a high is a high, and P_HIGH_FLOAT again lets it go: L Z H Z',
    hf.a === 'LZHZ' && !hf.err, hf);
  // 2. two inputs of an add-on on one chip pin
  const TWO2 = "{ addon tri A=P4 B=P4 }\nCON _clkfreq = 20_000_000\nPUB go()\n  pinhigh(4)\n  waitms(1)\n  pinlow(4)\n  waitms(1)\n  pinfloat(4)\n  waitms(1)\n  pinhigh(4)\n  repeat\n", TWO1 = "{ addon tri A=P4 B=P4 }\nCON\n  _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\nPUB go\n  outa[4] := 1\n  dira[4] := 1\n  waitcnt(clkfreq / 1000 + cnt)\n  outa[4] := 0\n  waitcnt(clkfreq / 1000 + cnt)\n  dira[4] := 0\n  waitcnt(clkfreq / 1000 + cnt)\n  outa[4] := 1\n  dira[4] := 1\n  repeat\n";
  const full = async (source, chip, clocks) => { const tp = await bench.tool('test_program', { source, chip, clocks }), A = (tp.addons || [])[0] || {}; return { ...(A.view || {}), pins: A.pins, warning: A.warning || null, err: tp.error || A.error || null }; };
  const t2 = await full(TWO2, 'p2', 400000), t1 = await full(TWO1, 'p1', 8000000);
  check('TWO INPUTS OF AN ADD-ON ON ONE CHIP PIN ({ addon tri A=P4 B=P4 }; only the first got edges): both are told, each as its own kind sees the pin - the float: true one high, low, FLOATING, high; the plain one high, low, high (floating is its idle, 0: nothing new) - both are among its pins, and there is no warning; Virtual P2 and Virtual P1',
    t2.a === 'HLZH' && t2.b === 'HLH' && t2.pins && t2.pins.A === 'P4' && t2.pins.B === 'P4' && !t2.warning && !t2.err && t1.a === 'HLZH' && t1.b === 'HLH' && t1.pins && t1.pins.B === 'P4' && !t1.warning && !t1.err, { t2, t1 });
  await bench.tool('addon', { action: 'put', source: "addon({ about: { name: 'clash', describes: 'x', from: 'a test', use: `a test` }, pins: [{ name: 'A', dir: 'in' }, { name: 'Q', dir: 'out' }], make() { return { a: '' }; }, status: { a: { is: 'what A was told' } }, edge(s, t, pin, level) { s.a += level ? 'H' : 'L'; }, view(s) { return { a: s.a }; } });" });
  const c2 = await full(TWO2.replace('tri A=P4 B=P4', 'clash A=P4 Q=P4'), 'p2', 400000), c1 = await full(TWO1.replace('tri A=P4 B=P4', 'clash A=P4 Q=P4'), 'p1', 8000000);
  check('an input and an OUTPUT of an add-on on one chip pin: the second is left off and the warning says why (it said "not on any chip pin or node") - both chips',
    /Q=P4: P4 is A's already \(only two inputs can share a chip pin\)/.test(c2.warning || '') && /Q=P4: P4 is A's already/.test(c1.warning || '') && c2.a === 'HLH' && c1.a === 'HLH', { c2, c1 });
  // 3. wake() while the program waits
  await bench.tool('addon', { action: 'put', source: "addon({ about: { name: 'tick', describes: 'x', from: 'a test', use: `a test` }, pins: [{ name: 'A', dir: 'in' }], make() { return { n: 0, next: 0.01 }; }, status: { n: { is: 'wake-ups served' } }, edge() {}, wake(s) { return s.next; }, advance(s, t) { if (t >= s.next) { s.n++; s.next += 0.01; } }, view(s) { return { n: s.n }; } });" });
  const w2 = await bench.tool('test_program', { source: "{ addon tick A=P4 }\nCON _clkfreq = 20_000_000\nPUB go()\n  waitms(2000)\n  repeat\n", chip: 'p2', clocks: 10000000, expect: [{ addon: 'tick', status: 'n', reaches: 40 }] });
  const wb = await bench.tool('test_program', { source: "{ addon tick A=P4 }\nCON _clkfreq = 20_000_000\nPUB go() | i\n  repeat\n    i++\n", chip: 'p2', clocks: 10000000 });
  const wn = r => (((r.addons || [])[0] || {}).view || {}).n;
  check('wake() WHILE THE PROGRAM WAITS: an add-on that asks to be woken every 10 ms is served through a waitms(2000) as through a busy loop - 49 wake-ups in half a second (it was 1: the add-ons were held to the last instruction\'s clock), and an expect on its status sees them',
    wn(w2) >= 48 && wn(w2) <= 51 && wn(wb) >= 48 && wn(wb) <= 51 && ((w2.expect || {}).results || [{}])[0].ok === true, { waitms: wn(w2), busy: wn(wb), expect: (w2.expect || {}).results, err: w2.error || wb.error });
  // 5. float: true with a pull-up
  const e5 = bad("addon({ about: { name: 'x' }, pins: [{ name: 'A', dir: 'in', float: true, pull: 'up' }], make() { return {}; }, edge() {} });");
  check('float: true with pull: "up" is refused with the reason (it was taken and the pull dropped without a word)', /float: true and pull: "up" do not go together/.test(e5), { e5 });
  const RC = fs.readFileSync(path.join(__dirname, '..', 'docs', 'ADDON-RECIPE.md'), 'utf8');
  check('the recipe says what he found it did not: a float input STARTS as null, a "float" drive is null, two inputs may share a chip pin - and no longer "NOT YET: a logic pin on a node"',
    /STARTS as null/.test(RC) && /P_HIGH_FLOAT with the pin high/.test(RC) && /TWO INPUTS MAY BE ON ONE CHIP PIN/.test(RC) && /a float: true input on a chip pin starts as null/.test(RC) && !/NOT YET: a logic pin on a node/.test(RC), {});
};
if (require.main === module) { let bad = 0; module.exports(null, null, (name, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 1500))); if (!ok) bad++; }).then(() => process.exit(bad ? 1 : 0)); }
