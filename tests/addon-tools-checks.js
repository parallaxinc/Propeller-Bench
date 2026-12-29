// (v250-pre6) THREE THINGS FOR ADD-ON WRITERS, each from Chip's list of 12 Dec 2026 ("Let's do these."):
//   - an editor add-on is given the project's files that are in NO TAB too (project.unopened), and may change one;
//   - tools has more than addObj: code, sections, methods, objects, rename, block, dataLines;
//   - an add-on's window asks the person's AI: Bench.ask(text, data); the addon tool's asks / wait / answer.
// src/addons.js (TOOLS, projectOf), src/addonwin.js (projectFull, askPut), src/bench-core.js (the addon tool).
// Called from run.js; also alone: node tests/addon-tools-checks.js
const path = require('path');
const AO = `addon({
  // == WHAT IT IS ==
  about: { name: 'proj_look', describes: 'looks at the whole project', from: 'a test', use: \`a test\` },
  // == EDITOR ==
  editor: { commands: [{ name: 'look', says: 'look' }, { name: 'touch', says: 'change the helper' }],
    run(command, args, project, tools) {
      var h = project.files['helper.spin2'] || '';
      if (command === 'touch') return !h ? { say: 'no helper' } : { edit: [{ file: 'helper.spin2', text: tools.rename(h, 'twice', 'double') }], say: 'renamed' };
      return { view: { files: Object.keys(project.files).sort(), unopened: project.unopened, methods: tools.methods(h).map(function (m) { return m.name + '/' + m.params.length + (m.pub ? '' : '-'); }), objs: tools.objects(project.files[project.top]).map(function (o) { return o.name + '=' + o.file; }),
        tools: Object.keys(tools).sort().join(' ') } };
    } },
  // == WINDOW ==
  window: \`<body><button id="b">ask</button><pre id="o">-</pre><script>
    document.getElementById('b').onclick = function () { document.getElementById('o').textContent = 'waiting'; Bench.ask('Make a key map for ' + 'a 4x4 pad', { rows: 4 }).then(function (r) { document.getElementById('o').textContent = JSON.stringify(r); }); };
  </script></body>\`,
});`;
module.exports = async function addonToolsChecks(ctx, DIST, check) {
  // ── the tools themselves, with no page ──
  const T = require(path.join(__dirname, '..', 'src', 'addons.js')).editorTools;
  const src = "{{ PUB fake() }}\nCON\n  FACE = $FACE\nOBJ\n  ser : \"jm_serial\"        ' start here\n  led[4] : \"led.spin2\"\nVAR long start\nPUB go(a, b) : r | i, j     ' the entry\n'' Does it.\n  ser.start(115200)\n  start := a + b   ' start it\n  str(string(\"start\"))\nPRI str(p)\n  repeat\nDAT\ntab byte 1,2\n";
  const secs = T.sections(src).map(x => x.kind + x.line + '-' + x.end + x.name).join(' '), m = T.methods(src), o = T.objects(src), rn = T.rename(src, 'start', 'begin'), rf = T.rename(src, 'face', 'mask');
  const b1 = T.block(src, 'my table', T.dataLines([1, 2, 3, 255, 256, -1, 7, 8, 9], { size: 'word', per: 4, label: 'sine' }), { note: 'made' }), b2 = T.block(b1.text, 'my table', ['x long 0']), b3 = T.block('PUB go()\n', 'k', ['a byte 0']);
  let threw = ''; try { T.rename(src, 'a b', 'c'); } catch (e) { threw = e.message; }
  check('tools for an add-on\'s editor part, beside addObj: sections and methods (name, parameters, results, locals, its comment) and objects are read past a doc comment that says PUB; rename changes a name only where it is code - not in a comment, a string, after a dot (ser.start) or in a hex number ($FACE); block puts lines between marker lines at the end of the DAT section and REPLACES them the second time; dataLines writes DAT lines; a bad name throws with words',
    secs === 'CON1-3 OBJ3-6 VAR6-7 PUB7-12go PRI12-14str DAT14-17' && m.length === 2 && m[0].name === 'go' && m[0].pub && m[0].params.join() === 'a,b' && m[0].results.join() === 'r' && m[0].locals.join() === 'i,j' && m[0].doc === 'the entry\nDoes it.' && !m[1].pub
    && o.length === 2 && o[0].name === 'ser' && o[0].file === 'jm_serial' && o[1].count === '4'
    && rn.includes('VAR long begin') && rn.includes('begin := a + b   \' start it') && rn.includes('ser.start(115200)') && rn.includes('string("start")') && rn.includes("' start here") && rf.includes('mask = $FACE')
    && !b1.again && b1.text.includes("tab byte 1,2\n\n' {my table}  made\nsine  word    $0001, $0002, $0003, $00FF\n      word    $0100, $FFFF, $0007, $0008\n      word    $0009\n' {end my table}") && b2.again && b2.text.includes("tab byte 1,2\n\n' {my table}\nx long 0\n' {end my table}") && !b2.text.includes('sine')
    && b3.text === "PUB go()\n\nDAT\n' {k}\na byte 0\n' {end k}\n" && (c => c.length === 18 && c.trimEnd() === 'a := "   "')(T.code("a := \"x'y\" ' c {z}").bare[0]) && /not a name/.test(threw), { secs, m, o, b1: b1.text.slice(-200), b3: b3.text, threw });

  // ── in the page ──
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.editor && window.spin2project && window.spin2build && window.spin2addons);
  const e = (f, a) => pg.evaluate(f, a), tool = (n, a) => pg.evaluate(([n, a]) => PropellerBench.tool(n, a), [n, a]);
  await e(() => { try { localStorage.removeItem('spin2.addonEdits'); } catch {}
    spin2build.addFile('helper.spin2', new TextEncoder().encode("PUB twice(x) : r\r\n  r := x * 2\r\n\r\nPRI hid()\r\n"));
    PropellerBench.open('main.spin2', 'OBJ\n  h : "helper"\n\nPUB go() | v\n  v := h.twice(4)\n', { top: true, replace: true }); });
  const put = await tool('addon', { action: 'put', source: AO }); await pg.waitForTimeout(300);
  const look = await e(() => spin2addons.runEditor('proj_look', 'look', {}, { press: true }));
  const viaTool = await tool('addon', { action: 'run', name: 'proj_look', do: 'look' });
  const v = (look && look.view) || {}, v2 = (viaTool && (viaTool.view || (viaTool.would && viaTool.would.view))) || viaTool || {};
  check('an editor add-on is given the files of the project that are in NO TAB: main.spin2 names "helper" in OBJ, helper.spin2 is one of the added files - it is in project.files as text and named in project.unopened, for a press in the page and for an AI\'s addon run alike; tools has the eight helpers',
    put && put.ok && v.files && v.files.join() === 'helper.spin2,main.spin2' && v.unopened.join() === 'helper.spin2' && v.methods.join() === 'twice/1,hid/0-' && v.objs.join() === 'h=helper' && v.tools === 'addObj block code dataLines methods objects rename sections' && JSON.stringify(viaTool).includes('"unopened":["helper.spin2"]'), { put: put && (put.problems || put.ok), look, viaTool: JSON.stringify(viaTool).slice(0, 500) });
  const touch = await e(() => spin2addons.runEditor('proj_look', 'touch', {}, { press: true })); await pg.waitForTimeout(300);
  const after = await e(() => { const p = spin2project, d = p.docs.find(x => /helper\.spin2/i.test(x.name)); return { tabs: p.docs.map(x => x.name), front: p.active.name, text: d ? d.buf.text : null, dirty: d ? d.buf.dirty : null }; });
  check('a change to a file that is in no tab opens it in a tab (as the app found it) and makes the change there as one edit; the file in front stays in front',
    touch && (touch.edited || []).join() === 'helper.spin2' && after.tabs.join() === 'main.spin2,helper.spin2' && after.front === 'main.spin2' && /^PUB double\(x\) : r\n/.test(after.text || '') && after.dirty === true, { touch, after });

  // ── Bench.ask ──
  await e(() => spin2addons.openTool('proj_look'));
  await pg.waitForSelector('.ao-win[data-addon="proj_look"] iframe', { state: 'attached', timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(900);
  const h = await pg.$('.ao-win[data-addon="proj_look"] iframe'), fr = h ? await h.contentFrame() : null;
  const none = await tool('addon', { action: 'asks' });
  const waiting = tool('addon', { action: 'wait', seconds: 20 }), t0 = Date.now();
  await pg.waitForTimeout(400); if (fr) await fr.click('#b'); const got = await waiting, took = Date.now() - t0;
  const st = await tool('bench_state', {}), status = await e(() => (document.getElementById('bp-status') || document.querySelector('#status, .status') || {}).textContent || '');
  const q = (got && got.asking && got.asking[0]) || {};
  const bad = await tool('addon', { action: 'answer', id: 999, text: 'x' });
  const ans = await tool('addon', { action: 'answer', id: q.id, text: 'Here is the map', args: { map: [1, 2, 3] } }); await pg.waitForTimeout(300);
  const shown = fr ? await fr.evaluate(() => document.getElementById('o').textContent) : '', left = await tool('addon', { action: 'asks' });
  check('an add-on\'s window asks the person\'s AI - Bench.ask(text, data): the question waits in the app; an AI standing in addon wait gets it at once, bench_state shows it, the person is told; addon answer hands the window { answer, data } and the question is gone; an answer to no question is refused',
    !!fr && none && none.asking.length === 0 && q.from === 'proj_look' && q.asks === 'Make a key map for a 4x4 pad' && q.data && q.data.rows === 4 && took < 6000 && st.addon_asks && st.addon_asks.waiting.length === 1
    && bad && /no question 999/.test(bad.error || '') && ans && ans.answered === q.id && shown === '{"answer":"Here is the map","data":{"map":[1,2,3]}}' && left.asking.length === 0 && !errs.length, { none, got, took, addon_asks: st.addon_asks, bad, ans, shown, left, errs, status: status.slice(0, 160) });
  await pg.close();
};
if (require.main === module) (async () => {
  process.env.PLAYWRIGHT_BROWSERS_PATH = process.env.PLAYWRIGHT_BROWSERS_PATH || '/opt/pw-browsers';
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let n = 0, bad = 0;
  const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name.slice(0, 150) + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2200))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); await b.close(); console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
})();
