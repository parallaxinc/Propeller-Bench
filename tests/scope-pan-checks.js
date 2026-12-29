// v216: looking back on the Scope. Stopped (or the chip paused), a drag on the screen scrolls the record left and
// right and the wheel zooms about the time under the pointer; Run goes back to live. Both chips. Called from run.js;
// also alone.
const path = require('path');
module.exports = async function scopePanChecks(ctx, DIST, check) {
  for (const chip of ['p2', 'p1']) {
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
    await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2scope);
    await pg.evaluate(async chip => { const B = PropellerBench;
      if (chip === 'p2') B.open('pan.spin2', 'CON _clkfreq = 20_000_000\nPUB go()\n  repeat\n    pintoggle(8)\n    waitms(1)\n', { replace: true });
      else B.open('pan.spin', 'CON _clkmode = xtal1 + pll16x\n    _xinfreq = 5_000_000\nPUB go\n  dira[8]~~\n  repeat\n    !outa[8]\n    waitcnt(clkfreq / 1000 + cnt)\n', { replace: true });
      await B.tool('live_p2', { action: 'start' });
      await B.tool('live_p2', { action: 'scope_set', channels: [8], time_div: 0.001, volts_div: 1, trigger: { channel: 1, edge: 'rising', level: 1.5 }, mode: 'normal' });
      for (let i = 0; i < 80; i++) { await new Promise(r => setTimeout(r, 150)); const s = await B.tool('live_p2', { action: 'scope' }); if (s.triggered && spin2scope.capture && spin2scope.capture.from > 0.03) break; }
      document.querySelector('#sc-win .sc-run').click(); }, chip);                      // (Stop)
    await pg.waitForTimeout(400);
    const box = await pg.evaluate(() => { const r = document.querySelector('#sc-win canvas').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
    const st = () => pg.evaluate(() => { const c = spin2scope.capture, k = c.ch[0], col = i => (k.mn[i] + k.mx[i]) / 2; let e = -1; for (let i = 1; i < c.cols; i++) if (col(i - 1) < 1.5 && col(i) >= 1.5) { e = i; break; }
      return { from: c.from, to: c.to, span: c.to - c.from, trig: c.trig, view: spin2scope.view, tdiv: spin2scope.config.tdiv, rise: e < 0 ? null : c.from + (c.to - c.from) * (e + 0.5) / c.cols, info: document.querySelector('#sc-win .sc-info').textContent }; });
    const a = await st();
    // drag the screen a quarter of its width to the right: the window moves a quarter of its span EARLIER
    await pg.mouse.move(box.x + box.w * 0.5, box.y + box.h * 0.5); await pg.mouse.down(); await pg.mouse.move(box.x + box.w * 0.6, box.y + box.h * 0.5); await pg.mouse.move(box.x + box.w * 0.75, box.y + box.h * 0.5); await pg.mouse.up();
    await pg.waitForTimeout(400); const b = await st();
    // the wheel, forward, with the pointer on a rising edge: time/div steps down and that edge stays under the pointer
    const fx = (b.rise - b.from) / b.span; await pg.mouse.move(box.x + box.w * fx, box.y + box.h * 0.5); await pg.mouse.wheel(0, -100);
    await pg.waitForTimeout(400); const c = await st(), under = c.from + fx * c.span;
    await pg.evaluate(() => document.querySelector('#sc-win .sc-run').click()); await pg.waitForTimeout(700); const d = await st();
    await pg.evaluate(() => { spin2vp2.stop(); document.querySelector('#sc-win .x').click(); });
    check(`the Scope, looking back (${chip.toUpperCase()}): stopped, a drag of a quarter of the screen to the right shows a quarter of the window earlier (the trigger time kept, the line under the screen says "Looking back"); the wheel forward with the pointer on a rising edge halves time/div and keeps that edge under the pointer; Run goes back to live`,
      a.view === null && /drag the screen to scroll back/.test(a.info) && Math.abs((a.from - b.from) - a.span / 4) < a.span * 0.01 && Math.abs(b.span - a.span) < 1e-9 && b.trig === a.trig && /^Looking back/.test(b.info)
      && c.tdiv === b.tdiv / 2 && Math.abs(under - b.rise) < c.span * 0.01 && c.rise !== null && d.view === null && !/^Looking back/.test(d.info) && !errs.length, { a, b, c, under, d, errs });
    await pg.close();
  }
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1200, height: 800 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got, null, 1).slice(0, 3000))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
