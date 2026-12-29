// LANE 5 OF THE COMFORT AUDIT (24 Dec 2026): THE BOARD'S PANELS (Board > Chips..., Boot from...) AND THE LIVE SCHEMATIC, held to STYLE-GUIDE section 11.
// (The panels' code is src/vp2.js, lane 4's: what is checked here is what their markup and styles give - the rows, the sizes, the three ways out - so that
// a change there is seen. The live schematic's drag is src/liveschem.js.)
// Alone: node tests/lane-5-board-checks.js   (not registered in run.js: the integrator does that)
const path = require('path'), fs = require('fs');
module.exports = async function lane5BoardChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.setViewportSize({ width: 1366, height: 640 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2breadboard && window.spin2liveschem);
  const e = (f, a) => pg.evaluate(f, a), wait = ms => pg.waitForTimeout(ms);
  const poll = async (f, ms = 8000) => { const t0 = Date.now(); let v; while (Date.now() - t0 < ms) { try { v = await f(); } catch { v = null; } if (v) return v; await wait(120); } return v; };
  await e(t => PropellerBench.open('lane5bd.spin2', t, { top: true, replace: true }), 'PUB go()\n  repeat\n    waitms(100)\n'); await wait(200);
  const openPop = async btn => { await pg.click('#tbm-vboard .tb-menu-btn'); await wait(120); await pg.click('#' + btn); await wait(250); };

  // ── the panels, on a 1366 x 640 page ──
  for (const [btn, pop, name] of [['vp2-chips', 'vp2-chips-pop', 'Chips'], ['vp2-bootcfg', 'vp2-boot-pop', 'Boot from']]) {
    await openPop(btn);
    const d = await e(pop => { const p = document.getElementById(pop), r = p.getBoundingClientRect(), ctl = [...p.querySelectorAll('button, select, input:not([type=radio])')].filter(x => x.offsetParent).map(x => { const q = x.getBoundingClientRect(); return [x.id || x.textContent.slice(0, 12), Math.round(q.width), Math.round(q.height)]; });
      return { open: !p.hidden, inPage: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, over: [p.scrollWidth - p.clientWidth, p.scrollHeight - p.clientHeight], small: ctl.filter(c => c[1] < 20 || c[2] < 20), n: ctl.length }; }, pop);
    await pg.keyboard.press('Escape'); await wait(150); const esc = await e(pop => document.getElementById(pop).hidden, pop);
    await openPop(btn); await pg.mouse.click(300, 400); await wait(150); const out = await e(pop => document.getElementById(pop).hidden, pop);
    await openPop(btn); await pg.click('#tbm-view .tb-menu-btn'); await wait(150); const other = await e(pop => document.getElementById(pop).hidden, pop); await pg.keyboard.press('Escape'); await wait(100); await pg.mouse.click(300, 400); await wait(100);
    check(`lane 5 board, ${name}…: on a 1366 x 640 page the panel is wholly on the page with no scroll bar, every drop-down and button 20 px high or more - and it is left three ways: Esc, a press elsewhere, a press on another menu`,
      d.open && d.inPage && d.over[0] <= 0 && d.over[1] <= 0 && !d.small.length && d.n >= 3 && esc && out && other, { d, esc, out, other });
  }
  // Boot from: a row is the target
  { await openPop('vp2-bootcfg');
    const rows = await e(() => [...document.querySelectorAll('#vp2-boot-pop .vp2-bootmodes label')].map(l => { const r = l.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, on: l.querySelector('input').checked, v: l.querySelector('input').value, cur: getComputedStyle(l).cursor }; }));
    const gaps = rows.slice(1).map((r, i) => Math.round((r.y - (rows[i].y + rows[i].h)) * 10) / 10), was = rows.find(r => r.on), to = rows.find(r => !r.on && r.v !== (was && was.v));
    await pg.mouse.click(to.x + to.w - 4, to.y + to.h - 2); await wait(150); const now = await e(() => (document.querySelector('#vp2-boot-pop input[name="vp2-bootmode"]:checked') || {}).value);
    if (was) { await pg.mouse.click(was.x + 30, was.y + 3); await wait(150); }
    const back = await e(() => (document.querySelector('#vp2-boot-pop input[name="vp2-bootmode"]:checked') || {}).value);
    check('lane 5 board, Boot from…, B and E: each way to boot is a row 20 px high, the rows touching (no dead strip between two), the hand over it - a press at the far right end of a row, at its very foot, chooses it, and a press on the first row\'s top edge chooses that one back',
      rows.length === 5 && rows.every(r => r.h >= 20 && r.cur === 'pointer' && r.w > 300) && gaps.every(g => g <= 0.5) && now === to.v && (!was || back === was.v), { rows: rows.map(r => [Math.round(r.w), r.h, r.cur]), gaps, now, to: to.v, back });
    await pg.keyboard.press('Escape'); await wait(100);
  }

  // ── the live schematic: a drawn pot in the hand is dropped by Esc ──
  { const PT = fs.readFileSync(path.join(__dirname, 'fixtures', 'schematic', 'Pot_Schematic.spin2'), 'utf8');
    await pg.setViewportSize({ width: 1600, height: 1000 });
    await e(t => PropellerBench.open('Pot_Schematic.spin2', t, { top: true, replace: true }), PT); await wait(500);
    await e(() => { if (spin2liveschem.amps) spin2liveschem.setAmps(false); document.querySelector('#vp2-run').click(); window.editor.scroller.scrollTop = 0; });
    const see = () => e(() => { const s = window.editor.liveSchematic ? window.editor.liveSchematic() : null; if (!s) return null; const o = []; for (const [, v] of s.lines) for (const q of v.labels) o.push(q.text.trim() + '@' + q.side); return o; });
    const spot = (find, dc) => e(([find, dc]) => { const ed = window.editor, L = ed.buf.lines, r = L.findIndex(l => l.includes(find)), c = L[r].indexOf(find) + dc, R = ed.scroller.getBoundingClientRect(), cell = ed.adv * ed.fontSize; return { x: R.left + ed.gutterW + ed.padLeft + (c + 0.5) * cell - ed.scroller.scrollLeft, y: R.top + ed.tops[r] + ed._lineHeight(r) / 2 - ed.scroller.scrollTop }; }, [find, dc]);
    const pos = () => e(() => spin2breadboard.partNow('POT1', 'pos'));
    const p0 = await poll(async () => { const o = await see(); return o && o.includes('50%@under') ? o : null; }, 15000), at = await spot('\uF0BC\uF0BA', 0), v0 = await pos(), t0 = await e(() => window.editor.text), sel0 = await e(() => JSON.stringify(window.editor.sel));
    await pg.mouse.move(at.x, at.y); await pg.mouse.down(); await pg.mouse.move(at.x + 30, at.y, { steps: 3 }); await pg.mouse.move(at.x + 60, at.y, { steps: 3 }); await wait(120); const mid = await pos();
    await pg.keyboard.press('Escape'); await wait(150); const esc = await pos(); await pg.mouse.move(at.x + 90, at.y, { steps: 3 }); await wait(100); const still = await pos(); await pg.mouse.up(); await wait(200); const end = await pos();
    const p1 = await poll(async () => { const o = await see(); return o && o.includes('50%@under') ? o : null; }, 5000);
    check('lane 5 live schematic, A: a drawn pot dragged 60 px (50% to 90%) and dropped by Esc is back at 50% - the mouse, still held, moves it no more, letting go does nothing, "50%" is written under it again; the text and the cursor are as they were',
      !!p0 && Math.abs(v0 - 0.5) < 1e-9 && mid > 0.8 && Math.abs(esc - 0.5) < 1e-9 && Math.abs(still - 0.5) < 1e-9 && Math.abs(end - 0.5) < 1e-9 && !!p1 && (await e(() => window.editor.text)) === t0 && (await e(() => JSON.stringify(window.editor.sel))) === sel0, { v0, mid, esc, still, end, p1: !!p1 });
    await e(() => spin2vp2.stop());
  }
  check('lane 5 board, L: no error on the page through all of it', errs.length === 0, errs.slice(0, 4));
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] }), ctx = await b.newContext({ viewport: { width: 1366, height: 640 } });
  let n = 0, bad = 0; const check = (name, ok, info) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n       ' + JSON.stringify(info))); };
  try { await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); } catch (x) { bad++; console.log('FAIL the unit threw: ' + (x && x.stack || x)); }
  console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
