// (v239) ADD-ONS THAT ARE CODE, THE PIN SIDE (docs/ADDONS-DESIGN.md "Kind 2"; src/p2sim.js aoNew / aoRun): an add-on is
// plain functions over a state of its own - pins, make, edge, advance, wake, view - run to a clock when somebody needs
// it and given its pins' changes in time order. Here: a 74HC595 written against the interface (the program shifts a byte
// in and reads the outputs back on its own pins), a one-shot that wakes itself, an open-drain line with a pull-up - and
// the leds and motor add-ons, held to what the app's built-in strings and motor gave (tests/addons/frozen.json: v239-pre25).
// (v239-pre5) AND AS TEXTS, as an AI hands them over: the recipe's example, the { addons } block, the check, the fence,
// errors caught, an AI's way with no page (the helper) and in the page (the add-on's own window in its frame).
// Called from run.js; also alone: node tests/addon-checks.js [--page]
const path = require('path');
const FROZEN = require('./addons/frozen.json');      // (v239) what the built-in LED strings and motor gave at v239-pre25, the last build that had them: the leds and motor add-ons are held to these
// a 74HC595: SER shifted in on SRCLK's rise, the register copied to the outputs on RCLK's rise, OE low drives them
const HC595 = {
  about: { addon: 1, kind: 'device', name: '74HC595', describes: '8-bit shift register with output latches' },
  pins: [{ name: 'SER', dir: 'in' }, { name: 'SRCLK', dir: 'in' }, { name: 'RCLK', dir: 'in' }, { name: 'OE', dir: 'in' }, { name: 'QHS', dir: 'out' },
    ...[0, 1, 2, 3, 4, 5, 6, 7].map(k => ({ name: 'Q' + k, dir: 'out' }))],
  make: () => ({ ser: 0, oe: 0, sr: 0, q: 0, shifts: 0, latches: 0 }),
  edge(s, t, pin, level) {
    if (pin === 'SER') { s.ser = level; return; }
    if (pin === 'SRCLK' && level) { s.sr = ((s.sr << 1) | s.ser) & 255; s.shifts++; return [{ pin: 'QHS', level: (s.sr >> 7) & 1 }]; }
    if (pin === 'RCLK' && level) { s.q = s.sr; s.latches++; }
    if (pin === 'OE') s.oe = level;
    if (pin === 'RCLK' || pin === 'OE') return [0, 1, 2, 3, 4, 5, 6, 7].map(k => ({ pin: 'Q' + k, level: s.oe ? null : (s.q >> k) & 1 }));
  },
  view: s => ({ register: s.sr, outputs: s.q, enabled: !s.oe, shifts: s.shifts, latches: s.latches }),
  signals: s => [0, 1, 2, 3, 4, 5, 6, 7].map(k => ({ name: 'Q' + k, unit: 'V', value: s.oe ? null : ((s.q >> k) & 1) * 3.3 })),
  act(s, action, a) { if (action === 'clear') { s.sr = 0; s.q = 0; return { cleared: true, drive: [0, 1, 2, 3, 4, 5, 6, 7].map(k => ({ pin: 'Q' + k, level: s.oe ? null : 0 })) }; } return { error: 'no action ' + action }; },
};
// a one-shot: TRIG's rise puts OUT high for `ms`; it wakes itself to end the pulse. ALERT is open drain: low while OUT is high
const ONESHOT = {
  pins: [{ name: 'TRIG', dir: 'in' }, { name: 'OUT', dir: 'out' }, { name: 'ALERT', dir: 'out', drive: 'open-drain' }],
  make: cfg => ({ ms: cfg.ms || 1, until: null, fired: 0, ended: [] }),
  edge(s, t, pin, level) { if (pin === 'TRIG' && level && s.until === null) { s.until = t + s.ms / 1000; s.fired++; return [{ pin: 'OUT', level: 1 }, { pin: 'ALERT', level: 0 }]; } },
  advance(s, t) { if (s.until !== null && t >= s.until) { s.ended.push(s.until); s.until = null; return [{ pin: 'OUT', level: 0 }, { pin: 'ALERT', level: 1 }]; } },
  wake: s => s.until,
  view: s => ({ high: s.until !== null, fired: s.fired, ended: s.ended }),
};
const P1_SR = `{ addon 74HC595
  SER=P8 SRCLK=P9 RCLK=P10 OE=P11 QHS=P12
  Q0..Q7=P16..P23
}
{ addon oneshot  TRIG=P13 OUT=P14 }
CON _clkmode = xtal1 + pll16x
    _xinfreq = 5_000_000
PUB go | i, v
  dira[11..8]~~
  outa[11..8]~
  v := $A5
  repeat i from 7 to 0
    outa[8] := (v >> i) & 1
    outa[9]~~
    outa[9]~
  outa[10]~~
  outa[10]~
  dira[7..0]~~
  outa[7..0] := ina[23..16]               ' reads $A5 back from the add-on's outputs
  dira[13]~~
  dira[27..24]~~
  outa[13]~~                              ' the one-shot's trigger
  waitcnt(clkfreq / 1000 + cnt)           ' 1 ms on: its OUT is high
  outa[24] := ina[14]
  waitcnt(clkfreq / 500 + cnt)            ' 3 ms on: it ended at 2 ms, by itself, while every cog waited
  outa[25] := ina[14]
  outa[26]~~
  repeat
    waitcnt(clkfreq / 10 + cnt)
`, P1_KEYS = `{ addon keypad4x4
  ROW0..ROW3=P0..P3 COL0..COL3=P4..P7
}
CON _clkmode = xtal1 + pll16x
    _xinfreq = 5_000_000
PUB go | r, c, k
  dira[20..16]~~
  repeat
    k := -1
    repeat r from 0 to 3
      outa[r]~
      dira[r]~~                          ' this row low
      c := ina[7..4]                     ' a pressed key pulls its column low
      dira[r]~                           ' let the row go
      if c <> %1111
        k := r * 4 + (>| (!c & %1111)) - 1
    outa[20..16] := k & 31               ' the key number on P16..P20 (31: none)
`, ONESHOT_T = `addon({ about: { name: 'oneshot', describes: 'a 2 ms pulse after a rising edge' }, pins: [{ name: 'TRIG', dir: 'in' }, { name: 'OUT', dir: 'out' }],
  make() { return { end: -1, n: 0, endedAt: -1, from: -1 }; }, edge(s, t, pin, level) { if (level) { s.from = t; s.end = t + 0.002; s.n++; return [{ pin: 'OUT', level: 1 }]; } },
  advance(s, t) { if (s.end >= 0 && t >= s.end) { s.endedAt = s.end; s.end = -1; return [{ pin: 'OUT', level: 0 }]; } }, wake(s) { return s.end >= 0 ? s.end : null; }, view(s) { return { n: s.n, lasted: s.endedAt < 0 ? null : s.endedAt - s.from } } });`;
module.exports = async function addonChecks(ctx, DIST, check) {
  const { compile, P2Sim } = require('./simrun.js');
  // ── the 74HC595: the program shifts $A5 in (MSB first), latches it, and puts what it reads on P16..P23 onto P32..P39 ──
  const r = await compile(['CON _clkfreq = 20_000_000', '  SER = 8', '  SRCLK = 9', '  RCLK = 10', '  OE = 11', 'PUB go() | i, v', '  pinl(SER addpins 3)', '  v := $A5', '  repeat i from 7 to 0', '    pinw(SER, (v >> i) & 1)', '    pinh(SRCLK)', '    pinl(SRCLK)',
    '  pinh(RCLK)', '  pinl(RCLK)', '  waitms(1)', '  pinw(32 addpins 7, pinr(16 addpins 7))', '  waitms(1)', '  pinh(OE)', '  waitms(1)', '  pinw(40 addpins 7, pinr(16 addpins 7))', '  pinh(48)', '  repeat'].join('\n') + '\n');
  const p = new P2Sim(); p.load(r.binary);
  p.setAddons([{ def: HC595, name: 'U1', pins: { SER: 8, SRCLK: 9, RCLK: 10, OE: 11, QHS: 12, Q0: 16, Q1: 17, Q2: 18, Q3: 19, Q4: 20, Q5: 21, Q6: 22, Q7: 23 } }]);
  let guard = 0; while (!(p.pinsOut[1] >>> 16 & 1) && guard++ < 4000) p.run(p.now + 20000);
  const a = p.addonsNow()[0], readOn = p.pinsOut[1] & 255, readOff = (p.pinsOut[1] >>> 8) & 255, calls = a.calls;
  const cl = p.addonAct('U1', 'clear'), a2 = p.addonsNow()[0], bad = p.addonAct('U9', 'clear'), noAct = p.addonAct('U1', 'spin');
  check('add-ons, the pin side (v239): a 74HC595 written against the interface (pins, make, edge, view, signals, act) and put on P8..P23 - a program that shifts $A5 in and latches it finds $A5 on the chip\'s outputs BY READING ITS OWN PINS, and nothing there once it takes OE high (the outputs are let go); the add-on was called only for its pins\' changes (some forty calls, not once a clock); its view and signals say the same; an action of its own (clear) works and an unknown add-on or action is refused',
    r.binary && a && a.name === 'U1' && readOn === 0xA5 && readOff === 0 && a.view.outputs === 0xA5 && a.view.register === 0xA5 && a.view.shifts === 8 && a.view.latches === 1 && !a.view.enabled && a.signals[0].value === null && calls > 20 && calls < 80
    && cl.cleared && a2.view.outputs === 0 && /no add-on/.test(bad.error) && /no action/.test(noAct.error), { guard, a, readOn, readOff, cl, a2, bad, noAct });
  // ── a one-shot that wakes itself; an open-drain output with the P2's pull-up ──
  const r2 = await compile(['CON _clkfreq = 20_000_000', 'PUB go()', '  wrpin(2, P_HIGH_15K)', '  pinh(2)', '  pinl(0)', '  waitms(1)', '  pinh(0)', '  pinl(0)', '  repeat'].join('\n') + '\n');
  const q = new P2Sim(); q.load(r2.binary); q.setAddons([{ def: ONESHOT, name: 'T1', settings: { ms: 2 }, pins: { TRIG: 0, OUT: 1, ALERT: 2 } }]);
  guard = 0; while (!q.addonsNow()[0].view.fired && guard++ < 4000) q.run(q.now + 2000);
  const t0 = q.now, lv = () => [q.levelRaw ? q.levelRaw(1, q.now) : q.devPin(1, q.now), q.devPin(1, q.now), q.devPin(2, q.now)];
  q.run(t0 + 0.0010 * 20e6); const mid = lv(), vMid = q.addonsNow()[0].view;
  q.run(t0 + 0.0030 * 20e6); const end = lv(), vEnd = q.addonsNow()[0].view;
  const dur = vEnd.ended[0] !== undefined ? vEnd.ended[0] - (q.seconds(t0) - 0) : NaN;
  check('add-ons: a one-shot wakes ITSELF (wake) - its OUT is high 1 ms after the trigger and low again by 3 ms with no pin having changed in between, the pulse ended at its own time (2 ms after the edge, within the 0.1 ms the test steps by); its open-drain ALERT pulls low while the pulse lasts and is let go after',
    r2.binary && mid[1] === 1 && mid[2] === 0 && vMid.high && end[1] === 0 && end[2] === -1 && !vEnd.high && vEnd.fired === 1 && vEnd.ended.length === 1 && dur > 0.0018 && dur < 0.0021, { guard, mid, vMid, end, vEnd, dur });

  // ══ (v239-pre5) AN ADD-ON AS A TEXT, as an AI hands it over (docs/ADDON-RECIPE.md; src/addons.js) ══
  const fs = require('fs'), VA = require(path.join(__dirname, '..', 'src', 'addons.js'));
  const EX = fs.readFileSync(path.join(__dirname, 'addons', '74HC595.addon.txt'), 'utf8');
  const GUIDE = (() => { try { return fs.readFileSync(path.join(__dirname, '..', 'src', 'addon-guide.js'), 'utf8'); } catch { return ''; } })();
  const guideText = GUIDE ? new Function(GUIDE + '; return ADDON_GUIDE;')() : '';
  const PROG = (/----- a program that uses it[^\n]*\n([\s\S]*?)\n\nBEFORE YOU SAY/.exec(guideText) || [])[1] || '';
  { // the recipe's own example and program: the block read, the text made into an add-on, the program reads $A5 back
    const ck = VA.check(EX), B = VA.parseBlock(PROG), R = VA.resolve(B.list, n => n.toLowerCase() === '74hc595' ? EX : null);
    const r5 = await compile(PROG.replace(/debug\([^\n]*\n/, 'pinw(32 addpins 7, pinr(16 addpins 7))\n  pinh(48)\n'));
    const p5 = new P2Sim(); p5.load(r5.binary); p5.setAddons(R.addons);
    let g5 = 0; while (!(p5.pinsOut[1] >>> 16 & 1) && g5++ < 4000) p5.run(p5.now + 20000);
    const a5 = p5.addonsNow()[0];
    check('add-ons from TEXT (v239-pre5): the recipe\'s worked example (tests/addons/74HC595.addon.txt, which the app\'s guide carries word for word) passes the check with no problem and no warning; the recipe\'s program\'s { addons } block is read (Q0..Q7=P16 is eight pins) and the add-on, made from its text, gives the program $A5 back on its own pins; its view, what it drives and its window are reported',
      ck.ok && !ck.warnings.length && ck.has.window && guideText.includes(EX.trim()) && B.list.length === 1 && B.list[0].pins.Q7 === 23 && !B.errors.length && !R.errors.length && (p5.pinsOut[1] & 255) === 0xA5 && a5 && a5.type === '74HC595' && a5.view.outputs === 0xA5 && a5.drives.Q0 === 1 && a5.drives.Q1 === 0 && a5.window === true && !a5.error && !a5.warning,
      { ck: { ok: ck.ok, problems: ck.problems, warnings: ck.warnings }, B, RE: R.errors, read: p5.pinsOut[1] & 255, a5, guideHasExample: guideText.includes(EX.trim()) });
    // settings from the block; pin names without regard to case; a pin the add-on has not, said
    const p6 = new P2Sim(); p6.load(r5.binary); p6.setAddons(VA.resolve(VA.parseBlock('{ addon 74hc595 X9\n  ser=P8 srclk=P9 rclk=P10 oe=P11\n  q0..q7=P16 CLK=P3 start=$3C\n}').list, () => EX).addons);
    const a6 = p6.addonsNow()[0];
    check('add-ons: a setting given in the block reaches make() (start=$3C: the outputs before the program has shifted anything), the block\'s pin names are matched to the add-on\'s without regard to case, and a pin the add-on does not have is said (with the pins it has) while the rest still runs',
      a6 && a6.view.outputs === 0x3C && a6.pins.SER === 8 && a6.pins.Q7 === 23 && /no pin CLK/.test(a6.warning || '') && /QHS/.test(a6.warning || ''), a6);
  }
  { // an add-on whose code throws is taken off its pins, said, and the chip runs on; one that does not read is listed with why
    const BAD = "addon({ about: { name: 'thrower', describes: 'throws at its third edge' }, pins: [{ name: 'A', dir: 'in' }, { name: 'Y', dir: 'out' }], make() { return { n: 0 }; }, edge(s, t, pin, level) { s.n++; if (s.n === 3) throw new Error('third edge'); return [{ pin: 'Y', level: 1 }]; }, view(s) { return { n: s.n }; } });";
    const r7 = await compile(['CON _clkfreq = 20_000_000', 'PUB go()', '  repeat', '    pintoggle(0)', '    waitms(1)'].join('\n') + '\n');
    const p7 = new P2Sim(); p7.load(r7.binary); p7.setAddons([{ name: 'T', type: 'thrower', text: BAD, pins: { A: 0, Y: 1 } }, { name: 'N', type: 'nonsense', text: 'this is not an add-on(' }, { name: 'M', type: 'nomake', text: "addon({ pins: [], make() { throw new Error('no state'); } });" }]);
    { let g = 0; while (p7.addonsNow()[0].calls < 2 && g++ < 4000) p7.run(p7.now + 2000); } const y1 = p7.devPin(1, p7.now); p7.run(p7.now + 20e6 * 0.02); const L7 = p7.addonsNow(), y2 = p7.devPin(1, p7.now), ins = p7.instructions, act7 = p7.addonAct('T', 'x');
    check('add-ons: one whose code THROWS is taken off its pins (the pin it drove is let go) and not called again, its error kept with the function and the time - the chip runs on; a text that does not parse, and one whose make() throws, are not put on the board and are listed with why',
      y1 === 1 && y2 === -1 && L7[0].error && L7[0].error.during === 'edge' && /third edge/.test(L7[0].error.message) && L7[0].view.n === 3 && L7[0].calls === 3 && ins > 100 && /stopped/.test(act7.error)
      && L7.length === 3 && /does not parse/.test(L7[1].error.message) && /make\(settings\) threw: no state/.test(L7[2].error.message), { y1, y2, L7, act7 });
  }
  { // pins that change at one clock: more = true on all but the last
    const TWO = "addon({ about: { name: 'two', describes: 'notes its edges' }, pins: [{ name: 'A', dir: 'in' }, { name: 'B', dir: 'in' }, { name: 'C', dir: 'in' }], make() { return { log: [] }; }, edge(s, t, pin, level, more) { s.log.push(pin + level + (more ? '+' : '.')); }, view(s) { return s.log; } });";
    const r8 = await compile(['CON _clkfreq = 20_000_000', 'PUB go()', '  pinl(0 addpins 2)', '  waitms(1)', '  pinw(0 addpins 2, %111)', '  waitms(1)', '  pinw(0 addpins 2, %010)', '  waitms(1)', '  pinh(0)', '  repeat'].join('\n') + '\n');
    const p8 = new P2Sim(); p8.load(r8.binary); p8.setAddons([{ name: 'W', text: TWO, pins: { A: 0, B: 1, C: 2 } }]); p8.run(20e6 * 0.06);
    const log = p8.addonsNow()[0].view;
    check('add-ons: pins that change at the same clock are given one after the other with `more` true on all but the last (three rising together, then two falling together, then one alone), so a part that must see them together can wait',
      JSON.stringify(log) === JSON.stringify(['A1+', 'B1+', 'C1.', 'A0+', 'C0.', 'A1.']), log);
  }
  { // the check, without a chip
    const c = t => VA.check(t), P = "about: { name: 'x', describes: 'x' }, ";
    const got = { none: c('var a = 1;'), twice: c('addon({pins:[],make(){return {}}}); addon({pins:[],make(){return {}}});'), imp: c("import('x'); addon({pins:[],make(){return {}}});"), fn: c('addon({' + P + 'pins: [], make() { return { f() {} }; } });'),
      map: c('addon({' + P + 'pins: [], make() { return { m: new Map() }; } });'), drvIn: c("addon({" + P + "pins: [{ name: 'A', dir: 'in' }], make() { return {}; }, edge() { return [{ pin: 'A', level: 1 }]; } });"),
      drvNo: c("addon({" + P + "pins: [{ name: 'A', dir: 'in' }, { name: 'Y', dir: 'out' }], make() { return {}; }, edge() { return [{ pin: 'Z', level: 1 }]; } });"), noEdge: c("addon({" + P + "pins: [{ name: 'A', dir: 'in' }], make() { return {}; } });"),
      wake: c("addon({" + P + "pins: [], make() { return {}; }, wake() { return 1; } });"), name: c("addon({ about: { name: 'two words' }, pins: [], make() { return {}; } });"), door: c("addon({" + P + "pins: [{ name: 'A', dir: 'in' }], make() { return {}; }, edge() { return fetch('http://x'); } });"),
      dir: c("addon({" + P + "pins: [{ name: 'A', dir: 'input' }], make() { return {}; } });"), ok: c("addon({" + P + "pins: [{ name: 'A', dir: 'in' }], make() { return { n: 0, a: new Uint8Array(4) }; }, edge(s) { s.n++; }, view(s) { return { n: s.n }; } });") };
    const has = (k, re) => !got[k].ok && got[k].problems.some(x => re.test(x));
    check('add-ons: the check an add-on\'s text goes through before it is kept names what is wrong - no addon(...) call, two of them, the word import, a function or a Map in the state, driving an input or a pin it has not, inputs with no edge(), wake with no advance(), a name with a space, a pin\'s dir, a door that is not there (fetch) - and passes a sound one (a typed array in the state is plain data), warning that it has no window',
      has('none', /never calls addon/) && has('twice', /2 times/) && has('imp', /import/) && has('fn', /state\.f is a function/) && has('map', /Map/) && has('drvIn', /is an input/) && has('drvNo', /not one of its pins/) && has('noEdge', /no edge/) && has('wake', /no advance/) && has('name', /plain name/) && has('door', /fetch is not a function/) && has('dir', /dir must be/)
      && got.ok.ok && got.ok.warnings.some(x => /no window/.test(x)) && got.ok.view.n === 2, Object.fromEntries(Object.entries(got).map(([k, v]) => [k, v.problems || v.warnings])));
  }
  { // an AI's whole way with NO PAGE (the helper's bench: tools/bench-headless.js): guide, put, list, test_program with the block, act, read - and the fence, in the simulator's own thread
    const os = require('os'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-addon-')), bench = require(path.join(__dirname, '..', 'tools', 'bench-headless.js')).create({ dir });
    const g = await bench.tool('addon', { action: 'guide' }), put = await bench.tool('addon', { action: 'put', source: EX }), list = await bench.tool('addon', { action: 'list' });
    const badPut = await bench.tool('addon', { action: 'put', source: "addon({ about: { name: 'bad' }, pins: [{ name: 'A', dir: 'in' }], make() { return {}; }, edge() { throw new Error('boom'); } });" });
    const tp = await bench.tool('test_program', { source: PROG, clocks: 2000000 }), act = await bench.tool('addon', { action: 'act', on: 'test', name: '74HC595', do: 'clear' }), rd = await bench.tool('addon', { action: 'read', on: 'test' });
    const none = await bench.tool('test_program', { source: PROG.replace('74HC595', 'nosuch'), clocks: 200000 });
    const tryIn = k => bench.tool('addon', { action: 'check', source: "addon({ about: { name: 'x', describes: 'x' }, pins: [{ name: 'A', dir: 'in' }], make() { return { n: 0 }; }, edge(s) { " + k + " } });" }).then(r => (r.problems || []).join(' | '));
    const f1 = await tryIn('s.n = (function () {}).constructor("return 1")();'), f2 = await tryIn('s.n = [].map.constructor("return typeof process")();'), f3 = await tryIn('s.n = typeof process + typeof require + typeof globalThis + typeof self + typeof fetch + typeof importScripts;'), f4 = await tryIn('s.n = (async () => {}).constructor("return 1");');
    const onDisk = fs.existsSync(path.join(dir, '74HC595.addon.txt')), badKept = fs.readdirSync(dir).length;
    bench.end(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
    check('add-ons, an AI\'s whole way with no page (the helper): addon guide is the recipe; put checks the text in the simulator\'s thread and keeps it (a NAME.addon.txt file of the folder), and does NOT keep one whose edge() throws; list has it; test_program reads the program\'s { addons } block and its result\'s addons has the view after the program ran ($A5 read back in its DEBUG text); act on the test run clears it and read shows that; a block naming an add-on there is not says so',
      /THE STEPS/.test(g.guide || '') && put.ok && put.kept && put.name === '74HC595' && /TEST IT/.test(put.next) && onDisk && badKept === 1 && !badPut.ok && !badPut.kept && /boom/.test(badPut.problems.join()) && list.yours.length === 1 && list.yours[0].own_window
      && tp.compiled && /\$A5/.test(tp.debugOutput || '') && tp.addons && tp.addons[0].view.outputs === 0xA5 && tp.addons[0].calls > 20 && !tp.addons[0].error && act.result && act.result.cleared && act.view.outputs === 0 && rd.addons[0].view.outputs === 0 && rd.addons[0].drives.Q0 === 0
      && none.addonsBlockErrors && /no add-on called nosuch/.test(none.addonsBlockErrors.join()), { put, badPut, list, tp: { dbg: tp.debugOutput, addons: tp.addons, err: tp.error }, act, rd, none: none.addonsBlockErrors });
    check('add-ons, THE FENCE (in the simulator\'s thread): an add-on cannot get to the Function constructor through any function (a plain one, an array method, an async one), and process, require, globalThis, self, fetch and importScripts are all undefined to it',
      /constructor is not a function/.test(f1) && /constructor is not a function/.test(f2) && f3 === '' && /constructor is not a function/.test(f4), { f1, f2, f3, f4 });
  }
  // ══ in the page: the add-on's own window ══
  { // (v239-pre14) THE VIRTUAL P1 HAS ADD-ONS: the same texts, a .spin program, with no page (the helper's bench)
    const os = require('os'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-p1ao-')), bench = require(path.join(__dirname, '..', 'tools', 'bench-headless.js')).create({ dir });
    const KPT = fs.readFileSync(path.join(__dirname, 'addons', 'keypad4x4.addon.txt'), 'utf8');
    const puts = [await bench.tool('addon', { action: 'put', source: EX }), await bench.tool('addon', { action: 'put', source: KPT }), await bench.tool('addon', { action: 'put', source: ONESHOT_T })];
    const tp = await bench.tool('test_program', { source: P1_SR, chip: 'p1', clocks: 12000000 }), A = tp.addons || [], out = n => ((tp.pins || []).find(p => p.pin === n) || {}).out;
    let back = 0; for (let k = 0; k < 8; k++) back |= (out(k) || 0) << k;
    const lv = r => (r.pins || []).filter(p => p.pin >= 16 && p.pin <= 20).reduce((a, p) => a | p.out << (p.pin - 16), 0);
    const k0 = await bench.tool('test_program', { source: P1_KEYS, chip: 'p1', clocks: 3000000 }), idle = lv(k0), scans = k0.addons && k0.addons[0] && k0.addons[0].view.scans;
    const act = await bench.tool('addon', { action: 'act', on: 'test', name: 'keypad4x4', do: 'press', args: { key: 9 } }), k1 = await bench.tool('continue_run', { clocks: 3000000 }), held = lv(k1);
    await bench.tool('addon', { action: 'act', on: 'test', name: 'keypad4x4', do: 'release', args: {} }); const k2 = await bench.tool('continue_run', { clocks: 3000000 }), let_go = lv(k2), rd = await bench.tool('addon', { action: 'read', on: 'test' });
    const none = await bench.tool('test_program', { source: P1_KEYS.replace('COL0..COL3=P4..P7', 'COL0..COL3=P30..P33'), chip: 'p1', clocks: 200000 });
    bench.end(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
    check('add-ons ON THE VIRTUAL P1 (v239-pre14): the same add-on texts run under a .spin program - the recipe\'s 74HC595 gives the P1 $A5 back on its own pins (INA); a one-shot wakes ITSELF while every cog sits in a WAITCNT (the run\'s jump over waiting clocks stops for it): high at 1 ms, low by 3 ms, ended 2 ms after its edge; the keypad\'s pull-ups and open-drain columns reach INA - with no key the program reads none, a key pressed by an action on the test run is read as key 9, and let go as none; a pin over P31 is said',
      puts.every(r => r.ok && r.kept) && tp.compiled && !tp.addonsBlockErrors && A.length === 2 && A[0].name === '74HC595' && A[0].view.outputs === 0xA5 && A[0].view.shifts === 8 && !A[0].error && back === 0xA5 && out(24) === 1 && out(25) === 0 && out(26) === 1 && A[1].view.n === 1 && Math.abs(A[1].view.lasted - 0.002) < 2e-6 && !/add-?on/i.test(tp.note || '')
      && idle === 31 && scans > 20 && act.result && act.result.down === '8' && held === 9 && let_go === 31 && rd.addons && rd.addons[0].view.presses === 1 && none.addons && /P1 has P0\.\.P31/.test(none.addons[0].warning || ''),
      { puts: puts.map(r => r.problems || r.ok), tp: { c: tp.compiled, e: tp.error, blk: tp.addonsBlockErrors, note: tp.note, A }, back, o: [out(24), out(25), out(26)], idle, scans, act, held, let_go, none: none.addons && none.addons[0].warning }); }
  // (v250) EVERY ADD-ON THAT GOES IN Add-ons.zip passes the app's own check, and the encoder (in the zip from v250; Chip,
  // 14 Dec: "Encoder, yes.") runs its demo beside the motor on the Virtual P1
  { const fs = require('fs'), os = require('os'), VA = require('../src/addons.js'), D = path.join(__dirname, 'addons');
    const bad = fs.readdirSync(D).filter(f => f.endsWith('.addon.txt')).map(f => [f, VA.check(fs.readFileSync(path.join(D, f), 'utf8'))]).filter(([, r]) => !r.ok).map(([f, r]) => f + ': ' + (r.problems || []).join('; '));
    const bench = require(path.join(__dirname, '..', 'tools', 'bench-headless.js')).create({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'pb-enc-')) }), A = n => fs.readFileSync(path.join(D, n), 'utf8');
    const pe = await bench.tool('addon', { action: 'put', source: A('encoder.addon.txt') }), pm = await bench.tool('addon', { action: 'put', source: A('motor.addon.txt') });
    const r = await bench.tool('test_program', { source: A('Encoder_BLDC_1to1.spin'), chip: 'p1', clocks: 8000000 }), ad = r.addons || [], enc = ad.find(x => x.name === 'encoder'), mot = ad.find(x => x.name === 'M1');
    check('add-ons, every tests/addons/*.addon.txt (what Add-ons.zip carries) passes the add-on check; the encoder add-on with its demo Encoder_BLDC_1to1.spin compiles and runs on the Virtual P1 with the motor (v250)',
      !bad.length && pe.ok && pm.ok && r.compiled && !r.error && !r.addonsBlockErrors && enc && enc.view && enc.view.cpr === 2400 && mot && mot.view && mot.view.edges > 0, { bad, pe: pe.ok, pm: pm.ok, c: r.compiled, e: r.error, blk: r.addonsBlockErrors, ad: ad.map(x => x.name) }); }
  { const VA = require('../src/addons.js'), S = "CON x = 1\n{ addon X U1          ' kept\n  A=P1  vs=24\n}\n{ addon X U2\n  A=P? B=P?\n}\n{ addon leds Dancer\n  DIN=P0 type=ws2812b\n  ring 12 ccw @0,0.5\n  matrix 8x8 @3,8.5\n}\n{ addon pad  ROW0..ROW3=P0 }\nPUB go()\n";
    const P = VA.parseBlock(S), r1 = VA.removeFromBlock(S, 'u2'), r2 = r1 && VA.removeFromBlock(VA.removeFromBlock(VA.removeFromBlock(r1, 'U1'), 'dancer'), 'pad'), s1 = VA.setInBlock(S, 'U1', 'vs', 12), s2 = VA.setInBlock(S, 'pad', 'legend', 'a b'), s3 = VA.setInBlock(S, 'Dancer', 'bright', 0.5);
    const old = VA.parseBlock('{ addons\n  U1 X A=P1\n}\n{ addon X }\n{ addon X }\n'), nb = VA.newBlock('X', '', ['A=P?', 'B=P?']);
    const RG = VA.parseBlock('{ addon X\n  Q0..Q7=P16..P23 R3..R0=P0..P3 OUT1..OUT4=m1..m4 S0..S1=P40 T1..T3=n5 U3..U1=k1\n  bad1..bad3=x A1..A2=P1..P5\n}');
    check('add-ons, ONE BLOCK AN ADD-ON (v239-pre13: { addon NAME [its own name] ... }): the blocks of a program are read - the add-on, its own name or the add-on\'s, pins on any of its lines (ROW0..ROW3=P0 is four), settings, and the lines that are not KEY=VALUE as the add-on\'s own text (settings.text); A RUN OF PINS HAS BOTH ITS ENDS (pre15: Q0..Q7=P16..P23, R3..R0=P0..P3, OUT1..OUT4=m1..m4; the short form too - Q0..Q7=P16, T1..T3=n5: the first place, the rest counted up (pre16) - and a run given a name with no number is told how); a setting is written into its own block (in place, at the end of a short line of KEY=VALUEs, inside a one-line block); Remove takes one add-on\'s block out and leaves the rest and the program whole; two of one name and the old { addons } block are said; a name that is not there answers null',
      P.list.length === 4 && !P.errors.length && P.list[0].name === 'U1' && P.list[0].type === 'X' && P.list[0].pins.A === 1 && P.list[0].settings.vs === 24 && P.list[2].name === 'Dancer' && P.list[2].pins.DIN === 0 && P.list[2].settings.type === 'ws2812b' && P.list[2].settings.text === 'ring 12 ccw @0,0.5\nmatrix 8x8 @3,8.5' && P.list[3].name === 'pad' && P.list[3].pins.ROW3 === 3
      && r1 === S.replace("{ addon X U2\n  A=P? B=P?\n}\n", '') && r2 === 'CON x = 1\nPUB go()\n' && VA.removeFromBlock(S, 'U9') === null && /A=P1  vs=12\n/.test(s1) && /\{ addon pad  ROW0\.\.ROW3=P0 legend="a b" \}/.test(s2) && /DIN=P0 type=ws2812b bright=0\.5\n  ring 12/.test(s3)
      && RG.list[0].pins.Q7 === 23 && RG.list[0].pins.R3 === 0 && RG.list[0].pins.R0 === 3 && RG.list[0].pins.S1 === 41 && RG.list[0].settings.OUT4 === 'm4' && RG.list[0].settings.T1 === 'n5' && RG.list[0].settings.T3 === 'n7' && RG.list[0].settings.U3 === 'k1' && RG.list[0].settings.U1 === 'k3' && RG.errors.length === 2 && /bad1\.\.bad3=x1\.\.x3, or the first of them \(bad1\.\.bad3=x1\)/.test(RG.errors[0]) && /2 pins and 5 places/.test(RG.errors[1])
      && old.list.length === 1 && old.errors.some(x => /old form/.test(x)) && old.errors.some(x => /two add-ons are called X/.test(x)) && nb === '{ addon X\n  A=P? B=P?\n}', { P, r1, r2, s1: s1.slice(0, 80), s2: s2.slice(-60), old, nb }); }
  { // (v239-pre15) NODES: an add-on's pins that carry volts, on the breadboard's nodes - both chips, with no page
    const os = require('os'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-node-')), bench = require(path.join(__dirname, '..', 'tools', 'bench-headless.js')).create({ dir }), VA = require('../src/addons.js');
    const SRC5 = `addon({ about: { name: 'src5', describes: '5 V behind 100 ohm on OUT while EN is high' }, pins: [{ name: 'EN', dir: 'in' }, { name: 'OUT', node: true }, { name: 'SENSE', node: true }],
  make() { return { on: 0, seen: null, sense: null, n: 0 }; }, edge(s, t, pin, level, more, io) { s.on = level; s.n++; return [{ pin: 'OUT', volts: level ? 5 : null, ohms: 100 }]; },
  advance(s, t, io) { s.seen = { v: io.OUT.volts, a: io.OUT.amps }; s.sense = io.SENSE.volts; }, view(s) { return { on: s.on, seen: s.seen, sense: s.sense, n: s.n }; } });`;
    const NCV = fs.readFileSync(path.join(__dirname, 'addons', 'NCV7724B.addon.txt'), 'utf8'), NDEMO = fs.readFileSync(path.join(__dirname, 'addons', 'NCV7724B_demo.spin2'), 'utf8');
    const put = await bench.tool('addon', { action: 'put', source: SRC5 }), putN = await bench.tool('addon', { action: 'put', source: NCV });
    const BB = '{ breadboard\n  r n1 GND 100\n  r n1 n2 1k\n  c n2 GND 100n\n}\n', AD = '{ addon src5  EN=P0 OUT=n1 SENSE=n2 }\n';
    const SP1 = BB + AD + 'CON _clkmode = xtal1 + pll16x\n    _xinfreq = 5_000_000\nPUB go\n  dira[0]~~\n  outa[0]~~\n  waitcnt(clkfreq / 500 + cnt)\n  outa[1]~~\n  repeat\n', SP2 = BB + AD + 'CON _clkfreq = 20_000_000\nPUB go()\n  pinh(0)\n  waitms(2)\n  pinh(1)\n  repeat\n';
    const R = {};
    for (const [chip, src, clocks] of [['p1', SP1, 6000000], ['p2', SP2, 2000000]]) {
      const on = await bench.tool('test_program', { source: src, chip, clocks }), off = await bench.tool('test_program', { source: src.replace('outa[0]~~', 'outa[0]~').replace('pinh(0)', 'pinl(0)'), chip, clocks }), alone = await bench.tool('test_program', { source: src.replace(BB, ''), chip, clocks });
      const bad = await bench.tool('test_program', { source: src.replace('OUT=n1', 'OUT=P5'), chip, clocks: 200000 });
      const N = r => r.addons && r.addons[0] && r.addons[0].nodes; R[chip] = { on: N(on), view: on.addons && on.addons[0] && on.addons[0].view, off: N(off), alone: N(alone), bad: bad.addons && bad.addons[0] && ((N(bad) && N(bad).OUT && N(bad).OUT.node) + '|' + (bad.addons[0].warning || '')),      /* (v242: a node on a chip pin is no longer refused) */ e: on.error || on.addonsBlockErrors };
    }
    const near = (a, b, tol) => Math.abs(a - b) <= tol;
    const okChip = x => x.on && near(x.on.OUT.volts, 2.5, 1e-3) && near(x.on.OUT.amps, 0.025, 1e-5) && x.on.OUT.node === 'n1' && x.on.OUT.puts && x.on.OUT.puts.volts === 5 && near(x.on.OUT.puts.ohms, 100, 1e-9) && near(x.on.SENSE.volts, 2.5, 1e-3) && x.on.SENSE.amps === 0 && x.on.SENSE.puts === null
      && x.view && near(x.view.seen.v, 2.5, 1e-3) && near(x.view.seen.a, 0.025, 1e-5) && near(x.view.sense, 2.5, 1e-3) && x.off && x.off.OUT.volts === 0 && x.off.OUT.puts === null && x.alone && near(x.alone.OUT.volts, 5, 1e-3) && x.bad === 'P5|' && !x.e;
    // the NCV7724B: its eight outputs on m1..m8, the loads the breadboard's - the currents it reports and shuts down on are the solver's
    const d1 = await bench.tool('test_program', { source: NDEMO, clocks: 30000000, debug: true }), a1 = d1.addons && d1.addons[0];
    const d2 = await bench.tool('test_program', { source: NDEMO, clocks: 16000000, debug: true, parts: [{ id: 'BTN1', pressed: true }] }), a2 = d2.addons && d2.addons[0];
    bench.end(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
    const C = t => VA.check(t), bad1 = C(SRC5.replace("volts: level ? 5 : null, ohms: 100", "level: level")), bad2 = C(SRC5.replace("{ name: 'OUT', node: true }", "{ name: 'OUT', node: true, dir: 'out' }")), bad3 = C(SRC5.replace("{ pin: 'OUT', volts", "{ pin: 'EN', volts")), cn = VA.connect({ pins: [{ name: 'CSB', dir: 'in' }, { name: 'OUT1', node: true }, { name: 'VS', node: true }] }, { pins: { CSB: 8 }, settings: { OUT1: 'm1', VS: 'GND', vs: 24, CSBx: 1 } }), cl = VA.connect({ pins: [{ name: 'CSB', dir: 'in' }] }, { pins: {}, settings: { CSB: 'net5' } });
    check('add-ons, NODES (v239-pre15): a pin declared node: true carries volts and goes on a breadboard node by name (OUT=n1) - on the Virtual P2 AND the Virtual P1, each in its own solver, the same answers: 5 V behind 100 ohm into 100 ohm to ground is 2.5 V and 25 mA out of the add-on; a second node that only looks reads the RC beside it; the add-on is given both in io; let go, the node is at 0; with NO { breadboard } block the node is still there (5 V, nothing on it); a chip pin for a node puts it on that pin (v242; before, refused); the check refuses a level for a node, a dir on a node, volts for a logic pin; a block\'s keys are sorted by the add-on\'s pins (a setting vs beside a node VS stays a setting; a logic pin on a node is kept as one - lnodes, v242)',
      put.ok && put.kept && okChip(R.p1) && okChip(R.p2) && !bad1.ok && /it is a node/.test(bad1.problems.join()) && !bad2.ok && /no dir/.test(bad2.problems.join()) && !bad3.ok && /logic pin/.test(bad3.problems.join())
      && cn.pins.CSB === 8 && cn.nodes.OUT1 === 'm1' && cn.nodes.VS === 'GND' && cn.settings.vs === 24 && cn.settings.CSBx === 1 && !cn.errors.length && cl.lnodes.CSB === 'net5' && !cl.errors.length, { put: put.problems || put.ok, R, bad1: bad1.problems, bad2: bad2.problems, bad3: bad3.problems, cn, cl });
    check('add-ons, THE NCV7724B ON ITS NODES (v239-pre15): its eight 24 V outputs are on m1..m8, never on chip pins; the four 60 ohm loads are the breadboard\'s parts - a load driven is 389.6 mA through the two switches\' 0.8 ohm each (23.69 V and 0.31 V on its two nodes), from the breadboard\'s solver; the program reads $001E, $001E, $01E0, $01E0; with the breadboard\'s button shorting OUT1 to ground the driver sees the overcurrent and shuts OUT1 down, and the program reads OCS with OUT2 underloaded ($A012)',
      putN.ok && putN.kept && !(putN.warnings || []).length && a1 && !a1.error && !a1.warning && /load 1  command \$0182  status \$001E[\s\S]*command \$0184  status \$001E[\s\S]*command \$0608  status \$01E0[\s\S]*command \$0610  status \$01E0/.test(d1.debugOutput)
      && near(a1.nodes.OUT5.volts, 23.688, 0.01) && near(a1.nodes.OUT5.amps, 0.3896, 0.001) && near(a1.nodes.OUT6.volts, 0.3117, 0.01) && near(a1.nodes.OUT6.amps, -0.3896, 0.001) && a1.nodes.OUT1.puts === null && a1.nodes.OUT5.node === 'm5'
      && a2 && /status \$A012/.test(d2.debugOutput) && a2.view.oc[0] === 1 && a2.view.uld[1] === 1, { putN: putN.problems || putN.warnings, e: d1.error || d1.addonsBlockErrors || d1.breadboardErrors, dbg: (d1.debugOutput || '').slice(-330), n5: a1 && a1.nodes && a1.nodes.OUT5, n6: a1 && a1.nodes && a1.nodes.OUT6, w: a1 && (a1.warning || a1.error), dbg2: (d2.debugOutput || '').slice(-200), v2: a2 && a2.view && [a2.view.oc, a2.view.uld] }); }
  { // (v239-pre16) THE LED STRINGS AS AN ADD-ON (tests/addons/leds.addon.txt): Chip, 6 Dec 2026 - "I want all things like LEDs and MOTOR to be addons. The app doesn't need to contain them"
    const os = require('os'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-leds-')), bench = require(path.join(__dirname, '..', 'tools', 'bench-headless.js')).create({ dir });
    const LT = fs.readFileSync(path.join(__dirname, 'addons', 'leds.addon.txt'), 'utf8'), put = await bench.tool('addon', { action: 'put', source: LT });
    { // (v240) AN ADD-ON BRINGS ITS OWN NOTES ON ITS USE (about.use): Chip, 7 Dec 2026, of the leds and motor text still in the app - "Is this to provide an example to the AI building future addons?" (no) - and "Yes" to moving it into the add-ons' files
      const use = await bench.tool('addon', { action: 'use', name: 'leds' }), none = await bench.tool('addon', { action: 'use', name: 'nosuch' }), list = await bench.tool('addon', { action: 'list' });
      const bare = await bench.tool('addon', { action: 'check', source: "addon({ about: { name: 'bare', describes: 'x' }, pins: [{ name: 'A', dir: 'in' }], make() { return {}; }, edge() {}, view() { return {}; } });" });
      const wrong = await bench.tool('addon', { action: 'check', source: "addon({ about: { name: 'bare', describes: 'x', use: 5 }, pins: [{ name: 'A', dir: 'in' }], make() { return {}; }, edge() {}, view() { return {}; } });" });
      const AD5 = ['leds', 'motor', '74HC595', 'keypad4x4', 'NCV7724B'].map(n => [n, /\buse: `HOW A PROGRAM USES IT\./.test(fs.readFileSync(path.join(__dirname, 'addons', n + '.addon.txt'), 'utf8'))]);
      const src = n => fs.readFileSync(path.join(__dirname, '..', 'src', n), 'utf8'), app = src('assistant.js') + src('kb-extra.js'), gone = ['LEDS REFERENCE', 'sk6812rgbw - G R B W', 'zigzag-cols', 'P_PWM_TRIANGLE pins at 20 kHz', 'gimbal_big', 'MAGNITUDE $1B'].filter(w => app.includes(w));
      check('add-ons: an add-on brings its own notes on its use (v240) - addon use gives the leds add-on\'s (its block with an example, the parts, the layout words, what its view reports) with its pins and settings; a name that is not there is an error that says where add-ons come from; list says to call use first; a new add-on with no about.use gets a warning that asks for it, and one whose use is not text a problem; all five add-on files carry theirs; and THE APP\'S OWN INSTRUCTIONS AND GUIDES NO LONGER CARRY THE LEDS AND MOTOR TEXT',
        !!use && typeof use.use === 'string' && use.use.includes('{ addon leds Ring_and_bar') && use.use.includes('sk6812rgbw - G R B W') && use.use.includes('zigzag-cols') && use.use.includes('midResets') && /DIN=P\?/.test(use.block || '') && (use.pins || []).some(p => p.name === 'DIN') && (use.settings || []).some(s => s.name === 'type')
        && !!none.error && /Add from a file/.test(none.error) && /action: "use"/.test(list.before_writing_for_one || '') && bare.ok === true && (bare.warnings || []).some(w => /about\.use is empty/.test(w)) && wrong.ok === false && (wrong.problems || []).some(w => /about\.use must be text/.test(w))
        && AD5.every(x => x[1]) && !gone.length, { use: use && { n: (use.use || '').length, block: use.block, pins: use.pins, error: use.error }, none, list: list.before_writing_for_one, bare: bare.warnings, wrong: wrong.problems, AD5, gone });
    }
    const hex = c => '#' + ((Array.isArray(c) ? c[0] : c) >>> 0).toString(16).toUpperCase().padStart(6, '0') + (Array.isArray(c) ? ' W' + c[1] : '');
    const runs = cols => { const r = []; for (let k = 0; k < cols.length;) { let j = k; const h = hex(cols[k]); while (j + 1 < cols.length && hex(cols[j + 1]) === h) j++; r.push(j > k ? `${k}..${j} ${h}` : `${k} ${h}`); k = j + 1; } return r; };
    const got = [];
    for (const [chip, file, clocks] of [['p2', 'leds_demo.spin2', 3000000], ['p2', 'leds_demo.spin2', 9000000], ['p1', 'leds_demo.spin', 1400000], ['p1', 'leds_demo.spin', 4000000]]) {
      const A = fs.readFileSync(path.join(__dirname, 'addons', file), 'utf8');
      // (v239) held to FIXED numbers: what the app's built-in strings gave at v239-pre25, the last build that had them (tests/addons/frozen.json)
      const a = await bench.tool('test_program', { source: A, chip, clocks }), fz = FROZEN.leds.find(f => f.chip === chip && f.clocks === clocks);
      const L = (fz && fz.strings) || [], X = a.addons || [], J = JSON.stringify;
      const same = k => !!(X[k] && L[k] && !X[k].error && X[k].view.n === L[k].leds && J(runs(X[k].view.colors)) === J(L[k].colors) && X[k].view.frames === L[k].frames && X[k].view.frames > 0 && J(X[k].view.t0us) === J(L[k].zero_high) && J(X[k].view.t1us) === J(L[k].one_high) && J(X[k].view.periodUs) === J(L[k].bit_period));
      got.push({ chip, clocks, A: same(0), B: same(1), frames: X.map(x => x.view && x.view.frames), lit: X[1] && X[1].view ? X[1].view.colors.filter(c => c).length : 0, e: a.error || a.addonsBlockErrors || (X[0] && (X[0].error || X[0].warning)) });
    }
    const shape = await bench.tool('test_program', { source: '{ addon leds S\n  DIN=P0 type=sk6812rgbw\n  ring 12 ccw bottom, below, arc 5 180\n  matrix 3x2 cols @9,0 rot 90\n  wobble 7\n  line 7\n}\nCON _clkfreq = 20_000_000\nPUB go()\n  repeat\n', chip: 'p2', clocks: 100000 }), sv = shape.addons && shape.addons[0] && shape.addons[0].view;
    bench.end(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
    check('add-ons, THE LED STRINGS ARE AN ADD-ON (v239-pre16: leds.addon.txt - nothing of it in the app): { addon leds NAME  DIN=Pn } with its shape as the block\'s own lines (ring 12, line 8 / matrix 8x8); on the Virtual P2 AND the Virtual P1 the same demo programs give, LED for LED, the colours the app\'s built-in strings gave (v239-pre25, the last build that had them: tests/addons/frozen.json), the same frames, and the same measured high times and bit period - at the test frame and after the animation has run; a shape\'s words (ccw, bottom, below, an arc, columns, @x,y, rot), an RGBW part (there is no count=, v239-pre20: the shape says how many) and a line that is no segment (said, by its words) are read',
      put.ok && put.kept && !(put.warnings || []).length && got.length === 4 && got.every(g => g.A && g.B && !g.e) && got[1].frames[0] >= 3 && got[0].lit === 64
      && sv && sv.n === 30 && sv.type === 'sk6812rgbw' && sv.errs.length === 1 && /wobble 7/.test(sv.errs[0]) && sv.xy.length === 60 && sv.w > 9 && sv.h > 4, { put: put.problems || put.warnings, got, sv: sv && { n: sv.n, errs: sv.errs, w: sv.w, h: sv.h } }); }
  { // (v239-pre21) THE MOTOR AS AN ADD-ON (tests/addons/motor.addon.txt: the driver, the motor and the AS5600 of src/plant.js). Chip, 6 Dec 2026: "Let's do the Motor next."
    const os = require('os'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-motor-')), bench = require(path.join(__dirname, '..', 'tools', 'bench-headless.js')).create({ dir });
    const MT = fs.readFileSync(path.join(__dirname, 'addons', 'motor.addon.txt'), 'utf8'), put = await bench.tool('addon', { action: 'put', source: MT }), AD = n => fs.readFileSync(path.join(__dirname, 'addons', n), 'utf8');
    const J = JSON.stringify, got = [], files = { 'bldc_foc.spin2': AD('bldc_foc.spin2') };
    fs.copyFileSync(path.join(__dirname, 'addons', 'bldc_foc.spin2'), path.join(dir, 'bldc_foc.spin2'));      // (the demo's object, where the private chip's compiler looks)
    for (const [chip, file, clocks, extra] of [['p2', 'motor_demo.spin2', 30000000], ['p1', 'motor_demo.spin', 16000000], ['p2', 'motor_foc_demo.spin2', 240000000, { files, debug: true }]]) {
      const A = AD(file), a = await bench.tool('test_program', { source: A, chip, clocks, ...extra });
      const x = a.addons && a.addons[0] && a.addons[0].view, m = FROZEN.motor.find(f => f.file === file);      // (v239) FIXED numbers: the built-in plant's at v239-pre25 (tests/addons/frozen.json)
      got.push({ file, same: !!(x && m && x.rpm === m.rpm && x.deg === m.rotor_deg && x.elec === m.electrical_deg && J(x.i) === J(m.currents_A) && x.reads === m.reads && x.reads > 20 && x.energy_J === m.energy_J && x.edges === m.input_changes - 1 && (a.debugOutput === undefined ? null : a.debugOutput) === m.debugOutput), rpm: x && x.rpm, reads: x && x.reads, w: a.addons && a.addons[0] && (a.addons[0].error || a.addons[0].warning), e: a.error || a.addonsBlockErrors });
    }
    // four motors on a P1, one EN and one SCL for all (Chip's board): four blocks; each turns, each sensor read; the enable a wired pin (low until driven)
    // (v239) 60 million clocks is close to test_program's 20 s budget on a slow or busy machine: a run it cut short is carried on to the end (it failed here at 17 and 19 reads)
    let four = await bench.tool('test_program', { source: AD('motor_four.spin'), chip: 'p1', clocks: 60000000 }); for (let g = 0; four && four.finished === false && four.clocks < 60000000 && g < 8; g++) four = await bench.tool('continue_run', { clocks: 60000000 - four.clocks });
    const fv = (four.addons || []).map(x => x.view || {});
    const early = await bench.tool('test_program', { source: AD('motor_four.spin'), chip: 'p1', clocks: 2000 }), ev0 = (early.addons || []).map(x => x.view || {});
    bench.end(); try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
    check('add-ons, THE MOTOR IS AN ADD-ON (v239-pre21: motor.addon.txt - the DRV8313-like driver, the brushless motor and the AS5600 in one, because they share the rotor): { addon motor M  IN_A=P0 IN_B=P1 IN_C=P2 SCL=P4 SDA=P5 }; the app\'s motor demos with the block give TO THE LAST DIGIT what the built-in plant gave (v239-pre25, the last build that had it: tests/addons/frozen.json) - speed, rotor and electrical angle, the three currents, the energy, the sensor\'s reads, and everything the program printed - open loop on the Virtual P2 and on the Virtual P1, and the field-oriented demo (learn, then closed loop) on the P2; it takes no warning for the enables it leaves out (optional pins, tied high: make(settings, wired))',
      put.ok && put.kept && !(put.warnings || []).length && got.length === 3 && got.every(g => g.same && !g.w && !g.e) && Math.abs(got[0].rpm + 70) < 5, { put: put.problems || put.warnings, got });
    check('add-ons, four motors on a P1 (Chip\'s board: four blocks, EN=P12 and SCL=P13 named in each, an SDA each): before the program raises EN all four are off (EN is a wired pin: low until driven); after a second each has been read some forty times and turns at well over 100 rpm, motors 1 and 3 one way, 2 and 4 the other',
      fv.length === 4 && ev0.length === 4 && ev0.every(v => v.EN && v.EN.join('') === '000') && fv.every(v => v.EN.join('') === '111' && v.reads > 20 && Math.abs(v.rpm) > 100) && fv[0].rpm > 0 && fv[2].rpm > 0 && fv[1].rpm < 0 && fv[3].rpm < 0, { e: four.error || four.addonsBlockErrors, fv: fv.map(v => [v.rpm, v.reads, v.EN && v.EN.join('')]), ev0: ev0.map(v => v.EN && v.EN.join('')) }); }
  { const VA = require('../src/addons.js'), L = VA.labels(EX), bare = EX.split('\n').filter(l => !/==.*==/.test(l)).join('\n'), cb = VA.check(bare), three = ['74HC595', 'keypad4x4', 'NCV7724B'].map(n => VA.check(fs.readFileSync(path.join(__dirname, 'addons', n + '.addon.txt'), 'utf8')));
    check('add-ons, THE PARTS ARE LABELLED (v239-pre12): the recipe\'s example carries a line  // == PINS ==  ahead of each part - what it is, pins, settings, power-on state, simulator interface, what it shows, controls, window, and the window\'s setup face and live face - found with their line numbers; the same text with the labels taken out still passes but is WARNED of (and told which are missing); the three add-ons that come with the app pass with no warning',
      ['WHAT IT IS', 'PINS', 'SETTINGS', 'POWER-ON STATE', 'SIMULATOR INTERFACE', 'WHAT IT SHOWS', 'CONTROLS', 'WINDOW'].every(w => L.some(l => l.part === w)) && L.some(l => /SETUP FACE/.test(l.text)) && L.some(l => /LIVE FACE/.test(l.text)) && L[0].line === 3 && EX.slice(L[1].at).trim().startsWith('// == PINS ==')
      && cb.ok && cb.warnings.some(w => /not all labelled/.test(w) && /SIMULATOR INTERFACE/.test(w)) && three.every(c => c.ok && !c.warnings.length), { L: L.map(l => l.line + ' ' + l.text), bare: cb.warnings, three: three.map(c => c.warnings) }); }
  if (ctx) {
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
    await pg.setViewportSize({ width: 1500, height: 900 });
    await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2project && window.spin2build && window.spin2addons);
    const e = (f, a) => pg.evaluate(f, a);
    const prog = PROG.replace('  repeat\n', '  repeat\n    waitms(100)\n').replace(/\n$/, '') + '\n    waitms(100)\n';
    const put = await e(s => PropellerBench.tool('addon', { action: 'put', source: s }), EX);
    const tp = await e(s => PropellerBench.tool('test_program', { source: s, clocks: 2000000 }), PROG);
    await e(s => PropellerBench.open('sr.spin2', s, { top: true, replace: true }), prog);
    // ── (v239-pre6) THE SETUP FACE: before any Run the window opens on the add-on as the block has it; a click in it sets a setting, into the block ──
    const frame0 = () => pg.frames().find(f => f !== pg.mainFrame() && f.parentFrame() === pg.mainFrame() && !f.isDetached());
    const opened0 = await e(() => PropellerBench.tool('addon', { action: 'window', name: '74HC595' }));
    await pg.waitForFunction(() => { const d = spin2addons.data('74HC595'); return d && d.mode === 'setup' && d.view; }, null, { timeout: 15000 }).catch(() => {});
    await pg.waitForTimeout(500);
    const su0 = await e(() => { const d = spin2addons.data('74HC595'), w = spin2addons.win('74HC595'); return d && { mode: d.mode, settings: d.settings, view: d.view, state: w.querySelector('.ao-state').textContent, foot: w.querySelector('.ao-foot').textContent, live: spin2addons.live() }; });
    const F0 = frame0(), face0 = F0 ? await F0.evaluate(() => ({ mode: document.getElementById('st').textContent, bits: document.getElementById('bits').textContent, liveRow: document.getElementById('clr').style.display })) : null;      // (v260-pre39: the page's last row is a hint in setup, Clear and the counts when live - "setup" is the title bar's to say)
    if (F0) { await F0.click('#q0'); }
    await pg.waitForFunction(() => { const d = spin2addons.data('74HC595'); return d && d.settings && d.settings.start === 1; }, null, { timeout: 8000 }).catch(() => {});
    if (frame0()) await frame0().click('#q7');
    await pg.waitForFunction(() => { const d = spin2addons.data('74HC595'); return d && d.settings && d.settings.start === 129; }, null, { timeout: 8000 }).catch(() => {});
    await pg.waitForTimeout(300);
    const su1 = await e(() => ({ d: spin2addons.data('74HC595'), line: (/\{ addon 74HC595[^}]*\}/.exec(spin2project.top.buf.text) || [''])[0].replace(/\s+/g, ' ') })), face1 = frame0() ? await frame0().evaluate(() => ({ bits: document.getElementById('bits').textContent, lit: document.querySelectorAll('.led.on').length })) : null;
    // typed in the block: the open setup window follows
    await e(() => { const t = spin2project.top.buf.text; PropellerBench.edit('sr.spin2', [{ find: 'start=129', replace: 'start=$0F' }]); });
    await pg.waitForFunction(() => { const d = spin2addons.data('74HC595'); return d && d.settings && d.settings.start === 15; }, null, { timeout: 8000 }).catch(() => {});
    const su2 = await e(() => spin2addons.data('74HC595').settings.start);
    await e(() => { const b = document.querySelector('#aichange .aic-keep'); if (b) b.click(); });
    check('add-ons, ONE WINDOW WITH TWO FACES (v239-pre6): with NO program running the add-on\'s window opens in SETUP - made from the program\'s { addons } block on a private thread, the page told mode "setup", its settings (the default in) and its view at power-on; the 74HC595\'s setup face makes its lamps the power-on outputs, and a click on Q0, then Q7, writes start=1, then start=129 INTO THE ADD-ON\'S LINE OF THE BLOCK (the editor\'s text) and the page shows it; a setting typed into the block reaches the open window',
      opened0.opened && opened0.opened[0] === '74HC595' && su0 && su0.mode === 'setup' && su0.settings.start === 0 && su0.view.outputs === 0 && su0.state === 'setup' && !su0.live && face0 && /^click a lamp/.test(face0.mode) && /start = %00000000/.test(face0.bits) && face0.liveRow === 'none'
      && su1.d.settings.start === 129 && /start=129/.test(su1.line || '') && /SER=P8/.test(su1.line || '') && face1 && /start = %10000001/.test(face1.bits) && face1.lit === 2 && su2 === 15, { opened0, su0, face0, su1, face1, su2 });
    await e(() => PropellerBench.tool('live_p2', { action: 'start' }));
    await pg.waitForFunction(() => { const w = spin2addons.win('74HC595'); return w && !w.hidden && w.querySelector('iframe'); }, null, { timeout: 20000 }).catch(() => {});
    const fr = () => pg.frames().find(f => f !== pg.mainFrame() && f.parentFrame() === pg.mainFrame() && !f.isDetached());
    await pg.waitForFunction(() => { const v = spin2addons.view(); return v && v.list && v.list[0] && v.list[0].view && v.list[0].view.outputs === 0xA5; }, null, { timeout: 20000 }).catch(() => {});
    await pg.waitForTimeout(500);
    const F = fr(), bits = F ? await F.evaluate(() => ({ text: document.getElementById('bits').textContent, lit: document.querySelectorAll('.led.on').length })) : null;
    const win = await e(() => { const w = spin2addons.win('74HC595'); return w && { w: w.offsetWidth, state: w.querySelector('.ao-state').textContent, foot: w.querySelector('.ao-foot').textContent, sandbox: w.querySelector('iframe').getAttribute('sandbox'), err: w.querySelector('.ao-err').hidden }; });
    const rd = await e(() => PropellerBench.tool('addon', { action: 'read' }));
    if (F) await F.click('#clr');
    await pg.waitForFunction(() => { const v = spin2addons.view(); return v && v.list[0].view.outputs === 0; }, null, { timeout: 8000 }).catch(() => {});
    await pg.waitForTimeout(400);
    const bits2 = F ? await F.evaluate(() => document.getElementById('bits').textContent) : null, net = F ? await F.evaluate(() => fetch('https://example.com/').then(() => 'fetched', x => 'refused')) : null;
    const actAi = await e(() => PropellerBench.tool('addon', { action: 'act', name: '74hc595', do: 'clear' }));
    await e(() => spin2addons.openList()); await pg.waitForTimeout(200);
    const lst = await e(() => document.getElementById('ao-list').innerText.replace(/\s+/g, ' ')), st = await e(() => PropellerBench.tool('bench_state', {})), cat = await e(() => PropellerBench.tools ? (PropellerBench.tools().find(t => t.name === 'addon') || {}).name : 'n/a').catch(() => 'n/a');
    const liveD = await e(() => { const d = spin2addons.data('74HC595'); return d && { mode: d.mode, start: d.settings && d.settings.start }; }), liveFace = fr() ? await fr().evaluate(() => document.getElementById('clr').style.display === 'none' ? 'SETUP' : 'LIVE') : null;
    await e(() => PropellerBench.tool('live_p2', { action: 'stop' })).catch(() => {});
    await pg.waitForFunction(() => { const d = spin2addons.data('74HC595'); return d && d.mode === 'setup'; }, null, { timeout: 10000 }).catch(() => {});
    const backD = await e(() => { const d = spin2addons.data('74HC595'); return d && { mode: d.mode, state: spin2addons.win('74HC595').querySelector('.ao-state').textContent }; });
    check('add-ons, the two faces across a run: at Run the same window is LIVE (mode "live", the settings the run was made with - start = $0F from the block) and after Stop it is back in setup', liveD && liveD.mode === 'live' && liveD.start === 15 && liveFace === 'LIVE' && backD && backD.mode === 'setup' && backD.state === 'setup', { liveD, liveFace, backD });
    check('add-ons IN THE PAGE (v239-pre5): an AI puts the recipe\'s 74HC595 and tests it; the person\'s program with the { addons } block is Run and THE ADD-ON\'S OWN WINDOW opens by itself - its page, in a sandboxed frame (scripts only), drawn from the live view: the register and outputs read %10100101 and four of its eight lamps are lit; a click on ITS Clear button reaches the model in the simulator (the outputs go to 0 and the page shows it); the page cannot reach the network; an AI reads the add-on live and acts on it by name; Tools ▸ Add-ons… lists what is on the board and the person\'s own; bench_state names them',
      put.ok && put.kept && tp.addons && tp.addons[0].view.outputs === 0xA5 && bits && /register %10100101\s+outputs %10100101/.test(bits.text) && bits.lit === 4 && win && win.sandbox === 'allow-scripts' && win.state === 'live' && win.err && win.w < 480 && /SER P8/.test(win.foot)
      && rd.addons && rd.addons[0].view.outputs === 0xA5 && rd.addons[0].window_open && /outputs %00000000/.test(bits2 || '') && net === 'refused' && actAi.result && actAi.result.cleared && /On the board( · running)? 74HC595 74HC595/.test(lst) && /Your add-ons (· Open shows an add-on's window\. [^·]*? )?74HC595/.test(lst) && st.addons && st.addons.yours[0] === '74HC595' && /74HC595/.test(st.addons.on_the_board[0]) && !errs.length,
      { put: { ok: put.ok, problems: put.problems }, tp: tp.addons, bits, win, rd, bits2, net, actAi, lst: lst.slice(0, 300), st: st.addons, cat, errs });
    // ── a second add-on, with controls that are HELD: a 4x4 keypad whose keys are pressed in its window ──
    const KP = fs.readFileSync(path.join(__dirname, 'addons', 'keypad4x4.addon.txt'), 'utf8'), KPROG = fs.readFileSync(path.join(__dirname, 'addons', 'keypad_demo.spin2'), 'utf8');
    const kput = await e(s => PropellerBench.tool('addon', { action: 'put', source: s }), KP);
    await e(s => PropellerBench.open('keys.spin2', s, { top: true, replace: true }), KPROG);
    await e(() => { const d = document.getElementById('bp-debug'); if (d && !d.checked) d.click(); });      // (DEBUG on: the program's "key N" is its witness)
    await e(() => PropellerBench.tool('live_p2', { action: 'start' }));
    await pg.waitForFunction(() => { const w = spin2addons.win('keypad4x4'); return w && !w.hidden && w.querySelector('iframe'); }, null, { timeout: 20000 }).catch(() => {});
    const gone = await e(() => !spin2addons.win('74HC595'));
    const KF = () => pg.frames().find(f => f !== pg.mainFrame() && !f.isDetached());
    await pg.waitForFunction(() => { const v = spin2addons.view(); return v && v.list && v.list[0] && v.list[0].name === 'keypad4x4' && v.list[0].view.scans > 8; }, null, { timeout: 20000 }).catch(() => {});
    await pg.waitForTimeout(600);
    const box = await e(() => { const f = spin2addons.win('keypad4x4').querySelector('iframe').getBoundingClientRect(); return { x: f.left, y: f.top, w: f.width, h: f.height }; });
    const kb = KF() ? await KF().evaluate(() => { const r = document.querySelectorAll('.key')[9].getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, label: document.querySelectorAll('.key')[9].textContent }; }) : null;
    let held = null, dbgHeld = '', after = null;
    if (kb) { await pg.mouse.move(box.x + kb.x, box.y + kb.y); await pg.mouse.down();
      await pg.waitForFunction(() => { const v = spin2addons.view(); return v && v.list[0].view.down[9] === 1; }, null, { timeout: 8000 }).catch(() => {});
      await pg.waitForTimeout(700);
      held = await e(() => PropellerBench.tool('addon', { action: 'read', name: 'keypad4x4' })); dbgHeld = JSON.stringify(await e(() => PropellerBench.tool('live_p2', { action: 'debug_output' })));
      const lit = await KF().evaluate(() => document.querySelectorAll('.key.down').length);
      await pg.mouse.up(); await pg.waitForFunction(() => { const v = spin2addons.view(); return v && v.list[0].view.down[9] === 0; }, null, { timeout: 8000 }).catch(() => {}); await pg.waitForTimeout(300);
      after = { lit, down: await e(() => spin2addons.view().list[0].view.down[9]), p16: await e(() => PropellerBench.tool('live_p2', { action: 'state' })).then(s => s && s.pins ? s.pins : null).catch(() => null) }; }
    await e(() => PropellerBench.tool('live_p2', { action: 'stop' })).catch(() => {});
    check('add-ons in the page: A KEYPAD THE PERSON PRESSES - a 4x4 matrix keypad written by the recipe (rows the program drives low one at a time, columns the add-on pulls low, open drain, with its pull-ups), its window sixteen keys; the last program\'s add-on window went with its program; HOLDING the "8" key down in the keypad\'s window makes the running program read key 9 on its pins ("key 9" in its DEBUG text) while the key shows down, and letting go releases it',
      kput.ok && kput.kept && gone && box && box.w >= 240 && kb && kb.label === '8' && held && held.addons[0].view.down[9] === 1 && held.addons[0].view.presses === 1 && /key 9/.test(dbgHeld) && after && after.lit === 1 && after.down === 0 && !errs.length,
      { kput: { ok: kput.ok, problems: kput.problems }, gone, box, kb, held, dbgHeld: dbgHeld.slice(-300), after: after && { lit: after.lit, down: after.down }, errs });
    // ── (v239-pre7; pre13: a block of its own) Remove on an add-on on the board: Add to program puts one on by mistake, Remove takes it off again ──
    const use = await e(() => spin2addons.useInProgram('74HC595')), use2 = await e(() => spin2addons.useInProgram('74HC595')); await e(() => spin2addons.openList()); await pg.waitForTimeout(700);
    const rm0 = await e(() => ({ text: spin2project.top.buf.text, row: [...document.querySelectorAll('#ao-list .ao-row')].map(r => r.innerText.replace(/\s+/g, ' ')).find(t => /^74HC595 /.test(t)) || null, btn: !!document.querySelector('#ao-list button[data-rm="74HC595"]'), btn2: !!document.querySelector('#ao-list button[data-rm="74HC595_2"]'), libBtns: document.querySelectorAll('#ao-list button[data-del]').length }));
    await e(() => document.querySelector('#ao-list button[data-rm="74HC595_2"]').click()); await pg.waitForTimeout(400);
    await e(() => document.querySelector('#ao-list button[data-rm="74HC595"]').click()); await pg.waitForTimeout(800);
    const rm1 = await e(() => ({ rmBtn: !!document.querySelector('#ao-list button[data-rm^="74HC595"]'), text: spin2project.top.buf.text, rows: [...document.querySelectorAll('#ao-list .ao-row')].map(r => r.innerText.replace(/\s+/g, ' ').slice(0, 12)), lib: spin2addons.list().map(a => a.name) }));
    await e(() => spin2addons.open('keypad4x4')); await pg.waitForTimeout(300);
    await e(() => document.querySelector('#ao-list button[data-rm="keypad4x4"]').click()); await pg.waitForTimeout(800);
    const rm2 = await e(() => ({ text: spin2project.top.buf.text, win: !!spin2addons.win('keypad4x4'), rm: document.querySelectorAll('#ao-list button[data-rm]').length, lib: spin2addons.list().map(a => a.name), none: spin2addons.removeInst('U7') }));
    check('add-ons, REMOVE ON AN ADD-ON ON THE BOARD (v239-pre7; pre13: each in a block of its own): Add to program puts an { addon 74HC595 } block with P? pins after the keypad\'s block, and a second one is { addon 74HC595 74HC595_2 }; its row says it has no pins yet; Remove takes that add-on\'s block out of the program and leaves the keypad\'s block and the person\'s library as they were; Remove on the last one leaves no block and closes its window; one that is not there is refused',
      use.name === '74HC595' && use2.name === '74HC595_2' && /\{ addon keypad4x4[^}]*\}\n\{ addon 74HC595\n  SER=P\?[^}]*\}\n\{ addon 74HC595 74HC595_2\n/.test(rm0.text) && rm0.btn && rm0.btn2 && /No pins yet/.test(rm0.row || '') && rm0.libBtns === 2 && !/addon 74HC595/.test(rm1.text) && /\{ addon keypad4x4\n/.test(rm1.text) && rm1.rows.some(t => /^keypad4x4/.test(t)) && !rm1.rmBtn && rm1.lib.length === 2
      && !/addon/.test(rm2.text) && /^CON _clkfreq/.test(rm2.text) && !rm2.win && rm2.rm === 0 && rm2.lib.length === 2 && rm2.none && rm2.none.error && !errs.length, { use, use2, rm0: { head: rm0.text.slice(0, 260), row: rm0.row, btn: rm0.btn, btn2: rm0.btn2 }, rm1: { rows: rm1.rows, head: rm1.text.slice(0, 200), lib: rm1.lib }, rm2: { head: rm2.text.slice(0, 120), win: rm2.win, rm: rm2.rm, none: rm2.none }, errs });
    // ── (v239-pre9) Text shows the add-on's code (the button did nothing: the editor refused a .addon.js name) ──
    await e(() => document.querySelector('#ao-list button[data-src="keypad4x4"]').click()); await pg.waitForTimeout(300);
    const tx = await e(() => { const w = document.getElementById('ao-text'); return w && { hidden: w.hidden, title: w.querySelector('.mon-title').textContent, same: w.querySelector('.ao-code').value === spin2addons.get('keypad4x4'), w: w.offsetWidth, tabs: spin2project.docs.map(d => d.name).filter(n => /addon/.test(n)).length }; });
    check('add-ons, Text (v239-pre9): the button on one of the person\'s add-ons opens a window with its code, whole, to read - no tab is made in the editor', tx && !tx.hidden && tx.title === 'keypad4x4' && tx.same && tx.w > 300 && tx.tabs === 0 && !errs.length, { tx, errs });
    // ── (v239-pre10) the file is NAME.addon.txt, and the buttons say what they do ──
    const names = await e(() => [...document.querySelectorAll('#ao-list .ao-row button[data-use], #ao-list .ao-row button[data-src], #ao-list .ao-row button[data-exp]')].slice(0, 3).map(b => b.textContent));
    const [dl] = await Promise.all([pg.waitForEvent('download', { timeout: 8000 }).catch(() => null), e(() => document.querySelector('#ao-list button[data-exp="keypad4x4"]').click())]);
    const dlName = dl ? dl.suggestedFilename() : null, dlText = dl ? fs.readFileSync(await dl.path(), 'utf8') : null;
    // (v240-pre4) THE QUESTION IS THE APP'S OWN, IN THE PAGE: a browser dialog is refused unseen in the claude.ai pane (Chip, 7 Dec 2026: "I added them both, but no view") - here every browser dialog is dismissed, as there, and counted
    const pickIn = []; let browserDialogs = 0; pg.on('dialog', d => { browserDialogs++; d.dismiss().catch(() => {}); });
    const pickAddon = async answer => { const [fc] = await Promise.all([pg.waitForEvent('filechooser', { timeout: 8000 }).catch(() => null), e(() => document.querySelector('#ao-list button[data-imp]').click())]);
      const inDoc = await e(() => !!document.querySelector('input.bench-pick[type=file]'));      // (v256-pre2: in the page while its dialog is open - Safari collects one that is not)
      if (fc) await fc.setFiles(path.join(__dirname, 'addons', 'NCV7724B.addon.txt'));
      await pg.waitForSelector('.ui-ask', { timeout: 8000 }).catch(() => {}); pickIn.push(inDoc, await e(() => document.querySelectorAll('input.bench-pick').length));
      const q = await e(() => { const b = document.querySelector('.ui-ask'); return b && { title: b.querySelector('.ui-ask-title').textContent, text: (b.querySelector('.ui-ask-text') || {}).textContent, btns: [...b.querySelectorAll('button')].map(x => x.textContent) }; });
      await e(lab => { const b = [...document.querySelectorAll('.ui-ask button')].find(x => x.textContent === lab); if (b) b.click(); }, answer); await pg.waitForTimeout(300);
      return q; };
    const askNo = await pickAddon('Cancel'), afterNo = await e(() => ({ there: spin2addons.list().some(a => a.name === 'NCV7724B'), box: !!document.querySelector('.ui-ask') }));
    const askYes = await pickAddon('Add it');
    await pg.waitForFunction(() => spin2addons.list().some(a => a.name === 'NCV7724B'), null, { timeout: 8000 }).catch(() => {});
    const imp = await e(() => { const a = spin2addons.list().find(x => x.name === 'NCV7724B'); return a && { pins: a.pins.length, win: a.window }; });
    check('add-ons, THE FILE IS NAME.addon.txt (v239-pre10): the buttons on a person\'s add-on read Add to program, View / edit code, Export…; Export… writes keypad4x4.addon.txt with the add-on\'s text whole; Add from a file… takes a NAME.addon.txt (the NCV7724B, after its "this is code" question) into the person\'s add-ons under its own name',
      names.join('|') === 'Add to program|View / edit code|Export…' && dlName === 'keypad4x4.addon.txt' && dlText === KP && imp && imp.pins === 15 && imp.win && !errs.length, { names, dlName, same: dlText === KP, imp, errs });
    check('add-ons, ITS QUESTIONS ARE THE APP\'S OWN (v240-pre4): "Add from a file…" - its file input in the page while the dialog is open and gone after (v256-pre2: Safari collects one that is not in the page, and then nothing is asked or added: Kaio) - asks in a box drawn in the page - "Add “NCV7724B” to your add-ons?", that an add-on is code, Add it / Cancel - and never with the browser\'s confirm(), which the claude.ai pane refuses unseen (every browser dialog is dismissed here, and none came); Cancel adds nothing and says so, Add it adds it',
      pickIn.join() === 'true,0,true,0' && askNo && /Add “NCV7724B” to your add-ons\?/.test(askNo.title) && /An add-on is code/.test(askNo.text || '') && askNo.btns.join('|') === 'Add it|Cancel' && afterNo && !afterNo.there && !afterNo.box && askYes && imp && browserDialogs === 0 && !errs.length, { pickIn, askNo, afterNo, askYes, imp, browserDialogs, errs });
    // ── (v239-pre11) the person changes an add-on's code in its window: Check and keep ──
    await e(() => spin2addons.showText('keypad4x4')); await pg.waitForTimeout(200);
    const ed0 = await e(() => ({ keep: document.querySelector('#ao-text .ao-keep').disabled, edited: document.querySelector('#ao-text .ao-edited').hidden }));
    const setCode = f => e(f => { const c = document.querySelector('#ao-text .ao-code'); c.value = new Function('t', 'return ' + f)(c.value); c.dispatchEvent(new Event('input', { bubbles: true })); }, f);
    await setCode("t.replace('return cols(s);', 'return colz(s);')");                           // (a slip: edge() now throws)
    const ed1 = await e(() => ({ keep: document.querySelector('#ao-text .ao-keep').disabled, edited: document.querySelector('#ao-text .ao-edited').hidden }));
    const bad = await e(() => spin2addons.textKeep()), badSaid = await e(() => document.querySelector('#ao-text .ao-chk').innerText), stillOld = await e(k => spin2addons.get('keypad4x4') === k, KP);
    await setCode("t.replace('return colz(s);', 'return cols(s);').replace(\"default: '123A456B789C*0#D'\", \"default: '789/456*123-0.=+'\")");
    await e(() => document.querySelector('#ao-text .ao-keep').click());
    await pg.waitForFunction(() => /Kept/.test(document.querySelector('#ao-text .ao-chk').innerText), null, { timeout: 25000 }).catch(() => {});
    const good = await e(() => ({ said: document.querySelector('#ao-text .ao-chk').innerText, has: /789\/456\*123-0\.=\+'/.test(spin2addons.get('keypad4x4').split('settings:')[1].slice(0, 80)), prev: spin2addons.list().find(a => a.name === 'keypad4x4').previous, edited: document.querySelector('#ao-text .ao-edited').hidden, keep: document.querySelector('#ao-text .ao-keep').disabled }));
    await setCode("t.replace(\"name: 'keypad4x4'\", \"name: 'otherpad'\")"); const ren = await e(() => spin2addons.textKeep());
    await e(() => document.querySelector('#ao-text .ao-revert').click());
    await e(() => spin2addons.undo('keypad4x4')); await pg.waitForTimeout(300);
    const back = await e(k => ({ lib: spin2addons.get('keypad4x4') === k, box: document.querySelector('#ao-text .ao-code').value === k, names: spin2addons.list().map(a => a.name).join() }), KP);
    check('add-ons, THE PERSON CHANGES THE CODE (v239-pre11): the code window is a box to type in - Check and keep is off until something is typed; a slip that makes edge() throw is NOT kept and the window says why (the add-on as it was stays); a good change is checked and kept, the one before there for Put back; a changed about.name is refused; Put back brings the first one back and the open window shows it',
      ed0.keep && ed0.edited && !ed1.keep && !ed1.edited && bad && !bad.kept && /Not kept/.test(badSaid) && /colz/.test(badSaid) && stillOld && /Kept/.test(good.said) && good.has && good.prev && good.edited && good.keep
      && ren && !ren.kept && /about\.name/.test((ren.problems || []).join()) && back.lib && back.box && !/otherpad/.test(back.names) && !errs.length, { ed0, ed1, bad, badSaid, stillOld, good, ren, back, errs });
    // ── (v239-pre12) the code window's Go to… list: the labelled parts ──
    await e(() => spin2addons.showText('NCV7724B')); await pg.waitForTimeout(300);
    const jl = await e(() => [...document.querySelectorAll('#ao-text .ao-jump option')].map(o => o.textContent.trim()));
    await pg.selectOption('#ao-text .ao-jump', { label: 'SETTINGS' }); await pg.waitForTimeout(200);
    const jg = await e(() => { const c = document.querySelector('#ao-text .ao-code'); return { here: c.value.slice(c.selectionStart, c.selectionStart + 40).trim(), top: c.scrollTop, focus: document.activeElement === c, sel: document.querySelector('#ao-text .ao-jump').value, dirty: !document.querySelector('#ao-text .ao-edited').hidden }; });
    check('add-ons, GO TO A PART (v239-pre12): the code window lists the add-on\'s labelled parts (the NCV7724B: what it is, pins, settings ... its window\'s setup face and live face); choosing SETTINGS puts the cursor on that label and brings it to the top of the box, and changes nothing',
      jl[0] === 'Go to…' && jl.includes('PINS') && jl.includes('POWER-ON STATE') && jl.some(x => /^WINDOW:.*LIVE FACE/.test(x)) && jl.some(x => /^BEHAVIOUR: which switches/.test(x)) && jg.here.startsWith('// == SETTINGS ==') && jg.top > 200 && jg.focus && jg.sel === '' && !jg.dirty && !errs.length, { jl, jg, errs });
    // ── (v239-pre14) a P1 program's add-on in the page: its window, live, and a click in it ──
    await e(() => PropellerBench.tool('live_p2', { action: 'stop' })).catch(() => {});
    await e(s => PropellerBench.tool('addon', { action: 'put', source: s }), ONESHOT_T);
    await e(s => PropellerBench.open('sr_p1.spin', s, { top: true, replace: true }), P1_SR);
    const p1tp = await e(() => PropellerBench.tool('test_program', { clocks: 12000000 }));
    await e(() => PropellerBench.tool('live_p2', { action: 'start' }));
    await pg.waitForFunction(() => { const v = spin2addons.view(); return v && v.chip === 'p1' && v.list && v.list[0] && v.list[0].view && v.list[0].view.outputs === 0xA5; }, null, { timeout: 30000 }).catch(() => {});
    await pg.waitForFunction(() => { const w = spin2addons.win('74HC595'); return w && !w.hidden && w.querySelector('iframe'); }, null, { timeout: 20000 }).catch(() => {});
    await pg.waitForTimeout(700);
    const P1F = () => pg.frames().find(f => f !== pg.mainFrame() && !f.isDetached() && f.parentFrame() === pg.mainFrame()), p1f = P1F();
    const p1a = await e(() => { const v = spin2addons.view(), w = spin2addons.win('74HC595'); return { chip: v && v.chip, names: v && v.list.map(a => a.name), out: v && v.list[0].view.outputs, state: w && w.querySelector('.ao-state').textContent, err: w && w.querySelector('.ao-err').hidden, two: !!spin2addons.win('oneshot'), status: document.getElementById('status') ? document.getElementById('status').textContent : '' }; });
    const p1face = p1f ? await p1f.evaluate(() => ({ mode: document.getElementById('clr').style.display === 'none' ? 'SETUP' : 'LIVE', lit: document.querySelectorAll('.led.on').length })) : null;
    if (p1f) await p1f.click('#clr');
    await pg.waitForFunction(() => { const v = spin2addons.view(); return v && v.list[0].view.outputs === 0; }, null, { timeout: 8000 }).catch(() => {});
    const p1b = await e(() => spin2addons.view().list[0].view.outputs), p1rd = await e(() => PropellerBench.tool('addon', { action: 'read', name: 'oneshot' }));
    await e(() => PropellerBench.tool('live_p2', { action: 'stop' })).catch(() => {});
    check('add-ons ON THE VIRTUAL P1, in the page (v239-pre14): a .spin program\'s { addon } blocks are put on the Virtual P1 at Run with no word of their being ignored - each add-on\'s window opens live (the 74HC595\'s lamps: $A5, four lit), a click on its Clear reaches the model in the P1\'s thread, an AI reads the one-shot by name; test_program on the open .spin file has them too',
      p1tp.compiled && p1tp.addons && p1tp.addons.length === 2 && p1tp.addons[0].view.outputs === 0xA5 && p1a.chip === 'p1' && p1a.names.join() === '74HC595,oneshot' && p1a.out === 0xA5 && p1a.state === 'live' && p1a.err && p1a.two && !/ignored|P2 only/i.test(p1a.status) && p1face && p1face.mode === 'LIVE' && p1face.lit === 4 && p1b === 0
      && p1rd.addons && p1rd.addons[0].name === 'oneshot' && p1rd.addons[0].view.n === 1 && !errs.length, { p1tp: { c: p1tp.compiled, e: p1tp.error, a: p1tp.addons && p1tp.addons.map(a => a.name), note: p1tp.note }, p1a, p1face, p1b, p1rd, errs });
    // ── (v239-pre15) nodes in the page: the NCV7724B's window shows each output's node, volts and milliamps from the breadboard's solver ──
    await e(() => PropellerBench.tool('live_p2', { action: 'stop' })).catch(() => {});
    await e(s => PropellerBench.open('ncv.spin2', s, { top: true, replace: true }), fs.readFileSync(path.join(__dirname, 'addons', 'NCV7724B_demo.spin2'), 'utf8'));
    await e(() => spin2addons.open('NCV7724B')); await pg.waitForFunction(() => { const d = spin2addons.data('NCV7724B'); return d && d.mode === 'setup' && d.nodes && d.nodes.OUT1; }, null, { timeout: 15000 }).catch(() => {});
    const ns = await e(() => { const d = spin2addons.data('NCV7724B'); return d && { mode: d.mode, n1: d.nodes.OUT1, n8: d.nodes.OUT8, sets: Object.keys(d.settings).join(), foot: spin2addons.win('NCV7724B').querySelector('.ao-foot').textContent }; });
    await e(() => spin2addons.openList()); await pg.waitForTimeout(500);
    const nrow = await e(() => [...document.querySelectorAll('#ao-list .ao-row')].map(r => r.innerText.replace(/\s+/g, ' ')).find(t => /^NCV7724B NCV7724B/.test(t)) || '');
    await e(() => PropellerBench.tool('live_p2', { action: 'start' }));
    await pg.waitForFunction(() => { const d = spin2addons.data('NCV7724B'); return d && d.mode === 'live' && d.nodes && Object.values(d.nodes).some(x => x.volts > 20); }, null, { timeout: 40000 }).catch(() => {});
    const nl = await e(() => { const d = spin2addons.data('NCV7724B'), on = d && Object.entries(d.nodes).filter(([, x]) => x.puts); return d && { mode: d.mode, on: on.map(([n, x]) => [n, x.node, +x.volts.toFixed(2), Math.round(x.amps * 1000)]), err: d.error, bb: (spin2addons.view().list[0].warning || '') }; });
    const nf = (() => { const f = pg.frames().find(f => f !== pg.mainFrame() && !f.isDetached() && f.parentFrame() === pg.mainFrame()); return f ? f.evaluate(() => document.getElementById('g').textContent.replace(/\s+/g, ' ')) : null; })(), ntext = await nf;
    const use3 = await e(() => { const t0 = spin2project.top.buf.text; const r = spin2addons.useInProgram('NCV7724B'); return r && r.block; });
    await e(() => PropellerBench.tool('live_p2', { action: 'stop' })).catch(() => {});
    check('add-ons, NODES IN THE PAGE (v239-pre15): before a run the NCV7724B\'s window has its outputs\' nodes by name (OUT1 on m1 ... OUT8 on m8; they are not settings) and its row in the Add-ons list names them; running, the window is given each node\'s volts and amps from the breadboard - the load being driven near 23.7 V and 0.3 V, +390 mA and -390 mA - and draws them; Add to program writes a node\'s place as NAME=? (a pin\'s as NAME=P?)',
      ns && ns.mode === 'setup' && ns.n1 && ns.n1.node === 'm1' && ns.n8.node === 'm8' && ns.sets === 'vs,temp' && /OUT1 m1/.test(ns.foot) && /CSB P8/.test(ns.foot) && /OUT8 m8/.test(nrow) && /CSB P8/.test(nrow)
      && nl && nl.mode === 'live' && !nl.err && nl.on.length === 2 && nl.on.some(x => Math.abs(x[2] - 23.69) < 0.05 && Math.abs(x[3] - 390) <= 1) && nl.on.some(x => Math.abs(x[2] - 0.31) < 0.05 && Math.abs(x[3] + 390) <= 1) && /23\.7 V/.test(ntext || '') && /\+390 mA/.test(ntext || '') && /m1/.test(ntext || '')
      && /OUT1=\? /.test(use3 || '') && /CSB=P\? /.test(use3 || '') && !errs.length, { ns, nrow: nrow.slice(0, 200), nl, ntext: (ntext || '').slice(0, 200), use3: (use3 || '').slice(0, 160), errs });
    // ── (v239-pre16) the leds add-on in the page: its window draws the string, in setup (the shape) and live (the colours) ──
    await e(() => PropellerBench.tool('live_p2', { action: 'stop' })).catch(() => {});
    const lput = await e(s => PropellerBench.tool('addon', { action: 'put', source: s }), fs.readFileSync(path.join(__dirname, 'addons', 'leds.addon.txt'), 'utf8'));
    await e(s => PropellerBench.open('leds_ao.spin2', s, { top: true, replace: true }), fs.readFileSync(path.join(__dirname, 'addons', 'leds_demo.spin2'), 'utf8'));
    await e(() => spin2addons.open()); await pg.waitForFunction(() => { const d = spin2addons.data('B'); return d && d.mode === 'setup' && d.view && d.view.n === 64; }, null, { timeout: 15000 }).catch(() => {});
    const ls = await e(() => { const a = spin2addons.data('A'), b = spin2addons.data('B'); return a && b && { a: [a.mode, a.view.n, a.settings.text, a.pins.DIN], b: [b.mode, b.view.n, b.view.w, b.view.h] }; });
    await e(() => PropellerBench.tool('live_p2', { action: 'start' }));
    await pg.waitForFunction(() => { const d = spin2addons.data('B'); return d && d.mode === 'live' && d.view.frames >= 3; }, null, { timeout: 40000 }).catch(() => {});
    await pg.waitForTimeout(500);
    const ll = await e(() => { const b = spin2addons.data('B'), w = spin2addons.win('B'), f = w.querySelector('iframe'); return b && { mode: b.mode, frames: b.view.frames, lit: b.view.colors.filter(c => c).length, t0: b.view.t0us, err: b.error, werr: w.querySelector('.ao-err').textContent, fw: f && f.offsetWidth, fh: f && f.offsetHeight }; });
    const lpix = await (async () => { const f = pg.frames().filter(f => f !== pg.mainFrame() && !f.isDetached()); for (const x of f) { const r = await x.evaluate(() => { const c = document.getElementById('c'); if (!c || !/64 LEDs/.test(document.getElementById('st').textContent)) return null; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let bright = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 150 && d[i + 1] > 60) bright++; return { w: c.width, h: c.height, bright, st: document.getElementById('st').textContent.slice(0, 60) }; }).catch(() => null); if (r) return r; } return null; })();
    await e(() => PropellerBench.tool('live_p2', { action: 'stop' })).catch(() => {});
    check('add-ons, THE LEDS ADD-ON IN THE PAGE (v239-pre16): with no run its two windows show each string\'s shape from its block (a ring of 12 and a line of 8: 20 LEDs on P0; an 8x8 matrix: 64); running, the matrix\'s window is live - frames counted, every LED lit dim blue and the dot bright, drawn on its canvas, the 0\'s high time measured 0.4 us - with no page error',
      lput.ok && lput.kept && ls && ls.a[0] === 'setup' && ls.a[1] === 20 && ls.a[2] === 'ring 12, line 8' && ls.a[3] === 'P0' && ls.b[1] === 64 && ls.b[2] === 8 && ls.b[3] === 8
      && ll && ll.mode === 'live' && ll.frames >= 3 && ll.lit === 64 && ll.t0[0] === 0.4 && !ll.err && !ll.werr && ll.fw >= 200 && lpix && lpix.bright > 20 && !errs.length, { lput: lput.problems || lput.warnings, ls, ll, lpix, errs });
    // ── (v239-pre17) the add-ons in the Tools list, the old { leds } block made over, the string's shape designed in its window ──
    const ev = (fn, arg) => pg.evaluate(fn, arg);
    const NEW17 = '{ addon leds Dancer\n  DIN=P0\n  ring 12 ccw @0,0.5\n  ring 12 ccw @6.5,0.5\n  matrix 8x8 @3,8.5\n  arc 11 180 left @13,11\n}\n';
    await ev(s => PropellerBench.open('dancer.spin', s, { top: true, replace: true }), NEW17 + fs.readFileSync(path.join(__dirname, 'addons', 'leds_demo.spin'), 'utf8').replace(/^\{ addon leds A[\s\S]*?\}\n\{ addon leds B[\s\S]*?\}\n/, ''));
    await pg.waitForFunction(() => document.getElementById('vp2-addons').dataset.n === '1', null, { timeout: 6000 }).catch(() => {});
    const t0 = await ev(() => { const b = document.getElementById('vp2-addons'); return { n: b.dataset.n, text: b.textContent.trim(), shown: getComputedStyle(b, '::after').content, strip: !!document.getElementById('vp2-ao-btns'), built: ['vp2-leds', 'vp2-ledcfg', 'vp2-led-pop'].map(id => !!document.getElementById(id)), conv: !!document.querySelector('[data-ao-conv]') }; });
    await ev(() => PropellerBench.open('none.spin', 'PUB main\n  repeat\n', { top: true, replace: true })); await pg.waitForFunction(() => document.getElementById('vp2-addons').dataset.n === undefined, null, { timeout: 6000 }).catch(() => {});
    const t1 = await ev(() => ({ n: document.getElementById('vp2-addons').dataset.n }));
    await ev(() => { const P = spin2project; const f = P.files ? P.files.find(x => x.name === 'dancer.spin') : null; if (f && P.setTop) P.setTop(f); });
    await ev(s => PropellerBench.open('dancer.spin', s, { top: true, replace: true }), NEW17 + fs.readFileSync(path.join(__dirname, 'addons', 'leds_demo.spin'), 'utf8').replace(/^\{ addon leds A[\s\S]*?\}\n\{ addon leds B[\s\S]*?\}\n/, ''));
    await pg.waitForFunction(() => document.getElementById('vp2-addons').dataset.n === '1', null, { timeout: 6000 }).catch(() => {});
    await ev(() => spin2addons.open('Dancer'));
    await pg.waitForFunction(() => { const d = spin2addons.data('Dancer'); return d && d.mode === 'setup' && d.view && d.view.n === 99; }, null, { timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(600);
    const fr17 = pg.frames().find(f => f !== pg.mainFrame() && !f.isDetached() && f.parentFrame() === pg.mainFrame() && f.url() !== 'about:blank' || false) || pg.frames().filter(f => f !== pg.mainFrame() && !f.isDetached()).pop();
    const box17 = await ev(() => { const f = spin2addons.win('Dancer').querySelector('iframe').getBoundingClientRect(); return { x: f.left, y: f.top }; });
    const g17 = await fr17.evaluate(() => { const r = document.querySelector('.box[data-seg="2"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, pitch: geo.pitch,
      rows: document.querySelectorAll('#list .lr').length, wire: !!document.querySelector('#pic path'), din: [...document.querySelectorAll('#pic text')].some(t => t.textContent === 'DIN'), nums: [...document.querySelectorAll('#pic text')].filter(t => /^\d+$/.test(t.textContent)).length, leds: document.querySelectorAll('#pic .led').length,
      cw: [...document.querySelectorAll('#list .lr')].map(r => { const c = r.querySelector('[data-f="ccw"]'); return c ? c.value : '-'; }).join('') }; });
    const sx = box17.x + g17.x, sy = box17.y + g17.y;
    await pg.mouse.move(sx, sy); await pg.mouse.down(); await pg.mouse.move(sx + 4 * g17.pitch, sy + 1 * g17.pitch, { steps: 5 }); await pg.mouse.up(); await pg.waitForTimeout(1500);
    const dragged = await ev(() => spin2project.top.buf.text.split('\n').slice(0, 7));
    // the wheel over a field, no click first: ring 1's cw becomes ccw... it is ccw already - back to cw, at once in the picture, and in the block when the wheel rests
    const wsel = await fr17.evaluate(() => { const r = document.querySelector('#list .lr[data-i="0"] [data-f="ccw"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, led1: document.querySelectorAll('#pic .led')[1].getAttribute('cx') }; });
    await pg.mouse.move(box17.x + wsel.x, box17.y + wsel.y); await pg.mouse.wheel(0, -120);
    const wheelNow = await fr17.evaluate(() => ({ v: document.querySelector('#list .lr[data-i="0"] [data-f="ccw"]').value, led1: document.querySelectorAll('#pic .led')[1].getAttribute('cx') }));
    const wn = await fr17.evaluate(() => { const r = document.querySelector('#list .lr[data-i="0"] [data-f="n"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await pg.mouse.move(box17.x + wn.x, box17.y + wn.y); await pg.mouse.wheel(0, -120); await pg.mouse.wheel(0, -120); await pg.mouse.wheel(0, -120);
    const wheelN = await fr17.evaluate(() => ({ v: document.querySelector('#list .lr[data-i="0"] [data-f="n"]').value, leds: document.querySelectorAll('#pic .led').length }));
    await pg.waitForFunction(() => { const d = spin2addons.data('Dancer'); return d && d.view && d.view.n === 102; }, null, { timeout: 8000 }).catch(() => {});
    const wheeled = await ev(() => ({ l: spin2project.top.buf.text.split('\n')[2].trim(), n: spin2addons.data('Dancer').view.n }));
    await fr17.click('#add button[data-k="ring"]');                    // a ring AFTER an arc: what the first designer build refused
    await pg.waitForFunction(() => { const d = spin2addons.data('Dancer'); return d && d.view && d.view.n === 114; }, null, { timeout: 8000 }).catch(() => {});
    const added = await ev(() => { const d = spin2addons.data('Dancer'); return { n: d.view.n, segs: d.view.segs.length, errs: d.view.errs, blk: spin2project.top.buf.text.split('\n').slice(0, 8) }; });
    // (pre19) the pins, picked in the window: DIN from P0 to P5 and back
    const pins19 = await ev(async () => { const w = spin2addons.win('Dancer'), bar = w.querySelector('.ao-pins'), sel = bar.querySelector('select[data-pin="DIN"]'); const o = { shown: !bar.hidden && bar.offsetParent !== null, was: sel && sel.value, opts: sel && sel.options.length };
      sel.value = 'P5'; sel.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(r => setTimeout(r, 1500)); o.line = spin2project.top.buf.text.split('\n')[1].trim(); o.pin = spin2addons.data('Dancer').pins.DIN;
      const s2 = w.querySelector('.ao-pins select[data-pin="DIN"]'); o.now = s2.value; s2.value = 'P0'; s2.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(r => setTimeout(r, 1500)); o.back = spin2project.top.buf.text.split('\n')[1].trim();
      const lw = document.querySelector('.ao-listwin'); o.btn = lw && !lw.hidden ? [...lw.querySelectorAll('button[data-open]')].map(b => b.textContent) : null; return o; });
    check('add-ons, the pins picked in the window (v239-pre19; Chip: "In the LEDs configure window, there\'s no way to select the I/O pin. I had to edit the text in the editor"): in setup every add-on\'s window has a row of its pins above its own page - DIN, a list of the Virtual P1\'s 32 pins, showing P0; P5 chosen is DIN=P5 in the block and what the window is then told; back to P0 the same',
      pins19.shown && pins19.was === 'P0' && pins19.opts === 33      /* (P0..P31 and, v242, "a node") */ && pins19.line === 'DIN=P5' && pins19.pin === 'P5' && pins19.now === 'P5' && pins19.back === 'DIN=P0', pins19);
    await ev(() => PropellerBench.tool('live_p2', { action: 'start' }));
    await pg.waitForFunction(() => { const d = spin2addons.data('Dancer'); return d && d.mode === 'live' && d.view.frames >= 3; }, null, { timeout: 30000 }).catch(() => {});
    const live17 = await ev(() => { const d = spin2addons.data('Dancer'); return { mode: d.mode, frames: d.view.frames, n: d.view.n, wins: [...document.querySelectorAll('.sc-win:not([hidden]) .mon-title')].map(x => x.textContent) }; });
    await ev(() => PropellerBench.tool('live_p2', { action: 'stop' }));
    check('add-ons in the Tools list (v239-pre25; Chip: "I\'m a little hesitant to have a size-changing list under virtual tools"): ONE entry, Add-ons… - its own text unchanged, with "(1)" after it while the program has an add-on and nothing after it for a program with none; no strip of buttons by the add-ons\' names, no "{ leds } → add-on", no built-in LEDs… button or popover in the page',
      t0.n === '1' && t0.text === 'Add-ons…' && /\(/.test(t0.shown) && /1/.test(t0.shown) && !t0.strip && !t0.conv && t0.built.every(x => !x) && t1.n === undefined, { t0, t1 });
    check('add-ons, a setup that is more than settings (Bench.text; Chip: "This designer lacks the CW, CCW, instantaneous scroll bar effects, and the wiring"): the leds add-on\'s setup face is the whole designer - a row a segment with its fields (cw / ccw on every ring and arc), the string drawn with its data wire, DIN and the LEDs\' numbers; the matrix dragged 4 right and 1 down is written into the block as its @x,y, the other lines as they were',
      g17.rows === 4 && g17.wire && g17.din && g17.nums >= 15 && g17.leds === 99 && g17.cw === '11-0' && dragged[4].trim() === 'matrix 8x8 @7,9.5' && dragged[2].trim() === 'ring 12 ccw @0,0.5' && dragged[5].trim() === 'arc 11 180 left @13,11', { g17, dragged });
    check('add-ons, the designer\'s wheel: over a field with no click first it changes it AT ONCE in the picture (ccw to cw: LED 1 goes to the other side of LED 0; three notches up on its count: 12 to 15 LEDs drawn) and the block has it when the wheel rests (ring 15 @0,0.5 - cw is not written); "+ ring" after an arc adds a line and 12 LEDs with no error; Run and the same window is live, showing the frames - and there is no LEDs window of the old kind',
      wheelNow.v === '0' && wheelNow.led1 !== wsel.led1 && wheelN.v === '15' && wheelN.leds === 102 && wheeled.l === 'ring 15 @0,0.5' && wheeled.n === 102 && added.n === 114 && added.segs === 5 && !added.errs.length && /^ring 12$/.test(added.blk[6].trim()) && added.blk[7] === '}'
      && live17.mode === 'live' && live17.frames >= 3 && live17.n === 114 && live17.wins.includes('Dancer') && !live17.wins.some(w => /^LEDs/.test(w)) && !errs.length, { wsel, wheelNow, wheelN, wheeled, added, live17, errs });
    // ── (v239-pre21) the motor in the page: the built-in off, the Board motors offered as blocks, the add-on's window ──
    await ev(s => PropellerBench.tool('addon', { action: 'put', source: s }), fs.readFileSync(path.join(__dirname, 'addons', 'motor.addon.txt'), 'utf8'));
    await ev(s => PropellerBench.open('m.spin2', s, { top: true, replace: true }), fs.readFileSync(path.join(__dirname, 'addons', 'motor_demo.spin2'), 'utf8').replace('{ addon motor M\n', '{ addon motor M1\n'));
    await pg.waitForFunction(() => spin2addons.current().some(a => a.name === 'M1'), null, { timeout: 6000 }).catch(() => {});
    const m0 = await ev(() => ({ btns: [], built: ['vp2-motor', 'vp2-motorcfg', 'vp2-motor-pop', 'ldd', 'vp2-ao-btns'].map(id => !!document.getElementById(id)), tools: [...document.querySelectorAll('#vp2-tools button')].filter(b => b.offsetParent).map(b => b.textContent.trim()) }));
    await ev(() => spin2addons.open('M1'));
    await pg.waitForFunction(() => { const d = spin2addons.data('M1'); return d && d.mode === 'setup' && d.view; }, null, { timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(500);
    const m2 = await ev(() => { const w = spin2addons.win('M1'), d = spin2addons.data('M1'); return { pins: [...w.querySelectorAll('.ao-pins select')].map(s => s.dataset.pin + '=' + (s.value || '-')).join(' '), sensor: d.view.sensor, en: d.view.EN.join('') }; });
    await ev(() => PropellerBench.tool('live_p2', { action: 'start' }));
    await pg.waitForFunction(() => { const d = spin2addons.data('M1'); return d && d.mode === 'live' && d.view.reads > 30 && Math.abs(d.view.rpm) > 30; }, null, { timeout: 60000 }).catch(() => {});
    const m3 = await ev(() => { const d = spin2addons.data('M1'); return { mode: d.mode, rpm: d.view.rpm, reads: d.view.reads, trace: d.view.plot.ms.length, step: d.view.step, wins: [...document.querySelectorAll('.sc-win:not([hidden]) .mon-title')].map(x => x.textContent) }; });
    await ev(() => PropellerBench.tool('live_p2', { action: 'stop' }));
    check('add-ons, the motor in the page (v239-pre24; Chip: "Let\'s remove all the stuff in the Virtual tools that are now addons"): the page has no Motor… or LEDs… button, popover or layout designer at all - the Tools list\'s "on the pins" is Add-ons…, Breadboard…, Scope… whatever the program has; the motor\'s window, opened as Configure does, - its ten pins in the row to pick (the enables unwired: tied high, EN 111), the sensor on; Run and it is live: the rotor turning, the sensor read, the plots filling',
      m0.built.every(x => !x) && !m0.tools.some(b => /^(Motor|LEDs|M1)/.test(b)) && m0.tools.includes('Add-ons…')
      && /^IN_A=P0 IN_B=P1 IN_C=P2 EN_A=- EN_B=- EN_C=- EN=- SLEEP=- SCL=P4 SDA=P5$/.test(m2.pins) && m2.sensor === true && m2.en === '111' && m3.mode === 'live' && Math.abs(m3.rpm) > 30 && m3.reads > 30 && m3.trace > 10 && m3.wins.includes('M1') && !m3.wins.some(w => /^Motor/.test(w)) && !errs.length, { m0, m2, m3, errs });
    // ── (v239-pre22) Add to program while the simulator runs; an optional pin wired and unwired in the pin row ──
    await ev(() => PropellerBench.tool('live_p2', { action: 'start' })); await pg.waitForFunction(() => spin2addons.live(), null, { timeout: 30000 }).catch(() => {});
    const add22 = await ev(async () => { spin2addons.openList(); await new Promise(r => setTimeout(r, 400)); const lw = document.querySelector('.ao-listwin');
      const rows = () => [...lw.querySelectorAll('.ao-list .ao-row')].filter(r => r.querySelector('button[data-rm], button[data-open]')).map(r => ({ name: r.querySelector('b').textContent, note: (r.querySelector('.ao-bad') || {}).textContent || '', btns: [...r.querySelectorAll('button')].map(b => b.textContent) }));
      const before = rows(); lw.querySelector('button[data-use="motor"]').click(); await new Promise(r => setTimeout(r, 900)); const after = rows();
      return { before: before.map(r => r.name), after, blk: spin2project.top.buf.text.split('\n').filter(l => /^\{ addon motor|IN_A=/.test(l)).slice(-2) }; });
    await ev(() => PropellerBench.tool('live_p2', { action: 'stop' })); await pg.waitForTimeout(1200);
    const pin22 = await ev(async () => { const done = spin2addons.open('motor'); await new Promise(r => setTimeout(r, 1500)); const w = spin2addons.win('motor'); if (!w) return { done };
      const set = async (n, v) => { const s = w.querySelector('.ao-pins select[data-pin="' + n + '"]'); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); await new Promise(r => setTimeout(r, 1200)); };
      const line = () => { const L = spin2project.top.buf.text.split('\n'), i = L.findIndex(l => /^\{ addon motor$/.test(l)); return L.slice(i + 1, L.indexOf('}', i)).join(' | ').trim(); };
      const o = { opts: [...w.querySelectorAll('.ao-pins select')].map(s => s.dataset.pin + (s.options[0].value === '' ? '?' : '')).join(' ') };
      await set('EN', 'P12'); o.wired = line(); o.en0 = spin2addons.data('motor').view.EN.join(''); await set('EN', ''); o.unwired = line(); o.en1 = spin2addons.data('motor').view.EN.join(''); return o; });
    // ── (v242) the pin row puts a LOGIC pin on a node: "a node…" in its list, then a name box; emptied, the list is back ──
    const pin242 = await ev(async () => { const w = spin2addons.win('motor'); if (!w) return {};
      const line = () => { const L = spin2project.top.buf.text.split('\n'), i = L.findIndex(l => /^\{ addon motor$/.test(l)); return L.slice(i + 1, L.indexOf('}', i)).join(' | ').trim(); };
      const wait = ms => new Promise(r => setTimeout(r, ms)), o = {}, sel = w.querySelector('.ao-pins select[data-pin="EN"]'); o.last = sel.options[sel.options.length - 1].textContent;
      sel.value = '~'; sel.dispatchEvent(new Event('change', { bubbles: true })); await wait(100);
      let box = w.querySelector('.ao-pins input[data-node="EN"]'); o.box = !!box && !w.querySelector('.ao-pins select[data-pin="EN"]'); if (!box) return o;
      box.value = 'en_far'; box.dispatchEvent(new Event('change', { bubbles: true })); await wait(1300); o.onNode = line();
      box = w.querySelector('.ao-pins input[data-node="EN"]'); o.shown = box && box.value; o.foot = w.querySelector('.ao-foot').textContent; if (!box) return o;
      box.value = ''; box.dispatchEvent(new Event('change', { bubbles: true })); await wait(1300); o.off = line(); o.listBack = !!w.querySelector('.ao-pins select[data-pin="EN"]') && !w.querySelector('.ao-pins input[data-node="EN"]'); return o; });
    check('add-ons, the pin row puts a logic pin on a NODE (v242; Chip: "Yep, we need that to work"): each pin\'s list ends with "a node…" - chosen, the list becomes a name box; a name typed there is PIN=name in the block (EN=en_far), the window shows it so and its foot names the node; the box emptied takes the pin out of the block and the list of chip pins is back',
      pin242.last === 'a node…' && pin242.box === true && /EN=en_far/.test(pin242.onNode || '') && pin242.shown === 'en_far' && /EN en_far/.test(pin242.foot || '') && !/EN=/.test(pin242.off || 'EN=') && pin242.listBack === true, pin242);
    check('add-ons, Add to program while the simulator runs (v239-pre22; Chip: "I pressed Add to Program and the source code gets modified, but a new box does not appear in this window"): the new add-on is listed at once under On the board - as in the program, there from the next Run, with Remove - and its block has only the pins that must be wired (IN_A=P? IN_B=P? IN_C=P?: the optional ones are left out); stopped, its window\'s pin row offers "–" on every pin still unset and on each optional one: EN picked is EN=P12 in the block and the driver off until it is driven (EN 000), "–" takes it out again (EN 111)',
      !add22.before.includes('motor') && add22.after.some(r => r.name === 'motor' && /next Run/.test(r.note) && r.btns.join() === 'Remove') && add22.blk[0] === '{ addon motor' && add22.blk[1].trim() === 'IN_A=P? IN_B=P? IN_C=P?'
      && pin22.opts === 'IN_A? IN_B? IN_C? EN_A? EN_B? EN_C? EN? SLEEP? SCL? SDA?' && /EN=P12/.test(pin22.wired) && pin22.en0 === '000' && !/EN=/.test(pin22.unwired) && pin22.en1 === '111' && !errs.length, { add22, pin22, errs });
    await pg.close();
  }
};
if (require.main === module) (async () => {
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got, null, 1).slice(0, 3000))); };
  let ctx = null, browser = null, DIST = null;
  if (process.argv.includes('--page')) { const { chromium } = require('playwright'); browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}); ctx = await browser.newContext(); await ctx.addInitScript(() => { window.__noDock = true; }); DIST = 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'); }
  await module.exports(ctx, DIST, check); if (browser) await browser.close(); console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
})();
