// Choose folder... in a browser without the File System Access API (Firefox, Safari): the folder comes through a file
// input, an OBJ in it and one in a subfolder are found, and the texts say what such a browser cannot do.
// Alone: node tests/folder-input-checks.js
const path = require('path'), fs = require('fs'), os = require('os');
const TOP = 'CON _clkfreq = 20_000_000\nOBJ\n  kid : "fkid"\n  deep : "fdeep"\nPUB go()\n  kid.hello()\n  deep.hello()\n  repeat\n';
const KID = 'PUB hello()\n  pinhigh(56)\n';
module.exports = async function folderInputChecks(ctx, DIST, check) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fproj-')), proj = path.join(dir, 'myproj');
  fs.mkdirSync(path.join(proj, 'lib'), { recursive: true });
  fs.writeFileSync(path.join(proj, 'fkid.spin2'), KID); fs.writeFileSync(path.join(proj, 'lib', 'fdeep.spin2'), KID);
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.addInitScript(() => { try { delete window.showDirectoryPicker; delete Window.prototype.showDirectoryPicker; } catch (e) {} });
  await pg.goto(DIST); await pg.waitForFunction(() => window.spin2build && window.spin2project && window.editor && window.editor.buf);
  await pg.evaluate(async src => { await window.spin2project.openFile({ name: 'ftop.spin2' }, new TextEncoder().encode(src), { asTop: true }); }, TOP);
  await pg.evaluate(() => spin2build.compile()); await pg.waitForTimeout(400);
  const before = await pg.evaluate(() => ({ none: !('showDirectoryPicker' in window), hidden: document.getElementById('bp-folder').hidden, title: document.getElementById('bp-folder').title,
    msg: document.getElementById('bp-msgs').textContent, link: !!document.querySelector('#bp-msgs [data-act=folder]'), ok: !!(spin2build.last && spin2build.last.ok) }));
  check('folder by input: without the directory picker the button is there, its hover text says the folder is only read, and the "needs" line offers Choose folder',
    before.none && !before.hidden && /cannot write back/.test(before.title) && /needs/.test(before.msg) && /fkid/.test(before.msg) && before.link && !before.ok, before);
  // (v268-pre10; Chip, 31 Dec 2026, in Brave, of the browser's "Upload 16,350 files to this site?": "I tried to "choose folder" to allow another file to
  // open and I got this message.") THE APP SAYS FIRST WHAT THE BROWSER'S BOX MEANS: its own box, then the browser's picker; Cancel there opens no picker
  const viaBox = async click => { await pg.evaluate(click); await pg.waitForSelector('.ui-ask-btns button.main', { timeout: 5000 }); const said = await pg.evaluate(() => { const b = document.querySelector('.ui-ask-btns').closest('.ui-frame, .ui-ask, div'); return { title: (document.querySelector('.ui-ask-title') || {}).textContent, text: (document.querySelector('.ui-ask-text') || {}).textContent, btns: [...document.querySelectorAll('.ui-ask-btns button')].map(x => x.textContent) }; });
    const [fc] = await Promise.all([pg.waitForEvent('filechooser'), pg.evaluate(() => document.querySelector('.ui-ask-btns button.main').click())]); return { fc, said }; };
  { await pg.evaluate(() => document.querySelector('#bp-msgs [data-act=folder]').click()); await pg.waitForSelector('.ui-ask-btns button', { timeout: 5000 }); let chooser = false; const on = () => { chooser = true; }; pg.on('filechooser', on);
    await pg.evaluate(() => [...document.querySelectorAll('.ui-ask-btns button')].find(b => b.textContent === 'Cancel').click()); await pg.waitForTimeout(400); pg.off('filechooser', on);
    const left = await pg.evaluate(() => ({ box: !!document.querySelector('.ui-ask-btns'), inputs: document.querySelectorAll('input.bench-pick').length }));
    var cancelled = !chooser && !left.box && left.inputs === 0; }
  const { fc, said } = await viaBox(() => document.querySelector('#bp-msgs [data-act=folder]').click());
  check('folder by input: before the browser\'s own box ("Upload N files to this site?") the app says in a box of its own what it means - the browser will ask to "upload" the folder, nothing is sent anywhere, a file is read only when the compiler needs it, choose the folder itself and not a large one above it - with Choose folder and Cancel; Cancel opens no picker, and the button\'s hover says the same in short',
    cancelled && /upload/.test(said.title) && /Nothing is sent anywhere/.test(said.text) && /only when the compiler needs it/.test(said.text) && /not a large one above it/.test(said.text) && said.btns.join() === 'Choose folder,Cancel' && /nothing is sent anywhere/.test(before.title), { said, cancelled, title: before.title });
  await fc.setFiles(proj);
  await pg.waitForFunction(() => window.spin2build.last && window.spin2build.last.ok, null, { timeout: 20000 }).catch(() => {});
  const after = await pg.evaluate(() => ({ ok: !!(spin2build.last && spin2build.last.ok), missing: spin2build.last && spin2build.last.missing, msg: document.getElementById('bp-msgs').textContent.slice(0, 300), left: document.querySelectorAll('input.bench-pick').length }));
  check('folder by input: the folder given, the compile follows and finds the object beside the program and the one in a subfolder (by its bare name); the panel names the folder',
    after.ok && !(after.missing || []).length && /folder myproj/.test(after.msg) && after.left === 0, after);
  // (v253, Tharkun on the forum) objects saved by the Propeller Tool are UTF-16 with a byte-order mark: what THEY name
  // (an OBJ, a FILE) was not fetched from the folder, and the compiler said "Cannot find ..."
  const u16 = t => Buffer.concat([Buffer.from([0xFF, 0xFE]), Buffer.from(t, 'utf16le')]);
  fs.writeFileSync(path.join(proj, 'wkid.spin2'), u16('OBJ\n  g : "wgrand"\nPUB hello()\n  g.hello()\nDAT\n  d file "wdata.bin"\n'));
  fs.writeFileSync(path.join(proj, 'wgrand.spin2'), u16(KID)); fs.writeFileSync(path.join(proj, 'wdata.bin'), 'abc');
  const { fc: fc2 } = await viaBox(() => document.getElementById('bp-folder').click());
  await fc2.setFiles(proj); await pg.waitForTimeout(300);
  await pg.evaluate(async src => { await window.spin2project.openFile({ name: 'wtop.spin2' }, new TextEncoder().encode(src), { asTop: true }); }, TOP.replace('"fkid"', '"wkid"'));
  await pg.evaluate(() => spin2build.compile());
  let wide = null; for (let i = 0; i < 60; i++) { await pg.waitForTimeout(250); wide = await pg.evaluate(() => ({ ok: !!(spin2build.last && spin2build.last.ok), missing: spin2build.last && spin2build.last.missing, files: spin2build.last && Object.keys(spin2build.last.sources || {}), msg: document.getElementById('bp-msgs').textContent.slice(0, 200) })); if (wide.ok) break; }
  check('folder by input: a UTF-16 object from the folder has its own OBJ and FILE fetched too (no "Cannot find")',
    wide.ok && !(wide.missing || []).length && wide.files.some(f => /wgrand/.test(f)) && wide.files.some(f => /wdata\.bin/.test(f)), wide);
  // (v255-pre5; Chip: "I feel like these should be under File" - "you had to hit Virtual before you could even see these two actions")
  const menu = await pg.evaluate(() => { const hide = document.getElementById('bp-close'); if (hide) hide.click(); const f = document.getElementById('bp-files'), d = document.getElementById('bp-folder'), m = document.getElementById('tbm-file');
    const in0 = m.contains(f) && m.contains(d), shown0 = f.getBoundingClientRect().width > 0; m.querySelector('.tb-menu-btn').click(); const r = f.getBoundingClientRect(), r2 = d.getBoundingClientRect();
    const o = { in0, shown0, shown: r.width > 0 && r2.width > 0, panelHidden: document.getElementById('build-panel') ? document.getElementById('build-panel').hidden : null, files: f.textContent, folder: d.textContent, order: [...m.querySelectorAll('.tb-menu-pop > button')].map(b => b.textContent.trim()).slice(0, 8) };
    m.querySelector('.tb-menu-btn').click(); return o; });
  check('Add files... and Choose folder... are in the File menu, after Open and the starter programs and ahead of Save - there with the panel below the editor closed - and the folder\'s item names the folder that was chosen',
    menu.in0 && !menu.shown0 && menu.shown && menu.files === 'Add files…' && /^Folder: .+…$/.test(menu.folder) && menu.order.indexOf('Add files…') > menu.order.indexOf('Open…') && menu.order.indexOf('Add files…') < menu.order.indexOf('Save'), menu);
  check('folder by input: no page errors', errs.length === 0, errs);
  await pg.close(); fs.rmSync(dir, { recursive: true, force: true });
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1300, height: 900 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2500))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
