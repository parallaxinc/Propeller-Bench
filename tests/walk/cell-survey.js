// LANE 7: THE CELL SURVEY (STYLE-GUIDE 11, rules A, B and F) - what the target survey could not measure: the cells of
// the tables that listen AS A WHOLE (one listener on the window, none on a cell) and the pins drawn in the pin strip's
// canvas. Every one is PRESSED with the real mouse at its middle and 2 px in from its four corners, and what answered
// is read from the page - with the many-cogs demo held (eight cogs; seven on the real P1).
//   memory   every cell of every space of the Memory window (registers, LUT, hub): the box must open ON THE CELL PRESSED
//            (F), from every corner (B), lie on its cell (STYLE-GUIDE 4), and be left five ways - Esc, a press on the
//            code, on the address column, on the title bar, on the next cell - each time with nothing written (A),
//            every third time with one digit typed first. Then the same presses while the program RUNS (the table is
//            drawn anew under the pointer). The hover of a cell must name that cell's own address (D, F).
//   pinmap   every pin of the Pin map and every row of its legend: on the page, not cut, not covered; the hover names
//            THAT pin; a press - what answers, and whether the pointer said so (E).
//   hub      the Hub's rows the same way; its strip hovered from top to bottom: the hint names each cog's lane in turn.
//   strip    the pin strip (a canvas): each of the 64 pins (a P1's 32) pressed at the five points of its cell: THAT
//            pin's outside level flips and no other's, how long it takes to show (G), and a second press takes it
//            back; the hover ring is on the pin under the pointer; a right click gives the source box of THAT pin,
//            left three ways (A).
//     node tests/walk/cell-survey.js [p2] [p1] [real] [memory|pinmap|hub|strip] [--quick]
//     -> tests/walk/out/press-<chip>.json (rows: { lane, win, what, fault }) and pictures in tests/walk/out/press-<chip>/
const path = require('path'), fs = require('fs'), W = require('./lib');
const args = process.argv.slice(2), chips = args.filter(a => /^(p2|p1|real)$/.test(a)), PART = args.find(a => /^(memory|pinmap|hub|strip)$/.test(a)), QUICK = args.includes('--quick');
const rng2 = a => { const lo = Math.min(...a), hi = Math.max(...a); return Math.round(lo) === Math.round(hi) ? String(Math.round(lo)) : Math.round(lo) + '..' + Math.round(hi); };
const few = (a, n = 5) => a.slice(0, n).join('; ') + (a.length > n ? ` ... (${a.length} in all)` : '');
(async () => {
  for (const chip of chips.length ? chips : ['p2', 'p1', 'real']) {
    const rows = [], dir = path.join(W.OUT, 'press-' + chip); fs.mkdirSync(dir, { recursive: true });
    const NC = chip === 'real' ? 7 : 8, CH = { p2: 'the Virtual P2', p1: 'the Virtual P1', real: 'the real P1' }[chip], slow = chip === 'real';
    const S = await W.open({ chip }), st = await W.start(S), { page, ev } = S, R = W.rng(7); console.log(`\n== ${chip}: ${JSON.stringify(st)}`);
    let nPic = 0;
    const add = async (lane, win, what, ok, fault, clip) => { const r = { lane, win, what, fault: ok ? '' : String(fault || 'fails') }; if (!ok) { r.pic = `press-${chip}-${String(++nPic).padStart(2, '0')}.png`; await W.shot(S, path.join(dir, r.pic), clip); } rows.push(r); console.log(`  ${ok ? 'ok  ' : 'FAIL'} [${lane}] ${win}: ${what}${ok ? '' : '  ->  ' + r.fault}`); };
    const want = p => !PART || PART === p, wait = ms => page.waitForTimeout(ms);
    const free = async () => (await ev(() => { const c = editor.canvas.getBoundingClientRect(); for (let k = 0; k < 60; k++) { const x = c.left + 80 + (k * 97) % Math.max(60, c.width - 260), y = c.top + 20 + (k * 53) % Math.max(40, c.height - 40), h = document.elementFromPoint(x, y); if (h && h.closest('#editor') && !h.closest('.s2e-minimap, .s2e-ac, .s2e-tip')) return [x, y]; } return null; })) || [600, 200];
    const pts = c => [['its middle', c.x + c.w / 2, c.y + c.h / 2], ['its top left corner', c.x + 2, c.y + 2], ['its top right corner', c.x + c.w - 2, c.y + 2], ['its bottom left corner', c.x + 2, c.y + c.h - 2], ['its bottom right corner', c.x + c.w - 2, c.y + c.h - 2]];
    // a window opened by its own button; it is marked so that it can be found again (the mark is the robot's, on the window's root)
    const openWin = async (label, mark) => { const before = await ev(() => [...document.querySelectorAll('.sc-win, .vp2-analog')].filter(__walk.vis).length);
      const ok = await ev(([label, real]) => { const b = real ? document.getElementById(label) : [...document.querySelectorAll('#vp2-tools button')].find(q => q.offsetParent && !q.disabled && q.textContent.trim().replace(/…|\.\.\./, '') === label); if (!b) return false; b.click(); return true; }, [label, /^p1d-/.test(label)]);
      if (!ok) return null; await wait(slow ? 2500 : 900);
      return ev(mark => { const ws = [...document.querySelectorAll('.sc-win, .vp2-analog')].filter(w => __walk.vis(w) && !w.dataset.walkCell); const w = ws[ws.length - 1]; if (!w) return null; w.dataset.walkCell = mark; const r = w.getBoundingClientRect(); return { sel: `[data-walk-cell="${mark}"]`, id: w.id, title: (w.querySelector('.mon-title') || {}).textContent || '', x: r.left, y: r.top, w: r.width, h: r.height }; }, mark); };
    const rectOf = sel => ev(sel => { const w = document.querySelector(sel); if (!w) return null; const r = w.getBoundingClientRect(); return { x: r.left - 6, y: r.top - 6, width: r.width + 12, height: r.height + 12 }; }, sel);
    const shut = async sel => { await page.keyboard.press('Escape'); await ev(sel => { const w = document.querySelector(sel); if (w) { delete w.dataset.walkCell; const b = w.querySelector('.x'); if (b) b.click(); } }, sel); await wait(200); };

    // ══ MEMORY ══
    const cells = sel => ev(sel => [...document.querySelectorAll(sel + ' .sy-mem td[data-i]')].map(td => { const r = td.getBoundingClientRect(), row = td.parentElement.querySelector('.sy-ma'), q = row ? row.getBoundingClientRect() : r; return { i: +td.dataset.i, x: r.left, y: r.top, w: r.width, h: r.height, text: td.textContent, tip: (td.title || '').split('\n')[0], tipAll: (td.title || '').replace(/\n/g, ' / ').slice(0, 160), cur: getComputedStyle(td).cursor, ax: q.left + q.width / 2, ay: q.top + q.height / 2 }; }), sel);
    const box = sel => ev(sel => { const w = document.querySelector(sel), e = w && w.querySelector('.sy-edit'); const texts = w ? [...w.querySelectorAll('.sy-mem td[data-i]')].map(td => td.textContent).join(' ') : ''; if (!e || !__walk.vis(e)) return { open: false, texts };
      const r = e.getBoundingClientRect(), no = e.classList.contains('no'), px = no ? r.left + 6 : r.left + r.width / 2, py = r.top + r.height / 2; let on = -1; for (const td of w.querySelectorAll('.sy-mem td[data-i]')) { const q = td.getBoundingClientRect(); if (px >= q.left - 0.5 && px < q.right + 0.5 && py >= q.top - 0.5 && py < q.bottom + 0.5) { on = +td.dataset.i; break; } }
      return { open: true, on, no, said: no ? e.textContent : e.value, ph: e.placeholder || '', x: r.left, y: r.top, w: r.width, h: r.height, focus: document.activeElement === e, texts }; }, sel);
    const memTest = async (label, win, lane) => {
      const spaces = await ev(sel => { const s = document.querySelector(sel + ' .sy-mspace'); return s ? [...s.options].map(o => ({ v: o.value, t: o.textContent.trim() })) : [{ v: '', t: '' }]; }, win.sel);
      const head = await ev(sel => { const t = document.querySelector(sel + ' .mon-title'); if (!t) return null; const r = t.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, win.sel);
      for (const sp of spaces) {
        if (sp.v) { await ev(([sel, v]) => { const s = document.querySelector(sel + ' .sy-mspace'); if (s.value !== v) { s.value = v; s.dispatchEvent(new Event('change')); } }, [win.sel, sp.v]); await wait(slow ? 3000 : 800); }
        const name = sp.t ? `${label}, ${sp.t}` : label, clip = await rectOf(win.sel); let C = await cells(win.sel);
        if (!C || !C.length) { const says = await ev(sel => document.querySelector(sel).innerText.replace(/\s+/g, ' ').slice(0, 260), win.sel); if (chip === 'real' && sp.v === 'cog') { console.log(`       (${name}: no cells - a real P1 shows registers only of a PASM cog stopped at a breakpoint; the window says: ${says.slice(60)})`); continue; } await add(lane, label, `${name}: its cells`, false, 'no cell is shown; the window says: ' + says, clip); continue; }
        const inPage = await ev(sel => { const r = document.querySelector(sel).getBoundingClientRect(); return r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1; }, win.sel);
        if (!inPage) await add(lane, label, `${name}: the window is wholly on a 1920 x 1080 page`, false, `it is at ${Math.round(clip.x)},${Math.round(clip.y)}, ${Math.round(clip.width)} x ${Math.round(clip.height)}`);
        // rule B: the size of a cell
        const minW = Math.min(...C.map(c => c.w)), minH = Math.min(...C.map(c => c.h));
        await add(lane, label, `${name}: ${C.length} cells that a press opens, each ${rng2(C.map(c => c.w))} x ${rng2(C.map(c => c.h))} px (rule B: 20 x 20 at least)`, minW >= 19.5 && minH >= 19.5, `a cell is ${minW.toFixed(1)} x ${minH.toFixed(1)} px`, clip);
        // rule E: the pointer over a cell
        { const curs = [...new Set(C.map(c => c.cur))]; await add(lane, label, `${name}: the pointer over a cell says that it can be pressed (rule E: the hand, or the I-beam over text to type in)`, curs.every(c => /pointer|text|cell/.test(c)), `the pointer over a cell is "${curs.join(', ')}" - the plain arrow, as over what does nothing`, clip); }
        // rules D and F: the hover of a cell names its own address
        { const adr = C.map(c => { const m = /(?:hub(?: RAM)?|cog register|register|LUT) \$([0-9A-Fa-f]+)/.exec(c.tipAll) || /^\$([0-9A-Fa-f]+)/.exec(c.tip); return m ? parseInt(m[1], 16) : NaN; }), none = adr.filter(isNaN).length, step = adr.length > 1 ? (adr[1] - adr[0]) / (C[1].i - C[0].i) : 1, off = C.filter((c, k) => !isNaN(adr[k]) && adr[k] - adr[0] !== (c.i - C[0].i) * step);
          await add(lane, label, `${name}: every cell's hover names its own address (rules D, F)`, !none && !off.length, none ? `${none} of ${C.length} cells have no address in their hover ("${(C.find((c, k) => isNaN(adr[k])) || {}).tip || ''}")` : `${off.length} cells' hovers name another address: cell ${off[0] && off[0].i} says "${off[0] && off[0].tip}"`, clip); }
        // rules B, F, A: press every cell at five points; leave five ways
        const noBox = [], wrong = [], misfit = [], stuck = [], wrote = [], notes = new Map(), unfocused = []; let k = 0, presses = 0, T0 = (await box(win.sel)).texts;
        const list = QUICK ? C.filter((c, n) => n % 9 === 0) : C;
        for (const c0 of list) {
          for (const [where, x, y] of pts(c0)) { k++;
            await page.mouse.click(x, y); await wait(slow ? 60 : 25); presses++;
            let b = await box(win.sel);
            if (!b.open) { noBox.push(`cell ${c0.i} (${c0.tip}) at ${where}`); continue; }
            if (b.on !== c0.i) wrong.push(`a press on cell ${c0.i} (${c0.tip}) at ${where} opened the box on cell ${b.on}`);
            if (b.no) { notes.set(b.said, (notes.get(b.said) || 0) + 1); await page.mouse.click(c0.ax, c0.ay); await wait(40); if ((await box(win.sel)).open) { await wait(1900); if ((await box(win.sel)).open) stuck.push(`the notice "${b.said}" on cell ${c0.i} stayed`); } continue; }
            if (where === 'its middle' && (Math.abs(b.y - c0.y) > 1.5 || Math.abs(b.h - c0.h) > 1.5 || b.x < c0.x - 4 || b.x + b.w > c0.x + c0.w + 4)) misfit.push(`cell ${c0.i}: the cell is ${Math.round(c0.x)},${Math.round(c0.y)} ${Math.round(c0.w)} x ${Math.round(c0.h)}, the box ${Math.round(b.x)},${Math.round(b.y)} ${Math.round(b.w)} x ${Math.round(b.h)}`);
            if (!b.focus) unfocused.push(`cell ${c0.i} at ${where}`);
            const typed = k % 3 === 0; if (typed) { await page.keyboard.type('A'); await wait(15); }
            const way = k % 5, how = ['Esc', 'a press on the code', 'a press on the address column', 'a press on the title bar', 'a press on the next cell'][way];
            if (way === 0) await page.keyboard.press('Escape');
            else if (way === 1) { const p = await free(); await page.mouse.click(p[0], p[1]); }
            else if (way === 2) await page.mouse.click(c0.ax, c0.ay);
            else if (way === 3 && head) await page.mouse.click(head[0], head[1]);
            else { const n = C[(C.indexOf(c0) + 1) % C.length]; await page.mouse.click(n.x + n.w / 2, n.y + n.h / 2); await wait(slow ? 60 : 25); const b2 = await box(win.sel); if (!b2.open || b2.on !== n.i) wrong.push(`with the box open on cell ${c0.i}, a press on cell ${n.i} ${b2.open ? 'left it on cell ' + b2.on : 'opened none'}`); await page.keyboard.press('Escape'); }
            await wait(slow ? 60 : 25); b = await box(win.sel);
            if (b.open) { stuck.push(`cell ${c0.i}: the box stayed after ${how}`); await page.keyboard.press('Escape'); await wait(30); const p = await free(); await page.mouse.click(p[0], p[1]); await wait(60); b = await box(win.sel); }
            if (b.texts !== T0) { const a = T0.split(' '), n = b.texts.split(' '), d = n.findIndex((t, q) => t !== a[q]); wrote.push(`cell ${c0.i}${typed ? ', "A" typed' : ''}, left by ${how}: cell ${C[d] ? C[d].i : d} read ${a[d]}, now ${n[d]}`); T0 = b.texts; }
          }
          if (slow && noBox.length > 30) break;
        }
        const told = `${list.length} cells x 5 points = ${presses} presses`;
        await add(lane, label, `${name}: a press at the middle and at each corner of a cell opens the box (rule B) - ${told}`, !noBox.length, `${noBox.length} presses opened nothing: ${few(noBox)}`, clip);
        await add(lane, label, `${name}: the box opens ON THE CELL PRESSED (rule F) - ${told}`, !wrong.length, few(wrong), clip);
        await add(lane, label, `${name}: the box lies on its cell, as high as the row and no wider than the cell by more than 4 px (STYLE-GUIDE 4)`, !misfit.length, few(misfit, 3), clip);
        await add(lane, label, `${name}: the box takes the keyboard when it opens`, !unfocused.length, `${unfocused.length} times it did not: ${few(unfocused, 3)}`, clip);
        await add(lane, label, `${name}: the box is left by Esc, a press on the code, on the address column, on the title bar and on the next cell (rule A)`, !stuck.length, few(stuck), clip);
        await add(lane, label, `${name}: leaving writes nothing - every third time one digit was typed first (rule A)`, !wrote.length, few(wrote), clip);
        if (notes.size) console.log(`       (${name}: cells that cannot be written say why and are left alone: ${[...notes].map(n => `"${n[0]}" x${n[1]}`).join(', ')})`);
        if (notes.size) rows.push({ lane, win: label, what: `${name}: a cell that cannot be written says why in words (${[...notes.keys()].slice(0, 4).join('; ')})`, fault: '' });
      }
      // while the program RUNS: the table is drawn anew under the pointer - the press must still land on what was shown
      if (chip !== 'real') {
        await ev(() => document.getElementById('vp2-run').click()); await page.waitForFunction(() => spin2vp2.state && spin2vp2.state.running, null, { timeout: 20000 }).catch(() => {}); await wait(600);
        const C = await cells(win.sel), wrong = [], moved = [], clip = await rectOf(win.sel); let n = 0;
        for (let q = 0; q < (QUICK ? 10 : 48) && C.length; q++) { const c = R.pick(C), p = R.pick(pts(c)); await page.mouse.click(p[1], p[2]); await wait(30); const b = await box(win.sel); n++;
          if (!b.open) wrong.push(`cell ${c.i} at ${p[0]}: no box`); else if (b.on !== c.i) wrong.push(`cell ${c.i} at ${p[0]}: the box is on cell ${b.on}`);
          else if (!b.no) { await wait(500); const b2 = await box(win.sel); if (!b2.open) moved.push(`cell ${c.i}: the box was gone half a second later`); else if (b2.on !== c.i) moved.push(`cell ${c.i}: half a second later the box was on cell ${b2.on}`); }
          await page.keyboard.press('Escape'); await wait(30); if ((await box(win.sel)).open) { await page.mouse.click(c.ax, c.ay); await wait(60); } }
        await add(lane, label, `${label} while the program runs: ${n} presses at random cells and corners - the box opens on the cell pressed (rule F)`, !wrong.length, few(wrong), clip);
        await add(lane, label, `${label} while the program runs: an open box stays on its cell while the table is read again`, !moved.length, few(moved), clip);
        await ev(() => document.getElementById('vp2-run').click()); await page.waitForFunction(() => spin2vp2.state && !spin2vp2.state.running, null, { timeout: 20000 }).catch(() => {}); await wait(400);
      }
    };
    if (want('memory')) { const win = await openWin(chip === 'real' ? 'p1d-mem' : 'Memory', 'mem');
      if (!win) await add(4, 'Memory', 'the Memory window opens', false, 'its button was not found'); else { console.log(`  Memory: ${win.id} "${win.title}" ${Math.round(win.w)} x ${Math.round(win.h)}`); await memTest(`Memory (${CH})`, win, 4); await shut(win.sel); } }

    // ══ things that are shown in rows or cells: what a press does, and whether the pointer and the hover said so ══
    // (a MutationObserver on the window and on the page's own children - a pop-up - while one press is made)
    const pressed = async (win, x, y, button) => { await ev(sel => { const w = document.querySelector(sel); window.__cp = { n: 0, what: {} }; window.__cpMo = new MutationObserver(l => { for (const m of l) { const t = m.target.nodeType === 1 ? m.target : m.target.parentElement; if (!t) continue; if (t === w && m.type === 'attributes') continue; if (m.type === 'attributes' && /^data-walk/.test(m.attributeName)) continue; if (t.closest && t.closest('.ps-foot')) continue; window.__cp.n++; const k = __walk.say(t); window.__cp.what[k] = (window.__cp.what[k] || 0) + 1; } });
        window.__cpMo.observe(w, { childList: true, subtree: true, attributes: true, characterData: true }); window.__cpMo.observe(document.body, { childList: true }); }, win.sel);
      await page.mouse.click(x, y, button ? { button } : {}); await wait(slow ? 250 : 120);
      return ev(() => { window.__cpMo.disconnect(); return window.__cp; }); };
    const items = (win, sel) => ev(([w, sel]) => { const W0 = document.querySelector(w), wr = W0.getBoundingClientRect(); return [...W0.querySelectorAll(sel)].filter(__walk.vis).map((e, k) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2), b = __walk.seenBox(e);
        return { k, x: r.left, y: r.top, w: r.width, h: r.height, text: e.textContent.replace(/\s+/g, ' ').trim().slice(0, 40), tip: (e.title || (e.closest('[title]') || {}).title || '').slice(0, 200), cur: s.cursor, hover: __walk.hoverLook(e), pin: e.dataset.pin, free: !!h && (e.contains(h) || h === e), cut: b.cutBy || (b.w < r.width - 1.5 || b.h < r.height - 1.5 ? 'the window' : ''), inWin: r.left >= wr.left - 1 && r.right <= wr.right + 1 && r.top >= wr.top - 1 && r.bottom <= wr.bottom + 1, inPage: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, listens: __walk.own(e).join(',') }; }); }, [win.sel, sel]);
    // every item pressed at five points: which answered (something in the window changed, or a pop-up came)
    const pressAll = async (win, L) => { const ans = [], dead = []; for (const it of L) { let hits = 0; const misses = []; for (const [where, x, y] of pts(it)) { const r = await pressed(win, x, y); if (r && r.n) hits++; else misses.push(where); await page.keyboard.press('Escape'); }
        if (hits) { ans.push(it); if (misses.length) dead.push(`"${it.text}": a press at ${misses.join(', ')} did nothing, elsewhere it answered`); } } return { ans, dead }; };
    const shownOnly = async (lane, label, win, sel, what, expect) => {
      const L = await items(win, sel), clip = await rectOf(win.sel); if (!L || !L.length) { console.log(`       (${label}: no ${what})`); return L || []; }
      if (expect) await add(lane, label, `${label}: ${expect.n} ${what} with ${expect.why} - as many are shown`, L.length === expect.n, `${L.length} are shown`, clip);
      const bad = L.filter(i => !i.free || i.cut || !i.inWin || !i.inPage);
      await add(lane, label, `${label}: each of the ${L.length} ${what} is on the page, inside its window, not cut and not under another thing (rule M)`, !bad.length, few(bad.map(i => `"${i.text}" ${!i.inPage ? 'is off the page' : !i.inWin ? 'is outside its window' : i.cut ? 'is cut by ' + i.cut : 'is under something else'}`)), clip);
      const { ans, dead } = await pressAll(win, QUICK ? L.filter((x, n) => n % 5 === 0) : L);
      const looks = L.filter(i => /pointer/.test(i.cur) || i.hover);
      if (!ans.length) { await add(lane, label, `${label}: the ${L.length} ${what} are shown only - a press on one (five points each) changes nothing, and neither the pointer nor a hover look promises that it would (rule E)`, !looks.length, `${looks.length} of them ${looks[0] && /pointer/.test(looks[0].cur) ? 'show the hand' : 'light under the pointer (' + (looks[0] || {}).hover + ')'} and a press does nothing`, clip); }
      else { await add(lane, label, `${label}: the ${ans.length} of ${L.length} ${what} that answer a press answer it at the middle and at every corner (rule B)`, !dead.length, few(dead), clip);
        const plain = ans.filter(i => !/pointer/.test(i.cur)); await add(lane, label, `${label}: the ${what} that answer a press show the hand (rule E)`, !plain.length, `${plain.length} answer a press under the pointer "${(plain[0] || {}).cur}": ${few(plain.map(i => '"' + i.text + '"'), 4)}`, clip);
        const small = ans.filter(i => i.w < 19.5 || i.h < 19.5); await add(lane, label, `${label}: the ${what} that answer a press are 20 x 20 px at least (rule B)`, !small.length, small.length ? `${small.length} are smaller: ${rng2(small.map(i => i.w))} x ${rng2(small.map(i => i.h))}` : '', clip); }
      return L; };

    // ══ PIN MAP ══
    if (want('pinmap')) {
      if (chip === 'real') { await ev(() => document.getElementById('p1d-pinmap').click()); const t0 = Date.now(); await wait(600);
        const early = await ev(() => { const w = document.getElementById('sy-pinmap'); if (!w || !__walk.vis(w)) return null; const r = w.getBoundingClientRect(); return { text: w.innerText.replace(/\s+/g, ' ').replace(/^Pin map /, '').slice(0, 170), pins: w.querySelectorAll('.pm-pin').length, clip: { x: r.left - 6, y: r.top - 6, width: r.width + 12, height: r.height + 12 } }; });
        if (early && !early.pins) await W.shot(S, path.join(dir, `press-real-pinmap-early.png`), early.clip);
        let t = -1; for (let i = 0; i < 60; i++) { if (await ev(() => document.querySelectorAll('#sy-pinmap .pm-pin').length)) { t = Date.now() - t0; break; } await wait(250); }
        if (early) { const ok = early.pins > 0 || /read|wait|…|\.\.\./i.test(early.text) && !/no run/i.test(early.text); const r = { lane: 4, win: 'Pin map (the real P1)', what: 'Pin map (the real P1), opened with its debugger stopped at a breakpoint: it shows the pins at once, or says that it is reading them (rule G)', fault: ok ? '' : `for ${t < 0 ? 'more than 15' : (t / 1000).toFixed(1)} s (the simulated board) it says "${early.text}" - while a real P1 IS being debugged; then the pins come`, pic: ok ? undefined : 'press-real-pinmap-early.png' }; rows.push(r); console.log(`  ${ok ? 'ok  ' : 'FAIL'} [4] ${r.win}: ${r.what}${ok ? '' : '  ->  ' + r.fault}`); }
        await ev(() => { const b = document.querySelector('#sy-pinmap .x'); if (b) b.click(); }); await wait(400); }
      const win = await openWin(chip === 'real' ? 'p1d-pinmap' : 'Pin map', 'pinmap'); if (win && chip === 'real') { for (let i = 0; i < 60; i++) { if (await ev(() => document.querySelectorAll('#sy-pinmap .pm-pin').length)) break; await wait(250); } await wait(600); const r = await rectOf(win.sel); if (r) { win.w = r.width - 12; win.h = r.height - 12; } }
      if (!win) await add(4, 'Pin map', 'the Pin map opens', false, 'its button was not found'); else { const label = `Pin map (${CH})`; console.log(`  Pin map: ${win.id} "${win.title}" ${Math.round(win.w)} x ${Math.round(win.h)}`);
        const nP = chip === 'p2' ? 64 : 32, L = await shownOnly(4, label, win, '.pm-pin', 'pins', { n: nP, why: chip === 'p2' ? 'a P2' : 'a P1' });
        const off = L.filter(i => !new RegExp('\\bP' + i.pin + '\\b').test(i.tip)); await add(4, label, `${label}: the hover of each pin names THAT pin (rules D, F)`, L.length > 0 && !off.length, L.length ? `${off.length} do not: P${(off[0] || {}).pin} says "${((off[0] || {}).tip || '').slice(0, 70)}"` : 'no pin is shown', await rectOf(win.sel));
        const lg = await shownOnly(4, label, win, '.pm-cog', 'rows of the cogs\' list', null), cogs = lg.map(i => +(/^\s*(\d)/.exec(i.text) || [])[1]);
        console.log(`       (the cogs' list: ${lg.length} rows - cogs ${cogs.join(' ')})`);
        if (chip !== 'real') await add(4, label, `${label}: ${NC} cogs run - the cogs' list has a row for each, each cog once`, lg.length === NC && new Set(cogs).size === NC, `${lg.length} rows: cogs ${cogs.join(' ')}`, await rectOf(win.sel));
        const sc = await ev(sel => { const out = []; const w = document.querySelector(sel); for (const e of [w, ...w.querySelectorAll('*')]) { if (e.scrollWidth > e.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(e).overflowX) && e.clientWidth > 30) out.push(__walk.say(e) + ' ' + e.scrollWidth + ' in ' + e.clientWidth); } return out; }, win.sel);
        await add(4, label, `${label}: no sideways scroll bar with ${NC} cogs (STYLE-GUIDE 2)`, !sc.length, sc.join('; '), await rectOf(win.sel));
        await shut(win.sel); } }

    // ══ HUB ══
    if (want('hub') && chip !== 'real') { const win = await openWin('Hub', 'hub');
      if (!win) console.log('       (no Hub window on this chip)'); else { const label = `Hub (${CH})`; console.log(`  Hub: ${win.id} "${win.title}" ${Math.round(win.w)} x ${Math.round(win.h)}`);
        const L = await shownOnly(4, label, win, '.sy-rows tr, .ps-tab tr', 'rows', null), cogRows = L.filter(i => /^cog \d/.test(i.text));
        if (cogRows.length) await add(4, label, `${label}: ${NC} cogs run - a row for each cog, each once`, new Set(cogRows.map(i => i.text.slice(0, 5))).size === cogRows.length && cogRows.length >= NC, `${cogRows.length} cog rows: ${cogRows.map(i => i.text.slice(0, 5)).join(', ')}`, await rectOf(win.sel));
        // the strip, hovered from its top to its bottom at one clock: the hint under it names the lane under the pointer
        const cv = await ev(sel => { const c = document.querySelector(sel + ' .sy-cv'); if (!c || !__walk.vis(c)) return null; const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, cur: getComputedStyle(c).cursor }; }, win.sel);
        if (cv) { const bands = []; let last = null; const x = cv.x + Math.min(cv.w - 30, 46 + (cv.w - 52) * 0.6);
          for (let y = cv.y + 1; y < cv.y + cv.h - 1; y += 1) { await page.mouse.move(x, y); await wait(12); const h = await ev(sel => { const e = document.querySelector(sel + ' .sy-hint'); return e ? e.textContent.replace(/^clock [^·]*·?\s*/, '').trim() : ''; }, win.sel); const mc = /cog (\d) (runs|is stopped)/.exec(h) || /· cog (\d): /.exec(h), ml = /lock (\d+):/.exec(h), ram = /reaches the hub longs/.test(h), sys = /turn on the sys counter/.test(h), key = mc ? 'cog ' + mc[1] : ml ? 'lock ' + ml[1] : ram && sys ? 'between lanes' : ram ? 'long 0' : sys ? 'sys' : /cog 0 \w+, cog 1 /.test(h) ? 'between lanes' : h.replace(/^cog \d's hub turn · /, '').slice(0, 30); if (!last || last.key !== key) bands.push(last = { key, y0: y - cv.y, y1: y - cv.y, hint: h.slice(0, 90) }); else last.y1 = y - cv.y; }
          await page.mouse.move(3, 3);
          const cogBands = bands.filter(b => /^cog \d/.test(b.key)).map(b => +b.key.slice(4)), want2 = [...Array(NC).keys()];
          console.log(`       (the Hub's strip, top to bottom: ${bands.map(b => `${b.key || 'nothing'} ${b.y0}..${b.y1}`).join(' | ')})`);
          await add(4, label, `${label}: the strip hovered from top to bottom - the hint names cog 0 to cog ${NC - 1} in turn, each lane once (rules F, M)`, JSON.stringify(cogBands) === JSON.stringify(want2), `the hint named: ${cogBands.join(' ') || 'no cog'} (${bands.length} bands: ${bands.slice(0, 14).map(b => b.key).join(' | ')})`, await rectOf(win.sel));
          const thin = bands.filter(b => /^cog \d/.test(b.key) && b.y1 - b.y0 + 1 < 6); await add(4, label, `${label}: a cog's lane in the strip is hovered over 6 px at least`, !thin.length, `${thin.length} lanes are thinner: ${thin.map(b => b.key + ' ' + (b.y1 - b.y0 + 1) + ' px').join(', ')}`, await rectOf(win.sel)); }
        await shut(win.sel); } }

    // ══ the real P1's Pins (in the debugger's panel): the trigger row's 32 chips are pressed - x, 0, 1 in turn; INA's row is shown only ══
    if (want('strip') && chip === 'real') { await ev(() => { const b = document.getElementById('p1d-pins'); if (b && !b.classList.contains('on')) b.click(); }); await wait(2500);
      await ev(() => { const t = document.getElementById('p1d-trig'); if (t) t.scrollIntoView({ block: 'center' }); }); await wait(300);
      const label = 'debugger panel (real P1)', trigs = () => ev(() => [...document.querySelectorAll('#p1d-trig .tr')].map(e => { const r = e.getBoundingClientRect(), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { p: +e.dataset.p, cls: e.className, x: r.left, y: r.top, w: r.width, h: r.height, cur: getComputedStyle(e).cursor, tip: (e.title || '').split('\n')[0], seen: h === e }; }));
      const T = await trigs(), clip = await rectOf('#p1d-trig');
      if (!T || !T.length) await add(3, label, 'the real P1\'s Pins: the trigger row is shown', false, 'no trigger chip was found (#p1d-trig .tr)');
      else { if (clip) { clip.y -= 20; clip.height += 70; }
        const hidden = T.filter(t => !t.seen); await add(3, label, `the real P1's Pins: the trigger row's ${T.length} chips are all in view once the panel is scrolled to them`, !hidden.length, `${hidden.length} are not: P${hidden.map(t => t.p).slice(0, 8).join(', P')}`, clip);
        await add(3, label, `the real P1's Pins: a trigger chip, pressed to set what the capture waits for, is ${rng2(T.map(t => t.w))} x ${rng2(T.map(t => t.h))} px (rule B: 20 x 20 at least)`, Math.min(...T.map(t => t.w)) >= 19.5 && Math.min(...T.map(t => t.h)) >= 19.5, `a chip is ${Math.min(...T.map(t => t.w)).toFixed(0)} x ${Math.min(...T.map(t => t.h)).toFixed(0)} px - thirty-two of them in a row`, clip);
        const tipBad = T.filter(t => !new RegExp('^P' + t.p + '\\b').test(t.tip)); await add(3, label, `the real P1's Pins: each trigger chip's hover names its own pin (rules D, F)`, !tipBad.length, few(tipBad.map(t => `P${t.p} says "${t.tip.slice(0, 40)}"`)), clip);
        const dead = [], wrong = []; let n = 0; for (const t of (QUICK ? T.filter((x, i) => i % 6 === 0) : T).filter(t => t.seen)) { for (const [where, x, y] of pts(t)) { const a = await trigs(); await page.mouse.click(x, y); await wait(60); n++; const b = await trigs(), ch = b.filter((q, i) => q.cls !== a[i].cls).map(q => q.p); if (!ch.length) dead.push(`P${t.p} at ${where}`); else if (ch.length !== 1 || ch[0] !== t.p) wrong.push(`a press on P${t.p} at ${where} changed P${ch.join(', P')}`); } await page.mouse.click(t.x + t.w / 2, t.y + t.h / 2); await wait(60); n++; }      // (five presses and one more: twice round x, 0, 1 - the chip is as it was)
        await add(3, label, `the real P1's Pins: each trigger chip pressed at its middle and its four corners (${n} presses) - every press counts (rule B)`, !dead.length, `${dead.length} presses changed nothing: ${few(dead)}`, clip);
        await add(3, label, `the real P1's Pins: the trigger chip that changes is THE ONE PRESSED (rule F)`, !wrong.length, few(wrong), clip);
        const end = await trigs(); await add(3, label, `the real P1's Pins: after two rounds of x, 0, 1 every chip is as it was`, JSON.stringify(end.map(t => t.cls)) === JSON.stringify(T.map(t => t.cls)), `${end.filter((t, i) => t.cls !== T[i].cls).length} chips differ`, clip);
        // between two chips: is there a gap that a press falls into
        const gaps = []; for (let i = 0; i + 1 < T.length; i++) { const a = T[i], b = T[i + 1], g = b.x - (a.x + a.w); if (g > 0.5 && g < 4) gaps.push(g); } if (gaps.length) console.log(`       (between two trigger chips: ${rng2(gaps)} px that belong to neither)`); }
      await ev(() => { const p = document.getElementById('p1d-pane'); if (p) p.dataset.walkCell = 'pane'; }); const win = { sel: '[data-walk-cell="pane"]' };
      await ev(() => { const t = document.getElementById('p1d-pinrow'); if (t) t.scrollIntoView({ block: 'center' }); }); await wait(300);
      const L = await items(win, '#p1d-pinrow > *');
      if (L && L.length) { const c2 = await rectOf('#p1d-pinrow'), hand = L.filter(i => /pointer/.test(i.cur) || i.listens);      // (the row is written ten times a second: what a press changes cannot be counted here - the pointer and the listeners are read)
        await add(3, label, `the real P1's Pins: INA's row of ${L.filter(i => /\S/.test(i.text)).length} bits is shown only, and the pointer over it is the plain one (rule E)`, !hand.length, `${hand.length} bits show the hand or listen for a press`, c2); }
      await ev(() => { const b = document.getElementById('p1d-pins'); if (b && b.classList.contains('on')) b.click(); const p = document.getElementById('p1d-pane'); if (p) delete p.dataset.walkCell; }); }

    // ══ THE PIN STRIP (a canvas: its pins are found by the app's own arithmetic, src/vp2.js geom() and pinAt()) ══
    if (want('strip') && chip !== 'real') {
      const G = () => ev(() => { const c = document.getElementById('vp2-pins'); if (!c || !__walk.vis(c)) return null; const r = c.getBoundingClientRect(), w = c.clientWidth, cell = Math.max(12, Math.min(20, (w - 40) / 32)); return { x: r.left, y: r.top, w: r.width, h: r.height, cell, rowH: cell + 15, x0: 34, y0: 6, cur: getComputedStyle(c).cursor, tip: c.title.slice(0, 60), free: (() => { const h = document.elementFromPoint(r.left + 44, r.top + 16); return h === c; })() }; });
      const extOf = () => ev(() => { const s = spin2vp2.state; return s && s.ext ? [...s.ext].map(x => x >>> 0) : null; });
      const flip = (e, p) => { const o = e.slice(); o[p >> 5] = (o[p >> 5] ^ (1 << (p & 31))) >>> 0; return o; };
      const same = (a, b) => !!a && !!b && a.length === b.length && a.every((x, i) => x === b[i]);
      const cellOf = (g, p) => ({ x: g.x + g.x0 + (p & 31) * g.cell, y: g.y + g.y0 + (p >> 5) * g.rowH, w: g.cell, h: g.rowH });
      const nP = chip === 'p2' ? 64 : 32, label = `pin strip (${CH})`;
      const waitExt = async (was, ms = 1200) => { const t0 = Date.now(); for (;;) { const e = await extOf(); if (!same(e, was)) return { e, ms: Date.now() - t0 }; if (Date.now() - t0 > ms) return { e, ms: -1 }; await wait(15); } };
      for (const state of ['held', 'running']) {
        if (state === 'running') { await ev(() => document.getElementById('vp2-run').click()); await page.waitForFunction(() => spin2vp2.state && spin2vp2.state.running, null, { timeout: 20000 }).catch(() => {}); await wait(600); }
        const g = await G(); if (!g) { await add(5, 'pin strip', `${label}: the strip is shown (${state})`, false, 'canvas#vp2-pins is not shown'); break; }
        const clip = { x: g.x - 4, y: g.y - 4, width: g.w + 8, height: g.h + 8 };
        if (state === 'held') { console.log(`  pin strip: ${Math.round(g.w)} x ${Math.round(g.h)} at ${Math.round(g.x)},${Math.round(g.y)}; a pin's cell ${g.cell.toFixed(1)} x ${g.rowH.toFixed(1)}; pointer "${g.cur}"`);
          await add(5, 'pin strip', `${label}: a pin's pressed cell is ${g.cell.toFixed(1)} x ${g.rowH.toFixed(0)} px at 1920 x 1080 (rule B: 20 x 20 at least)`, g.cell >= 19.5, `the cell is ${g.cell.toFixed(1)} px wide`, clip);
          await add(5, 'pin strip', `${label}: the pointer over a pin shows the hand (rule E) - a press drives the pin`, /pointer/.test(g.cur), `the pointer over the strip is "${g.cur}"`, clip); }
        const e00 = await extOf(); if (!e00) { await add(5, 'pin strip', `${label}: the chip's outside levels can be read (${state})`, false, 'spin2vp2.state.ext is not there'); break; }
        const dead = [], wrong = [], back = [], times = []; let n = 0;
        const pins = QUICK ? [0, 1, 15, 31, 32, 47, 63].filter(p => p < nP) : [...Array(nP).keys()];
        for (const p of pins) { const c = cellOf(g, p);
          for (const [where, x, y] of pts(c)) { const e0 = await extOf(); await page.mouse.click(x, y); n++; const r = await waitExt(e0);
            if (r.ms < 0) { dead.push(`P${p} at ${where}`); continue; } times.push(r.ms);
            if (!same(r.e, flip(e0, p))) { const d = []; for (let q = 0; q < nP; q++) if (((r.e[q >> 5] ^ e0[q >> 5]) >>> (q & 31)) & 1) d.push('P' + q); wrong.push(`a press on P${p} at ${where} flipped ${d.join(', ')}`); }
            const e1 = r.e; await page.mouse.click(x, y); const r2 = await waitExt(e1); if (r2.ms < 0 || !same(r2.e, e0)) back.push(`P${p} at ${where}: the second press ${r2.ms < 0 ? 'did nothing' : 'did not put the levels back'}`); else times.push(r2.ms); } }
        times.sort((a, b) => a - b); const med = times[times.length >> 1] || 0, max = times[times.length - 1] || 0;
        { const byPin = new Map(); for (const d of dead) { const m = /^(P\d+) at (.*)$/.exec(d); if (!byPin.has(m[1])) byPin.set(m[1], []); byPin.get(m[1]).push(m[2]); } const whole = [...byPin].filter(x => x[1].length === 5).map(x => x[0]), part = [...byPin].filter(x => x[1].length < 5).map(x => `${x[0]} at ${x[1].join(', ')}`);
          await add(5, 'pin strip', `${label}, ${state}: each of ${pins.length} pins pressed at the five points of its cell (${n} presses) - the press drives a pin (rule B)`, !dead.length, `${dead.length} presses changed no level within 1.2 s: ${whole.length ? whole.join(', ') + ' at all five points' : ''}${whole.length && part.length ? '; ' : ''}${few(part)}`, clip); }
        await add(5, 'pin strip', `${label}, ${state}: the pin that flips is THE ONE PRESSED, and no other (rule F)`, !wrong.length, few(wrong), clip);
        await add(5, 'pin strip', `${label}, ${state}: a second press on the same spot takes the pin back`, !back.length, few(back), clip);
        if (times.length) await add(5, 'pin strip', `${label}, ${state}: the chip has the new level within a tenth of a second (rule G) - median ${med} ms, slowest ${max} ms over ${times.length} presses`, med <= 100 && max <= 400, `median ${med} ms, slowest ${max} ms`, clip);
        const e9 = await extOf(); if (!same(e9, e00)) { console.log('       (levels left changed: put back)'); for (let p = 0; p < nP; p++) if (((e9[p >> 5] ^ e00[p >> 5]) >>> (p & 31)) & 1) { const c = cellOf(g, p); await page.mouse.click(c.x + c.w / 2, c.y + c.h / 2); await wait(150); } }
        if (state === 'held') {
          // the hover ring (r + 5 round the pin under the pointer): read from the canvas at the ring's top, over every pin
          const ringAt = p => ev(([p, cell, rowH]) => { const c = document.getElementById('vp2-pins'), k = c.width / c.clientWidth, x = 34 + (p & 31) * cell + cell / 2, y = 6 + (p >> 5) * rowH + cell / 2, r = cell * 0.36 + 5; const d = c.getContext('2d').getImageData(Math.round((x - 1) * k), Math.round((y - r - 1) * k), Math.max(1, Math.round(3 * k)), Math.max(1, Math.round(3 * k))).data; let a = 0; for (let i = 3; i < d.length; i += 4) a = Math.max(a, d[i]); return a; }, [p, g.cell, g.rowH]);
          const noRing = [], stray = []; for (const p of pins) { const c = cellOf(g, p); await page.mouse.move(c.x + c.w / 2, c.y + c.h / 2 + 6); await wait(25); if ((await ringAt(p)) < 20) noRing.push('P' + p); const o = (p + 5) % nP; if ((await ringAt(o)) >= 20) stray.push(`P${o} while the pointer is on P${p}`); }
          await page.mouse.move(3, 3); await wait(60);
          await add(5, 'pin strip', `${label}: the hover ring is drawn round the pin under the pointer, and round no other (rule F) - ${pins.length} pins`, !noRing.length && !stray.length, `${noRing.length ? 'no ring on ' + few(noRing) : ''}${stray.length ? ' a ring on ' + few(stray) : ''}`, clip);
          // a right click: the source box of THAT pin; left three ways
          const src = () => ev(() => { const e = document.querySelector('.vp2-source'); if (!e || !__walk.vis(e)) return null; const r = e.getBoundingClientRect(); return { head: (e.querySelector('.vp2-analog-head') || e).textContent.trim().slice(0, 40), x: r.left, y: r.top, w: r.width, h: r.height, in: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight }; });
          const wrongBox = [], stays = { 'Esc': [], 'a press on the code': [], 'a right click on another pin': [] }, offPage = [], moved2 = [], tried = {}; let rc = 0; const eA = await extOf();
          for (const p of pins) { const c = cellOf(g, p); await page.mouse.click(c.x + c.w / 2, c.y + c.h / 2, { button: 'right' }); await wait(90); rc++; const b = await src();
            if (!b) { wrongBox.push(`P${p}: no box`); continue; } if (!new RegExp('^P' + p + '\\b').test(b.head)) wrongBox.push(`a right click on P${p} gave "${b.head}"`); if (!b.in) offPage.push(`P${p}: the box is at ${Math.round(b.x)},${Math.round(b.y)}, ${Math.round(b.w)} x ${Math.round(b.h)}`);
            const way = rc % 3, how = ['Esc', 'a press on the code', 'a right click on another pin'][way];
            if (way === 0) await page.keyboard.press('Escape'); else if (way === 1) { const q = await free(); await page.mouse.click(q[0], q[1]); } else { const o = cellOf(g, (p + 7) % nP); await page.mouse.click(o.x + o.w / 2, o.y + o.h / 2, { button: 'right' }); await wait(90); const b2 = await src(); if (!b2 || !new RegExp('^P' + ((p + 7) % nP) + '\\b').test(b2.head)) wrongBox.push(`with P${p}'s box open, a right click on P${(p + 7) % nP} gave ${b2 ? '"' + b2.head + '"' : 'none'}`); const n2 = await ev(() => document.querySelectorAll('.vp2-source').length); if (n2 > 1) { moved2.push(`${n2} source boxes at once after P${p} then P${(p + 7) % nP}`); stays[how].push('P' + p); } await ev(() => document.querySelectorAll('.vp2-source .x').forEach(x => x.click())); }
            tried[how] = (tried[how] || 0) + 1;
            await wait(90); if (await src()) { stays[how].push('P' + p); await ev(() => { const e = document.querySelector('.vp2-source .x'); if (e) e.click(); }); await wait(60); if (await src()) { await ev(() => document.querySelectorAll('.vp2-source').forEach(e => e.remove())); } } }
          const pic = async () => { const c = cellOf(g, 3); await page.mouse.click(c.x + c.w / 2, c.y + c.h / 2, { button: 'right' }); await wait(150); const b = await src(); return b ? { x: Math.min(b.x, g.x) - 6, y: Math.min(b.y, g.y) - 6, width: Math.max(b.w, 700), height: g.y + g.h - Math.min(b.y, g.y) + 12 } : clip; };
          await add(5, 'pin strip', `${label}: a right click on a pin gives the source box of THAT pin (rule F) - ${rc} pins`, !wrongBox.length, few(wrongBox), clip);
          await add(5, 'pin strip', `${label}: the source box opens wholly on the page`, !offPage.length, few(offPage, 3), clip);
          for (const [how, list] of Object.entries(stays)) { const bad = list.length > 0, c2 = bad ? await pic() : clip; await add(5, 'pin strip', `${label}: the source box is left by ${how} (rule A)`, !bad, `it stayed open ${list.length} of ${tried[how] || 0} times (${few(list, 6)}): its ✕, Remove and a press outside it are what shuts it`, c2); if (bad) { await ev(() => document.querySelectorAll('.vp2-source').forEach(e => { const x = e.querySelector('.x'); if (x) x.click(); else e.remove(); })); await wait(80); } }
          if (moved2.length) await add(5, 'pin strip', `${label}: one source box at a time`, false, few(moved2), clip);
          const eB = await extOf(); await add(5, 'pin strip', `${label}: ${rc} source boxes opened and left - no pin's outside level changed (leaving writes nothing)`, same(eA, eB), `levels were ${eA.map(x => x.toString(16)).join(' ')}, now ${eB.map(x => x.toString(16)).join(' ')}`, clip);
        }
        if (state === 'running') { await ev(() => document.getElementById('vp2-run').click()); await page.waitForFunction(() => spin2vp2.state && !spin2vp2.state.running, null, { timeout: 20000 }).catch(() => {}); await wait(300); }
      }
    }
    fs.writeFileSync(path.join(W.OUT, `press-${chip}.json`), JSON.stringify({ chip, when: new Date().toISOString(), part: PART || 'all', quick: QUICK, rows, errs: S.errs, cons: S.cons }, null, 1));
    console.log(`  ${rows.filter(r => !r.fault).length} of ${rows.length} hold`); if (S.errs.length || S.cons.length) console.log('  PAGE ERRORS:', S.errs.concat(S.cons).slice(0, 5));
    await S.close();
  }
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
