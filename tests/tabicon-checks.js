// (v256-pre4) THE TAB'S ICON IS TOLD TO THE BROWSER AGAIN when the tab comes back into view. Chip: "Why does our Propeller icon keep
// disappearing in our window tab?" The tab strip itself cannot be seen from a test: what is checked is that fresh icon links are put in
// the head, the same icons, no more of them, and not more than once in 2 s. Called from run.js; also alone: node tests/tabicon-checks.js
const path = require('path');
module.exports = async function tabIconChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2reIcon);
  const look = () => pg.evaluate(() => { const L = [...document.head.querySelectorAll('link[rel="icon"]')]; return { n: L.length, hrefs: L.map(l => l.getAttribute('href').slice(0, 40) + ':' + l.getAttribute('href').length), types: L.map(l => l.type), marked: L.map(l => !!l.__seen) }; });
  await pg.waitForTimeout(3300);      // (the one a few seconds after the start)
  const a = await look();
  await pg.evaluate(() => document.head.querySelectorAll('link[rel="icon"]').forEach(l => { l.__seen = true; }));
  await pg.waitForTimeout(2100); await pg.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); const b = await look();
  await pg.evaluate(() => document.head.querySelectorAll('link[rel="icon"]').forEach(l => { l.__seen = true; }));
  await pg.evaluate(() => { dispatchEvent(new Event('focus')); }); const c = await look();
  check('the tab\'s icons (the hat as a PNG and as an SVG, in the page) are put in the head afresh when the tab comes back into view - the same two, no more - and not again within 2 s (a focus just after left them alone)',
    a.n === 2 && b.n === 2 && JSON.stringify(a.hrefs) === JSON.stringify(b.hrefs) && /image\/png/.test(b.types[0] + b.types[1]) && /svg/.test(b.types.join()) && b.marked.every(x => !x) && c.marked.every(x => x) && !errs.length, { a, b, c, errs });
  await pg.close();
};
if (require.main === module) (async () => { const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let bad = 0;
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, got) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 1500))); }); await b.close(); process.exit(bad ? 1 : 0); })();
