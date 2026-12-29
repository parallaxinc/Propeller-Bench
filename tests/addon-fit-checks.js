// v243-pre8 (Chip, 9 Dec 2026, with a picture of an add-on's window with two scroll bars: "tell the AI creating the
// addon to size its window to avoid scroll bars. Needs to avoid them when detached, too."). An add-on's page is in a
// frame; the frame now grows to its page whenever the page is bigger (src/addonwin.js, FRAME_HEAD), in the app and in
// a detached browser window - where the frame's messages are passed on to the app (src/popout.js), without which a
// detached add-on was dead. Its detach and dock buttons sit by the close button.
// NEVER page.waitForFunction / page.close() on a detached window (see popout-checks.js). Called from run.js; also alone.
const path = require('path'), fs = require('fs');
const EX = fs.readFileSync(path.join(__dirname, 'addons', '74HC595.addon.txt'), 'utf8');
module.exports = async function addonFitChecks(ctx, DIST, check) {
  const at = EX.indexOf('window: `'); if (at < 0) { check('add-on fit: the example has a window', false, null); return; }
  // its page made too big for the size it asks for: 700 x 430 of content, Bench.size(300, 200)
  const BIG = EX.slice(0, at + 9) + '<div id="big" style="width:700px;height:430px;background:#234"></div><script>Bench.size(300,200)<\\/script>' + EX.slice(at + 9);
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.setViewportSize({ width: 1500, height: 900 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2addons && window.spin2pop);
  const e = (f, a) => pg.evaluate(f, a);
  const put = await e(s => PropellerBench.tool('addon', { action: 'put', source: s }), BIG);
  await e(() => PropellerBench.open('sr.spin2', 'PUB go()\n  repeat\n    waitms(100)\n\n{ addon 74HC595\n  SER=P8 SRCLK=P9 RCLK=P10\n}\n', { top: true, replace: true }));
  await e(() => PropellerBench.tool('addon', { action: 'window', name: '74HC595' }));
  await pg.waitForSelector('.ao-win .ao-frame', { state: 'attached', timeout: 15000 }).catch(() => {});
  await pg.waitForFunction(() => { const f = document.querySelector('.ao-win .ao-frame'); return f && f.offsetWidth >= 700 && f.offsetHeight >= 430; }, null, { timeout: 15000 }).catch(() => {});
  await pg.waitForTimeout(600);
  const fr = () => pg.frames().find(f => f !== pg.mainFrame() && f.parentFrame() === pg.mainFrame() && !f.isDetached());
  const inside = f => f.evaluate(() => ({ over: [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight], mode: window.Bench && Bench.data ? Bench.data.mode : null }));
  const a = await e(() => { const w = document.querySelector('.ao-win'), f = w.querySelector('.ao-frame'), h = w.querySelector('.vp2-analog-head'), k = [...h.children].filter(c => c.getBoundingClientRect().width > 0), x = h.querySelector('button.x'), r = el => el.getBoundingClientRect();
    return { frame: [f.offsetWidth, f.offsetHeight], win: [w.scrollWidth - w.clientWidth, w.scrollHeight - w.clientHeight], order: k.slice(-3).map(c => c.className.split(' ').find(n => /pop-btn|dock-btn|^x$/.test(n)) || c.className),
      gap: Math.round(r(k[k.length - 3]).left - r(k[k.length - 4]).right), xRight: Math.round(r(h).right - r(x).right), between: Math.round(r(x).left - r(k[k.length - 3]).left) }; });
  const ai = fr() ? await inside(fr()) : null;
  check('add-on fit, in the app: an add-on whose page is 700 x 430 and asks for 300 x 200 does not get scroll bars - its frame is grown to the page (nothing left over inside it, and the window itself not scrolled); its detach and dock buttons are at the right by the close button, the free room to their left',
    put && put.ok && a.frame[0] >= 700 && a.frame[1] >= 430 && a.frame[0] < 760 && ai && ai.over[0] <= 1 && ai.over[1] <= 1 && a.win[0] <= 0 && a.win[1] <= 0 && a.order.join() === 'pop-btn,dock-btn,x' && a.gap > 100 && a.xRight < 14 && a.between < 72 /* (v261-pre3: the title bar's buttons are 22 x 20, side by side - detach's left is 60 px before close's; it was under 60) */, { put: put && put.ok, a, ai });
  // ── detached ──
  const [pop] = await Promise.all([ctx.waitForEvent('page'), pg.evaluate(() => document.querySelector('.ao-win .pop-btn').click())]);
  for (let i = 0; i < 80; i++) { if (await pop.evaluate(() => !!document.querySelector('.ao-win .ao-frame')).catch(() => false)) break; await new Promise(r => setTimeout(r, 50)); }
  await pg.waitForTimeout(1500);
  const pf = pop.frames().find(f => f !== pop.mainFrame());
  let di = null; for (let i = 0; i < 40 && pf; i++) { di = await inside(pf).catch(() => null); if (di && di.mode) break; await new Promise(r => setTimeout(r, 100)); }
  const d = await pop.evaluate(() => { const f = document.querySelector('.ao-win .ao-frame'); return { frame: [f.offsetWidth, f.offsetHeight], asks: window.__asks || null }; }).catch(() => null);
  check('add-on fit, detached: in its own browser window the add-on\'s page is alive - the frame\'s messages reach the app and the app\'s data reaches the page (it knows its mode) - and the frame is still as big as its page, nothing left over',
    d && di && di.mode === 'setup' && d.frame[0] >= 700 && d.frame[1] >= 430 && di.over[0] <= 1 && di.over[1] <= 1, { d, di });
  await Promise.all([pop.waitForEvent('close').catch(() => {}), pop.evaluate(() => window.close()).catch(() => {})]); await pg.waitForTimeout(700);
  const back = await e(() => !!document.querySelector('.ao-win .ao-frame')); let bi = null; for (let i = 0; i < 40; i++) { const f = fr(); bi = f ? await inside(f).catch(() => null) : null; if (bi && bi.mode) break; await pg.waitForTimeout(100); }
  check('add-on fit: closed, the window is back in the app with its page alive again; no page error', back && bi && bi.mode === 'setup' && errs.length === 0, { back, bi, errs });
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1200, height: 800 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2400))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
