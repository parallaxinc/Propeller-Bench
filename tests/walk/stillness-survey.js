// LANE 7: THE STILLNESS SURVEY (STYLE-GUIDE 11, rule G: "it answers at once and stays still"; section 4: "a
// MutationObserver on the window must count nothing while the data stands still").
// Every window and every part of the page, watched for ten seconds with a MutationObserver (children, attributes and
// text, the whole subtree; each change given to the innermost window it is in) and, for a canvas - which says nothing to
// a MutationObserver - a count of its drawing calls. The program is demos/many/Cogs_In_One_Method: its pins never move
// and its one variable is added 0, so ITS DATA STANDS STILL WHILE IT RUNS, too. Two states a chip:
//   held      the Virtual chips paused; the real P1 (the simulated board) stopped at a breakpoint
//   running   the same program running free: only the clock and the instruction count move
// The Tools windows are watched four at a time (they are told apart by where a change is); any that is not at zero is
// then watched ALONE, and that count is the one written.
//     node tests/walk/stillness-survey.js [p2] [p1] [real] [held|running] [--ms 10000]   -> tests/walk/out/still-<chip>-<state>.json
const path = require('path'), fs = require('fs'), W = require('./lib');
const args = process.argv.slice(2), chips = args.filter(a => /^(p2|p1|real)$/.test(a)), states = args.filter(a => /^(held|running)$/.test(a)), MS = +(args[args.indexOf('--ms') + 1]) || 10000;
(async () => {
  for (const chip of chips.length ? chips : ['p2', 'p1', 'real']) for (const state of states.length ? states : ['held', 'running']) {
    const S = await W.open({ chip }); let st = await W.start(S, { running: state === 'running' && chip !== 'real' });
    if (chip === 'real' && state === 'running') { await S.ev(() => { for (const l of [...editor.breakpoints.keys ? editor.breakpoints.keys() : editor.breakpoints]) editor.toggleBreakpoint(l); document.getElementById('p1d-run').click(); }); await S.page.waitForTimeout(2500); st = await S.ev(() => { const s = spin2p1dbg.state(); return { stops: s.stops.length, running: s.running }; }); }
    console.log(`\n== ${chip} ${state}: ${JSON.stringify(st)}`);
    const all = await W.allScenes(S), tools = all.filter(s => s.tool), rest = all.filter(s => !s.tool), rows = new Map(), canv = new Map(), log = [];
    const watch = async (label, alone) => {
      await S.page.mouse.move(900, S.page.viewportSize().height - 8); await S.page.waitForTimeout(1500);
      const ms = MS, r = await S.ev(ms => __walk.still(ms), MS, MS + 30000); if (!r || r.timedOut) { log.push(label + ': the watch did not come back'); return []; }
      const hot = [];
      for (const g of r.regions) { const k = g.lane + '|' + g.name, old = rows.get(k); if (g.n) hot.push(g.name);
        if (!old || alone && alone.includes(g.name) || (!old.alone && g.n > old.n)) rows.set(k, { ...g, scene: label, alone: !!(alone && alone.includes(g.name)), frames: r.frames }); }
      for (const c of r.canvases) { const k = c.lane + '|' + c.name + '|' + c.what, old = canv.get(k); if (!old || c.draws > old.draws || alone && alone.includes(c.name)) canv.set(k, { ...c, scene: label }); if (c.draws > 2 && !(c.what === 'canvas.s2e-canvas' && c.draws <= ms / 500) && !hot.includes(c.name)) hot.push(c.name); }
      console.log(`  ${label.slice(0, 44).padEnd(44)} ${r.regions.filter(g => g.n).map(g => g.name + ' ' + g.n).join(' · ') || 'still'}${r.canvases.filter(c => c.draws).length ? '   | redrawn: ' + r.canvases.filter(c => c.draws).map(c => c.name + ' ' + c.draws + 'x').join(' · ') : ''}`);
      return hot; };
    for (const sc of rest.filter(s => s.name === 'page')) { await sc.enter(); await watch('page'); }
    // the Tools windows four at a time, then each that moved alone
    const again = [];
    for (let i = 0; i < tools.length; i += 4) { const g = tools.slice(i, i + 4), names = []; for (const sc of g) { try { if (await sc.enter()) names.push(sc.name); } catch {} }
      const regs = await S.ev(() => __walk.windows().map(r => r.name)); const hot = await watch(names.join(' + '));
      for (const sc of g) again.push([sc, hot]); for (const sc of g.reverse()) { try { await sc.leave(); } catch {} } await W.shutAll(S); }
    for (const [sc, hot] of again) { let ok = false; try { ok = await sc.enter(); } catch {} if (!ok) continue; const mine = await S.ev(() => __walk.windows().map(r => r.name));
      if (mine.some(n => hot.includes(n))) await watch(sc.name + ' (alone)', mine); try { await sc.leave(); } catch {} await W.shutAll(S); }
    for (const sc of rest.filter(s => s.name !== 'page' && !/^box |^Comment$|^tab menu$/.test(s.name))) { let ok = false; try { ok = await sc.enter(); } catch (e) { log.push(sc.name + ': ' + e.message.slice(0, 80)); } if (!ok) { try { await sc.leave(); } catch {} continue; }
      const mine = await S.ev(() => __walk.windows().map(r => r.name)); await watch(sc.name, mine); try { await sc.leave(); } catch {} }
    fs.mkdirSync(W.OUT, { recursive: true });
    fs.writeFileSync(path.join(W.OUT, `still-${chip}-${state}.json`), JSON.stringify({ chip, state, ms: MS, when: new Date().toISOString(), regions: [...rows.values()], canvases: [...canv.values()], log, errs: S.errs, cons: S.cons }, null, 1));
    if (S.errs.length) console.log('  PAGE ERRORS:', S.errs.slice(0, 5)); if (log.length) console.log('  log:', log.join(' | '));
    await S.close();
  }
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
