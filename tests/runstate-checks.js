// (v227-pre25) the state badge over each debugger's bar (src/runstate.js): Chip, 30 Nov 2026 - "it seems hard to know if you
// are running or stopped, at a breakpoint, etc." The Virtual P1 and the Virtual P2 are walked through their states here;
// the real P1's debugger's badge is read in p1-realdebug-checks.js. Called from run.js; also alone.
const path = require('path');
const P1 = 'CON\n  _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\nVAR\n  long n\nPUB main\n  dira[16]~~\n  repeat\n    n++\n    outa[16] := n >> 4\n';
const P2 = 'CON _clkfreq = 20_000_000\nVAR\n  long n\nPUB go()\n  repeat\n    n++\n    pinwrite(56, n >> 4)\n';
module.exports = async function runstateChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.spin2vp2 && window.spin2project && window.spin2runstate && window.editor && window.editor.buf);
  const rd = () => pg.evaluate(() => { const r = document.getElementById('vp2-state'), p = r.querySelector('.run-state'), i = p && p.querySelector('i'); return { state: r.dataset.state, label: p ? p.querySelector('b').textContent : '', where: p && p.querySelector('span') ? p.querySelector('span').textContent : '', hint: (r.querySelector('.rs-hint') || {}).textContent || '', colour: p ? getComputedStyle(p).color : '', moving: i ? getComputedStyle(i).animationName : '', shown: !r.hidden && r.offsetHeight > 0 }; });
  for (const [chip, name, src, bp, key] of [['P1', 'rs1.spin', P1, 8, 'Run (F9)'], ['P2', 'rs2.spin2', P2, 5, 'Run (F9)']] /* (v261-pre7: the stopped panel names the button that is there - "Press Run P2 (F9) to compile and start"; it said "Press Virtual P2 (or Run)", and nothing is called that: the newcomer's stopper 9, lane 4) */) {
    await pg.evaluate(async ([name, src]) => { await spin2project.openFile({ name }, new TextEncoder().encode(src), { asTop: true }); spin2build.setView('vp2'); }, [name, src]); await pg.waitForTimeout(500);
    const idle = await rd();
    await pg.evaluate(() => spin2vp2.simulate()); await pg.waitForFunction(() => spin2vp2.active, null, { timeout: 15000 }); await pg.waitForTimeout(700); const run = await rd();
    await pg.click('#vp2-run'); await pg.waitForFunction(() => document.getElementById('vp2-state').dataset.state === 'paused', null, { timeout: 8000 }).catch(() => {}); const pause = await rd();
    await pg.click('#vp2-step'); await pg.waitForTimeout(900); const step = await rd();
    await pg.evaluate(l => editor.toggleBreakpoint(l), bp); await pg.waitForTimeout(200);
    await pg.click('#vp2-continue'); await pg.waitForFunction(() => document.getElementById('vp2-state').dataset.state === 'break', null, { timeout: 8000 }).catch(() => {}); const brk = await rd();
    await pg.evaluate(l => editor.toggleBreakpoint(l), bp); await pg.click('#vp2-continue'); await pg.waitForTimeout(600); const on = await rd();
    await pg.evaluate(() => spin2vp2.stop()); await pg.waitForTimeout(400); const end = await rd();
    const cols = new Set([run.colour, pause.colour, brk.colour, idle.colour]);
    check(`the state badge, Virtual ${chip}: a row over the bar names the state - NOT RUNNING before a run (how to start), RUNNING with a beating mark (Pause, breakpoints, hover, Values), PAUSED after Pause with the cog, file and line, "after a step" after Step, AT A BREAKPOINT at one, RUNNING again after Continue, NOT RUNNING after Stop; four different colours for idle, running, paused and breakpoint`,
      idle.shown && idle.state === 'idle' && idle.label === 'NOT RUNNING' && idle.hint.includes(key) && run.state === 'running' && run.label === 'RUNNING' && run.moving === 'rs-beat' && /Pause \(F5\)/.test(run.hint) && /breakpoint/.test(run.hint)
      && pause.state === 'paused' && pause.label === 'PAUSED' && new RegExp('^cog 0 · ' + name.replace('.', '\\.') + ' line \\d+$').test(pause.where) && pause.hint === '' && pause.moving === 'none'
      && step.state === 'paused' && / · after a step$/.test(step.where) && brk.state === 'break' && brk.label === 'AT A BREAKPOINT' && brk.where === `cog 0 · ${name} line ${bp + 1}` && on.state === 'running' && end.state === 'idle' && cols.size === 4,
      { idle, run, pause, step, brk, on, end });
  }
  check('the state badge: no page errors', errs.length === 0, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1400, height: 900 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2500))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
