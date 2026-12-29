// (v232) The file windows open where the last one was (Chip, 2 Dec: "every time I go to open or save a file, the browser has no memory of
// what folder we were last in"): the handle of the last file opened or saved is the next picker's startIn, kept in the browser for the next
// visit; Save As starts at the file's own place. The pickers are stood in for (a real one cannot be worked from a script); the handles are
// real ones, of the browser's private file system, so that keeping them between visits is the real thing. Called from run.js; also alone.
const path = require('path');
module.exports = async function placeChecks(ctx, DIST, check) {
  // (the browser's private file system is not given to a page opened as a file: the build is served from this machine for the check)
  let srv = null; if (/^file:/.test(DIST)) { const fs = require('fs'), http = require('http'), file = require('url').fileURLToPath(DIST); srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); fs.createReadStream(file).pipe(r); });
    await new Promise(res => srv.listen(0, '127.0.0.1', res)); DIST = 'http://localhost:' + srv.address().port + '/bench.html'; }
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  const stub = () => pg.evaluate(async () => {
    window.__picks = []; let root = null; try { root = await navigator.storage.getDirectory(); } catch (e) { return { opfs: false, why: String(e) }; }
    const mk = async (dir, name, text) => { const d = await root.getDirectoryHandle(dir, { create: true }), f = await d.getFileHandle(name, { create: true }); if (text !== undefined) { const w = await f.createWritable(); await w.write(text); await w.close(); } return f; };
    window.__mk = mk; window.__next = null;
    const rec = kind => async o => { window.__picks.push({ kind, id: o && o.id, startIn: o && o.startIn ? o.startIn.name : null, isHandle: !!(o && o.startIn && typeof o.startIn === 'object' && o.startIn.kind) }); const n = window.__next; window.__next = null; if (!n) { const e = new Error('cancelled'); e.name = 'AbortError'; throw e; } return kind === 'open' ? [n] : n; };
    window.showOpenFilePicker = rec('open'); window.showSaveFilePicker = rec('save'); return { opfs: true };
  });
  await pg.goto(DIST); await pg.waitForFunction(() => window.spin2project && window.editor && window.editor.buf && window.spin2place);
  const s0 = await stub();
  if (!s0.opfs) { check('file windows: the browser\'s private file system is there to test with', false, s0); await pg.close(); if (srv) srv.close(); return; }
  // 1. the first Open of all: no start to give; the file opened is then the place
  const r1 = await pg.evaluate(async () => { try { indexedDB.deleteDatabase('spin2-places'); } catch (e) {} await new Promise(r => setTimeout(r, 200)); window.__next = await __mk('projects', 'alpha.spin2', 'PUB go()\n'); document.querySelector('[data-cmd="open"]') ? document.querySelector('[data-cmd="open"]').click() : null; await new Promise(r => setTimeout(r, 600)); return { picks: window.__picks.slice(), tab: spin2project.active && spin2project.active.name, last: spin2place.last && spin2place.last.name }; });
  // 2. the next Open starts at that file (its folder); a Save As of a file with a place of its own starts at its own
  const r2 = await pg.evaluate(async () => { window.__picks = []; window.__next = await __mk('other', 'beta.spin2', 'PUB go()\n'); document.querySelector('[data-cmd="open"]').click(); await new Promise(r => setTimeout(r, 600));
    const a = window.__picks.slice(); window.__picks = []; window.__next = await __mk('other', 'gamma.spin2'); document.querySelector('[data-cmd="saveAs"]').click(); await new Promise(r => setTimeout(r, 700)); return { open: a, save: window.__picks.slice(), tab: spin2project.active && spin2project.active.name, last: spin2place.last && spin2place.last.name }; });
  check('file windows: the first Open has no place to start at; the file opened becomes the place - the next Open starts AT THAT FILE (its folder), under one id; Save As of a file that has a place of its own starts at ITS place; and what was saved is the place after',
    r1.picks.length === 1 && r1.picks[0].kind === 'open' && r1.picks[0].startIn === null && r1.picks[0].id === 'propeller-bench' && r1.tab === 'alpha.spin2' && r1.last === 'alpha.spin2'
    && r2.open.length === 1 && r2.open[0].startIn === 'alpha.spin2' && r2.open[0].isHandle && r2.save.length === 1 && r2.save[0].kind === 'save' && r2.save[0].startIn === 'beta.spin2' && r2.last === 'gamma.spin2', { r1, r2 });
  // 3. kept for the next visit
  await pg.evaluate(() => { window.spin2NoUnloadPrompt = true; }); await pg.waitForTimeout(300); await pg.reload(); await pg.waitForFunction(() => window.spin2project && window.editor && window.editor.buf && window.spin2place); await stub();
  const r3 = await pg.evaluate(async () => { window.__next = null; document.querySelector('[data-cmd="open"]').click(); await new Promise(r => setTimeout(r, 700)); return window.__picks.slice(); });
  check('file windows, the page opened again: the place is KEPT - Open starts at the file saved last (and a cancelled window changes nothing)', r3.length === 1 && r3[0].startIn === 'gamma.spin2' && r3[0].isHandle, r3);
  // 4. a place the picker will not have: it opens without one, as it used to
  const r4 = await pg.evaluate(async () => { window.__picks = []; const real = window.showOpenFilePicker; let n = 0; window.showOpenFilePicker = async o => { window.__picks.push({ startIn: o.startIn ? o.startIn.name : null }); if (o.startIn) { const e = new Error('gone'); e.name = 'NotFoundError'; throw e; } return [await __mk('projects', 'delta.spin2', 'PUB go()\n')]; };
    document.querySelector('[data-cmd="open"]').click(); await new Promise(r => setTimeout(r, 800)); window.showOpenFilePicker = real; return { picks: window.__picks.slice(), tab: spin2project.active && spin2project.active.name }; });
  check('file windows, a place that is gone (the picker refuses it): the window opens again WITHOUT a start, and the file chosen opens', r4.picks.length === 2 && r4.picks[0].startIn === 'gamma.spin2' && r4.picks[1].startIn === null && r4.tab === 'delta.spin2', r4);
  check('file windows: no page errors', errs.length === 0, errs);
  await pg.close(); if (srv) srv.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let bad = 0, n = 0;
  await module.exports(ctx, 'file://' + path.resolve(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, detail) => { n++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '\n     ' + JSON.stringify(detail).slice(0, 1800))); if (!ok) bad++; });
  console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
