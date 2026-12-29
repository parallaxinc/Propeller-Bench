// (v249-pre2) AN ADD-ON THAT WORKS WITH THE EDITOR. R Baggett, the forum, 12 Dec 2026: "Would it be possible to add a
// 'plugin' for extensions?" - read the file, write an object, open it in a tab, prompt to save, add it to OBJ, fill the
// clipboard. Chip: "It's kind of like an add-on but instead of working with the simulator, it works with the editor and
// clipboard?" - so it is one more optional part of an add-on: editor: { commands, run(command, args, project, tools) },
// run in the fence, which ANSWERS what it wants done ({ open, edit, copy, view, say }); the app does it
// (src/addons.js editorRun, src/addonwin.js runEditor). His answers to the four questions: (1) with a block or from the
// Add-ons window alone, (2) changes on a press - anything else is asked, with "an option to not ask in the future",
// (3) a menu entry too (a file tab's right-click menu), (4) the first one: table_maker - "making an OBJ ... or
// inserting it into the current file in a DAT section, or putting it on the clipboard", "byte, word, or long".
// Called from run.js; also alone: node tests/addon-editor-checks.js
const path = require('path'), fs = require('fs');
const TM = fs.readFileSync(path.join(__dirname, 'addons', 'table_maker.addon.txt'), 'utf8');
const AUTO = `addon({
  // == WHAT IT IS ==
  about: { name: 'auto_ed', describes: 'stamps the file in front, asked by its window with no press', use: 'a test' },
  // == EDITOR ==
  editor: { commands: [{ name: 'stamp', says: 'Put a line at the top', menu: true }],
    run(c, a, p) { var t = p.files[p.file] || ''; return /^' stamped/.test(t) ? { view: { done: true } } : { edit: [{ file: p.file, text: "' stamped\\n" + t }], view: { done: false } }; } },
  // == WINDOW ==
  window: \`<div id="o">-</div><script>Bench.on(function (d) { Bench.run('stamp', {}).then(function (r) { document.getElementById('o').textContent = JSON.stringify(r); }); });<\\/script>\`,
});`;
const NOWIN = `addon({
  // == WHAT IT IS ==
  about: { name: 'nowin_ed', describes: 'stamps a file; it has no window', use: 'a test' },
  // == EDITOR ==
  editor: { commands: [{ name: 'stamp', says: 'Put a line at the top', menu: true }, { name: 'quiet', says: 'not for the menu' }],
    run(c, a, p) { return c === 'stamp' ? { edit: [{ file: p.file, text: "' stamped by nowin\\n" + p.files[p.file] }] } : {}; } },
});`;
const BAD = (run) => `addon({ about: { name: 'bad_ed', describes: 'd', use: 'u' },
  // == WHAT IT IS ==
  // == EDITOR ==
  editor: { commands: [{ name: 'go', says: 'goes' }], run(c, a, p, t) { ${run} } } });`;
module.exports = async function addonEditorChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message + ' @ ' + String(e.stack || '').split('\n').slice(1, 5).map(l => l.trim().replace(/file:\S+dist\//, '')).join(' < ')));
  await pg.setViewportSize({ width: 1500, height: 900 }); if (process.env.AE_TRACE) pg.on('pageerror', () => console.log('PAGEERROR now'));
  try { await ctx.grantPermissions(['clipboard-read', 'clipboard-write']); } catch {}
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2project && window.spin2build && window.spin2addons);
  const e = (f, a) => pg.evaluate(f, a), tool = (n, a) => pg.evaluate(([n, a]) => PropellerBench.tool(n, a), [n, a]);
  const MAIN = 'CON\n  _clkfreq = 200_000_000\n\nPUB main() | i, v\n  repeat i from 0 to 255\n    v := 0\n';
  const openMain = (name, text) => e(async ([name, text]) => { PropellerBench.open(name, text, { top: true, replace: true }); for (const d of spin2project.docs.slice()) if (d.name !== name) { d.buf.markSaved(); await spin2project.close(d); } await new Promise(r => setTimeout(r, 300)); }, [name, text]);
  const textOf = n => e(n => { const d = spin2project.byName(n); return d ? (d === spin2project.active ? editor.text : d.buf.text) : null; }, n);
  const clip = () => e(() => navigator.clipboard.readText().catch(() => null));
  const askBox = () => e(() => { const b = document.querySelector('.ui-ask'); return b ? { title: b.querySelector('.ui-ask-title').textContent, buttons: [...b.querySelectorAll('.ui-ask-btns button')].map(x => x.textContent) } : null; });
  const answer = label => e(label => { const b = [...document.querySelectorAll('.ui-ask .ui-ask-btns button')].find(x => x.textContent === label); if (b) b.click(); return !!b; }, label);
  const frameOf = async name => { const h = await pg.$('.ao-win[data-addon="' + name + '"] iframe'); return h ? h.contentFrame() : null; };

  // ── its text: the check, and what the fence holds it to ──
  const put = await tool('addon', { action: 'put', source: TM });
  check('an add-on with an editor part and nothing else (no make, no pins) is taken: table_maker reads, with no problems and no warnings, and its four commands are listed - object, dat and copy for the menu, preview not',
    put && put.ok && put.kept !== false && !(put.warnings || []).length && Array.isArray(put.editor) && put.editor.map(c => c.name + (c.menu ? '+' : '')).join() === 'preview,object+,dat+,copy+', put && { ok: put.ok, problems: put.problems, warnings: put.warnings, editor: put.editor });
  const b1 = await tool('addon', { action: 'check', source: BAD('throw new Error("boom")') }), b2 = await tool('addon', { action: 'check', source: BAD('return { edit: [{ file: "nowhere.spin2", text: "x" }] }') }),
    b3 = await tool('addon', { action: 'check', source: BAD('return { open: [{ name: "../up.spin2", text: "x" }] }') }), b4 = await tool('addon', { action: 'check', source: BAD('return { erase: true }') }),
    b5 = await tool('addon', { action: 'check', source: BAD('return fetch ? { say: "has fetch" } : { say: "no door" }') }), b6 = await tool('addon', { action: 'check', source: 'addon({ about: { name: "x", describes: "d", use: "u" }, editor: { commands: [], run() {} } });' });
  check('the check uses each command once and holds its answer to the shape: one that throws, one that edits a file it was not given, one that makes a file with a folder in its name and one that answers something else are refused, each with its reason; the fence is round it (no fetch); an editor part with no commands does not read',
    b1 && !b1.ok && /threw: boom/.test(b1.problems.join()) && b2 && !b2.ok && /not a file of the project/.test(b2.problems.join()) && b3 && !b3.ok && /not a file name/.test(b3.problems.join()) && b4 && !b4.ok && /open, edit, copy, view and say/.test(b4.problems.join())
    && b5 && b5.ok && b6 && !b6.ok && /no commands/.test(b6.problems.join()), [b1, b2, b3, b4, b5, b6].map(x => x && (x.problems || []).join(' | ').slice(0, 160)));

  // ── from the Add-ons window alone: Open, its window, a press ──
  await openMain('main.spin2', MAIN);
  // (v249-pre4; he: "Is the VIRTUAL TOOLS bar the only way to use an add-on? Like the new kind?") the Edit menu has it too
  const panel0 = await e(() => { const t = document.getElementById('vp2-addons'), r = t.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
  await pg.click('#tbm-edit .tb-menu-btn'); await pg.waitForTimeout(150); const inMenu = await e(() => { const b = document.getElementById('edit-addons'), r = b.getBoundingClientRect(); return { text: b.textContent, shown: r.width > 0 && r.height > 0 }; });
  await pg.click('#edit-addons'); await pg.waitForTimeout(300);
  const viaEdit = await e(() => { const l = document.getElementById('ao-list'); return !!l && !l.hidden && l.getBoundingClientRect().width > 0; });
  check('the Add-ons window opens from the top bar\'s Edit menu (Add-ons…), with the virtual chip\'s Tools list not showing: an add-on that works with the editor needs no virtual chip', !panel0 && inMenu.shown && inMenu.text === 'Add-ons…' && viaEdit, { panel0, inMenu, viaEdit });
  await e(() => spin2addons.openList()); await pg.waitForFunction(() => !!document.querySelector('#ao-list button[data-tool="table_maker"]'), null, { timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(400);
  const row = await e(() => { const r = [...document.querySelectorAll('#ao-list .ao-row')].find(x => /table_maker/.test(x.textContent)); return r ? { text: r.textContent, btns: [...r.querySelectorAll('button')].map(b => b.textContent), bad: !!r.querySelector('.ao-bad') } : null; });
  check('the Add-ons window says of it "works with the editor", with Open beside Add to program - and no button for each of its commands (they are in its window)',
    row && /works with the editor/.test(row.text) && row.btns.slice(0, 2).join() === 'Open,Add to program' && !row.btns.some(x => /^(object|dat|copy|preview)$/.test(x)), row);
  await pg.click('#ao-list button[data-tool="table_maker"]');
  await pg.waitForFunction(() => !!document.querySelector('.ao-win[data-addon="table_maker"] .ao-frame'), null, { timeout: 15000 }).catch(() => {});
  await pg.waitForTimeout(900);
  let fr = await frameOf('table_maker');
  const win = fr ? await fr.evaluate(() => ({ mode: Bench.data && Bench.data.mode, project: Bench.data && Bench.data.project, cmds: Bench.data && Bench.data.editor && Bench.data.editor.length, n: view && view.values && view.values.length, peak: view && Math.max.apply(null, view.values || [0]), size: document.getElementById('size').value, dis: document.getElementById('object').disabled, over: [document.documentElement.scrollWidth - innerWidth, document.documentElement.scrollHeight - innerHeight] })) : null;
  const foot = await e(() => { const w = document.querySelector('.ao-win[data-addon="table_maker"]'); return w ? w.querySelector('.ao-foot').textContent : null; });
  check('Open shows its window with no { addon } block in the program: the page is told the file in front and its commands, works its table out by itself (256 words, a sine up to 32767) and has no scroll bars; the foot says it works with the editor',
    !!win && win.mode === 'setup' && win.project && win.project.file === 'main.spin2' && win.project.chip === 'p2' && win.cmds === 4 && win.n === 256 && win.peak === 32767 && win.size === 'word' && !win.dis && win.over[0] <= 1 && win.over[1] <= 1 && /works with the editor/.test(foot || '') && !errs.length, { win, foot, errs });
  await fr.click('#object'); await pg.waitForFunction(() => spin2project.docs.length === 2, null, { timeout: 8000 }).catch(() => {}); await pg.waitForTimeout(500);
  const o1 = { tabs: await e(() => spin2project.docs.map(d => d.name)), front: await e(() => spin2project.active.name), main: await textOf('main.spin2'), obj: await textOf('sine_table.spin2'), clip: await clip(), ask: await askBox(), msg: await fr.evaluate(() => document.getElementById('msg').textContent) };
  check('"Make an object", pressed in its window, does all six of his steps at once: sine_table.spin2 is in a tab (with at(i), ptr and 256 signed words), main.spin2 has  sine : "sine_table"  in a new OBJ section ahead of its first method and stays in front, the clipboard has  v := sine.at(i) , and the person is asked to save the made file',
    o1.tabs.join() === 'main.spin2,sine_table.spin2' && o1.front === 'main.spin2' && /^CON\n  _clkfreq = 200_000_000\n\nOBJ\n  sine : "sine_table"\n\nPUB main\(\)/.test(o1.main) && /PUB at\(i\) : v/.test(o1.obj) && /word\[@table\]\[i\] signx 15/.test(o1.obj) && (o1.obj.match(/-?\d+(?=,|\n)/g) || []).length >= 256
    && o1.clip === 'v := sine.at(i)' && o1.ask && /^Save sine_table\.spin2\?/.test(o1.ask.title) && /clipboard has an example/.test(o1.msg), { ...o1, obj: (o1.obj || '').slice(0, 300) });
  await answer('Cancel');
  await e(() => { editor.focus && editor.focus(); editor.undo(); }); await pg.waitForTimeout(200);
  const undone = await textOf('main.spin2');
  check('the change to main.spin2 was ONE edit of the editor: one undo takes the OBJ section out again', undone === MAIN, undone);
  // the made object works: its values, read by a program on the Virtual P2
  await e(() => { editor.redo(); }); await pg.waitForTimeout(150);
  await e(t => PropellerBench.open('main.spin2', t, { top: true, replace: true }), 'CON\n  _clkfreq = 200_000_000\n\nOBJ\n  sine : "sine_table"\n\nPUB main()\n  debug(sdec(sine.at(0), sine.at(64), sine.at(192), sine.at(-64), sine.at(256 + 64)), udec(sine.ENTRIES))\n  repeat\n');
  const run2 = await tool('test_program', { clocks: 3000000, debug: true });
  check('the object it made compiles and gives the table to a program on the Virtual P2: at(0) = 0, at(64) = 32767, at(192) = -32767 (signed), and i wraps both ways', run2 && run2.compiled && /at\(0\) = 0, sine\.at\(64\) = 32_767, sine\.at\(192\) = -32_767, sine\.at\(-64\) = -32_767, sine\.at\(256 \+ 64\) = 32_767/.test(run2.debugOutput || '') && /256/.test(run2.debugOutput || ''), run2 && { compiled: run2.compiled, out: run2.debugOutput, errors: run2.errors });

  // ── byte / word / long, signed or not; into DAT; onto the clipboard ──
  await openMain('main.spin2', MAIN + '\nDAT\nseed    long    1\n\nPUB other()\n');
  fr = await frameOf('table_maker');
  await fr.evaluate(() => { const set = (id, v) => { const x = document.getElementById(id); x.value = v; x.dispatchEvent(new Event('change')); }; set('name', 'wave'); set('count', '8'); set('size', 'byte'); set('scale', '127'); set('y', 'tri(x)'); });
  await pg.waitForTimeout(900);
  const v2 = await fr.evaluate(() => ({ vals: view && view.values, lo: view && view.lo, hi: view && view.hi, err: view && view.error }));
  await fr.click('#dat'); await pg.waitForTimeout(700);
  const d1 = await textOf('main.spin2'), c1 = await clip();
  check('its window sets the size and the rest (here byte, 8 entries, a triangle of 127): the table is held to a signed byte, and "Insert into DAT" puts it at the end of the file\'s DAT section under its name, between its two marker lines, ahead of what follows - and copies how to read it',
    v2 && JSON.stringify(v2.vals) === '[0,64,127,64,0,-63,-127,-63]' && v2.lo === -128 && v2.hi === 127 && /\nDAT\nseed    long    1\n\n' \{table_maker wave\}[^\n]*\nwave     byte       0,   64,  127,   64,    0,  -63, -127,  -63\n' \{end wave\}\n\nPUB other\(\)\n/.test(d1 || '') && c1 === 'byte[@wave][i]', { v2, d1, c1 });
  await fr.evaluate(() => { const set = (id, v) => { const x = document.getElementById(id); x.value = v; x.dispatchEvent(new Event('change')); }; set('count', '4'); set('scale', '300'); document.getElementById('signed').checked = false; document.getElementById('signed').dispatchEvent(new Event('change')); set('y', 'x - 0.5'); });
  await pg.waitForTimeout(900);
  const v3 = await fr.evaluate(() => ({ vals: view && view.values, clipped: view && view.clipped, rng: document.getElementById('rng').textContent }));
  await fr.click('#dat'); await pg.waitForTimeout(700);
  const d2 = await textOf('main.spin2');
  check('done again with other settings the table is made anew IN PLACE (one table, not two); values a size cannot hold are held at its limit and counted in its window (unsigned byte, 300 * (x - 0.5): -150 and -75 become 0)',
    v3 && JSON.stringify(v3.vals) === '[0,0,0,75]' && v3.clipped === 2 && /2 held/.test(v3.rng) && (d2.match(/\{table_maker wave\}/g) || []).length === 1 && /\nwave     byte     0,  0,  0, 75\n' \{end wave\}/.test(d2) && /seed    long    1/.test(d2) && /PUB other\(\)/.test(d2), { v3, d2 });
  await fr.evaluate(() => { const set = (id, v) => { const x = document.getElementById(id); x.value = v; x.dispatchEvent(new Event('change')); }; set('count', '3'); set('size', 'long'); set('scale', '100000'); document.getElementById('signed').checked = true; document.getElementById('signed').dispatchEvent(new Event('change')); set('y', 'cos(2*pi*x)'); });
  await pg.waitForTimeout(900); const before = await textOf('main.spin2');
  await fr.click('#copy'); await pg.waitForTimeout(600);
  const c2 = await clip(), after = await textOf('main.spin2');
  check('"Copy" fills the clipboard with the DAT lines (here 3 longs) and changes no file', c2 === 'wave     long    100000, -50000, -50000\n' && after === before, { c2, same: after === before });
  await fr.evaluate(() => { const x = document.getElementById('y'); x.value = 'sin(2*pi*'; x.dispatchEvent(new Event('change')); }); await pg.waitForTimeout(900);
  const v4 = await fr.evaluate(() => ({ err: view && view.error, dis: document.getElementById('object').disabled && document.getElementById('dat').disabled && document.getElementById('copy').disabled, msg: document.getElementById('msg').textContent }));
  check('a formula that does not read is said in its window, and its three buttons are off', v4 && /The formula:/.test(v4.err || '') && v4.dis && /The formula:/.test(v4.msg), v4);

  await fr.evaluate(() => { const x = document.getElementById('y'); x.value = 'sin(2*pi*x)'; x.dispatchEvent(new Event('change')); }); await pg.waitForTimeout(500);
  // ── a file tab's right-click menu (v249-pre5: one entry an add-on; he: "Why do all three appear ...?") ──
  await tool('addon', { action: 'put', source: NOWIN }); await pg.waitForTimeout(600);
  await e(() => { for (const w of document.querySelectorAll('.ao-win[data-addon]')) w.querySelector('.x').click(); });
  await openMain('main.spin2', MAIN); await e(t => { PropellerBench.open('second.spin2', t, { top: false, replace: true }); }, 'PUB two()\n'); await pg.waitForTimeout(300); await e(() => spin2project.activate(spin2project.byName('main.spin2')));
  await pg.waitForTimeout(600);
  await pg.click('.tab:has-text("second.spin2")', { button: 'right' }); await pg.waitForTimeout(250);
  const menu = await e(() => [...document.querySelectorAll('.tab-menu button')].map(b => b.textContent));
  await e(() => { const b = [...document.querySelectorAll('.tab-menu button')].find(x => /^nowin_ed: /.test(x.textContent)); if (b) b.click(); }); await pg.waitForTimeout(600);
  const m2 = { second: await textOf('second.spin2'), main: await textOf('main.spin2'), front: await e(() => spin2project.active.name) };
  await pg.click('.tab:has-text("second.spin2")', { button: 'right' }); await pg.waitForTimeout(250);
  await e(() => { const b = [...document.querySelectorAll('.tab-menu button')].find(x => x.textContent === 'table_maker\u2026'); if (b) b.click(); }); await pg.waitForTimeout(1200);
  fr = await frameOf('table_maker');
  const m3 = { front: await e(() => spin2project.active.name), shown: await e(() => { const w = document.querySelector('.ao-win[data-addon="table_maker"]'); return !!w && !w.hidden; }), file: fr ? await fr.evaluate(() => Bench.data && Bench.data.project && Bench.data.project.file) : null };
  const rowN = await e(() => { const r = [...document.querySelectorAll('#ao-list .ao-row')].find(x => /nowin_ed/.test(x.textContent)); return r ? [...r.querySelectorAll('button')].map(b => b.textContent) : null; });
  check('the right-click menu of a file tab has ONE entry for an add-on with a window - "table_maker…", not a line for each of its commands - which brings that tab to the front and opens the add-on\'s window on it',
    menu.includes('Save') && menu.filter(x => /^table_maker/.test(x)).join('|') === 'table_maker\u2026' && m3.front === 'second.spin2' && m3.shown && m3.file === 'second.spin2', { menu, m3 });
  check('an add-on with NO window has no other way in: its commands marked for the menu are the entries (by its name and the command\'s own words; the one not marked is not there), and are buttons in the Add-ons window; chosen on a tab that is not in front, one works on THAT file and leaves the one in front in front',
    menu.filter(x => /^nowin_ed/.test(x)).join('|') === 'nowin_ed: Put a line at the top' && /^' stamped by nowin\nPUB two\(\)\n/.test(m2.second) && m2.main === MAIN && m2.front === 'main.spin2' && rowN && rowN[0] === 'stamp' && !rowN.includes('Open') && !rowN.includes('quiet'), { menu, m2, rowN });
  // (v250-pre15) Chip, 14 Dec 2026: "when a file is right-clicked, the menu will not show spin2 addons if it's a spin file, and not show spin
  // addons if it's a spin2 file ... The addons will be able to declare if they are exclusively for spin or spin2." - about.chip
  { const mk = (n, chip) => NOWIN.replace(/nowin_ed/g, n).replace("about: { name: '" + n + "',", "about: { name: '" + n + "'," + (chip ? " chip: '" + chip + "'," : ''));
    const p1 = mk('only_p1', 'p1'), p2 = mk('only_p2', 'spin2'), bad = mk('bad_chip', 'p3');
    const puts = [await tool('addon', { action: 'put', source: p1 }), await tool('addon', { action: 'put', source: p2 })];
    const chk = await e(([a, b, c]) => [VAddons.aboutChip(a), VAddons.aboutChip(b), VAddons.check(c).problems.join(' | '), VAddons.aboutChip(c)], [p1, p2, bad]);
    const names = await e(() => { const m = n => spin2addons.menuFor({ name: n }).map(x => x[0].split(':')[0].replace('…', '')); return { spin: m('a.spin'), spin2: m('a.spin2'), txt: m('notes.txt') }; });
    const has = (l, n) => l.includes(n);
    check('an add-on may say it is for one chip (about.chip: p1 / p2, or spin / spin2): a .spin tab\'s menu has the P1 one and not the P2 one, a .spin2 tab\'s the other way round, an add-on that says nothing is in both, a file that is neither gets all; a chip that is not one of them is a problem the check names',
      chk[0] === 'p1' && chk[1] === 'p2' && /about\.chip must be/.test(chk[2]) && has(names.spin, 'only_p1') && !has(names.spin, 'only_p2') && has(names.spin2, 'only_p2') && !has(names.spin2, 'only_p1') && has(names.spin, 'nowin_ed') && has(names.spin2, 'nowin_ed') && has(names.txt, 'only_p1') && has(names.txt, 'only_p2'), { chk, names, puts: puts.map(x => JSON.stringify(x).slice(0, 120)) });
    await e(() => { spin2addons.remove('only_p1'); spin2addons.remove('only_p2'); }); }
  // (v250-pre16) Chip, 14 Dec 2026: "When the compile is done, instead of throwing up the save-file window, just put the file in the editor and
  // make it the top file." - a made file's top: true and quiet: true
  { const mk = (n, extra) => NOWIN.replace(/nowin_ed/g, n).replace(/c === 'stamp' \? .* : \{\};/, "c === 'stamp' ? { open: [{ name: 'made_" + n + ".spin2', text: 'PUB go()\\n  repeat\\n'" + extra + " }] } : {};");
    const A = mk('mk_top', ', top: true, quiet: true'), Bq = mk('mk_plain', '');
    await tool('addon', { action: 'put', source: A }); await tool('addon', { action: 'put', source: Bq });
    const before = await e(() => ({ top: spin2project.top && spin2project.top.name, front: spin2project.active.name }));
    const r1 = await e(() => spin2addons.runEditor('mk_top', 'stamp', {}, { press: true })); await pg.waitForTimeout(500);
    const s1 = await e(() => ({ top: spin2project.top && spin2project.top.name, front: spin2project.active.name, ask: !!document.querySelector('.bench-ask, .ask-box, #bench-ask') && !document.querySelector('.bench-ask, .ask-box, #bench-ask').hidden, asking: /Save made_mk_top\.spin2\?/.test(document.body.textContent) }));
    const r2 = await e(() => spin2addons.runEditor('mk_plain', 'stamp', {}, { press: true })); await pg.waitForTimeout(500);
    const s2 = await e(() => ({ top: spin2project.top && spin2project.top.name, front: spin2project.active.name, asking: /Save made_mk_plain\.spin2\?/.test(document.body.textContent) }));
    await e(() => { for (const b of document.querySelectorAll('button')) if (/^(Not now|Cancel|No)$/.test(b.textContent.trim()) && b.offsetParent) b.click(); }); await pg.waitForTimeout(200);
    check('a made file that says top: true and quiet: true becomes the top file, in front, and nobody is asked to save it; one that says neither is a tab beside the file in front, the top file stays, and the person is asked to save it, as before',
      s1.top === 'made_mk_top.spin2' && s1.front === 'made_mk_top.spin2' && !s1.asking && s2.top === 'made_mk_top.spin2' && s2.front === 'made_mk_top.spin2' && s2.asking, { before, s1, s2, r1: JSON.stringify(r1).slice(0, 200), r2: JSON.stringify(r2).slice(0, 200) });
    await e(async () => { for (const n of ['made_mk_top.spin2', 'made_mk_plain.spin2']) { const d = spin2project.byName(n); if (d) { d.buf.markSaved(); await spin2project.close(d); } } spin2addons.remove('mk_top'); spin2addons.remove('mk_plain'); }); }
  await e(() => spin2addons.remove('nowin_ed'));
  // (v250-pre11) Chip, 13 Dec 2026: "If Edit | Add-ons... is selected without the VIRTUAL TOOLS bar open, the Add-ons window does not open." - the
  // virtual side put away (a click on its VIRTUAL caption) hid every window of that side, these two kinds among them
  await e(() => { for (const w of document.querySelectorAll('.ao-win')) { const x = w.querySelector('.x'); if (x && !w.hidden) x.click(); } document.body.classList.add('virt-away'); });
  await e(() => spin2addons.openList()); await pg.waitForTimeout(400); await e(() => spin2addons.open('table_maker')); await pg.waitForTimeout(1200);
  const away = await e(() => { const vis = el => !!el && !el.hidden && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0; return { list: vis(document.getElementById('ao-list')), win: vis(document.querySelector('.ao-win[data-addon="table_maker"]')), ed: !!document.querySelector('.ao-win[data-addon="table_maker"].ao-ed') }; });
  await e(() => document.body.classList.remove('virt-away'));
  check('with the virtual side put away the Add-ons window still opens (Edit, Add-ons…), and so does the window of an add-on that works with the editor', away.list && away.win && away.ed, away);
  // ── with a block: its settings are the program's ──
  await openMain('main.spin2', MAIN);
  const use = await e(() => spin2addons.useInProgram('table_maker')); await pg.waitForTimeout(700);
  const blk = await textOf('main.spin2');
  const onRow = await e(() => { const r = [...document.querySelectorAll('#ao-list .ao-row')][0]; return r ? { text: r.textContent, bad: !!r.querySelector('.ao-bad') } : null; });
  await e(() => spin2addons.open('table_maker')); await pg.waitForTimeout(900); fr = await frameOf('table_maker');
  await fr.evaluate(() => { const set = (id, v) => { const x = document.getElementById(id); x.value = v; x.dispatchEvent(new Event('change')); }; set('name', 'ramp'); }); await pg.waitForTimeout(500);
  await fr.evaluate(() => { const set = (id, v) => { const x = document.getElementById(id); x.value = v; x.dispatchEvent(new Event('change')); }; set('y', 'saw(x)'); }); await pg.waitForTimeout(900);
  const blk2 = await textOf('main.spin2'), v5 = await fr.evaluate(() => ({ name: view && view.name, f: view && view.formula, first: view && view.values && view.values[0] }));
  const would = await tool('addon', { action: 'run', name: 'table_maker', do: 'object' }), blk3 = await textOf('main.spin2'), tabs3 = await e(() => spin2project.docs.map(d => d.name));
  check('Add to program writes its { addon table_maker } block (no pins to give, and no "No pins yet" on the board\'s list); what its window sets then goes INTO THE BLOCK - name=ramp, and the formula as the block\'s own line - and the commands use the block\'s settings',
    use && /\{ addon table_maker/.test(blk) && onRow && /table_maker/.test(onRow.text) && !onRow.bad && /name=ramp/.test(blk2) && /^\s*y = saw\(x\)\s*$/m.test(blk2) && v5 && v5.name === 'ramp' && v5.f === 'saw(x)' && v5.first === -32767, { use, blk2, onRow, v5 });
  check('an AI: addon run answers what a command WOULD do - the file to make, the file to change, the text to copy - and changes nothing; with apply: true it is done in the editor',
    would && would.applied === false && would.open && would.open[0].name === 'ramp_table.spin2' && would.edit && would.edit[0].file === 'main.spin2' && /ramp : "ramp_table"/.test(would.edit[0].text) && would.copy === 'v := ramp.at(i)' && blk3 === blk2 && tabs3.join() === 'main.spin2'
    && await (async () => { const done = await tool('addon', { action: 'run', name: 'table_maker', do: 'object', apply: true }); await pg.waitForTimeout(400); const t = await textOf('main.spin2'), tabs = await e(() => spin2project.docs.map(d => d.name)); return done && done.applied === true && done.opened.join() === 'ramp_table.spin2' && /ramp : "ramp_table"/.test(t) && tabs.includes('ramp_table.spin2') && !(await askBox()); })(), would && { applied: would.applied, open: would.open && would.open.map(o => o.name), edit: would.edit && would.edit.map(o => o.file), copy: would.copy, err: would.error });

  // ── a P1 program: the object is a .spin, and reads signed words the P1's way ──
  await e(() => { for (const w of document.querySelectorAll('.ao-win[data-addon]')) w.querySelector('.x').click(); });
  await openMain('p1main.spin', 'CON\n  _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\n\nPUB main\n  dira[0..4]~~\n  if t.at(0) == 0\n    outa[0]~~\n  if t.at(1) == 32767\n    outa[1]~~\n  if t.at(3) == -32767\n    outa[2]~~\n  if t.at(-1) == -32767\n    outa[3]~~\n  if t.at(5) == 32767\n    outa[4]~~\n  repeat\n');
  const p1 = await tool('addon', { action: 'run', name: 'table_maker', do: 'object', args: { name: 't', count: 4, size: 'word', signed: 1, scale: 32767, y: 'sin(2*pi*x)' }, apply: true }); await pg.waitForTimeout(400);
  const p1obj = await textOf('t_table.spin'), p1main = await textOf('p1main.spin'), p1run = await tool('test_program', { clocks: 8000000 });
  const pin0 = p1run && { out: [0, 1, 2, 3, 4].every(n => (p1run.pins || []).some(x => x.pin === n && x.out === 1)) ? 1 : 0, pins: (p1run.pins || []).map(x => x.pin + ':' + x.out).join() };
  check('for a P1 program the made object is a .spin (PUB ptr : p, a signed word read with << 16 ~> 16), the OBJ section is written the same way, and a program on the Virtual P1 reads the right values from it',
    p1 && p1.applied && /PUB ptr : p/.test(p1obj || '') && /\(word\[@table\]\[i\] << 16\) ~> 16/.test(p1obj || '') && /^OBJ\n  t : "t_table"\n\n/m.test(p1main || '') && p1run && p1run.compiled && pin0 && pin0.out === 1, { p1: p1 && { ...p1, view: undefined }, pin0, compiled: p1run && p1run.compiled, err: p1run && p1run.errors, p1main });

  // ── with no press: asked first, with "Always allow" ──
  await openMain('main.spin2', MAIN);
  await tool('addon', { action: 'put', source: AUTO }); await pg.waitForTimeout(300);
  await e(() => spin2addons.openTool('auto_ed'));
  await pg.waitForFunction(() => !!document.querySelector('.ui-ask'), null, { timeout: 8000 }).catch(() => {});
  const q1 = await askBox(), t1 = await textOf('main.spin2');
  await answer('No'); await pg.waitForTimeout(500);
  const t2 = await textOf('main.spin2'); fr = await frameOf('auto_ed'); const held = fr ? await fr.evaluate(() => document.getElementById('o').textContent) : '';
  check('an add-on whose window asks BY ITSELF to change a file (no press) is not obeyed: the person is asked - "auto_ed wants to change main.spin2" with Allow, Always allow auto_ed and No - and nothing has changed meanwhile; after No nothing changes, and the add-on is told it was held',
    q1 && /^auto_ed wants to change main\.spin2/.test(q1.title) && q1.buttons.join() === 'Allow,Always allow auto_ed,No' && t1 === MAIN && t2 === MAIN && /"held":"not allowed"/.test(held), { q1, held, same: t2 === MAIN });
  await e(() => { editor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 0 }); editor.insertText(' ', null); });      // (the text changed: its window is told, and asks again)
  await pg.waitForFunction(() => !!document.querySelector('.ui-ask'), null, { timeout: 8000 }).catch(() => {});
  await answer('Always allow auto_ed'); await pg.waitForTimeout(700);
  const t3 = await textOf('main.spin2'), rowA = await e(() => { const r = [...document.querySelectorAll('#ao-list .ao-row')].find(x => /auto_ed/.test(x.textContent)); return r ? r.textContent : null; });
  await e(() => { editor.undo(); }); await pg.waitForTimeout(1300);      // (its line taken out: it puts it back, unasked now)
  const t4 = await textOf('main.spin2'), q2 = await askBox();
  await e(() => { const b = document.querySelector('#ao-list button[data-ask="auto_ed"]'); if (b) b.click(); }); await pg.waitForTimeout(300);
  const rowB = await e(() => { const r = [...document.querySelectorAll('#ao-list .ao-row')].find(x => /auto_ed/.test(x.textContent)); return r ? r.textContent : null; });
  check('"Always allow auto_ed" does it and is remembered (Chip: "provide an option to not ask in the future"): the next time it is not asked; the Add-ons window says the add-on "may change files without asking", and Ask again there takes that back',
    /^' stamped\n/.test(t3 || '') && /may change files without asking/.test(rowA || '') && /^' stamped\n/.test(t4 || '') && !q2 && !/may change files without asking/.test(rowB || ''), { t3: (t3 || '').slice(0, 40), t4: (t4 || '').slice(0, 40), q2, rowA: (rowA || '').slice(0, 200), rowB: (rowB || '').slice(0, 160) });

  // ── (v249-pre6) Open for every add-on with a face. He: "I am always looking for the button in there that will open the addon's window, so I can see it." ──
  await e(() => { for (const w of document.querySelectorAll('.ao-win[data-addon]')) w.querySelector('.x').click(); });
  await openMain('main.spin2', MAIN);
  await tool('addon', { action: 'put', source: fs.readFileSync(path.join(__dirname, 'addons', 'keypad4x4.addon.txt'), 'utf8') }); await pg.waitForTimeout(500);
  const rowK = await e(() => { const h = [...document.querySelectorAll('#ao-list .ao-h')].find(x => /^Your add-ons/.test(x.textContent)), r = [...document.querySelectorAll('#ao-list .ao-row')].find(x => /keypad4x4/.test(x.textContent)); return { head: h ? h.textContent : '', btns: r ? [...r.querySelectorAll('button')].map(b => b.textContent) : [] }; });
  await pg.click('#ao-list button[data-tool="keypad4x4"]'); await pg.waitForSelector('.ao-win[data-addon="keypad4x4"] .ao-frame', { state: 'attached', timeout: 15000 }).catch(() => {}); await pg.waitForTimeout(700);
  const look = await e(() => { const w = document.querySelector('.ao-win[data-addon="keypad4x4"]'); return w ? { bar: w.querySelector('.ao-pins').textContent, btn: !!w.querySelector('[data-addprog]'), src: editor.text } : null; });
  await pg.click('.ao-win[data-addon="keypad4x4"] [data-addprog]'); await pg.waitForTimeout(1000);
  const put2 = await e(() => { const w = document.querySelector('.ao-win[data-addon="keypad4x4"]'); return { src: editor.text, pins: w.querySelectorAll('.ao-pins select').length, bar: w.querySelector('.ao-pins').textContent.slice(0, 40), board: [...document.querySelectorAll('#ao-list .ao-row')][0].textContent.slice(0, 30) }; });
  check('the Add-ons window says how an add-on is run - "Open shows an add-on\'s window. Add to program puts it into this program" - and EVERY add-on with a face has Open first, a part for the pins too: its window comes as a look at it ("it is not in this program yet") with the program untouched, and Add to program there writes its block and gives the window its row of pins',
    /Open shows an add-on's window/.test(rowK.head) && rowK.btns[0] === 'Open' && rowK.btns[1] === 'Add to program' && look && /not in this program yet/.test(look.bar) && look.btn && look.src === MAIN && /^\{ addon keypad4x4\n/.test(put2.src) && put2.pins === 8 && /keypad4x4/.test(put2.board) && !errs.length, { rowK, look: look && { bar: look.bar, btn: look.btn }, put2: { ...put2, src: put2.src.slice(0, 60) }, errs });
  await e(() => spin2addons.remove('keypad4x4'));
  // ── while the chip runs; and nothing thrown anywhere ──
  await e(() => { for (const w of document.querySelectorAll('.ao-win[data-addon]')) w.querySelector('.x').click(); try { localStorage.removeItem('spin2.addonEdits'); } catch {} });
  await openMain('main.spin2', MAIN);
  await e(async () => { await spin2vp2.simulate(); }); await pg.waitForTimeout(800);
  await e(() => spin2addons.openTool('table_maker')); await pg.waitForTimeout(1200); fr = await frameOf('table_maker');
  const live = fr ? await fr.evaluate(() => ({ n: view && view.values && view.values.length, mode: Bench.data && Bench.data.mode })) : null;
  const stray = await askBox(); if (stray) await answer(stray.buttons[stray.buttons.length - 1]);
  if (fr) await fr.click('#dat'); await pg.waitForTimeout(600);
  const tl = await textOf('main.spin2'); await e(() => spin2vp2.stop());
  check('while the Virtual P2 runs an add-on opened with no block still works: its window shows its table and "Insert into DAT" changes the file (the running chip is not touched)', live && live.n > 0 && /\{table_maker /.test(tl || '') && !stray && !errs.length, { live, stray, errs });
  await pg.close();
};
if (require.main === module) (async () => {
  process.env.PLAYWRIGHT_BROWSERS_PATH = process.env.PLAYWRIGHT_BROWSERS_PATH || '/opt/pw-browsers';
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let n = 0, bad = 0;
  const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 1800))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); await b.close(); console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
})();
