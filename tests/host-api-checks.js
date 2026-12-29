// (19 Dec 2026, v256-pre10) THE BENCH INSIDE ANOTHER PROGRAM - Macca, the forum: Spin Tools IDE with the Bench in a browser window
// of its own, worked through javascript. "1. Load sources from tabs open in the IDE 2. Allow the javascript compiler code to ask
// for missing files (objects, data files, etc.) using a user defined function (this should allow to use the library paths)
// 3. Read the sources from Propeller Bench to update the files open in the IDE". window.PropellerBench: open / send (1, there
// since v246), missingFile (2), read / files / on('change') / on('show') (3); 'propellerbench-ready' on window.
// src/assistant.js setupBenchApi, src/compile.js locate. Called from run.js; also alone: node tests/host-api-checks.js
module.exports = async function hostApiChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(String(e.message || e)));
  await pg.addInitScript(() => { window.__ready = 0; window.addEventListener('propellerbench-ready', () => { window.__ready++; window.__had = !!(window.PropellerBench && window.PropellerBench.open); }); });
  await pg.setViewportSize({ width: 1400, height: 900 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2build && window.editor && window.spin2project, null, { timeout: 30000 });
  const ev = (f, a) => pg.evaluate(f, a);
  const TOP = 'OBJ c : "lib_child"\nPUB go() | x\n  x := c.twice(21) + byte[@tbl]\n  repeat\nDAT\ntbl file "lib_data.bin"\n', CHILD = 'PUB twice(v) : r\n  r := v * 2\n';
  await ev(() => { const h = document.querySelector('#help-win'); if (h) h.hidden = true; });
  const a = await ev(async ([top, child]) => { const B = window.PropellerBench, o = { ready: window.__ready, had: window.__had, asked: [] };
    o.open = B.open('host_top.spin2', top, { top: true, replace: true }); await new Promise(r => setTimeout(r, 300));
    o.c1 = await B.tool('compile', {}); o.c1 = { ok: o.c1.ok, missing: o.c1.missing };
    B.missingFile = async (name, forFile) => { o.asked.push([name, forFile]); await new Promise(r => setTimeout(r, 20)); if (/lib_child/i.test(name)) return child; if (/lib_data\.bin/i.test(name)) return new Uint8Array([7, 8, 9]); return null; };
    o.c2 = await B.tool('compile', {}); o.c2 = { ok: o.c2.ok, missing: o.c2.missing, bytes: o.c2.bytes, errors: o.c2.errors };
    B.missingFile = () => { throw new Error('the host broke'); }; o.c3 = await B.tool('compile', {}); o.c3 = { ok: o.c3.ok, missing: o.c3.missing };
    B.missingFile = null; o.rd = B.read('host_top.spin2'); o.rd0 = B.read(); o.files = B.files(); try { B.read('nosuch.spin2'); } catch (e) { o.bad = e.message; } try { B.on('explode', () => {}); } catch (e) { o.bad2 = e.message; } return o; }, [TOP, CHILD]);
  check('a host program is told the page is up (propellerbench-ready, with PropellerBench there), and is ASKED FOR A FILE THE COMPILER IS MISSING: with no function set the object and the data file are missing; with PropellerBench.missingFile set - it may be async, and gives text or bytes - both are asked for by name, with the file they are for, and it compiles; a function that throws leaves the files missing and breaks nothing',
    a.ready === 1 && a.had === true && a.c1.ok === false && a.c1.missing.length >= 1 && a.c2.ok === true && a.c2.bytes > 0 && (a.c2.missing || []).length === 0 && a.asked.some(x => /^lib_child(\.spin2)?$/i.test(x[0])) && a.asked.some(x => x[0] === 'lib_data.bin') && a.asked.every(x => typeof x[1] === 'string')
    && a.c3.ok === false && a.c3.missing.length >= 1 && !errs.length, { a, errs });
  check('a host program READS A TAB BACK: read(name) gives its text as it is now, whether it is the top file, shown, unsaved; read() the tab in front; files() the tabs; a file that is not open, and an event that does not exist, are refused plainly',
    a.rd.text === TOP && a.rd.name === 'host_top.spin2' && a.rd.top === true && a.rd.shown === true && a.rd0.name === 'host_top.spin2' && a.files.some(f => f.name === 'host_top.spin2' && f.top && f.shown) && /nosuch\.spin2 is not open/.test(a.bad) && /no event "explode": change, show/.test(a.bad2), { rd: a.rd, files: a.files, bad: a.bad, bad2: a.bad2 });
  // the person types in the Bench: the host hears of it, a moment after the last key
  await ev(() => { window.__ch = []; window.__sh = []; window.__off = PropellerBench.on('change', x => window.__ch.push(x)); PropellerBench.on('show', x => window.__sh.push(x)); editor.setSelection({ line: 3, ch: 8 }); try { document.activeElement && document.activeElement.blur(); } catch (e) {} });
  await pg.waitForTimeout(700); await pg.mouse.click(600, 400); await ev(() => editor.setSelection({ line: 3, ch: 8 })); await pg.keyboard.type('  \' typed here', { delay: 15 }); await pg.waitForTimeout(700);
  const b = await ev(() => ({ ch: window.__ch.slice(), text: editor.text, rd: PropellerBench.read('host_top.spin2').text }));
  await ev(t => { PropellerBench.open('host_top.spin2', t, { top: true, replace: true }); }, TOP); await pg.waitForTimeout(900);
  const c = await ev(() => ({ n: window.__ch.length, text: PropellerBench.read().text }));
  await ev(() => { PropellerBench.open('host_two.spin2', 'PUB go()\n  repeat\n', { top: false }); }); await pg.waitForTimeout(900);
  const d = await ev(() => ({ sh: window.__sh.slice(), n: window.__ch.length, files: PropellerBench.files().map(f => f.name) }));
  await ev(() => { window.__off(); }); await pg.mouse.click(600, 400); await pg.keyboard.type('x', { delay: 15 }); await pg.waitForTimeout(700);
  const e = await ev(() => ({ n: window.__ch.length, text: PropellerBench.read().text }));
  check('a host program HEARS OF A CHANGE made in the Bench: the person types and on("change") is told once, a moment after the last key, with the file and its whole text (read() gives the same); a text the host itself puts there with open() is not told back to it; another tab coming to the front is told to on("show"); a listener taken off hears no more',
    b.ch.length === 1 && b.ch[0].file === 'host_top.spin2' && /typed here/.test(b.ch[0].text) && b.ch[0].text === b.text && b.rd === b.text && b.ch[0].top === true && b.ch[0].unsaved === true && c.n === 1 && c.text === TOP
    && d.sh.length === 1 && d.sh[0].file === 'host_two.spin2' && d.n === 1 && d.files.includes('host_two.spin2') && e.n === 1 && /x/.test(e.text) && !errs.length, { b: { n: b.ch.length, first: b.ch[0] && { ...b.ch[0], text: b.ch[0].text.slice(-40) } }, c: c.n, d, e, errs });
  await pg.close();
};
if (require.main === module) (async () => { const { chromium } = require('playwright'), path = require('path'); const b = await chromium.launch(), ctx = await b.newContext(); let bad = 0;
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, got) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2600))); });
  await b.close(); process.exit(bad ? 1 : 0); })();
