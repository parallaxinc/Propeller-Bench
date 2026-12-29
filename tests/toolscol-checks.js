// (v264-pre5) THE TOOLS COLUMN COMES WHEN IT IS ASKED FOR. Chip, 28 Dec 2026: "I have seen the VIRTUAL button and View|Tools actually not work for bringing
// the P1/P2 virtual tools bar up." Two faults (src/app.js): the switch turned a wish that could not be seen, and with no pane shown under the control row
// the list could not come at all. Called from run.js; also alone.
module.exports = async function toolsColChecks(ctx, DIST, check) {
  const fresh = async () => { const pg = await ctx.newPage(); pg.errs = []; pg.on('pageerror', e => pg.errs.push(e.message)); await pg.setViewportSize({ width: 1366, height: 768 });
    await pg.addInitScript(() => { try { if (!sessionStorage.getItem('tc.t')) { sessionStorage.setItem('tc.t', '1'); localStorage.removeItem('spin2.toolsCol'); localStorage.removeItem('spin2.panes'); } } catch {} window.__noTools = false; });
    await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2build && window.spin2tools && window.spin2panes); return pg; };
  const col = pg => pg.evaluate(() => ({ shown: document.getElementById('vp2-tools').getClientRects().length > 0, tick: document.getElementById('vp2-tools-btn').getAttribute('aria-expanded'), panel: !document.getElementById('buildpanel').hidden }));
  const sw = async pg => { await pg.click('#tbm-view .tb-menu-btn'); await pg.click('#vp2-tools-btn'); await pg.waitForTimeout(250); await pg.keyboard.press('Escape'); await pg.waitForTimeout(100); };
  const cap = async pg => { await pg.click('#tbg-virtual .cap'); await pg.waitForTimeout(300); };
  for (const [chip, name, src] of [['P2', 'tc.spin2', 'PUB go()\n  repeat\n    pintoggle(56)\n    waitms(100)\n'], ['P1', 'tc.spin', 'PUB go\n  dira[16]~~\n  repeat\n    !outa[16]\n    waitcnt(clkfreq / 10 + cnt)\n']]) {
    // 1. the switch pressed before any Virtual view: the list comes (it turned the wish off, unseen, and then no run brought the list)
    let pg = await fresh(); await pg.evaluate(([n, s]) => PropellerBench.open(n, s, { top: true, replace: true }), [name, src]); await pg.waitForTimeout(300);
    const a0 = await col(pg); await sw(pg); const a1 = await col(pg); await pg.keyboard.press('F8'); await pg.waitForTimeout(2500); const a2 = await col(pg);
    await pg.evaluate(() => spin2vp2.simulate()); await pg.waitForFunction(() => spin2vp2.active, null, { timeout: 30000 }).catch(() => {}); await pg.waitForTimeout(400); const a3 = await col(pg);
    check(`the Tools column (${chip}) - View > Tools PRESSED WHERE NO LIST IS brings the list, and the Virtual side with it; a compile and a run leave it there; the menu's tick says what is seen`,
      !a0.shown && a0.tick === 'false' && a1.shown && a1.panel && a1.tick === 'true' && a2.shown && a3.shown, { a0, a1, a2, a3 });
    // 2. the switch takes it away, VIRTUAL twice leaves that choice, the switch brings it back
    await sw(pg); const b0 = await col(pg); await cap(pg); const b1 = await col(pg); await cap(pg); const b2 = await col(pg); await sw(pg); const b3 = await col(pg);
    check(`the Tools column (${chip}) - taken away by its switch it stays away through VIRTUAL off and on (the person's choice), and the switch brings it back at one press`, !b0.shown && b0.tick === 'false' && !b1.shown && !b1.panel && !b2.shown && b2.panel && b3.shown && b3.tick === 'true', { b0, b1, b2, b3 });
    // 3. VIRTUAL puts the side away and brings it back, the list with it; the switch pressed while the side is away brings both
    await cap(pg); const c1 = await col(pg); await cap(pg); const c2 = await col(pg); await cap(pg); await sw(pg); const c3 = await col(pg);
    check(`the Tools column (${chip}) - VIRTUAL puts the side away and brings it back with the list; View > Tools pressed while the side is away brings the side and the list`, !c1.shown && !c1.panel && c2.shown && c2.panel && c3.shown && c3.panel, { c1, c2, c3 });
    await pg.evaluate(() => spin2vp2.stop()); await pg.close();
    // 4. with no pane shown under the control row a run still brings the list (v264-pre4 asked #vp2's box, which has none then)
    pg = await fresh(); await pg.evaluate(() => { for (const n of ['pins', 'term', 'msgs', 'list']) spin2panes.show(n, false); });
    await pg.evaluate(async ([n, s]) => { PropellerBench.open(n, s, { top: true, replace: true }); await new Promise(r => setTimeout(r, 300)); await spin2vp2.simulate(); }, [name, src]); await pg.waitForFunction(() => spin2vp2.active, null, { timeout: 30000 }).catch(() => {}); await pg.waitForTimeout(500);
    const d0 = await col(pg); await cap(pg); await cap(pg); const d1 = await col(pg);
    check(`the Tools column (${chip}) - WITH NO PANE SHOWN under the control row a run brings the list, and VIRTUAL off and on brings it again; no error on the page`, d0.shown && d1.shown && !pg.errs.length, { d0, d1, errs: pg.errs });
    await pg.evaluate(() => { spin2vp2.stop(); spin2panes.show('pins', true); spin2panes.show('term', true); }); await pg.close();
  }
};
if (require.main === module) (async () => { const { chromium } = require('playwright'); const path = require('path'); const b = await chromium.launch(); const ctx = await b.newContext(); let bad = 0;
  await module.exports(ctx, 'file://' + path.resolve(process.argv[2] || path.join(__dirname, '..', 'dist', 'p2-bench.html')), (n, ok, d) => { if (!ok) bad++; console.log((ok ? '  ✓ ' : '  ✗ ') + n.slice(0, 170) + (ok ? '' : '\n      ' + JSON.stringify(d))); });
  await b.close(); process.exit(bad ? 1 : 0); })();
