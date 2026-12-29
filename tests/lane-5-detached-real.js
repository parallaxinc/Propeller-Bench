// LANE 5 OF THE COMFORT AUDIT (24 Dec 2026): THE BREADBOARD DETACHED INTO A REAL BROWSER WINDOW (src/popout.js) - its menus, its parts' properties, a knob in
// the hand and Ctrl+Z work there as in the page (rules A, H, and "everywhere alike"). NOT IN THE SUITE (it needs windows, as tests/popout-real.js does). Run:
//   xvfb-run -a -s "-screen 0 2560x1440x24" node tests/lane-5-detached-real.js        Exit code 1 if a check fails.
const path = require('path'); const { chromium } = require('playwright'); let n = 0, bad = 0;
const check = (name, ok, info) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n       ' + JSON.stringify(info))); };
const SRC = '{ breadboard\n  pot    P0 P1 GND 10k 50%\n  r      P8 a 220\n  led    a GND red\n  c      P4 GND 100n\n  switch P3 3V3\n}\nPUB go()\n  repeat\n    waitms(100)\n';
(async () => {
  const b = await chromium.launch({ headless: false, args: ['--window-size=1500,900'] }), ctx = await b.newContext({ viewport: null }), pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(process.env.LANE5_DIST || 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html')); await pg.waitForFunction(() => window.PropellerBench && window.spin2pop && window.spin2breadboard);
  await pg.evaluate(() => { const o = window.open; window.open = function (u, nm, f) { const w = o.call(window, u, nm, f); const m = /width=(\d+),height=(\d+)/.exec(f || ''); if (w && m) w.resizeTo(+m[1] + (w.outerWidth - w.innerWidth), +m[2] + (w.outerHeight - w.innerHeight)); return w; }; });
  const wait = ms => pg.waitForTimeout(ms), text = () => pg.evaluate(() => spin2project.top.buf.text);
  await pg.evaluate(t => PropellerBench.open('lane5pop.spin2', t, { top: true, replace: true }), SRC); await wait(300);
  await pg.evaluate(() => PropellerBench.tool('live_p2', { action: 'start' })); await pg.waitForFunction(() => spin2vp2.active && spin2vp2.state && spin2vp2.state.seconds > 0.02, null, { timeout: 20000 });
  await pg.evaluate(() => PropellerBench.tool('live_p2', { action: 'open', window: 'breadboard' })); await wait(800);
  const [pop] = await Promise.all([ctx.waitForEvent('page'), pg.evaluate(() => spin2pop.pop(document.getElementById('bb-win')) && 1)]); await wait(2200);
  pop.on('pageerror', e => errs.push('pop: ' + e.message));
  const hit = (kind, id) => pg.evaluate(([kind, id]) => { const h = spin2breadboard.hits.find(h => h.kind === kind && h.id === id); return h && { cx: h.cx, cy: h.cy, x: h.x, y: h.y, w: h.w, h: h.h }; }, [kind, id]);
  const now = (id, k) => pg.evaluate(([id, k]) => spin2breadboard.partNow(id, k), [id, k]);
  // [how many in the detached window, how many in the page behind it] (the page's own querySelectorAll finds a detached window's things too: src/popout.js - so by their document)
  const where = sel => Promise.all([pop.evaluate(s => document.querySelectorAll(s).length, sel), pg.evaluate(s => [...document.querySelectorAll(s)].filter(m => m.ownerDocument === document).length, sel)]);
  const colY = () => pop.evaluate(() => Math.round(document.querySelector('.bb-view').getBoundingClientRect().bottom - 30));
  check('lane 5 detached: the Breadboard is in a window of its own', await pop.evaluate(() => !!document.querySelector('#bb-win canvas')), null);
  // the menu
  await pop.click('.bb-add'); await wait(250); const m1 = await where('.bb-menu'); await pop.keyboard.press('Escape'); await wait(200); const m2 = await where('.bb-menu');
  await pop.click('.bb-add'); await wait(250); const g = await pop.evaluate(() => { const r = document.querySelector('.bb-view').getBoundingClientRect(); return { x: r.left + 40, y: r.top + 60 }; }); await pop.mouse.click(g.x, g.y); await wait(200); const m3 = await where('.bb-menu');
  check('lane 5 detached, A: the Add part menu opens IN THE DETACHED WINDOW, and is shut there by Esc and by a press on the picture', m1[0] === 1 && m1[1] === 0 && m2[0] + m2[1] === 0 && m3[0] + m3[1] === 0, { m1, m2, m3 });
  // a part's properties
  const p = await hit('part', 'R1'), t0 = await text(); await pop.mouse.click(p.cx, await colY(), { button: 'right' }); await wait(300); const p1 = await where('.bb-props');
  await pop.keyboard.type('470'); await pop.click('.mon-title'); await wait(250); const p2 = await where('.bb-props');
  await pop.mouse.click(p.cx, await colY(), { button: 'right' }); await wait(300); await pop.keyboard.type('470'); await pop.keyboard.press('Escape'); await wait(250); const p3 = await where('.bb-props');
  check('lane 5 detached, A: a part\'s properties open IN THE DETACHED WINDOW (not in the page behind it), and are left there by a press on the window\'s bar and by Esc - nothing written', p1[0] === 1 && p1[1] === 0 && p2[0] + p2[1] === 0 && p3[0] + p3[1] === 0 && (await text()) === t0, { p1, p2, p3, same: (await text()) === t0 });
  // a field of the properties: the app's own Cut / Copy / Paste, in the detached window, and the properties stay open under it
  { await pop.mouse.click(p.cx, await colY(), { button: 'right' }); await wait(300); const f = '.bb-props input:not([type="checkbox"])';
    await pop.evaluate(() => { window.__rc = null; document.addEventListener('contextmenu', ev => setTimeout(() => window.__rc = ev.defaultPrevented), { once: true, capture: true }); });
    await pop.click(f, { button: 'right' }); await wait(250); const f1 = await where('.field-menu'), refused = await pop.evaluate(() => window.__rc), items = await pop.evaluate(() => [...document.querySelectorAll('.field-menu button')].map(b => b.textContent.trim())), open1 = (await where('.bb-props'))[0];
    await pop.click('.field-menu button:has-text("Select all")'); await wait(150); const all = await pop.evaluate(f => { const x = document.querySelector(f); return !!x && document.activeElement === x && x.selectionStart === 0 && x.selectionEnd === x.value.length && x.value.length > 0; }, f);
    await pop.click(f, { button: 'right' }); await wait(200); await pop.keyboard.press('Escape'); await wait(150); const f2 = await where('.field-menu'), open2 = (await where('.bb-props'))[0];
    await pop.keyboard.press('Escape'); await wait(200); const p4 = await where('.bb-props');
    check('lane 5 detached, C: a right click in a field of the properties opens the app\'s Cut / Copy / Paste / Select all IN THE DETACHED WINDOW and the browser\'s menu is refused there; Select all works; Esc shuts the menu first, the properties next',
      f1[0] === 1 && f1[1] === 0 && refused === true && items.length === 4 && open1 === 1 && all && f2[0] + f2[1] === 0 && open2 === 1 && p4[0] + p4[1] === 0 && (await text()) === t0, { f1, refused, items, open1, all, f2, open2, p4 }); }
  // a knob in the hand, dropped by Esc
  const k = await hit('knob', 'POT1'), v0 = await now('POT1', 'pos'); await pop.mouse.move(k.cx, k.cy); await pop.mouse.down(); await pop.mouse.move(k.cx, k.cy - 60, { steps: 4 }); await wait(100); const mid = await now('POT1', 'pos'); await pop.keyboard.press('Escape'); await wait(100); const esc = await now('POT1', 'pos'); await pop.mouse.up();
  check('lane 5 detached, A: a knob dragged there and dropped by Esc is back where it was', Math.abs(mid - v0) > 0.2 && Math.abs(esc - v0) < 1e-9, { v0, mid, esc });
  // Delete and Ctrl+Z
  const c = await hit('part', 'C1'); await pop.mouse.click(c.cx, await colY()); await wait(150); await pop.keyboard.press('Delete'); await wait(300); const gone = !/c\s+P4 GND 100n/.test(await text()); await pop.keyboard.press('Control+z'); await wait(400); const back = (await text()) === SRC;
  check('lane 5 detached, H: Delete takes the selected part out and Ctrl+Z, pressed in the detached window, brings it back', gone && back, { gone, back });
  check('lane 5 detached, L: no error on either page', errs.length === 0, errs.slice(0, 4));
  await b.close(); console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
})();
