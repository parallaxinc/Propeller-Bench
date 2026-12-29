// (v228) BREAKPOINTS PER COG (Chip, 30 Nov 2026: "we might need a way to set breakpoints on a per-cog basis"): a breakpoint
// is for every cog unless the line has a mask (editor.bpCogs; a right-click on the line's number chooses the cogs). On the
// Virtual P1 and the Virtual P2: two cogs in one method, two cogs in one PASM program - only the chosen cog stops.
// (The real P1's: tests/p1-realdebug-checks.js and tests/p1-pasmdebug-checks.js.)
// Called from run.js; also alone: node tests/bpcog-checks.js
const path = require('path');
const PC1 = `CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
VAR
  long stkA[20], stkB[20]
  long total
PUB main | i
  cognew(count(1), @stkA)
  cognew(count(5), @stkB)
  cognew(@entry, 0)
  cognew(@entry, 0)
  repeat
    i++
    total := i
PUB count(by) | k
  k := 0
  repeat
    k += by
DAT
        org 0
entry   mov dira, mask
loop    add acc, #1
        xor outa, mask
        jmp #loop
mask    long $0001_0000
acc     long 0
`;
const PC2 = `CON _clkfreq = 20_000_000
VAR
  long stkA[40], stkB[40]
  long total
PUB go() | i
  cogspin(NEWCOG, count(1), @stkA)
  cogspin(NEWCOG, count(5), @stkB)
  coginit(NEWCOG, @entry, 0)
  coginit(NEWCOG, @entry, 0)
  repeat
    i++
    total := i
PRI count(by) | k
  repeat
    k += by
DAT
        org
entry   add acc, #1
        jmp #entry
acc     long 0
`;
module.exports = async function bpCogChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.setViewportSize({ width: 1300, height: 900 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.spin2vp2 && window.editor && window.editor.buf && window.spin2project);
  const open = (name, src) => pg.evaluate(async ([name, src]) => { await window.spin2project.openFile({ name }, new TextEncoder().encode(src), { asTop: true }); }, [name, src]);
  const lineOf = (src, re) => src.split('\n').findIndex(l => re.test(l));          // 0-based
  const stop = () => pg.evaluate(() => { const d = spin2vp2.debug; return d && d.cog ? { cog: d.cog.id, why: d.why } : null; });
  const waitStop = async () => { await pg.waitForFunction(() => spin2vp2.debug && spin2vp2.debug.cog, null, { timeout: 30000 }).catch(() => {}); return stop(); };
  const go = async () => { await pg.evaluate(() => spin2vp2.runPause()); await pg.waitForFunction(() => !spin2vp2.debug, null, { timeout: 8000 }).catch(() => {}); return waitStop(); };
  const runs = async n => { const o = [await waitStop()]; for (let q = 1; q < n; q++) o.push(await go()); return o.map(s => (s ? s.cog + ':' + s.why : null)); };

  // ── the editor: the mask, its moves with the lines, the list the chips get, the chooser ──
  await open('bpcog.spin', PC1);
  const kl = lineOf(PC1, /k \+= by/), al = lineOf(PC1, /add acc, #1/);
  const e1 = await pg.evaluate(([kl, al]) => { const o = {};
    o.none = editor.breakpointCogs(kl); editor.toggleBreakpoint(kl); o.all = editor.breakpointCogs(kl);
    o.set = editor.setBreakpointCogs(kl, 1 << 2); o.list = spin2project.breakpoints().filter(b => /bpcog/.test(b[0]));
    editor.buf.replace({ line: 0, ch: 0 }, { line: 0, ch: 0 }, "' a line added\n", null); o.moved = [editor.breakpointCogs(kl), editor.breakpointCogs(kl + 1)];
    editor.buf.replace({ line: 0, ch: 0 }, { line: 1, ch: 0 }, '', null); o.back = editor.breakpointCogs(kl);
    o.viaSet = editor.setBreakpointCogs(al, 0x18); o.has = editor.breakpoints.has(al); editor.setBreakpointCogs(al, 0xFF); o.allAgain = [editor.breakpointCogs(al), editor.bpCogs.has(al)];
    editor.toggleBreakpoint(al); o.off = [editor.breakpointCogs(al), editor.bpCogs.has(al)];
    return o; }, [kl, al]);
  check('Breakpoints per cog, the editor: a line\'s breakpoint is for every cog ($FF) until it is given a mask; the mask goes to the chips as a third place of the line\'s entry, moves with its line when lines are added and taken out above it, a mask on a line with no breakpoint sets one, $FF is "every cog" again (no mask kept), and taking the breakpoint off takes the mask with it',
    e1.none === 0 && e1.all === 0xFF && e1.set === 4 && e1.list.length === 1 && e1.list[0][1] === kl + 1 && e1.list[0][2] === 4 && JSON.stringify(e1.moved) === '[0,4]' && e1.back === 4 && e1.viaSet === 0x18 && e1.has && JSON.stringify(e1.allAgain) === '[255,false]' && JSON.stringify(e1.off) === '[0,false]', e1);
  // the chooser: a right-click on the line's number
  const box = await pg.evaluate(l => { const r = editor.scroller.getBoundingClientRect(); return { x: r.left + 10, y: r.top + (editor.tops[l] + editor.tops[l + 1]) / 2 - editor.scroller.scrollTop }; }, kl);
  await pg.mouse.click(box.x, box.y, { button: 'right' }); await pg.waitForSelector('.bp-cogs', { timeout: 3000 }).catch(() => {});
  const m1 = await pg.evaluate(() => { const el = document.querySelector('.bp-cogs'); return el && { line: el.dataset.line, chips: [...el.querySelectorAll('[data-cog]')].map(c => [c.textContent, c.classList.contains('on')]), all: el.querySelector('[data-all]').classList.contains('on'), fixed: getComputedStyle(el).position }; });
  await pg.click('.bp-cogs [data-cog="1"]'); const m2 = await pg.evaluate(l => editor.breakpointCogs(l), kl);
  await pg.click('.bp-cogs [data-cog="2"]'); await pg.click('.bp-cogs [data-cog="1"]'); const m3 = await pg.evaluate(l => [editor.breakpointCogs(l), document.querySelector('.bp-cogs [data-all]').classList.contains('on')], kl);
  await pg.click('.bp-cogs [data-cog="2"]'); const m4 = await pg.evaluate(l => editor.breakpointCogs(l), kl);
  await pg.keyboard.press('Escape'); const m5 = await pg.evaluate(() => !document.querySelector('.bp-cogs'));
  await pg.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));      // (the gutter is drawn in a frame of its own: the pixels are read after it - without this the check failed one run in four on a fast machine)
  // the dot: one cog's is a pill in the cog's colour with a red rim - the red of the plain dot is not what fills it
  const px = await pg.evaluate(l => { const c = editor.canvas, dpr = c.width / c.clientWidth, y = Math.round(((editor.tops[l] + editor.tops[l + 1]) / 2 - editor.scroller.scrollTop) * dpr); const d = c.getContext('2d').getImageData(0, y - 2, Math.round(editor.gutterW * dpr), 5).data; let blue = 0, white = 0; for (let i = 0; i < d.length; i += 4) { if (d[i + 2] > d[i] + 60 && d[i + 2] > 150) blue++; if (d[i] > 235 && d[i + 1] > 235 && d[i + 2] > 235) white++; } return { blue, white }; }, kl);
  check('Breakpoints per cog, the chooser: a right-click on a line\'s number opens it for that line (eight chips 0..7 and Any cog; the breakpoint was for cog 2, so chip 2 is lit); a chip\'s click turns its cog on or off - 1 added, then 2 and 1 taken out: no cog left is "every cog" again and Any cog lights; 2 once more is cog 2 alone; Esc closes it; the dot in the gutter is then a pill in cog 2\'s colour with the cog\'s number in white',
    m1 && m1.line === String(kl + 1) && m1.chips.length === 8 && m1.chips.map(c => c[0]).join('') === '01234567' && JSON.stringify(m1.chips.filter(c => c[1]).map(c => c[0])) === '["2"]' && !m1.all && m1.fixed === 'fixed' && m2 === 6 && m3[0] === 0xFF && m3[1] === true && m4 === 4 && m5 && px.blue > 6 && px.white > 0, { m1, m2, m3, m4, m5, px });

  // ── the Virtual P1: count runs in cogs 1 and 2, the PASM program in cogs 3 and 4 ──
  await pg.evaluate(() => spin2vp2.simulate()); await pg.waitForFunction(() => spin2vp2.active, null, { timeout: 20000 });
  const a1 = await runs(4);
  await pg.evaluate(l => editor.setBreakpointCogs(l, 1 << 1), kl); const a2 = [await go(), await go(), await go()].map(s => s && s.cog);
  await pg.evaluate(([kl, al]) => { editor.toggleBreakpoint(kl); editor.setBreakpointCogs(al, 1 << 4); }, [kl, al]); const a3 = [await go(), await go(), await go()].map(s => s && s.cog);
  await pg.evaluate(l => editor.setBreakpointCogs(l, 1 << 3), al); const a4 = [await go(), await go()].map(s => s && s.cog);
  await pg.evaluate(l => editor.setBreakpointCogs(l, 0xFF), al); const a5 = new Set(); for (let q = 0; q < 6; q++) { const s = await go(); if (s) a5.add(s.cog); }
  await pg.evaluate(l => { editor.toggleBreakpoint(l); spin2vp2.stop(); }, al); await pg.waitForTimeout(300);
  check('Breakpoints per cog, the Virtual P1: the breakpoint on "k += by", which cogs 1 and 2 both run, set for COG 2 stops cog 2 every time (four stops, each "at a breakpoint"); changed to cog 1 while it is stopped, cog 1 every time; one on the PASM line "add acc, #1", which cogs 3 and 4 run, for cog 4 stops cog 4 only, for cog 3 cog 3 only; and for every cog again both come to it',
    JSON.stringify(a1) === JSON.stringify(['2:breakpoint', '2:breakpoint', '2:breakpoint', '2:breakpoint']) && JSON.stringify(a2) === '[1,1,1]' && JSON.stringify(a3) === '[4,4,4]' && JSON.stringify(a4) === '[3,3]' && a5.has(3) && a5.has(4) && a5.size === 2, { a1, a2, a3, a4, a5: [...a5] });

  // ── the Virtual P2 ──
  await open('bpcog.spin2', PC2);
  const kl2 = lineOf(PC2, /k \+= by/), al2 = lineOf(PC2, /add acc, #1/);
  await pg.evaluate(l => editor.setBreakpointCogs(l, 1 << 2), kl2);
  await pg.evaluate(() => spin2vp2.simulate()); await pg.waitForFunction(() => spin2vp2.active && spin2vp2.chip !== 'p1', null, { timeout: 20000 }).catch(() => {});
  const b1 = await runs(4);
  await pg.evaluate(l => editor.setBreakpointCogs(l, 1 << 1), kl2); const b2 = [await go(), await go(), await go()].map(s => s && s.cog);
  await pg.evaluate(([kl, al]) => { editor.toggleBreakpoint(kl); editor.setBreakpointCogs(al, 1 << 4); }, [kl2, al2]); const b3 = [await go(), await go(), await go()].map(s => s && s.cog);
  await pg.evaluate(l => editor.setBreakpointCogs(l, 1 << 3), al2); const b4 = [await go(), await go()].map(s => s && s.cog);
  await pg.evaluate(l => editor.setBreakpointCogs(l, 0x18), al2); const b5 = new Set(); for (let q = 0; q < 6; q++) { const s = await go(); if (s) b5.add(s.cog); }
  await pg.evaluate(() => spin2vp2.stop()); await pg.waitForTimeout(300);
  check('Breakpoints per cog, the Virtual P2: the same - "k += by" for cog 2 stops cog 2 every time and for cog 1 cog 1; the PASM line for cog 4 stops cog 4 only and for cog 3 cog 3 only; for cogs 3 AND 4 both come to it',
    JSON.stringify(b1) === JSON.stringify(['2:breakpoint', '2:breakpoint', '2:breakpoint', '2:breakpoint']) && JSON.stringify(b2) === '[1,1,1]' && JSON.stringify(b3) === '[4,4,4]' && JSON.stringify(b4) === '[3,3]' && b5.has(3) && b5.has(4) && b5.size === 2, { b1, b2, b3, b4, b5: [...b5] });
  check('Breakpoints per cog: no page errors', errs.length === 0, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1300, height: 900 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2500))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
