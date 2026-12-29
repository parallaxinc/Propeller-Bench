// Run a STRETCH of tests/run.js's page checks alone, in a fresh page of the dist build (a full run takes ~8 minutes).
//   node tests/audit/onepage.js "<text where it starts>" "<text where it ends (not included)>"
//   e.g.  node tests/audit/onepage.js "// v100 (Chip's item 2)" "// the Streamer window: the bar's button opens it on the cog with a streamer;"
// (PW_CHANNEL=msedge on Windows.) The stretch must set up what it needs itself: nothing of the checks before it has run.
const fs = require('fs'), path = require('path');
const HERE = path.join(__dirname, '..', '..');
const { chromium } = require('playwright');
const src = fs.readFileSync(path.join(HERE, 'tests', 'run.js'), 'utf8');
const a0 = src.indexOf(process.argv[2]), b = a0 < 0 ? -1 : src.indexOf(process.argv[3], a0);
if (!process.argv[3] || a0 < 0 || b < 0) { console.log('start or end text not found'); process.exit(2); }
const body = src.slice(src.lastIndexOf('\n', a0) + 1, src.lastIndexOf('\n', b) + 1);
const root = HERE;
let failed = 0;
const check = (label, ok, detail) => { if (!ok) failed++; console.log((ok ? 'PASS ' : 'FAIL ') + label + (ok ? '' : '\n   ' + JSON.stringify(detail))); };
const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
(async () => {
  const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.goto('file://' + path.join(HERE, 'dist', 'p2-bench.html')); await page.waitForFunction(() => window.editor && window.styleSettings);
  const ev = (fn, arg) => page.evaluate(fn, arg);
  await eval('(async () => {' + body + '})()');
  console.log(errs.length ? 'page errors: ' + JSON.stringify(errs.slice(0, 3)) : 'no page errors');
  await browser.close(); process.exit(failed ? 1 : 0);
})().catch(e => { console.log('ERROR', e); process.exit(1); });
