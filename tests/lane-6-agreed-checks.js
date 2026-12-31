// Lane 6, v262-pre3: HIS WORDS OF 25 DEC 2026, 22:39 ("all agreed") AND 22:51 ("I agree with 1 through 7") - lane 6's to build (STYLE-GUIDE 11, at its end):
//  1. THE PORT BUTTON says the short name ("Prop Plug"); its hover carries the rest.            (src/ailink.js)
//  7. THE Edit MENU has Cut, Copy, Paste and Select all - the code's own four (lane 2's).       (index.html, src/app.js)
//  8. F1 ON A WORD looks it up for the chip of the FILE THE WORD IS IN, not the top file's.     (src/app.js)
//  9. AFTER Load RAM THE PORT STAYS OPEN AND LISTENING ON BOTH CHIPS.                           (src/download.js)
// Runs alone: node tests/lane-6-agreed-checks.js  (L6_PAGE=<a page> for another build)
const path = require('path');
module.exports = async function lane6AgreedChecks(ctx, DIST, check) {
  const errs = []; try { await ctx.grantPermissions(['clipboard-read', 'clipboard-write']); } catch (x) {}
  const fresh = async (fake, w) => { const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message)); await pg.setViewportSize({ width: w || 1366, height: 768 }); if (fake) await pg.addInitScript({ path: path.join(__dirname, 'fake-p2.js') });
    await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.PropellerBench && window.spin2project && window.spin2download && window.spin2serial); return pg; };

  // ── 1. THE PORT BUTTON ──
  { const pg = await fresh(), ev = (f, a) => pg.evaluate(f, a), wait = ms => pg.waitForTimeout(ms);
    await ev(() => PropellerBench.open('a.spin', 'PUB main\n  repeat\n', { top: true, replace: true })); await wait(300);
    const look = () => ev(() => { const rp = document.getElementById('tb-realport'); return { says: rp.textContent, width: +rp.getBoundingClientRect().width.toFixed(2), hover: rp.title, bar: document.getElementById('toolbar').offsetHeight, chip: document.body.dataset.chip }; });
    const none = await look(); await ev(() => { window.spin2serial.port = { getInfo: () => ({ usbVendorId: 0x0403, usbProductId: 0x6015 }) }; }); await pg.waitForFunction(() => /Plug/.test(document.getElementById('tb-realport').textContent), null, { timeout: 5000 }).catch(() => {}); await wait(100); const plug = await look();
    check('lane 6, his word 1: with a Prop Plug chosen the port button says "Prop Plug" (it said "Prop Plug (FTDI)", 119 px wide) and its hover goes on saying "Prop Plug (FTDI) 0403:6015"; a P1\'s top bar is ONE ROW at 1366 px with it (it took a second row: 67 px)',
      none.chip === 'p1' && none.says === 'no port \u25BE' && none.bar === 43 && plug.says === 'Prop Plug \u25BE' && /Prop Plug \(FTDI\) 0403:6015/.test(plug.hover) && plug.width < 90 && plug.bar === 43, { none, plug });
    await ev(() => { window.spin2serial.port = { getInfo: () => ({ usbVendorId: 0x1a86, usbProductId: 0x55d3 }) }; }); await pg.waitForFunction(() => /CH343/.test(document.getElementById('tb-realport').textContent), null, { timeout: 5000 }).catch(() => {}); const ch = await look();
    check('lane 6, his word 1: the other kinds say what they said - a CH343 "CH343", its hover with the numbers', ch.says === 'CH343 \u25BE' && /CH343 1a86:55d3/.test(ch.hover) && ch.bar === 43, ch);
    await ev(() => { window.spin2serial.port = null; }); await pg.close(); }

  // ── 7. THE Edit MENU ──
  try { const pg = await fresh(), ev = (f, a) => pg.evaluate(f, a), wait = ms => pg.waitForTimeout(ms);
    await ev(() => PropellerBench.open('e.spin2', 'PUB go() | x\n  x := 1\n  repeat\n', { top: true, replace: true })); await wait(300);
    const FOUR = ['edit-cut', 'edit-copy', 'edit-paste', 'edit-all'];
    const edit = async () => { await pg.click('#tbm-edit .tb-menu-btn'); await wait(180); const r = await ev(F => ({ all: [...document.querySelectorAll('#tbm-edit .tb-menu-pop button')].filter(x => x.offsetWidth).map(x => x.textContent.trim()), four: F.map(id => { const b = document.getElementById(id); return b ? [b.textContent.trim(), b.disabled, b.title, +getComputedStyle(b).opacity] : null; }) }), FOUR); await pg.keyboard.press('Escape'); await wait(80); return r; };
    // the code's own menu (lane 2's), opened by the keyboard in the code: its rows
    const code = async () => { await ev(() => window.editor.focus()); await pg.keyboard.press('Shift+F10'); await wait(200); const r = await ev(() => { const ms = [...document.querySelectorAll('.name-menu.bench-menu')].filter(m => m.offsetWidth), m = ms[ms.length - 1]; return m ? [...m.querySelectorAll('button')].map(b => [b.textContent.trim(), b.disabled, b.title]) : null; }); await pg.keyboard.press('Escape'); await wait(80); return r; };
    const same = (a, b) => !!a && !!b && a.every(r => !!r && b.some(q => q[0] === r[0] && q[1] === r[1] && q[2] === r[2]));
    const sel = (l0, c0, l1, c1) => ev(([l0, c0, l1, c1]) => { const ed = window.editor; ed.sel = { anchor: { line: l0, ch: c0 }, head: { line: l1, ch: c1 } }; ed.focus(); }, [l0, c0, l1, c1]);
    await sel(1, 2, 1, 2); const e0 = await edit(), c0 = await code();
    check('lane 6, his word 7: the Edit menu has Cut, Copy, Paste and Select all after Undo and Redo, before Find - with nothing selected they read "Cut this line", "Copy this line", "Paste", "Select all", THE SAME ROWS, DIMMING AND HOVERS as the code\'s own right-click menu (lane 2\'s)',
      e0.all.join('|') === 'Undo|Redo|Cut this line|Copy this line|Paste|Select all|Find / Replace\u2026|Diagram\u2026|Add-ons\u2026' && e0.four.every(r => r && !r[1]) && same(e0.four, c0), { e0, c0 });
    await sel(1, 2, 1, 8); const e1 = await edit(), c1 = await code();
    check('lane 6, his word 7: with text selected they read "Cut" and "Copy" (hover: "... the selected text ... (Ctrl+X)"), again the code\'s menu\'s own rows', e1.four[0][0] === 'Cut' && e1.four[1][0] === 'Copy' && /selected text.*Ctrl\+X/.test(e1.four[0][2]) && same(e1.four, c1), { e1, c1 });
    // Cut, Paste, Copy, Select all, each by a press on its row; the keyboard is back in the code after each
    const press = async id => { await pg.click('#tbm-edit .tb-menu-btn'); await wait(150); await pg.click('#' + id); await wait(250); return ev(() => ({ text: window.editor.text !== undefined ? window.editor.text : window.editor.buf.lines.join('\n'), inCode: !!(document.activeElement && document.activeElement.closest && document.activeElement.closest('#editor')), menu: !document.querySelector('#tbm-edit .tb-menu-pop').hidden, sel: window.editor.selectionText })); };
    const clip = () => ev(() => navigator.clipboard.readText().catch(() => '(refused)'));
    await sel(1, 2, 1, 8); const cut = await press('edit-cut'), clip1 = await clip();
    await sel(2, 2, 2, 2); await ev(() => navigator.clipboard.writeText('x := 2\n  ')); const pasted = await press('edit-paste');
    await sel(0, 0, 0, 3); const copied = await press('edit-copy'), clip2 = await clip();
    const all = await press('edit-all');
    check('lane 6, his word 7, each of the four does its work from the menu: Cut takes the selected "x := 1" out to the clipboard; Paste puts the clipboard in at the cursor; Copy puts "PUB" on the clipboard and changes nothing; Select all selects the whole file - after each the menu is shut and the keyboard is in the code',
      clip1 === 'x := 1' && !/x := 1/.test(cut.text) && cut.inCode && !cut.menu && /x := 2\n {2}repeat/.test(pasted.text) && pasted.inCode && clip2 === 'PUB' && copied.text === pasted.text && copied.inCode && all.sel === all.text && all.inCode && !all.menu, { cut, clip1, pasted, copied, clip2, all: { sel: all.sel.length, text: all.text.length } });
    await ev(() => window.editor.focus()); await pg.keyboard.press('Control+z'); await wait(120); await pg.keyboard.press('Control+z'); await wait(120); const undone = await ev(() => window.editor.buf.lines.join('\n'));
    check('lane 6, his word 7: Ctrl+Z takes the menu\'s Paste and Cut back as after the keys - the file is as it was', undone === 'PUB go() | x\n  x := 1\n  repeat\n', undone);
    // an empty file: nothing to cut, copy or select - dimmed, with the reason; and the keyboard alone
    await ev(() => PropellerBench.open('empty.spin2', '', { top: false })); await wait(250); await pg.click('#tabs .tab:has-text("empty.spin2") .tab-name'); await wait(200); const e2 = await edit(), c2 = await code();
    check('lane 6, his word 7, D + L: in a file with nothing in it Cut, Copy and Select all are dimmed - they LOOK dimmed too (opacity .45; Paste beside them is not) - and their hovers say why ("There is nothing to cut"), as in the code\'s own menu', e2.four[0][1] && e2.four[1][1] && e2.four[3][1] && e2.four[0][3] < 0.6 && e2.four[1][3] < 0.6 && e2.four[3][3] < 0.6 && e2.four[2][3] === 1 && /nothing to cut/i.test(e2.four[0][2]) && same(e2.four, c2), { e2, c2 });
    await pg.click('#tabs .tab:has-text("e.spin2") .tab-name'); await wait(200); await sel(1, 2, 1, 8); await ev(() => navigator.clipboard.writeText(''));
    await pg.keyboard.press('Control+m'); await wait(120); await pg.keyboard.press('ArrowRight'); await wait(150); await pg.keyboard.press('ArrowDown'); await wait(120);
    const kb = []; for (let i = 0; i < 4; i++) { kb.push(await ev(() => document.activeElement.textContent.trim())); if (i < 3) await pg.keyboard.press('ArrowDown'); } await pg.keyboard.press('Enter'); await wait(250); const kbClip = await clip(), kbIn = await ev(() => !!document.activeElement.closest('#editor'));
    check('lane 6, his word 7, J - the keyboard alone: Ctrl+M, Right to Edit, Down along Undo, Redo, Cut, Copy; Enter on Copy puts the selected text on the clipboard and the keyboard is back in the code', kb.join('|') === 'Undo|Redo|Cut|Copy' && kbClip === 'x := 1' && kbIn, { kb, kbClip, kbIn });
    await pg.close(); } catch (x) { check('lane 6, his word 7: the Edit menu\'s checks ran to their end', false, String(x && x.message || x)); }

  // ── 8. F1 ON A WORD ──
  { const pg = await fresh(), ev = (f, a) => pg.evaluate(f, a), wait = ms => pg.waitForTimeout(ms);
    const f1 = async (tab, line, ch) => { await ev(() => { try { window.spin2kb.close(); } catch (x) {} }); await pg.click(`#tabs .tab:has-text("${tab}") .tab-name`); await wait(200); await ev(([l, c]) => { const ed = window.editor; ed.sel = { anchor: { line: l, ch: c }, head: { line: l, ch: c } }; ed.focus(); }, [line, ch]); await wait(80);
      await pg.keyboard.press('F1'); await pg.waitForFunction(() => window.spin2kb.state && window.spin2kb.state.open && !!window.spin2kb.state.shown, null, { timeout: 40000 }).catch(() => {}); await wait(400);
      return ev(() => { const s = window.spin2kb.state; return { top: document.body.dataset.chip === 'p1' ? 'p1' : 'p2', kb: s.chip, query: s.query, shown: s.shown, first: s.results[0] && s.results[0].title }; }); };
    await ev(() => { PropellerBench.open('top.spin2', 'PUB go()\n  waitms(100)\n  repeat\n', { top: true, replace: true }); PropellerBench.open('old.spin', 'PUB main\n  waitcnt(cnt + 80_000)\n', { top: false }); }); await wait(400);
    const a = await f1('old.spin', 1, 4);
    check('lane 6, his word 8: old.spin in front, top.spin2 the top file, F1 on waitcnt - the Knowledge Base opens on the P1\'s pages and shows WAITCNT (it opened on the P2\'s and showed a page on compiler messages); the top file\'s chip is the P2 still',
      a.top === 'p2' && a.kb === 'p1' && a.query === 'waitcnt' && !!a.shown && a.shown.chip === 'p1' && /waitcnt/i.test(a.shown.path), a);
    const b = await f1('top.spin2', 1, 4);
    check('lane 6, his word 8: back in top.spin2, F1 on waitms - the window, still open on the P1\'s pages, turns to the P2\'s and shows a P2 page', b.kb === 'p2' && b.query === 'waitms' && !!b.shown && b.shown.chip === 'p2', b);
    // the other way round: a .spin the top file, a .spin2 in front
    await ev(() => { PropellerBench.open('p1top.spin', 'PUB main\n  repeat\n', { top: true, replace: true }); PropellerBench.open('new.spin2', 'PUB go()\n  waitms(100)\n', { top: false }); }); await wait(400);
    const c = await f1('new.spin2', 1, 4);
    check('lane 6, his word 8, the other way round: a .spin the top file (the app is on the P1), new.spin2 in front, F1 on waitms - the P2\'s pages', c.top === 'p1' && c.kb === 'p2' && !!c.shown && c.shown.chip === 'p2', c);
    await ev(() => { try { window.spin2kb.close(); } catch (x) {} }); await wait(100); await pg.click('#tb-kb'); await wait(500); const d = await ev(() => window.spin2kb.state && { open: window.spin2kb.state.open, kb: window.spin2kb.state.chip });
    check('lane 6, his word 8: the Knowledge Base\'s own button, with no word, opens it for the top file\'s chip as before (the P1 here)', !!d && d.open && d.kb === 'p1', d);
    await pg.close(); }

  // ── 9. AFTER Load RAM THE PORT STAYS OPEN AND LISTENING (the tests' simulated P2) ──
  { const res = {};
    for (const [key, dbg, baud] of [['plain', false, 'auto'], ['debug', true, 'auto'], ['slow', false, '115200']]) { const pg = await fresh(true), ev = (f, a) => pg.evaluate(f, a), wait = ms => pg.waitForTimeout(ms);
      await ev(() => PropellerBench.open('r.spin2', 'CON _clkfreq = 20_000_000\nPUB go()\n  repeat\n    debug("hi")\n    waitms(100)\n', { top: true, replace: true })); await wait(400);
      await ev(([d, b]) => { const c = document.querySelector('.tb-debug input'); if (c.checked !== d) c.click(); const s = document.getElementById('term-baud'); s.value = b; s.dispatchEvent(new Event('change', { bubbles: true })); }, [dbg, baud]);
      const look = () => ev(() => ({ said: document.getElementById('bp-status').textContent, open: window.spin2serial.isOpen, baud: window.spin2serial.baud, btn: document.getElementById('term-disconnect').textContent.trim(), st: document.getElementById('tb-realport').dataset.st, stop: !document.getElementById('tb-hwstop').disabled, term: document.getElementById('term-out').textContent, opens: window.__fakeP2.opens.slice(), resets: window.__fakeP2.resets }));
      await ev(() => window.spin2download.loadRam()); await pg.waitForFunction(() => /loaded into RAM/.test(document.getElementById('bp-status').textContent), null, { timeout: 30000 }).catch(() => {}); await wait(700); const after = await look();
      let off = null; if (key === 'plain') { await pg.evaluate(() => document.getElementById('term-disconnect').click()); await wait(400); off = await look(); await pg.evaluate(() => document.getElementById('term-disconnect').click()); await wait(500); }
      const on = await look(); await pg.click('#tb-hwstop'); await wait(900); const stopped = await look();
      res[key] = { after, off, on, stopped }; await ev(() => { const c = document.querySelector('.tb-debug input'); if (c.checked) c.click(); const s = document.getElementById('term-baud'); s.value = 'auto'; s.dispatchEvent(new Event('change', { bubbles: true })); }); await pg.close(); }
    const p = res.plain, d = res.debug, s = res.slow;
    check('lane 6, his word 9: after Load RAM on a P2 with DEBUG NOT ticked the port STAYS OPEN AND LISTENING - the status says "loaded into RAM - ... bytes in ... ms" with no "port released", the Terminal\'s button reads Disconnect, the port button shows it open, what the board prints is in the Terminal ("Hello from the P2"), and Stop is lit (the port was let go, the button read Connect and the line said "port released (Connect to listen)")',
      /loaded into RAM/.test(p.after.said) && !/released|Connect/.test(p.after.said) && p.after.open && p.after.btn === 'Disconnect' && p.after.st === 'open' && /Hello from the P2/.test(p.after.term) && p.after.stop, p.after);
    check('lane 6, his word 9: the port is opened ONCE for the load and kept - not opened again after it (a reopen can reset some boards), the chip reset once; with the Terminal\'s Baud at 115200 the load itself goes at 115200 and the port listens at it',
      p.after.opens.length === 1 && p.after.baud === 2000000 && p.after.resets === 1 && s.after.open && s.after.baud === 115200 && s.after.opens.length === 1 && s.after.opens[0] === 115200, { plain: [p.after.opens, p.after.baud, p.after.resets], slow: [s.after.opens, s.after.baud, s.after.resets] });
    check('lane 6, his word 9: Disconnect lets the port go and leaves the program running (the button reads Connect, "Serial port released"; the chip is not reset), Connect listens again; Stop still resets the chip and frees the port ("P2 stopped: its clock stopped ... the serial port released (v267-pre7: Stop puts the chip to rest)"), the button reads Connect and Stop stays ready (v267-pre8: a port is chosen)',
      !!p.off && !p.off.open && p.off.btn === 'Connect' && /released/.test(p.off.said) && p.off.resets === p.after.resets && p.on.open && p.on.btn === 'Disconnect' && !p.stopped.open && p.stopped.btn === 'Connect' && /P2 stopped: (?:idling in RCSLOW|its clock stopped).*serial port released/.test(p.stopped.said) && p.stopped.stop && p.stopped.resets === p.on.resets + 1, { off: p.off, on: p.on, stopped: p.stopped });
    check('lane 6, his word 9: with DEBUG ticked it is as it was - open, listening, "... DEBUG", Disconnect; one opening', /loaded into RAM.*DEBUG/.test(d.after.said) && d.after.open && d.after.btn === 'Disconnect' && d.after.opens.length === 1 && !d.stopped.open, d.after); }

  // ════ HIS WORD OF 25 DEC 22:51 ("I agree with 1 through 7"; STYLE-GUIDE 11, rules 11, 13, 16, 17, and W4, W9, W10 "by the guide") ════
  const clean = async () => { const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.message)); await pg.setViewportSize({ width: 1366, height: 768 }); await pg.addInitScript(() => { try { localStorage.clear(); } catch (x) {} window.__noDock = false; });      // (the suite's own context turns the automatic docking off for its older checks: these pages are a person's - a tool's window docks)
    await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.PropellerBench && window.spin2project && window.spin2help && window.spin2build); return pg; };
  // ── rule 11 (W18): File > Starter programs leaves the top file be ──
  { const pg = await clean(), ev = (f, a) => pg.evaluate(f, a), wait = ms => pg.waitForTimeout(ms);
    const look = () => ev(() => ({ tabs: [...document.querySelectorAll('#tabs .tab')].map(t => (t.classList.contains('top') ? 'TOP ' : '') + (t.classList.contains('on') ? 'front ' : '') + t.querySelector('.tab-name').textContent), chip: document.body.dataset.chip === 'p1' ? 'p1' : 'p2', says: document.getElementById('st-diag').textContent }));
    const starters = async () => { await ev(() => window.benchSay && window.benchSay('', 'ok', 0.01)); await wait(120); await pg.click('#tbm-file .tb-menu-btn'); await wait(100); await pg.click('#tbm-file button:has-text("Starter programs")'); await wait(450); return look(); };
    await ev(() => PropellerBench.open('mine.spin2', 'PUB go()\n  repeat\n', { top: true, replace: true })); await wait(300); const a = await starters();
    check('lane 6, his word of 22:51, rule 11: with a person\'s own program the top file, File > Starter programs OPENS the two starters and LEAVES THE TOP FILE BE (it made blink.spin2 the top file); the status line says what was opened and that mine.spin2 is still the top file',
      a.tabs[0] === 'TOP mine.spin2' && a.tabs.some(t => /blink\.spin2$/.test(t)) && a.tabs.some(t => /blink\.spin$/.test(t)) && a.tabs.filter(t => /^TOP/.test(t)).length === 1 && /blink\.spin2?\b.* and blink\.spin2?\b.* are open\. mine\.spin2 is still the TOP file: to build a starter, double-click its tab\./.test(a.says), a);
    await ev(() => PropellerBench.open('mine.spin', 'PUB go\n  repeat\n', { top: true, replace: true })); await wait(300); const b = await starters();
    check('lane 6, rule 11, a P1 program alike: mine.spin stays the top file and the app stays on the P1 (it turned to the P2); a second press says the same and changes nothing', b.tabs[0] === 'TOP mine.spin' && b.chip === 'p1' && /mine\.spin is still the TOP file/.test(b.says) && JSON.stringify((await starters()).tabs) === JSON.stringify(b.tabs), b);
    await pg.close(); const p2 = await clean(), ev2 = (f, a) => p2.evaluate(f, a);
    await ev2(() => PropellerBench.open('Untitled.spin2', '', { top: true, replace: true })); await p2.waitForTimeout(300); const c0 = await ev2(() => [...document.querySelectorAll('#tabs .tab .tab-name')].map(t => t.textContent));
    await p2.click('#tbm-file .tb-menu-btn'); await p2.waitForTimeout(100); await p2.click('#tbm-file button:has-text("Starter programs")'); await p2.waitForTimeout(450);
    const c = await ev2(() => ({ tabs: [...document.querySelectorAll('#tabs .tab')].map(t => (t.classList.contains('top') ? 'TOP ' : '') + t.querySelector('.tab-name').textContent), says: document.getElementById('st-diag').textContent }));
    check('lane 6, rule 11, the one exception: when the only file open is an empty Untitled, blink.spin2 takes its place and is the top file, as before', c0.join() === 'Untitled.spin2' && c.tabs.some(t => t === 'TOP blink.spin2') && !c.tabs.some(t => /Untitled/.test(t)) && !/still the TOP file/.test(c.says), { c0, c });
    await p2.close(); }
  // ── rule 13 (W17): a P1 program in a .spin2 file ──
  { const pg = await clean(), ev = (f, a) => pg.evaluate(f, a), wait = ms => pg.waitForTimeout(ms);
    const HINT = 'This looks like a Propeller 1 program: a P1 program is a .spin file.';
    const build = async (name, text) => { await ev(([n, t]) => PropellerBench.open(n, t, { top: true, replace: true }), [name, text]); await wait(250); await ev(() => spin2build.compile()); await pg.waitForFunction(n => new RegExp(n.replace('.', '\\.')).test(document.getElementById('bp-status').textContent) && /error|bytes/.test(document.getElementById('bp-status').textContent), name, { timeout: 30000 }).catch(() => {}); await wait(300); await ev(() => spin2build.setView('messages')); await wait(150);
      return ev(() => ({ status: document.getElementById('bp-status').textContent, rows: [...document.querySelectorAll('#bp-body .bp-row.error')].map(r => r.textContent), marks: (window.editor.diagnostics || []).map(d => d.message) })); };
    // (dira[16], outa[16] and x~~ are Spin2 too and compile: the line is for a compile that FAILS - here on waitcnt, which the P2 has not)
    const signs = { 'a PUB with no ()': 'PUB main\n  repeat\n', 'dira[..]': 'PUB main()\n  dira[16] := 1\n  waitcnt(cnt + 1)\n', 'outa[..]': 'PUB main()\n  outa[16] := 1\n  waitcnt(cnt + 1)\n', '~~': 'PUB main() | x\n  x~~\n  waitcnt(cnt + 1)\n' }, got = {};
    for (const k in signs) got[k] = await build('s1.spin2', signs[k]);
    check('lane 6, his word of 22:51, rule 13: a .spin2 that fails to compile and shows plain Spin1 - each of the four signs alone: a PUB with no (), dira[..], outa[..], ~~ - has under its first error the second line "This looks like a Propeller 1 program: a P1 program is a .spin file."',
      Object.keys(signs).every(k => got[k].rows.length >= 1 && got[k].rows[0].endsWith('\n' + HINT) && got[k].rows.filter(r => r.includes(HINT)).length === 1), got);
    const plain = await build('s2.spin2', 'PUB go() | x\n  x := := 1\n  waitcnt(cnt + 1)\n'), inNote = await build('s3.spin2', "PUB go() | x   ' dira[16]~~ in a note, and \"outa[1]\" in a string below\n  x := := 1\n  debug(\"outa[1]~~\")\n  repeat\n"), good = await build('s4.spin2', 'PUB go() | x\n  x := 1\n  repeat\n');
    check('lane 6, rule 13, ONLY on those signs: a .spin2 that fails without any of the four (a Spin2 mistake, and waitcnt alone) has no such line; the signs inside a comment or a string do not count; a .spin2 that compiles says nothing of it', plain.rows.length >= 1 && !plain.rows.some(r => r.includes('Propeller 1')) && inNote.rows.length >= 1 && !inNote.rows.some(r => r.includes('Propeller 1')) && !good.rows.length && !/Propeller 1/.test(good.status), { plain, inNote, good: good.status });
    const p1 = await build('s5.spin', 'PUB main\n  dira[16]~~\n  x := := 1\n');
    check('lane 6, rule 13: a .spin file that fails (a P1 program in its own kind of file) has no such line', p1.rows.length >= 1 && !p1.rows.some(r => r.includes('Propeller 1 program')), p1);
    await pg.close(); }
  // ── rule 16 (W19): the guide docked alone fills its column's height ──
  { const pg = await clean(), ev = (f, a) => pg.evaluate(f, a), wait = ms => pg.waitForTimeout(ms);
    await ev(() => { spin2help.open(0); const el = document.getElementById('gs-win'); if (!el.classList.contains('docked')) spin2dock.dock(el, true); }); await wait(600);
    const m = () => ev(() => { const d = document.getElementById('dock').getBoundingClientRect(), g = document.getElementById('gs-win').getBoundingClientRect(); return { column: Math.round(d.height), guide: Math.round(g.height), under: Math.round(d.bottom - g.bottom), over: Math.round(g.top - d.top), scroll: document.documentElement.scrollHeight > innerHeight }; });
    const alone = await m(); await ev(() => { spin2kb.open(); }); await wait(500); await ev(() => { try { spin2dock.dock(document.getElementById('kb-win'), true); } catch (x) {} }); await wait(900); const two = await m();
    await pg.click('#gs-win .vp2-analog-head .mon-title'); await wait(300); const opened = await m();
    await ev(() => { try { spin2kb.close(); } catch (x) {} }); await wait(600); const again = await m();
    check('lane 6, his word of 22:51, rule 16: Getting Started docked ALONE in its column fills the column\'s height (it was 600 px with 97 px of nothing under it) - the same margin under it as over it, the page not scrolling; with the Knowledge Base docked in the column it is SHORT (rule 20) and, opened whole by its title bar, its own 600 px; alone again it fills again',
      alone.guide > 600 && alone.under === alone.over && alone.under <= 8 && !alone.scroll && two.guide < 220 && opened.guide === 600 && again.guide === alone.guide, { alone, two, opened, again });
    await pg.close(); }
  // ── rule 17 (W3), W4, W10: "Show me" on a row inside a menu; the Board button; the smaller glow on the bar ──
  { const pg = await clean(), ev = (f, a) => pg.evaluate(f, a), wait = ms => pg.waitForTimeout(ms);
    const ring = () => ev(() => { const r = document.querySelector('.gs-ring'), q = r ? r.getBoundingClientRect() : null; return { ring: q ? [Math.round(q.left), Math.round(q.top), Math.round(q.right), Math.round(q.bottom)] : null, cls: r ? r.className : '', spread: r ? getComputedStyle(r).animationName : '', open: [...document.querySelectorAll('#toolbar .tb-menu-pop')].filter(p => !p.hidden).map(p => p.parentNode.id) }; });
    const box = sel => ev(s => { const e = document.querySelector(s); if (!e || !e.getClientRects().length) return null; const q = e.getBoundingClientRect(); return [Math.round(q.left), Math.round(q.top), Math.round(q.right), Math.round(q.bottom)]; }, sel);
    const round = (r, b) => !!r && !!b && r[0] <= b[0] && r[1] <= b[1] && r[2] >= b[2] && r[3] >= b[3] && b[0] - r[0] <= 6 && r[2] - b[2] <= 6 && b[0] - r[0] === r[2] - b[2] && b[1] - r[1] === r[3] - b[3];      // (round it, and evenly)
    // the guide's own steps: the selectors it rings (src/help.js)
    const sels = await ev(() => { spin2help.open(0); const out = {}; for (const t of (window.spin2help.topics || [])) for (const st of (t.steps || t.s || [])) if (Array.isArray(st) && st[1]) out[String(st[0]).replace(/<[^>]+>/g, '').slice(0, 40)] = st[1]; return out; });
    await ev(() => { const el = document.getElementById('gs-win'); if (el.classList.contains('docked')) spin2dock.float ? spin2dock.float(el) : 0; });
    const tried = {};
    for (const [name, sel, row, row2, menu] of [['add', '#bp-files && #bp-folder', '#bp-files', '#bp-folder', 'tbm-file'], ['newP1', '#tbm-file [data-cmd="newP1"]', '#tbm-file [data-cmd="newP1"]', null, 'tbm-file'], ['diagram', '#tbm-edit [data-cmd="diagram"]', '#tbm-edit [data-cmd="diagram"]', null, 'tbm-edit'], ['appmap', '#appmap-btn', '#appmap-btn', null, 'tbm-view']]) {
      const ok = await ev(s => spin2help.show(s), sel); await wait(300); const r = await ring(), b1 = await box(row), b2 = row2 ? await box(row2) : b1; tried[name] = { ok, r, b1, b2, good: ok && r.open.join() === menu && !!b1 && !!b2 && round(r.ring, [Math.min(b1[0], b2[0]), Math.min(b1[1], b2[1]), Math.max(b1[2], b2[2]), Math.max(b1[3], b2[3])]) }; }
    check('lane 6, his word of 22:51, rule 17: "Show me" on a row inside a menu OPENS THE MENU AND RINGS THE ROW - Add files... with Choose folder... (one ring round the two), New .spin (P1), Edit\'s Diagram..., View\'s App map: each time that menu alone is open and the ring lies round the row itself (it lay round the menu\'s button, the menu shut)', Object.values(tried).every(t => t.good), tried);
    const inHelp = await ev(() => { const src = document.getElementById('gs-win') ? [...document.querySelectorAll('#gs-win .gs-t')].length : 0; return src; });
    // the menu is the person's: Esc shuts it and the ring goes with it; left alone, the guide shuts it when the ring goes
    await ev(() => spin2help.show('#appmap-btn')); await wait(250); await pg.keyboard.press('Escape'); await wait(250); const esc = await ring();
    await ev(() => spin2help.show('#tbm-file [data-cmd="newP1"]')); await wait(250); const open1 = await ring(); await wait(6300); const gone = await ring();
    check('lane 6, rule 17, A: Esc shuts the menu the guide opened and its ring goes with it; left alone, the ring goes after its six seconds and the guide shuts the menu again - nothing is left open', !esc.ring && !esc.open.length && open1.open.join() === 'tbm-file' && !!open1.ring && !gone.ring && !gone.open.length, { esc, open1, gone });
    // a press on the ringed row does it (the menu is a menu still): New .spin (P1) makes the file
    const n0 = await ev(() => document.querySelectorAll('#tabs .tab').length); await ev(() => spin2help.show('#tbm-file [data-cmd="newP1"]')); await wait(250); await pg.click('#tbm-file [data-cmd="newP1"]'); await wait(350); const after = await ring(), n1 = await ev(() => document.querySelectorAll('#tabs .tab').length);
    check('lane 6, rule 17: the ringed row is a row still - a press on it does it (New .spin (P1): one more tab), the menu shuts and the ring is gone', n1 === n0 + 1 && !after.ring && !after.open.length, { n0, n1, after });
    // W4 and W10
    await ev(() => spin2help.show('#tbm-board .tb-menu-btn')); await wait(300); const rb = await ring(), bb = await box('#tbm-board .tb-menu-btn'), grp = await box('#tbg-real');
    await ev(() => spin2help.show('#tbm-file')); await wait(300); const rf = await ring(), bf = await box('#tbm-file .tb-menu-btn'), brand = await ev(() => Math.round(document.querySelector('#toolbar .brand').getBoundingClientRect().right));
    await ev(() => spin2help.show('#tabs')); await wait(300); const rt = await ring();
    const step92 = await ev(() => { const g = document.getElementById('gs-win'); return g ? 1 : 0; });
    check('lane 6, W4 and W10 ("by the guide"): for "the REAL group\'s Board menu" the ring is round the Board button, not round the whole REAL group; a ring on the top bar stands 3 px from its button with the smaller glow (class on-bar) and round File it no longer lies over the brand\'s "P2" (the ring begins right of where the brand ends); a ring elsewhere is as it was',
      round(rb.ring, bb) && rb.ring[2] - rb.ring[0] < (grp[2] - grp[0]) / 2 && /on-bar/.test(rf.cls) && rf.spread === 'gs-ring-bar' && bf[0] - rf.ring[0] === 3 && rf.ring[0] > brand && !/on-bar/.test(rt.cls) && rt.spread === 'gs-ring', { rb, bb, grp, rf, bf, brand, rt });
    // W9: the captions' hovers say what lit and dim mean
    const caps = async () => ev(() => [...document.querySelectorAll('#tbg-virtual .cap, #tbg-real .cap')].map(c => [c.textContent.trim(), c.classList.contains('off'), c.title]));
    const dim = await caps(); await pg.click('#tbg-virtual .cap'); await wait(600); const lit = await caps();
    check('lane 6, W9 ("by the guide"): the hovers of the words VIRTUAL and REAL say what lit and dim mean - dim: "Dim: its panels are put away. Click to show ..."; lit: "Lit: its panels are showing. Click to hide ..." - on both alike',
      dim.length === 2 && dim.every(c => c[1] ? /^Dim: its panels are put away\. Click to show /.test(c[2]) : /^Lit: its panels are showing\. Click to hide /.test(c[2])) && lit[0][1] === false && /^Lit: its panels are showing\. Click to hide /.test(lit[0][2]), { dim, lit });
    await pg.close(); }

  // ════ HIS WORD OF 26 DEC 01:20, having seen the two pictures: "B, with two things" (STYLE-GUIDE 11, rule 20) - the docked guide keeps its place ════
  { const pg = await clean(), ev = (f, a) => pg.evaluate(f, a), wait = ms => pg.waitForTimeout(ms);
    await ev(() => { spin2help.open(0); const el = document.getElementById('gs-win'); if (!el.classList.contains('docked')) spin2dock.dock(el, true); }); await wait(500);
    await pg.click('#tbg-virtual .tb-sim'); await pg.waitForFunction(() => window.spin2vp2.active, null, { timeout: 60000 }).catch(() => {}); await wait(900);
    const topic = i => ev(i => { const g = document.getElementById('gs-win'), t = [...g.querySelectorAll('.gs-t')][i], pk = g.querySelector('.gs-pick'); if (t && t.offsetWidth) t.click(); else { pk.value = String(i); pk.dispatchEvent(new Event('change', { bubbles: true })); } }, i).then(() => wait(250));
    const look = () => ev(() => { const d = document.getElementById('dock'), g = document.getElementById('gs-win'), dr = d.getBoundingClientRect(), gr = g.getBoundingClientRect(), vis = e => !!e && e.getClientRects().length > 0, q = s => g.querySelector(s);
      const steps = [...g.querySelectorAll('.gs-step')], seen = steps.filter(vis), rd = q('.gs-step.reading'), others = [...d.children].filter(c => c !== g && !c.hidden && c.getClientRects().length);
      return { cls: ['docked', 'gs-share', 'gs-short'].filter(c => g.classList.contains(c)).join(' '), top: Math.round(gr.top - dr.top), h: Math.round(gr.height), column: Math.round(dr.height), steps: steps.length, seen: seen.length, reading: rd ? steps.indexOf(rd) + 1 : 0, readingSeen: vis(rd), text: rd ? rd.textContent.replace(/\s+/g, ' ').slice(1, 30) : '', showMe: !!(rd && vis(rd.querySelector('.gs-show'))),
        hidden: ['.gs-list', '.gs-pick', '.gs-page h2', '.gs-lead', '.gs-foot label'].filter(s => vis(q(s))), back: [vis(q('.gs-back')), q('.gs-back').disabled, q('.gs-back').title], next: [vis(q('.gs-next')), q('.gs-next').textContent.trim(), q('.gs-next').title], where: q('.gs-where').textContent, h2: q('.gs-page h2').textContent,
        tip: q('.vp2-analog-head').title, tab: q('.mon-title').tabIndex, firstUnder: others.length ? Math.round(Math.min(...others.map(c => c.getBoundingClientRect().top)) - gr.bottom) : null, newest: null, scroll: document.documentElement.scrollHeight > innerHeight || document.documentElement.scrollWidth > innerWidth }; });
    const alone = await look();
    await topic(3); await ev(() => { const st = [...document.querySelectorAll('#gs-win .gs-step')].find(s => s.textContent.includes('Scope\u2026')); st.querySelector('p').click(); }); await wait(150); const pressed = await look();
    await pg.click('#vp2-scope'); await wait(1600); const sc = await look(), scTop = await ev(() => Math.round(document.getElementById('sc-win').getBoundingClientRect().top - document.getElementById('gs-win').getBoundingClientRect().bottom));
    check('lane 6, his word of 01:20, rule 20 (B): docked alone the guide is whole; the step that speaks of Scope... pressed and Scope... opened, the Scope docks under it and THE GUIDE KEEPS ITS PLACE at the top of the column and is SHORT - its title bar, THE STEP BEING READ (the one pressed: step 2, "Scope... is an oscilloscope") with its Show me, and Back / Next; the list of topics, the heading and the other steps are put away; the title bar says where ("4. See what the pins do · step 2 of 5"); the page does not scroll (it was: 95 px of the guide left, the step gone)',
      alone.cls === 'docked' && alone.h > 600 && alone.seen === alone.steps && alone.tab !== 0 && pressed.reading === 2 && sc.cls === 'docked gs-share gs-short' && sc.top === alone.top && sc.h < 200 && sc.seen === 1 && sc.reading === 2 && sc.readingSeen && /^Scope/.test(sc.text) && sc.showMe && sc.hidden.length === 0 && sc.back[0] && sc.next[0] && /^4\. See what the pins do \u00B7 step 2 of 5$/.test(sc.where) && !sc.scroll, { alone, pressed, sc });
    check('lane 6, rule 20, its last sentence: the window that docked comes into view RIGHT UNDER THE GUIDE - the Scope begins 8 px under the guide\'s lower edge (nothing of src/dock.js is touched: the guide sets the column once the dock has brought the window in)', scTop === 8 && sc.firstUnder === 8, { scTop, firstUnder: sc.firstUnder });
    // Back / Next go step by step while it is short; a topic's last step goes on to the next topic's first, its first back to the one before's last
    await pg.click('#gs-win .gs-next'); await wait(150); const n1 = await look();
    for (let i = 0; i < 2; i++) { await pg.click('#gs-win .gs-next'); await wait(120); } const n3 = await look(); await pg.click('#gs-win .gs-next'); await wait(200); const n4 = await look();
    await pg.click('#gs-win .gs-back'); await wait(200); const b1 = await look(); await pg.click('#gs-win .gs-back'); await wait(150); const b2 = await look();
    check('lane 6, rule 20: while short, Back / Next GO STEP BY STEP and their words say where - Next from step 2 shows step 3 ("Next: step 4 of 5", hover "On to step 4 of 5"); at the topic\'s last step Next names the next topic and a press shows that topic\'s FIRST step; Back from there shows the last step of the topic before, and Back again its step 4',
      n1.reading === 3 && n1.seen === 1 && /^Next: step 4 of 5/.test(n1.next[1]) && n1.next[2] === 'On to step 4 of 5' && n1.back[2] === 'Back to step 2 of 5' && n3.reading === 5 && /^Next: Stop, step and look inside/.test(n3.next[1]) && /^On to topic 5: /.test(n3.next[2]) && n4.reading === 1 && /^5\. Stop, step and look inside \u00B7 step 1 of /.test(n4.where) && /^Back to the last step of topic 4: See what the pins do$/.test(n4.back[2]) && b1.reading === 5 && /^4\. See what the pins do \u00B7 step 5 of 5$/.test(b1.where) && b2.reading === 4 && [n1, n3, n4, b1, b2].every(x => x.seen === 1 && x.readingSeen && x.top === sc.top), { n1, n3, n4, b1, b2 });
    // a Show me in the short guide rings as ever; a press on its words changes nothing but the step being read
    await pg.click('#gs-win .gs-step.reading .gs-show'); await wait(350); const ring = await ev(() => { const r = document.querySelector('.gs-ring'); return r ? Math.round(r.getBoundingClientRect().width) : 0; }); await pg.click('#gs-win .gs-step.reading .gs-show'); await wait(150);
    // the title bar: a click opens it whole, another makes it short again; the keyboard alike; the bar's own buttons are not that click
    const tipShort = (await look()).tip; await pg.click('#gs-win .vp2-analog-head .mon-title'); await wait(350); const whole = await look(), scTop2 = await ev(() => Math.round(document.getElementById('sc-win').getBoundingClientRect().top - document.getElementById('gs-win').getBoundingClientRect().top));
    await pg.click('#gs-win .vp2-analog-head .mon-title'); await wait(300); const short2 = await look();
    await ev(() => document.querySelector('#gs-win .mon-title').focus()); await pg.keyboard.press('Enter'); await wait(250); const kb1 = await look(); await pg.keyboard.press(' '); await wait(250); const kb2 = await look();
    check('lane 6, rule 20: A CLICK ON THE SHORT GUIDE\'S TITLE BAR OPENS IT WHOLE - its own 600 px, all its steps, the topics\' list, still held at the top of the column - and another makes it short again, on the step it was on; the hover says the click each way; with the keyboard the title is a stop of Tab and Enter or Space is the click; whole, Back / Next go by topics again; a Show me in the short guide rings its control',
      /^Click: open the guide whole/.test(tipShort) && whole.cls === 'docked gs-share' && whole.h === 600 && whole.top === sc.top && whole.seen === whole.steps && /^Click: make the guide short again/.test(whole.tip) && /^On to topic 5: /.test(whole.next[2]) && short2.cls === 'docked gs-share gs-short' && short2.reading === 4 && short2.seen === 1 && short2.tab === 0 && kb1.cls === 'docked gs-share' && kb2.cls === 'docked gs-share gs-short' && ring > 20, { tipShort, whole, short2, kb1: kb1.cls, kb2: kb2.cls, ring });
    // the Breadboard too: the guide still at the top, short; then both windows closed: alone, it is whole again and fills its column
    await topic(5); await pg.click('#vp2-breadboard'); await wait(1700); const three = await look(), bb = await ev(() => { const d = document.getElementById('dock').getBoundingClientRect(), r = document.getElementById('bb-win').getBoundingClientRect(), g = document.getElementById('gs-win').getBoundingClientRect(); return { whole: r.top >= g.bottom - 1 && r.bottom <= d.bottom + 1, h: Math.round(r.height) }; });
    await ev(() => { for (const id of ['sc-win', 'bb-win']) { const w = document.getElementById(id), x = w && w.querySelector('.vp2-analog-head .x, .vp2-analog-head button[title^="Close"], .vp2-analog-head .close'); if (x) x.click(); else if (w) w.hidden = true; } }); await wait(700); const back = await look();
    check('lane 6, rule 20, many as well as one: with the Scope AND the Breadboard docked the guide is still at the top, short, on its step ("Breadboard... opens it"), and the Breadboard that just docked is whole in sight under it; both closed, the guide is ALONE: whole again, filling its column (rule 16), its title no stop of Tab and its bar no hover',
      three.cls === 'docked gs-share gs-short' && three.top === sc.top && three.seen === 1 && /^Breadboard/.test(three.text) && bb.whole && back.cls === 'docked' && back.h === alone.h && back.seen === back.steps && back.tab !== 0 && back.tip === '' && !back.scroll, { three, bb, back });
    // floating, the guide is as it always was
    await ev(() => { const g = document.getElementById('gs-win'); const b = g.querySelector('.dock-btn'); if (b) b.click(); }); await wait(500); await pg.click('#vp2-scope'); await wait(1200); const fl = await look();
    check('lane 6, rule 20 is the DOCKED guide\'s: floating, with the Scope docked in the column, the guide is whole, its Back / Next go by topics, its title bar has no such click', !/docked/.test(fl.cls) && !/gs-short|gs-share/.test(fl.cls) && fl.seen === fl.steps && fl.tip === '' && /topic/.test(fl.next[2]), fl);
    await ev(() => { try { spin2vp2.stop(); } catch (x) {} }); await pg.close(); }

  // ════ HIS WORD OF 26 DEC 01:58 on Q6-11: "i agree" (STYLE-GUIDE 11, rule 21) - while a Virtual run lives, the Virtual side is the run's chip ════
  { const SRC = { p2: ['run.spin2', 'PUB go() | x\n  repeat\n    x := getrnd()\n    pinwrite(0 addpins 7, x)\n    waitms(100)\n'], p1: ['run.spin', 'PUB main\n  dira[16]~~\n  repeat\n    !outa[16]\n    waitcnt(cnt + 8_000_000)\n'] };
    const OTHER = { p2: ['other.spin', 'PUB main\n  repeat\n'], p1: ['other.spin2', 'PUB main()\n  repeat\n'] }, got = {};
    for (const run of ['p2', 'p1']) for (const door of ['New', 'Open', 'double click']) { const pg = await clean(), ev = (f, a) => pg.evaluate(f, a), wait = ms => pg.waitForTimeout(ms), oth = run === 'p2' ? 'p1' : 'p2';
      const look = () => ev(() => { const vis = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden', q = s => document.querySelector(s), v = window.spin2vp2, st = v.state;
        const pop = q('#tbm-vboard .tb-menu-pop'), was = pop.hidden; pop.hidden = false; const board = [...pop.querySelectorAll('button')].filter(vis).map(b => b.textContent.trim()); pop.hidden = was;
        return { chip: document.body.dataset.chip, vchip: document.body.dataset.vchip, top: window.spin2project.top && window.spin2project.top.name, live: v.active, runChip: v.active ? (st.chip === 'p1' ? 'p1' : 'p2') : null, sim: q('#toolbar .tb-sim').textContent.trim().replace(/^\W+/, ''), board, binTip: (q('#vp2-loadbin').title.match(/^Run a (P1 image|binary image file)/) || [])[1], vflash: q('#vp2-loadflash') ? q('#vp2-loadflash').textContent.trim() : null,
          realFlash: q('[data-cmd="loadFlash"]').textContent.trim(), p1debug: vis(q('#tb-p1debug')), brand: [...document.querySelectorAll('#toolbar .brand .p1-only, #toolbar .brand .p2-only')].filter(vis).map(e => e.textContent.trim()).join('') }; });
      await ev(([n, t]) => PropellerBench.open(n, t, { top: true, replace: true }), SRC[run]); await wait(300);
      await pg.click('#tbg-virtual .tb-sim'); await pg.waitForFunction(() => window.spin2vp2.active, null, { timeout: 90000 }).catch(() => {}); await wait(900); const a0 = await look();
      if (door === 'New') { await pg.click('#tbm-file .tb-menu-btn'); await wait(100); await pg.click(`#tbm-file [data-cmd="${oth === 'p1' ? 'newP1' : 'newP2'}"]`); }
      else if (door === 'Open') await ev(([n, t]) => window.spin2commands.openFiles([{ name: n, bytes: new TextEncoder().encode(t) }]), OTHER[run]);
      else { await ev(([n, t]) => PropellerBench.open(n, t, { top: false }), OTHER[run]); await wait(300); await pg.dblclick(`#tabs .tab:has-text("${OTHER[run][0]}") .tab-name`); }
      await wait(900); const a1 = await look();
      await pg.click('#tbg-virtual .tb-sim'); await pg.waitForFunction(() => !window.spin2vp2.active, null, { timeout: 30000 }).catch(() => {}); await wait(700); const a2 = await look();
      got[run + ', ' + door] = { a0, a1, a2 }; await pg.close(); }
    const P = { p2: { sim: 'Stop P2' /* (v263-pre7: named only while the top file is the other chip's; else Stop) */, runBtn: 'Run', board: /^Chips\u2026\|Boot from[^|]*\|Run binary file\u2026\|Load binary file\u2026$/, bin: 'binary image file', vflash: 'Load flash', real: 'Load Flash', brand: 'P2' }, p1: { sim: 'Stop P1', runBtn: 'Run', board: /^Run binary file\u2026\|Load binary file\u2026$/, bin: 'P1 image', vflash: 'Load EEPROM', real: 'Load EEPROM', brand: 'P1' } };
    const good = k => { const run = k.slice(0, 2), oth = run === 'p2' ? 'p1' : 'p2', { a0, a1, a2 } = got[k], R = P[run], O = P[oth];
      return a0.chip === run && a0.vchip === run && a0.live
        && a1.chip === oth && a1.vchip === run && a1.live && a1.runChip === run && a1.top !== a0.top                                   // the top file is the other chip's; the run goes on; the Virtual side is still the run's
        && a1.sim === R.sim && R.board.test(a1.board.join('|')) && a1.binTip === R.bin && (a1.vflash === null || a1.vflash.toLowerCase() === R.vflash.toLowerCase())
        && a1.realFlash === O.real && a1.p1debug === (oth === 'p1') && a1.brand === O.brand                                             // Compile and the REAL side follow the top file
        && !a2.live && a2.chip === oth && a2.vchip === oth && a2.sim === O.runBtn && O.board.test(a2.board.join('|')) && a2.binTip === O.bin; };
    const keys = Object.keys(got), bad = keys.filter(k => !good(k));
    check('lane 6, his word of 01:58, rule 21: WHILE A VIRTUAL RUN LIVES THE VIRTUAL SIDE IS THE RUN\'S CHIP - a P2 run and a .spin made the top file, a P1 run and a .spin2 made the top file, each by File > New, by Open and by a tab\'s double click (six cases): body[data-chip] turns to the top file\'s chip and body[data-vchip] STAYS THE RUN\'S; the run is not stopped; the VIRTUAL frame is the run\'s still (its button "Stop P2" / "Stop P1", its Board menu with or without Chips... and Boot from..., Run binary file...\'s hover) and so are the words this file writes on the Virtual side (Load flash / Load EEPROM); the REAL side follows the top file (Load Flash / Load EEPROM, the P1\'s Debug, the P2 / P1 beside the name); AT Stop the Virtual side turns to the top file\'s chip',
      keys.length === 6 && bad.length === 0, { bad, got: Object.fromEntries((bad.length ? bad : keys.slice(0, 1)).map(k => [k, got[k]])) });
    // with no run the two are one: the Virtual side's chip is the top file's, at once
    { const pg = await clean(), ev = (f, a) => pg.evaluate(f, a), wait = ms => pg.waitForTimeout(ms); const two = () => ev(() => [document.body.dataset.chip, document.body.dataset.vchip, window.spin2vchip()]);
      const s0 = await two(); await ev(() => PropellerBench.open('a.spin', 'PUB main\n  repeat\n', { top: true, replace: true })); await wait(300); const s1 = await two(); await ev(() => PropellerBench.open('b.spin2', 'PUB go()\n  repeat\n', { top: true, replace: true })); await wait(300); const s2 = await two();
      check('lane 6, rule 21: with no Virtual run the Virtual side\'s chip is the top file\'s, always set and turned with it at once (p2, p1, p2 as the top file goes .spin2, .spin, .spin2); window.spin2vchip() says the same', s0.join() === 'p2,p2,p2' && s1.join() === 'p1,p1,p1' && s2.join() === 'p2,p2,p2', { s0, s1, s2 });
      await pg.close(); } }

  check('lane 6, his words of 22:39, 22:51, 01:20 and 01:58: no page error', errs.length === 0, errs);
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] }), ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, permissions: ['clipboard-read', 'clipboard-write'] });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok || process.env.L6_SHORT ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2200))); };
  try { await module.exports(ctx, 'file://' + (process.env.L6_PAGE ? path.resolve(process.env.L6_PAGE) : path.join(__dirname, '..', 'dist', 'p2-bench.html')), check); } catch (x) { bad++; console.log('FAIL the file threw: ' + (x && x.stack || x)); }
  console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
