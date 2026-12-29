// v194: the assistant pane for the P1 - a .spin program gets the P1's prompt, the P1 Knowledge Base (embedded in the
// page) and test runs on a private Virtual P1; a .spin2 program still gets the P2's. No call to Claude is made: the
// tools are called as Claude would call them. tests/p1/tx_serial.spin is the knowledge base's own example.
// Called from run.js; also alone: node tests/assistant-p1-checks.js
const path = require('path'), fs = require('fs');
const TX = fs.readFileSync(path.join(__dirname, 'p1', 'tx_serial.spin'));
module.exports = async function assistantP1Checks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2 && window.spin2project && window.spin2assistant);
  const e = (fn, arg) => pg.evaluate(fn, arg), tool = (name, a) => pg.evaluate(([n, a]) => spin2assistant._tool(n, a), [name, a || {}]);
  // a .spin2 program: the P2's prompt, and the knowledge base is not the P1's unless asked
  const p2 = await e(async () => ({ chip: spin2assistant._chip(), sys: await spin2assistant._system() }));
  const x1 = await tool('kb_search', { query: 'waitcnt', chip: 'p1', max: 3 });
  check('assistant, P2 program: the chip is the P2 and the prompt is the P2\'s (smart pins, the streamer; nothing of the P1\'s rules); the P1 Knowledge Base answers only when asked for by chip',
    p2.chip === 'p2' && /Propeller 2 \(P2\)/.test(p2.sys) && /smart pin/i.test(p2.sys) && !/P8X32A/.test(p2.sys) && x1.source === 'P1 Knowledge Base' && /waitcnt\.yaml$/.test(x1.results[0].path), { chip: p2.chip, x1: x1.results && x1.results.map(r => r.path) });
  // a .spin program
  await e(b => { spin2project.openFile({ name: 'tx_serial.spin' }, new Uint8Array(b), { asTop: true }); }, [...TX]);
  const p1 = await e(async () => ({ chip: spin2assistant._chip(), sys: await spin2assistant._system(), ctx: spin2assistant._context() }));
  check('assistant, P1 program (.spin): the prompt says Propeller 1, Spin 1 and PASM, has the knowledge base\'s rules (it outranks memory; the or-equal operators) and its pitfalls page already read, the shared paragraphs on edits and tool rounds - and none of the P2\'s notes (DACs, the streamer, SETCMOD, DEBUG mode); the context line names the chip',
    p1.chip === 'p1' && /Propeller 1 \(P8X32A\)/.test(p1.sys) && /It outranks your memory/.test(p1.sys) && /=< and => are the or-equal comparisons/.test(p1.sys) && /guides\/pitfalls\.yaml, already read for you/.test(p1.sys) && /key: guides\/pitfalls/.test(p1.sys)
    && /propose_edits/.test(p1.sys) && /Keep and Undo/.test(p1.sys) && !/\[CONTINUE\]/.test(p1.sys) && !/SETCMOD|SETDACS|P_DAC|GETRND|XFRQ/i.test(p1.sys) && /Chip: Propeller 1/.test(p1.ctx) && /Virtual P1/.test(p1.ctx), { chip: p1.chip, len: p1.sys.length, ctx: p1.ctx.slice(0, 200), bad: (p1.sys.match(/SETCMOD|SETDACS|P_DAC|GETRND|XFRQ/i) || [])[0] });
  const s = await tool('kb_search', { query: 'waitcnt', max: 4 }), s2 = await tool('kb_search', { query: 'variable needs an operator', max: 2 }), s3 = await tool('kb_search', { query: 'fullduplexserial', max: 2 });
  const r1 = await tool('kb_read', { path: 'guides/pitfalls.yaml' }), r2 = await tool('kb_read', { path: 'techniques/error-handling-abort.yaml' }), r3 = await tool('kb_read', { path: 'pasm/instructions/rdlong' }), r4 = await tool('kb_read', { path: 'language/pasm2/rdlong.yaml' });
  check('assistant, P1 program: kb_search and kb_read go to the P1 Knowledge Base - WAITCNT\'s own pages first, a compiler message finds the compiler-errors guide, an object its page; the pitfalls page has "=<", a Spin enumeration line ("#1, ERR_TIMEOUT, ERR_CHECKSUM") is kept, a path without .yaml reads, and a P2 path is not there',
    s.source === 'P1 Knowledge Base' && /^(pasm\/instructions|spin\/commands)\/waitcnt\.yaml$/.test(s.results[0].path) && s2.results[0].path === 'guides/compiler-errors.yaml' && s3.results[0].path === 'objects/fullduplexserial.yaml'
    && r1.text.includes('=<') && r2.text.includes('#1, ERR_TIMEOUT, ERR_CHECKSUM') && /RDLONG/.test(r3.text) && r3.path === 'pasm/instructions/rdlong.yaml' && !!r4.error, { s: s.results.map(r => r.path), s2: s2.results.map(r => r.path), s3: s3.results.map(r => r.path), r4 });
  // a test run on the Virtual P1: the knowledge base's example, its first wait cut to 10 ms by an edit
  const t = await tool('test_program', { edits: [{ find: 'waitcnt(clkfreq + cnt)', replace: 'waitcnt(clkfreq / 100 + cnt)' }], clocks: 4000000 });
  const cog1 = t.cogs && t.cogs[1], p30 = t.pins && t.pins.find(p => p.pin === 30);
  check('assistant, P1 program: test_program compiles it with OpenSpin and runs it on a private Virtual P1 (it said "there is no simulated P1" before v194) - 4,000,000 clocks at 80 MHz, cog 0 the Spin interpreter at a source line, cog 1 the PASM driver, P30 with its edges, and the text it sent: "count 0"',
    t.compiled && t.chip === 'P1' && t.finished && t.clocks >= 4000000 && t.freq === 80e6 && t.cogs[0].running && t.cogs[0].kind === 'Spin interpreter' && t.cogs[0].loc && /tx_serial\.spin$/i.test(t.cogs[0].loc.file) && cog1 && cog1.running && cog1.kind === 'PASM'
    && /count 0\n/.test(t.serialOutput) && p30 && p30.edges > 20 && !t.error, t);
  const q1 = await tool('inspect_run', { what: 'pins', pins: [30], max: 50 }), q2 = await tool('inspect_run', { what: 'regs', cog: 1, from: 0, to: 15 }), q3 = await tool('inspect_run', { what: 'hub', addr: 0, len: 8 }), q4 = await tool('inspect_run', { what: 'serial' }), q5 = await tool('inspect_run', { what: 'smart', pin: 0 });
  const dec = await tool('decode', { kind: 'uart', pin: 30, baud: 115200 });
  const more = await tool('continue_run', { clocks: 44000000 });
  check('assistant, P1 program: inspect_run reads the run - P30\'s edges (a bit is 694 clocks), cog 1\'s registers with its special registers (DIRA bit 30), hub RAM (clkfreq 80,000,000 at $0000), the serial text; no smart pins on a P1; decode reads "count 0" from P30 as a UART; continue_run goes on half a second to "count 1"',
    q1.edges && q1.edges.P30 && (q1.edges.P30.first || q1.edges.P30).length > 10 && q1.clocksPerSecond === 80e6 && q2.kind === 'PASM' && q2.special && q2.special.DIRA === '$40000000' && Object.keys(q2.values).length === 16
    && q3.longs[0] === '$04C4B400' && /count 0/.test(q4.p30) && /no smart pins/.test(q5.error || '') && dec.decoded && dec.decoded.map(d => d.value).slice(0, 7).map(v => String.fromCharCode(typeof v === 'number' ? v : parseInt(v))).join('') === 'count 0'
    && more.finished && /count 0\ncount 1\n/.test(more.serialOutput), { q1: q1.edges && (q1.edges.P30.first || q1.edges.P30).slice(0, 6), q2s: q2.special, q3, q4, q5, dec: dec.decoded && dec.decoded.slice(0, 8), more: more.serialOutput, err: more.error });
  // a wrong program: OpenSpin's message comes back; a breadboard block's parts are in the run
  const bad = await tool('test_program', { source: 'PUB go\n  if a =< 3\n    b := 1\n' });
  const bb = await tool('test_program', { source: 'CON _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\n{ breadboard\nr P16 a 220\nled a GND red\nbutton P0 3V3\nr P0 GND 10k\n}\nPUB go\n  dira[16] := 1\n  repeat\n    outa[16] := ina[0]\n', clocks: 2000000, parts: [{ id: 'BTN1', pressed: true }] });
  const led = bb.breadboard && bb.breadboard.parts.find(p => p.kind === 'led');
  check('assistant, P1 program: a program that does not compile gives OpenSpin\'s message with its line; a program with a { breadboard } block runs with its parts - the button held down by "parts" puts 3.3 V on P0, P16 goes high and the LED has its current',
    bad.compiled === false && bad.errors.length && /:2:/.test(bad.errors[0]) && bb.compiled && bb.breadboard && bb.breadboard.nodes.P0 > 3.2 && led && led.avgCurrent_mA > 1 && bb.pins.find(p => p.pin === 16).out === 1 && !errs.length, { bad, nodes: bb.breadboard && bb.breadboard.nodes, led, err: bb.error, errs });
  // ── v195: the { scope } block - both prompts say to give one, the P1 has this app's guide page, and a P1 run takes the block ──
  const g = await tool('kb_search', { query: 'scope block', max: 3 }), gr = { text: '' };
  for (let r = { more: true }, k = 0; r.more && k < 9; k++) { r = await tool('kb_read', { path: 'guides/propeller-bench.md', chars: 30000, from: gr.text.length }); gr.text += r.text || ''; }      // (v226: the page has grown past the 12,000 characters a read gives unless asked for more; v227: past the 30,000 one read can give - 43,861 with Values, the badge and the rest: read on from there, as `more` says)
  const sys1 = await e(() => spin2assistant._system());
  await e(() => { const p = spin2project; p.openFile({ name: 'w.spin2' }, new TextEncoder().encode('PUB go()\n  repeat\n'), { asTop: true }); });
  const sys2 = await e(async () => ({ chip: spin2assistant._chip(), sys: await spin2assistant._system() }));
  check('assistant: the P1 prompt and the P2 prompt both describe the { scope } block and say to give a program that makes signals one, beside its breadboard (v194: neither did, so a program got a breadboard and no scope); for a P1 program "scope block" finds this app\'s own page, guides/propeller-bench.md, with both blocks\' syntax',
    /\{ scope \.\.\. \} comment block/.test(sys1) && /GIVE IT A \{ scope \} BLOCK/.test(sys1) && sys2.chip === 'p2' && /GIVE IT A \{ scope \} BLOCK/.test(sys2.sys) && g.results[0].path === 'guides/propeller-bench.md' && /\{ scope\n/.test(gr.text) && /\{ breadboard\n/.test(gr.text) && /trigger  ch1 rising/.test(gr.text), { g: g.results.map(r => r.path), chip: sys2.chip });
  const SRC = 'CON _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\n{ breadboard\nr P0 f 10k\nc f GND 100n\n}\n{ scope\n  ch1 f 500mV/div pos -3\n  ch2 P0 2V/div pos 1\n  time 200us/div\n  trigger ch2 rising 1.65V pre 50 auto\n}\nPUB go\n  dira[0] := 1\n  repeat\n    !outa[0]\n    waitcnt(cnt + 40_000)\n';
  await e(t => { spin2project.openFile({ name: 'sc.spin' }, new TextEncoder().encode(t), { asTop: true }); }, SRC);
  await e(() => spin2vp2.simulate());
  await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.chip === 'p1' && spin2vp2.state.seconds > 0.01, null, { timeout: 30000 });
  await pg.waitForTimeout(500);
  const sc = await e(() => ({ open: !!document.querySelector('.sc-row[data-i="0"]') && document.querySelector('.sc-row[data-i="0"]').offsetParent !== null, ch: spin2scope.config.ch.map(c => [c.on, c.pin, c.vdiv]), tdiv: spin2scope.config.tdiv, trig: spin2scope.config.trig }));
  await e(() => spin2vp2.stop());
  check('Virtual P1: a .spin program\'s { scope } block sets the Scope when it is run - the window opens with ch1 on the node "f" at 500 mV/div, ch2 on P0 at 2 V/div, 200 us/div, the trigger on ch2 rising',
    sc.open && sc.ch[0][0] && sc.ch[0][1] === 'f' && sc.ch[0][2] === 0.5 && sc.ch[1][0] && (sc.ch[1][1] === 0 || sc.ch[1][1] === 'P0') && sc.ch[1][2] === 2 && !sc.ch[2][0] && Math.abs(sc.tdiv - 200e-6) < 1e-9 && sc.trig.ch === 1 && sc.trig.edge === 'rise' && !errs.length, { sc, errs });
  // ── v196: this app's guide is in each prompt ──
  const sy = await e(async () => { const a = spin2assistant; const p1 = await a._system(); spin2project.openFile({ name: 'z.spin2' }, new TextEncoder().encode('PUB go()\n  repeat\n'), { asTop: true }); return { p1, p2: await a._system() }; });
  check('assistant: each chip\'s prompt carries this app\'s guide for that chip - the P2\'s: the board\'s chips with their pins (PSRAM on P57 / P56, the flash and the SD card on P61..P58), Boot from, the Terminal on P63 / P62, Board memory, Decode / Monitor / Listen, and what its own test runs can be given (v197: a board); the P1\'s: Load EEPROM, the EEPROM on P28 / P29, the Terminal on P31 / P30, stepping by Spin statement, and what is not there for a P1',
    /THIS APP, already read for you/.test(sy.p2) && /CSn P57, CLK P56/.test(sy.p2) && /W25Q128JV on P61 CS#/.test(sy.p2) && /Boot from\.\.\./.test(sy.p2) && /P63 \(RX\) \/ P62 \(TX\)/.test(sy.p2) && /Board memory\.\.\./.test(sy.p2) && /Decode\.\.\./.test(sy.p2) && /Monitor\.\.\./.test(sy.p2) && /THE BOARD YOU ASK FOR with test_program's board option/.test(sy.p2) && !/Load EEPROM \(F11\)/.test(sy.p2)
    && /THIS APP, already read for you/.test(sy.p1) && /Load EEPROM \(F11\)/.test(sy.p1) && /P28 SCL \/ P29 SDA/.test(sy.p1) && /P31 \(RX\) \/ P30 \(TX\)/.test(sy.p1) && /by Spin statement/.test(sy.p1) && /NOT HERE for a P1/.test(sy.p1) && !/CSn P57/.test(sy.p1), { p2: sy.p2.length, p1: sy.p1.length });
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1500, height: 950 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2500))); };
  try { await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); } catch (e) { console.log(e); bad++; } finally { await b.close(); }
  console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
})();
