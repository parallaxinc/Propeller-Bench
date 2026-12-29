// compile wrap.spin (+ user) in the page and save the binary
const { chromium } = require('/home/claude/work/pb/node_modules/playwright'); const fs = require('fs');
(async () => {
  const browser = await chromium.launch(); const pg = await (await browser.newContext()).newPage();
  await pg.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} });
  await pg.goto('file:///home/claude/work/pb/dist/p2-bench.html'); await pg.waitForFunction(() => window.editor && window.editor.buf && window.PropellerBench && window.spin2build);
  const top = process.argv[2] || 'wrap.spin';
  await pg.evaluate(([u, w, top]) => { PropellerBench.open('user.spin', u, { replace: true, top: top === 'user.spin' }); if (top !== 'user.spin') PropellerBench.open('wrap.spin', w, { replace: true, top: true }); }, [fs.readFileSync(process.argv[4] || 'user.spin', 'utf8'), fs.readFileSync('wrap.spin', 'utf8'), top]); await pg.waitForTimeout(300);
  const b = await pg.evaluate(async () => { const r = await spin2build.compileText(undefined, {}); return r.ok ? Array.from(r.binary) : r.errors; });
  if (typeof b[0] !== 'number') console.log(JSON.stringify(b)); else { fs.writeFileSync(process.argv[3] || 'wrap.binary', Buffer.from(b)); console.log('binary', b.length); }
  await browser.close();
})();
