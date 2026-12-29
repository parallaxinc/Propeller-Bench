// (v228-pre5) KEPT BETWEEN VISITS - item (5) of the list after v227: a tab's breakpoints with their cogs and rules (and its
// watch marks) come back with its text; so do the Values mode's decimal / hex flips - now each file's own - and the cogs
// whose chips are off.
// Called from run.js; also alone: node tests/remember-checks.js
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
module.exports = async function rememberChecks(ctx, DIST, check) {
  let pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.setViewportSize({ width: 1300, height: 900 });
  const ready = () => pg.waitForFunction(() => window.spin2vp2 && window.editor && window.editor.buf && window.spin2project && window.spin2values);
  await pg.goto(DIST); await ready();
  await pg.evaluate(() => { try { localStorage.removeItem('spin2.valBase'); localStorage.removeItem('spin2.valOffCogs'); } catch (e) {} });
  const open = (name, src, asTop = true) => pg.evaluate(async ([name, src, asTop]) => { await window.spin2project.openFile({ name }, new TextEncoder().encode(src), { asTop }); }, [name, src, asTop]);
  const lineOf = re => SRC.split('\n').findIndex(l => re.test(l));
  const K = lineOf(/k \+= by/), T = lineOf(/total := i/), I = lineOf(/i\+\+/);
  const frame = () => pg.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  const markOf = (line, word) => pg.evaluate(([line, word]) => { const m = editor.valueMarks, a = m && m.lines && m.lines.get(line); const k = a && a.find(k => editor.buf.lines[line].slice(k.s, k.e) === word); return k ? { base: k.base, text: k.text, key: k.key } : null; }, [line, word]);
  const valuesOn = async () => { await pg.evaluate(() => { if (!spin2values.on) spin2values.set(true); }); await pg.waitForFunction(l => editor.valueMarks && editor.valueMarks.lines && editor.valueMarks.lines.get(l), T, { timeout: 15000 }).catch(() => {}); };
  const runPaused = async () => { await pg.evaluate(() => spin2vp2.simulate()); await pg.waitForFunction(() => spin2vp2.debug && spin2vp2.debug.cog, null, { timeout: 30000 }).catch(() => {}); };
  const chipsNow = () => pg.evaluate(() => [...document.querySelectorAll('#values-cogs .val-cog')].map(c => c.dataset.cog + (c.classList.contains('off') ? '-' : '+')).join(' '));

  // ── a tab with marks, a second tab with one; a flip and a chip ──
  await open('other.spin2', SRC, false); await pg.evaluate(l => editor.toggleBreakpoint(l), I);
  await open('keep.spin2', SRC);
  await pg.evaluate(([K, T, I]) => { editor.setBreakpointCogs(K, 1 << 2); editor.setBreakpointRule(K, { when: 'k > 40', every: 2 }); editor.toggleBreakpoint(T); editor.setBreakpointRule(I, { every: 1000000 }); }, [K, T, I]);
  await pg.evaluate(l => { for (const x of [l]) editor.toggleBreakpoint(x); }, T);      // (T's taken off again: only what is there is kept)
  await pg.evaluate(l => editor.setBreakpointCogs(l, 0xFF), I);
  // run to K's stop (cog 2, k = 50), Values on, flip total to hex, cog 1's chip off
  await runPaused(); await valuesOn();
  const m0 = await markOf(T, 'total');
  await pg.evaluate(([line]) => { const a = editor.valueMarks.lines.get(line), k = a.find(k => editor.buf.lines[line].slice(k.s, k.e) === 'total'); editor.onValueClick(k); }, [T]);
  await pg.waitForFunction(([l]) => { const a = editor.valueMarks && editor.valueMarks.lines && editor.valueMarks.lines.get(l), k = a && a.find(k => editor.buf.lines[l].slice(k.s, k.e) === 'total'); return k && k.base === 'hex'; }, [T], { timeout: 8000 }).catch(() => {});
  const m1 = await markOf(T, 'total');
  await pg.waitForSelector('#values-cogs .val-cog[data-cog="1"]', { timeout: 8000 }).catch(() => {});
  await pg.click('#values-cogs .val-cog[data-cog="1"]').catch(() => {}); await frame();
  const chips1 = await chipsNow();
  const stored = await pg.evaluate(() => { spin2project.persist(); const t = JSON.parse(localStorage.getItem('spin2.tabs')); return { docs: t.docs.map(d => [d.name, d.bps, d.watches]), base: JSON.parse(localStorage.getItem('spin2.valBase') || 'null'), off: JSON.parse(localStorage.getItem('spin2.valOffCogs') || 'null') }; });
  await pg.evaluate(() => { spin2vp2.stop(); window.spin2NoUnloadPrompt = true; });

  // ── the page loaded again ──
  await pg.reload(); await ready(); await frame();
  const back = await pg.evaluate(([K, T, I]) => { const only = n => spin2project.breakpoints().filter(b => b[0] === n);
    return { active: spin2project.activeName(), K: [editor.breakpointCogs(K), editor.breakpointRule(K)], T: editor.breakpoints.has(T), I: [editor.breakpointCogs(I), editor.breakpointRule(I)], n: editor.breakpoints.size, keep: only('keep.spin2'), other: only('other.spin2') }; }, [K, T, I]);
  // the run stops as the kept rule says: cog 2, at its second pass with k past 40
  await runPaused();
  const stop = await pg.evaluate(() => { const d = spin2vp2.debug; return d && { cog: d.cog.id, bp: d.bp }; });
  await valuesOn(); await pg.waitForSelector('#values-cogs .val-cog', { timeout: 8000 }).catch(() => {});
  const m2 = await markOf(T, 'total'), chips2 = await chipsNow();
  // the other file's "total" was not flipped: a flip is the file's
  await pg.evaluate(() => { spin2vp2.stop(); const d = spin2project.byName('other.spin2'); spin2project.setTop(d); spin2project.activate(d); }); await pg.waitForFunction(() => !spin2vp2.active && !spin2vp2.debug, null, { timeout: 5000 }).catch(() => {});
  await pg.evaluate(() => { editor.valueMarks = null; }); await runPaused(); await valuesOn(); await pg.evaluate(() => spin2values.refresh()); await pg.waitForTimeout(500);
  const m3 = await markOf(T, 'total'), m3file = await pg.evaluate(() => spin2project.activeName());
  await pg.evaluate(() => { spin2vp2.stop(); spin2values.set(false); try { localStorage.removeItem('spin2.valBase'); localStorage.removeItem('spin2.valOffCogs'); } catch (e) {} window.spin2NoUnloadPrompt = true; });
  check('Kept between visits, a tab\'s breakpoints: with the page loaded again each tab has its breakpoints back on their lines - the one for cog 2 with its rule "k > 40, every 2", the one with a count alone, the other tab\'s plain one - and not the one that was taken off; the chips\' list carries them as before, and a run stops as the kept rule says (cog 2, pass 2)',
    JSON.stringify(stored.docs.find(d => d[0] === 'keep.spin2')[1]) === JSON.stringify([[I, 0, 1000000, ''], [K, 4, 2, 'k > 40']]) && JSON.stringify(stored.docs.find(d => d[0] === 'other.spin2')[1]) === JSON.stringify([[I]]) &&
    back.active === 'keep.spin2' && back.K[0] === 4 && back.K[1].when === 'k > 40' && back.K[1].every === 2 && back.T === false && back.I[0] === 0xFF && back.I[1].every === 1000000 && back.n === 2 &&
    JSON.stringify(back.keep) === JSON.stringify([['keep.spin2', I + 1, 0, 1000000, ''], ['keep.spin2', K + 1, 4, 2, 'k > 40']]) && JSON.stringify(back.other) === JSON.stringify([['other.spin2', I + 1]]) && stop && stop.cog === 2 && stop.bp && stop.bp.pass === 2, { stored, back, stop });
  check('Kept between visits, the Values mode: "total", decimal by what the code does with it, flipped to hex by a click, is hex again after the page is loaded again - in that file, and still decimal in another file that has the same name (a flip is the file\'s); cog 1\'s chip, clicked off, is off again',
    m0 && m0.base === 'dec' && m1 && m1.base === 'hex' && /^1-| 1-/.test(chips1) && stored.base && stored.base['keep.spin2|total'] === 'hex' && JSON.stringify(stored.off) === '[1]' && m2 && m2.base === 'hex' && /^1-| 1-/.test(chips2) && m3file === 'other.spin2' && m3 && m3.base === 'dec', { m3file, m0, m1, chips1, base: stored.base, off: stored.off, m2, chips2, m3 });
  check('Kept between visits: no page errors', errs.length === 0, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1300, height: 900 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2500))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
