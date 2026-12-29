// v211, stage 2 of the interface revamp: the dock. A window docks beside the code (a column at the right, the editor
// and the bottom panel giving it the room) or floats over the page; the Scope and the Breadboard dock when first
// opened; each kind's choice is remembered. Called from run.js (which turns automatic docking off for its other
// checks); also alone.
const path = require('path');
module.exports = async function dockChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2dock);
  const geo = () => pg.evaluate(() => { const r = s => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), w: Math.round(b.width), h: Math.round(b.height) }; };
    const sc = document.querySelector('#sc-win'), bb = document.querySelector('#bb-win');
    return { ed: r('#edcol'), bp: r('#buildpanel'), dock: document.getElementById('dock').hidden ? null : r('#dock'), sc: sc && !sc.hidden ? r('#sc-win') : null, scIn: !!sc && sc.parentNode.id === 'dock', scPos: sc ? getComputedStyle(sc).position : null,
      bbIn: !!bb && bb.parentNode.id === 'dock', btn: sc ? sc.querySelector('.dock-btn').getAttribute('aria-label') : null, W: window.innerWidth }; });
  await pg.evaluate(async () => { spin2dock.forget(); spin2dock.auto(true); const B = PropellerBench;
    B.open('dock.spin2', 'CON _clkfreq = 20_000_000\nPUB go() | i\n  debug(`term t size 20 4)\n  repeat\n    pintoggle(8)\n    waitms(1)\n', { replace: true });
    await B.tool('live_p2', { action: 'start' }); });
  const g0 = await geo();
  await pg.evaluate(() => PropellerBench.tool('live_p2', { action: 'scope_set', channels: [8], time_div: 0.0005, volts_div: 1, trigger: { channel: 1, edge: 'rising', level: 1.5 }, mode: 'auto' }));
  await pg.waitForTimeout(300); const g1 = await geo();
  await pg.click('#sc-win .dock-btn'); await pg.waitForTimeout(200); const g2 = await geo();
  await pg.evaluate(() => document.querySelector('#sc-win .x').click()); await pg.evaluate(() => document.getElementById('vp2-scope').click()); await pg.waitForTimeout(200); const g3 = await geo();
  await pg.click('#sc-win .dock-btn'); await pg.waitForTimeout(200); const g4 = await geo();
  await pg.evaluate(() => document.getElementById('vp2-breadboard').click()); await pg.waitForTimeout(300); const g5 = await geo();
  await pg.evaluate(() => { document.querySelector('#sc-win .x').click(); document.querySelector('#bb-win .x').click(); }); await pg.waitForTimeout(200); const g6 = await geo();
  check('the dock: the Scope opens docked - in a column at the right of the page, not positioned over it, the editor and the bottom panel narrower by the column\'s width and ending where it begins; its dock button floats it (the editor has its width back) and that is remembered when it is opened again; docked again and with the Breadboard open they share the column; with both closed the column is gone',
    !g0.dock && g1.scIn && g1.scPos === 'relative' && g1.dock && g1.ed.r <= g1.dock.l + 1 && g1.bp.r <= g1.dock.l + 1 && g1.sc.l >= g1.ed.r && g1.ed.w < g0.ed.w - 300 && g1.btn === 'Float this window'
    && !g2.scIn && g2.scPos === 'fixed' && !g2.dock && g2.ed.w === g0.ed.w && g2.btn === 'Dock this window' && !g3.scIn && g3.sc && g4.scIn && g5.bbIn && g5.scIn && g5.dock && !g6.dock && g6.ed.w === g0.ed.w && !errs.length, { g0, g1, g2, g3, g4, g5, g6, errs });
  // a DEBUG display floats where the program put it unless the person docks that kind; then the next run's dock too
  const dbg = await pg.evaluate(async () => { const o = {}, w = () => document.querySelector('.dbgwin');
    document.getElementById('bp-debug').checked = true; await PropellerBench.tool('live_p2', { action: 'restart' });
    for (let i = 0; i < 60 && !w(); i++) await new Promise(r => setTimeout(r, 100));
    o.has = !!w(); o.btn = !!w() && !!w().querySelector('.dock-btn'); o.floats = !!w() && w().parentNode.id !== 'dock';
    w().querySelector('.dock-btn').click(); o.docked = w().parentNode.id === 'dock' && getComputedStyle(w()).position === 'relative' && !document.getElementById('dock').hidden;
    await PropellerBench.tool('live_p2', { action: 'restart' });
    for (let i = 0; i < 60 && !(w() && w().parentNode.id === 'dock'); i++) await new Promise(r => setTimeout(r, 100));
    o.again = !!w() && w().parentNode.id === 'dock';
    await PropellerBench.tool('live_p2', { action: 'stop' }); document.getElementById('bp-debug').checked = false; spin2dock.forget(); spin2dock.auto(!window.__noDock);
    return o; });
  check('the dock, a DEBUG display: it has a dock button and floats where the program put it; docked, it sits in the column, and the next run\'s display docks too (the choice is kept for each kind of window)', dbg.has && dbg.btn && dbg.floats && dbg.docked && dbg.again && !errs.length, { dbg, errs });
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1200, height: 800 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got, null, 1).slice(0, 3000))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
