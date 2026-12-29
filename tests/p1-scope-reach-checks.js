// v263-pre8 (Chip, 27 Dec 2026, of the Breadboard example bb_duty_dac.spin on the Virtual P1: "The scope hardly ever updates. Why?"): THE P1's CIRCUIT RECORD
// REACHES BACK AS FAR AS THE SCOPE LOOKS. A counter in duty mode switches P16 at megahertz, so the circuit made an entry about every microsecond and the
// 80,000 kept were 60 to 80 ms - while that example's own Scope looks at 200 ms with its trigger in the middle (20 ms/div, 50 % before). The crossing was
// never 100 ms old and still on record: it never triggered ("Not triggered: the last 200 ms"), and those sweeps showed only the last third of the screen.
// Now (src/p1sim-worker.js circSolve) a full record that does not yet span what the Scope needs is thinned, not cut. Held here: the example, as it opens,
// TRIGGERS - "Trigger at ..." - and what is drawn spans the screen: the node goes from near 0 V to near 3.3 V in it (a third of the screen held 1.4 V of it).
// It needs some 250 ms of the chip's time, which this simulator takes its time over with such a circuit: up to two and a half minutes are allowed.
// Runs alone: node tests/p1-scope-reach-checks.js
const path = require('path'), fs = require('fs');
module.exports = async function p1ScopeReachChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message)); await pg.setViewportSize({ width: 1900, height: 1000 }); await pg.addInitScript(() => { try { localStorage.clear(); } catch {} });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2build);
  const F = fs.readFileSync(path.join(__dirname, '..', 'src', 'bb-examples.js'), 'utf8'), a = F.indexOf("file: 'bb_duty_dac.spin'"), t0 = F.indexOf('text: `', a) + 7, src = F.slice(t0, F.indexOf('` }', t0));
  await pg.evaluate(src => { const g = document.getElementById('gs-win'); if (g) { const x = g.querySelector('.x'); if (x) x.click(); } PropellerBench.open('bb_duty_dac.spin', src, { top: true, replace: true }); }, src); await pg.waitForTimeout(600);
  await pg.evaluate(() => spin2vp2.simulate({})); await pg.waitForTimeout(1500);
  await pg.evaluate(() => { const b = [...document.querySelectorAll('#vp2-tools button')].find(x => /^Scope/.test(x.textContent)); if (b) b.click(); }); await pg.waitForTimeout(800);
  const info = () => pg.evaluate(() => { const i = [...document.querySelectorAll('.sc-info')].find(e => e.offsetWidth), st = [...document.querySelectorAll('.sc-state')].find(e => e.offsetWidth); const w = i && i.closest('.vp2-analog, .sy-win, div[class*="scope"]') || document; const stats = [...document.querySelectorAll('.sc-meas[data-i="0"]')].find(e => e.offsetWidth); return { info: i ? i.textContent : '', state: st ? st.textContent : '', stats: stats ? stats.textContent : '' }; });
  const t0w = Date.now(); let got = await info(); const late = g => { const k = /^Trigger at ([\d.]+) (ms|s)/.exec(g.info); return !!k && (k[2] === 's' ? +k[1] * 1000 : +k[1]) >= 300; };      // (a trigger with the whole screen behind it: the run's first crossing, at 32 ms, has none)
  while (!late(got) && Date.now() - t0w < 150000) { await pg.waitForTimeout(2000); got = await info(); }
  const m = /min\s+([\d.]+)\s+max\s+([\d.]+)/.exec(got.stats) || [];
  check('the Virtual P1\'s Scope on the duty-mode DAC example, as it opens (20 ms/div, the trigger in the middle): it TRIGGERS - "Trigger at ..." (it said "Not triggered: the last 200 ms" for ever: the circuit\'s record was 60 to 80 ms long) - and the sweep spans the screen: the node is seen from under 0.3 V to over 3 V',
    late(got) && +m[1] < 0.3 && +m[2] > 3.0 && !errs.length, { got, after: Math.round((Date.now() - t0w) / 1000) + ' s', errs: errs.slice(0, 2) });
  await pg.evaluate(() => spin2vp2.stop && spin2vp2.stop()); await pg.close();
};
if (require.main === module) (async () => { const { chromium } = require('playwright'); const b = await chromium.launch(); const ctx = await b.newContext();
  let bad = 0; const check = (n, ok, d) => { console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : '\n     ' + JSON.stringify(d).slice(0, 700))); if (!ok) bad++; };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); await b.close(); process.exit(bad ? 1 : 0); })();
