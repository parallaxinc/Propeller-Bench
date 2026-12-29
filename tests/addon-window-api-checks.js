// (17 Dec 2026, v255-pre4) WHAT AN ADD-ON'S WINDOW GOT FOR ROSSH'S DEBUGGER ADD-ON (Catalina's blackbox as a Bench add-on; his list
// on the forum): Bench.act is a promise of what act() returned ("Bench.act returns nothing"), Bench.store / Bench.load keep a
// window's own things in the page (the frame has no storage), and a read is 65,536 bytes at most (4,096 before).
// src/addonwin.js (the frame's Bench; 'addon-act', 'addon-keep'), src/addonmem.js (the limits).
// Called from run.js; also alone: node tests/addon-window-api-checks.js
const TALLY = `// TALLY - adds what it is asked to add
addon({
  // == WHAT IT IS ==
  about: { name: 'tally', describes: 'adds what it is asked to add', from: 'a test', use: 'a test' },
  // == PINS ==
  pins: [{ name: 'X', dir: 'in' }],
  // == MEMORY ==
  memory: { anywhere: true },
  // == PARTS ==
  parts: ['calc.js', 'add.wasm'],
  // == POWER-ON STATE ==
  make() { return { total: 0, at: null }; },
  // == ACTIONS ==
  actions: [{ name: 'add', args: { n: 'how much' }, says: 'adds n' }],
  act(s, a, args, io, t) { if (a !== 'add') return { error: 'no such action: ' + a }; s.total += +args.n || 0; s.at = t; return { total: s.total, at: t }; },
  edge() { },
  view(s) { return { total: s.total }; },
  // == WINDOW ==
  window: \`<div id="o">-</div><script>Bench.size(260, 80);</script>\`,
});
`;
const SRC = "{ addon tally X=P4 }\nCON _clkfreq = 20_000_000\nPUB go()\n  repeat\n    waitms(1)\n";
module.exports = async function addonWindowApiChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(String(e.message || e)));
  await pg.setViewportSize({ width: 1500, height: 950 });
  const up = async () => { await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.editor && window.AddonMem, null, { timeout: 30000 }); };
  await up();
  const ev = (f, a) => pg.evaluate(f, a), tool = (name, args) => ev(([n, a]) => PropellerBench.tool(n, a), [name, args]);
  const put = await tool('addon', { action: 'put', source: TALLY });
  const frameOf = async () => { const fs = pg.frames().filter(f => f !== pg.mainFrame()); return fs[fs.length - 1]; };
  const open = async () => { await ev(([n, t]) => PropellerBench.open(n, t, { top: true, replace: true }), ['t.spin2', SRC]); await pg.waitForTimeout(300); await tool('live_p2', { action: 'start' }); await pg.waitForTimeout(700);
    await ev(() => { const h = document.querySelector('#help-win'); if (h) h.hidden = true; document.querySelector('#vp2-addons').click(); }); await pg.waitForTimeout(500);
    await ev(() => document.querySelector('#ao-list [data-tool="tally"]').click()); await pg.waitForTimeout(1000); return frameOf(); };
  let f = await open();
  const a = await f.evaluate(async () => { const o = {}; o.ret = Bench.act('add', { n: 5 }); o.isP = !!(o.ret && typeof o.ret.then === 'function'); o.r1 = await o.ret; delete o.ret; o.r2 = await Bench.act('add', { n: 7 }); o.bad = await Bench.act('nosuch'); return o; });
  check('Bench.act is a promise of what the add-on\'s act() returned: add 5 answers { total: 5 }, add 7 { total: 12 } (with the time act was given), and an action it refuses answers its error',
    put.ok && a.isP && a.r1 && a.r1.total === 5 && a.r2 && a.r2.total === 12 && typeof a.r2.at === 'number' && a.r2.at > 0 && /no such action: nosuch/.test(JSON.stringify(a.bad)) && !errs.length, { put, a, errs });
  // what its window keeps
  const k = await f.evaluate(async () => { const o = {}; o.none = await Bench.load('breaks'); o.s1 = await Bench.store('breaks', [1, 2, { at: '$40' }]); o.s2 = await Bench.store('layout', 'wide'); o.l1 = await Bench.load('breaks'); o.l2 = await Bench.load('layout');
    o.big = await Bench.store('big', 'x'.repeat(1000001)); o.lbig = await Bench.load('big'); o.rm = await Bench.store('layout', null); o.l3 = await Bench.load('layout');
    o.rd = await Bench.read([{ addr: 0, size: 1, count: 65536 }]); o.rd = { n: o.rd.items && o.rd.items[0].values && o.rd.items[0].values.length, err: o.rd.error || (o.rd.items && o.rd.items[0].error) };
    o.rd2 = await Bench.read([{ addr: 0, size: 4, count: 16385 }]); o.rd2 = o.rd2.items[0].error; return o; });
  await tool('live_p2', { action: 'stop' }); await pg.waitForTimeout(300);
  const st = await f.evaluate(() => Bench.act('add', { n: 1 }));
  await up(); f = await open();
  const k2 = await f.evaluate(async () => ({ l1: await Bench.load('breaks'), l2: await Bench.load('layout'), t: await Bench.act('add', { n: 1 }) }));
  await f.evaluate(() => Bench.store('breaks', null)); const left = await ev(() => Object.keys(localStorage).filter(x => /addon\.kept/.test(x)));
  check('Bench.store(key, value) and Bench.load(key) keep a window\'s own things in the page, for that add-on: what was stored is loaded again - after the page is loaded anew, too - a key never stored loads null, storing null takes a key away (the last one: nothing is left in the browser), and more than 1,000,000 characters is refused with the reason and not kept',
    k.none === null && k.s1.ok && k.s2.ok && JSON.stringify(k.l1) === '[1,2,{"at":"$40"}]' && k.l2 === 'wide' && /too much to keep/.test(k.big.error) && k.lbig === null && k.rm.ok && k.l3 === null
    && JSON.stringify(k2.l1) === '[1,2,{"at":"$40"}]' && k2.l2 === null && k2.t.total === 1 && !left.length && !errs.length, { k, k2, left, errs });
  check('a read is 65,536 bytes at most now (4,096 before): the whole of a stretch that long comes in one answer, and one item over it is refused with the limit; Bench.act with no program running answers an error (it used to say nothing)',
    k.rd.n === 65536 && !k.rd.err && /65536 bytes at most/.test(k.rd2) && st && /no program is running/.test(st.error) && !errs.length, { rd: k.rd, rd2: k.rd2, st, errs });
  // THE WINDOW'S PARTS (RossH: his debugger, compiled, is far over what an add-on's text may hold) and WebAssembly in the window
  const bad = async t => ((await tool('addon', { action: 'check', source: t })).problems || []).join(' | ');
  const okc = await tool('addon', { action: 'check', source: TALLY });
  const b1 = await bad(TALLY.replace("parts: ['calc.js', 'add.wasm']", "parts: ['../x.js']")), b2 = await bad(TALLY.replace("parts: ['calc.js', 'add.wasm']", "parts: ['a.js'].concat(['b.js'])")), b3 = await bad(TALLY.replace("parts: ['calc.js', 'add.wasm']", "parts: 'calc.js'"));
  const WASM = [0, 0x61, 0x73, 0x6d, 1, 0, 0, 0, 1, 7, 1, 0x60, 2, 0x7f, 0x7f, 1, 0x7f, 3, 2, 1, 0, 7, 7, 1, 3, 0x61, 0x64, 0x64, 0, 0, 0x0a, 9, 1, 7, 0, 0x20, 0, 0x20, 1, 0x6a, 0x0b];
  const dropIt = (js, wasm) => ev(async ([js, wasm]) => { const e = new Event('drop', { bubbles: true, cancelable: true }); e.dataTransfer = { files: [new File([js], 'calc.js'), new File([new Uint8Array(wasm)], 'add.wasm')], items: [] }; window.dispatchEvent(e); await new Promise(r => setTimeout(r, 400)); }, [js, wasm]);
  const use = () => f.evaluate(async () => { const o = {}; try { o.s = await Bench.script('calc.js'); o.calc = typeof calc === 'function' ? calc(2, 3) : null; const p = await Bench.part('add.wasm'); o.from = p.from; o.n = p.bytes && p.bytes.length;
    const m = await WebAssembly.instantiate(p.bytes); o.add = m.instance.exports.add(40, 2); o.no = await Bench.part('other.js'); } catch (e) { o.threw = String(e && e.message || e); } return o; });
  const p0 = await f.evaluate(() => Bench.part('calc.js'));                // (nothing dropped yet, nothing kept)
  await dropIt('function calc(a, b) { return a * b; }', WASM); const p1 = await use();
  await dropIt('function calc(a, b) { return a * b + 100; }', WASM); const p1b = await f.evaluate(async () => { await Bench.script('calc.js'); return calc(2, 3); });      // (the file as it is now)
  await up(); f = await open(); const p2 = await use();
  check('THE WINDOW\'S PARTS: parts: [\'calc.js\', \'add.wasm\'] passes the check (names that are not plain, a list the text does not show plainly, or no list are refused with the reason); a part not found yet answers how to give it; dropped on the page, Bench.script runs calc.js in the window and Bench.part gives add.wasm\'s bytes - which WebAssembly in the window makes a module of (40 + 2 = 42); the file dropped again is taken as it is now; a name the add-on does not list is refused',
    okc.ok && JSON.stringify(okc.parts || (okc.info && okc.info.parts)) === '["calc.js","add.wasm"]' && /not a plain file name/.test(b1) && /write its parts plainly/.test(b2) && /parts is a list of file names/.test(b3)
    && /calc\.js was not found: drop it on the page/.test(p0.error) && p1.s && p1.s.ran && p1.calc === 6 && p1.from === 'file' && p1.n === WASM.length && p1.add === 42 && /other\.js is not one of this add-on's parts \(calc\.js, add\.wasm\)/.test(p1.no.error) && !p1.threw && p1b === 106 && !errs.length,
    { okc: okc.ok ? { parts: okc.parts, info: okc.info && okc.info.parts } : okc, b1, b2, b3, p0, p1, p1b, errs });
  check('the page KEEPS an add-on\'s parts: after the page is loaded anew - nothing dropped, no folder chosen - the window has them again (the last ones given), and the module still adds',
    p2.s && p2.s.ran && p2.calc === 106 && p2.from === 'kept' && p2.add === 42 && !p2.threw && !errs.length, { p2, errs });
  await pg.close();
};
if (require.main === module) (async () => { const { chromium } = require('playwright'), path = require('path'); const b = await chromium.launch(), ctx = await b.newContext(); let bad = 0;
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, got) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 1500))); }); await b.close(); process.exit(bad ? 1 : 0); })();
