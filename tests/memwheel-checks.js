// (v242-pre5) THE MEMORY WINDOW AND THE MOUSE WHEEL; THE COG ARROWS. Chip, 8 Dec 2026, with a picture of the Memory window:
// "Could you make this page fully responsive to mouse wheel moves? Also, the cog-select arrows should be together on the
// right side of the cog box." Called from run.js; alone: node tests/memwheel-checks.js
const path = require('path');
module.exports = async function memWheelChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); await pg.setViewportSize({ width: 1300, height: 900 }); await pg.addInitScript(() => { window.__noDock = true; });
  await pg.goto(DIST); await pg.waitForTimeout(1200);
  await pg.evaluate(() => editor.setText('CON _clkfreq = 20_000_000\nPUB go() | x\n  repeat\n    x := getrnd()\n    waitms(1)\n'));
  await pg.evaluate(async () => { for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); });
  await pg.evaluate(() => spin2vp2.simulate()); await pg.waitForTimeout(1200); await pg.evaluate(() => spin2vp2.runPause()); await pg.waitForTimeout(300);
  await pg.evaluate(() => document.getElementById('vp2-mem').click()); await pg.waitForTimeout(700);
  const w = await pg.$('#sy-mem'), st = () => pg.evaluate(() => { const w = document.getElementById('sy-mem'); return w.querySelector('.sy-mspace').value + ' ' + w.querySelector('.sy-maddr').value + ' cog ' + w.querySelector('.xs-cog').value; });
  const wheel = async (sel, dy, n = 1, shift = false) => { const e = await w.$(sel), bx = await e.boundingBox(); await pg.mouse.move(bx.x + bx.width / 2, bx.y + bx.height / 2); if (shift) await pg.keyboard.down('Shift');
    for (let i = 0; i < n; i++) { await pg.mouse.wheel(0, dy); await pg.waitForTimeout(60); } if (shift) await pg.keyboard.up('Shift'); await pg.waitForTimeout(250); return st(); };
  const R = { start: await st() };
  R.row = await wheel('.sy-mem', 100, 1); R.intoLut = await wheel('.sy-mem', 100, 30); R.back = await wheel('.sy-mem', -100, 60);
  R.spaces = await wheel('.sy-mspace', 100, 4); R.hubRows = await wheel('.sy-mem', 100, 3); R.page = await wheel('.sy-mem', 100, 1, true); R.cap = await wheel('.xs-cap', -100, 1); R.box = await wheel('.sy-maddr', 100, 2);
  R.cog = await wheel('.xs-cog', -100, 2); R.spacesBack = await wheel('.sy-mspace', -100, 5);
  R.order = await pg.evaluate(() => [...document.querySelectorAll('#sy-mem .ps-pick > *')].map(e => e.className).join(' '));
  check('the Memory window answers the mouse wheel everywhere (v242-pre5; Chip: "Could you make this page fully responsive to mouse wheel moves?"): over the table A NOTCH IS A PAGE (v261-pre1; Chip: "The scroll wheel should move a whole page of data per step." - $000 -> $080; it was two rows), on past a cog\'s registers into its LUT (to its last page, $380, after thirty) and back to $000; over the list of spaces it steps registers, LUT, hub and stops there - the window held by its left edge, so the list stays under the pointer though the hub\'s view is wider; in the hub, shown as bytes, a notch is a page ($100), with Shift the fine step, two rows ($20); over the caption and the address box the same; over the cog box the cog (0 -> 2); and back up the list to the registers. And THE COG ARROWS ARE TOGETHER AT THE RIGHT OF THE COG BOX (box, previous, next)',
    R.start === 'cog $000 cog 0' && R.row === 'cog $080 cog 0' && R.intoLut === 'lut $380 cog 0' && R.back === 'cog $000 cog 0' && R.spaces === 'hub $00000 cog 0' && R.hubRows === 'hub $00300 cog 0' && R.page === 'hub $00310 cog 0' && R.cap === 'hub $00210 cog 0' && R.box === 'hub $00410 cog 0' && R.cog === 'hub $00410 cog 2' && R.spacesBack === 'cog $180 cog 2' && R.order === 'xs-cog xs-prev xs-next', R);
  await pg.close();
};
if (require.main === module) (async () => {
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got, null, 1))); };
  const { chromium } = require('playwright'); const b = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}), ctx = await b.newContext();
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
