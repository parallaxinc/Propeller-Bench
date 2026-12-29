// (v259-pre11) THE FLYING NAME LANDS ON THE NAME, ALSO WHEN IT LEAVES OR REACHES A LINE WITH SOLVE'S WORKING LINE UNDER IT. Chip, 21 Dec 2026: "When
// Step & Solve goes into a child object, it lands the child's method name about 1/4 character too high." The name's picture was as tall as the line it
// left, the room of the working line with it, and was pressed into the height of the line it came to. Here: from the two boxes of each
// flight (P the call's, C the declaration's), where the letters - painted in P's box - have their baseline in C's, against the editor's own there.
// Called from run.js; also alone: node tests/fly-room-checks.js
const path = require('path');
module.exports = async function flyRoomChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message)); await pg.setViewportSize({ width: 1400, height: 900 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2project && window.spin2build);
  const T = 'CON _clkmode = xtal1 + pll16x, _xinfreq = 5_000_000\nOBJ kid : "fr_kid"\nPUB go | a, x\n  a := 5\n  x := (a + 1) * kid.mix(a - 2, 4) - 1\n  x := near(a) + 1\n  repeat\n' + "' a line between\n".repeat(60) + 'PRI near(n) : r\n  r := n * 2\n';
  await pg.evaluate(async t => { window.__noPit = true; PropellerBench.open('fr_kid.spin', 'PUB mix(q, r) : z\n  z := q * r + 1\n', {}); PropellerBench.open('fr_top.spin', t, { top: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); const f = document.getElementById('vp2-fly'); if (!f.checked) f.click(); await spin2vp2.simulate({ step: true }); }, T);
  await pg.waitForFunction(() => spin2vp2.debug && editor.debugLine != null, null, { timeout: 20000 }).catch(() => {}); await pg.waitForTimeout(500);
  const press = async (id, n = 1) => { for (let i = 0; i < n; i++) { await pg.evaluate(id => document.getElementById(id).click(), id); await pg.waitForTimeout(500); } };
  const land = async id => { const q = await pg.evaluate(async id => { window.__flew = window.__glide = null; const room = [...editor._rooms.values()][0] || 0; document.getElementById(id).click(); for (let i = 0; i < 200 && !window.__flew && !window.__glide; i++) await new Promise(r => setTimeout(r, 5)); const k = window.__flew || window.__glide; await new Promise(r => setTimeout(r, 40));
      if (!k || !k.P || !k.C) return null; const s = editor.scroller.scrollTop, l = editor.debugLine, to = k.back ? k.P : k.C, off = k.C.h * k.P.base / k.P.h - k.C.base, squeeze = (k.C.h / k.P.h) / (k.C.px / k.P.px); return { room, back: !!k.back, off: +off.toFixed(2), squeeze: +squeeze.toFixed(3), ph: k.P.h, ch: k.C.h }; }, id); await pg.waitForTimeout(1900); return q; };
  await press('vp2-stepsolve', 3); const r1 = await land('vp2-stepsolve');              // into the child, from a line with its working line
  await press('vp2-stepsolve', 3); const r2 = await land('vp2-stepsolve');              // and back to it
  for (let i = 0; i < 8 && !/near\(5\)$/.test(await pg.evaluate(() => (editor.solveView() || {}).next || '')); i++) await press('vp2-stepsolve'); const r3 = await land('vp2-stepsolve');      // a glide within the file
  check('Step & Solve into a method of an object, back out of it, and to a method far down the same file: the flying name\'s letters are on the baseline of the name, and as tall, to within half a pixel and 2 % - with a working line under the calling line each time', [r1, r2, r3].every(r => r && Math.abs(r.off) <= 0.5 && Math.abs(r.squeeze - 1) <= 0.02) && r1.room > 15 && r3.room > 15 && r2.back, { r1, r2, r3 });
  check('no errors in the page', !errs.length, errs); await pg.close();
};
if (require.main === module) (async () => { const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let f = 0;
  await module.exports(ctx, 'file://' + path.resolve(__dirname, '..', 'dist', 'p2-bench.html'), (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + '\n   ' + JSON.stringify(d)); if (!ok) f++; }); await b.close(); process.exit(f ? 1 : 0); })();
