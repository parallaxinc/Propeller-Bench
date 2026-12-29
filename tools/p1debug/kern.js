const { chromium } = require('/home/claude/work/pb/node_modules/playwright'); const fs = require('fs');
(async () => {
  const browser = await chromium.launch(); const pg = await (await browser.newContext()).newPage(); pg.on('pageerror', e => console.log('PAGEERROR', e.message));
  await pg.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} });
  await pg.goto('file:///home/claude/work/pb/dist/p2-bench.html'); await pg.waitForFunction(() => window.editor && window.editor.buf && window.PropellerBench);
  await pg.evaluate(([u, w]) => { PropellerBench.open('user.spin', u, { replace: true, top: false }); PropellerBench.open('wrap.spin', w, { replace: true, top: true }); }, [fs.readFileSync(process.argv[2] || 'user.spin', 'utf8'), fs.readFileSync('wrap.spin', 'utf8')]); await pg.waitForTimeout(300);
  const T = (n, a) => pg.evaluate(([n, a]) => PropellerBench.tool(n, a), [n, a]);
  let r = await T('test_program', { clocks: 16000000 });
  if (!r.compiled) return console.log(JSON.stringify(r.errors)), browser.close();
  const ask = async q => { const n0 = (await T('inspect_run', { what: 'serial' })).p30.length; await T('continue_run', { clocks: 1200000, serial_in: '\x02' + q + '\r' }); return (await T('inspect_run', { what: 'serial' })).p30.slice(n0); };
  for (const q of (process.argv[3] || 'I|R0000 08|W7F00 41 42 43|R7F00 03|R7F01 01|R0004 02').split('|')) console.log(q, '->', JSON.stringify(await ask(q)));
  await browser.close();
})();
