// (v250-pre5) A RUN OF THE SAME PC_KEY / PC_MOUSE REQUEST SHOWS AS ONE LINE WITH ITS COUNT (src/debugwin.js render, REQ_RUN) -
// owed since v244-pre8 ("NOT DONE: folding the request lines in HIS Terminal"). Only the pane's view: the text is whole.
// Called from run.js; also alone: node tests/fold-request-checks.js
const path = require('path');
module.exports = async function foldRequestChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && typeof DebugDisplays !== 'undefined');
  const r = await pg.evaluate(() => {
    const req = '\x01`mon PC_KEY\x02\n', el = document.createElement('pre'), show = (t, cmds) => { DebugDisplays.render(el, t, cmds); return el.textContent; };
    const t = 'start\n' + req.repeat(57) + 'x = 5\n' + req + 'y = 6\n' + req.repeat(3) + '\x01`mon 1 2 3\x02\n'.repeat(2) + '\x01`m2 PC_MOUSE\x02\n'.repeat(2) + '\x01`mon PC_KEY PC_MOUSE\x02\n' + 'end\n';
    const view = new DebugDisplays.TermView(document.body.appendChild(document.createElement('pre'))); let whole = 'a\n'; view.update(whole, true);
    for (let i = 0; i < 40; i++) { whole += req; view.update(whole, true); } whole += 'b\n'; view.update(whole, true); const grown = view.el.textContent; view.el.remove();
    return { shown: show(t, true), hidden: show(t, false), spans: el.querySelectorAll('.dbg-cmd').length, grown };
  });
  check('with the window commands shown, a run of the same PC_KEY (or PC_MOUSE) request is ONE line with its count - 57 requests, then the program\'s own line - and a single request, a line that feeds a display and a different request are as they were; with the commands hidden nothing of them shows, as before; and a pane that grows line by line folds the same way',
    r.shown === 'start\n`mon PC_KEY  ×57\nx = 5\n`mon PC_KEY\ny = 6\n`mon PC_KEY  ×3\n`mon 1 2 3\n`mon 1 2 3\n`m2 PC_MOUSE  ×2\n`mon PC_KEY PC_MOUSE\nend\n' && r.hidden === 'start\nx = 5\ny = 6\nend\n' && r.grown === 'a\n`mon PC_KEY  ×40\nb\n' && !errs.length, { r, errs });
  await pg.close();
};
if (require.main === module) (async () => {
  process.env.PLAYWRIGHT_BROWSERS_PATH = process.env.PLAYWRIGHT_BROWSERS_PATH || '/opt/pw-browsers';
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let n = 0, bad = 0;
  const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 1800))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); await b.close(); console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
})();
