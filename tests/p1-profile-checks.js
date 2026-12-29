// (v248) THE PROFILE FOR THE VIRTUAL P1. Chip, 12 Dec 2026: "Let's put adding a P1 profiler at the top of our list."
// - it was the Virtual P2's alone (the box was hidden for a .spin program, test_program ignored profile, live_p2 refused
// it). src/p1sim.js _profAt counts each cog's clocks from one instruction's start to the next under a key the worker
// gives (src/p1sim-worker.js profKeyOf): a Spin statement - the bytecode the ROM's interpreter is in - or the DAT line
// a PASM cog's instruction was loaded from; the page shows it with the P2's own code (src/vp2.js showProfile).
// The program: a Spin cog (a loop of 100 inside a loop, a WAITCNT, a method) and a PASM cog (a DJNZ of 200, a RDLONG).
// Called from run.js; also alone: node tests/p1-profile-checks.js
const path = require('path');
module.exports = async function p1ProfileChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.setViewportSize({ width: 1400, height: 800 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2project && window.spin2build);
  const SRC = 'CON _clkmode = xtal1 + pll16x\n    _xinfreq = 5_000_000\nVAR long x\nPUB go | i\n  dira[0]~~\n  cognew(@blink, 0)\n  repeat\n    repeat i from 1 to 100\n      x += i * 3\n    waitcnt(clkfreq / 1000 + cnt)\n    bump(2)\nPRI bump(n)\n  x += n\n  x := x * 3 + 1\nDAT\n        org 0\nblink   or dira, #2\nloop    xor outa, #2\n        mov t, #200\n:spin   djnz t, #:spin\n        rdlong u, #0\n        jmp #loop\nt       res 1\nu       res 1\n';
  // lines: 4 PUB, 7 repeat, 8 repeat i, 9 x += i * 3, 10 waitcnt, 11 bump(2), 12 PRI, 13, 14, 17 blink, 18 loop, 19 mov, 20 djnz, 21 rdlong, 22 jmp
  await pg.evaluate(async SRC => { PropellerBench.open('prof1.spin', SRC, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); }, SRC);
  const box = await pg.evaluate(() => { const b = document.getElementById('vp2-prof'), r = b.getBoundingClientRect(); return { chip: document.body.dataset.chip, shown: r.width > 0 && r.height > 0, grp: getComputedStyle(b.closest('.vp2-grp')).display }; });
  await pg.evaluate(async () => { const b = document.getElementById('vp2-prof'); if (!b.checked) b.click(); await spin2vp2.simulate(); });
  const rows = () => pg.evaluate(() => { const o = {}; for (const [l, p] of (editor.profile || new Map())) o[l + 1] = { clk: p.clocks, hits: p.hits, pct: p.pct, label: p.label, block: p.block ? p.block.clocks : 0, bl: p.blockLabel || '' }; return o; });
  let r = {}; for (let i = 0; i < 80 && !(r[11] && r[11].hits >= 3 && r[21]); i++) { await pg.waitForTimeout(150); r = await rows(); }
  const boxNow = await pg.evaluate(() => { const b = document.getElementById('vp2-prof'), q = b.getBoundingClientRect(), z = document.getElementById('vp2-prof-reset'); return { shown: q.width > 0 && q.height > 0, reset: !z.hidden && z.getBoundingClientRect().width > 0 }; });
  check('the Virtual P1 has the Profile box: for a .spin program it is in the Tools list (it was the P2\'s alone), and Reset beside it once it is ticked', box.chip === 'p1' && boxNow.shown && boxNow.reset && !errs.length, { box, boxNow, errs });
  await pg.evaluate(() => spin2vp2.runPause()); await pg.waitForTimeout(400); r = await rows();
  const L = n => r[n] || { clk: 0, hits: 0, label: '', block: 0, bl: '' };
  check('a Spin line shows its share, the time, the clocks and the hits: the inner loop\'s body is come to 100 times for each pass of the outer loop, the WAITCNT line and the method\'s lines once',
    /% · [\d.]+ (s|ms|µs|ns) · .* clk · .* hits?$/.test(L(9).label) && L(10).hits >= 3 && L(9).hits >= 100 * (L(10).hits - 1) && L(9).hits <= 100 * (L(10).hits + 1)
    && Math.abs(L(13).hits - L(11).hits) <= 1 && Math.abs(L(14).hits - L(11).hits) <= 1 && L(9).clk > 20 * L(13).clk && L(10).clk > 60000 * (L(10).hits - 1), { 9: L(9), 10: L(10), 11: L(11), 13: L(13), 14: L(14) });
  // the PASM cog: a plain instruction is 4 clocks a run; the DJNZ runs 200 times a pass - 199 jumps of 4 and the fall through of 8; a RDLONG waits for the hub (8..23)
  const per = n => L(n).clk / (L(n).hits || 1);
  check('a DAT line has the clocks of its instruction in the cog loaded from there, a hit each run: XOR and MOV 4 clocks, the DJNZ 200 runs a pass at 4 clocks and 8 for the one that falls through, the RDLONG with its wait for the hub - and the cog\'s lines add up to its clocks',
    L(18).hits > 1000 && Math.abs(per(18) - 4) < 0.01 && Math.abs(per(19) - 4) < 0.01 && Math.abs(L(20).hits / L(18).hits - 200) < 1 && Math.abs(per(20) - 804 / 200) < 0.01 && per(21) >= 8 && per(21) <= 23 && Math.abs(per(22) - 4) < 0.5 && L(17).hits === 1,
    { 17: L(17), 18: L(18), 19: L(19), 20: L(20), 21: L(21), 22: L(22) });
  const raw = await pg.evaluate(() => { const p = spin2vp2.profile; let t = p.other; for (const l of p.lines) t += l[2]; return { span: p.span, total: t, freq: p.freq, other: p.other }; });
  // (two cogs ran the whole span, less the start of each: every clock of a running cog is in some row, or in "other" - the ROM's booter, the cogs loading)
  check('every clock is counted once: the rows and what has no line (the cogs loading, the interpreter before its first bytecode) add up to two cogs\' clocks over the span, at 80 MHz',
    raw.freq === 80000000 && raw.total <= 2 * raw.span && raw.total > 1.98 * raw.span - 40000, raw);
  check('the blocks\' totals, by the text: REPEAT its own clocks and its lines\', the method all of its lines, and in DAT a label at the left edge down to the next one (a :local label does not end it)',
    /^block /.test(L(8).bl) && L(8).block >= L(8).clk + L(9).clk && /^block /.test(L(7).bl) && L(7).block >= L(8).block + L(10).clk + L(11).clk && /^method /.test(L(4).bl) && L(4).block >= L(7).block && /^method /.test(L(12).bl) && L(12).block === L(13).clk + L(14).clk
    && /^to next label /.test(L(18).bl) && L(18).block === L(18).clk + L(19).clk + L(20).clk + L(21).clk + L(22).clk && !L(20).bl && !L(9).block, { 4: L(4), 7: L(7), 8: L(8), 12: L(12), 18: L(18), 20: L(20) });
  // Reset starts again; a Step does not stop the count; unticking clears the notes
  const before = L(9).hits;
  await pg.evaluate(() => document.getElementById('vp2-prof-reset').click()); await pg.waitForTimeout(300); const zero = await rows();
  await pg.evaluate(() => spin2vp2.runPause()); await pg.waitForTimeout(700); await pg.evaluate(() => spin2vp2.runPause()); await pg.waitForTimeout(400); const again = await rows();
  check('Reset starts the count again (paused: the notes go, but for the instructions the cogs are in), and it counts on when the run goes on',
    before > 100 && Object.values(zero).every(v => v.hits <= 1 && v.clk < 100) && again[9] && again[9].hits > 100 && again[10] && again[10].clk > 60000, { before, zero, again: again[9] });
  await pg.evaluate(() => spin2vp2.step('into')); await pg.waitForTimeout(600);
  await pg.evaluate(() => spin2vp2.runPause()); await pg.waitForTimeout(600); await pg.evaluate(() => spin2vp2.runPause()); await pg.waitForTimeout(400); const after = await rows();
  check('after a Step the profile goes on counting', after[9] && again[9] && after[9].hits > again[9].hits && !errs.length, { was: again[9], now: after[9], errs });
  // the AI's: live_p2 profile on the person's run, test_program with profile on a private one
  const live = await pg.evaluate(() => PropellerBench.tool('live_p2', { action: 'profile' }));
  check('live_p2 profile answers for a P1 program (it was refused as a P2 action): rows of file, line, clocks, the hot line first', live && !live.error && live.lines && live.lines.length >= 8 && live.lines[0].clocks >= live.lines[1].clocks && /prof1/.test(live.lines[0].file) && [9, 20].includes(live.lines[0].line), live && (live.error || live.lines && live.lines.slice(0, 3)));
  await pg.evaluate(() => { document.getElementById('vp2-prof').click(); });
  const cleared = await pg.evaluate(() => !editor.profile); await pg.evaluate(() => spin2vp2.stop());
  check('unticking Profile clears the notes', cleared);
  const tp = await pg.evaluate(() => PropellerBench.tool('test_program', { clocks: 4000000, profile: true }));
  const pr = tp && tp.profile, top = pr && pr.lines && pr.lines[0], l9 = pr && pr.lines && pr.lines.find(l => l.line === 9), l20 = pr && pr.lines && pr.lines.find(l => l.line === 20);
  check('test_program with profile: true profiles a P1 program (it was "not on a P1, ignored"): rows with clocks, seconds, hits, instructions and waitingClocks, the DJNZ line 4 clocks a run with none waiting, and no note that profile was ignored',
    !!pr && top && top.clocks > 0 && l9 && l9.hits > 100 && l9.seconds > 0 && l20 && Math.abs(l20.clocks / l20.hits - 4.02) < 0.01 && l20.instructions === l20.hits && l20.waitingClocks < l20.clocks / 50 && pr.clocksCounted <= 2 * 4000000 && !/profile/.test(tp.note || ''), { note: tp && tp.note, err: tp && tp.error, top, l9, l20, counted: pr && pr.clocksCounted });
  const off = await pg.evaluate(() => PropellerBench.tool('test_program', { clocks: 400000 }));
  check('without profile a test run has none', off && off.profile === undefined, off && off.profile);
  await pg.close();
};
if (require.main === module) (async () => {
  process.env.PLAYWRIGHT_BROWSERS_PATH = process.env.PLAYWRIGHT_BROWSERS_PATH || '/opt/pw-browsers';
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let n = 0, bad = 0;
  const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 1500))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); await b.close(); console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
})();
