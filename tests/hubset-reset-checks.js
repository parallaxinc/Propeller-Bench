// (v260-pre3) HUBSET's HARD RESET ON THE VIRTUAL P2 (src/p2sim.js hardReset): the chip reboots as silicon does - it was the end of the run ("stopped: reset").
// A program marks a long of hub RAM and resets the chip; started again it finds its mark and stays. Loaded into RAM only, it is gone after the reset
// and the boot ROM waits; booted from the flash, the ROM loads it again - and the mark is still there: a reset clears no RAM.
// Called from run.js; also alone: node tests/hubset-reset-checks.js
const path = require('path');
const SRC = `CON _clkfreq = 20_000_000
VAR long found
PUB go()
  if long[$7000] == $1234_5678
    found := 1
    repeat
  long[$7000] := $1234_5678
  pinhigh(56)
  waitms(1)
  hubset($1000_0000)
  repeat
`;
module.exports = async function hubsetResetChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2project);
  const r = await pg.evaluate(async SRC => { const B = PropellerBench, T = (n, a) => B.tool(n, a), o = {}; B.open('hreset.spin2', SRC, { top: true, replace: true });
    o.ram = await T('test_program', { clocks: 6000000 }); o.ramv = await T('inspect_run', { what: 'value', name: 'found' });
    o.fl = await T('test_program', { clocks: 30000000, board: { boot: 'flash' } }); o.flv = await T('inspect_run', { what: 'value', name: 'found' });
    return o; }, SRC);
  const val = v => JSON.stringify(v || '').match(/found = (\d+)/), n = v => { const m = val(v); return m ? +m[1] : -1; };
  check('a P2 program loaded into RAM that resets the chip with HUBSET: the run goes on (not halted), the reset is counted and said, and the program does not come back - the boot ROM waits',
    r.ram && !r.ram.error && r.ram.halted === false && r.ram.resets === 1 && /boot ROM ran again/.test(r.ram.reset_note || '') && n(r.ramv) !== 1 && /not placed yet|found = 0/.test(JSON.stringify(r.ramv)), { ram: JSON.stringify(r.ram).slice(0, 500), v: r.ramv });
  check('booted from the flash, the same program is loaded again by the ROM after its reset, finds the mark it left in hub RAM (a reset clears no RAM) and stays: one reset, found = 1',
    r.fl && !r.fl.error && r.fl.halted === false && r.fl.resets === 1 && n(r.flv) === 1, { fl: JSON.stringify(r.fl).slice(0, 500), v: r.flv });
  // the person's own Virtual P2: the status line says it, and a note in the Terminal
  const v = await pg.evaluate(async () => { await spin2vp2.simulate({}); for (let i = 0; i < 80 && !(spin2vp2.state && spin2vp2.state.resets); i++) await new Promise(r => setTimeout(r, 100)); await new Promise(r => setTimeout(r, 500));
    const st = spin2vp2.state, o = { resets: st && st.resets, halted: st && st.halted, running: st && st.running, status: document.getElementById('vp2-status') ? document.getElementById('vp2-status').textContent : '', said: /The program reset the chip/.test(document.getElementById('bp-status').textContent) }; await spin2vp2.stop(); return o; });
  check('the visible Virtual P2: after the program\'s reset it runs on (the ROM waiting), the status line says "reset by the program", and a note tells what happened', v.resets === 1 && !v.halted && v.running && /reset by the program/.test(v.status) && v.said, v);
  // (v260-pre4) the chip's 3 ms reset timer: a pin the program drove floats at the reset, and the booter's first instruction comes 60,000 clocks (3 ms of RCFAST) later
  { const { compile } = require('./simrun.js'), P2 = require('../src/p2sim.js');
    const p = new P2(); p.load(new Uint8Array((await compile('CON _clkfreq = 20_000_000\nDAT org\n    drvh #56\n    waitx ##2000\n    hubset ##$1000_0000\nl   jmp #l\n')).binary));
    let at = -1; for (let i = 0; i < 400 && !p.resets; i++) p.run(p.now + 1000); const t0 = p.clkBase;
    const dirAt = (p.pinsDir[1] >>> 24) & 1, c0 = p.cogs[0], waiting = c0.running && c0.t - t0;
    p.run(t0 + 59_990); const before = c0.t, quiet = !p.cogs.some(c => c.running && c.t < t0 + 60_000);
    p.run(t0 + 62_000); const after = c0.t;
    check('the reset timer: at the reset P56 stops being driven, no cog runs for 3 ms (60,000 clocks of RCFAST, then the load of the cog), and then cog 0 runs the booter',
      p.resets === 1 && dirAt === 0 && waiting >= 60_000 && waiting < 61_000 && quiet && before === t0 + waiting && after > before && Math.abs(p.resetAt - p.seconds(t0)) < 1e-9, { resets: p.resets, t0, dirAt, waiting, quiet, before, after }); }
  // (v269-pre6; Chip's Stop program: `hubset #3  'switch to PLL which is disabled (stops the clock)`) THE VIRTUAL P2'S CLOCK STOPS when the PLL is chosen
  // while it is off: the pin driven before it stays driven, the instruction after it never runs, time stands, and the run says why. A program that
  // turns the PLL on first and then chooses it (PNut's own way) runs on at its frequency.
  { const { compile } = require('./simrun.js'), P2 = require('../src/p2sim.js');
    const p = new P2(); p.load(new Uint8Array((await compile('DAT org\n    drvh #56\n    hubset #3\n    drvh #57\nl   jmp #l\n')).binary));
    for (let i = 0; i < 200 && !p.halted; i++) p.run(p.now + 1000); const t0 = p.now, f0 = p.freq; p.run(p.now + 100000);
    const q = new P2(); q.load(new Uint8Array((await compile('DAT org\n    hubset ##$0100_09F8\n    waitx ##200_000\n    hubset ##$0100_09FB\n    drvh #57\nl   jmp #l\n')).binary));
    for (let i = 0; i < 400 && !((q.pinsDir[1] >>> 25) & 1) && !q.halted; i++) q.run(q.now + 10000);
    check('the Virtual P2, HUBSET #3 (the real P2\'s Stop program): the PLL is chosen as the clock while it is off, so THE CLOCK STOPS - P56, driven before it, stays driven; P57, after it, never is; the chip\'s time does not go on; the run ends saying "the clock is stopped" - and a program that turns the PLL on first and then chooses it runs on, at 200 MHz',
      /the clock is stopped/.test(String(p.halted)) && ((p.pinsDir[1] >>> 24) & 3) === 1 && ((p.pinsOut[1] >>> 24) & 1) === 1 && p.now === t0 && p.freq === f0 && !q.halted && ((q.pinsDir[1] >>> 25) & 1) === 1 && q.freq === 200_000_000,
      { halted: p.halted, dir: (p.pinsDir[1] >>> 24) & 3, now: [t0, p.now], q: [q.halted, q.freq, (q.pinsDir[1] >>> 25) & 1] }); }
  // through the page: the run's state says ENDED and why, and the AI's tool reports it
  { const r2 = await pg.evaluate(async () => { const B = PropellerBench; B.open('stopclk.spin2', 'DAT org\n    drvh #56\n    hubset #3\n    drvh #57\nl   jmp #l\n', { top: true, replace: true }); const t = await B.tool('test_program', { clocks: 2000000 });
      await spin2vp2.simulate(); await new Promise(r => setTimeout(r, 1500)); const st = spin2vp2.state, row = document.getElementById('vp2-staterow') || document.querySelector('.rs-row, #vp2-state'); return { t: { halted: t && t.halted, why: t && t.halted_why, err: t && t.error }, halted: st && String(st.halted || ''), running: st && st.running, row: row ? row.textContent.slice(0, 200) : '' }; });
    check('the Virtual P2, HUBSET #3 in the page: the AI\'s test_program reports halted with the reason, and the visible run ends - not running, "the clock is stopped ..." as its state', r2.t.halted === true && /the clock is stopped/.test(r2.t.why || '') && /the clock is stopped/.test(r2.halted) && !r2.running, r2); }
  // (Chip, 22 Dec 2026: "hub RAM survives reset. So does cog register and LUT RAM.") a LUT long of cog 0, a LUT long and a register of cog 1 are still there after the reset and the booter's start
  { const { compile } = require('./simrun.js'), P2 = require('../src/p2sim.js');
    const p = new P2(); p.load(new Uint8Array((await compile('CON _clkfreq = 20_000_000\nDAT org\n    wrlut ##$CAFE1234,#5\n    wrlong ##$600DF00D, ##$7100\n    coginit #1, ##@two\n    waitx ##4000\n    hubset ##$1000_0000\nl   jmp #l\n    orgh $1000\n    org\ntwo  wrlut ##$11112222,#7\n    mov $1E1, ##$33334444\nt2  jmp #t2\n')).binary));
    for (let i = 0; i < 400 && !p.resets; i++) p.run(p.now + 1000); p.run(p.now + 80_000); const h = a => p.hub[a] | p.hub[a + 1] << 8 | p.hub[a + 2] << 16 | p.hub[a + 3] << 24;
    const got = { resets: p.resets, lut0: p.cogs[0].lut[5] >>> 0, lut1: p.cogs[1].lut[7] >>> 0, reg1: p.cogs[1].reg[0x1E1] >>> 0, hub: h(0x7100) >>> 0, cog1: !!p.cogs[1].running };
    check('no RAM is cleared by the reset: hub RAM, cog 0\'s LUT, and stopped cog 1\'s LUT and registers hold what the program put there', got.resets === 1 && got.lut0 === 0xCAFE1234 && got.lut1 === 0x11112222 && got.reg1 === 0x33334444 && got.hub === 0x600DF00D && !got.cog1, got); }
  check('no errors in the page', !errs.length, errs); await pg.close();
};
if (require.main === module) (async () => { const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let f = 0;
  await module.exports(ctx, 'file://' + path.resolve(__dirname, '..', 'dist', 'p2-bench.html'), (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok && !process.env.V ? '' : '\n   ' + JSON.stringify(d))); if (!ok) f++; }); await b.close(); process.exit(f ? 1 : 0); })();
