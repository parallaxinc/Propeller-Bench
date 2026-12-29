// (v260-pre38) THE AUDIT'S BATCH 4, room on short screens (findings 32, 37, 38): the top bar in one row at 1280 px, the Virtual chip's button as wide
// stopped as running, the bottom panel no more than 45% of the page by itself, and a strip window's "?" that folds its paragraph away, kept.
// Called from run.js; also alone: node tests/shortscreen-checks.js
const path = require('path');
const SRC = 'CON _clkfreq = 20_000_000\nPUB go() | i, k\n  repeat\n    k := qsin(1000, i++, 100)\n';
module.exports = async function shortScreenChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message)); await pg.setViewportSize({ width: 1280, height: 720 });
  const ready = () => pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2build);
  await pg.goto(DIST); await ready(); await pg.evaluate(() => { try { localStorage.removeItem('spin2.winhow'); } catch (e) {} });
  const bar = () => pg.evaluate(() => { const t = document.getElementById('toolbar'), k = [...t.children].filter(e => e.offsetParent && !e.classList.contains('grow')).map(e => e.getBoundingClientRect()), s = document.querySelector('#toolbar #tb-vgo').getBoundingClientRect() /* (v263-pre7: Run and Step, or Stop as wide as both) */, d = document.querySelector('#toolbar .tb-debug').getBoundingClientRect();
    return { h: t.offsetHeight, rows: new Set(k.map(r => Math.round((r.top + r.bottom) / 2 / 20))).size, right: Math.round(Math.max(...k.map(r => r.right))), sim: s.width, debug: Math.round(d.left) }; });
  const a = await bar();
  await pg.evaluate(async src => { PropellerBench.open('ss.spin2', src, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); editor.toggleBreakpoint(3); await spin2vp2.simulate({}); }, SRC);
  await pg.waitForFunction(() => spin2vp2.debug, null, { timeout: 30000 }); await pg.waitForTimeout(300); const b = await bar();
  check('the top bar at 1280 px is one row, before a run and during one, all of it on the page; the Virtual chip\'s button is as wide reading Run as Stop, and DEBUG beside it does not move', a.h < 50 && b.h < 50 && a.rows === 1 && b.rows === 1 && b.right <= 1280 && Math.abs(a.sim - b.sim) < 0.6 && a.debug === b.debug, { a, b });
  const room = await pg.evaluate(() => ({ panel: document.getElementById('buildpanel').offsetHeight, page: innerHeight, ed: Math.round(editor.scroller.getBoundingClientRect().height) }));
  check('stopped under the debugger on a 1280 x 720 screen the bottom panel has taken no more than 45% of the page by itself, and the editor keeps 250 px', room.panel <= room.page * 0.45 + 1 && room.panel >= 240 && room.ed >= 250, room);
  // the "?" of a strip window
  await pg.evaluate(() => document.getElementById('vp2-cordic').click()); await pg.waitForSelector('#sy-cordic .sy-q');
  const win = () => pg.evaluate(() => { const e = document.getElementById('sy-cordic'), h = e.querySelector('.sy-hint'), q = e.querySelector('.sy-q'), f = e.querySelector('.ps-foot'); return { H: Math.round(e.getBoundingClientRect().height), on: q.getAttribute('aria-pressed'), hint: h.getClientRects().length ? h.textContent.slice(0, 20) : '', pos: getComputedStyle(h).position, foot: f.innerText.trim().slice(0, 40) }; });
  const w0 = await win(); await pg.click('#sy-cordic .sy-q'); await pg.waitForTimeout(150); const w1 = await win();
  const cv = await pg.locator('#sy-cordic .sy-cv').boundingBox(); await pg.mouse.move(cv.x + cv.width * 0.6, cv.y + cv.height * 0.4); await pg.waitForTimeout(250); const w2 = await win(); await pg.mouse.move(4, 4); await pg.waitForTimeout(150); const w3 = await win();
  await pg.reload(); await ready(); await pg.evaluate(() => document.getElementById('vp2-cordic').click()); await pg.waitForSelector('#sy-cordic .sy-q'); await pg.waitForTimeout(200); const w4 = await win();
  await pg.click('#sy-cordic .sy-q'); await pg.waitForTimeout(150); const w5 = await win();
  check('a strip window\'s "?" (CORDIC): lit at first, with the paragraph on how to read the drawing; pressed, the paragraph and the footnote\'s sentence are away and the window is shorter; what is pointed at is then told in a box over what is below - the window keeps its height; the fold is kept over a reload; pressed again, it is lit again',
    w0.on === 'true' && /^A column a clock/.test(w0.hint) && w1.on === 'false' && w1.hint === '' && w1.H < w0.H - 40 && /^clock [\d,]+\.?$/.test(w1.foot) && /clock/.test(w2.hint) && w2.pos === 'absolute' && w2.H === w1.H && w3.hint === '' && w4.on === 'false' && w5.on === 'true', { w0, w1, w2, w3, w4, w5 });
  check('short screens: no error on the page', !errs.length, errs); await pg.evaluate(() => { try { localStorage.removeItem('spin2.winhow'); } catch (e) {} }); await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(); const ctx = await b.newContext(); let bad = 0;
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), (n, ok, d) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : ' ' + JSON.stringify(d))); });
  await b.close(); process.exit(bad ? 1 : 0);
})();
