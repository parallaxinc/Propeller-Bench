// the Compile_Spin_to_PASM add-on in the real page: put it, open its window on motor_four.spin, press Compile, run the result
const { chromium } = require('playwright'), path = require('path'), fs = require('fs'), H = require('./harness.js');
(async () => {
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1500, height: 900 } }), pg = await ctx.newPage();
  const errs = []; pg.on('pageerror', x => errs.push(String(x)));
  await pg.goto('file://' + path.resolve(__dirname, '../../dist/p2-bench.html')); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2project && window.spin2build && window.spin2addons);
  const e = (f, a) => pg.evaluate(f, a), tool = (n, a) => pg.evaluate(([n, a]) => PropellerBench.tool(n, a), [n, a]);
  const src = H.readText(path.join(__dirname, 't', process.argv[2] || 'motor_four.spin')), name = process.argv[2] || 'motor_four.spin';
  const put = await tool('addon', { action: 'put', source: fs.readFileSync(path.join(__dirname, 'Compile_Spin_to_PASM.addon.txt'), 'utf8') }); console.log('put:', JSON.stringify(put).slice(0, 300));
  await e(async ([name, text]) => { PropellerBench.open(name, text, { top: true, replace: true }); for (const d of spin2project.docs.slice()) if (d.name !== name) { d.buf.markSaved(); await spin2project.close(d); } await new Promise(r => setTimeout(r, 300)); }, [name, src]);
  await e(() => spin2addons.openList()); await pg.waitForFunction(() => !!document.querySelector('#ao-list button[data-tool="Compile_Spin_to_PASM"]'), null, { timeout: 15000 }); await pg.waitForTimeout(400);
  await pg.screenshot({ path: '/tmp/shots/addon-list.png' });
  await pg.click('#ao-list button[data-tool="Compile_Spin_to_PASM"]'); await pg.waitForFunction(() => !!document.querySelector('.ao-win[data-addon="Compile_Spin_to_PASM"] iframe'), null, { timeout: 15000 }); await pg.waitForTimeout(1500);
  const fr = await (await pg.$('.ao-win[data-addon="Compile_Spin_to_PASM"] iframe')).contentFrame();
  console.log('before:', await fr.evaluate(() => document.getElementById('msg').textContent));
  await pg.screenshot({ path: '/tmp/shots/addon-before.png' });
  await fr.click('#go'); await pg.waitForTimeout(1500);
  console.log('after: ', await fr.evaluate(() => document.getElementById('msg').textContent), '| tabs:', await e(() => spin2project.docs.map(d => d.name).join(', ')));
  console.log(await fr.evaluate(() => document.getElementById('rep').textContent));
  await pg.screenshot({ path: '/tmp/shots/addon-after.png' });
  console.log('page errors:', errs.length, errs.slice(0, 3));
  await b.close();
})();
