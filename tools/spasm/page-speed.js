// how fast the page's Virtual P1 runs a program (simulated seconds per real second), bytecode and compiled
const { chromium } = require('playwright'), path = require('path'), fs = require('fs'), { compile } = require('./gen.js'), H = require('./harness.js');
(async () => {
  const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1500, height: 900 } });
  const f = path.join(__dirname, 't', process.argv[2] || 'starswarm_p1.spin'), src = H.readText(f), pasm = compile(src, 'p.spin', { files: H.siblings(f).text }).text;
  for (const [n, text] of [['bytecode', src], ['compiled', pasm]]) {
    const pg = await ctx.newPage(); await pg.goto('file://' + path.resolve(__dirname, '../../dist/p2-bench.html')); await pg.waitForFunction(() => window.editor && window.spin2vp2 && window.spin2project);
    await pg.evaluate(t => { spin2project.openFile({ name: 'game.spin' }, new TextEncoder().encode(t), { asTop: true }); }, text.replace(/[^\x00-\xFF]/g, '?'));
    if (process.argv[4]) await pg.evaluate(([t, n]) => { for (let k = 0; k < n; k++) spin2project.openFile({ name: 'extra' + k + '.spin' }, new TextEncoder().encode(t), {}); spin2project.activate(spin2project.byName('game.spin')); }, [pasm.replace(/[^\x00-\xFF]/g, '?'), +process.argv[4]]);
    if (process.argv[3] === 'addon') { await pg.evaluate(([n, a]) => PropellerBench.tool(n, a), ['addon', { action: 'put', source: fs.readFileSync(path.join(__dirname, 'Compile_Spin_to_PASM.addon.txt'), 'utf8') }]); await pg.evaluate(() => spin2addons.openList()); await pg.waitForFunction(() => !!document.querySelector('#ao-list button[data-tool="Compile_Spin_to_PASM"]'), null, { timeout: 15000 }); await pg.click('#ao-list button[data-tool="Compile_Spin_to_PASM"]'); await pg.waitForTimeout(1500); }
    await pg.evaluate(() => spin2vp2.simulate()); await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.chip === 'p1', null, { timeout: 30000 });
    await pg.waitForTimeout(3000); const s0 = await pg.evaluate(() => ({ k: Object.keys(spin2vp2.state).join(','), t: spin2vp2.state.t || spin2vp2.state.seconds || spin2vp2.state.clk || 0, st: document.getElementById('bp-status').textContent, clock: (document.getElementById('vp2-clock') || {}).textContent }));
    await pg.waitForTimeout(10000); const s1 = await pg.evaluate(() => ({ t: spin2vp2.state.t || spin2vp2.state.seconds || spin2vp2.state.clk || 0, clock: (document.getElementById('vp2-clock') || {}).textContent, st: document.getElementById('bp-status').textContent }));
    console.log(n, process.argv[3] || 'no add-on window', process.argv[4] ? process.argv[4] + ' more tabs' : '', 'simulated seconds in 10 real:', (s1.t - s0.t).toFixed(4));
    await pg.screenshot({ path: `/tmp/shots/speed-${n}.png` }); await pg.close();
  }
  await b.close();
})();
