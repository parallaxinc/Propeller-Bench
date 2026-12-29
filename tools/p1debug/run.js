const { chromium } = require('/home/claude/work/pb/node_modules/playwright'); const fs = require('fs');
(async () => {
  const browser = await chromium.launch(); const pg = await (await browser.newContext()).newPage(); pg.on('pageerror', e => console.log('PAGEERROR', e.message));
  await pg.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} });
  await pg.goto('file:///home/claude/work/pb/dist/p2-bench.html'); await pg.waitForFunction(() => window.editor && window.editor.buf && window.PropellerBench);
  const user = fs.readFileSync(process.argv[2] || 'user.spin', 'utf8'), wrap = fs.readFileSync('wrap.spin', 'utf8'), clocks = +(process.argv[3] || 60000000);
  const run = async (top) => { await pg.evaluate(([u, w, top]) => { PropellerBench.open('user.spin', u, { replace: true, top: !top }); if (top) PropellerBench.open('wrap.spin', w, { replace: true, top: true }); }, [user, wrap, top]); await pg.waitForTimeout(300);
    let r = await pg.evaluate(c => PropellerBench.tool('test_program', { clocks: c, until: [{ serial: 'done' }] }), clocks); if (!r.compiled) return JSON.stringify(r.errors);
    return (r.until && r.until.met ? '' : '[NOT DONE at ' + r.clocks + '] ') + r.serialOutput + '  | cogs ' + r.cogs.filter(c => c.running).map(c => c.id + ':' + c.kind).join(' '); };
  const a = await run(false), b = await run(true);
  console.log('plain  :', a); console.log('wrapped:', b); console.log(a.split('|')[0] === b.split('|')[0] ? 'SAME OUTPUT' : 'DIFFERENT');
  await browser.close();
})();
