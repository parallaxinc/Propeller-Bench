// LANE 2 OF THE COMFORT AUDIT (25 Dec 2026), stage 10: THE NEWCOMER'S FAULTS IN THE EDITOR AND VALUES (LANES\FINDINGS-9.md, lane 9).
//   stopper 7  "Values on a program with no variable: nothing shows and nothing says why ... A PERSON THINKS: Values does not work." Now a note stands over the
//              code's corner while Values is on ("no variables in this file"), left of the minimap, and the status line says it once.
//   h09        "With Values on, a stop or a step scrolls the code so that its first line or two are out of sight, though the file is five lines and the editor
//              has room." At the very top of the file the top stays when the boxes' room comes over the lines.
// Both on the Virtual P2 and the Virtual P1 (the real P1's Values is the same code: src/values.js refresh, src/editor.js setValuesMode).
// It runs alone: node tests/lane-2-newcomer-checks.js   (the integrator registers it)
const path = require('path');
const NONE2 = 'PUB go()\n  repeat\n    pintoggle(0 addpins 7)\n    waitms(100)\n', ONE2 = 'PUB go() | x\n  repeat\n    pinwrite(0 addpins 7, x++)\n    waitms(100)\n';
const NONE1 = 'CON _clkmode = xtal1 + pll16x, _xinfreq = 5_000_000\nPUB go\n  repeat\n    waitcnt(0)\n'.replace('waitcnt(0)', 'next'), ONE1 = 'CON _clkmode = xtal1 + pll16x, _xinfreq = 5_000_000\nPUB go | x\n  repeat\n    x++\n';
module.exports = async function lane2NewcomerChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message)); await pg.setViewportSize({ width: 1366, height: 768 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2build && window.spin2values);
  const wait = ms => pg.waitForTimeout(ms), e = (f, a) => pg.evaluate(f, a), row = (chip, rule, thing, ok, got) => check(`lane 2, the newcomer's faults, the Virtual ${chip}, rule ${rule}: ${thing}`, !!ok, got);
  const run = (name, src, bp) => e(async ([name, src, bp]) => { if (spin2vp2.active) await spin2vp2.stop(); spin2values.set(false); PropellerBench.open(name, src, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); editor.breakpoints.clear(); if (bp !== null) editor.toggleBreakpoint(bp); editor.scroller.scrollTop = 0; await spin2vp2.simulate({}); }, [name, src, bp]);
  const look = () => e(() => ({ note: (editor.valueMarks && editor.valueMarks.note) || '', boxes: (editor._valRects || []).length, status: (document.getElementById('bp-status') || {}).textContent || '', top: editor.scroller.scrollTop, fits: editor.tops[editor.buf.lineCount] <= editor.scroller.clientHeight, stopped: !!spin2vp2.debug, edge: Math.round(editor.mm.getBoundingClientRect().left - editor.scroller.getBoundingClientRect().left) }));
  for (const [chip, ext, none, one] of [['P2', '.spin2', NONE2, ONE2], ['P1', '.spin', NONE1, ONE1]]) {
    // ── nothing to show is said ──
    await run('blink' + ext, none, null); await wait(1500); await e(() => spin2values.set(true)); await wait(1300); const a = await look();
    row(chip, 'L', 'Values on a program with no variable: a note over the code says "no variables in this file", and the status line says it once, with what would have a value', a.note === 'no variables in this file' && a.boxes === 0 && /nothing to show/.test(a.status) && /VAR or DAT name/.test(a.status), a);
    // the note is drawn left of the minimap (it was measured from the canvas's own edge and lay half under it): its right end, from the picture's pixels
    { const px = await e(async () => { const c = editor.canvas, dpr = c.width / c.clientWidth, x = c.getContext('2d'), edge = editor.scroller.clientWidth - editor.mmWidth, line = () => x.getImageData(0, Math.round(14 * dpr), c.width, 1).data;
        const m = editor.valueMarks, with_ = line(); editor.setValueMarks({ ...m, note: '' }); editor.draw(); const without = line(); editor.setValueMarks(m); editor.draw();      // (where the picture differs with the note and without it: the note)
        let left = 1e9, right = -1; for (let i = 0; i < c.width; i++) if (with_[i * 4] !== without[i * 4] || with_[i * 4 + 1] !== without[i * 4 + 1] || with_[i * 4 + 2] !== without[i * 4 + 2]) { if (i / dpr < left) left = i / dpr; if (i / dpr > right) right = i / dpr; } return { edge, left: Math.round(left), right: Math.round(right) }; });
      row(chip, '9', 'the note stands wholly left of the minimap', px.right > 0 && px.right <= px.edge && px.right >= px.edge - 14 && px.left < px.right - 100, px); }
    await e(() => { window.spin2build.setStatus('something else', 'ok'); }); await wait(1500); const a2 = await look();
    row(chip, 'G L', 'it is said ONCE: the status line is not taken again at the next readings, and the note stays', a2.status === 'something else' && a2.note === 'no variables in this file', a2);
    await run('one' + ext, one, null); await wait(1500); await e(() => spin2values.set(true)); await wait(1300); const b = await look();
    row(chip, 'L', 'with a variable in the program: boxes, no note, nothing said', b.boxes >= 1 && !b.note && !/nothing to show/.test(b.status), b);
    // ── the top of a short file stays ──
    await run('one' + ext, one, chip === 'P2' ? 2 : 3); await pg.waitForFunction(() => spin2vp2.debug, null, { timeout: 15000 }).catch(() => {}); await wait(600); const s0 = await look(); await e(() => spin2values.set(true)); await wait(1000); const s1 = await look(); const tops = [];
    for (let i = 0; i < 3; i++) { await e(() => { const b = document.getElementById('vp2-step') || [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Step'); b.click(); }); await wait(800); tops.push((await look()).top); }
    await e(() => spin2values.set(false)); await wait(500); const s2 = await look();
    row(chip, 'G 9', 'a five-line program stopped at its breakpoint, Values turned on, three steps, Values off: the first line stays at the top throughout (the file is shorter than the editor)', s0.stopped && s0.top === 0 && s1.fits && s1.top === 0 && s1.boxes >= 1 && tops.every(t => t === 0) && s2.top === 0, { stopped: s0, valuesOn: s1, steps: tops, valuesOff: s2 });
    // (stage 13; the newcomer's p04: "with Values on, a stop scrolls the code so its first lines are out of sight - lines 1 and 2 are gone, with half the editor empty
    // below") THE OTHER ORDER: Values on first, the cursor left on the file's last line, then a run to a breakpoint. The page was held by the cursor's line and
    // went 51 px up on the P2 and 164 on the P1 (four lines gone). At a stop it is held by its top, and at the very top the top stays. (On the P1 the call path's
    // bar has by then put the page 28 px down - src/callpath.js room(), lane 3's - so line 1 is under it: the page's top line is the second, and stays the second.)
    { const src7 = chip === 'P2' ? one : 'CON _clkmode = xtal1 + pll16x, _xinfreq = 5_000_000\nPUB go | i\n  dira[16..23]~~\n  repeat\n    !outa[16]\n    i++\n    waitcnt(clkfreq / 10 + cnt)\n', bp = chip === 'P2' ? 2 : 5;
      await e(async ([n, s, bp]) => { if (spin2vp2.active) await spin2vp2.stop(); spin2values.set(false); PropellerBench.open(n, s, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); editor.breakpoints.clear(); const L = editor.buf.lineCount - 1; editor.setSelection({ line: L, ch: 0 }, { line: L, ch: 0 }); editor.scroller.scrollTop = 0; spin2values.set(true); editor.toggleBreakpoint(bp); await spin2vp2.simulate({}); }, ['order' + ext, src7, bp]);
      await pg.waitForFunction(() => spin2vp2.debug, null, { timeout: 15000 }).catch(() => {}); await wait(1300);
      const o = await e(() => ({ top: Math.round(editor.scroller.scrollTop), topLine: editor.lineAtY(editor.scroller.scrollTop) + 1, stoppedAt: editor.debugLine + 1, stoppedInSight: editor.tops[editor.debugLine] >= editor.scroller.scrollTop && editor.tops[editor.debugLine + 1] <= editor.scroller.scrollTop + editor.scroller.clientHeight, boxes: (editor._valRects || []).length, path: document.getElementById('callpath').offsetHeight }));
      row(chip, 'G 9', 'Values on first, the cursor on the last line, then a run to a breakpoint: the page is not taken away to hold the cursor\'s line - its top line is the first (the second where the call path\'s bar has put it 28 px down), the stopped line in sight', o.boxes >= 1 && o.topLine <= 2 && o.top <= 46 && o.stoppedInSight && (chip === 'P1' || o.top === 0), o); }
    // a long file, the cursor's line far down: it is the cursor's line that keeps its place, as before
    { const long = one + Array.from({ length: 120 }, (_, i) => (chip === 'P2' ? `PRI m${i}() | a\n  a := ${i}\n` : `PRI m${i} | a\n  a := ${i}\n`)).join('');
      await run('long' + ext, long, chip === 'P2' ? 2 : 3); await pg.waitForFunction(() => spin2vp2.debug, null, { timeout: 15000 }).catch(() => {}); await wait(600);
      const y = l => e(l => Math.round(editor.tops[l] + editor._lineHeight(l) - editor.scroller.scrollTop), l); await e(() => { editor.setSelection({ line: 90, ch: 0 }, { line: 90, ch: 0 }); editor.scroller.scrollTop = editor.tops[80]; }); await wait(300); const y0 = await y(90), t0 = (await look()).top; await e(() => spin2values.set(true)); await wait(900); const y1 = await y(90), t1 = (await look()).top;
      row(chip, 'G', 'in a long file scrolled down, Values turned on: the cursor\'s line keeps its place on the screen (the page moves under it), as before', t0 > 0 && t1 > t0 && Math.abs(y1 - y0) <= 1, { top: [t0, t1], cursorLineBottom: [y0, y1] }); }
    await e(async () => { spin2values.set(false); if (spin2vp2.active) await spin2vp2.stop(); }); }
  // (v262; lane 8, turn 19: "Values lit with no run says nothing - yours to say whether it should". MY READING, built: it says so once, quietly, in the page's
  // own status line - when it is turned on BY HAND with nothing running; not while a program runs, and not when the page itself turns it on)
  { await e(async () => { if (spin2vp2.active) await spin2vp2.stop(); spin2values.set(false); }); await wait(300); const diag = () => e(() => (document.getElementById('st-diag') || {}).textContent || '');
    const before = await diag(); await pg.keyboard.press('Control+Shift+U'); await wait(500); const byKey = await diag(), lit = await e(() => spin2values.on); await pg.keyboard.press('Control+Shift+U'); await wait(200);
    await e(() => { window.benchSay('x', 'ok', 0.05); }); await wait(300); await e(() => spin2values.set(true)); await wait(500); const byPage = await diag(); await e(() => spin2values.set(false));
    await e(async s => { PropellerBench.open('one.spin2', s, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); await spin2vp2.simulate({}); }, ONE2); await wait(1200); await e(() => { window.benchSay('x', 'ok', 0.05); }); await wait(300); await pg.keyboard.press('Control+Shift+U'); await wait(700); const running = await diag(), boxes = await e(() => (editor._valRects || []).length);
    check('lane 2, Values turned on with nothing running, rule L: turned on by hand (Ctrl+Shift+U) the status line says once when the values will come; turned on by the page it says nothing; turned on while a program runs it says nothing and the boxes are there', !/Values is on/.test(before) && lit && /Values is on: the values show over the names when a program runs or is stopped\./.test(byKey) && !/Values is on/.test(byPage) && !/Values is on/.test(running) && boxes >= 1, { before, byKey, byPage, running, boxes });
    await e(async () => { spin2values.set(false); if (spin2vp2.active) await spin2vp2.stop(); }); }
  check('lane 2, the newcomer\'s faults: the page threw no error', errs.length === 0, errs.slice(0, 3));
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2400))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
