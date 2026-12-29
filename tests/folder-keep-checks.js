// (v255-pre7) THE COMPILER'S FOLDER IS REMEMBERED. Chip, 18 Dec 2026, 02:50: "what can we do about this nuisance of always having to select
// a folder before things work? ... Can the last folder be remembered, and then we can be prompted to allow its use, rather than being given
// an error on a compile attempt?" The folder's handle is kept in the browser; on the next visit a Compile that needs a file from it has
// Chrome ask (requestPermission), and with "Allow on every visit" nothing is asked at all. The picker and Chrome's question are stood in
// for (neither can be worked from a script); the handle is a real one, of the browser's private file system, so keeping it is the real
// thing. Called from run.js; also alone: node tests/folder-keep-checks.js
const path = require('path');
module.exports = async function folderKeepChecks(ctx, DIST, check) {
  // (v267: on every address - it listened on 127.0.0.1 and the page was asked of "localhost", which on GitHub's machines is ::1 first: no page, an uncaught error, and the whole part went down with it)
  let srv = null; if (/^file:/.test(DIST)) { const fs = require('fs'), http = require('http'), file = require('url').fileURLToPath(DIST); srv = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); fs.createReadStream(file).pipe(r); });
    await new Promise(res => srv.listen(0, res)); DIST = 'http://localhost:' + srv.address().port + '/bench.html'; }
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  // Chrome's side of it, from the first script of every load: what it says when asked whether the folder may be used (window.name lives
  // through a reload: "perm|answer"), and its question - which it only puts when a press is behind it
  await pg.addInitScript(() => { const P = self.FileSystemHandle && FileSystemHandle.prototype; if (!P) return; window.__asked = []; const st = () => (window.name || 'granted|granted').split('|');
    P.queryPermission = async function () { return window.__now || st()[0]; };
    P.requestPermission = async function (o) { const live = !!(navigator.userActivation && navigator.userActivation.isActive); window.__asked.push({ name: this.name, mode: o && o.mode, live }); if (!live) { const e = new Error('User activation is required to request permissions.'); e.name = 'SecurityError'; throw e; } if (st()[1] === 'granted') window.__now = 'granted'; return st()[1]; }; });
  const TOP = 'OBJ c : "keep_child"\nPUB go() | x\n  x := c.twice(21)\n  repeat\n', CHILD = 'PUB twice(v) : r\n  r := v * 2\n';
  const ready = () => pg.waitForFunction(() => window.spin2project && window.editor && window.editor.buf && window.spin2place && window.spin2build && window.PropellerBench);
  const open = () => pg.evaluate(async t => { const h = document.querySelector('#help-win'); if (h) h.hidden = true; PropellerBench.open('keep_top.spin2', t, { replace: true, top: true }); const P = spin2project, d = P.byName('keep_top.spin2'); if (P.setTop) P.setTop(d); P.activate(d); await new Promise(r => setTimeout(r, 300)); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); }, TOP);
  const state = () => pg.evaluate(() => { const L = spin2build.last; return { ok: !!(L && L.ok), missing: L ? L.missing : null, asked: window.__asked.slice(), row: (document.querySelector('#bp-msgs .bp-row.warning') || {}).textContent || '', allow: !!document.querySelector('#bp-msgs [data-act="allow"]'), menu: document.getElementById('bp-folder').textContent }; });
  const press = async () => { await pg.evaluate(() => { window.__asked.length = 0; }); await pg.click('#tb-compile'); await pg.waitForTimeout(400); for (let i = 0; i < 200; i++) { if (!(await pg.evaluate(() => spin2build.busy))) break; await pg.waitForTimeout(50); } await pg.waitForTimeout(200); return state(); };
  const again = async name => { await pg.evaluate(n => { window.name = n; window.spin2NoUnloadPrompt = true; }, name); await pg.waitForTimeout(300); await pg.reload(); await ready(); await pg.waitForTimeout(400); await open(); };
  await pg.goto(DIST); await ready();
  const s0 = await pg.evaluate(async child => { try { indexedDB.deleteDatabase('spin2-places'); } catch (e) {} await new Promise(r => setTimeout(r, 200)); let root = null; try { root = await navigator.storage.getDirectory(); } catch (e) { return { opfs: false, why: String(e) }; }
    const d = await root.getDirectoryHandle('keepproj', { create: true }), f = await d.getFileHandle('keep_child.spin2', { create: true }), w = await f.createWritable(); await w.write(child); await w.close();
    window.showDirectoryPicker = async () => d; return { opfs: true, can: spin2build.canFolder }; }, CHILD);
  if (!s0.opfs || !s0.can) { check('the folder kept: the browser\'s private file system and a folder picker are there to test with', false, s0); await pg.close(); if (srv) srv.close(); return; }
  // 1. the first visit: nothing kept - the child is missing and no folder is offered; the folder is chosen, and it compiles
  await open(); const a1 = await press();
  await pg.click('#tbm-file .tb-menu-btn').catch(() => {}); await pg.evaluate(() => document.getElementById('bp-folder').click()); await pg.waitForTimeout(900); for (let i = 0; i < 100; i++) { if (!(await pg.evaluate(() => spin2build.busy))) break; await pg.waitForTimeout(50); }
  await pg.keyboard.press('Escape').catch(() => {}); const a2 = await state();
  check('the folder kept, a first visit: with no folder ever chosen the Compile says what it needs and offers no folder to allow; Choose folder... gives it and it compiles',
    !a1.ok && a1.missing.length === 1 && !a1.allow && a1.asked.length === 0 && /Choose folder/.test(a1.menu) && a2.ok && a2.missing.length === 0 && /Folder: keepproj/.test(a2.menu), { a1, a2 });
  // 2. the next visit, Chrome wanting to be asked: a press of Compile brings its question ONCE, for that folder, and it compiles
  await again('prompt|granted'); const b0 = await state(); const b1 = await press();
  check('THE FOLDER IS REMEMBERED: the page opened again and Compile pressed - Chrome is asked for the folder used last time (once, with the press behind it, to read and write), and the program compiles with the file from it; nothing was chosen again',
    !/Folder: keepproj/.test(b0.menu) && b1.ok && b1.missing.length === 0 && b1.asked.length === 1 && b1.asked[0].name === 'keepproj' && b1.asked[0].live && b1.asked[0].mode === 'readwrite' && /Folder: keepproj/.test(b1.menu) && !b1.allow, { b0, b1 });
  // 3. the answer is no: asked once in that compile, the "needs" row offers the folder; allowed there, it compiles
  await again('prompt|denied'); const c1 = await press();
  await pg.evaluate(() => { window.name = 'prompt|granted'; window.__asked.length = 0; }); await pg.click('#bp-msgs [data-act="allow"]'); await pg.waitForTimeout(500); for (let i = 0; i < 200; i++) { if (!(await pg.evaluate(() => spin2build.busy))) break; await pg.waitForTimeout(50); } await pg.waitForTimeout(200); const c2 = await state();
  check('the folder kept, the question answered with no: it is put once (not once a file), the compile says what it needs and its row offers "Allow folder keepproj"; a click there asks again and, allowed, it compiles',
    !c1.ok && c1.missing.length === 1 && c1.asked.length === 1 && c1.allow && /Allow folder keepproj/.test(c1.row) && c2.ok && c2.missing.length === 0 && c2.asked.length === 1 && !c2.allow, { c1, c2 });
  // 4. a compile nobody pressed for cannot ask: the row offers the folder
  await again('prompt|granted'); await pg.evaluate(async () => { window.__asked.length = 0; await new Promise(r => setTimeout(r, 6000)); spin2build.compile(); await new Promise(r => setTimeout(r, 400)); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); }); await pg.waitForTimeout(200); const d1 = await state();
  check('the folder kept, a compile with no press behind it (Chrome will not put its question then): what is needed is said, with "Allow folder keepproj" in the row', !d1.ok && d1.allow && d1.asked.every(x => !x.live), d1);
  // 5. allowed on every visit: it is simply the folder again
  await again('granted|granted'); const e0 = await state(); const e1 = await press();
  check('the folder kept and allowed on every visit: the page opened again HAS the folder (the File menu names it), nothing is asked, and it compiles', /Folder: keepproj/.test(e0.menu) && e1.ok && e1.asked.length === 0, { e0, e1 });
  // 6. clear forgets it
  await pg.evaluate(() => { const a = document.querySelector('#bp-msgs [data-act="clear"]'); if (a) a.click(); }); await again('prompt|granted'); const f1 = await press();
  check('the folder kept: "clear" forgets it - the next visit asks for nothing and offers no folder', !f1.ok && f1.asked.length === 0 && !f1.allow, f1);
  check('the folder kept: no page errors', errs.length === 0, errs);
  await pg.close(); if (srv) srv.close();
};
if (require.main === module) (async () => { const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let bad = 0;
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', process.env.DISTDIR || 'dist', 'p2-bench.html'), (name, ok, got) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2500))); }); await b.close(); process.exit(bad ? 1 : 0); })();
