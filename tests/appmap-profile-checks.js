// (v260-pre5) THE PROFILE'S FIGURES IN THE APP MAP (rogloh, Parallax forum, 22 Dec 2026): with Profile on, each method's row says how many times it was
// entered and its share of the clocks; an object's row has its file's totals. On both Virtual chips: exact counts for calls made a known number of
// times, a recursion counted call by call, a method whose first line is a loop not counted when the loop comes round, methods never entered "0".
// Called from run.js; also alone: node tests/appmap-profile-checks.js
const path = require('path');
const TOP2 = `CON _clkfreq = 20_000_000
OBJ leaf : "ap_leaf"
VAR long n
PUB go() | i
  repeat i from 1 to 5
    n += twice(i)
  n += fact(4)
  leaf.beat()
  leaf.beat()
  repeat
    n += leaf.tick()
    waitms(1)
PRI twice(x) : r
  return x * 2
PRI fact(x) : r
  if x < 2
    return 1
  return x * fact(x - 1)
PRI never()
  n := 0
`, LEAF2 = `VAR long c
PUB beat()
  c++
PUB tick() : r
  repeat while c < 6
    c++
  return 1
PUB unused()
  c := 9
`;
const TOP1 = `CON _clkmode = xtal1 + pll16x
    _xinfreq = 5_000_000
OBJ leaf : "ap_leaf"
VAR long n
PUB go | i
  repeat i from 1 to 5
    n += twice(i)
  n += fact(4)
  leaf.beat
  leaf.beat
  repeat
    n += leaf.tick
    waitcnt(clkfreq / 1000 + cnt)
PRI twice(x)
  return x * 2
PRI fact(x)
  if x < 2
    return 1
  return x * fact(x - 1)
PRI never
  n := 0
`, LEAF1 = `VAR long c
PUB beat
  c++
PUB tick
  repeat while c < 6
    c++
  return 1
PUB unused
  c := 9
`;
module.exports = async function appmapProfileChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message)); await pg.setViewportSize({ width: 1400, height: 900 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2project && window.spin2map && window.spin2build);
  await pg.evaluate(() => { spin2map.show(true); });
  for (const [who, ext, top, leaf] of [['the Virtual P2', '.spin2', TOP2, LEAF2], ['the Virtual P1', '.spin', TOP1, LEAF1]]) {
    await pg.evaluate(async ([ext, top, leaf]) => { PropellerBench.open('ap_leaf' + ext, leaf, { replace: true }); PropellerBench.open('ap_top' + ext, top, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50));
      const b = document.getElementById('vp2-prof'); if (b.checked) b.click(); spin2map.draw(); }, [ext, top, leaf]);
    const off = await pg.evaluate(() => ({ on: spin2map.profOn, w: [...document.querySelectorAll('#appmap .am-p')].map(e => e.getBoundingClientRect().width).reduce((a, b) => a + b, 0) }));
    await pg.evaluate(async () => { document.getElementById('vp2-prof').click(); await spin2vp2.simulate({}); });
    await pg.waitForFunction(() => spin2map.figs.some(f => f.name === 'tick' && parseInt(f.n) >= 20), null, { timeout: 30000 });
    await pg.evaluate(() => spin2vp2.pause ? spin2vp2.pause() : null); await pg.waitForTimeout(600);
    const r = await pg.evaluate(() => { const F = Object.fromEntries(spin2map.figs.map(f => [(f.object ? '' : '@') + f.name, f])), P = spin2vp2.profile, e = Object.fromEntries((P.entries || []).map(x => [x[0].replace(/^.*[\\/]/, '') + ':' + x[1], x[2]]));
      const hits = (file, line) => { const l = P.lines.find(l => l[0].replace(/^.*[\\/]/, '').toLowerCase().startsWith(file) && l[1] === line); return l ? l[5] : 0; };
      const cell = document.querySelector('#appmap .am-m .am-p'), w = cell ? cell.getBoundingClientRect().width : 0; return { F, e, waits: hits('ap_top', 12 + (P.lines.some(l => /\.spin$/.test(l[0])) ? 1 : 0)), on: spin2map.profOn, w, foot: '' }; });
    const n = k => r.F[k] ? r.F[k].n : '?', tick = parseInt(n('tick'));
    check(who + ': with Profile off the map has no figures and their cells take no room; on, each row has its two cells', !off.on && off.w === 0 && r.on && r.w > 60, { off, on: r.on, w: r.w });
    check(who + ': the times each method was entered - go once, twice 5 times, fact 4 (the recursion call by call), leaf.beat twice',
      n('go') === '1\u00d7' && n('twice') === '5\u00d7' && n('fact') === '4\u00d7' && n('beat') === '2\u00d7', { go: n('go'), twice: n('twice'), fact: n('fact'), beat: n('beat'), e: r.e });
    check(who + ': tick, whose first line is a loop, is counted once a call (as many as the passes of the loop that calls it, to one), not once a turn of its own loop',
      tick >= 20 && Math.abs(tick - r.waits) <= 1, { tick: n('tick'), waits: r.waits, e: r.e });
    check(who + ': methods never entered say 0, dimmed, and their tips say so; a method with clocks has its share, and the tips say what the figures are',
      n('never') === '0' && n('unused') === '0' && /not entered since the profile began/.test(r.F.never.tip) && /%$/.test(r.F.tick.p) && /entered 5 times.*of the clocks.*Its own lines/.test(r.F.twice.tip), { never: r.F.never, unused: r.F.unused, tick: r.F.tick, twice: r.F.twice });
    const obj = r.F['@leaf'], topRow = Object.values(r.F).find(f => !f.object && /ap_top/.test(f.name));
    check(who + ': an object\'s row has its file\'s totals - leaf the entries of beat and tick together, the top file those of its own methods',
      obj && parseInt(obj.n) === 2 + tick && topRow && topRow.n === '10\u00d7' && /%$/.test(obj.p), { obj, topRow });
    // folded, the object still says it; the hover's line under the list has the figures; Reset starts the counts again
    const more = await pg.evaluate(async () => { const tw = [...document.querySelectorAll('#appmap .am-o')].find(h => /leaf/.test(h.textContent)).querySelector('.am-tw'); tw.click(); await new Promise(r => setTimeout(r, 100));
      const folded = spin2map.figs.find(f => !f.object && /^leaf/.test(f.name)), gone = !spin2map.figs.some(f => f.name === 'tick'); [...document.querySelectorAll('#appmap .am-o')].find(h => /leaf/.test(h.textContent)).querySelector('.am-tw').click(); await new Promise(r => setTimeout(r, 100));
      const row = [...document.querySelectorAll('#appmap .am-m')].find(e => /^twice/.test(e.textContent)); row.dispatchEvent(new MouseEvent('mouseenter')); const foot = spin2map.foot; row.dispatchEvent(new MouseEvent('mouseleave'));
      document.getElementById('vp2-prof-reset').click(); await new Promise(r => setTimeout(r, 500)); const reset = Object.fromEntries(spin2map.figs.map(f => [f.name, f.n]));
      return { folded, gone, foot, reset }; });
    check(who + ': folded, the object\'s row keeps its totals; a method\'s hover line has its figures; Reset starts the counts again (go and twice, not called since, have none)',
      more.gone && more.folded && parseInt(more.folded.n) >= 22 && /twice.*entered 5 times/.test(more.foot) && more.reset.twice !== '5\u00d7' && more.reset.go !== '1\u00d7', more);
    const ai = await pg.evaluate(() => PropellerBench.tool('live_p2', { action: 'profile' }));
    check(who + ': the AI\'s profile lists the methods entered', ai && Array.isArray(ai.entered) && /first/.test(ai.entered_note || ''), { ai: JSON.stringify(ai).slice(0, 600) });
    await pg.evaluate(async () => { await spin2vp2.stop(); const b = document.getElementById('vp2-prof'); if (b.checked) b.click(); }); await pg.waitForTimeout(200);
    check(who + ': Profile off again, the figures are gone', await pg.evaluate(() => !spin2map.profOn && spin2map.figs.every(f => !f.n && !f.p)), null);
  }
  check('no errors in the page', !errs.length, errs); await pg.close();
};
if (require.main === module) (async () => { const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let f = 0;
  await module.exports(ctx, 'file://' + path.resolve(__dirname, '..', 'dist', 'p2-bench.html'), (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok && !process.env.V ? '' : '\n   ' + JSON.stringify(d).slice(0, 1500))); if (!ok) f++; }); await b.close(); process.exit(f ? 1 : 0); })();
