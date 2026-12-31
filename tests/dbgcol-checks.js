// (v264) THE STOPPED COG'S COLUMN, on both Virtual chips. Chip, 27 Dec 2026, of the whole debug view: "For normal Spin/Spin2 debugging, this is total
// overload"; then: "minimizing the horizontal size of this and putting it on the right side of the editor pane would be good".
// The column beside the code: it comes at a run's first stop and stays until the run ends; at a Spin stop the line, LOCALS and VAR, a name and one value
// a row; More and "Into: interpreter" show the rest; a PASM stop shows all; the grip; the panel under the row keeps the pins and the Terminal.
// Called from run.js; also alone.
const P2 = `CON _clkfreq = 20_000_000
VAR long total
PUB go() | i, k
  repeat i from 1 to 100000
    total += i
    k := total >> 1
  repeat
`;
const P1 = P2.replace('CON _clkfreq = 20_000_000', 'CON _clkmode = xtal1 + pll16x\n    _xinfreq = 5_000_000').replace('PUB go() |', 'PUB go |');
const PASM = `CON _clkfreq = 20_000_000
DAT org
loop    add     x, #1
        drvnot  #8
        waitx   #100
        jmp     #loop
x       long    0
`;
module.exports = async function dbgcolChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message)); await pg.setViewportSize({ width: 1366, height: 768 });
  await pg.addInitScript(() => { try { sessionStorage.removeItem('spin2.dbgmore'); localStorage.removeItem('spin2.dbgcol'); } catch {} });      // (the suite turns More on for its older checks: not here)
  const ready = () => pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2build && window.spin2dbgcol);
  await pg.goto(DIST); await ready(); await pg.evaluate(() => { try { sessionStorage.removeItem('spin2.dbgmore'); } catch {} });
  const w = ms => pg.waitForTimeout(ms);
  const look = () => pg.evaluate(() => { const col = document.getElementById('dbgcol'), d = document.getElementById('vp2-debug'), ed = document.getElementById('edcol').getBoundingClientRect(), cr = col.getBoundingClientRect(), row = document.getElementById('ctl-row').getBoundingClientRect(), vis = e => e.getClientRects().length > 0;
    const heads = [...d.querySelectorAll(':scope > h4')].filter(vis).map(h => h.textContent.trim().split(/\s/)[0].toUpperCase()), rows = [...d.querySelectorAll(':scope > table tr')].filter(vis);
    const more = document.getElementById('dbgcol-more');
    return { shown: !col.hidden && cr.width > 0, w: Math.round(cr.width), leftOfCode: Math.abs(ed.left - cr.right) <= 8 && cr.left < ed.left, aboveRow: cr.bottom <= row.top + 1, inPanel: !!d.closest('#buildpanel'), viewShown: !d.hidden, heads,
      cells: rows.length ? Math.max(...rows.map(r => [...r.children].filter(vis).length)) : 0, cut: rows.filter(r => r.scrollWidth > d.clientWidth + 1).length, sideways: d.scrollWidth > d.clientWidth + 1,
      more: more && vis(more) ? more.getAttribute('aria-pressed') : null, chips: d.querySelectorAll('.dbg-cog').length, line: (d.querySelector('.dbg-src') || {}).textContent || '', idle: vis(document.getElementById('dbgcol-idle')),
      grip: Math.round(document.getElementById('dbgcol-grip').getBoundingClientRect().width), edW: Math.round(ed.width), into: !!col.querySelector('.vp2-into input') }; });
  const stopAt = (name, src, re) => pg.evaluate(async ([name, src, line]) => { if (spin2vp2.active) await spin2vp2.stop(); PropellerBench.open(name, src, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50));
    editor.breakpoints.clear(); editor.toggleBreakpoint(line); await spin2vp2.simulate({}); }, [name, src, src.split('\n').findIndex(l => re.test(l))]).then(() => pg.waitForFunction(() => spin2vp2.debug && !document.getElementById('vp2-debug').hidden, null, { timeout: 30000 })).then(() => w(500));
  // a run that never stops shows no column (and gives the code's width while a run's Tools list is there)
  await pg.evaluate(async src => { PropellerBench.open('dcrun.spin2', src, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); editor.breakpoints.clear(); await spin2vp2.simulate(); }, P2); await w(1200); const before = await look();
  check('a run that has not stopped shows no column: the code keeps its whole width', !before.shown && before.edW > 1200, before);
  for (const [who, name, src] of [['the Virtual P2', 'dc.spin2', P2], ['the Virtual P1', 'dc.spin', P1]]) {
    const OWN = who === 'the Virtual P2' ? 248 : 216;      // (the P2's bar has two ticks and More: its own width is 248)
    await pg.evaluate(() => spin2dbgcol.set(216)); await stopAt(name, src, /total \+= i/); const a = await look();
    check(who + ', the stopped cog\'s column (Chip: "putting it on the right side of the editor pane"): at the stop it is beside the code - at the editor\'s LEFT (v268-pre6; Chip, 30 Dec 2026: "I was expecting it on the left. Maybe we should make it always work on the left, so whether or not App Map is active, it\'s on the left."), above the control row, not in the bottom panel - 216 px wide with the app\'s 6 px grip at its left and "Into" at its top; the eight cog chips and the stopped line are in it',
      a.shown && a.viewShown && a.leftOfCode && a.aboveRow && !a.inPanel && a.w === 216 && a.grip === 6 && a.into && a.chips === 8 && /total \+= i/.test(a.line), a);
    check(who + ', A SPIN STOP IS SHORT (Chip: "For normal Spin/Spin2 debugging, this is total overload"): the headings are LOCALS and VAR alone - no pointers, bytecodes or registers; a row is a name and one value, none cut and nothing to scroll sideways; More, in the bar of the column, is not pressed',
      a.heads.join() === 'LOCALS,VAR' && a.cells === 2 && a.cut === 0 && !a.sideways && a.more === 'false', a);
    await pg.click('#dbgcol-more'); await w(200); const b = await look(); await pg.click('#dbgcol-more'); await w(200); const b2 = await look();
    check(who + ', More shows the rest - the pointers first, then LOCALS and VAR, and on the P1 the bytecodes and the registers - and stays pressed; pressed again it puts them away',
      /^SPIN2?,LOCALS,VAR/.test(b.heads.join()) && (who !== 'the Virtual P1' || (b.heads.includes('BYTECODES') && b.heads.includes('REGISTERS'))) && b.more === 'true' && b2.heads.join() === 'LOCALS,VAR' && b2.more === 'false', { b, b2: b2.heads });
    await pg.click('#dbgcol .vp2-into input'); await w(250); const c = await look(); await pg.click('#dbgcol .vp2-into input'); await w(250); const c2 = await look();
    check(who + ', "Into: interpreter" ticked shows the rest as well, and unticked the short view is back', /^SPIN/.test(c.heads[0]) && c.heads.length > 2 && c2.heads.join() === 'LOCALS,VAR', { c: c.heads, c2: c2.heads });
    // a press on a value flips hex / decimal in the one cell (his rule: single click toggles)
    const val = () => pg.evaluate(() => { const tr = [...document.querySelectorAll('#vp2-debug > table tr')].find(r => /^total/.test(r.textContent)), t = tr.children[1], r = t.getBoundingClientRect(); return { text: t.textContent, x: r.right - 8, y: r.top + r.height / 2 }; });
    const v0 = await val(); await pg.mouse.click(v0.x, v0.y); await w(600); const v1 = await val(); await pg.mouse.click(v1.x, v1.y); await w(600); const v2 = await val();
    check(who + ', a press on the one value switches it between decimal and hex, and back', /^\d+$/.test(v0.text) && /^\$[0-9A-F]{8}$/.test(v1.text) && v2.text === v0.text, { v0: v0.text, v1: v1.text, v2: v2.text });
    // widened, the rows show the second form and the notes
    await pg.evaluate(() => spin2dbgcol.set(400)); await w(250); const d = await look();
    check(who + ', widened to 400 px the rows show the value\'s second form and its note again (four cells), and the code is that much narrower', d.w === 400 && d.cells >= 4 && Math.abs((a.edW - d.edW) - 184) <= 2, { w: d.w, cells: d.cells, ed: [a.edW, d.edW] });
    // the grip: a drag, a double click
    await pg.evaluate(() => spin2dbgcol.set(216)); await w(200); const g = await pg.evaluate(() => { const r = document.getElementById('dbgcol-grip').getBoundingClientRect(); return [r.left + 3, r.top + r.height / 2]; });
    await pg.mouse.move(g[0], g[1]); await pg.mouse.down(); await pg.mouse.move(g[0] + 50, g[1], { steps: 4 }); await pg.mouse.move(g[0] + 100, g[1], { steps: 4 }); await pg.mouse.up(); await w(200); const e1 = await look();
    await pg.mouse.dblclick(g[0] + 100, g[1]); await w(250); const e2 = await look();
    check(who + ', the grip (at the column\'s right now) dragged 100 px to the right makes the column 316 px; a double click gives its own width back (216 px; the P2\'s 248)', Math.abs(e1.w - 316) <= 2 && e2.w === OWN, { e1: e1.w, e2: e2.w, OWN });
    // IT STAYS WHILE THE RUN LIVES: no breakpoint, Continue - the column is there, saying "running"; the run stopped - it is gone and the code has its width
    await pg.evaluate(() => { editor.breakpoints.clear(); editor._fire && editor._fire('breakpoints'); }); await pg.keyboard.press('F5'); await w(900); const r1 = await look();
    await pg.evaluate(() => spin2vp2.stop()); await w(700); const r2 = await look();
    check(who + ', IT STAYS UNTIL THE RUN ENDS (the code\'s width does not jump at every step): running on after the stop the column is still there, as wide, with "running" where the view was; the run stopped, it is gone and the code has the width it had before',
      r1.shown && r1.w === OWN && !r1.viewShown && r1.idle && Math.abs(r1.edW + r1.w - a.edW - a.w) <= 1 && !r2.shown && Math.abs(r2.edW - before.edW) <= 5 /* (v264-pre5: the Tools column is as wide as its chip's names need - 104 px the P2's, 109 the P1's - so the code is up to 5 px narrower after the other chip's run) */, { r1, r2, before: before.edW });
  }
  // A PASM STOP SHOWS ALL: there is no short view of it, and no More row
  await pg.evaluate(() => { const g = document.getElementById('dbgcol-grip'); g.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); }); /* (its own width: no width of the user's) */
  await stopAt('dcp.spin2', PASM, /drvnot/); const p = await look();
  check('a stop in PASM shows what PASM needs - the code as the cog holds it and the registers - with no More button (the short view is Spin\'s); the column is as wide as its tables need, and nothing scrolls sideways', p.shown && p.heads.some(h => /^CODE/.test(h)) && p.more === null && p.w > 300 && !p.sideways, p);
  // the bottom panel under the row: the pins at the left, the Terminal at the right with the divider between
  await pg.evaluate(() => spin2vp2.stop()); await stopAt('dc.spin', P1, /total \+= i/); { const s2 = await look(); check('at a Spin stop after it the column has its own 216 px again', s2.w === 216, s2.w); } if (await pg.evaluate(() => document.getElementById('vp2-termbar').hidden)) { await pg.click('#vp2-term'); await w(300); }      /* (v264-pre4: the Terminal pane is there whether the Virtual chip's terminal is on or not) */
  const u = await pg.evaluate(() => { const b = s => document.querySelector(s).getBoundingClientRect(), row = b('#ctl-row'), m = b('.vp2-main'), s = b('.vp2-side'), g = b('.vp2-body > .side-grip'); return { under: m.top >= row.bottom && s.top >= row.bottom, pinsLeft: m.right <= s.left + 1, grip: Math.round(g.width), term: !document.getElementById('vp2-termbar').hidden, debugThere: !!document.querySelector('.vp2-side #vp2-debug') }; });
  check('under the control row the panes hold the pins and traces at the left and the Terminal at the right, the dragged divider between them; the debug view is not there', u.under && u.pinsLeft && u.grip === 6 && u.term && !u.debugThere, u);
  await pg.evaluate(() => spin2vp2.stop());
  check('the stopped cog\'s column: no error on the page', !errs.length, errs); await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(); const ctx = await b.newContext(); let bad = 0;
  await module.exports(ctx, 'file://' + require('path').join(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, detail) => { console.log((ok ? '  \u2713 ' : '  \u2717 ') + name); if (!ok) { bad++; console.log('      ' + JSON.stringify(detail)); } });
  await b.close(); process.exit(bad ? 1 : 0);
})();
