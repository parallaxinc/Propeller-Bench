// (17 Dec 2026, v254) A FILE CHANGED BY ANOTHER PROGRAM (Christof Eb.: "detect, if a source code file was altered from another
// program and ask, if the file shall be reloaded. This should be done, when the window is activated"), and Undo / Redo in
// the Edit menu ("I missed undo yesterday"). src/project.js (stamp, checkDisk), index.html, src/app.js.
// The browser's file window cannot be worked from a test: a tab is given a stand-in for its file's handle (getFile
// answers the time and the bytes the test sets), which is all the app asks of a handle here.
// Called from run.js; also alone: node tests/disk-change-checks.js
module.exports = async function diskChangeChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2project && window.editor);
  await pg.evaluate(async () => {
    PropellerBench.open('top.spin2', "PUB go()\n  repeat\n", { top: true, replace: true }); PropellerBench.open('kid.spin2', "PUB one()\n", { replace: true });
    const P = spin2project, enc = t => new TextEncoder().encode(t);
    window.__disk = { 'top.spin2': { t: 1000, text: "PUB go()\n  repeat\n" }, 'kid.spin2': { t: 1000, text: "PUB one()\n" } };
    for (const n of ['top.spin2', 'kid.spin2']) { const d = P.byName(n); d.handle = { name: n, getFile: async () => ({ name: n, lastModified: window.__disk[n].t, arrayBuffer: async () => enc(window.__disk[n].text).buffer }) }; d.disk = 1000; d.buf.markSaved(); }
    P.activate(P.byName('top.spin2'));
  });
  const ask = () => pg.evaluate(() => { const b = document.querySelector('.ui-ask'); return b ? { title: b.querySelector('.ui-ask-title').textContent, text: (b.querySelector('.ui-ask-text') || {}).textContent, btns: [...b.querySelectorAll('button')].map(x => x.textContent + (x.classList.contains('main') ? '*' : '')) } : null; });
  const front = async () => { await pg.evaluate(() => { window.dispatchEvent(new Event('focus')); }); await pg.waitForTimeout(350); };
  const text = n => pg.evaluate(n => { const d = spin2project.byName(n); return { text: d.buf.text, dirty: d.buf.dirty }; }, n);
  // nothing changed: no question
  await front(); const q0 = await ask();
  // the outside editor writes the top file; the window comes to the front
  await pg.evaluate(() => { editor.setSelection({ line: 1, ch: 2 }, { line: 1, ch: 2 }); window.__disk['top.spin2'] = { t: 2000, text: "PUB go()\n  repeat\n    pintoggle(56)\n" }; });
  await front(); const q1 = await ask();
  await pg.click('.ui-ask button.main'); await pg.waitForTimeout(250);
  const a1 = await text('top.spin2'), sel1 = await pg.evaluate(() => editor.sel.head.line);
  await front(); const q1b = await ask();                                 // (asked once for a change)
  await pg.evaluate(() => editor.focus()); await pg.keyboard.press('Control+z'); const a1u = await text('top.spin2'); await pg.keyboard.press('Control+y'); const a1r = await text('top.spin2');
  check('a file changed by another program: when the window comes to the front the app asks about that file by name, Reload (the main button) puts the file\'s text in the tab - saved, the caret on its line - Ctrl+Z has the tab\'s old text again and Ctrl+Y the file\'s; it asks once for a change, and not at all when nothing changed',
    q0 === null && !!q1 && /top\.spin2 was changed by another program/.test(q1.title) && q1.btns.join('|') === 'Reload*|Keep what is here' && /pintoggle\(56\)/.test(a1.text) && !a1.dirty && sel1 === 1 && q1b === null
    && a1u.text === "PUB go()\n  repeat\n" && /pintoggle\(56\)/.test(a1r.text) && !errs.length, { q0, q1, a1, sel1, q1b, a1u, a1r, errs });
  // a tab with changes that are not saved: the question says so, and keeping is the main button; a tab that is not shown is looked at too
  await pg.evaluate(() => { const d = spin2project.byName('kid.spin2'), z = { line: 1, ch: 0 }; d.buf.replace(z, z, "PUB mine()\n", { anchor: z, head: z }); window.__disk['kid.spin2'] = { t: 3000, text: "PUB one()\nPUB theirs()\n" }; });
  await front(); const q2 = await ask();
  await pg.click('.ui-ask button.main'); await pg.waitForTimeout(200); const a2 = await text('kid.spin2');
  await pg.evaluate(() => { window.__disk['kid.spin2'] = { t: 4000, text: "PUB one()\nPUB theirs()\nPUB more()\n" }; });
  await front(); const q3 = await ask(); await pg.click('.ui-ask button:not(.main)'); await pg.waitForTimeout(200); const a3 = await text('kid.spin2');
  // the other program wrote just what the tab has: no question, the tab counts as saved
  await pg.evaluate(() => { const d = spin2project.byName('top.spin2'), z = { line: 0, ch: 0 }; d.buf.replace(z, z, "' new\n", { anchor: z, head: z }); window.__disk['top.spin2'] = { t: 5000, text: d.buf.text }; });
  const d4 = await text('top.spin2'); await front(); const q4 = await ask(), a4 = await text('top.spin2');
  check('a tab with unsaved changes whose file was changed: the question says both, and "Keep what is here" is the main button (the tab keeps its text and stays unsaved); Reload there takes the file\'s; a tab that is not the one shown is asked about as well; the same text on both sides asks nothing and the tab counts as saved',
    !!q2 && /kid\.spin2/.test(q2.title) && /not saved/.test(q2.text) && q2.btns.join('|') === 'Reload|Keep what is here*' && /PUB mine/.test(a2.text) && a2.dirty
    && !!q3 && a3.text === "PUB one()\nPUB theirs()\nPUB more()\n" && !a3.dirty && d4.dirty && q4 === null && !a4.dirty && !errs.length, { q2, a2, q3, a3, d4, q4, a4, errs });
  // Undo and Redo in the Edit menu
  await pg.evaluate(() => { spin2project.activate(spin2project.byName('top.spin2')); editor.focus(); editor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 0 }); });
  await pg.keyboard.type('X'); const t0 = (await text('top.spin2')).text;
  const menu = async cmd => { await pg.click('#tbm-edit .tb-menu-btn'); await pg.click('#tbm-edit [data-cmd=' + cmd + ']'); await pg.waitForTimeout(100); };
  const items = await pg.evaluate(() => [...document.querySelectorAll('#tbm-edit [data-cmd]')].map(b => b.textContent.trim()));
  await menu('undo'); const t1 = (await text('top.spin2')).text; await menu('redo'); const t2 = (await text('top.spin2')).text;
  check('the Edit menu begins with Undo and Redo, and they do what Ctrl+Z and Ctrl+Y do', items[0] === 'Undo' && items[1] === 'Redo' && t0[0] === 'X' && t1[0] !== 'X' && t2 === t0 && !errs.length, { items, t0: t0.slice(0, 12), t1: t1.slice(0, 12), t2: t2.slice(0, 12), errs });
  // (v255-pre4; RossH: "no reload prompt for a file rewritten on disk while open") the other program never takes the front (an AI's file tools): no
  // focus event at all, and the question still comes - the files are looked at every two seconds while the page is in view
  await pg.evaluate(() => { const d = spin2project.byName('kid.spin2'); d.buf.markSaved(); window.__disk['kid.spin2'] = { t: 6000, text: "PUB quiet()\n" }; });
  let q5 = null; for (let i = 0; i < 16 && !q5; i++) { await pg.waitForTimeout(250); q5 = await ask(); }
  if (q5) { await pg.click('.ui-ask button.main'); await pg.waitForTimeout(250); } const a5 = await text('kid.spin2');
  check('a file rewritten while the Bench stays in front (no window comes or goes): the question comes by itself within a few seconds, and Reload has the file\'s text',
    !!q5 && /kid\.spin2 was changed by another program/.test(q5.title) && a5.text === "PUB quiet()\n" && !a5.dirty && !errs.length, { q5, a5, errs });
  // a file DROPPED on the page has its file too (the browser gives the handle at the drop): its tab is asked about like one opened through the file window;
  // a dropped data file (not a tab) is read again by the next build when it is newer
  const drop = await pg.evaluate(async () => {
    const enc = t => new TextEncoder().encode(t), disk = window.__disk; disk['dropped.spin2'] = { t: 100, text: "PUB go() | b\n  b := @d\n  repeat\nDAT\nd file \"tab.dat\"\n" }; disk['tab.dat'] = { t: 100, text: "AAAA" };
    const mk = n => ({ kind: 'file', name: n, getFile: async () => ({ name: n, lastModified: disk[n].t, arrayBuffer: async () => enc(disk[n].text).buffer }) });
    const fire = async names => { const ev = new Event('drop', { bubbles: true, cancelable: true });
      ev.dataTransfer = { files: names.map(n => new File([disk[n].text], n)), items: names.map(n => ({ kind: 'file', getAsFileSystemHandle: async () => mk(n) })) }; window.dispatchEvent(ev); await new Promise(r => setTimeout(r, 500)); };
    await fire(['dropped.spin2']); await fire(['tab.dat']);
    const d = spin2project.byName('dropped.spin2'); const has = !!(d && d.handle), stamped = d && d.disk;
    const b1 = await spin2build.locate('tab.dat'); disk['tab.dat'] = { t: 200, text: "BBBBBB" }; const b2 = await spin2build.locate('tab.dat');
    disk['dropped.spin2'] = { t: 300, text: "PUB go()\n  repeat\n" };
    return { has, stamped, b1: new TextDecoder().decode(b1.bytes), b2: new TextDecoder().decode(b2.bytes) };
  });
  let q6 = null; for (let i = 0; i < 16 && !q6; i++) { await pg.waitForTimeout(250); q6 = await ask(); }
  if (q6) { await pg.click('.ui-ask button.main'); await pg.waitForTimeout(250); } const a6 = await text('dropped.spin2');
  check('a file dropped on the page keeps its file: rewritten on disk, its tab is asked about (Reload has the new text); a dropped data file is read again by the next build when the file is newer',
    drop.has && drop.stamped === 100 && drop.b1 === 'AAAA' && drop.b2 === 'BBBBBB' && !!q6 && /dropped\.spin2 was changed/.test(q6.title) && a6.text === "PUB go()\n  repeat\n" && !errs.length, { drop, q6, a6, errs });
  await pg.close();
};
if (require.main === module) (async () => { const { chromium } = require('playwright'), path = require('path'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1400, height: 800 } }); let bad = 0;
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, got) => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 1800))); if (!ok) bad++; }); await b.close(); process.exit(bad ? 1 : 0); })();
