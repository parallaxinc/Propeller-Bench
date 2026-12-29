// v209: the Scope's markers are handles (Chip: "click and drag the 0V references for the traces and also the trigger
// point"). A channel's 0 V arrow at the left edge drags up and down, the trigger point along the top left and right,
// the trigger level at the right edge up and down; the boxes follow. Called from run.js; also alone.
const path = require('path');
module.exports = async function scopeDragChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2scope);
  await pg.evaluate(async () => { const B = PropellerBench;
    B.open('drag.spin2', 'CON _clkfreq = 20_000_000\nPUB go()\n  repeat\n    pintoggle(8)\n    waitms(1)\n', { replace: true });
    await B.tool('live_p2', { action: 'start' });
    await B.tool('live_p2', { action: 'scope_set', channels: [8, 9], time_div: 0.0005, volts_div: 1, trigger: { channel: 1, edge: 'rising', level: 1.5 }, mode: 'auto' });
    const S = spin2scope, c = S.config; c.ch[0].off = 0; c.ch[1].off = 0; c.pre = 50; S.set(c); });
  await pg.waitForTimeout(500);
  const box = await pg.evaluate(() => { const r = document.querySelector('#sc-win canvas').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
  const cfg = () => pg.evaluate(() => { const c = spin2scope.config, q = s => document.querySelector('#sc-win ' + s); return { off0: c.ch[0].off, off1: c.ch[1].off, pre: c.pre, level: c.trig.level, boxOff: q('.sc-row[data-i="0"] .sc-off').value, boxPre: q('.sc-pre').value, boxLevel: q('.sc-level').value }; });
  const drag = async (x0, y0, x1, y1) => { await pg.mouse.move(box.x + x0, box.y + y0); await pg.mouse.down(); await pg.mouse.move(box.x + (x0 + x1) / 2, box.y + (y0 + y1) / 2); await pg.mouse.move(box.x + x1, box.y + y1); await pg.mouse.up(); };
  const gy = box.h / 8, mid = box.h / 2, a = await cfg();
  // channel 2's 0 V goes down first, so the two arrows are apart; then channel 1's goes up two divisions
  await pg.evaluate(() => { const c = spin2scope.config; c.ch[1].off = 3; spin2scope.set(c); }); await pg.waitForTimeout(100);
  await drag(4, mid, 4, mid - 2 * gy); const b = await cfg();
  await drag(box.w / 2, 3, box.w * 0.2, 3); const c = await cfg();
  const yL = mid - (c.level - c.off0) / 1 * gy; await drag(box.w - 4, yL, box.w - 4, yL + gy); const d = await cfg();
  await drag(box.w / 2, mid, box.w / 2, mid - 2 * gy); const e = await cfg();
  await pg.evaluate(() => { spin2vp2.stop(); document.querySelector('#sc-win .x').click(); });
  check('the Scope\'s markers drag: channel 1\'s 0 V arrow at the left edge, dragged up two divisions, puts its 0 V at +2 div (its box says 2; channel 2 stays); the trigger point along the top, dragged from the middle to a fifth of the way across, makes it 20 % before; the trigger level arrow at the right edge, dragged down a division, lowers the level 1 V (at 1 V/div); a drag in the middle of the screen moves nothing',
    a.off0 === 0 && a.pre === 50 && Math.abs(b.off0 + 2) < 0.051 && b.off1 === 3 && Math.abs(+b.boxOff - 2) < 0.051 && c.pre === 20 && c.boxPre === '20' && Math.abs(d.level - (c.level - 1)) < 0.06 && +d.boxLevel === d.level
    && e.off0 === d.off0 && e.pre === d.pre && e.level === d.level && !errs.length, { a, b, c, d, e, errs });
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1200, height: 800 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got, null, 1).slice(0, 3000))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
