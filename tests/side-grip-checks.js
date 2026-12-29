// (v260-pre17) Chip, 23 Dec 2026: "The text is cut off with no ability to drag the divider left". The divider at the left of a
// debugger's panel, on both Virtual chips: drag, kept over a reload, a double-click; no divider without the panel; the
// pointers' notes whole. (The real P1's: board-ai-checks, on the simulated board.) Called from run.js; also alone.
const path = require('path');
const P2 = `CON _clkfreq = 20_000_000
VAR long total
PUB go() | i
  repeat i from 1 to 100000
    total += i
  repeat
`;
const P1 = P2.replace('CON _clkfreq = 20_000_000', 'CON _clkmode = xtal1 + pll16x\n    _xinfreq = 5_000_000').replace('PUB go() |', 'PUB go |');
module.exports = async function sideGripChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message)); await pg.setViewportSize({ width: 1300, height: 950 });
  const ready = () => pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2build && window.spin2sidegrip);
  await pg.goto(DIST); await ready(); await pg.evaluate(() => spin2sidegrip.vp2.set(0));
  const geo = () => pg.evaluate(() => { const b = s => document.querySelector(s).getBoundingClientRect(), g = document.querySelector('.vp2-body > .side-grip'), r = g.getBoundingClientRect(), t = document.getElementById('vp2-trace');
    const notes = [...document.querySelectorAll('#vp2-debug tr:has(.sy-ptr-go) td.h')], d = b('#vp2-debug');
    return { side: Math.round(b('.vp2-side').width), main: Math.round(b('.vp2-main').width), body: Math.round(b('.vp2-body').width), grip: r.width, x: r.left + 3, y: r.top + r.height / 2, trace: t.clientWidth, notes: notes.length, cut: notes.filter(n => n.scrollWidth > n.clientWidth + 1 || n.getBoundingClientRect().right > d.right + 1).length }; });
  const drag = async (g, dx) => { await pg.mouse.move(g.x, g.y); await pg.mouse.down(); await pg.mouse.move(g.x + dx / 2, g.y, { steps: 3 }); await pg.mouse.move(g.x + dx, g.y, { steps: 3 }); await pg.mouse.up(); await pg.waitForTimeout(150); };
  const stopAt = (ext, src) => pg.evaluate(async ([ext, src]) => { if (spin2vp2.active) await spin2vp2.stop(); PropellerBench.open('sg' + ext, src, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50));
    editor.breakpoints.clear(); editor.toggleBreakpoint(src.split('\n').findIndex(l => l.includes('total +='))); await spin2vp2.simulate({}); }, [ext, src]).then(() => pg.waitForFunction(() => spin2vp2.debug && document.querySelector('#vp2-debug .sy-ptr-go'), null, { timeout: 30000 }).catch(() => {}));
  for (const [who, ext, src] of [['the Virtual P2', '.spin2', P2], ['the Virtual P1', '.spin', P1]]) {
    await stopAt(ext, src); await pg.waitForTimeout(200);
    // (v264: the debug view is beside the code now; the panel's right side is the Terminal's - it is opened, and the divider is between the pins and it)
    if (await pg.evaluate(() => document.querySelector('.vp2-side').getBoundingClientRect().width === 0)) { await pg.click('#vp2-term'); await pg.waitForTimeout(250); }
    const a = await geo(); await drag(a, -200); const b = await geo(); await drag(b, -3000); const c = await geo(); await drag(c, 3000); const d = await geo();
    if (process.env.SHOT) await pg.screenshot({ path: '/tmp/side-narrow' + ext + '.png' });
    check(who + ': the divider at the left of the debugger\'s panel is dragged - the panel 200 px wider, the traces that much narrower; it stops with 160 px left to the traces, and at 220 px', a.grip === 6 && Math.abs(b.side - a.side - 200) <= 2 && Math.abs(a.main - b.main - 200) <= 2 && b.trace < a.trace - 190 && Math.abs(c.body - c.side - 160) <= 2 && Math.abs(d.side - 220) <= 2, { a, b, c, d });
    check(who + ': the notes beside the five pointers are whole at every width - they wrap, none is cut off', [a, b, c, d].every(g => g.notes === 5 && g.cut === 0) /* (v264: the pointers are in the column; More is on for the suite) */, { a, b, c, d });
    await pg.mouse.dblclick(d.x, d.y); await pg.waitForTimeout(150); const e = await geo(); check(who + ': a double-click on it gives the panel its usual width', Math.abs(e.side - a.side) <= 1, { a, e });
  }
  { const g = await geo(); await drag(g, -120); const w = (await geo()).side; await pg.reload(); await ready(); const off = await pg.evaluate(() => [...document.querySelectorAll('.side-grip')].map(x => x.getBoundingClientRect().width));
    await stopAt('.spin', P1); if (await pg.evaluate(() => document.querySelector('.vp2-side').getBoundingClientRect().width === 0)) { await pg.click('#vp2-term'); await pg.waitForTimeout(250); } const h = await geo(); check('the width dragged is kept over a reload, and with no panel there is no divider', Math.abs(h.side - w) <= 1 && off.every(x => x === 0), { w, h, off });
    await pg.evaluate(() => spin2sidegrip.vp2.set(0)); }
  check('the divider: no error on the page', !errs.length, errs); await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(); const ctx = await b.newContext(); let bad = 0;
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), (n, ok, d) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : ' ' + JSON.stringify(d))); });
  await b.close(); process.exit(bad ? 1 : 0);
})();
