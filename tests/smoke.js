// (v235) THE SMOKE CHECK: what a change of the version line or of the handoff needs, and the first thing of every
// tests/fast.js run - both built pages (dist/p2-bench.html and the packed dist/p2-bench.min.html) open, show the
// version index.html has, compile and run a Spin2 and a Spin program on the private simulators and measure a pin,
// start the visible Virtual P2, and have no error in the page. About 15 seconds.
//   node tests/smoke.js
const path = require('path'), fs = require('fs');
const ROOT = path.join(__dirname, '..');
const P2 = 'CON _clkfreq = 20_000_000\nPUB go()\n  repeat\n    pintoggle(8)\n    waitms(1)\n';
const P1 = 'CON _clkmode = xtal1 + pll16x\n    _xinfreq = 5_000_000\nPUB go\n  dira[16]~~\n  repeat\n    !outa[16]\n    waitcnt(clkfreq / 1000 + cnt)\n';
module.exports = async function smoke(ctx, DIST, check) {
  const want = (/class="brand-ver"[^>]*>([^<]+)</.exec(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')) || [])[1];
  for (const file of ['p2-bench.html', 'p2-bench.min.html']) {
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    const o = {};
    try {
      await pg.goto('file://' + path.join(ROOT, 'dist', file)); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2project, null, { timeout: 60000 });
      Object.assign(o, await pg.evaluate(async ([P2, P1]) => {
        const B = PropellerBench, r = { ver: B.version };
        B.open('smoke.spin2', P2); const a = await B.tool('test_program', { clocks: 2000000, expect: [{ pin: 8, freq: 500, tol: 0.05 }] }); r.p2 = a.expect || a;
        B.open('smoke.spin', P1); const b = await B.tool('test_program', { clocks: 8000000, expect: [{ pin: 16, edges: { min: 20 } }] }); r.p1 = b.expect || b;
        spin2project.setTop(spin2project.byName('smoke.spin2')); spin2project.activate(spin2project.byName('smoke.spin2'));
        const s = await B.tool('live_p2', { action: 'start' }); r.start = s;
        return r; }, [P2, P1]));
      await pg.waitForFunction(() => spin2vp2.active && spin2vp2.state && spin2vp2.state.seconds > 0.01, null, { timeout: 30000 });
      o.live = await pg.evaluate(async () => { const s = await PropellerBench.tool('live_p2', { action: 'state' }); await PropellerBench.tool('live_p2', { action: 'stop' }); return !s.error; });
    } catch (e) { o.threw = String(e && e.message || e).slice(0, 300); }
    check(`Smoke: ${file} opens, shows ${want}, compiles and runs a Spin2 program (P8 measured at 500 Hz) and a Spin program on the private simulators, starts the visible Virtual P2, and has no error in the page`,
      !o.threw && o.ver === want && o.p2 && o.p2.passed === 1 && o.p1 && o.p1.passed === 1 && o.start && o.start.started && o.live && !errs.length, { ...o, errs: errs.slice(0, 4) });
    await pg.close();
  }
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}), ctx = await b.newContext({ viewport: { width: 1200, height: 800 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got, null, 1).slice(0, 3000))); };
  await module.exports(ctx, null, check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
