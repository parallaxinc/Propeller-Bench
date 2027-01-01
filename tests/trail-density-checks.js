// (v269-pre5; Chip, 31 Dec 2026: "On some machines, it seems that the computer is really slowed by having to draw all these images for the launch and land
// animation. I am talking about the illuminated trail, only ... Is there a way to scale the density of trail images, so that slow machines don't bog
// down and stall the user?") THE FLY TRAIL'S DENSITY (src/project.js nameTrail, TRAIL): by the name's size where it is, and by what the machine manages
// (spin2trail.q, 1 .. 10, kept in spin2.trailQ). Called from run.js; also alone.
const fs = require('fs'), path = require('path');
module.exports = async function trailDensityChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message)); await pg.setViewportSize({ width: 1600, height: 900 });
  await pg.addInitScript(() => { const d = CanvasRenderingContext2D.prototype.drawImage; window.__di = 0; CanvasRenderingContext2D.prototype.drawImage = function () { window.__di++; return d.apply(this, arguments); }; });
  await pg.goto(DIST); await pg.evaluate(() => { localStorage.removeItem('spin2.tabs'); localStorage.setItem('spin2.trailQ', '4.00'); }); await pg.goto(DIST);
  await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2build && window.spin2project && window.spin2trail);
  const kept = await pg.evaluate(() => spin2trail.q);
  const F = n => fs.readFileSync(path.join(__dirname, '..', 'demos', 'fly', n), 'utf8');
  const start = () => pg.evaluate(async ([M, R, T]) => { const h = document.querySelector('#help-win'); if (h) h.hidden = true; PropellerBench.open('Fly_Math.spin2', M, { replace: true }); PropellerBench.open('Fly_Ring.spin2', R, { replace: true }); PropellerBench.open('Fly_Parser.spin2', T, { replace: true, top: true });
    const P = spin2project, d = P.byName('Fly_Parser.spin2'); if (P.setTop) P.setTop(d); P.activate(d); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); await spin2vp2.simulate({ step: true }); }, [F('Fly_Math.spin2'), F('Fly_Ring.spin2'), F('Fly_Parser.spin2')]);
  // two steps: the first glide with a name (go -> tidy, in the file), watched frame by frame
  const fly = async q => { await start(); await pg.waitForTimeout(1200); await pg.evaluate(q => { spin2trail.fixed = q; }, q); let most = 0, frames = 0, di = 0;
    for (let s = 0; s < 2; s++) { await pg.evaluate(() => { window.__fr = []; let d0 = window.__di; const f = () => { window.__fr.push([spin2trail.n, window.__di - d0]); d0 = window.__di; if (!window.__frStop) requestAnimationFrame(f); }; window.__frStop = false; spin2trail.n = 0; requestAnimationFrame(f); spin2vp2.step('step'); });
      await pg.waitForTimeout(2600); const fr = await pg.evaluate(() => { window.__frStop = true; return window.__fr; }); for (const [n, d] of fr) if (d > 20) { frames++; most = Math.max(most, n); di = Math.max(di, d); } }
    return { most, frames, di }; };
  const a = await fly(1), b = await fly(10);
  check('the Fly trail\'s density - BY THE NAME\'S SIZE: at full density a frame of the glide into tidy draws fewer than 500 pictures of the name (it was one every 0.8 px, up to 900, whatever its size), and no frame of the flight draws more than twice that and the flight\'s own few',
    a.frames >= 3 && a.most > 40 && a.most < 500 && a.di <= 2 * a.most + 80, a);
  check('the Fly trail\'s density - BY THE MACHINE: at the thinnest (q = 10) the same flight draws under a fifth of the pictures - and still a trail, not the name alone', b.frames >= 3 && b.most >= 4 && b.most < a.most / 5, { a, b });
  check('the Fly trail\'s density - what a machine settled on is kept for the next visit (spin2.trailQ = 4 is the page\'s q as it loads), and a fixed figure is not changed by slow frames', kept === 4 && await pg.evaluate(() => spin2trail.fixed === 10 && spin2trail.q === 4), { kept, now: await pg.evaluate(() => [spin2trail.fixed, spin2trail.q]) });
  check('the Fly trail\'s density - no error on the page', !errs.length, errs);
  await pg.evaluate(() => { spin2trail.fixed = 0; localStorage.removeItem('spin2.trailQ'); if (spin2vp2.stop) spin2vp2.stop(); }); await pg.close();
};
if (require.main === module) (async () => { const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let bad = 0, n = 0;
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, d) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     ' + JSON.stringify(d).slice(0, 900))); });
  await b.close(); console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0); })();
