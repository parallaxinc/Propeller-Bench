// DEBUG PC_KEY / PC_MOUSE (v156): a DEBUG window answers the P2 with the host's keyboard and mouse - one long for
// PC_KEY (the last key, then cleared), two for PC_MOUSE (position X 12..0 / Y 25..13 / wheel 27..26 / buttons 30..28,
// then the pixel colour; $03FFFFFF / $FFFFFFFF outside the window) - into the DEBUG RX pin, as PNut does.
// A PLOT 200 x 100 at DOTSIZE 2: the mouse pressed at (50, 30) in the window is X 25, Y (200 - 30) / 2 = 85.
// Called from run.js; also alone: node tests/pc-input-checks.js
const path = require('path');
const PROG = `CON _clkfreq = 200_000_000
VAR long key, xpos, ypos, wheel, lb, mb, rb, color
PUB go()
  debug(\`plot myplot size 200 100 dotsize 2 backcolor white update)
  repeat
    debug(\`myplot \`pc_key(@key))
    debug(\`myplot \`pc_mouse(@xpos))
    if key or lb
      debug("K ", udec(key), " X ", sdec(xpos), " Y ", sdec(ypos), " L ", udec(lb), " C ", uhex(color))
    waitms(20)
`;
module.exports = async function pcInputChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2);
  const e = (fn, arg) => pg.evaluate(fn, arg);
  await e(x => { editor.setText(x); const d = document.getElementById('bp-debug'); if (!d.checked) d.click(); }, PROG);
  await e(() => spin2vp2.simulate());
  await pg.waitForFunction(() => [...document.querySelectorAll('#dbgwins .dbgwin')].some(w => /myplot/i.test(w.textContent)), null, { timeout: 60000 });
  const cv = await pg.$('#dbgwins .dbgwin canvas'), bx = await cv.boundingBox();
  const waitSer = async (re, ms) => { for (let i = 0; i < ms / 250; i++) { const t = await e(() => spin2vp2.serialText); const l = t.split('\n').filter(x => re.test(x)).pop(); if (l) return l; await pg.waitForTimeout(250); } return ''; };
  await pg.mouse.move(bx.x + 50, bx.y + 30); await pg.mouse.down();
  const m = await waitSer(/L lb = 4_294_967_295/, 40000);
  check('PC_MOUSE: the mouse pressed in a PLOT window (DOTSIZE 2) - the P2 gets X 25, Y 85 from the bottom, left button TRUE, the pixel colour', /X xpos = 25 Y ypos = 85 L lb = 4_294_967_295 C color = \$FF_FFFF/.test(m), m);
  await pg.mouse.up(); await pg.keyboard.press('a');
  const k = await waitSer(/key = 97 /, 40000);
  check('PC_KEY: a key typed into the window reaches the P2 ("a" = 97)', /K key = 97 /.test(k), k);
  await pg.keyboard.press('ArrowUp');
  const k2 = await waitSer(/key = 3 /, 40000);
  check('PC_KEY: an arrow key is PNut\'s code (Up = 3)', /K key = 3 /.test(k2), k2);
  await pg.mouse.move(bx.x + bx.width + 40, bx.y + 30);
  await pg.waitForTimeout(1500);
  await e(() => spin2vp2.stop());
  check('PC_KEY / PC_MOUSE: no page errors', !errs.length, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  let pass = 0, fail = 0;
  const check = (name, ok, info) => { console.log(`  ${ok ? '✓' : '✗'} ${name}`); if (!ok) { fail++; if (info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 500)); } else pass++; };
  const { chromium } = require('playwright'); const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
  try { await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); } catch (err) { console.log(err); fail++; }
  await browser.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
