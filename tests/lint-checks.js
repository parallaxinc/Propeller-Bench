// v214, the lint (src/lint.js): a reserved word used as a name, PROVED by compiling with it renamed; and columns out
// of line on the lines just written. Called from run.js; also alone.
const path = require('path'), fs = require('fs');
module.exports = async function lintChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2lint);
  const GOOD = fs.readFileSync(path.join(__dirname, 'fixtures', 'sine8.spin2'), 'utf8');
  const r = await pg.evaluate(async GOOD => {
    const B = PropellerBench, o = {};
    B.open('lint.spin2', GOOD, { replace: true });
    o.good = await B.tool('compile', { source: GOOD });
    const STEP = GOOD.replace(/\bdphase\b/g, 'step');                                   // (what the session first wrote: `step long 0`)
    o.step = await B.tool('compile', { source: STEP }); o.stepT = await B.tool('test_program', { source: STEP, clocks: 100000 });
    o.loc = await B.tool('compile', { source: 'CON _clkfreq = 20_000_000\nPUB go() | loc\n  loc := 3\n  repeat\n' });
    // a word of the lists that IS allowed where it stands (a local called "log": LOG is an operator only from a later language version) is suspected,
    // tried, and NOT blamed for a different fault; one that is not allowed (a DAT label "next") is blamed beside it
    o.field = await B.tool('compile', { source: 'CON _clkfreq = 20_000_000\nPUB go() | log\n  log := 3\n  x := \n' });
    o.next = await B.tool('compile', { source: 'CON _clkfreq = 20_000_000\nPUB go()\n  coginit(COGEXEC_NEW, @next, 0)\n  x := \nDAT org\nnext  jmp #next\n' });
    // columns: a line whose instruction is two columns out, and a comment two columns out, among aligned neighbours
    const COLS = GOOD.replace(/^dphase        long/m, 'dphase          long').replace("(clkfreq / SAMPLE)  ' the phase", "(clkfreq / SAMPLE)    ' the phase");
    o.cols = await B.tool('test_program', { source: COLS, clocks: 100000 });
    o.open = B.open('lint2.spin2', COLS);
    B.open('lint.spin2', GOOD, { replace: true }); o.same = await B.tool('test_program', { clocks: 100000 });
    return o;
  }, GOOD);
  check('the lint, a reserved word as a name: with a DAT label called "step" the compile fails with the compiler\'s dark message and the result\'s hints say STEP is a reserved word, proved (renamed, the program compiles) - from compile and from test_program; a local called "loc" likewise; a local called "log", which the compiler allows, is not blamed for a different fault, while one called "next" is (and the fault left is named); a program that compiles has no hints',
    r.good.ok && !r.good.hints && !r.step.ok && r.step.hints && /"step" is declared as a DAT label.*STEP is a reserved word.*Proved: with it renamed the program compiles/.test(r.step.hints[0]) && !r.stepT.compiled && r.stepT.hints && /STEP/.test(r.stepT.hints[0])
    && !r.loc.ok && r.loc.hints && /"loc" is declared as a local variable.*Proved/.test(r.loc.hints[0]) && !r.field.ok && !r.field.hints && !r.next.ok && r.next.hints && /"next".*Proved: with it renamed that error goes; the next is 4:/.test(r.next.hints[0]) && !errs.length, { good: r.good, step: r.step, stepT: r.stepT.hints, loc: r.loc, field: r.field, next: r.next, errs });
  check('the lint, columns: a DAT line whose "long" is two columns right of its neighbours\' and a comment two columns right of the comments around it are both reported, by line, from test_program and from PropellerBench.open - and only for lines that are not already in the person\'s file (the same text again reports nothing)',
    r.cols.compiled && r.cols.columns && r.cols.columns.length === 2 && /line 17: the comment starts in column 45.*column 43/.test(r.cols.columns[0]) && /line 47: the instruction starts in column 17.*column 15/.test(r.cols.columns[1])
    && r.open.columns && r.open.columns.length === 2 && r.same.compiled && !r.same.columns, { cols: r.cols.columns, open: r.open, same: r.same.columns });
  // the person's own Compile: the Messages list carries the hint under the compiler's error
  const msg = await pg.evaluate(async GOOD => { PropellerBench.open('lint3.spin2', GOOD.replace(/\bdphase\b/g, 'step'), { replace: true });
    await spin2commands.compile(); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50));
    const a = document.getElementById('bp-msgs').innerText; PropellerBench.open('lint3.spin2', GOOD, { replace: true });
    await spin2commands.compile(); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50));
    return { a, b: document.getElementById('bp-msgs').innerText, ok: spin2build.last && spin2build.last.ok }; }, GOOD);
  check('the lint, for the person: Compile on a program with a DAT label called "step" lists the compiler\'s error and under it "Hint: "step" (declared on line 47) is a reserved word in Spin2 ... Rename it and the program compiles."; the corrected program compiles with no hint',
    /Expected a constant, unary operator/.test(msg.a) && /Hint: "step" \(declared on line 47\) is a reserved word in Spin2 - a Spin2 flow word - and cannot be used as a name\. Rename it and the program compiles\./.test(msg.a) && msg.ok && !/Hint:/.test(msg.b) && !errs.length, { msg, errs });
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1200, height: 800 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got, null, 1).slice(0, 3500))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
