// (v233-pre11) The minimap (Chip, 3 Dec 2026: "On the right side of the editor window, can you make a condensed display of
// the source code, like VS Code does?"): on by default, at the text's right edge left of the scroll bar; a press goes
// there, a drag scrolls, the wheel scrolls; the cursor's line and the part on screen are marked; View | Minimap turns it
// off and the page keeps that; text the cursor is on is not left under it. Called from run.js; also alone.
const path = require('path'), fs = require('fs');
module.exports = async function minimapChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.setViewportSize({ width: 1400, height: 900 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.editor);
  const src = fs.readFileSync(path.join(__dirname, 'addons', 'bldc_foc.spin2'), 'utf8') + "\n' " + 'x'.repeat(300) + '\n';
  await pg.evaluate(s => PropellerBench.open('mm.spin2', s, { replace: true, top: true }), src);
  await pg.waitForTimeout(600);
  const a = await pg.evaluate(() => { const m = editor.mm.getBoundingClientRect(), s = editor.scroller.getBoundingClientRect(), sb = editor.scroller.offsetWidth - editor.scroller.clientWidth;
    const c = editor.mm.getContext('2d'), px = c.getImageData(0, 0, editor.mm.width, editor.mm.height).data; let lit = 0; for (let i = 0; i < px.length; i += 4) if (px[i] + px[i + 1] + px[i + 2] > 180) lit++;
    return { on: editor.mmOn, hidden: editor.mm.hidden, w: m.width, rightGap: Math.round(s.right - m.right), sb, lit, label: (b => b.textContent + ': ' + (b.classList.contains('on') ? 'on' : 'off'))(document.getElementById('mm-btn')) }; });
  check('Minimap: on by default, 96 px wide, at the right edge of the text just left of the scroll bar, with the file drawn in it; View says Minimap: on',
    a.on && !a.hidden && a.w === 96 && a.rightGap === a.sb && a.lit > 500 && a.label === 'Minimap: on', a);
  const box = await pg.evaluate(() => { const r = editor.mm.getBoundingClientRect(); return { x: r.x, y: r.y, h: r.height }; });
  await pg.mouse.click(box.x + 40, box.y + 450); await pg.waitForTimeout(200);
  const b = await pg.evaluate(() => { const g = editor._mmGeo, sc = editor.scroller, mid = editor.lineAtY(sc.scrollTop + sc.clientHeight / 2); return { st: sc.scrollTop, mid, want: Math.floor((450 + g.off) / g.lh) }; });
  check('Minimap: a press goes there - the line under the pointer comes to the middle of the view', b.st > 0 && Math.abs(b.mid - b.want) <= 2, b);
  await pg.mouse.move(box.x + 40, box.y + 450); await pg.mouse.down(); await pg.mouse.move(box.x + 40, box.y + 250, { steps: 6 }); await pg.mouse.up(); await pg.waitForTimeout(200);
  const c = await pg.evaluate(() => editor.scroller.scrollTop);
  await pg.mouse.move(box.x + 40, box.y + 100); await pg.mouse.wheel(0, 240); await pg.waitForTimeout(200);
  const d = await pg.evaluate(() => editor.scroller.scrollTop);
  check('Minimap: dragging the box up scrolls up; the wheel over it scrolls down', c < b.st && d > c, { pressed: b.st, dragged: c, wheeled: d });
  // the cursor at the end of a long line: the view keeps it left of the minimap
  const e = await pg.evaluate(() => { const n = editor.buf.lines.length - 2; editor.setCursor ? editor.setCursor({ line: n, ch: editor.buf.lines[n].length }) : null; editor.scrollIntoView({ line: n, ch: editor.buf.lines[n].length });
    const x = editor.layout(n).xs[editor.buf.lines[n].length] + editor.padLeft + editor.gutterW - editor.scroller.scrollLeft; return { x, edge: editor.scroller.clientWidth - editor.mmWidth }; });
  check('Minimap: the end of a long line, scrolled to, is left of the minimap (not under it)', e.x < e.edge, e);
  await pg.evaluate(() => { document.querySelector('[data-cmd="toggleMinimap"]').click(); });
  const f = await pg.evaluate(() => ({ on: editor.mmOn, hidden: editor.mm.hidden, kept: localStorage.getItem('spin2.minimap'), label: (b => b.textContent + ': ' + (b.classList.contains('on') ? 'on' : 'off'))(document.getElementById('mm-btn')) }));
  await pg.reload(); await pg.waitForFunction(() => window.editor);
  const g = await pg.evaluate(() => ({ on: editor.mmOn, label: (b => b.textContent + ': ' + (b.classList.contains('on') ? 'on' : 'off'))(document.getElementById('mm-btn')) }));
  check('View | Minimap turns it off, and the page keeps it off after a reload', !f.on && f.hidden && f.kept === '0' && f.label === 'Minimap: off' && !g.on && g.label === 'Minimap: off', { f, g });
  await pg.evaluate(() => { document.querySelector('[data-cmd="toggleMinimap"]').click(); });
  check('Minimap: no page errors', errs.length === 0, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let bad = 0, n = 0;
  await module.exports(ctx, 'file://' + path.resolve(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, detail) => { n++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '\n     ' + JSON.stringify(detail).slice(0, 1500))); if (!ok) bad++; });
  console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
