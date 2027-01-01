// (v269-pre8; the interface audit's 50, "800 px wide": "The top bar takes three rows ... ") THE CONTROL ROW IN A NARROW WINDOW (src/style.css, the
// @media (max-width: 939px) block of #ctl-row): at 800 px the Virtual chips' buttons, Fly and Values are ONE line and the state is the line under them
// (the row was 77 px: Fly and Values had a line of their own); from 940 px up nothing is different. Called from run.js; also alone.
module.exports = async function narrowRowChecks(ctx, DIST, check) {
  const read = pg => pg.evaluate(() => { const q = e => e.getBoundingClientRect(), row = document.getElementById('ctl-row'), vis = e => q(e).width > 0, btns = [...row.querySelectorAll('.ctl-btns')].find(vis), kids = [...btns.children].filter(vis);
    const tops = [...new Set(kids.map(e => Math.round((q(e).top + q(e).bottom) / 2 / 12)))], word = row.querySelector('.ctl-speed .ctl-word'), sel = row.querySelector('.ctl-speed select'), step = document.getElementById('vp2-step');
    return { h: Math.round(q(row).height), lines: tops.length, fly: vis(row.querySelector('.ctl-v .vp2-fly')), values: !!kids.find(e => /Values/.test(e.textContent)), word: !!word && vis(word), speed: !!sel && vis(sel) && sel.value, title: ((sel && sel.closest('label').title) || '').length,
      pad: getComputedStyle(step).paddingLeft, sep: getComputedStyle(row.querySelector('.ctl-sep')).marginLeft, over: document.documentElement.scrollWidth - innerWidth, panesY: Math.round(q(row.querySelector('.ctl-panes')).top) - Math.round(q([...row.querySelectorAll('.ctl-state')].find(vis)).top) }; });
  for (const [chip, name, src] of [['Virtual P2', 'row.spin2', 'VAR\n  long count, total\nPUB main() | i\n  repeat\n    count++\n    total += count\n'], ['Virtual P1', 'row.spin', 'VAR\n  long count, total\nPUB main | i\n  repeat\n    count++\n    total += count\n']]) {
    const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message)); await pg.setViewportSize({ width: 800, height: 720 });
    await pg.goto(DIST); await pg.evaluate(() => { for (const k of Object.keys(localStorage)) if (/^spin2\./.test(k)) localStorage.removeItem(k); }); await pg.goto(DIST);
    await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2build);
    await pg.evaluate(async ([n, s]) => { PropellerBench.open(n, s, { top: true, replace: true }); await new Promise(r => setTimeout(r, 300)); await spin2vp2.simulate(); }, [name, src]);
    await pg.waitForFunction(() => spin2vp2.active, null, { timeout: 30000 }).catch(() => {}); await pg.waitForTimeout(800);
    await pg.evaluate(() => document.getElementById('vp2-run').click()); await pg.waitForTimeout(600);
    const n = await read(pg);
    check(`the control row in a narrow window (audit 50), ${chip} stopped, 800 px wide: the buttons, the speed list, Fly and Values are one line and the state with the pane buttons is the line under it - two lines, not three - with nothing pushed off the page; the word "Speed" is left out there and the list keeps its hint`,
      n.lines === 1 && n.h <= 58 && n.fly && n.values && !n.word && !!n.speed && n.title > 20 && n.pad === '4px' && n.sep === '0px' && n.over <= 0 && Math.abs(n.panesY) <= 6 && !errs.length, { n, errs });
    // (v269-pre8, after GitHub's run: the status gives way beside the state ONLY under the real P1's debugger - the row's data-front="real". For every
    // status, as it first was, the editor's "x Untitled.spin2 - 1 error" was cut by 59 px in a 520 px window: lane 6's check of the newcomer's finding.)
    const basis = await pg.evaluate(() => { const row = document.getElementById('ctl-row'), st = row.querySelector('.ctl-status'), was = row.dataset.front, two = row.classList.contains('two'); row.classList.add('two');
      row.dataset.front = 'virtual'; const a = getComputedStyle(st).flexBasis; row.dataset.front = 'real'; const b = getComputedStyle(st).flexBasis; row.dataset.front = was; if (!two) row.classList.remove('two'); return [a, b]; });
    check(`the control row in a narrow window, ${chip}: the status beside the state keeps the 200 px it asks for - an error's line is whole in a narrow window - and gives way (60 px) only when the real P1's debugger is the one in front`, basis[0] !== '60px' && basis[1] === '60px', { basis });
    await pg.setViewportSize({ width: 940, height: 720 }); await pg.waitForTimeout(400); const w = await read(pg);
    await pg.setViewportSize({ width: 1400, height: 720 }); await pg.waitForTimeout(400); const x = await read(pg);
    check(`the control row, ${chip}: from 940 px up it is as it was - the buttons' 7 px at each side, the dividers' margin, the word "Speed" - and one line of buttons at 940 and at 1400 px`,
      w.pad === '7px' && w.sep === '2px' && w.word && w.lines === 1 && x.pad === '7px' && x.word && x.lines === 1, { w, x });
    await pg.close(); }
};
if (require.main === module) (async () => { const { chromium } = require('playwright'), path = require('path'); const b = await chromium.launch(), ctx = await b.newContext(); let bad = 0, n = 0;
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, d) => { n++; if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '\n     ' + JSON.stringify(d).slice(0, 1500))); });
  console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0); })();
