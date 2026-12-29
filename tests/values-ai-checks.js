// (v228-pre6) THE AI'S HANDS ON VALUES - item (7) of the list after v227: live_p2's `values` action turns the Values mode on
// and off, gives what the boxes on screen show, works the cogs' chips and flips a box. (real_board's: tests/board-ai-checks.js.)
// Called from run.js; also alone: node tests/values-ai-checks.js
const path = require('path');
const SRC = `CON _clkfreq = 20_000_000
VAR
  long stkA[40], stkB[40]
  long total
PUB go() | i
  cogspin(NEWCOG, count(1), @stkA)
  cogspin(NEWCOG, count(5), @stkB)
  repeat
    i++
    total := i
PRI count(by) | k
  repeat
    k += by
`;
module.exports = async function valuesAiChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.setViewportSize({ width: 1300, height: 900 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.spin2vp2 && window.editor && window.editor.buf && window.spin2project && window.spin2values && window.spin2assistant);
  await pg.evaluate(() => { try { localStorage.removeItem('spin2.valBase'); localStorage.removeItem('spin2.valOffCogs'); } catch (e) {} spin2values.offCogs.clear(); spin2values.userBase.clear(); });
  await pg.evaluate(async src => { await window.spin2project.openFile({ name: 'vai.spin2' }, new TextEncoder().encode(src), { asTop: true }); }, SRC);
  const live = (action, a) => pg.evaluate(([action, a]) => spin2assistant._tool('live_p2', { action, ...(a || {}) }), [action, a || {}]);
  const L = re => SRC.split('\n').findIndex(l => re.test(l)) + 1, K = L(/k \+= by/), T = L(/total := i/);
  const cold = await live('values', { on: true });
  await live('breakpoints', { lines: [T], rules: [{ line: T, every: 50 }] }); await live('start'); await pg.waitForFunction(() => spin2vp2.debug && spin2vp2.debug.cog, null, { timeout: 30000 }).catch(() => {});
  const off0 = await live('values');
  const v1 = await live('values', { on: true, line: K }), lit = await pg.evaluate(() => [document.getElementById('values-btn').getAttribute('aria-pressed'), editor.valuesMode]);
  const at = (v, line, name) => (v && v.lines && v.lines[line] ? v.lines[line].find(x => x.name === name) : null);
  const v2 = await live('values', { hide_cogs: [1] }), chip = await pg.evaluate(() => [...document.querySelectorAll('#values-cogs .val-cog')].map(c => c.dataset.cog + (c.classList.contains('off') ? '-' : '+')).join(' '));
  const v3 = await live('values', { show_cogs: [1], flip: [{ name: 'total', line: T }, { name: 'nosuch' }] });
  const v4 = await live('values', { flip: [{ name: 'total' }] });
  const v5 = await live('values', { on: false }), lit5 = await pg.evaluate(() => [document.getElementById('values-btn').getAttribute('aria-pressed'), editor.valuesMode]);
  await live('stop'); await live('breakpoints', { lines: [] });
  await pg.evaluate(() => { try { localStorage.removeItem('spin2.valBase'); localStorage.removeItem('spin2.valOffCogs'); } catch (e) {} });
  const k1 = at(v1, K, 'k'), k2 = at(v2, K, 'k'), k3 = at(v3, K, 'k');
  check('The assistant\'s hands on Values (live_p2, values): with nothing running it says to start the run; with the run stopped and the mode off it says how to turn it on; on: true lights the Values button and gives the boxes on screen by line - total as one value in decimal, k as a value for each of the two cogs that count (cogs 1 and 2, cog 2\'s a multiple of five); hide_cogs: [1] puts cog 1\'s chip out and leaves k with cog 2\'s value alone; show_cogs brings it back; flip turns total to hex ($ and eight digits) and names what it did not find; flipped again it is decimal; on: false puts the button out',
    cold && /not running/.test(cold.error || '') && off0 && off0.on === false && /on: true/.test(off0.note || '') && v1 && v1.on === true && v1.file === 'vai.spin2' && lit[0] === 'true' && lit[1] === true && at(v1, T, 'total') && /^\d+$/.test(at(v1, T, 'total').value) && at(v1, T, 'total').base === 'dec' &&
    k1 && k1.cogs && k1.cogs.map(c => c.cog).join() === '1,2' && +k1.cogs[1].value % 5 === 0 && v1.cogs_shown.includes(1) && v1.cogs_shown.includes(2) && /1-/.test(chip) && k2 && k2.cogs && k2.cogs.map(c => c.cog).join() === '2' && JSON.stringify(v2.cogs_hidden) === '[1]' &&
    k3 && k3.cogs.map(c => c.cog).join() === '1,2' && v3.cogs_hidden === undefined && /^\$[0-9A-F]{8}$/.test(at(v3, T, 'total').value) && at(v3, T, 'total').base === 'hex' && JSON.stringify(v3.not_flipped) === '["nosuch"]' && at(v4, T, 'total') && at(v4, T, 'total').base === 'dec' && v5 && v5.on === false && lit5[0] === 'false' && lit5[1] === false &&
    await pg.evaluate(() => /'values' \(THE VALUES MODE/.test(AI_TOOL_NOTES) && BENCH_NEWS.some(t => /YOUR HANDS ON VALUES/.test(t))), { cold, off0, v1, lit, v2, chip, v3, v4, v5, lit5 });
  check('The assistant\'s hands on Values: no page errors', errs.length === 0, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1300, height: 900 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 3500))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
