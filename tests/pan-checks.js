// (v255-pre8) A DRAG WITH THE RIGHT BUTTON PANS THE EDITOR. Chip, 18 Dec 2026: "When the editor is ... right-click-and-drag ... can you make
// it pan around? This would be very important for schematic work." Called from run.js; also alone: node tests/pan-checks.js
const path = require('path');
module.exports = async function panChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.setViewportSize({ width: 1200, height: 800 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.editor && window.editor.buf && window.spin2project);
  await pg.evaluate(() => { const h = document.querySelector('#help-win'); if (h) h.hidden = true; const L = []; for (let i = 0; i < 300; i++) L.push("' line " + i + ' ' + 'x'.repeat(400)); PropellerBench.open('pan.spin2', L.join('\n') + '\n', { replace: true });
    window.__menus = 0; editor.scroller.addEventListener('contextmenu', e => { if (!e.defaultPrevented) window.__menus++; e.preventDefault(); }); });
  await pg.waitForTimeout(300);
  const at = () => pg.evaluate(() => ({ x: editor.scroller.scrollLeft, y: editor.scroller.scrollTop, sel: editor.buf && editor.selectedText ? editor.selectedText() : '', cur: editor.scroller.style.cursor, menus: window.__menus, ours: !!document.querySelector('.name-menu') }));      // (ours: the code's own menu - lane 2, 24 Dec 2026, his word on GESTURES' Q3: the right click on the code is the app's now, not the browser's)
  const box = await pg.evaluate(() => { const r = editor.scroller.getBoundingClientRect(); return { x: r.left + editor.gutterW + 300, y: r.top + 300 }; });
  await pg.evaluate(() => { editor.scroller.scrollLeft = 500; editor.scroller.scrollTop = 1000; }); await pg.waitForTimeout(100); const a0 = await at();
  await pg.mouse.move(box.x, box.y); await pg.mouse.down({ button: 'right' }); await pg.mouse.move(box.x - 120, box.y - 200, { steps: 6 }); const mid = await at();
  await pg.mouse.up({ button: 'right' }); await pg.evaluate(() => { window.__menus = 0; editor.scroller.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: 400, clientY: 400 })); }); /* (the menu as Windows brings it: at the button's release) */ await pg.waitForTimeout(100); const a1 = await at();
  check('a drag with the right button pans the editor both ways - the text goes with the pointer (120 px left and 200 px up: the view is 120 px further right and 200 px further down) - with a grabbing hand while it lasts, and the menu a right-click brings is held back after it',
    a0.x === 500 && a0.y === 1000 && a1.x === 620 && a1.y === 1200 && mid.cur === 'grabbing' && a1.cur !== 'grabbing' && a1.menus === 0 && !a1.ours && !errs.length, { a0, mid, a1, errs });
  await pg.waitForTimeout(500);
  await pg.mouse.move(box.x, box.y); await pg.mouse.down({ button: 'right' }); await pg.mouse.up({ button: 'right' }); await pg.evaluate(() => { window.__menus = 0; editor.scroller.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: 400, clientY: 400 })); }); /* (the menu as Windows brings it: at the button's release) */ await pg.waitForTimeout(100); const b1 = await at();
  // (v261-pre3; Chip, 24 Dec 2026, Q3: "agreed" - the browser's own menu never comes up on the app) the page's one listener refuses it over the code before this
  // one hears it, so it counts none. (lane 2, stage 5: THE CODE HAS ITS OWN MENU now - a still right-click opens THAT menu, and a pan, above, does not.)
  check('a right-click that does not move pans nothing, the browser\'s menu is refused over the code and the code\'s own comes (Cut, Copy, Paste, Select all)', b1.x === 620 && b1.y === 1200 && b1.menus === 0 && b1.ours, b1); await pg.keyboard.press('Escape');
  await pg.mouse.move(box.x, box.y); await pg.mouse.down(); await pg.mouse.move(box.x + 80, box.y + 60, { steps: 4 }); await pg.mouse.up(); const c1 = await at();
  check('a drag with the left button still selects text and pans nothing', c1.x === 620 && Math.abs(c1.y - 1200) < 2 && !errs.length, c1);
  // (v256-pre1) short lines, nothing to scroll sideways: the drag still takes the text left, and a scroll bar comes for it
  await pg.evaluate(() => { const L = []; for (let i = 0; i < 60; i++) L.push("' short " + i); PropellerBench.open('pan2.spin2', L.join('\n') + '\n', { replace: true }); }); await pg.waitForTimeout(300);
  const wide = () => pg.evaluate(() => ({ x: editor.scroller.scrollLeft, room: editor.scroller.scrollWidth - editor.scroller.clientWidth, panX: editor.panX || 0, cw: editor.scroller.clientWidth }));
  const d0 = await wide();
  await pg.mouse.move(box.x + 300, box.y); await pg.mouse.down({ button: 'right' }); await pg.mouse.move(box.x - 100, box.y, { steps: 8 }); await pg.mouse.up({ button: 'right' }); await pg.waitForTimeout(150); const d1 = await wide();
  for (let k = 0; k < 3; k++) { await pg.mouse.move(1000, box.y); await pg.mouse.down({ button: 'right' }); await pg.mouse.move(60, box.y, { steps: 8 }); await pg.mouse.up({ button: 'right' }); await pg.waitForTimeout(150); } const d2 = await wide();
  await pg.evaluate(() => { editor.scroller.scrollLeft = 0; }); await pg.waitForTimeout(200); const d3 = await wide();
  check('THE TEXT GOES LEFT THOUGH ITS LINES ARE SHORT (Chip: "move the source code to the left by having a horizontal scroll bar appear, if necessary"): a file with nothing to scroll sideways, dragged 400 px left with the right button, is 400 px further left and there is a scroll bar for it; dragged much further it stops with its start near the left edge (not out of sight); scrolled back, the added room is gone',
    d0.x === 0 && d0.room <= 0 && d1.x === 400 && d1.room >= 400 && d2.x > 400 && d2.x < d2.cw && d3.x === 0 && d3.panX === 0 && d3.room <= 0 && !errs.length, { d0, d1, d2, d3, errs });
  await pg.close();
};
if (require.main === module) (async () => { const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let bad = 0;
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, got) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 1500))); }); await b.close(); process.exit(bad ? 1 : 0); })();
