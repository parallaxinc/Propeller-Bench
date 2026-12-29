// (v227) dgately's report of 29 Nov 2026 (macOS, Safari): the status bar kept "error: Cannot find X.spin2" after the
// file had been given and the program compiled and ran; and Add files... / File | Open did not seem to add the files.
// Called from run.js; also alone.
const path = require('path');
const TOP = 'CON _clkfreq = 20_000_000\nOBJ\n  kid : "statuskid"\nPUB go()\n  kid.hello()\n  repeat\n';
const KID = 'PUB hello()\n  pinhigh(56)\n';
module.exports = async function statusbarChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.spin2build && window.spin2project && window.editor && window.editor.buf);
  await pg.evaluate(async src => { await window.spin2project.openFile({ name: 'statustop.spin2' }, new TextEncoder().encode(src), { asTop: true }); }, TOP);
  await pg.evaluate(() => { editor.setSelection({ line: 2, ch: 2 }, { line: 2, ch: 2 }); });
  await pg.evaluate(() => spin2build.compile()); await pg.waitForTimeout(300);
  const bad = await pg.evaluate(() => ({ diag: document.getElementById('st-diag').textContent, marks: editor.diagnostics.length }));
  // the file is given by Add files... (the build pane's button): its input is in the page while the dialog is up, and the compile follows
  const [fc] = await Promise.all([pg.waitForEvent('filechooser'), pg.evaluate(() => document.getElementById('bp-files').click())]);
  const inPage = await pg.evaluate(() => document.querySelectorAll('input.bench-pick[type=file]').length);
  await fc.setFiles({ name: 'statuskid.spin2', mimeType: 'text/plain', buffer: Buffer.from(KID) });
  await pg.waitForFunction(() => window.spin2build.last && window.spin2build.last.ok, null, { timeout: 15000 }).catch(() => {});
  await pg.waitForTimeout(200);
  const good = await pg.evaluate(() => ({ diag: document.getElementById('st-diag').textContent, marks: editor.diagnostics.length, ok: !!(spin2build.last && spin2build.last.ok), left: document.querySelectorAll('input.bench-pick').length, line: editor.sel.head.line }));
  check('the status bar: with the cursor on the OBJ line of a file that cannot be found it says "error: Cannot find ..."; when Add files... gives the file (its input is in the page while the dialog is up, and gone after) the compile follows, succeeds, and the status bar\'s error goes AT ONCE - the cursor has not moved',
    /^error: .*statuskid/i.test(bad.diag) && bad.marks > 0 && inPage === 1 && good.ok && good.marks === 0 && good.diag === '' && good.left === 0 && good.line === 2, { bad, inPage, good });
  // (v253-pre24; Chip, 16 Dec 2026) OVERSTRIKE: the Ins key (and a click on the status bar's word); typing takes the place of what is there
  await pg.evaluate(() => { PropellerBench.open('ovr.spin2', "' 0123456789\n' abc\n", { top: true, replace: true }); editor.focus(); editor.setSelection({ line: 0, ch: 4 }, { line: 0, ch: 4 }); });
  const insWord = () => pg.evaluate(() => document.getElementById('st-ins').textContent);
  const o0 = await insWord(); await pg.keyboard.press('Insert'); const o1 = await insWord();
  await pg.keyboard.type('XY'); const o2 = await pg.evaluate(() => ({ l: editor.buf.lines[0], ch: editor.sel.head.ch }));
  await pg.keyboard.press('Backspace'); const o3 = await pg.evaluate(() => ({ l: editor.buf.lines[0], ch: editor.sel.head.ch }));
  await pg.evaluate(() => editor.setSelection({ line: 1, ch: 4 }, { line: 1, ch: 4 })); await pg.keyboard.type('WXYZ'); const o4 = await pg.evaluate(() => editor.buf.lines[1]);
  await pg.keyboard.press('Backspace'); const o5 = await pg.evaluate(() => editor.buf.lines[1]);
  await pg.click('#st-ins'); const o6 = await insWord(); await pg.evaluate(() => editor.setSelection({ line: 0, ch: 2 }, { line: 0, ch: 2 })); await pg.keyboard.type('Q'); const o7 = await pg.evaluate(() => editor.buf.lines[0]);
  check('overstrike: the Ins key changes Insert to Overstrike (the status bar says which; a click on the word changes it back); typed characters take the place of the ones under the caret and the line keeps its length; Backspace steps back and leaves a blank; past the end of the line typing adds, and Backspace there takes away; back in Insert a character pushes the rest along',
    o0 === 'Insert' && o1 === 'Overstrike' && o2.l === "' 01XY456789" && o2.ch === 6 && o3.l === "' 01X 456789" && o3.ch === 5 && o4 === "' abWXYZ" && o5 === "' abWXY" && o6 === 'Insert' && o7 === "' Q01X 456789", { o0, o1, o2, o3, o4, o5, o6, o7 });
  check('the status bar: no page errors', errs.length === 0, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1300, height: 900 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2500))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
