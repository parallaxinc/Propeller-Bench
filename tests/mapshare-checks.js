// (v265-pre3) WITH THE APP MAP OPEN, THE STOPPED COG'S STATE IS THE MAP'S LOWER PART. Chip, 28 Dec 2026: "There is always a lot of wasted space in the app map.
// How can we reclaim it?" - of the first way offered (one side column instead of two): "Let's do this." src/app.js place(). Called from run.js; also alone.
module.exports = async function mapShareChecks(ctx, DIST, check) {
  const P1 = 'VAR\n  long count, total\nPUB main | i, x\n  repeat\n    repeat i from 1 to 5\n      x := add2(i, count)\n      total += x\n    count++\nPRI add2(a, b) | t\n  t := a + b\n  return t * 2\n';
  const P2 = 'VAR\n  long count, total\nPUB main() | i, x\n  repeat\n    repeat i from 1 to 5\n      x := add2(i, count)\n      total += x\n    count++\nPRI add2(a, b) : r | t\n  t := a + b\n  return t * 2\n';
  for (const [chip, name, src] of [['P2', 'ms.spin2', P2], ['P1', 'ms.spin', P1]]) {
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message)); await pg.setViewportSize({ width: 1366, height: 900 });
    await pg.addInitScript(() => { try { if (!sessionStorage.getItem('ms.t')) { sessionStorage.setItem('ms.t', '1'); for (const k of ['spin2.dbgcol', 'spin2.amsplit', 'spin2.appmap', 'spin2.panes']) localStorage.removeItem(k); } } catch {} });
    await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2build && window.spin2map && window.spin2dbgcol);
    await pg.evaluate(() => { const a = document.getElementById('appmap'); if (!a.hidden) spin2map.toggle(); });
    await pg.evaluate(async ([n, s]) => { PropellerBench.open(n, s, { top: true, replace: true }); await new Promise(r => setTimeout(r, 300)); await spin2vp2.simulate(); }, [name, src]); await pg.waitForFunction(() => spin2vp2.active, null, { timeout: 30000 }).catch(() => {}); await pg.waitForTimeout(700);
    const m = () => pg.evaluate(() => { const c = document.getElementById('dbgcol'), a = document.getElementById('appmap'), e = document.getElementById('edcol'), L = a.querySelector('.am-list'), sp = a.querySelector('.am-split'); const r = x => { if (!x || !x.getClientRects().length) return null; const q = x.getBoundingClientRect(); return { x: Math.round(q.left), y: Math.round(q.top), w: Math.round(q.width), h: Math.round(q.height) }; };
      return { shared: spin2dbgcol.shared, col: r(c), map: r(a), list: r(L), need: L ? L.scrollHeight : 0, ed: r(e), grip: r(document.getElementById('dbgcol-grip')), split: r(sp), view: r(document.querySelector('#dbgcol .dbg-panel:not([hidden])')), src: (c.querySelector('.dbg-src') || {}).textContent || '' }; });
    // 0. the map open while the program runs: alone in its column, its list filling it
    await pg.evaluate(() => spin2map.toggle()); await pg.waitForTimeout(400); const r0 = await m();
    check(`the app map (${chip}) - while nothing is stopped the map is alone in its column and its list has the height`, !!r0.map && !r0.col && !r0.split && r0.list.h > r0.map.h - 120, r0);
    await pg.evaluate(() => spin2map.toggle()); await pg.waitForTimeout(300);
    // 1. a stop with the map shut: the column at the LEFT of the code (v268-pre6; Chip: "whether or not App Map is active, it's on the left")
    await pg.evaluate(() => document.getElementById('vp2-run').click()); await pg.waitForTimeout(900); const a = await m();
    check(`the app map (${chip}) - a stop with the map shut: the stopped cog's column is at the LEFT of the code, with its grip between them`, !a.shared && !a.map && !!a.col && !!a.grip && a.col.x + a.col.w <= a.ed.x + 1 && a.ed.x - (a.col.x + a.col.w) <= 8, a);
    // 2. the map opened: one column - the list as tall as its names, the divider, the cog's state under it; the code wider than with two columns
    await pg.evaluate(() => spin2map.toggle()); await pg.waitForTimeout(600); const b = await m();
    check(`the app map (${chip}) - THE MAP OPENED AT A STOP: the stopped cog's state is the map's lower part (one column at the left, no second column and no grip), the list is as tall as its names and no taller, the divider stands between, and the code reaches the window's right edge`,
      b.shared && !!b.map && !!b.col && !b.grip && !!b.split && b.col.x === b.map.x && b.col.w >= b.map.w - 2 && b.col.y >= b.list.y + b.list.h && b.list.h <= b.need + 1 && b.list.h < b.map.h / 2 + 1 && b.col.h >= 120 && b.ed.x + b.ed.w > 1366 - 20 && /\S/.test(b.src), b);
    check(`the app map (${chip}) - the map is as wide as the cog's view needs (what the column's own width was)`, b.map.w >= a.col.w - 1, { map: b.map.w, was: a.col.w });
    // 3. a step: nothing moves
    await pg.evaluate(() => document.getElementById('vp2-step').click()); await pg.waitForTimeout(600); const c = await m();
    check(`the app map (${chip}) - a step moves nothing: the list, the divider and the state stand where they were`, c.shared && JSON.stringify([c.map, c.list, c.col, c.ed]) === JSON.stringify([b.map, b.list, b.col, b.ed]), { b, c });
    // 4. the divider dragged: the list takes the height given, kept for the next time; a double click gives the list its names' height again
    const y = b.split.y + 3, x = b.split.x + b.split.w / 2; await pg.mouse.move(x, y); await pg.mouse.down(); await pg.mouse.move(x, y + 60, { steps: 4 }); await pg.mouse.up(); await pg.waitForTimeout(200); const d = await m(), kept = await pg.evaluate(() => +localStorage.getItem('spin2.amsplit'));
    await pg.mouse.dblclick(x, d.split.y + 3); await pg.waitForTimeout(200); const e = await m();
    check(`the app map (${chip}) - the divider dragged 60 px down makes the list 60 px taller and the state as much shorter (kept: spin2.amsplit); a double click gives the list its own height again`, Math.abs(d.list.h - b.list.h - 60) <= 2 && Math.abs(b.col.h - d.col.h - 60) <= 2 && Math.abs(kept - d.list.h) <= 1 && Math.abs(e.list.h - b.list.h) <= 1, { b: b.list.h, d: d.list.h, kept, e: e.list.h });
    // 5. the map shut at a stop: the column is a column of its own again, at the left; the run ended with the map open: the map has its column to itself
    await pg.evaluate(() => spin2map.toggle()); await pg.waitForTimeout(500); const f = await m();
    await pg.evaluate(() => spin2map.toggle()); await pg.waitForTimeout(400); await pg.evaluate(() => spin2vp2.stop()); await pg.waitForTimeout(700); const g = await m();
    check(`the app map (${chip}) - shut at a stop, the column is its own again at the left, as wide as it was; with the run ended the open map has its whole column and no divider; no error on the page`, !f.shared && !!f.col && !!f.grip && f.col.w === a.col.w && !g.col && !g.split && g.list.h > g.map.h - 120 && !errs.length, { f, g, errs });
    await pg.evaluate(() => { const a = document.getElementById('appmap'); if (!a.hidden) spin2map.toggle(); }); await pg.close();
  }
};
