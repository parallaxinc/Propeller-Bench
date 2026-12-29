// v202: window.PropellerBench, the doorway for an OUTSIDE assistant (a full Claude session with a browser pane):
// the pane's tools without its limits, a guide to read first, and a way to put a program in the editor that does
// not walk over the person's unsaved work. Called from run.js; also alone.
const path = require('path'), fs = require('fs');
module.exports = async function benchApiChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2project);
  const SRC = 'CON _clkfreq = 20_000_000\nPUB go()\n  repeat\n    pintoggle(8)\n    waitms(1)\n';
  const r = await pg.evaluate(async SRC => {
    const B = PropellerBench, o = {};
    o.ver = B.version; o.tools = B.tools().map(t => t.name); o.schema = B.tools().every(t => t.description && t.inputSchema);
    o.open = B.open('api.spin2', SRC); o.chip = B.chip;       // (first: in run.js the pages share a project, and its top file may be a .spin)
    o.guide = await B.guide();
    o.test = await B.tool('test_program', { clocks: 2000000 });
    o.edges = await B.tool('inspect_run', { what: 'pins', pins: [8], max: 6 });
    try { await B.tool('nonsense', {}); } catch (e) { o.bad = e.message; }
    try { B.open('noext', 'x'); } catch (e) { o.badName = e.message; }
    // the person types into the file: open() over it is refused unless told
    const d = spin2project.byName('api.spin2'); d.buf.replace({ line: 0, ch: 0 }, { line: 0, ch: 0 }, "' mine\n");
    try { B.open('api.spin2', SRC + "' other\n"); } catch (e) { o.kept = e.message; }
    o.still = d.buf.text.startsWith("' mine");
    o.repl = B.open('api.spin2', SRC, { replace: true }); o.now = d.buf.text === SRC;
    o.p1 = B.open('api1.spin', 'PUB go\n  dira[0]~~\n  repeat\n    !outa[0]\n'); o.chip1 = B.chip; o.guide1 = await B.guide();
    return o;
  }, SRC);
  check('PropellerBench (the doorway for an outside assistant): version, the pane\'s tools with their descriptions and schemas, and a guide that gives the way to work, the house rules (never a real board, never over the person\'s file, keep the columns) and the app guide of the chip in use (P2, then P1 after a .spin is opened)',
    /^v\d+/.test(r.ver) && r.schema && ['test_program', 'inspect_run', 'kb_search', 'kb_read', 'live_p2', 'propose_edits', 'get_source'].every(n => r.tools.includes(n)) && /NEVER touch a real board/.test(r.guide) && /Keep the columns/.test(r.guide) && /guides\/pitfalls\.md/.test(r.guide)
    && /Your hands on THEIR Virtual P2/.test(r.guide) && r.chip === 'p2' && r.chip1 === 'p1' && /Virtual P1/.test(r.guide1) && r.guide1 !== r.guide, { ver: r.ver, tools: r.tools, chip: r.chip, chip1: r.chip1, g: r.guide.length, g1: r.guide1.length });
  const e = (r.edges && (r.edges.edges || r.edges.pins)) || r.edges;
  check('PropellerBench: open() puts a program in the editor as the top file, tool() runs it on the private simulator and measures it (P8 toggles), an unknown tool or a name without an extension is refused, and open() over a file with the person\'s unsaved edits is refused (their text stays) unless replace is said',
    r.open.opened === 'api.spin2' && r.test.compiled && e.P8 && (e.P8.first || e.P8).length > 3 && /no tool/.test(r.bad || '') && /file name/.test(r.badName || '') && /unsaved edits/.test(r.kept || '') && r.still && r.now && !errs.length, { open: r.open, t: JSON.stringify(r.test).slice(0,300), e: JSON.stringify(r.edges).slice(0,300), bn: r.badName, bad: r.bad, kept: r.kept, still: r.still, now: r.now, errs });
  const a = fs.readFileSync(path.join(__dirname, '..', 'src', 'assistant.js'), 'utf8');
  check('an AI is told to keep the columns when a symbol is renamed (both chips: the shared paragraphs); and (v238) the page calls no model and keeps no key - no Messages API address, no key store, no model name in src/assistant.js',
    /Keep the columns/.test(a.slice(a.indexOf("Changing the person's code:"), a.indexOf('For timing questions'))) && !/api\.anthropic\.com|x-api-key|AI_KEY_STORE|AI_MODEL\b|cache_control/.test(a) && /removeItem\('p2-bench\.anthropicKey'\)/.test(a), {});
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext();
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got, null, 1).slice(0, 3000))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
