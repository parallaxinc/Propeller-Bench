// (v250-pre18, pre19) THE COMPILERS' ADD-ONS IN THE APP: first the P1's, Compile_Spin_to_PASM (the P2's is further down). Chip, 14 Dec 2026: "Merge compiler-p1 into
// pinmap." The add-on is made by tools/spasm/make-addon.js from parse.js and gen.js (change those, not the file);
// tests/addons has a copy, which the release's Add-ons.zip takes. What is held here is the app's side of it: the
// copy is the made one, the check takes it, it is a P1 add-on (about.chip), and what it makes becomes the top file
// with no save window (open: top, quiet) and runs. The compiler itself is proved by tools/spasm (small.js, pp-test.js,
// fuzz.js, judge.js): not here. Called from run.js; also alone: node tests/spasm-addon-checks.js
const path = require('path'), fs = require('fs');
const NAME = 'Compile_Spin_to_PASM', AO = fs.readFileSync(path.join(__dirname, 'addons', NAME + '.addon.txt'), 'utf8');
const MADE = fs.readFileSync(path.join(__dirname, '..', 'tools', 'spasm', NAME + '.addon.txt'), 'utf8');
const SRC = fs.readFileSync(path.join(__dirname, 'addons', 'motor_four.spin'), 'utf8');
module.exports = async function spasmAddonChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2project && window.spin2build && window.spin2addons);
  const e = (f, a) => pg.evaluate(f, a), tool = (n, a) => pg.evaluate(([n, a]) => PropellerBench.tool(n, a), [n, a]);
  const put = await tool('addon', { action: 'put', source: AO });
  const chk = await e(t => ({ problems: VAddons.check(t).problems, chip: VAddons.aboutChip(t), editor: VAddons.editorIn(t) }), AO);
  const menu = await e(() => { const m = n => spin2addons.menuFor({ name: n }).map(x => x[0]); return { spin: m('a.spin'), spin2: m('a.spin2') }; });
  check('Compile_Spin_to_PASM in tests/addons is the file tools/spasm/make-addon.js made; the check takes it with no problem; it says it is a P1 add-on, so a .spin tab\'s right-click menu has it and a .spin2 tab\'s has not',
    AO === MADE && put && put.ok && !chk.problems.length && chk.chip === 'p1' && chk.editor && menu.spin.includes(NAME + '…') && !menu.spin2.some(x => x.indexOf(NAME) === 0), { same: AO === MADE, put: JSON.stringify(put).slice(0, 160), chk, menu });
  await e(async ([name, text]) => { PropellerBench.open(name, text, { top: true, replace: true }); for (const d of spin2project.docs.slice()) if (d.name !== name) { d.buf.markSaved(); await spin2project.close(d); } await new Promise(r => setTimeout(r, 300)); }, ['motor_four.spin', SRC]);
  const r = await e(n => spin2addons.runEditor(n, 'compile', {}, { press: true }), NAME); await pg.waitForTimeout(700);
  const s = await e(() => ({ top: spin2project.top && spin2project.top.name, front: spin2project.active.name, tabs: spin2project.docs.map(d => d.name), asking: /Save motor_four_PASM\.spin\?/.test(document.body.textContent), text: (spin2project.byName('motor_four_PASM.spin') || { buf: { text: '' } }).buf.text.length }));
  check('its compile command on motor_four.spin puts motor_four_PASM.spin in the editor as the top file, in front, and nobody is asked to save it; the Spin file stays a tab',
    s.top === 'motor_four_PASM.spin' && s.front === 'motor_four_PASM.spin' && s.tabs.includes('motor_four.spin') && !s.asking, { s, r: JSON.stringify(r).slice(0, 200) });
  await e(() => spin2vp2.simulate()); await pg.waitForTimeout(3000);
  const run = await e(() => document.getElementById('bp-status').textContent);
  check('the made file compiles and runs on the virtual P1 (motor_four names the motor add-on, which this page lacks: from v250-pre20 the status line says so and that the program runs all the same)', /running on the virtual P1|the program is running all the same/i.test(run), { run });
  await e(() => { try { spin2vp2.stop && spin2vp2.stop(); } catch (x) {} });
  // (v250-pre19) THE P2 COMPILER'S ADD-ON, Compile_Spin2_to_PASM, the same way. Chip, 14 Dec 2026: "Merge the compiler-p2 lane into
  // pinmap". It is made by tools/spasm/p2/make-addon.js from tools/spasm/p2/parse.js, gen.js and addon-template.txt.
  { const N2 = 'Compile_Spin2_to_PASM', A2 = fs.readFileSync(path.join(__dirname, 'addons', N2 + '.addon.txt'), 'utf8'), M2 = fs.readFileSync(path.join(__dirname, '..', 'tools', 'spasm', 'p2', N2 + '.addon.txt'), 'utf8');
    const S2 = fs.readFileSync(path.join(__dirname, '..', 'tools', 'spasm', 'p2', 't', 'first.spin2'), 'utf8');
    const put2 = await tool('addon', { action: 'put', source: A2 });
    const chk2 = await e(t => ({ problems: VAddons.check(t).problems, chip: VAddons.aboutChip(t), editor: VAddons.editorIn(t) }), A2);
    const menu2 = await e(() => { const m = n => spin2addons.menuFor({ name: n }).map(x => x[0]); return { spin: m('a.spin'), spin2: m('a.spin2') }; });
    check('Compile_Spin2_to_PASM in tests/addons is the file tools/spasm/p2/make-addon.js made; the check takes it with no problem; it says it is a P2 add-on, so a .spin2 tab\'s right-click menu has it and a .spin tab\'s has not (and the P1 compiler\'s is the other way round, both being there)',
      A2 === M2 && put2 && put2.ok && !chk2.problems.length && chk2.chip === 'p2' && chk2.editor && menu2.spin2.includes(N2 + '…') && !menu2.spin.some(x => x.indexOf(N2) === 0) && menu2.spin.includes(NAME + '…') && !menu2.spin2.some(x => x.indexOf(NAME) === 0), { same: A2 === M2, put: JSON.stringify(put2).slice(0, 160), chk2, menu2 });
    await e(async ([name, text]) => { PropellerBench.open(name, text, { top: true, replace: true }); for (const d of spin2project.docs.slice()) if (d.name !== name) { d.buf.markSaved(); await spin2project.close(d); } await new Promise(r => setTimeout(r, 300)); }, ['first.spin2', S2]);
    const r2 = await e(n => spin2addons.runEditor(n, 'compile', {}, { press: true }), N2); await pg.waitForTimeout(900);
    const s2 = await e(() => ({ top: spin2project.top && spin2project.top.name, front: spin2project.active.name, tabs: spin2project.docs.map(d => d.name), asking: /Save first_PASM\.spin2\?/.test(document.body.textContent) }));
    check('its compile command on a Spin2 program puts NAME_PASM.spin2 in the editor as the top file, in front, and nobody is asked to save it; the Spin2 file stays a tab',
      s2.top === 'first_PASM.spin2' && s2.front === 'first_PASM.spin2' && s2.tabs.includes('first.spin2') && !s2.asking, { s2, r2: JSON.stringify(r2).slice(0, 300) });
    await e(() => spin2vp2.simulate()); await pg.waitForTimeout(3000);
    const run2 = await e(() => document.getElementById('bp-status').textContent);
    check('the made Spin2 file compiles and runs on the virtual P2', /running on the virtual P2/i.test(run2), { run2 });
    await e(() => { try { spin2vp2.stop && spin2vp2.stop(); } catch (x) {} }); }
  check('the compilers\' add-ons: no page errors', !errs.length, { errs: errs.slice(0, 3) });
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1500, height: 900 } });
  let bad = 0, n = 0; await module.exports(ctx, 'file://' + path.resolve(__dirname, '../dist/p2-bench.html'), (name, ok, info) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     ' + JSON.stringify(info).slice(0, 900))); });
  console.log(n + ' checks, ' + bad + ' bad'); await b.close(); process.exit(bad ? 1 : 0);
})();
