// Lane 6, v262-pre1: THE TOP BAR HOLDS STILL.
//  1. (lane 1's finding on the merged build) Stop and the REAL frame's edge moved by a pixel when a real session came alive: the port button was as wide
//     as its words ("no port" 66.23 px, "CH343" 65.67) and all to its right in the frame went with it. The button is never narrower than its "no port".
//  2. (lane 6's own finding, on v261 too) on a page 1401 to 1446 px wide (to 1493 on a P1) the bar had a second row, the "?" alone in it, 69 px high
//     for 43; with a Prop Plug chosen, up to 1499 / 1546. The closer bar holds up to 1560 px.
// Runs alone: node tests/lane-6-bar-checks.js  (L6_PAGE=<a page> for another build)
const path = require('path');
module.exports = async function lane6BarChecks(ctx, DIST, check) {
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(DIST); await page.waitForFunction(() => window.editor && window.spin2download && window.spin2project);
  // the bar with the port button reading a name: its height, the button's width, Stop's left edge - read at once (the button's words are written on a timer)
  const read = name => page.evaluate(n => { const rp = document.getElementById('tb-realport'), keep = rp.textContent; rp.textContent = n + ' \u25BE';
    const r = { bar: document.getElementById('toolbar').offsetHeight, port: +rp.getBoundingClientRect().width.toFixed(2), high: +rp.getBoundingClientRect().height.toFixed(2), stop: +document.getElementById('tb-hwstop').getBoundingClientRect().left.toFixed(2),
      edge: +document.getElementById('tbg-real').getBoundingClientRect().right.toFixed(2), cut: rp.scrollWidth > rp.clientWidth }; rp.textContent = keep; return r; }, name);
  const chip = async which => { await page.evaluate(w => spin2project.openFile({ name: w === 'p1' ? 'bar.spin' : 'bar.spin2' }, new TextEncoder().encode(w === 'p1' ? 'PUB main\n  repeat\n' : 'PUB main()\n  repeat\n'), { asTop: true }), which);
    await page.waitForFunction(w => document.body.dataset.chip === w || (w === 'p2' && document.body.dataset.chip !== 'p1'), which); await page.waitForTimeout(250); };

  for (const which of ['p2', 'p1']) { await chip(which); const C = which.toUpperCase();
    // 1. the port button's least width
    await page.setViewportSize({ width: 1366, height: 768 }); const w = {}; for (const n of ['no port', 'FTDI', 'CH340', 'CH343', 'Prop Plug (FTDI)', 'A name far too long for the button to hold whole']) w[n] = await read(n);
    const still = ['FTDI', 'CH340', 'CH343'].every(n => w[n].port === w['no port'].port && w[n].stop === w['no port'].stop && w[n].edge === w['no port'].edge && w[n].high === w['no port'].high);
    check(`lane 6, the top bar, G (${C}): the port button is never narrower than its "no port" - with FTDI, CH340 or CH343 chosen it has the same width and height to the hundredth of a pixel, and Stop and the REAL frame's edge are where they were (they went 0.4 to 14 px to the left); a longer name still widens it, and one too long is cut at 190 px`,
      still && w['Prop Plug (FTDI)'].port > w['no port'].port + 30 && w['A name far too long for the button to hold whole'].port === 190 && w['A name far too long for the button to hold whole'].cut && !w['Prop Plug (FTDI)'].cut, w);
    // 2. one row from 1920 px down to where the closer bar itself is full
    const rows = {}; const widths = [1920, 1680, 1600, 1561, 1560, 1547, 1536, 1500, 1494, 1493, 1447, 1446, 1440, 1401, 1400, 1380, which === 'p2' ? 1280 : 1366];
    for (const W of widths) { await page.setViewportSize({ width: W, height: 768 }); rows[W] = [(await read('no port')).bar, (await read('CH343')).bar, W >= 1380 ? (await read('Prop Plug (FTDI)')).bar : 43]; }
    const bad = Object.keys(rows).filter(W => rows[W].some(h => h !== 43));
    check(`lane 6, the top bar, F (${C}): ONE ROW, 43 px high, at every width from 1920 px down to ${which === 'p2' ? 1280 : 1366} - at 1440 and 1536 too, where it had a second row with the "?" alone in it (69 px) - with no port, a CH343 or (down to 1380) a Prop Plug chosen`, bad.length === 0, { bad, rows });
  }
  await page.setViewportSize({ width: 1366, height: 768 });
  check('lane 6, the top bar holds still: no page error', errs.length === 0, errs);
  await page.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] }), ctx = await b.newContext({ viewport: { width: 1600, height: 900 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || process.env.L6_SHORT ? '' : '\n     got ' + JSON.stringify(got).slice(0, 1600))); };
  try { await module.exports(ctx, 'file://' + (process.env.L6_PAGE ? path.resolve(process.env.L6_PAGE) : path.join(__dirname, '..', 'dist', 'p2-bench.html')), check); } catch (x) { bad++; console.log('FAIL the file threw: ' + (x && x.stack || x)); }
  console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
