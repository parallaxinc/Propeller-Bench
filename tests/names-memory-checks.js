// (v260-pre7) rogloh's two ideas (Parallax forum, 22 Dec 2026), on both Virtual chips, stopped inside a called method:
// 1 a parameter, a result and a local are WRITTEN from their Values boxes (a P2 local was refused before: "not a cog's own");
// 2 a right click on a name gives a menu - Change its value..., Show in Memory, Copy its address - with Values on or off;
// 3 DBASE / VBASE / PBASE in the cog's panel open the Memory window at that address;
// 4 the Memory window NAMES what it shows: the stopped method's locals, its caller's, and the object's VAR, tinted and listed at the right;
// 5 a byte array that holds text is shown as the text; its pane has the text under its elements.
// Called from run.js; also alone: node tests/names-memory-checks.js
const path = require('path');
const P2 = `CON _clkfreq = 20_000_000
VAR long total
    byte msg[12]
    word w
PUB go() | i, k
  bytemove(@msg, string("Hello"), 6)
  w := $1234
  repeat i from 1 to 5
    total += twice(i)
  repeat
    k++
PRI twice(x) : r | t
  t := x * 2
  r := t
  longfill(@t, t, 1)
`;
const P1 = P2.replace('CON _clkfreq = 20_000_000', 'CON _clkmode = xtal1 + pll16x\n    _xinfreq = 5_000_000\n    pad = 0').replace('PUB go() |', 'PUB go |').replace('PRI twice(x) : r | t', 'PRI twice(x) : r | t').replace(/^CON .*\n.*\n.*\n/, m => m);
module.exports = async function namesMemoryChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message)); await pg.setViewportSize({ width: 1500, height: 950 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2values && window.spin2build && window.spin2sys && window.spin2memNames);
  for (const [who, ext, src, stopLine, memKind] of [['the Virtual P2', '.spin2', P2, 14, 'mem'], ['the Virtual P1', '.spin', P1.replace('    pad = 0\n', ''), 15, 'p1mem']]) {
    const lines = src.split('\n'), L = t => lines.findIndex(l => l.includes(t)) + 1, stop = L('  r := t');
    await pg.evaluate(async ([ext, src, stop]) => { if (spin2vp2.active) await spin2vp2.stop(); PropellerBench.open('nm' + ext, src, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50));
      editor.breakpoints.clear(); editor.toggleBreakpoint(stop - 1); if (spin2values.on) spin2values.toggle(); await spin2vp2.simulate({}); }, [ext, src, stop]);
    await pg.waitForFunction(() => spin2vp2.debug, null, { timeout: 30000 }).catch(() => {});
    // the place of a name on a line, in page pixels
    const at = (line, name) => pg.evaluate(([line, name]) => { const t = editor.buf.lines[line - 1], ch = t.search(new RegExp('\\b' + name + '\\b')), xs = editor.layout(line - 1).xs, r = editor.scroller.getBoundingClientRect();
      const y0 = editor.tops[line - 1], h = (editor.tops[line] !== undefined ? editor.tops[line] : y0 + 18) - y0; if (y0 < editor.scroller.scrollTop || y0 + h > editor.scroller.scrollTop + editor.scroller.clientHeight) editor.scroller.scrollTop = Math.max(0, y0 - 100);
      return { x: r.left + editor.gutterW + editor.padLeft + (xs[ch] + xs[ch + 1]) / 2 - editor.scroller.scrollLeft, y: r.top + y0 + h / 2 - editor.scroller.scrollTop }; }, [line, name]);
    const menu = async (line, name) => { const p = await at(line, name); await pg.mouse.click(p.x, p.y, { button: 'right' }); await pg.waitForSelector('.name-menu', { timeout: 4000 }).catch(() => {}); return pg.evaluate(() => { const m = document.querySelector('.name-menu'); return m ? { head: m.querySelector('.nm-h').textContent, items: [...m.querySelectorAll('button')].map(b => b.textContent + (b.disabled ? ' (off)' : '')) } : null; }); };
    const pick = k => pg.evaluate(k => { const b = document.querySelector(`.name-menu button[data-k="${k}"]`); if (b) b.click(); return !!b; }, k);
    const hubAt = (a, n) => pg.evaluate(async ([a, n]) => { const s = await spin2vp2.peekLive(); let v = 0; for (let i = n - 1; i >= 0; i--) v = v * 256 + s.hub[a + i]; return v; }, [a, n]);
    // 2 + 1: the menu with Values OFF, on the local t of twice (x = 1: t = 2) - then written to 77, and r := t gives 77 back to the caller
    const m1 = await menu(stop, 't'), addrT = m1 && +('0x' + ((/hub \$([0-9A-F]+)/.exec(m1.head) || [])[1] || '0'));
    check(who + ': a right click on a local (Values off) gives a menu that says its value and where it is, with Change its value, Show in Memory and Copy its address', !!m1 && /t = (2|\$00000002)\b/.test(m1.head) && addrT > 0 && /^Change its value/.test(m1.items[0]) && m1.items[1] === 'Show in Memory' && /^Copy its address \(\$/.test(m1.items[2]), m1);
    // (v260-pre30) a name after @ is the same variable: its value, its address and the three entries, not "has no value now"
    { const look = async (t, n) => { const m = await menu(L(t), n); const dis = await pg.evaluate(() => [...document.querySelectorAll('.name-menu button')].filter(b => b.disabled).length); await pg.keyboard.press('Escape'); return { m, dis }; };
      const v = await look('bytemove(@msg', 'msg'), l = await look('longfill(@t', 't');
      check(who + ': a right click on a name after @ - a VAR array, a local - gives the same menu as on the name alone: value, hub address, all three entries', !!v.m && /Hello/.test(v.m.head) && /hub \$/.test(v.m.head) && v.dis === 0 && !!l.m && /t = (2|\$00000002)\b/.test(l.m.head) && l.m.head === m1.head && l.dis === 0, { v, l });
      // (v260-pre31) the array's pane opened from the menu with Values off: what is written there is in the chip, and stays in the pane
      const bm = await menu(L('bytemove(@msg'), 'msg'), am = bm ? +('0x' + ((/hub \$([0-9A-F]+)/.exec(bm.head) || [])[1] || '0')) : 0; await pick('set'); await pg.waitForSelector('.arr-pane .arr-v[data-i="7"]', { timeout: 4000 }).catch(() => {}); await pg.waitForTimeout(400);
      // (v262, lane 3: at the top of a file the code is no longer scrolled under the call path's strip, so the pane stands 28 px lower here - under the Memory window this
      // check opened before) the window is taken off the cell, as a person would drag it away
      await pg.evaluate(() => { const c = document.querySelector('.arr-pane .arr-v[data-i="7"]'), w = document.getElementById('sy-mem'); if (!c || !w) return; const r = c.getBoundingClientRect(), q = w.getBoundingClientRect(); if (r.right > q.left && r.left < q.right && r.bottom > q.top && r.top < q.bottom) w.style.top = Math.round(q.top + (r.bottom - q.top) + 60) + 'px'; }); await pg.waitForTimeout(150);
      await pg.click('.arr-pane .arr-v[data-i="7"]'); await pg.keyboard.type('65'); await pg.keyboard.press('Tab'); await pg.keyboard.type('66'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(900);
      const pn = await pg.evaluate(() => [7, 8].map(i => { const e = document.querySelector(`.arr-pane .arr-v[data-i="${i}"]`); return e && e.textContent; })), hb = [await hubAt(am + 7, 1), await hubAt(am + 8, 1)];
      // (v260-pre32) its hex button, Values off
      const hx = await pg.evaluate(() => { const t = () => document.querySelector('.arr-pane .arr-v[data-i="7"]').textContent, b = document.querySelector('.arr-pane .arr-hex'), o = [b.classList.contains('on'), t()]; b.click(); o.push(b.classList.contains('on'), t()); b.click(); o.push(b.classList.contains('on'), t()); return o; }); await pg.waitForTimeout(500); await pg.click('.arr-pane .arr-x');
      check(who + ': the pane\'s hex button shows its elements in hex, and in decimal again', hx.join() === 'false,65,true,$41,false,65', hx);
      check(who + ': an array\'s pane from the menu, Values off - 65, Tab, 66, Enter: both bytes are in hub memory and stay in the pane', hb.join() === '65,66' && pn.every((t, i) => t && /^(?:6[56]|\$4[12]|"?[AB]"?)$/.test(t)), { pn, hb });
      await menu(stop, 't'); }
    await pick('set'); await pg.waitForSelector('.val-edit input', { timeout: 3000 }).catch(() => {}); await pg.keyboard.type('77'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(300);
    const tNow = await hubAt(addrT, 4);
    check(who + ': the new value is written into the method\'s frame - the local t, in hub memory at DBASE + its offset, now holds 77', tNow === 77, { addrT, tNow });
    // (v260-pre29) one panel for three chips: the sections in one order, a value alone as $0000_0000; and a caller pressed on the call path is the one the panel is of
    await pg.evaluate(() => window.spin2dbgcol && spin2dbgcol.set(560)); await pg.waitForTimeout(200);      // (v264: the view is the column beside the code; wide, its rows show every cell in its own column)
    { const read = () => pg.evaluate(() => { const p = document.getElementById('vp2-debug'), kids = [...p.children].map(e => e.className.split(' ')[0] || e.tagName), H = [...p.querySelectorAll('h4')].map(e => e.textContent), T = [...p.querySelectorAll('h4')].find(e => /^Locals/.test(e.textContent)), x = [...p.querySelectorAll('td.v')].slice(0, 9).map(e => Math.round(e.getBoundingClientRect().left)); return { kids: kids.slice(0, 3), H, rows: T ? [...T.nextElementSibling.rows].map(r => r.textContent) : [], src: p.querySelector('.dbg-src').textContent, line: new Set(x).size, badge: document.getElementById('vp2-state').textContent }; });
      const own = await read(); await pg.evaluate(() => { const e = [...document.querySelectorAll('#callpath *')].find(x => /^go/.test(x.textContent.trim()) && getComputedStyle(x).cursor === 'pointer'); if (e) e.click(); }); await pg.waitForTimeout(500); const up = await read();
      await pg.evaluate(() => { const e = [...document.querySelectorAll('#callpath *')].find(x => /^twice/.test(x.textContent.trim()) && getComputedStyle(x).cursor === 'pointer'); if (e) e.click(); }); await pg.waitForTimeout(300); const back = await read();
      check(who + ': the panel is the cogs, the line of code, the pointers, the locals, VAR - its values in one column; a caller pressed on the call path gives its own line and locals (go: i, k), and the method it stands in gives its own back',
        own.kids[0] === 'dbg-cogs' && own.kids[1] === 'dbg-src' && /pointers$/.test(own.H[0]) && own.H[1] === 'Locals \u00b7 twice' && /^VAR \u00b7 nm\.spin/.test(own.H[2]) && own.line === 1 && own.rows.some(r => /^x1\$00000001param/.test(r)) && /line \d+/.test(own.badge) && /twice\(i\)/.test(up.src) && up.H[1] === 'Locals \u00b7 go' && up.rows.some(r => /^i1\$00000001local/.test(r)) && back.H[1] === own.H[1] && back.src === own.src, { own, up, back }); }
    // 3: DBASE in the panel opens the Memory window there; 4: the names
    const go = await pg.evaluate(async kind => { const g = [...document.querySelectorAll('[data-memgo]')].filter(e => e.offsetParent !== null), db = g.find(e => /DBASE/.test(e.closest('tr') ? e.closest('tr').textContent : '')) || g[0]; if (!db) return { none: true, n: g.length }; db.click();
      for (let i = 0; i < 40; i++) { await new Promise(r => setTimeout(r, 100)); const w = document.getElementById('sy-' + kind); if (w && w.querySelector('.sy-named')) break; }
      const w = document.getElementById('sy-' + kind), mem = spin2sys.view(kind), cells = w ? [...w.querySelectorAll('.sy-bytes td.nm')] : [];
      return { want: +db.dataset.memgo, open: spin2sys.isOpen(kind), space: mem && mem.space, at: mem && (mem.at !== undefined ? mem.at : mem.addr), named: cells.length, starts: cells.filter(c => c.classList.contains('nmA')).length, names: w ? [...w.querySelectorAll('.sy-mn span')].map(s => s.textContent) : [], tip: (cells.find(c => /^t: long local of twice\(\)/.test(c.title)) || {}).title || '', list: spin2memNames.list.map(e => e.name + ':' + e.kind + ':' + e.of + ':' + e.depth) }; }, memKind);
    // (v268-pre4; Chip, 30 Dec 2026: "PBASE, DBASE, DCURR, VBASE always point to longs and PCURR always points to bytes. The boxes reflecting pointer
    // should enclose words, I think.") on the P1 the Memory window, now at DBASE, boxes DBASE's LONG: one dashed box four byte cells wide that starts on
    // the long's first byte, each of the four bytes saying so - and no byte of it has a box of its own
    // (v268-pre5; Chip: "On the virtual P2, the pointers would all be longs, except \"bytecode\", which would always point to a byte." "For Spin2, only, of
    // course.") the Virtual P2's Memory window has a Spin2 cog's five as well: PBASE, VBASE, DBASE and PTRA round their long, the bytecode on its byte
    { const bx = await pg.evaluate(kind => { const w = document.getElementById('sy-' + kind), mem = spin2sys.view(kind), P = mem && mem.ptrs || {}, out = { ptrs: P, longs: [], bytes: [] };
        for (const td of w.querySelectorAll('.sy-bytes td.ptr4')) { const i = +td.dataset.i, a = mem.addr + i, r = td.getBoundingClientRect(), cs = getComputedStyle(td, '::after'), four = [0, 1, 2, 3].map(k => w.querySelector('.sy-bytes td[data-i="' + (i + k) + '"]')), last = four[3].getBoundingClientRect();
          out.longs.push({ a, aligned: !(a & 3), w: parseFloat(cs.width), want: last.right - r.left, cell: r.width, style: cs.outlineStyle, tips: four.every(c => /point(s)? to this long/.test(c.title)), own: four.some(c => c.classList.contains('ptr') && !/PCURR points here|bytecode is here/.test(c.title)), sameRow: four.every(c => c.parentNode === td.parentNode), who: (/cog \d+'s ([A-Z, ]+) points? to this long/.exec(td.title) || [])[1] }); }
        for (const td of w.querySelectorAll('.sy-bytes td.ptr')) out.bytes.push({ a: mem.addr + +td.dataset.i, tip: td.title });
        return out; }, memKind);
      const p1 = memKind === 'p1mem', byteName = p1 ? 'PCURR' : 'bytecode', want = ['PBASE', 'VBASE', 'DBASE', p1 ? 'DCURR' : 'PTRA'].filter(k => bx.ptrs[k] !== undefined), seen = bx.longs.flatMap(l => (l.who || '').split(', '));
      if (process.env.SHOT) { const t = await pg.$('#sy-' + memKind + ' .sy-body') || await pg.$('#sy-' + memKind); await t.screenshot({ path: process.env.SHOT + '-' + memKind + '.png' }); }      // (a picture of it, when asked for)
      check(who + ': in the Memory window\'s bytes a pointer\'s box is as wide as what it points to - DBASE\'s (and every other long pointer\'s in view: PBASE, VBASE, and DCURR on the P1 or PTRA on the P2) is ONE dashed box round the long\'s four bytes, begun on a long\'s first byte and kept in its row, each of the four bytes naming the pointer in its hint; only ' + (p1 ? 'PCURR' : 'the bytecode') + ', which points to a bytecode, boxes a single byte',
        want.length === 4 && bx.longs.length >= 1 && seen.includes('DBASE') && bx.longs.every(l => l.aligned && l.style === 'dashed' && Math.abs(l.w - l.want) < 0.8 && Math.abs(l.w - 4 * l.cell) < 0.8 && l.tips && !l.own && l.sameRow && bx.ptrs[(l.who || '').split(', ')[0]] !== undefined && (bx.ptrs[l.who.split(', ')[0]] & ~3) === l.a) && bx.bytes.every(b => (p1 ? /PCURR points here/ : /bytecode is here/).test(b.tip) && b.a === bx.ptrs[byteName]) && typeof bx.ptrs[byteName] === 'number', bx); }
    { const all = await pg.evaluate(() => [...document.querySelectorAll('[data-memgo].sy-ptr-go')].filter(e => e.offsetParent !== null).map(e => (e.closest('tr') ? e.closest('tr').querySelector('.n').textContent : '')));
      check(who + ': the panel has five Spin pointers, each a link - the statement\'s bytecode, PBASE, VBASE, DBASE and the stack\'s top (PCURR and DCURR on a P1; "bytecode" and PTRA on a P2)', (memKind === 'p1mem' ? ['PCURR', 'PBASE', 'VBASE', 'DBASE', 'DCURR'] : ['bytecode', 'PBASE', 'VBASE', 'DBASE', 'PTRA']).every(n => all.includes(n)), all);
      // (v260-pre15; Chip: "The full order for P1 should be: PBASE PCURR VBASE DBASE DCURR" - for all P1 displays)
      if (memKind === 'p1mem') check(who + ': the panel lists them PBASE, PCURR, VBASE, DBASE, DCURR - the code and the place in it, the VAR, the frame and the top above it', 'PBASE,PCURR,VBASE,DBASE,DCURR' === all.filter(n => /^[PDV](BASE|CURR)$/.test(n)).slice(0, 5).join(), all);
      // (v260-pre16; Chip: "keep the word "bytecode", but swap places with PBASE. Also, keep PTRA." and "There are five variables here whose descriptions
      // should be harmonized across all these displays.") the P2 in the P1's order, and one wording for the five everywhere
      if (memKind !== 'p1mem') check(who + ': the panel lists them PBASE, bytecode, VBASE, DBASE, PTRA - the P1\'s order, with the P2\'s two names', 'PBASE,bytecode,VBASE,DBASE,PTRA' === all.filter(n => /^(?:[PDV]BASE|bytecode|PTRA)$/.test(n)).slice(0, 5).join(), all);
      const words = await pg.evaluate(chip => [...document.querySelectorAll('[data-memgo].sy-ptr-go')].filter(e => e.offsetParent !== null && e.closest('tr')).slice(0, 5).map(e => { const tr = e.closest('tr'), n = tr.querySelector('.n').textContent, w = spinPtrText(chip, n); return { n, h: (tr.querySelector('.h') || {}).textContent, ok: !!w[0] && (tr.querySelector('.h') || {}).textContent === w[0] && tr.title.startsWith(w[1]), fits: tr.querySelector('.h').scrollWidth <= tr.querySelector('.h').clientWidth + 1 }; }), memKind === 'p1mem' ? 'p1' : 'p2');
      { const hd = await pg.evaluate(() => { const t = document.querySelector('#vp2-debug .sy-ptr-go').closest('table'), h = t.previousElementSibling; return h && h.tagName + ':' + h.textContent; });
        check(who + ': the five are under a heading of their own - "Spin pointers" on a P1, "Spin2 pointers" on a P2 (v260-pre20)', hd === (memKind === 'p1mem' ? 'H4:Spin pointers' : 'H4:Spin2 pointers'), hd); }
      if (process.env.SHOT) { const el = await pg.evaluateHandle(() => document.querySelector('[data-memgo].sy-ptr-go').closest('table')); await el.screenshot({ path: '/tmp/ptr-' + memKind + '.png' }).catch(() => {}); }
      check(who + ': each of the five has the one wording every display uses - object, next to run, VAR, locals, stack top (v260-pre18) - and the longer one on hover', words.length === 5 && words.every(w => w.ok) && words.map(w => w.h).join() === 'object,next to run,VAR,locals,stack top', words); }
    check(who + ': DBASE in the cog\'s panel is a link - it opens the Memory window on hub memory at that address', go.open && go.space === 'hub' && Math.abs(go.at - go.want) < 16, go);
    check(who + ': the Memory window names its bytes - twice()\'s x, r and t at its DBASE (t\'s tip says "long local of twice() = 77"), and the names that begin in each row are listed at its right',
      go.named >= 12 && ['x', 'r', 't'].every(n => go.names.includes(n)) && /= 77 \(\$0000004D\)/.test(go.tip) && go.list.some(e => /^t:local:twice\(\):0$/.test(e)), go);
    check(who + ': the caller\'s locals (go()\'s i and k, one call up) and the object\'s VAR (total, msg, w) are in the names too', ['i:local:go():1', 'k:local:go():1'].every(e => go.list.includes(e)) && ['total', 'msg', 'w'].every(n => go.list.some(e => e.startsWith(n + ':VAR:nm:'))), go.list);
    // Show in Memory from the menu, on the VAR word w ($1234): the window goes to its address and w's two bytes are marked
    const m2 = await menu(L('w := $1234'), 'w'); const addrW = m2 && +('0x' + ((/hub \$([0-9A-F]+)/.exec(m2.head) || [])[1] || '0')); await pick('mem'); await pg.waitForTimeout(500);
    const mw = await pg.evaluate(async ([kind, a]) => { for (let i = 0; i < 30; i++) { await new Promise(r => setTimeout(r, 100)); const w = document.getElementById('sy-' + kind); if (w && [...w.querySelectorAll('.sy-bytes td.nm-v')].some(c => /^w: word VAR/.test(c.title))) break; }
      const w = document.getElementById('sy-' + kind), mem = spin2sys.view(kind), c = w ? [...w.querySelectorAll('.sy-bytes td.nm-v')].filter(c => /^w: word VAR/.test(c.title)) : []; return { at: mem && (mem.at !== undefined ? mem.at : mem.addr), n: c.length, tip: c[0] ? c[0].title.split('\n')[0] : '', bytes: c.map(x => x.textContent).join(' ') }; }, [memKind, addrW]);
    check(who + ': Show in Memory on a VAR word takes the window to its address; its two bytes are marked as one variable and their tip gives its value at its size ($1234)', !!m2 && /w = (4660|\$1234)/.test(m2.head) && Math.abs(mw.at - addrW) < 16 && mw.n === 2 && /= 4660 \(\$1234\)/.test(mw.tip) && mw.bytes === '34 12', { m2, addrW, mw });
    // Copy its address
    await menu(L('w := $1234'), 'w'); await pg.evaluate(() => { navigator.clipboard.writeText = async t => { window.__clip = t; }; }); await pick('copy'); await pg.waitForTimeout(150);
    check(who + ': Copy its address gives the address as text', await pg.evaluate(a => window.__clip === '$' + a.toString(16).toUpperCase().padStart(a > 0xFFFF ? 5 : 4, '0'), addrW), { addrW });
    // (lane 2, 24 Dec 2026, his word on docs/GESTURES.md's Q3: "the browser's own menu never comes up on the app ... on the code, the code's own" - this check held
    // "a keyword has no menu of ours (the browser's own comes)") a word that is no variable has THE CODE'S OWN MENU: Cut, Copy, Paste, Select all, and none of a name's entries
    const p0 = await at(L('repeat i from'), 'repeat'); await pg.mouse.click(p0.x, p0.y, { button: 'right' }); await pg.waitForTimeout(300);
    const km = await pg.evaluate(() => { const m = document.querySelector('.name-menu'); return m ? { head: !!m.querySelector('.nm-h'), items: [...m.querySelectorAll('button')].map(b => b.textContent) } : null; }); await pg.keyboard.press('Escape'); await pg.waitForTimeout(200);
    // (a right press puts the cursor where the pointer is, as in every editor, and the code has the keyboard: the checks below were written with the cursor on the
    // file's first line and the keyboard on nothing - put so again, or Values, turned on, keeps the cursor's line in sight and the VAR lines are not)
    await pg.evaluate(() => { editor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 0 }); editor.scroller.scrollTop = 24;      /* (one line down: spread, the VAR lines and twice()'s head are both in sight, as they were) */ if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
    check(who + ': a right click on a word that is not a variable (repeat) brings the code\'s own menu - Cut, Copy, Paste, Select all - with none of a name\'s entries', !!km && !km.head && km.items.length === 4 && /^Cut/.test(km.items[0]) && km.items[2] === 'Paste' && km.items[3] === 'Select all', km);
    // 1 with Values ON: a double click on the parameter x's box writes it; 5: the byte array msg shows as text
    const v = await pg.evaluate(async () => { spin2values.toggle(); for (let i = 0; i < 40; i++) { await new Promise(r => setTimeout(r, 100)); if (editor.valueMarks && editor.valueMarks.lines && editor.valueMarks.lines.size) break; }
      // (v264: Values switched by hand keeps the CENTRE line centred, so the file's first lines - msg's declaration - may be above the top, and the boxes are of
      // the lines in view: read where the page stands, then at the top, and take both)
      const out = {}, seen = new Set(), take = () => { for (const [l, arr] of editor.valueMarks.lines) for (const k of arr) { const nm = editor.buf.lines[l].slice(k.s, k.e), id = nm + ':' + l + ':' + k.s; if (seen.has(id)) continue; seen.add(id); (out[nm] = out[nm] || []).push({ line: l + 1, text: k.text, hub: !!(k.hub || (k.parts && k.parts[0] && k.parts[0].hub)), arr: k.arr ? k.arr.count : 0 }); } };
      take(); const st0 = editor.scroller.scrollTop; editor.scroller.scrollTop = 0; await new Promise(r => setTimeout(r, 500)); take(); editor.scroller.scrollTop = st0; await new Promise(r => setTimeout(r, 400)); for (const k in out) out[k].sort((a, b) => a.line - b.line); return out; });
    check(who + ': with Values on, the parameter x, the result r and the local t each have a box that can be written (hub memory), and the byte array msg is shown as its text, "Hello", with its [12] still there to open',
      v.x && v.x.some(b => b.hub) && v.r && v.r.some(b => b.hub) && v.t && v.t.some(b => b.hub && /77|4D/.test(b.text)) && v.msg && v.msg.some(b => /\[12\] "Hello"/.test(b.text) && b.arr === 12), { x: v.x, r: v.r, t: v.t, msg: v.msg });
    // (v260-pre9; Chip: "There were probably several places where this was going on.") the field a double click opens over a Values box sits on the box's
    // own digits, in its font, as large as the box; and the array pane's field keeps its element's digits where they were
    { const q = await pg.evaluate(() => { const r = editor.scroller.getBoundingClientRect(), z = editor._valRects.find(z => z.k && !z.k.arr && z.txs && z.txs.length && /\d/.test(String((z.k.parts && z.k.parts[0] || z.k).text))); return z ? { x: r.left + z.x, y: r.top + z.y, w: z.w, h: z.h, tx: r.left + z.txs[0], font: z.font } : null; });
      await pg.mouse.dblclick(q.x + q.w - 4, q.y + q.h / 2); await pg.waitForSelector('.val-edit input', { timeout: 3000 }).catch(() => {});
      const g = await pg.evaluate(() => { const i = document.querySelector('.val-edit input'); if (!i) return null; const e = i.getBoundingClientRect(), s = getComputedStyle(i); return { tl: e.left + parseFloat(s.borderLeftWidth) + parseFloat(s.paddingLeft), top: e.top, h: e.height, right: e.right, fam: s.fontFamily, size: s.fontSize, weight: s.fontWeight }; }); await pg.keyboard.press('Escape');
      check(who + ': the field over a Values box begins on the box\'s own digits (within half a pixel), is as high as the box and ends at its edge (a narrow box: 24 px at least), in the box\'s own bold font', !!g && Math.abs(g.tl - q.tx) < 0.6 && Math.abs(g.top - q.y) < 0.6 && Math.abs(g.h - q.h) < 0.6 && g.right >= q.x + q.w - 0.6 && g.right <= Math.max(q.x + q.w + 2, q.tx - 4 + 25) &&      /* (a one-digit box: the field is 24 px at least, room to type) */ +g.weight >= 700 && q.font.includes(g.size), { q, g }); }
    const ai = await pg.evaluate(async l => PropellerBench.tool('live_p2', { action: 'values', set: [{ name: 'x', line: l, value: 9 }] }), L('PRI twice'));
    check(who + ': the AI\'s values set writes a parameter too (it was refused as "a local")', ai && ai.set && ai.set[0] && ai.set[0].ok === true, { ai: JSON.stringify(ai && ai.set).slice(0, 300) });
    // (v260-pre22) ... and moves nothing: since pre10 each write took the editor back to the stopped line
    { const n = await pg.evaluate(async () => { let n = 0; const was = editor.scrollIntoView; editor.scrollIntoView = function (...a) { n++; return was.apply(this, a); }; await spin2vp2.values.write(0x3000, 4, 77); await new Promise(r => setTimeout(r, 700)); editor.scrollIntoView = was; return n; });
      check(who + ': a value written leaves the editor where it is (the panel is drawn again, the stopped line is not gone to)', n === 0, n); }
    // (v260-pre10; rogloh, forum #711) a write shows AT ONCE in the open Memory window and in the stopped cog's panel; the panel's names are links
    { const fresh = await pg.evaluate(async ([kind, a]) => { const pick = () => { const w = document.getElementById('sy-' + kind), c = w ? [...w.querySelectorAll('.sy-bytes td.nm')].find(c => /^x: long param/.test(c.title)) : null; return c ? c.textContent : null; };
        const s = window.spin2p1dbg && window.spin2p1dbg.values && window.spin2p1dbg.values.active ? null : null; const xAt = spin2memNames.list.find(e => e.name === 'x'); if (xAt) spin2sys.open(kind, 0, { space: 'hub', addr: xAt.addr }); await new Promise(r => setTimeout(r, 500));
        const before = pick(); await PropellerBench.tool('live_p2', { action: 'values', set: [{ name: 'x', line: a, value: 0x5A }] }); let after = null, panel = '';
        for (let i = 0; i < 30; i++) { await new Promise(r => setTimeout(r, 100)); after = pick(); const row = [...document.querySelectorAll('.dbg-pane tr, #vp2-debug tr, #dbg tr, tr')].find(t => t.querySelector('.sy-name-go') && t.querySelector('.sy-name-go').textContent === 'x' && t.offsetParent !== null); panel = row ? row.textContent : ''; if (after === '5A' && /90|5A/.test(panel)) break; }
        return { before, after, panel: panel.slice(0, 60), addr: xAt && xAt.addr }; }, [memKind, L('PRI twice')]);
      check(who + ': a written variable shows at once, with no step - its byte in the open Memory window ($5A) and its row in the stopped cog\'s panel (90)', fresh.before === '09' && fresh.after === '5A' && /90|0000005A/.test(fresh.panel), fresh);
      const link = await pg.evaluate(async ([kind, t]) => { const g = [...document.querySelectorAll('.sy-name-go')].filter(e => e.offsetParent !== null), el = g.find(e => e.textContent === 't'); if (!el) return { none: true, names: g.map(e => e.textContent) }; spin2sys.open(kind, 0, { space: 'hub', addr: 0 }); await new Promise(r => setTimeout(r, 300)); el.click(); await new Promise(r => setTimeout(r, 600)); const mem = spin2sys.view(kind);
        return { want: +el.dataset.memgo, at: mem && (mem.at !== undefined ? mem.at : mem.addr), names: g.map(e => e.textContent), title: el.title }; }, [memKind, addrT]);
      check(who + ': in the panel the names of the method\'s variables' + (memKind === 'mem' ? ' and of VAR' : '') + ' are links - a click on t takes the Memory window to t\'s own address', link.want === addrT && Math.abs(link.at - addrT) < 16 && /Memory window/.test(link.title) && ['total', 'msg', 'w'].every(n => link.names.includes(n)), { link, addrT });
      // (v260-pre11; Chip: "Why the difference?") the P1's panel has the VAR table the P2's has: in the order declared, each at its own size, each name a link
      const vt = await pg.evaluate(async ([kind]) => { const rows = [...document.querySelectorAll('tr')].filter(t => t.offsetParent !== null && t.querySelector('.sy-name-go') && ['total', 'msg', 'w'].includes(t.querySelector('.sy-name-go').textContent)).map(t => ({ name: t.querySelector('.sy-name-go').textContent, text: t.textContent, go: +t.querySelector('.sy-name-go').dataset.memgo }));
        const w = rows.find(r => r.name === 'w'); spin2sys.open(kind, 0, { space: 'hub', addr: 0 }); await new Promise(r => setTimeout(r, 300)); [...document.querySelectorAll('.sy-name-go')].find(e => e.offsetParent !== null && e.textContent === 'w').click(); await new Promise(r => setTimeout(r, 600)); const mem = spin2sys.view(kind);
        return { rows, at: mem && (mem.at !== undefined ? mem.at : mem.addr) }; }, [memKind]);
      check(who + ': the panel\'s VAR table lists total, msg and w in the order they are declared - w as the word it is (4660, $1234), msg[12] as its first bytes (72, 101, 108 ...) - and a click on w takes the Memory window to w', vt.rows.map(r => r.name).join(',') === 'total,msg,w' && /4660/.test(vt.rows[2].text) && /\$1234/.test(vt.rows[2].text) && /msg\[(12)?\]72, 101, 108, 108, 111, 0/.test(vt.rows[1].text.replace(/\s+/g, ' ').replace('] ', ']')) && Math.abs(vt.at - addrW) < 16 && vt.rows[2].go === addrW, { vt, addrW }); }
    // the pane of msg has its text
    const pane = await pg.evaluate(async l => { editor.scroller.scrollTop = 0; await new Promise(r => setTimeout(r, 400)); const p = (editor._valRects || []).find(q => q.k && q.k.arr); if (!p) return { none: true, rects: (editor._valRects || []).length }; const r = editor.scroller.getBoundingClientRect();
      editor.scroller.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: r.left + p.x + 3, clientY: r.top + p.y + 3 })); for (let i = 0; i < 30; i++) { await new Promise(r => setTimeout(r, 100)); const t = document.querySelector('.arr-pane .arr-txt'); if (t && t.textContent) break; }
      const t = document.querySelector('.arr-pane .arr-txt'); const out = { txt: t ? t.textContent : null, hidden: t ? t.hidden : null }; const x = document.querySelector('.arr-pane .arr-x'); if (x) x.click(); return out; }, L('byte msg[12]'));
    check(who + ': the array\'s pane has its elements as text under them', pane.txt && /^as text: Hello/.test(pane.txt) && pane.hidden === false, pane);
    // (v260-pre8; Chip: "the values being edited are aligned with the characters of the neighboring values, and the box is placed cleanly") the Memory window's edit box
    { const geo = []; for (const i of [70, 72]) { const c = await pg.evaluate(async ([kind, i]) => { spin2sys.open(kind, 0, { space: 'hub', addr: 0x200 }); await new Promise(r => setTimeout(r, 500)); const td = [...document.querySelectorAll('#sy-' + kind + ' .sy-mem td[data-i]')].find(t => +t.dataset.i === i), r = td.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, [memKind, i]);
        await pg.mouse.click(c.x, c.y); await pg.waitForSelector('#sy-' + memKind + ' .sy-edit', { timeout: 3000 }).catch(() => {}); await pg.keyboard.type('5');
        geo.push(await pg.evaluate(([kind, i]) => { const td = [...document.querySelectorAll('#sy-' + kind + ' .sy-mem td[data-i]')].find(t => +t.dataset.i === i), ed = document.querySelector('#sy-' + kind + ' .sy-edit'); if (!ed) return null; const r = td.getBoundingClientRect(), e = ed.getBoundingClientRect(), es = getComputedStyle(ed), cs = getComputedStyle(td), rg = document.createRange(); rg.selectNodeContents(td); const t = rg.getBoundingClientRect(), prev = td.previousElementSibling.getBoundingClientRect(), next = td.nextElementSibling.getBoundingClientRect();
          return { dx: Math.abs(t.left - (e.left + parseFloat(es.borderLeftWidth) + parseFloat(es.paddingLeft))), dTop: Math.abs(e.top - r.top), dH: Math.abs(e.height - r.height), inside: e.left >= r.left - 0.6 && e.right <= next.left + parseFloat(getComputedStyle(td.nextElementSibling).paddingLeft) + 0.6, font: es.fontFamily === cs.fontFamily && es.fontSize === cs.fontSize }; }, [memKind, i])); await pg.keyboard.press('Escape'); }
      check(who + ': the Memory window\'s edit box sits on the value - what is typed starts on the very column the value\'s first digit had, in the cell\'s font, the box as high as the row and clear of the bytes beside it (also the byte after the gap)',
        geo.every(g => g && g.dx < 0.6 && g.dTop < 0.6 && g.dH < 0.6 && g.inside && g.font), geo); }
    // (v268-pre3; Chip, 30 Dec 2026: "Why, when a variable is selected that begins in a column after the divider space does the outline box contain an
    // extra chr space before the value?") the space between the two eights is a cell of its own: the +8 byte's cell is as tight as its neighbours,
    // so an outline, a tint or a variable's starting line on it stands on the value and not on the space before it
    { const g = await pg.evaluate(async kind => { spin2sys.open(kind, 0, { space: 'hub', addr: 0x200 }); await new Promise(r => setTimeout(r, 500));
        const T = document.querySelector('#sy-' + kind + ' table.sy-bytes'), rows = [...T.querySelectorAll('tr')], out = { rows: rows.length, bad: [] };
        const head = [...rows[0].children], hg = head.findIndex(c => c.classList.contains('gp')); out.headGap = hg;
        for (const tr of rows.slice(1)) { const by = [...tr.querySelectorAll('td[data-i]')], gp = tr.querySelector('td.gp'); if (by.length !== 16 || !gp || gp.previousElementSibling !== by[7] || gp.nextElementSibling !== by[8] || gp.cellIndex !== hg) { out.bad.push('cells'); continue; }
          const w = by.map(c => c.getBoundingClientRect().width), rg = document.createRange(); rg.selectNodeContents(by[8]); const t8 = rg.getBoundingClientRect(), r8 = by[8].getBoundingClientRect(); rg.selectNodeContents(by[9]); const t9 = rg.getBoundingClientRect(), r9 = by[9].getBoundingClientRect();
          if (Math.max(...w) - Math.min(...w) > 0.6) out.bad.push('widths ' + w.map(x => x.toFixed(1)).join(' '));
          if (Math.abs((t8.left - r8.left) - (t9.left - r9.left)) > 0.6) out.bad.push('the +8 byte stands ' + (t8.left - r8.left).toFixed(1) + ' px into its cell, the +9 byte ' + (t9.left - r9.left).toFixed(1));
          out.gap = gp.getBoundingClientRect().width; if (by[8].classList.contains('g')) out.bad.push('g'); }
        // an outline on the +8 byte: put the pointer's mark on one and measure what the outline takes in (an outline is drawn on the cell's own box)
        const c8 = rows[3].querySelectorAll('td[data-i]')[8], c9 = rows[3].querySelectorAll('td[data-i]')[9]; c8.classList.add('ptr'); c9.classList.add('ptr');
        out.box8 = c8.getBoundingClientRect().width; out.box9 = c9.getBoundingClientRect().width; out.outline = getComputedStyle(c8).outlineStyle; c8.classList.remove('ptr'); c9.classList.remove('ptr');
        // a variable that runs across the space keeps its tint across it; one that begins at +8 does not tint the space
        out.joins = rows.slice(1).map(tr => { const by = [...tr.querySelectorAll('td[data-i]')], gp = tr.querySelector('td.gp'); return { gap: gp.classList.contains('nm'), across: by[8].classList.contains('nm') && !by[8].classList.contains('nmA') && by[7].classList.contains('nm'), starts: by[8].classList.contains('nmA') }; });
        return out; }, memKind);
      check(who + ': in the Memory window\'s bytes the space between the two eights is a cell of its own, in the heading too - the +8 byte\'s cell is as wide as the fifteen others and its digits stand in it as theirs do, so a dashed or solid outline on it boxes the value alone (it boxed a character\'s space before it); a variable\'s tint crosses the space only where the variable does',
        g.rows === 17 && !g.bad.length && g.headGap === 9 && Math.abs(g.gap - 11) < 0.6 && Math.abs(g.box8 - g.box9) < 0.6 && g.outline === 'dashed' && g.joins.every(j => j.gap === j.across && !(j.starts && j.gap)), g); }
    await pg.evaluate(async () => { if (spin2values.on) spin2values.toggle(); editor.breakpoints.clear(); editor._fire('breakpoints'); for (const k of ['mem', 'p1mem']) { const w = document.getElementById('sy-' + k), x = w && w.querySelector('.sy-x, .xs-x, [data-x]'); if (x) x.click(); } await spin2vp2.stop(); });
  }
  check('no errors in the page', !errs.length, errs); await pg.close();
};
if (require.main === module) (async () => { const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let n = 0, f = 0;
  await module.exports(ctx, 'file://' + path.resolve(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, d) => { n++; console.log((ok ? 'PASS ' : 'FAIL ') + name.slice(0, 150) + (ok ? '' : '\n   ' + JSON.stringify(d).slice(0, 1300))); if (!ok) f++; }); console.log(n + ' checks, ' + f + ' failed'); await b.close(); process.exit(f ? 1 : 0); })();
