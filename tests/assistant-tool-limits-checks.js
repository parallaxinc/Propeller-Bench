// v220: the host that answers the Assistant's questions limits each tool it is offered - a description of at most 1 KB
// and an inputSchema of at most 4 KB - and now refuses the whole question when one is over ("tools[3] (test_program):
// inputSchema is at most 4 KB": every question failed; Chip, 25 Nov 2026). The long texts live in the instructions
// instead (AI_TOOL_NOTES in src/assistant.js). This holds every tool under the limits, with room to spare, and
// holds the moved words in what is sent. Called from run.js; also alone.
module.exports = async function assistantToolLimitsChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2assistant && window.PropellerBench);
  const r = await pg.evaluate(async () => { const B = s => new TextEncoder().encode(s).length, tools = PropellerBench.tools().map(t => ({ name: t.name, desc: B(t.description), schema: t.inputSchema ? B(JSON.stringify(t.inputSchema)) : 0, ok: /^[A-Za-z0-9_-]{1,128}$/.test(t.name) }));
    PropellerBench.open('limits.spin2', 'PUB go()\n  repeat\n', { replace: true }); await new Promise(r => setTimeout(r, 300));      // (v226: whatever the checks before left open - a P1 file, after the real-P1 debugger's)
    const sys = await PropellerBench.guide(), chip2 = PropellerBench.chip; PropellerBench.open('limits.spin', 'PUB main\n  dira[16]~~\n', { replace: true }); await new Promise(r => setTimeout(r, 300)); const sys1 = await PropellerBench.guide(), chip1 = PropellerBench.chip;
    const has = (s, p1) => ['LIVE_P2 ACTIONS', "'scope_set' (channels", "addon { action: 'use', name }", ...(p1 ? ['TEST_PROGRAM BOOT', 'tens of millions of clocks'] : ['TEST_PROGRAM BOARD', 'W25Q128JV', 'ANALOG SOURCE', "'sweep'", 'TEST_PROGRAM ADC_SPREAD'])].filter(w => !s.includes(w));
    return { tools, n: tools.length, miss2: has(sys, false), miss1: has(sys1, true), bytes: B(sys), bytes1: B(sys1), chip2, chip1 }; });
  check('The Assistant\'s tools fit the host\'s limits (v220): every description is at most 900 bytes (the limit is 1 KB) and every inputSchema at most 3,800 (the limit is 4 KB), names are plain, and the long texts that were moved out of them - live_p2\'s actions, a P2\'s test_program board, ADC spread and analog sources, a P1\'s boot - are in the instructions sent for that chip',
    r.n >= 12 && r.tools.every(t => t.ok && t.desc > 0 && t.desc <= 900 && t.schema <= 3800) && !r.miss2.length && !r.miss1.length && r.chip2 === 'p2' && r.chip1 === 'p1' && r.bytes < 256000 && r.bytes1 < 256000 && !errs.length, { r, errs });
  await pg.close();
};
if (require.main === module) (async () => { const path = require('path'); let pass = 0, fail = 0;
  const check = (name, ok, info) => { console.log(`  ${ok ? '\u2713' : '\u2717'} ${name}`); if (!ok) { fail++; if (info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 2600)); } else pass++; };
  const { chromium } = require('playwright'); const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
  try { await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); } catch (err) { console.log(err); fail++; }
  await browser.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
