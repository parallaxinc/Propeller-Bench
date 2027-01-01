// (v269-pre4; the interface audit's 42) THE PROOF THAT A RULE MOVED OVER TO THE NAMES LOOKS THE SAME: every element's colours, edges, outline, text size,
// font and corners in the four themes, as JSON. Run it on the build BEFORE the move and on the build AFTER, then compare the two files line by line
// (node tools/look-same.js DIST.html OUT.json; the page: a Spin2 program stopped at its first line, six chip windows, Chips..., the Scope). Any
// difference is a fault of the move. 3,067 elements x 4 themes were the same for the frame and the one set of controls.
const { chromium } = require('playwright');
(async () => {
  const DIST = 'file://' + process.argv[2], out = process.argv[3];
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1920, height: 1080 } });
  const pg = await ctx.newPage(); pg.on('pageerror', e => console.log('PAGE ERROR', e.message));
  await pg.goto(DIST); await pg.evaluate(() => { for (const k of Object.keys(localStorage)) if (/^spin2\./.test(k)) localStorage.removeItem(k); }); await pg.goto(DIST);
  await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2build && window.spin2sys);
  await pg.evaluate(async () => { PropellerBench.open('eq.spin2', 'VAR\n  long count, total\nPUB main() | i\n  repeat\n    count++\n    total += count\n', { top: true, replace: true }); await new Promise(r => setTimeout(r, 300)); await spin2vp2.simulate({ step: true }); });
  await pg.waitForFunction(() => spin2vp2.active, null, { timeout: 30000 }).catch(() => {}); await pg.waitForTimeout(1200);
  await pg.evaluate(() => { for (const k of ['mem', 'hub', 'pinmap', 'exec', 'flash', 'cordic']) spin2sys.open(k, 0, k === 'mem' ? { space: 'hub', addr: 0 } : undefined); }); await pg.waitForTimeout(1200);
  await pg.evaluate(() => { const c = document.getElementById('vp2-chips'); if (c) c.click(); const s = document.getElementById('vp2-scope'); if (s) s.click(); }); await pg.waitForTimeout(900);
  const res = {};
  for (const th of ['', 'app-contrast', 'app-light', 'app-light-contrast']) {
    await pg.evaluate(t => { const h = document.documentElement; h.classList.remove('app-contrast', 'app-light', 'app-light-contrast'); if (t) h.classList.add(t); }, th); await pg.waitForTimeout(300);
    res[th || 'dark'] = await pg.evaluate(() => { const P = ['color', 'backgroundColor', 'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor', 'outlineColor', 'fontSize', 'fontFamily', 'borderTopLeftRadius', 'borderBottomRightRadius', 'borderTopWidth'];
      const out = []; for (const e of document.querySelectorAll('body *')) { if (e.closest('canvas, svg, script, style')) continue; const cs = getComputedStyle(e); out.push(e.tagName + (e.id ? '#' + e.id : '') + '.' + String(e.className && e.className.baseVal === undefined ? e.className : '').replace(/\s+/g, '.') + '|' + P.map(p => cs[p]).join('|')); } return out; });
    console.log(th || 'dark', res[th || 'dark'].length, 'elements');
  }
  require('fs').writeFileSync(out, JSON.stringify(res)); await b.close();
})().catch(e => { console.error(e); process.exit(1); });
