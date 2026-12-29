// (v255-pre2) AN ADD-ON'S MEMORY PART: memory: { } / memory: { anywhere: true } - its window reads and writes the running
// program's variables (by name) and, with anywhere, any location: Bench.read / Bench.write / Bench.watch, done by the
// app (src/addonmem.js) the way the Values mode does - a Virtual P2 or P1 through the simulator, the real P1 through its
// debugger while the program runs (here: the simulated chip on the wire, as tests/p1-sreg-checks.js).
// Chip, 17 Dec 2026: "new types of add-ons which work through the P1 debugger to peek and poke variables"; "variable
// names as well as hard locations"; "it would be necessary to be able to look anywhere and poke anywhere"; "Go".
// Called from run.js; also alone: node tests/addon-memory-checks.js
const path = require('path'), fs = require('fs');
const AO = f => fs.readFileSync(path.join(__dirname, 'addons', f), 'utf8');
const BODY = (sp2) => `VAR long speed, tbl[8]
    word w
    byte flag, name[6]
DAT
gain  long 5
limit word 100, 200
PUB go${sp2 ? '()' : ''} | i
  speed := 1234
  w := 77
  flag := 3
  repeat
    i++
    speed += gain
    tbl[i & 7] := i
    ${sp2 ? 'waitms(1)' : 'waitcnt(clkfreq / 1000 + cnt)'}
`;
const P2SRC = 'CON _clkfreq = 20_000_000\n' + BODY(true), P1SRC = 'CON _clkmode = xtal1 + pll16x\n    _xinfreq = 5_000_000\n' + BODY(false);
// an add-on that reaches variables BY NAME ONLY: its window shows gain, tries a hard location, and has a button that writes gain
const KNOB = `// GAINKNOB - shows the program's gain and sets it (a memory part, names only).
addon({
  // == WHAT IT IS ==
  about: { name: 'gainknob', describes: 'Shows and sets the running program\\'s gain', use: 'Open it while a program with a DAT or VAR called gain runs.' },
  // == MEMORY ==
  memory: { },
  // == WINDOW ==
  window: \`<div id="o">-</div><button id="b">set</button><script>
    function show() { Bench.read(['gain', '$10']).then(function (r) { document.getElementById('o').textContent = JSON.stringify(r); }); }
    document.getElementById('b').addEventListener('click', function () { Bench.write([{ name: 'gain', value: 9 }]).then(function (r) { document.title = JSON.stringify(r); show(); }); });
    show(); Bench.size(300, 120);
  </script>\`,
});
`;
// ... and one with no memory part at all, whose window asks all the same
const NOMEM = KNOB.replace(/gainknob/g, 'nomem').replace('GAINKNOB', 'NOMEM').replace("  // == MEMORY ==\n  memory: { },\n", "  // == EDITOR ==\n  editor: { commands: [{ name: 'x', says: 'nothing' }], run: function () { return { say: 'x' }; } },\n");
module.exports = async function addonMemoryChecks(ctx, DIST, check) {
  const MEM = AO('memory.addon.txt');
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(String(e.message || e)));
  await pg.setViewportSize({ width: 1500, height: 950 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.editor && window.AddonMem, null, { timeout: 30000 });
  const ev = (f, a) => pg.evaluate(f, a), tool = (name, args) => ev(([n, a]) => PropellerBench.tool(n, a), [name, args]);
  const V = it => it && (it.error ? 'ERR ' + it.error : `${it.size}x${it.count}@${it.addr}=${it.values.join(',')}`);

  // ── the declaration ──
  const c1 = await tool('addon', { action: 'check', source: MEM }), c2 = await tool('addon', { action: 'check', source: KNOB });
  const bad = async t => ((await tool('addon', { action: 'check', source: t })).problems || []).join(' | ');
  const b1 = await bad(KNOB.replace('memory: { },', 'memory: true,')), b2 = await bad(KNOB.replace('memory: { },', 'memory: { anywhere: [true][0] },')), b3 = await bad(KNOB.replace(/  \/\/ == WINDOW ==[\s\S]*<\/script>`,\n/, ''));
  const p1 = await tool('addon', { action: 'put', source: MEM }), p2 = await tool('addon', { action: 'put', source: KNOB }), p3 = await tool('addon', { action: 'put', source: NOMEM }), ls = await tool('addon', { action: 'list' });
  check('an add-on\'s MEMORY PART is declared in its text (v255-pre2): the memory add-on (memory: { anywhere: true }) and a names-only one (memory: { }) pass the check with no problems, are kept, and the addon tool\'s list says what each reaches; a declaration that is not an object, one the text does not show plainly (anywhere worked out by code: the app reads it without running the add-on), and a memory part with no window (the window is what asks) are each refused with the reason',
    c1.ok && !c1.problems.length && c2.ok && !c2.problems.length && p1.kept && p1.has.memory === true && p2.kept && p3.kept
    && /any location/.test((ls.yours.find(e => e.name === 'memory') || {}).memory || '') && /variables, by name$/.test((ls.yours.find(e => e.name === 'gainknob') || {}).memory || '') && (ls.yours.find(e => e.name === 'nomem') || {}).memory === undefined
    && /memory must be \{ \}/.test(b1) && /write its memory part plainly/.test(b2) && /memory part but no window/.test(b3), { c1: c1.problems, w1: c1.warnings, c2: c2.problems, p1: p1.has, ls: ls.yours, b1, b2, b3 });

  // ── nothing runs: said, not thrown ──
  const idle = await ev(() => AddonMem.read(['speed'], { anywhere: true }));

  // ── a Virtual P2, then a Virtual P1: the same asks, the same answers ──
  const R = {};
  for (const [n, t] of [['a.spin2', P2SRC], ['a.spin', P1SRC]]) {
    await ev(([n, t]) => PropellerBench.open(n, t, { top: true, replace: true }), [n, t]); await pg.waitForTimeout(400);
    await tool('live_p2', { action: 'start' }); await pg.waitForTimeout(1200);
    R[n] = await ev(async () => { const o = {};
      o.r1 = await AddonMem.read(['speed', 'tbl', 'tbl[3]', 'tbl+8', 'w', 'flag', 'name', 'gain', { name: 'limit', count: 2 }, '$10', 'nosuch', { addr: 0x10, size: 4, count: 2 }, { name: 'tbl', size: 1, count: 3 }, 'i'], { anywhere: true });
      o.r2 = await AddonMem.read(['speed', '$10', { addr: 16 }], { anywhere: false });
      o.far = await AddonMem.read([{ addr: 0x7FFE, size: 4 }, { addr: 0xFFFFF0, size: 1 }], { anywhere: true });
      o.w = await AddonMem.write([{ name: 'gain', value: 100 }, { name: 'w', value: '$1234' }, { name: 'name', values: [65, 66, 67] }, { name: 'flag', values: [1, 2] }, { addr: 0x7000, size: 4, value: -2 }, { name: 'tbl', index: 7, value: 7 }, { name: 'gain' }], { anywhere: true, name: 'memory' });
      o.wn = await AddonMem.write([{ addr: 0x7000, value: 1 }], { anywhere: false });
      await new Promise(r => setTimeout(r, 300));
      o.r3 = await AddonMem.read(['gain', 'w', 'name', { addr: 0x7000, size: 4 }, 'speed'], { anywhere: true }); await new Promise(r => setTimeout(r, 400));
      o.r4 = await AddonMem.read(['speed'], { anywhere: true }); return o; });
    await tool('live_p2', { action: 'stop' }); await pg.waitForTimeout(200);
  }
  for (const [n, chip, lim] of [['a.spin2', 'virtual p2', false], ['a.spin', 'virtual p1', true]]) {
    const o = R[n], i = o.r1.items, a = i[1] && i[1].addr, sp = i[0].values && i[0].values[0];
    check(`on the ${chip === 'virtual p2' ? 'Virtual P2' : 'Virtual P1'}: one read answers every item in order - a VAR long, a whole array (8 longs), one element (tbl[3]: 12 bytes on), a place by bytes (tbl+8), a word, a byte, a byte array, a DAT long, a DAT word with a count, a hard location as a byte and as two longs, a long read as bytes - each with its address, size, count and values; a name the program has not and a method's local are answered with the reason, the others not disturbed; with a names-only reach a hard location is refused and the name still read`,
      o.r1.chip === chip && o.r1.running === true && i.length === 14 && i[0].size === 4 && i[0].count === 1 && sp > 1234 && i[1].size === 4 && i[1].count === 8 && i[1].values.length === 8 && i[2].addr === a + 12 && i[2].count === 1 && i[3].addr === a + 8 && i[4].size === 2 && i[4].values[0] === 77
      && i[5].size === 1 && i[5].values[0] === 3 && i[6].size === 1 && i[6].count === 6 && i[7].size === 4 && i[7].values[0] === 5 && V(i[8]).endsWith('=100,200') && i[8].size === 2 && i[9].addr === 16 && i[9].size === 1 && /has no VAR or DAT name nosuch/.test(i[10].error) && i[11].size === 4 && i[11].count === 2
      && i[12].addr === a && i[12].size === 1 && i[12].count === 3 && /has no VAR or DAT name i \(a method's local/.test(i[13].error)
      && o.r2.items[0].values && /a hard location \(\$0010\) needs  memory: \{ anywhere: true \}/.test(o.r2.items[1].error) && /needs  memory: \{ anywhere: true \}/.test(o.r2.items[2].error), { r1: o.r1.items.map(V), r2: o.r2.items.map(V) });
    const w = o.w.items, r3 = o.r3.items;
    check(`... and writes: gain 5 -> 100 (the program then adds 100 a pass: speed climbs twenty times as fast), a word from "$1234", three bytes into a byte array, a long at a hard location (-2 is read back -2), one element by its index - while two values into a one-byte variable are refused ("to write past a variable, say where"), an item with no value is refused, and a hard location with a names-only reach is refused. ${lim ? 'A place past $7FFF is outside the P1\'s RAM: refused, not wrapped round' : 'A place outside the chip\'s memory is refused'}`,
      w[0].written && w[1].written && w[2].written && w[2].count === 3 && /2 values do not fit in flag \(1 of 1 byte\)/.test(w[3].error) && w[4].written && w[5].written && /nothing to write/.test(w[6].error) && /needs  memory: \{ anywhere: true \}/.test(o.wn.items[0].error)
      && r3[0].values[0] === 100 && r3[1].values[0] === 0x1234 && r3[2].values.slice(0, 4).join() === '65,66,67,0' && r3[3].values[0] === -2 && o.r4.items[0].values[0] - r3[4].values[0] > 100 * 100
      && /outside this chip's memory/.test(o.far.items[1].error) && (lim ? /\$0000\.\.\$7FFF: the P1's RAM/.test(o.far.items[0].error) : !!o.far.items[0].values), { w: o.w.items, wn: o.wn.items, r3: r3.map(V), d: o.r4.items[0].values[0] - r3[4].values[0], far: o.far.items.map(V) });
  }
  check('with no program running a read answers that - chip null, no items, and what to do - it does not throw', idle.chip === null && idle.items.length === 0 && /No program is running/.test(idle.error) && !errs.length, { idle, errs });

  // ── the Add-ons window says what each reaches; the memory add-on's window ──
  await ev(([n, t]) => PropellerBench.open(n, t, { top: true, replace: true }), ['a.spin2', P2SRC]); await pg.waitForTimeout(300);
  await tool('live_p2', { action: 'start' }); await pg.waitForTimeout(700);
  await ev(() => { const h = document.querySelector('#help-win'); if (h) h.hidden = true; document.querySelector('#vp2-addons').click(); }); await pg.waitForTimeout(500);
  const rowsL = await ev(() => [...document.querySelectorAll('#ao-list .ao-row')].map(r => ({ name: (r.querySelector('b') || {}).textContent, mem: (r.querySelector('.ao-mem') || {}).textContent || '', tip: (r.querySelector('.ao-mem') || {}).title || '', open: !!r.querySelector('[data-tool]') })));
  await ev(() => document.querySelector('#ao-list [data-tool="memory"]').click()); await pg.waitForTimeout(1200);
  const frameOf = async () => { const fs = pg.frames().filter(f => f !== pg.mainFrame()); return fs[fs.length - 1]; };
  let f = await frameOf();
  for (const n of ['speed', 'tbl', 'gain', 'limit', '$1890', 'nosuch']) { await f.fill('#add', n); await f.press('#add', 'Enter'); await pg.waitForTimeout(120); }
  await f.fill('#at', 'tbl'); await f.press('#at', 'Enter'); await pg.waitForTimeout(900);
  const win = await ev(() => { const w = [...document.querySelectorAll('.ao-win')].find(x => !x.hidden && x.id !== 'ao-list' && /memory/.test(x.querySelector('.mon-title, .ao-name, b') ? x.textContent : '')); const q = s => w && w.querySelector(s); return w && { state: (q('.ao-state') || {}).textContent, foot: (q('.ao-foot') || {}).textContent, pins: (q('.ao-pins') || {}).textContent || '', ed: w.classList.contains('ao-ed') }; });
  const look = () => f.evaluate(() => ({ st: document.getElementById('st').textContent, rows: [...document.querySelectorAll('#watch tr')].map(r => r.innerText.replace(/\s+/g, ' ').trim()), dump: [...document.querySelectorAll('#dump tr')].length, dn: document.getElementById('dn').textContent, first: (document.querySelector('#dump tr') || {}).innerText }));
  const w1 = await look();
  // click gain's value, type 50, Enter: the program's gain is 50
  await f.click('#watch tr:nth-child(3) .v'); await pg.waitForTimeout(150); await f.fill('#watch input.ed', '50'); await f.press('#watch input.ed', 'Enter'); await pg.waitForTimeout(900);
  const w2 = await look(), g2 = await ev(() => AddonMem.read(['gain'], { anywhere: false }));
  // a byte of the dump: the first byte of tbl[0] set to $FF
  await f.selectOption('#sz', '4'); await pg.waitForTimeout(600); const d4 = await f.evaluate(() => [...document.querySelectorAll('#dump tr:first-child .v')].length);
  check('the Add-ons window says what each add-on reaches - "reads and writes any memory" beside the memory add-on, "reads and writes the program\'s variables" beside a names-only one, nothing beside one with no memory part - and Open shows the memory add-on\'s window with no block in the program: its state reads "memory" (not "setup": there is nothing to set up), its foot says what it reaches and on which chips, and it is not put away with the Virtual side. Names and a location typed into WATCH are rows with address, size and live values (a name the program has not: its reason, in its row); the DUMP goes to a name (tbl: 8 rows of 16 bytes from its address, as longs four to a row); a click on gain\'s value, 50, Enter writes it - the row and the program have 50',
    (rowsL.find(r => r.name === 'memory') || {}).mem === 'reads and writes any memory' && /ANY location/.test(rowsL.find(r => r.name === 'memory').tip) && (rowsL.find(r => r.name === 'gainknob') || {}).mem === 'reads and writes the program\'s variables' && (rowsL.find(r => r.name === 'nomem') || {}).mem === ''
    && win && win.state === 'memory' && /^reads and writes any memory · of the program that runs: on a Virtual chip, or on the real P1 under its debugger$/.test(win.foot) && win.ed && !/not in this program yet/.test(win.pins)
    && /^virtual p2 · running/.test(w1.st) && w1.rows.length === 6 && /^speed \$[0-9A-F]{4} long -?\d+ \$[0-9A-F]{8} ×$/.test(w1.rows[0]) && /^tbl \$[0-9A-F]{4} long\[8\] (\d+ ){8}×$/.test(w1.rows[1]) && /^gain \$[0-9A-F]{4} long 5 \$00000005 ×$/.test(w1.rows[2]) && /^limit \$[0-9A-F]{4} word\[2\] 100 200 ×$/.test(w1.rows[3])
    && /^\$1890 \$1890 byte \d+ \$[0-9A-F]{2} ×$/.test(w1.rows[4]) && /^nosuch a\.spin2 has no VAR or DAT name nosuch/.test(w1.rows[5]) && w1.dump === 8 && /^\$[0-9A-F]{4}\.\.\$[0-9A-F]{4}$/.test(w1.dn) && /^gain \$[0-9A-F]{4} long 50 \$00000032 ×$/.test(w2.rows[2]) && g2.items[0].values[0] === 50 && d4 === 4 && !errs.length,
    { rowsL, win, w1, w2: w2.rows[2], g2: g2.items, d4, errs });
  // the names-only add-on's own window, and one with no memory part
  await ev(() => document.querySelector('#ao-list [data-tool="gainknob"]').click()); await pg.waitForTimeout(900); f = await frameOf();
  const k1 = JSON.parse(await f.evaluate(() => document.getElementById('o').textContent)); await f.click('#b'); await pg.waitForTimeout(700);
  const k2 = JSON.parse(await f.evaluate(() => document.getElementById('o').textContent)), kw = JSON.parse(await f.evaluate(() => document.title));
  await ev(() => document.querySelector('#ao-list [data-tool="nomem"]').click()); await pg.waitForTimeout(900); f = await frameOf();
  const n1 = JSON.parse(await f.evaluate(() => document.getElementById('o').textContent));
  check('from an add-on\'s own window: the names-only one reads gain (50) and is refused the hard location it also asks for, and its button\'s Bench.write sets gain to 9; an add-on with NO memory part that asks all the same is told so ("this add-on has no memory part: put  memory: { }  in it") - what an add-on reaches is what its text declares',
    k1.chip === 'virtual p2' && k1.items[0].values[0] === 50 && /needs  memory: \{ anywhere: true \}/.test(k1.items[1].error) && kw.items[0].written === true && k2.items[0].values[0] === 9 && /this add-on has no memory part/.test(n1.error) && !n1.items.length, { k1, k2, kw, n1 });
  await tool('live_p2', { action: 'stop' }); await pg.waitForTimeout(200);

  // ── with a block: the watch list is the block's own lines and comes with the program (both demo programs) ──
  for (const file of ['memory_demo.spin2', 'memory_demo.spin']) {
    await ev(() => { for (const w of document.querySelectorAll('.ao-win .x')) w.click(); }); await pg.waitForTimeout(150);
    await ev(([n, t]) => PropellerBench.open(n, t, { top: true, replace: true }), [file, AO(file)]); await pg.waitForTimeout(400);
    const st = await tool('live_p2', { action: 'start' }); await pg.waitForTimeout(1500);
    await tool('addon', { action: 'window', name: 'M1' }); await pg.waitForTimeout(1300); f = await frameOf();
    const d = await f.evaluate(() => ({ st: document.getElementById('st').textContent, rows: [...document.querySelectorAll('#watch tr')].map(r => r.innerText.replace(/\s+/g, ' ').trim()) }));
    check(`the release's ${file} (an { addon memory M1 } block whose own lines are speed, gain, blink, tbl, name) runs on the Virtual ${/2$/.test(file) ? 'P2' : 'P1'} and its window has those five rows, live - the watch list travels with the program`,
      st && st.started && new RegExp('^virtual p' + (/2$/.test(file) ? '2' : '1') + ' · running').test(d.st) && d.rows.length === 5 && /^speed \$[0-9A-F]{4} long \d+ /.test(d.rows[0]) && /^gain \$[0-9A-F]{4} long 5 /.test(d.rows[1]) && /^blink \$[0-9A-F]{4} long 1 /.test(d.rows[2]) && /^tbl \$[0-9A-F]{4} long\[8\] /.test(d.rows[3]) && /^name \$[0-9A-F]{4} byte\[8\] 80 (50|49) 32 100 101 109 111 0 ×$/.test(d.rows[4]) && !errs.length, { st, d, errs });
    await tool('live_p2', { action: 'stop' }); await pg.waitForTimeout(200);
  }
  await pg.close();

  // ── THE REAL P1, through its debugger, while the program runs (the simulated chip on the wire) ──
  const page = await ctx.newPage(); const errs2 = []; page.on('pageerror', e => errs2.push(e.message));
  await page.setViewportSize({ width: 1400, height: 1000 });
  await page.addInitScript({ path: path.join(__dirname, 'fake-p2.js') });
  await page.addInitScript({ path: path.join(__dirname, 'lib', 'p1chip.js') });
  await page.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); } catch {} window.__p1dbgTimeout = 1500; });
  await page.goto(DIST); await page.waitForFunction(() => window.editor && window.spin2download && window.spin2project && window.spin2p1dbg && window.AddonMem);
  const ev2 = (fn, arg, ms = 120000) => Promise.race([page.evaluate(fn, arg), new Promise(r => setTimeout(() => r({ timedOut: true }), ms))]);
  await ev2(() => {
    const src = id => document.getElementById(id).textContent;
    const mk = new Function(src('p1rom-src') + '\n' + src('p1sim-src') + '\nreturn { P1, rom: Uint8Array.from(atob(P1_ROM_B64), c => c.charCodeAt(0)) };')();
    Object.assign(__fakeP2, { chip: 'p1', p1Run: (ram, push) => {
      const chip = P1Chip(mk.P1, mk.rom, ram, { baud: 115200 }); let on = true; window.__chip = chip;
      const tick = () => { if (!on) return; const t = performance.now(), acc = []; while (performance.now() - t < 12) acc.push(...chip.run(100000)); if (acc.length) push(new Uint8Array(acc)); setTimeout(tick, 0); }; tick();
      return { write: b => chip.write(b), stop: () => { on = false; } };
    } });
  });
  const REAL = P1SRC.replace('    waitcnt(clkfreq / 1000 + cnt)\n', '');
  await ev2(src => spin2project.openFile({ name: 'mem.spin' }, new TextEncoder().encode(src), { asTop: true }), REAL); await page.waitForTimeout(300);
  await ev2(() => { spin2p1dbg.start(); });
  await page.waitForFunction(() => spin2p1dbg.active && spin2p1dbg.session && spin2p1dbg.session.running, null, { timeout: 90000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const rr = await ev2(async () => { const o = { active: spin2p1dbg.active, running: !!(spin2p1dbg.session && spin2p1dbg.session.running) };
    o.r1 = await AddonMem.read(['speed', 'tbl', 'w', 'flag', 'gain', { name: 'limit', count: 2 }, { addr: 0x10, size: 4 }, 'nosuch'], { anywhere: true });
    o.names = await AddonMem.read(['gain', '$10'], { anywhere: false });
    o.area = spin2p1dbg.values.area();
    o.w = await AddonMem.write([{ name: 'gain', value: 100 }, { name: 'w', value: 0x1234 }, { name: 'name', values: [65, 66, 67] }], { anywhere: true, name: 'memory' });
    await new Promise(r => setTimeout(r, 400));
    o.r2 = await AddonMem.read(['gain', 'w', 'name', 'speed'], { anywhere: true }); await new Promise(r => setTimeout(r, 500));
    o.r3 = await AddonMem.read(['speed'], { anywhere: true });
    // a write into the debugger's own area: a byte of the wrapper's VAR that the kernel does not use is written back as it is
    const a = o.area.length > 1 ? o.area[1][1] - 1 : -1, was = (await AddonMem.read([{ addr: a }], { anywhere: true })).items[0];
    o.dw = await AddonMem.write([{ addr: a, value: was.values ? was.values[0] : 0 }], { anywhere: true, name: 'memory' });
    o.status = document.getElementById('bp-status') ? document.getElementById('bp-status').textContent : ''; o.say = (document.querySelector('#status, .status-line, #build-status') || {}).textContent || '';
    await new Promise(r => setTimeout(r, 300));
    o.r4 = await AddonMem.read(['speed'], { anywhere: true }); o.still = !!(spin2p1dbg.session && spin2p1dbg.session.running);
    // (v255-pre4) a long stretch in one read: 8,192 bytes from $0000 (the old limit was 4,096), all of it, right (the clock rate's long at 0, the program's own bytes after)
    { const t0 = performance.now(), b = await AddonMem.read([{ addr: 0, size: 1, count: 8192 }, 'gain'], { anywhere: true }), v = (b.items && b.items[0].values) || [], img = window.__chip && window.__chip.ram ? window.__chip.ram : null;
      o.big = { n: v.length, err: b.error || (b.items && b.items[0].error) || null, clk: (v[0] | v[1] << 8 | v[2] << 16 | v[3] << 24) >>> 0, gain: b.items && b.items[1] && b.items[1].values && b.items[1].values[0], ms: Math.round(performance.now() - t0) }; }
    o.r5 = await AddonMem.read(['speed'], { anywhere: true }); o.still2 = !!(spin2p1dbg.session && spin2p1dbg.session.running); return o; });
  const q = rr.r1 ? rr.r1.items : [];
  check('a long stretch of the real P1\'s memory in one read while the program runs (v255-pre4: 65,536 bytes a read at most; 4,096 before): 8,192 bytes from $0000 come whole - the clock rate\'s long first, 80,000,000 - with a variable beside them, and the program runs on',
    rr.big && rr.big.n === 8192 && !rr.big.err && rr.big.clk === 80000000 && rr.big.gain === 100 && rr.still2 && rr.r5.items[0].values[0] > rr.r4.items[0].values[0], { big: rr.big, still2: rr.still2, r5: rr.r5 && rr.r5.items.map(V) });
  check('ON THE REAL P1, THROUGH ITS DEBUGGER, WHILE THE PROGRAM RUNS (the simulated chip on the wire; no breakpoint, no stop): the same asks are answered - chip "real p1", running - a VAR long that is counting, an array, a word (77), a byte (3), a DAT long (5), a DAT word pair, a hard location, and the reason for a name the program has not; a names-only reach reads gain and is refused the location. Writes go through the kernel: gain 100 (speed then climbs twenty times as fast), a word, three bytes of an array - read back as written',
    rr.active && rr.running && rr.r1.chip === 'real p1' && rr.r1.running === true && q.length === 8 && q[0].size === 4 && q[0].values[0] > 1234 && q[1].count === 8 && q[2].values[0] === 77 && q[3].values[0] === 3 && q[4].values[0] === 5 && V(q[5]).endsWith('=100,200') && q[6].addr === 16 && q[6].size === 4 && /has no VAR or DAT name nosuch/.test(q[7].error)
    && rr.names.items[0].values[0] === 5 && /needs  memory: \{ anywhere: true \}/.test(rr.names.items[1].error) && rr.w.items.every(x => x.written && !x.debugger) && rr.r2.items[0].values[0] === 100 && rr.r2.items[1].values[0] === 0x1234 && rr.r2.items[2].values.slice(0, 3).join() === '65,66,67'
    && rr.r3.items[0].values[0] > rr.r2.items[3].values[0] && !errs2.length, { r1: q.map(V), names: rr.names && rr.names.items.map(V), w: rr.w, r2: rr.r2 && rr.r2.items.map(V), r3: rr.r3 && rr.r3.items.map(V), errs2, t: rr.timedOut });
  check('NO ADDRESS IS FENCED OFF (Chip: "look anywhere and poke anywhere"): a write into the real P1 debugger\'s own area - its wrapper\'s code and tables, its VAR, the kernel\'s parameters (three stretches of hub memory, none of them the program\'s) - GOES OUT and IS SAID: the item is written, marked debugger with a note, and the app\'s status line names the add-on and the place; the session goes on answering',
    rr.area && rr.area.length === 3 && rr.area.every(([a, b]) => b > a && !(q[0].addr >= a && q[0].addr < b) && !(q[4].addr >= a && q[4].addr < b)) && rr.dw.items[0].written === true && rr.dw.items[0].debugger === true && /debugger's own area/.test(rr.dw.items[0].note)
    && /memory wrote \$[0-9A-F]{4}: that is the debugger's own area on the real P1/.test(rr.status + ' ' + rr.say) && rr.still && rr.r4.items[0].values[0] > rr.r3.items[0].values[0], { area: rr.area, dw: rr.dw, status: rr.status, say: rr.say, still: rr.still, r4: rr.r4 && rr.r4.items.map(V) });
  await ev2(() => { try { spin2p1dbg.end(); } catch (e) {} });

  // ── (v255-pre3) NO RATE OF ASKING HOLDS THE PROGRAM'S TEXT BACK; LOOKUPS SIDE BY SIDE DO NOT READ EMPTY MEMORY ──
  // Chip's report from the DOCO controller, 17 Dec 2026 (Bench_P1_kernel_issue.md): an add-on's window calling Bench.write
  // back to back; after a few minutes the program's main cog stood in its serial object's str, no text, the main loop
  // stopped with it; and a live read of other names beside that traffic gave 0 for some of them.
  const TALK = `CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
OBJ
  ser : "FullDuplexSerial"
VAR
  long knob, beats
PUB main
  ser.start(31, 30, 0, 115200)
  repeat
    beats++
    ser.str(string("beat "))
    ser.dec(beats)
    ser.tx(13)
    waitcnt(clkfreq / 200 + cnt)
`;
  await ev2(() => spin2project.closeAll && spin2project.closeAll());
  await ev2(([a, b]) => { spin2build.addFile('FullDuplexSerial.spin', new TextEncoder().encode(b)); spin2project.openFile({ name: 'talk.spin' }, new TextEncoder().encode(a), { asTop: true }); }, [TALK, fs.readFileSync(path.join(__dirname, 'p1', 'FullDuplexSerial.spin'), 'latin1')]); await page.waitForTimeout(400);
  await ev2(() => { spin2p1dbg.start(); });
  await page.waitForFunction(() => /beat 5\b/.test(document.getElementById('term-out').textContent), null, { timeout: 120000 }).catch(() => {});
  const tt = await ev2(async () => { const o = {}, lines = () => (document.getElementById('term-out').textContent.match(/beat \d+/g) || []).length, beats = async () => ((await AddonMem.read(['beats'], {})).items[0] || {}).values;
    // lookups begun a few ms apart, each of a place not read before (the wrapper's code: it does not change), then the same places one by one
    const win = k => ({ addr: 0x400 + k * 8, size: 1, count: 8 });
    const A = await Promise.all([0, 1, 2, 3, 4, 5, 6, 7].map(k => new Promise(r => setTimeout(r, k * 7)).then(() => AddonMem.read([win(k)], { anywhere: true })))), B = [];
    for (let k = 0; k < 8; k++) B.push(await AddonMem.read([win(k)], { anywhere: true }));
    o.side = A.map(r => r.items[0] && r.items[0].values ? r.items[0].values.join(' ') : 'none'); o.after = B.map(r => r.items[0].values.join(' ')); o.zeros = o.side.filter(x => /^(0 ?)+$/.test(x)).length;
    // a window writing back to back, the next the moment the last is answered, for a few seconds
    await AddonMem.write([{ name: 'knob', value: 0 }], {}); o.l0 = lines(); o.b0 = (await beats())[0]; const S = spin2p1dbg.session, ops0 = S.sent || 0;
    let n = 0, bad = 0; const t0 = performance.now(); while (performance.now() - t0 < 4000) { const w = await AddonMem.write([{ name: 'knob', value: ++n }], { name: 'RZR_Drive' }); if (!w.items || !w.items[0] || !w.items[0].written) bad++; }
    o.writes = n; o.bad = bad; o.l1 = lines(); o.b1 = (await beats())[0]; o.knob = (await AddonMem.read(['knob'], {})).items[0].values[0]; o.running = !!S.running; return o; });
  check('NO RATE OF ASKING HOLDS THE PROGRAM\'S TEXT BACK (v255-pre3; Chip\'s DOCO controller: an add-on writing a variable back to back had the program\'s main cog stand in its serial object\'s str, its text and its main loop stopped for as long as the writing went on): a program printing a line 200 times a second through the debugger, while a window calls Bench.write the moment each write is answered - the lines keep coming to the Terminal all the while (before: not one), the program\'s own counter keeps rising, every write is written. The kernel now sends the text that waits AHEAD of each answer',
    tt && tt.writes > 5 && tt.bad === 0 && tt.l1 - tt.l0 >= 15 && tt.b1 - tt.b0 >= 15 && tt.knob === tt.writes && tt.running && !errs2.length, tt && { writes: tt.writes, bad: tt.bad, lines: [tt.l0, tt.l1], beats: [tt.b0, tt.b1], knob: tt.knob, errs2, t: tt.timedOut });
  check('LOOKUPS SIDE BY SIDE DO NOT READ EMPTY MEMORY (the same report: live reads beside the add-on\'s traffic gave 0 for names whose values were 108063, 55400, -1): eight reads begun a few milliseconds apart, each of a place never read before, all come back with the bytes the same places have when read one by one after - none of them zeros. (One lookup\'s start had thrown away the bytes another was still waiting for; lookups now take their turn)',
    tt && tt.side && tt.side.length === 8 && tt.zeros === 0 && tt.side.join('|') === tt.after.join('|') && !/^(0 ?)+$/.test(tt.after[0]), tt && { side: tt.side, after: tt.after });
  await ev2(() => { try { spin2p1dbg.end(); } catch (e) {} }); await page.close();
};
if (require.main === module) (async () => {
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got, null, 1).slice(0, 6000))); };
  const { chromium } = require('playwright'); const b = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}), ctx = await b.newContext();
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
