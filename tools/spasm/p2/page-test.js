// the Compile_Spin2_to_PASM add-on in the real page: put it, open its window on a Spin2 program, press Compile, run both in the page's own test_program
// node tools/spasm/p2/page-test.js file.spin2      (needs dist/p2-bench.html: npm run build:web)
const { chromium } = require('playwright'), path = require('path'), fs = require('fs');
(async () => {
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1500, height: 900 } }), pg = await ctx.newPage();
  const errs = []; pg.on('pageerror', x => errs.push(String(x)));
  await pg.goto('file://' + path.resolve(__dirname, '../../../dist/p2-bench.html')); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2project && window.spin2build && window.spin2addons);
  const e = (f, a) => pg.evaluate(f, a), tool = (n, a) => pg.evaluate(([n, a]) => PropellerBench.tool(n, a), [n, a]);
  const f = process.argv[2], src = fs.readFileSync(f, 'latin1'), name = path.basename(f);
  const put = await tool('addon', { action: 'put', source: fs.readFileSync(path.join(__dirname, 'Compile_Spin2_to_PASM.addon.txt'), 'utf8') }); console.log('put:', JSON.stringify(put).slice(0, 200));
  await e(async ([name, text]) => { PropellerBench.open(name, text, { top: true, replace: true }); for (const d of spin2project.docs.slice()) if (d.name !== name) { d.buf.markSaved(); await spin2project.close(d); } await new Promise(r => setTimeout(r, 300)); }, [name, src]);
  await e(() => spin2addons.openList()); await pg.waitForFunction(() => !!document.querySelector('#ao-list button[data-tool="Compile_Spin2_to_PASM"]'), null, { timeout: 15000 }); await pg.waitForTimeout(400);
  await pg.click('#ao-list button[data-tool="Compile_Spin2_to_PASM"]'); await pg.waitForFunction(() => !!document.querySelector('.ao-win[data-addon="Compile_Spin2_to_PASM"] iframe'), null, { timeout: 15000 }); await pg.waitForTimeout(1500);
  const fr = await (await pg.$('.ao-win[data-addon="Compile_Spin2_to_PASM"] iframe')).contentFrame();
  console.log('before:', await fr.evaluate(() => document.getElementById('msg').textContent));
  await fr.click('#go'); await pg.waitForTimeout(1500);
  console.log('after: ', await fr.evaluate(() => document.getElementById('msg').textContent), '| tabs:', await e(() => spin2project.docs.map(d => d.name).join(', ')));
  console.log(await fr.evaluate(() => document.getElementById('rep').textContent));
  await pg.screenshot({ path: '/tmp/shots/p2-addon-after.png' });
  const pasm = await e(n => { const d = spin2project.docs.find(d => d.name === n); return d ? d.buf.text || (d.buf.getText && d.buf.getText()) || '' : ''; }, name.replace(/\.spin2$/i, '') + '_PASM.spin2');
  const clean = s => String(s || '').split('\n').filter(l => !/^Cog\d\s+INIT /.test(l)).slice(0, -1);
  const ra = await tool('test_program', { source: src, clocks: 6e6, debug: true }), rb = pasm ? await tool('test_program', { source: pasm, clocks: 6e6, debug: true }) : {};
  const A = clean(ra.debugOutput), Bb = clean(rb.debugOutput), n = Math.min(A.length, Bb.length);
  console.log('the tab holds', pasm.length, 'characters; DEBUG lines', A.length, '/', Bb.length, n && A.slice(0, n).join('\n') === Bb.slice(0, n).join('\n') ? 'THE SAME' : 'DIFFERENT', '|', (Bb[0] || JSON.stringify(rb).slice(0, 200)));
  console.log('page errors:', errs.length, errs.slice(0, 3));
  await b.close();
})();
