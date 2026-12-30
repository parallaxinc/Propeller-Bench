// (v235) THE BENCH FOR ANY AI: the helper an AI program starts (tools/bench-mcp.js - an MCP server on stdin / stdout,
// and a command line), the Bench without a page behind it (tools/bench-headless.js: the page's own tool code in Node),
// and the page's "Connect to AI" link to it (src/ailink.js).
//   node tests/helper-checks.js            all of it (builds nothing: npm run build:web first for the page's part)
//   node tests/helper-checks.js --no-page  the helper alone, no browser
// Called from run.js too (module.exports(ctx, DIST, check)).
const path = require('path'), fs = require('fs'), os = require('os'), { spawn, spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..'), HELPER = process.env.BENCH_HELPER || path.join(ROOT, 'tools', 'bench-mcp.js');

// an MCP client of the two eras, as little as will do: lines of JSON over the helper's stdin / stdout
function client(era = 'old', args = []) {
  const p = spawn(process.execPath, [HELPER, ...args], { stdio: ['pipe', 'pipe', 'pipe'] });
  let buf = '', err = '', n = 0; const wait = new Map();
  p.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (!l.trim()) continue; let m; try { m = JSON.parse(l); } catch { c.junk.push(l); continue; } const w = wait.get(m.id); if (w) { wait.delete(m.id); w(m); } } });
  p.stderr.on('data', d => { err += d; });
  const META = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28', 'io.modelcontextprotocol/clientCapabilities': {}, 'io.modelcontextprotocol/clientInfo': { name: 'Checks (new)', version: '1' } };
  const req = (method, params = {}) => new Promise((res, rej) => { const id = ++n; wait.set(id, res); setTimeout(() => { if (wait.delete(id)) rej(new Error(method + ': no answer in 90 s; stderr: ' + err.slice(-400))); }, 90000);
    p.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params: era === 'new' ? { ...params, _meta: META } : params }) + '\n'); });
  const c = { junk: [], get err() { return err; },
    async start() { if (era === 'new') return (await req('server/discover')).result;
      const r = await req('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'Checks (old)', version: '1' } }); p.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n'); return r.result; },
    list: async () => (await req('tools/list')).result.tools,
    async call(name, a = {}) { const m = await req('tools/call', { name, arguments: a }); if (m.error) return { rpcError: m.error }; const t = m.result.content[0].text; try { return JSON.parse(t); } catch { return t; } },
    stop() { try { p.stdin.end(); } catch {} setTimeout(() => { try { p.kill(); } catch {} }, 300); } };
  return c;
}
const BLINK = 'CON _clkfreq = 20_000_000\nPUB go()\n  repeat\n    pintoggle(8)\n    waitms(1)\n';
const P1BLINK = 'CON _clkmode = xtal1 + pll16x\n    _xinfreq = 5_000_000\nVAR long n\nPUB go\n  dira[16]~~\n  repeat\n    !outa[16]\n    n++\n    waitcnt(clkfreq / 1000 + cnt)\n';

module.exports = async function helperChecks(ctx, DIST, check) {
  // (lane 10, 25 Dec 2026) NO HELPER OF AN EARLIER RUN IS LEFT ON THE PORTS. `bench send --link` leaves a `bench link` running on
  // purpose, in a process of its own; this unit ends it with `bench unlink` near its end (send-checks.js). A run of this unit
  // that was stopped before that - a stall, Ctrl+C, a soak's kill - left the link behind for good, and the NEXT run's page
  // linked to it as well as to its own helper: "linked: Spin Tools, Checks (old)" where one helper is wanted, the first page
  // check failed and the send checks after it (seen once in ten). So what is left is ended before anything starts.
  for (let i = 0; i < 6; i++) { const r = spawnSync(process.execPath, [HELPER, 'unlink'], { encoding: 'utf8', timeout: 20000 }); if (!/"stopped":\s*true/.test(r.stdout || '')) break; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-helper-'));
  fs.writeFileSync(path.join(dir, 'blink.spin2'), BLINK); fs.writeFileSync(path.join(dir, 'p1blink.spin'), P1BLINK);
  fs.writeFileSync(path.join(dir, 'kid.spin2'), 'PUB tog(p)\n  pintoggle(p)\n');
  fs.copyFileSync(path.join(__dirname, 'fixtures', 'schematic', 'Button_LED_Schematic.spin2'), path.join(dir, 'drawn.spin2'));      // (v255) a program whose header drawing is its circuit
  fs.writeFileSync(path.join(dir, 'parent.spin2'), 'CON _clkfreq = 20_000_000\nOBJ k : "kid"\nPUB go()\n  repeat\n    k.tog(9)\n    waitms(1)\n');

  // ── the helper alone: both eras of the protocol, the tools with no page ──
  for (const era of ['old', 'new']) {
    const c = client(era, ['--dir', dir]); const o = {};
    try {
      o.start = await c.start(); o.tools = await c.list();
      o.guide = await c.call('bench_guide'); o.lang = await c.call('bench_guide', { part: 'language', chip: 'p1' }); o.notes = await c.call('bench_guide', { part: 'tools' });
      o.test = await c.call('test_program', { file: 'blink.spin2', clocks: 2000000, expect: [{ pin: 8, freq: 500, tol: 0.05 }] });
      o.edges = await c.call('inspect_run', { what: 'pins', pins: [8], max: 4 });
      o.obj = await c.call('test_program', { file: path.join(dir, 'parent.spin2'), clocks: 2000000, expect: [{ pin: 9, freq: 500, tol: 0.05 }] });
      o.p1 = await c.call('test_program', { file: 'p1blink.spin', clocks: 8000000, expect: [{ pin: 16, freq: 500, tol: 0.05 }] });
      o.val = await c.call('inspect_run', { what: 'value', name: 'n' });
      o.text = await c.call('test_program', { chip: 'p2', source: BLINK.replace('(8)', '(3)'), clocks: 1000000, expect: [{ pin: 3, freq: 500, tol: 0.05 }] });
      o.bad = await c.call('compile', { chip: 'p2', source: 'PUB go()\n  foo(\n' });
      o.kb2 = await c.call('kb_search', { query: 'waitx', chip: 'p2' }); o.kb1 = await c.call('kb_search', { query: 'waitcnt', chip: 'p1' });
      o.read = await c.call('kb_read', { path: 'guides/pitfalls.md', chip: 'p2' });
      o.src = await c.call('get_source', { file: 'kid.spin2' });
      o.state = await c.call('bench_state');
      o.draw = await c.call('read_drawing', { file: 'drawn.spin2' });
      o.live = await c.call('live_p2', { action: 'state' }); o.open = await c.call('bench_open', { name: 'x.spin2', text: BLINK }); o.none = await c.call('nonsense');
    } catch (e) { o.threw = String(e && e.message || e); }
    c.stop();
    const names = (o.tools || []).map(t => t.name);
    check(`The helper for an AI (v235), MCP ${era === 'old' ? 'as of 2025 (initialize)' : 'as of 2026-07-28 (no handshake: server/discover, each request by itself)'}: it lists the catalog.s twenty-four tools (v267: press, arrange; v267-pre5: look; v239: part_check, addon; v242-pre10: test_board; v255: read_drawing, which with no page reads a file's drawn schematic back as its 4 parts, 5 nodes and breadboard lines) and its own three, each with a description and a schema; bench_guide gives the way to work, the house rules and the chip's language rules; nothing but the protocol is printed on stdout`,
      !o.threw && names.length === 27 && names.includes('look') && names.includes('press') && names.includes('arrange') && o.draw && o.draw.ok && o.draw.parts === 4 && o.draw.nodes === 5 && o.draw.to_look_at === 0 && /BTN1: +button P9 GND/.test((o.draw.breadboard || []).join('\n')) && ['bench_guide', 'bench_open', 'bench_edit', 'part_check', 'read_drawing', 'addon', 'test_program', 'inspect_run', 'kb_search', 'live_p2', 'real_board'].every(n => names.includes(n)) && o.tools.every(t => t.description && t.inputSchema && t.inputSchema.type === 'object')
      && typeof o.guide === 'string' && /House rules/.test(o.guide) && /No Bench page is connected/.test(o.guide) && typeof o.lang === 'string' && o.lang.length > 5000 && /P1|Propeller 1/.test(o.lang) && typeof o.notes === 'string' && /EXPECT/.test(o.notes)
      && !c.junk.length && (era === 'old' ? o.start.protocolVersion === '2025-06-18' && /bench_guide/.test(o.start.instructions || '') : (o.start.supportedVersions || []).includes('2026-07-28')),
      { threw: o.threw, draw: o.draw, names, start: o.start, junk: c.junk.slice(0, 3), guide: String(o.guide).slice(0, 200), err: c.err.slice(-600) });
    check(`The helper with no page (${era}): a .spin2 file on the disk is compiled and run on the simulator and its pin measured (P8 at 500 Hz), a program with an OBJ file takes it from its folder, a .spin file runs on the Virtual P1 and a variable is read by name, a text with chip: p2 runs, a compile error comes back with its line`,
      !o.threw && o.test && o.test.compiled && o.test.expect && o.test.expect.passed === 1 && o.edges && o.edges.edges && o.edges.edges.P8 && o.obj && o.obj.compiled && o.obj.expect.passed === 1
      && o.p1 && o.p1.compiled && o.p1.expect.passed === 1 && /OpenSpin/.test(o.p1.compiler || '') && o.val && o.val.values && /^n = \d+/.test(o.val.values.n.is)
      && o.text && o.text.compiled && o.text.expect.passed === 1 && o.bad && o.bad.ok === false && /untitled\.spin2:2: error/.test((o.bad.errors || [])[0] || ''),
      { threw: o.threw, test: o.test && o.test.expect, obj: o.obj && (o.obj.expect || o.obj.errors || o.obj.error), p1: o.p1 && (o.p1.expect || o.p1.errors), val: o.val, text: o.text && o.text.expect, bad: o.bad, err: c.err.slice(-600) });
    check(`The helper with no page (${era}): both Knowledge Bases are searched and read (WAITX's page for a P2, WAITCNT's for a P1, the pitfalls guide), a file of the folder is read with line numbers, bench_state says where it is, and what needs the page says so (live_p2, bench_open) - an unknown tool is refused`,
      !o.threw && o.kb2 && /waitx/i.test(JSON.stringify(o.kb2.results[0])) && o.kb1 && /waitcnt/i.test(JSON.stringify(o.kb1.results[0])) && o.read && o.read.length > 2000 && /\S/.test(o.read.text || '')
      && o.src && /1\| PUB tog/.test(o.src.text || '') && o.state && /no page connected/.test(o.state.app) && o.state.privateRun && o.live && /AI Access/.test(o.live.error || '') && o.open && /AI Access/.test(o.open.error || '') && o.none && /no tool/.test(o.none.error || ''),
      { threw: o.threw, kb2: o.kb2 && o.kb2.results && o.kb2.results[0], kb1: o.kb1 && o.kb1.results && o.kb1.results[0], read: o.read && { length: o.read.length, error: o.read.error }, src: o.src, state: o.state, live: o.live, open: o.open, none: o.none });
  }

  // ── the command line ──
  {
    const run = (...a) => { const r = spawnSync(process.execPath, [HELPER, ...a], { encoding: 'utf8', timeout: 90000 }); let j = null; try { j = JSON.parse(r.stdout); } catch {} return { code: r.status, j, out: r.stdout, err: r.stderr }; };
    const ok = run('run', path.join(dir, 'blink.spin2'), '--clocks', '2000000', '--expect', '[{"pin":8,"freq":500,"tol":0.05}]', '--pins', '8');
    const no = run('run', path.join(dir, 'blink.spin2'), '--clocks', '2000000', '--expect', '[{"pin":8,"freq":9000}]');
    const seq = run('do', JSON.stringify([{ tool: 'test_program', args: { file: path.join(dir, 'p1blink.spin'), clocks: 8000000 } }, { tool: 'inspect_run', args: { what: 'value', name: 'n' } }]));
    const kb = run('kb', 'pintoggle'), help = run('help');
    check('The Bench from a command line (v235): "run FILE --expect" compiles, runs and checks (exit 0 when met, 1 when not) and lists a pin\'s edges, "do" runs several tool calls one after the other on the same run, "kb" searches, "help" says how',
      ok.code === 0 && ok.j && ok.j.expect.passed === 1 && ok.j.edges && ok.j.edges.edges.P8 && no.code === 1 && no.j && no.j.expect.failed === 1 && seq.code === 0 && seq.j && /^n = \d+/.test(seq.j[1].result.values.n.is) && kb.j && kb.j.results.length > 0 && /bench run FILE/.test(help.out) && help.code === 0,
      { ok: ok.code, okE: ok.j && ok.j.expect, no: no.code, seq: seq.j && seq.j[1], seqErr: seq.err.slice(-300), kb: kb.j && kb.j.results && kb.j.results.length, help: help.out.slice(0, 100) });
  }
  if (!ctx) { fs.rmSync(dir, { recursive: true, force: true }); return; }

  // ── the page's "Connect to AI": the page dials the helper; the helper's calls then work on what the person sees ──
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2project && window.spin2ailink);
  // (v238) AI Access on the top bar, its tick "This page" (the Assistant pane and its Connect to AI are gone)
  const tick = async v => { await pg.click('#tb-ailink'); await pg.waitForSelector('#ai-access', { state: 'visible' }); if (await pg.isChecked('#aia-page') !== v) await pg.click('#aia-page'); await pg.keyboard.press('Escape'); };
  const before = await pg.evaluate(() => { const t = document.getElementById('tb-ailink'); return { on: spin2ailink.on, text: t.textContent, lit: t.classList.contains('on') || t.classList.contains('asks'), noPane: !document.getElementById('aipanel') && !document.getElementById('tb-ai') }; });
  const c = client('old', ['--dir', dir]); const o = {};
  try {
    await c.start(); await c.call('bench_guide');                         // (the helper is up, and listening)
    o.listBefore = (await c.list()).map(t => t.name);
    // (v239) a tool the page has and this helper has never heard of: the page brings its catalog when it connects
    await pg.evaluate(() => { AI_TOOLS.push({ name: 'page_new_tool', description: 'A tool newer than the helper.', inputSchema: { type: 'object', properties: { x: { type: 'number' } } } }); spin2assistant.t_page_new_tool = a => ({ doubled: a.x * 2 }); });
    await tick(true);
    await pg.waitForFunction(() => spin2ailink.linked.length > 0, null, { timeout: 15000 });
    o.folder0 = (await c.call('bench_state')).helper;      // (v239: the helper works in the page's folder from the moment it connects)
    o.btn = await pg.evaluate(() => ({ act: document.getElementById('tb-ailink').classList.contains('act'), anim: getComputedStyle(document.querySelector('#tb-ailink .tb-brain-pic')).animationName, top: document.getElementById('tb-ailink').offsetParent !== null && document.getElementById('tb-ailink').textContent, on: document.getElementById('tb-ailink').classList.contains('on'), linked: spin2ailink.linked, stored: localStorage.getItem('spin2.aiLink') }));
    o.guide = await c.call('bench_guide');
    o.open = await c.call('bench_open', { name: 'linked.spin2', text: BLINK });
    o.where = await c.call('bench_state');
    o.test = await c.call('test_program', { clocks: 2000000, expect: [{ pin: 8, freq: 500, tol: 0.05 }] });       // (no file: the editor's program, in the page)
    o.edges = await c.call('inspect_run', { what: 'pins', pins: [8], max: 4 });
    o.edit = await c.call('bench_edit', { name: 'linked.spin2', edits: [{ find: 'pintoggle(8)', replace: 'pintoggle(10)' }] });
    o.inEditor = await pg.evaluate(() => spin2project.byName('linked.spin2').buf.text);
    o.editIn = await pg.evaluate(() => ({ marks: editor.aiMarks.size, bar: !document.getElementById('aichange').hidden }));   // (v239-pre2) bench_edit goes in marked, as propose_edits does
    o.start = await c.call('live_p2', { action: 'start' });
    await pg.waitForFunction(() => spin2vp2.active && spin2vp2.state && spin2vp2.state.seconds > 0.02, null, { timeout: 20000 });
    o.live = await c.call('live_p2', { action: 'state' }); await c.call('live_p2', { action: 'stop' });
    o.disk = await c.call('test_program', { file: path.join(dir, 'p1blink.spin'), clocks: 8000000, expect: [{ pin: 16, freq: 500, tol: 0.05 }] });   // (a file on the disk: the helper's, page or no page)
    o.diskVal = await c.call('inspect_run', { what: 'value', name: 'n' });
    o.topStill = await pg.evaluate(() => spin2project.top.name);
    o.board = await c.call('real_board', { action: 'state' });
    // (v238) propose_edits through the helper: the change is in the editor at once, marked, the bar shows; Undo takes it out, and bench_state says so
    o.prop = await c.call('propose_edits', { summary: 'pin 12', edits: [{ find: 'pintoggle(10)', replace: 'pintoggle(12)' }] });
    o.propIn = await pg.evaluate(() => ({ text: spin2project.byName('linked.spin2').buf.text, marks: editor.aiMarks.size, bar: !document.getElementById('aichange').hidden, what: document.querySelector('#aichange .aic-what').textContent }));
    o.pending = (await c.call('bench_state')).lastAiChange;
    await pg.click('#aichange .aic-undo');
    o.undone = await pg.evaluate(() => ({ text: spin2project.byName('linked.spin2').buf.text, marks: editor.aiMarks.size, bar: !document.getElementById('aichange').hidden }));
    o.undoneSaid = (await c.call('bench_state')).lastAiChange;
    // (v239) the page's catalog and folder; show_file; each edit's own lines
    o.listWith = await c.list(); o.fwd = await c.call('page_new_tool', { x: 21 });
    await pg.evaluate(async () => { await spin2project.openFile({ name: 'other.spin2' }, new TextEncoder().encode('PUB go()\n  pinhigh(1)\n'), {}); spin2project.setTop(spin2project.byName('linked.spin2')); spin2project.activate(spin2project.byName('linked.spin2')); });
    o.show = await c.call('show_file', { file: 'other.spin2' }); o.shownNow = await pg.evaluate(() => [spin2project.active.name, spin2project.top.name]);
    o.showTop = await c.call('show_file', { file: 'other.spin2', top: true, line: 2 }); o.topNow = await pg.evaluate(() => [spin2project.top.name, document.body.dataset.chip]);
    o.showBad = await c.call('show_file', { file: 'nothere.spin2' });
    await c.call('show_file', { file: 'linked.spin2', top: true });
    o.folder = (await c.call('bench_state')).helper;
    o.two = await c.call('propose_edits', { summary: 'two places', edits: [{ find: 'CON _clkfreq = 20_000_000', replace: "' a line added by the AI\nCON _clkfreq = 20_000_000" }, { find: 'waitms(1)', replace: 'waitms(2)' }] });
    await pg.click('#aichange .aic-undo');
    await tick(false); await pg.waitForFunction(() => !spin2ailink.on);
    await new Promise(r => setTimeout(r, 300)); o.listAfter = (await c.list()).map(t => t.name); o.folderAfter = (await c.call('bench_state')).folder;
    await new Promise(r => setTimeout(r, 400));
    o.after = await c.call('live_p2', { action: 'state' });
    o.off = await pg.evaluate(() => ({ text: document.getElementById('tb-ailink').textContent, stored: localStorage.getItem('spin2.aiLink') }));
  } catch (e) { o.threw = String(e && e.message || e); }
  check('Connect to AI (v235): the switch is in the Assistant pane\'s top row and off until the person clicks it, the top bar as it was; clicked, the top bar shows a button too, the page finds the helper on this computer and the button says so (and whose helper it is); the helper then says a page is connected, puts a program in the editor (bench_open), runs the EDITOR\'S program and measures it, changes the open file by an edit, and starts and reads the VISIBLE simulator',
    !o.threw && before.on === false && before.text === 'AI Access' && !before.lit && before.noPane && o.btn && o.btn.on && o.btn.act && o.btn.anim === 'tb-brain-p' && o.btn.top === 'AI connected' && o.btn.stored === '1' && o.btn.linked.length === 1 && /Checks/.test(o.btn.linked[0].client)
    && /A Bench page IS connected/.test(o.guide) && o.open && o.open.opened === 'linked.spin2' && o.where && o.where.helper && /connected/.test(o.where.helper.page) && (o.where.files || []).some(f => f.name === 'linked.spin2')
    && o.test && o.test.compiled && o.test.expect.passed === 1 && o.edges && o.edges.edges && o.edges.edges.P8 && o.edit && o.edit.edited === 'linked.spin2' && /pintoggle\(10\)/.test(o.inEditor) && o.start && o.start.started && o.live && !o.live.error && !errs.length,
    { threw: o.threw, before, btn: o.btn, guide: String(o.guide).slice(-400), open: o.open, where: o.where && o.where.helper, test: o.test && (o.test.expect || o.test), edit: o.edit, start: o.start, live: o.live, errs, err: c.err.slice(-500) });
  check('Connect to AI (v235): with the page connected a call that names a FILE ON THE DISK still runs in the helper (a P1 file: measured, a variable read by name) and leaves the editor alone; the real board keeps its own leave through the link; switched off, the page hangs up and the page\'s tools say they need it',
    !o.threw && o.disk && o.disk.compiled && o.disk.expect.passed === 1 && o.diskVal && o.diskVal.values && /^n = \d+/.test(o.diskVal.values.n.is) && o.topStill === 'linked.spin2' && o.board && !/AI Access > This page/.test(JSON.stringify(o.board)) && (o.board.allowed === false || o.board.error || /not|leave|allow|P1|\.spin/i.test(JSON.stringify(o.board)))
    && o.after && /AI Access/.test(o.after.error || '') && o.off && o.off.text === 'AI Access' && o.off.stored === '0',
    { threw: o.threw, disk: o.disk && (o.disk.expect || o.disk), diskVal: o.diskVal, top: o.topStill, board: o.board, after: o.after, off: o.off });
  check('AI Access (v238; v239-pre2: bench_edit the same way, the two stacked): propose_edits through the helper puts the change into the editor at once, its line marked and the bar above the code shown with the summary; bench_state says it is pending; the bar\'s Undo takes it out again, the marks and the bar go, and bench_state says undone',
    !o.threw && o.prop && o.prop.applied && o.propIn && /pintoggle\(12\)/.test(o.propIn.text) && o.propIn.marks === 1 && o.propIn.bar && /2 changes.*pin 12/.test(o.propIn.what) && o.pending === 'pending'
    && o.edit && o.edit.marked && o.editIn && o.editIn.marks === 1 && o.editIn.bar      // (v239-pre2) bench_edit's change before it was marked too: the two stack under one bar, and Undo takes both out
    && o.undone && /pintoggle\(8\)/.test(o.undone.text) && o.undone.marks === 0 && !o.undone.bar && o.undoneSaid === 'undone',
    { threw: o.threw, prop: o.prop, propIn: o.propIn, pending: o.pending, undone: o.undone, said: o.undoneSaid });
  check('The page brings its catalog and its folder (v239): with no page the helper lists its own tools; connected, the list has the page\'s tool the helper never heard of, and a call to it reaches the page and answers; show_file brings an open tab to the front without changing it, with top: true makes it the top file, and refuses a file that is not open; the helper\'s folder is the page\'s own while it is connected and the given one again after; a change of two edits answers each edit\'s own lines; the page gone, its tool is gone from the list',
    !o.threw && !o.listBefore.includes('page_new_tool') && o.listBefore.includes('show_file') && o.listWith.some(t => t.name === 'page_new_tool' && /A tool of the connected Bench page/.test(t.description)) && o.fwd && o.fwd.doubled === 42
    && o.show && o.show.shown === 'other.spin2' && o.show.top === 'linked.spin2' && o.shownNow[0] === 'other.spin2' && o.shownNow[1] === 'linked.spin2' && o.showTop && o.showTop.top === 'other.spin2' && o.topNow[0] === 'other.spin2' && /not open/.test((o.showBad || {}).error || '')
    && o.folder0 && path.resolve(o.folder0.folder) === path.resolve(path.dirname(DIST.replace(/^file:\/\//, ''))) && /connected Bench page/.test(o.folder0.folderFrom) && o.folder && path.resolve(o.folder.folder) === path.resolve(dir) && /last file you named|Working folder given/.test(o.folder.folderFrom) && path.resolve(o.folderAfter || '') === path.resolve(dir)
    && o.two && o.two.applied && o.two.changes.length === 2 && o.two.changes[0].lines.join() === '1,1' && o.two.changes[1].lines[0] === o.two.changes[1].lines[1] && o.two.changes[1].lines[0] > 2 && !o.listAfter.includes('page_new_tool'),
    { threw: o.threw, before: o.listBefore.length, fwd: o.fwd, show: o.show, shownNow: o.shownNow, showTop: o.showTop, topNow: o.topNow, bad: o.showBad, folder0: o.folder0, folder: o.folder, after: o.folderAfter, two: o.two && o.two.changes, listAfter: o.listAfter.length });
  // a web site's page is not taken: the Origin a browser sets decides (a file, or this computer)
  { const { originOk } = require(path.join(ROOT, 'tools', 'bench-mcp.js'));
    check('Connect to AI (v235): the helper takes a page\'s connection from a file or from this computer and from no web site (the Origin the browser sets)',
      originOk('null') && originOk('file://') && originOk('http://localhost:8000') && originOk('http://127.0.0.1:5500') && !originOk('https://example.com') && !originOk('http://localhost.evil.com') && !originOk('https://claude.ai'), {}); }
  c.stop(); await pg.close(); fs.rmSync(dir, { recursive: true, force: true });

  // ── WebMCP: where the browser has document.modelContext (Chrome with "Experimental Web Platform features"), an agent
  // IN the browser finds the same catalog; a browser of its own here, with the flag on ──
  { let b2 = null; const w = {};
    try { const { chromium } = require('playwright'); const ch2 = process.env.PW_CHANNEL || process.env.PW_OPFS_CHANNEL;   // (PW_OPFS_CHANNEL: see run.js opfsUnit - this page too is served, and Playwright's Chromium dies at it on GitHub's machines)
      b2 = await chromium.launch({ ...(ch2 ? { channel: ch2 } : {}), args: ['--enable-experimental-web-platform-features'] });
      const p2 = await (await b2.newContext()).newPage(); const e2 = []; p2.on('pageerror', e => e2.push(e.message)); await p2.goto(DIST);
      await p2.waitForFunction(() => window.PropellerBench && window.spin2ailink);
      w.has = await p2.evaluate(() => !!(document.modelContext && typeof document.modelContext.registerTool === 'function'));
      if (w.has) { await p2.waitForFunction(() => spin2ailink.webmcp > 0, null, { timeout: 15000 });
        Object.assign(w, await p2.evaluate(async src => { const mc = document.modelContext, T = await mc.getTools(), t = T.find(x => x.name === 'test_program'), g = T.find(x => x.name === 'bench_guide');
          const r = JSON.parse(await mc.executeTool(t, { source: src, clocks: 2000000, expect: [{ pin: 8, freq: 500, tol: 0.05 }] }));
          return { names: T.map(x => x.name), expect: r.expect, guide: String(await mc.executeTool(g, {})).length, ro: (T.find(x => x.name === 'kb_search').annotations || {}).readOnlyHint }; }, BLINK)); }
      w.errs = e2;
    } catch (e) { w.threw = String(e && e.message || e); }
    if (b2) await b2.close();
    check('WebMCP (v235; an experiment of Chrome\'s): where the browser has document.modelContext the page registers the pane\'s twenty-four tools and a guide there, and a tool called through it compiles, runs and measures - where the browser has none, nothing happens' + (w.has === false ? ' (THIS BROWSER HAS NONE: only that was seen)' : ''),
      !w.threw && !(w.errs || []).length && (w.has === false || w.names.length === 25 && w.names.includes('look') && w.names.includes('press') && w.names.includes('arrange') && w.names.includes('addon') && w.names.includes('read_drawing') && w.names.includes('bench_guide') && w.names.includes('live_p2') && w.expect && w.expect.passed === 1 && w.guide > 5000), w); }
  // and with no flag (the page given): nothing registered, no error
  { const pg3 = await ctx.newPage(); const e3 = []; pg3.on('pageerror', e => e3.push(e.message)); await pg3.goto(DIST); await pg3.waitForFunction(() => window.PropellerBench && window.spin2ailink); await new Promise(r => setTimeout(r, 300));
    const st = await pg3.evaluate(() => ({ has: !!document.modelContext, n: spin2ailink.webmcp })); await pg3.close();
    check('WebMCP (v235): the page as a browser without the experiment opens it - no error' + (st.has ? ' (this browser has it by itself: ' + st.n + ' tools)' : ', nothing registered'), !e3.length && (st.has ? st.n > 0 : st.n === 0), { st, e3 }); }
  if (ctx) await require('./send-checks.js')(ctx, DIST, check);      // (v246) bench send: a program from another editor into the open page
};

if (require.main === module) (async () => {
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got, null, 1).slice(0, 4000))); };
  let b = null, ctx = null;
  if (!process.argv.includes('--no-page')) { const { chromium } = require('playwright'); b = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}); ctx = await b.newContext(); }
  await module.exports(ctx, 'file://' + path.join(ROOT, 'dist', 'p2-bench.html'), check);
  console.log(`${n - bad} of ${n}`); if (b) await b.close(); process.exit(bad ? 1 : 0);
})();
