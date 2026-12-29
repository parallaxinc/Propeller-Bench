// (19 Dec 2026, v256-pre8) AN ADD-ON'S WINDOW USES THE APP - Chip's queue of 19 Dec ("ADD-ONS GET MUCH OF THE APP through a fixed
// Bench.* set", each call a promise with a time limit): run control, the debugger, the Terminal, the Scope, the breadboard, the
// chosen folder's files, the editor's notes, the profiler, results, messages between add-ons, the status line. An add-on STATES
// what it uses (uses: [...]) and a call into a part it did not state is refused. src/addonuse.js, src/addonwin.js (the frame's
// Bench; 'addon-app', 'addon-msg'), src/addons.js (USES, usesIn, the check), src/compile.js (folder), src/editor.js (addonNotes).
// Called from run.js; also alone: node tests/addon-use-checks.js
const DRIVER = `// DRIVER - works the app from its window
addon({
  // == WHAT IT IS ==
  about: { name: 'driver', describes: 'works the app from its window', from: 'a test', use: 'a test' },
  // == USES ==
  uses: ['run', 'board', 'debug', 'terminal', 'scope', 'breadboard', 'files', 'editor', 'messages', 'results', 'profile'],
  // == WINDOW ==
  window: \`<div id="o">driver</div><script>window.WHO = 'driver'; Bench.size(240, 60);</script>\`,
});
`;
const LISTENER = `// LISTENER - hears what another add-on sends
addon({
  // == WHAT IT IS ==
  about: { name: 'listener', describes: 'hears what another add-on sends', from: 'a test', use: 'a test' },
  // == USES ==
  uses: ['results'],
  // == WINDOW ==
  window: \`<div id="o">listener</div><script>window.WHO = 'listener'; window.got = []; Bench.onMessage(m => window.got.push(m)); Bench.size(240, 60);</script>\`,
});
`;
const SRC = 'CON _clkfreq = 20_000_000\nVAR long count\nPUB go()\n  debug("hello")\n  repeat\n    count++\n    pinwrite(0, count & 1)\n    bump()\n    waitms(1)\nPRI bump()\n  count += 2\n';
module.exports = async function addonUseChecks(ctx, DIST, check) {
  let srv = null; if (/^file:/.test(DIST)) { const fs = require('fs'), http = require('http'), file = require('url').fileURLToPath(DIST); srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); fs.createReadStream(file).pipe(r); });
    await new Promise(res => srv.listen(0, '127.0.0.1', res)); DIST = 'http://localhost:' + srv.address().port + '/bench.html'; }
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(String(e.message || e)));
  await pg.setViewportSize({ width: 1500, height: 950 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.editor && window.AddonUse && window.spin2assistant, null, { timeout: 30000 });
  const ev = (f, a) => pg.evaluate(f, a), tool = (name, args) => ev(([n, a]) => PropellerBench.tool(n, a), [name, args]);
  const p1 = await tool('addon', { action: 'put', source: DRIVER }), p2 = await tool('addon', { action: 'put', source: LISTENER });
  const bad = async t => ((await tool('addon', { action: 'check', source: t })).problems || []).join(' | ');
  const c0 = await tool('addon', { action: 'check', source: DRIVER });
  const b1 = await bad(DRIVER.replace("'profile']", "'profile', 'settings']")), b2 = await bad(DRIVER.replace("uses: ['run',", "uses: ['r' + 'un',")), b3 = await bad(DRIVER.replace(/  \/\/ == WINDOW ==[\s\S]*?\n\}\);/, '});'));
  check('an add-on states what of the app it uses - uses: [..] - and the check holds it to that: the names are given back, a name that is no part of the app is refused with the list, a list not written plainly is refused (the app reads it without running the add-on), and uses with no window is refused',
    p1.ok && p2.ok && c0.ok && Array.isArray(c0.uses) && c0.uses.length === 11 && /"settings" is not a part of the app/.test(b1) && /write its uses plainly/.test(b2) && /uses but no window/.test(b3), { p1, p2, c0: c0.ok ? c0.uses : c0, b1, b2, b3 });
  await ev(([n, t]) => PropellerBench.open(n, t, { top: true, replace: true }), ['t.spin2', SRC]); await pg.waitForTimeout(300);
  await ev(() => { const box = document.getElementById('bp-debug'); if (box && !box.checked) { box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); } }); await pg.waitForTimeout(200);
  await ev(() => { const h = document.querySelector('#help-win'); if (h) h.hidden = true; document.querySelector('#vp2-addons').click(); }); await pg.waitForTimeout(500);
  const rows = await ev(() => [...document.querySelectorAll('#ao-list .ao-uses')].map(e => ({ text: e.textContent, title: e.title })));
  await ev(() => document.querySelector('#ao-list [data-tool="driver"]').click()); await pg.waitForTimeout(700);
  await ev(() => document.querySelector('#ao-list [data-tool="listener"]').click()); await pg.waitForTimeout(1200);
  const frameOf = async who => { for (const f of pg.frames()) { if (f === pg.mainFrame()) continue; try { if ((await f.evaluate(() => window.WHO)) === who) return f; } catch (e) {} } return null; };
  let D = await frameOf('driver'), L = await frameOf('listener');
  check('the Add-ons window says what each add-on uses, with what each part is; both windows open with no { addon } block (a tool, not a part on the pins)',
    rows.length === 2 && /uses run, board, debug/.test(rows[0].text) && /compiles, starts, pauses/.test(rows[0].title) && /gets nothing else of the app/.test(rows[0].title) && /uses results/.test(rows[1].text) && !!D && !!L, { rows, D: !!D, L: !!L });
  if (!D || !L) { await pg.close(); if (srv) srv.close(); return; }
  // RUN CONTROL, THE TERMINAL, THE DEBUGGER
  const r = await D.evaluate(async () => { const o = {}, wait = ms => new Promise(r => setTimeout(r, ms));
    o.s0 = await Bench.chip.state(); o.c = await Bench.chip.compile(); o.st = await Bench.chip.start(); await wait(900); o.s1 = await Bench.chip.state();
    o.t = await Bench.terminal.read(); o.baud = await Bench.terminal.baud(); o.v1 = await Bench.debug.values(['count']); await wait(300); o.v2 = await Bench.debug.values('count');
    o.p = await Bench.chip.pause(); await wait(400); o.w1 = await Bench.debug.where(); o.step = await Bench.chip.step('into'); o.s2 = await Bench.chip.state();
    o.bp = await Bench.debug.breakpoints([11]); o.run = await Bench.chip.run(); await wait(900); o.w2 = await Bench.debug.where(); o.bp0 = await Bench.debug.breakpoints([]); o.run2 = await Bench.chip.run(); await wait(300); o.s3 = await Bench.chip.state();
    o.nope = await Bench.app('chip', 'explode'); return o; });
  const val = x => x && x.items && x.items[0] && x.items[0].values ? x.items[0].values[0] : null;
  check('run control from an add-on\'s window, not asked about: state (nothing runs), compile (ok), start - then the program runs on the Virtual P2 and state says so; pause, step, run; a call the app does not have is refused with the list',
    r.s0 && r.s0.active === false && r.s0.chip === 'p2' && r.s0.top === 't.spin2' && r.c && r.c.ok === true && r.c.bytes > 0 && r.st && r.st.started === true && r.s1.active && r.s1.running && r.s1.seconds > 0
    && r.s2 && r.s2.running === false && r.s2.stopped && r.s2.stopped.file === 't.spin2' && r.step && r.step.moved === true && r.s3.running === true && /has no chip\.explode/.test(r.nope.error) && !errs.length, { s0: r.s0, c: r.c, st: r.st, s1: r.s1, s2: r.s2, step: r.step, s3: r.s3, nope: r.nope, errs });
  check('the Terminal and the debugger: what the program printed is read ("hello"), the Terminal\'s baud is told; a variable is read by its name and has risen; a breakpoint set from the window stops the program on that line, in the method it is in, with the calls that led there',
    /hello/.test(r.t.text) && r.t.next >= r.t.text.length && r.baud.baud > 0 && typeof val(r.v1) === 'number' && val(r.v2) > val(r.v1) && r.w1 && r.w1.stopped && r.w1.stopped.line > 0
    && JSON.stringify(r.bp.lines) === '[11]' && r.w2 && r.w2.stopped && r.w2.stopped.why === 'breakpoint' && r.w2.stopped.line === 11 && Array.isArray(r.w2.calls) && r.w2.calls.length >= 1 && JSON.stringify(r.bp0.lines) === '[]', { t: r.t.text.slice(0, 80), baud: r.baud, v1: r.v1, v2: r.v2, w1: r.w1, bp: r.bp, w2: r.w2 });
  // THE SCOPE, THE PROFILER, THE BREADBOARD
  const s = await D.evaluate(async () => { const o = {}, wait = ms => new Promise(r => setTimeout(r, ms));
    o.set = await Bench.scope.set({ channels: [0], time_div: 0.001, mode: 'auto' }); await wait(1500); o.rd = await Bench.scope.read({ points: 200 });
    o.on = await Bench.profile.on(); await wait(900); o.pr = await Bench.profile.read(); o.off = await Bench.profile.off(); o.bb = await Bench.breadboard.read(); return o; });
  const ch = s.rd && s.rd.channels && s.rd.channels[0];
  check('the Scope and the profiler: the Scope is set from the window and what it captured comes as samples - P0, its lowest and highest at each point, the window\'s time; the profiler is turned on and its lines with their clocks are read; the breadboard of a program that has none says so',
    s.set && s.set.set === true && ch && ch.what === 'P0' && ch.min.length > 20 && ch.min.length <= 200 && Math.max(...ch.max.filter(x => x !== null)) > 3 && Math.min(...ch.min.filter(x => x !== null)) < 0.3 && s.rd.seconds > 0
    && s.on.on === true && s.pr && s.pr.clocksCounted > 0 && s.pr.lines.some(l => l.file === 't.spin2') && /no breadboard/.test(s.bb.error), { set: s.set && s.set.set, rd: s.rd && { ...s.rd, channels: undefined }, ch: ch && { what: ch.what, n: ch.min.length }, pr: s.pr && { c: s.pr.clocksCounted, n: (s.pr.lines || []).length }, bb: s.bb });
  // THE EDITOR'S NOTES, RESULTS, THE STATUS LINE, MESSAGES
  const e = await D.evaluate(async () => { const o = {};
    o.w = await Bench.editor.where(); o.n1 = await Bench.editor.note({ line: 6, text: 'counts here', kind: 'ok' }); o.n2 = await Bench.editor.note({ file: 't.spin2', line: 11, text: 'and here' }); o.nb = await Bench.editor.note({ line: 999, text: 'x' });
    o.sh = await Bench.editor.show({ line: 9 }); o.w2 = await Bench.editor.where(); o.r1 = await Bench.result('count rises', true, 'from 3 to 9'); o.r2 = await Bench.result('the pin toggles', false, 'stuck low'); o.rl = await Bench.results(true);
    o.say = await Bench.say('all done here', 'ok'); o.m = await Bench.send('listener', { n: 5, list: [1, 2] }); o.m0 = await Bench.send('nobody', 1); return o; });
  const pgSide = await ev(() => ({ notes: AddonUse.notes(), results: AddonUse.results(), status: (document.getElementById('bp-status') || {}).textContent || '', line: editor.sel.head.line + 1 }));
  const heard = await L.evaluate(() => window.got);
  const cl = await D.evaluate(async () => ({ c: await Bench.editor.clear(), rc: await Bench.app('results', 'clear') })), after = await ev(() => ({ notes: AddonUse.notes().length, results: AddonUse.results().length }));
  check('the editor: where the person is (file, line, the open files), a line shown, and notes put beside lines - kept by the app for that file, the text untouched; a line that is not there is refused; clearing takes this add-on\'s notes away',
    e.w.file === 't.spin2' && e.w.files.includes('t.spin2') && /line 6/.test(e.n1.noted) && /line 11/.test(e.n2.noted) && /line 999 is not in/.test(e.nb.error) && e.sh.shown === 't.spin2' && e.w2.line === 9 && pgSide.line === 9
    && pgSide.notes.length === 1 && pgSide.notes[0].notes.length === 2 && pgSide.notes[0].notes[0].kind === 'ok' && pgSide.notes[0].notes[0].by === 'driver' && cl.c.cleared === 2 && after.notes === 0 && (await ev(() => editor.text)) === SRC, { e, pgSide, cl, after });
  check('results, the status line and messages: a pass and a fail are reported and counted (1 passed, 1 failed), listed, and cleared; Bench.say is in the status line under the add-on\'s name; a message reaches the other add-on\'s open window with who sent it, and one to an add-on that is not there says so',
    e.r1.passed === 1 && e.r1.failed === 0 && e.r2.passed === 1 && e.r2.failed === 1 && e.rl.results.length === 2 && e.rl.results[1].pass === false && pgSide.results.length === 2 && cl.rc.cleared === 2 && after.results === 0
    && e.say.said === true && /driver: all done here/.test(pgSide.status) && e.m.delivered === 1 && heard.length === 1 && heard[0].from === 'driver' && heard[0].data.n === 5 && heard[0].data.list[1] === 2 && e.m0.delivered === 0 && /no open window/.test(e.m0.note), { e, status: pgSide.status, heard });
  // WHAT IT DID NOT STATE IS REFUSED
  const no = await L.evaluate(async () => ({ chip: await Bench.chip.state(), files: await Bench.files.list(), send: await Bench.send('driver', 1), ok: await Bench.result('mine', true), say: await Bench.say('hello') }));
  check('a call into a part of the app the add-on did not state is refused, with the line to put in it; what it did state works, and the status line needs no stating',
    /does not state that it uses "run"/.test(no.chip.error) && /uses: \['results', 'run'\]/.test(no.chip.error) && /uses "files"/.test(no.files.error) && /uses "messages"/.test(no.send.error) && no.ok.passed === 1 && no.say.said === true, { no });
  // THE CHOSEN FOLDER'S FILES
  const f0 = await D.evaluate(() => Bench.files.list());
  const op = await ev(async () => { let root = null; try { root = await navigator.storage.getDirectory(); } catch (e) { return { opfs: false, why: String(e) }; }
    try { await root.removeEntry('useproj', { recursive: true }); } catch (e) {} const d = await root.getDirectoryHandle('useproj', { create: true });
    for (const [n, t] of [['data.txt', 'one\ntwo\n'], ['keep.spin2', 'PUB go()\n'], ['blob.bin', '\x01\x02\x03']]) { const h = await d.getFileHandle(n, { create: true }), w = await h.createWritable(); await w.write(t); await w.close(); }
    window.showDirectoryPicker = async () => d; try { indexedDB.deleteDatabase('spin2-places'); } catch (e) {} return { opfs: true, can: spin2build.canFolder }; });
  if (!op.opfs || !op.can) { check('the chosen folder\'s files: the browser\'s private file system and a folder picker are there to test with', false, op); }
  else {
    await ev(() => document.getElementById('bp-folder').click()); await pg.waitForTimeout(1200);
    const f = await D.evaluate(async () => { const o = {};
      o.list = await Bench.files.list(); o.rd = await Bench.files.read('data.txt'); o.bin = await Bench.files.read('blob.bin'); o.bin = o.bin.bytes ? { n: o.bin.bytes.length, b: Array.from(o.bin.bytes) } : o.bin; o.none = await Bench.files.read('nosuch.txt');
      o.wr = await Bench.files.write({ name: 'out.txt', text: 'made by an add-on' }); o.back = await Bench.files.read('out.txt'); o.wr2 = await Bench.files.write({ name: 'sub/log.bin', bytes: new Uint8Array([9, 8, 7]) }); o.back2 = await Bench.files.read({ name: 'sub/log.bin' }); o.back2 = o.back2.bytes ? Array.from(o.back2.bytes) : o.back2;
      o.st = await Bench.files.stat('out.txt'); o.src = await Bench.files.write({ name: 'keep.spin2', text: 'gone' }); o.up = await Bench.files.write({ name: '../escape.txt', text: 'x' }); o.abs = await Bench.files.read('C:/Windows/win.ini'); o.newsrc = await Bench.files.write({ name: 'fresh.spin2', text: 'PUB go()\n' }); return o; });
    const kept = await ev(async () => { const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('useproj'); const t = async n => { try { return await (await (await d.getFileHandle(n)).getFile()).text(); } catch (e) { return null; } }; return { keep: await t('keep.spin2'), out: await t('out.txt') }; });
    check('the chosen folder\'s files, and nothing outside it: with no folder chosen the add-on is told to have one chosen; then its files are listed, a text file is read as text and another as bytes, a file is written and read back (in a folder under it too) and the status line says so; a source file that is there is NOT written over, nor is anything outside the folder reached',
      /no folder is chosen/.test(f0.error) && f.list.folder === 'useproj' && f.list.files.some(x => x.name === 'data.txt' && x.size === 8) && f.rd.text === 'one\ntwo\n' && f.bin.n === 3 && f.bin.b[2] === 3 && /not in the folder/.test(f.none.error)
      && f.wr.written === 'out.txt' && f.wr.made === true && f.back.text === 'made by an add-on' && f.wr2.written === 'sub/log.bin' && JSON.stringify(f.back2) === '[9,8,7]' && f.st.size === 17 && /does not write over source by itself/.test(f.src.error) && kept.keep === 'PUB go()\n' && kept.out === 'made by an add-on'
      && /not a file name in the chosen folder/.test(f.up.error) && /not a file name in the chosen folder/.test(f.abs.error) && f.newsrc.written === 'fresh.spin2' && !errs.length, { f0, f, kept, errs });
  }
  // (v256-pre9; RossH's build hook) A FILE OF THE FOLDER WATCHED, AND A BINARY RUN
  if (op.opfs && op.can) {
    const bin = await ev(async () => { const b = spin2build.last && spin2build.last.binary; if (!b) return 0; const d = await (await navigator.storage.getDirectory()).getDirectoryHandle('useproj'), h = await d.getFileHandle('prog.bin', { create: true }), w = await h.createWritable(); await w.write(b); await w.close(); return b.length; });
    const w = await D.evaluate(async () => { const o = { seen: [] }, wait = ms => new Promise(r => setTimeout(r, ms));
      const off = Bench.files.watch(['out.txt', 'prog.bin'], x => o.seen.push(x), 300); await wait(900); o.quiet = o.seen.length; await wait(1100); await Bench.files.write({ name: 'out.txt', text: 'made again, and longer' }); await wait(1300); o.n1 = o.seen.length; off();
      await Bench.files.write({ name: 'out.txt', text: 'a third time' }); await wait(900); o.n2 = o.seen.length;
      await Bench.chip.stop(); o.ld = await Bench.chip.load({ file: 'prog.bin' }); await wait(700); o.s = await Bench.chip.state(); o.none = await Bench.chip.load({ file: 'nosuch.bin' });
      o.ld2 = await Bench.chip.load({ bytes: (await Bench.files.read({ name: 'prog.bin', bytes: true })).bytes, name: 'given.bin' }); await wait(500); o.s2 = await Bench.chip.state(); return o; });
    check('a build hook (pre9): Bench.files.watch tells the window when a file of the folder changes - nothing while it stays, once when it is written again, nothing after the watch is stopped - and Bench.chip.load runs a BINARY on the Virtual chip, from a file of the folder or from bytes the window has',
      bin > 0 && w.quiet === 0 && w.n1 === 1 && w.seen[0].name === 'out.txt' && w.seen[0].size === 22 && w.seen[0].first === false && w.n2 === 1 && w.ld.loaded === 'prog.bin' && w.ld.bytes === bin && w.ld.started === true && w.ld.chip === 'p2' && w.s.active && w.s.seconds > 0
      && /nosuch\.bin is not in the folder/.test(w.none.error) && w.ld2.loaded === 'given.bin' && w.ld2.started === true && w.s2.active && !errs.length, { bin, w, errs });
  }
  // THE REAL BOARD: not asked; with no port there is nothing to load into
  const bd = await D.evaluate(async () => ({ st: await Bench.board.state(), ld: await Bench.board.load({ to: 'eeprom' }) }));
  const asking = await ev(() => { const q = document.querySelector('#ai-ask, .ai-ask, #board-ask'); return !!(q && !q.hidden && q.offsetParent !== null); });
  const stop = await D.evaluate(async () => ({ stop: await Bench.chip.stop(), s: await Bench.chip.state() }));
  check('the real board from an add-on\'s window: its state is told, and a load with no port chosen says so - the person is not asked whether the add-on may use the board (his rule); stop ends the Virtual run',
    bd.st && typeof bd.st === 'object' && !bd.st.error && bd.ld && typeof bd.ld.error === 'string' && !/asking the person|Not now/.test(bd.ld.error) && !asking && stop.stop.stopped === true && stop.s.active === false && !errs.length, { bd, asking, stop, errs });
  await pg.close(); if (srv) srv.close();
};
if (require.main === module) (async () => { const { chromium } = require('playwright'), path = require('path'); const b = await chromium.launch(), ctx = await b.newContext(); let bad = 0;
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, got) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2600))); });
  await b.close(); process.exit(bad ? 1 : 0); })();
