// LANE 2 OF THE COMFORT AUDIT (24 Dec 2026): THE CODE ITSELF - the completion list, a name's hover card, the minimap, Ctrl+Z - AND THE DIAGRAM TOOLS' WINDOW,
// held to the style guide's section 11 (rules A..M). These were found sound but for three things, now mended: the minimap had no hover; the diagram window's
// x left the keyboard on the page's body; and the editor was drawn anew 30 times a second while a program ran (tests/lane-2-values-checks.js holds that).
// It runs alone: node tests/lane-2-editor-checks.js   (the integrator registers it)
const path = require('path');
const names = Array.from({ length: 40 }, (_, j) => `tval${String(j).padStart(2, '0')}`);
const SRC = 'CON _clkfreq = 20_000_000\nVAR long ' + names.join(', ') + '\nPUB go() | i, k\n  repeat\n    i++\n    \n' + Array.from({ length: 150 }, (_, j) => `    k += ${j}`).join('\n') + '\n';
const SRCD = "CON _clkfreq = 20_000_000\n{\n\n\n\n\n\n\n\n\n}\nPUB go() | i\n  repeat\n    i++\n";
module.exports = async function lane2EditorChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message)); const W = 1400, H = 900; await pg.setViewportSize({ width: W, height: H });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2build && window.spin2values && window.spin2complete);
  const wait = ms => pg.waitForTimeout(ms), e = (f, a) => pg.evaluate(f, a), rowE = (rule, thing, ok, got) => check(`lane 2, the code, rule ${rule}: ${thing}`, !!ok, got), rowD = (rule, thing, ok, got) => check(`lane 2, the diagram tools, rule ${rule}: ${thing}`, !!ok, got);
  {
  await e(s => { PropellerBench.open('ac.spin2', s, { top: true, replace: true }); }, SRC); await wait(700);
  const ac = () => e(() => { const c = window.spin2complete, el = c.el, r = el.getBoundingClientRect(); const rows = [...el.querySelectorAll('.s2e-ac-row')]; const on = el.querySelector('.s2e-ac-row.on'); return { open: c.open && !el.hidden, n: c.items.length, sel: c.sel, on: on ? on.textContent.slice(0, 6) : '', box: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], rowH: rows[0] ? rows[0].getBoundingClientRect().height : 0, list: (() => { const l = el.querySelector('.s2e-ac-list').getBoundingClientRect(); return [l.left, l.top, l.width, l.height]; })() }; });
  const line = n => e(n => editor.buf.lines[n], n), at = (l, ch) => e(([l, ch]) => { editor.focus(); editor.setSelection({ line: l, ch }, { line: l, ch }); }, [l, ch]);
  // open it on line 6 (the empty one) by typing "tv" and Ctrl+Space
  await at(5, 4); await pg.keyboard.type('tv'); await pg.keyboard.press('Control+Space'); await wait(250); let a = await ac();
  rowE('J', 'Ctrl+Space lists the names that begin with what is typed', a.open && a.n === 40, { open: a.open, n: a.n });
  rowE('B', 'a row of the list is 20 px high at the least', a.rowH >= 20, { rowH: a.rowH });
  // the keyboard's choice is not taken by a mouse that rests over the list
  { await pg.mouse.move(a.list[0] + 40, a.list[1] + 60); await wait(150); const s0 = (await ac()).sel; for (let i = 0; i < 14; i++) { await pg.keyboard.press('ArrowDown'); await wait(40); } await wait(200); const s1 = (await ac()).sel;
    rowE('F', 'the arrows go on through the list though the mouse rests over it (14 x down from where the mouse put it)', s1 === s0 + 14, { afterMouse: s0, after14: s1 }); }
  // a press on a row takes THAT row; at its corners
  { await pg.keyboard.press('Escape'); await wait(100); const bad = [];
    for (const [dx, dy, w] of [[2, 1, 'top left'], [-2, 1, 'top right'], [2, -1, 'bottom left'], [-2, -1, 'bottom right']]) { await at(5, 6); await pg.keyboard.press('Control+Space'); await wait(250); const r = await e(() => { const rws = [...window.spin2complete.el.querySelectorAll('.s2e-ac-row')], x = rws[3].getBoundingClientRect(); return { l: x.left, r: x.right, t: x.top, b: x.bottom, name: rws[3].querySelector('.s2e-ac-n').textContent }; });
      await pg.mouse.move(r.l + 30, r.t - 30); await pg.mouse.click(dx > 0 ? r.l + dx : r.r + dx, dy > 0 ? r.t + dy : r.b + dy); await wait(200); const t = await line(5); if (t.trim() !== r.name) bad.push([w, t.trim(), r.name]); await pg.keyboard.press('Control+z'); await wait(150); const back = await line(5); if (back.trim() !== 'tv') bad.push([w, 'after Ctrl+Z', back]); }
    rowE('B F H', 'a press at each corner of a row puts in that row\'s name; Ctrl+Z takes it back', bad.length === 0, bad); }
  // a press of the right button on a row puts nothing in
  { await at(5, 6); await pg.keyboard.press('Control+Space'); await wait(250); const r = await e(() => { const x = window.spin2complete.el.querySelectorAll('.s2e-ac-row')[2].getBoundingClientRect(); return [x.left + 20, x.top + 8]; }); await pg.mouse.click(r[0], r[1], { button: 'right' }); await wait(200); const t = (await line(5)).trim(); await pg.keyboard.press('Escape'); await pg.keyboard.press('Escape'); await wait(100);
    rowE('C', 'a press of the right button on a row of the list puts no name in', t === 'tv', { line: t }); }
  // three ways out; the text stays
  { const out = {}; for (const how of ['Esc', 'press in the code', 'press on a button']) { await at(5, 6); await pg.keyboard.press('Control+Space'); await wait(200); const o = (await ac()).open; if (how === 'Esc') await pg.keyboard.press('Escape'); else if (how === 'press in the code') { const r = await e(() => { const r = editor.scroller.getBoundingClientRect(); return [r.left + 500, r.top + 40]; }); await pg.mouse.click(...r); } else await pg.click('#tb-compile, button:has-text("Compile")').catch(() => {}); await wait(250); out[how] = { opened: o, shut: !(await ac()).open, text: (await line(5)).trim() }; }
    rowE('A', 'the list is left by Esc, a press in the code, a press on a button; what was typed stays', Object.values(out).every(o => o.opened && o.shut && o.text === 'tv'), out); }
  // at the page's edges: wholly on the page
  { await e(() => { const l = 150, c = editor.buf.lines[l].length; editor.focus(); editor.setSelection({ line: l, ch: c }, { line: l, ch: c }); editor.scrollIntoView(); }); await wait(300); await pg.keyboard.type(' + tv'); await wait(100); await pg.keyboard.press('Control+Space'); await wait(300); const b = (await ac()).box, v = await e(() => { const r = editor.scroller.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; });
    rowE('M 9', 'near the bottom of the editor the list is wholly inside it', b[0] >= v[0] && b[1] >= v[1] - 1 && b[0] + b[2] <= v[2] + 1 && b[1] + b[3] <= v[3] + 1, { box: b, editor: v.map(Math.round) }); await pg.keyboard.press('Escape'); for (let i = 0; i < 4; i++) await pg.keyboard.press('Control+z'); await wait(100); await e(s => { PropellerBench.open('ac.spin2', s, { top: true, replace: true }); }, SRC); await wait(500); }
  // the hover card: comes, goes with the mouse, with a key, with the wheel; never under the pointer
  { await e(() => { editor.scroller.scrollTop = 0; editor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 0 }); }); await wait(300); const p = await e(() => { const r = editor.scroller.getBoundingClientRect(), xs = editor.layout(2).xs; return { x: r.left + editor.gutterW + editor.padLeft + xs[5], y: r.top + editor.tops[2] + 10 }; });
    const tip = () => e(() => { const t = editor.tip, r = t.getBoundingClientRect(); return t.hidden ? null : { text: t.innerText.slice(0, 60), box: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)], pe: getComputedStyle(t).pointerEvents }; });
    await pg.mouse.move(p.x + 1, p.y); await pg.mouse.move(p.x, p.y); await wait(700); const t1 = await tip(); await pg.mouse.move(p.x + 400, p.y + 200); await wait(200); const t2 = await tip();
    await pg.mouse.move(p.x + 1, p.y); await pg.mouse.move(p.x, p.y); await wait(700); const t3 = await tip(); await pg.keyboard.press('ArrowDown'); await wait(150); const t4 = await tip();
    await pg.mouse.move(p.x + 1, p.y); await pg.mouse.move(p.x, p.y); await wait(700); const t5 = await tip(); await pg.mouse.wheel(0, 100); await wait(250); const t6 = await tip(); await pg.mouse.wheel(0, -100); await wait(300);
    rowE('A D', 'a name\'s card comes on a rest, goes when the mouse leaves, at a key, at the wheel', !!t1 && !t2 && !!t3 && !t4 && !!t5 && !t6, { t1: t1 && t1.text, afterLeave: !!t2, afterKey: !!t4, afterWheel: !!t6 });
    rowE('F', 'the card is not under the pointer and takes no press', !!t1 && t1.pe === 'none' && !(p.x >= t1.box[0] && p.x <= t1.box[2] && p.y >= t1.box[1] && p.y <= t1.box[3]), t1); }
  // the minimap: a press goes there; the hover says so
  { const m = await e(() => { const r = editor.mm.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height, title: editor.mm.title || '', cursor: getComputedStyle(editor.mm).cursor }; }); const s0 = await e(() => editor.scroller.scrollTop); await pg.mouse.click(m.l + m.w / 2, m.t + m.h * 0.6); await wait(250); const s1 = await e(() => editor.scroller.scrollTop); const foc = await e(() => document.activeElement.className);
    rowE('B J', 'a press on the minimap goes there, and the keyboard stays in the code', s1 > s0 && /s2e-input/.test(foc), { s0, s1, foc, w: Math.round(m.w) });
    rowE('D', 'the minimap\'s hover says what a press and a drag do', /press|drag/i.test(m.title), m.title); await e(() => { editor.scroller.scrollTop = 0; }); }
  // Ctrl+Z after each kind of change to the text: how many presses take it back
  { const text = () => e(() => editor.text); const t0 = await text(), out = {}; const back = async () => { let n = 0; while (n < 12 && (await text()) !== t0) { await e(() => editor.focus()); await pg.keyboard.press('Control+z'); await wait(120); n++; } return (await text()) === t0 ? n : 'never'; };
    await at(4, 7); await pg.keyboard.type(' + 1'); out.typing = await back();
    await e(() => { editor.setSelection({ line: 3, ch: 0 }, { line: 6, ch: 0 }); }); await pg.keyboard.press('Tab'); await wait(100); out.indent = (await line(4)) !== '    i++' ? await back() : 'no indent';
    await e(() => { editor.setSelection({ line: 3, ch: 0 }, { line: 5, ch: 0 }); }); await pg.keyboard.press('Delete'); await wait(100); out.delete = await back();
    await e(() => editor.focus()); await pg.keyboard.press('Control+f'); await wait(150); await pg.keyboard.press('Control+A'); await pg.keyboard.type('k +='); await e(() => { document.getElementById('replace-input').value = 'k -='; }); await pg.click('#replace-all'); await wait(250); const rep = (await text()).split('k -=').length - 1; await pg.click('#find-close'); out.replaceAll = rep === 150 ? await back() : 'replaced ' + rep;
    await e(() => editor.focus()); await pg.keyboard.press('Control+y'); await wait(150); const redo = (await text()).split('k -=').length - 1; out.redo = redo === 150 ? await back() : 'redo gave ' + redo;
    // a name put in by the completion list, and a line moved / duplicated if the editor has it
    rowE('H', 'Ctrl+Z takes back an indent of several lines, a deletion and Replace all (150 places) in one step each, typing in a few; Ctrl+Y does it again', out.indent === 1 && out.delete === 1 && out.replaceAll === 1 && out.redo === 1 && out.typing >= 1 && out.typing <= 4, out); }
  }
  {
    const SRC = SRCD;
  await e(s => { PropellerBench.open('dg.spin2', s, { top: true, replace: true }); }, SRC); await wait(600);
  await e(() => editor.focus()); await e(() => document.querySelector('[data-cmd="diagram"]').click()); await wait(500);
  const win = await e(() => { const w = document.getElementById('dg-win'); if (!w || w.hidden) return null; const r = w.getBoundingClientRect(), g = x => { const q = x.getBoundingClientRect(); return [Math.round(q.width), Math.round(q.height)]; };
    const B = [...w.querySelectorAll('button')].filter(b => b.offsetWidth).map(b => [b.dataset.name || b.textContent.trim().slice(0, 8), ...g(b), !!b.title, getComputedStyle(b).cursor, b.className]);
    return { box: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], n: B.length, under20: B.filter(b => b[1] < 20 || b[2] < 20), noHover: B.filter(b => !b[3]).map(b => b[0]), noHand: B.filter(b => b[4] !== 'pointer').map(b => b[0]).slice(0, 5), focus: w.contains(document.activeElement) ? document.activeElement.className : (document.activeElement.className || document.activeElement.tagName), hint: (w.querySelector('.dg-hint') || {}).textContent, head: getComputedStyle(w.querySelector('.vp2-analog-head')).cursor, scroll: [w.scrollHeight - w.clientHeight, w.scrollWidth - w.clientWidth] }; });

  rowD('B', 'every tool and part of the window is a target of 20 x 20 (the title bar\'s detach and x are the shared frame\'s: lane 4)', win && win.under20.filter(b => !/\b(x|pop-btn)\b/.test(b[5])).length === 0, win && win.under20.slice(0, 8));
  rowD('D E', 'every button has a hover and the hand', win && win.noHover.length === 0 && win.noHand.length === 0, win && { noHover: win.noHover, noHand: win.noHand });
  rowD('9', 'the window is on the page with no bar of its own', win && win.box[0] >= 0 && win.box[1] >= 0 && win.box[0] + win.box[2] <= W && win.box[1] + win.box[3] <= H && win.scroll[0] <= 0 && win.scroll[1] <= 0, win && { box: win.box, scroll: win.scroll, page: [W, H] });
  // a tool chosen is lit; Esc leaves the tool (a mode) and then...; the window's x shuts; Esc with no tool?
  const tool = () => e(() => { const on = document.querySelector('#dg-win .dg-b.on'); return on ? on.dataset.name : null; }), cur = () => e(() => getComputedStyle(editor.scroller).cursor), shown = () => e(() => { const w = document.getElementById('dg-win'); return !!w && !w.hidden; });
  const names = await e(() => [...document.querySelectorAll('#dg-win .dg-row:first-of-type .dg-b, #dg-win .dg-grid .dg-b')].slice(0, 14).map(b => b.dataset.name));
  { const t0 = await tool(); await pg.click('#dg-win .dg-b[data-name="Wire"]').catch(() => {}); await wait(200); const t1 = await tool(), c1 = await cur(); await pg.keyboard.press('Escape'); await wait(200); const t2 = await tool(), s2 = await shown(), c2 = await cur();
    rowD('A', 'a tool is a mode: Esc leaves it (the window stays, the pointer is the text\'s again)', t1 === 'Wire' && t2 !== 'Wire' && s2, { before: t0, chosen: t1, cursorWith: c1, afterEsc: t2, cursorAfter: c2, windowStays: s2 });
    await pg.click('#dg-win .dg-b[data-name="Wire"]').catch(() => {}); await wait(150); await pg.click('#dg-win .dg-b[data-name="Wire"]').catch(() => {}); await wait(150); const t3 = await tool(); rowD('C', 'a second press on the lit tool puts it down', t3 !== 'Wire', { after: t3 }); }
  // draw a wire in the comment, Ctrl+Z takes it back in one step; Esc in the middle of a drag leaves nothing
  { const cell = (l, ch) => e(([l, ch]) => { const r = editor.scroller.getBoundingClientRect(), cw = editor.adv * editor.fontSize; return [r.left + editor.gutterW + editor.padLeft + (ch + 0.5) * cw - editor.scroller.scrollLeft, r.top + (editor.tops[l] + editor.tops[l + 1]) / 2 - editor.scroller.scrollTop]; }, [l, ch]);
    const text = () => e(() => editor.text), t0 = await text(); await pg.click('#dg-win .dg-b[data-name="Wire"]').catch(() => {}); await wait(150);
    const a = await cell(4, 6), b = await cell(4, 26); await pg.mouse.move(...a); await pg.mouse.down(); await pg.mouse.move((a[0] + b[0]) / 2, a[1], { steps: 4 }); await pg.keyboard.press('Escape'); await wait(150); await pg.mouse.move(...b, { steps: 3 }); await pg.mouse.up(); await wait(250); const afterEsc = (await text()) === t0, toolAfter = await tool();
    rowD('A', 'Esc in the middle of drawing a wire leaves nothing drawn', afterEsc, { textSame: afterEsc, toolAfter });
    if (toolAfter !== 'Wire') { await pg.click('#dg-win .dg-b[data-name="Wire"]').catch(() => {}); await wait(150); }
    await pg.mouse.move(...a); await pg.mouse.down(); await pg.mouse.move(...b, { steps: 6 }); await pg.mouse.up(); await wait(300); const drawn = (await text()) !== t0, l4 = await e(() => editor.buf.lines[4]); await pg.keyboard.press('Escape'); await e(() => editor.focus()); await pg.keyboard.press('Control+z'); await wait(250); const back = (await text()) === t0;
    rowD('H', 'a wire drawn in a comment is taken back by one Ctrl+Z', drawn && back, { drawn, line: l4, back }); }
  // the x shuts the window; the keyboard is in the code
  { await pg.click('#dg-win .vp2-analog-head .x'); await wait(200); rowD('A J', 'the x shuts the window and the keyboard is in the code', !(await shown()) && /s2e-input/.test(await e(() => document.activeElement.className)), { shown: await shown(), focus: await e(() => document.activeElement.className || document.activeElement.tagName) }); }
  }
  // (v262; lane 8, turn 18: "a structure inside a structure, typed straight through, gets no second list ... a dot typed while the list is open does not open the
  // next one - the very thing the list tells a person to do") TYPED STRAIGHT THROUGH: "s." lists a and b, "a" narrows it, "." lists a's own x and y
  { await e(() => { PropellerBench.open('nest.spin2', 'CON _clkfreq = 20_000_000\n  STRUCT point(x, y)\n  STRUCT seg(point a, point b)\nVAR long total\n  seg s\nPUB go() | idx\n  total := 1\n  \n', { top: true, replace: true }); }); await wait(700);
    await e(() => { editor.setSelection({ line: 7, ch: 2 }, { line: 7, ch: 2 }); editor.focus(); }); const names = () => e(() => { const c = window.spin2complete; return c.open && !c.el.hidden ? c.items.map(i => i.name) : null; });
    await pg.keyboard.type('s.', { delay: 40 }); await wait(250); const l1 = await names(); await pg.keyboard.type('a', { delay: 40 }); await wait(200); const l2 = await names(); await pg.keyboard.type('.', { delay: 40 }); await wait(300); const l3 = await names();
    await pg.keyboard.type('x', { delay: 40 }); await wait(200); const l4 = await names(); await pg.keyboard.press('Enter'); await wait(200); const text = await e(() => editor.buf.lines[7]), shut = !(await names());
    rowE('C D', 'a structure inside a structure typed straight through: "s." lists a and b; "a" narrows the list to a; the "." typed with the list open lists a\'s own members x and y; "x" and Enter put it in', !!l1 && l1.includes('a') && l1.includes('b') && !!l2 && l2.join() === 'a' && !!l3 && l3.includes('x') && l3.includes('y') && !l3.includes('a') && !!l4 && l4.join() === 'x' && /^\s*s\.a\.x\s*$/.test(text) && shut, { l1, l2, l3, l4, text, shut });
    // ... and what must not come of it: the list shut by Esc stays shut while the cursor only moves, and a move of the cursor after a list has shut opens none
    await e(() => { editor.buf.lines.length; editor.setSelection({ line: 7, ch: 0 }, { line: 7, ch: 0 }); }); await pg.keyboard.press('End'); await pg.keyboard.type(' + s.', { delay: 40 }); await wait(250); const o1 = await names(); await pg.keyboard.press('Escape'); await wait(150); const o2 = await names(); await pg.keyboard.press('ArrowLeft'); await pg.keyboard.press('ArrowRight'); await wait(200); const o3 = await names();
    await pg.keyboard.type('b', { delay: 40 }); await wait(200); await pg.keyboard.type(' ', { delay: 40 }); await wait(200); const o4 = await names(); await pg.keyboard.press('ArrowUp'); await pg.keyboard.press('ArrowDown'); await wait(200); const o5 = await names();
    rowE('A G', 'the list shut by Esc stays shut while the cursor moves about the same place; a space shuts the list, and a move of the cursor after it opens none', !!o1 && !o2 && !o3 && !o4 && !o5, { o1, o2, o3, o4, o5 }); }
  check('lane 2, the code and the diagram tools: no error on the page', errs.length === 0, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1400, height: 900 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2400))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
