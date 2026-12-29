const { chromium } = require('/home/claude/work/pb/node_modules/playwright'); const fs = require('fs');
(async () => {
  const browser = await chromium.launch(); const pg = await (await browser.newContext()).newPage();
  await pg.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} });
  await pg.goto('file:///home/claude/work/pb/dist/p2-bench.html'); await pg.waitForFunction(() => window.editor && window.editor.buf && window.PropellerBench);
  await pg.evaluate(([u, w]) => { PropellerBench.open('user.spin', u, { replace: true, top: false }); PropellerBench.open('wrap.spin', w, { replace: true, top: true }); }, [fs.readFileSync(process.argv[3] || 'user.spin', 'utf8'), fs.readFileSync('wrap.spin', 'utf8')]); await pg.waitForTimeout(300);
  const r = await pg.evaluate(() => PropellerBench.tool('compile', {})); if (!r.ok) console.log(JSON.stringify(r));
  const l = await pg.evaluate(() => PropellerBench.tool('get_listing', { from: 1, count: 2000 })); fs.writeFileSync('wrap.lst', l.lines || '');
  console.log((l.lines || '').split('\n').filter(x => new RegExp(process.argv[2] || 'object at').test(x)).join('\n'));
  await browser.close();
})();
