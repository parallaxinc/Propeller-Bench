// (v253-pre10) THE DIAGRAM CHARACTERS WINDOW AND ITS TOOLS (src/diagram.js; Chip, 16 Dec 2026: Edit > Diagram…, the tools
// act in comments only, everything overwrites cells, every waveform character shown, "aside from box, there is table").
// Driven with the real mouse over the editor's cells; what is read back is the file's text.
// Called from run.js; also alone: node tests/diagram-tool-checks.js
const path = require('path');
const SRC = '{{\n' + '\n'.repeat(11) + '}}\nPUB go()\n  repeat\n';
module.exports = async function diagramToolChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.setViewportSize({ width: 1460, height: 800 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.editor && window.spin2project && window.spin2diagram);
  try { await pg.evaluate(() => document.fonts && document.fonts.ready); } catch {}
  await pg.evaluate(s => { PropellerBench.open('dg.spin2', s, { top: true, replace: true }); }, SRC);
  await pg.waitForTimeout(500);
  await pg.click('#tbm-edit .tb-menu-btn'); await pg.click('#tbm-edit [data-cmd=diagram]'); await pg.waitForTimeout(200);
  const win = await pg.evaluate(() => { const el = document.getElementById('dg-win'); return { shown: !!el && !el.hidden, title: el && el.querySelector('.mon-title').textContent, rows: [...el.querySelectorAll('.dg-row')].map(r => r.querySelector('.dg-n').textContent + ' ' + r.querySelectorAll('.dg-b').length),
    wave: [...el.querySelectorAll('.dg-row')].pop().querySelectorAll('.dg-b').length, tools: spin2diagram.tools, hint: el.querySelector('.dg-hint').textContent, pop: !!el.querySelector('.vp2-analog-head button:not(.x)') }; });
  check('Edit > Diagram… opens the window "Diagram characters": the tools (Select, Wire, Table, Box, Thick box), the parts in rows, EVERY waveform character (16), and a line that says what to do',
    win.shown && win.title === 'Diagram characters' && win.tools.join() === 'Select,Wire,Table,Box,Thick box' && win.wave === 16 && win.rows.length === 6 && /Pick a tool/.test(win.hint), win);
  // the screen place of a cell's middle, and a drag from cell to cell
  const at = (r, c) => pg.evaluate(([r, c]) => { const e = window.editor, R = e.scroller.getBoundingClientRect(), cell = e.adv * e.fontSize; return { x: R.left + e.gutterW + e.padLeft + (c + 0.5) * cell - e.scroller.scrollLeft, y: R.top + e.tops[r] + e._lineHeight(r) / 2 - e.scroller.scrollTop }; }, [r, c]);
  const drag = async (a, b, via) => { const p = await at(...a), q = await at(...b); await pg.mouse.move(p.x, p.y); await pg.mouse.down(); if (via) { const v = await at(...via); await pg.mouse.move(v.x, v.y, { steps: 3 }); } await pg.mouse.move(q.x, q.y, { steps: 4 }); await pg.mouse.up(); await pg.waitForTimeout(60); };
  const click = async a => { const p = await at(...a); await pg.mouse.click(p.x, p.y); await pg.waitForTimeout(60); };
  const pick = n => pg.evaluate(n => { const b = [...document.querySelectorAll('#dg-win .dg-b')].find(b => b.dataset.name === n); b.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })); return spin2diagram.now; }, n);
  const line = r => pg.evaluate(r => window.editor.buf.lines[r], r), steps = () => pg.evaluate(() => window.editor.buf.undoStack.length);
  const U = (...n) => n.map(x => String.fromCharCode(x)).join('');

  // (v253-pre27; Chip: "Why can't the Diagram Characters box be dragged around?") the window is dragged by its title bar
  { const r0 = await pg.evaluate(() => { const r = document.getElementById('dg-win').getBoundingClientRect(), t = document.querySelector('#dg-win .mon-title').getBoundingClientRect(); return { x: r.left, y: r.top, tx: t.left + 20, ty: t.top + t.height / 2 }; });
    await pg.mouse.move(r0.tx, r0.ty); await pg.mouse.down(); await pg.mouse.move(r0.tx - 90, r0.ty + 60, { steps: 4 }); await pg.mouse.up();
    const r1 = await pg.evaluate(() => { const r = document.getElementById('dg-win').getBoundingClientRect(); return { x: r.left, y: r.top, kept: localStorage.getItem('spin2.dgPos') }; });
    check('the Diagram characters window is dragged by its title bar, and where it was put is kept', Math.abs(r1.x - (r0.x - 90)) < 2 && Math.abs(r1.y - (r0.y + 60)) < 2 && !!r1.kept, { r0, r1 });
    await pg.mouse.move(r0.tx - 90, r0.ty + 60); await pg.mouse.down(); await pg.mouse.move(r0.tx, r0.ty, { steps: 4 }); await pg.mouse.up(); }
  // WIRE: across then down, one bend; a second wire ending on it joins with a dot; straight across it is a plain crossing
  const u0 = await steps();
  await pick('Wire'); await drag([2, 4], [5, 14], [2, 9]);
  const w1 = [await line(2), await line(3), await line(5)], u1 = await steps();
  await drag([4, 8], [4, 14]);                                   // ends on the upright wire: a joined tee
  await drag([3, 10], [3, 18]);                                  // straight across it: a crossing
  const w2 = [await line(4), await line(3)];
  check('Wire: a drag draws a wire with one bend (the corner chosen for it), in ONE undo step; a wire that ends on another joins it with a dot; a wire drawn straight across another makes the plain crossing',
    w1[0] === '    ' + U(0x2500).repeat(10) + U(0x2510) && w1[1] === ' '.repeat(14) + U(0x2502) && w1[2] === ' '.repeat(14) + U(0x2502) && u1 === u0 + 1 &&
    w2[0] === ' '.repeat(8) + U(0x2500).repeat(6) + U(0x252B) && w2[1][14] === U(0x253C) && w2[1].length === 19, { w1, w2, u0, u1 });
  // A PART in a wire: its characters in order, the one in the wire under the mouse; one-character parts repeat along a drag
  await pick('Resistor'); await click([2, 7]);
  await pick('N-FET'); await click([5, 14]);
  await pick('Capacitor upright'); await click([3, 14]);
  await pick('Low'); await drag([7, 4], [7, 9]);
  await pick('Low to high'); await drag([6, 10], [6, 14]); await drag([1, 10], [1, 6]);       // a rise: high goes on to its right, low leads up to it from its left
  await pick('Bus to float'); await drag([6, 20], [6, 23]); await pick('Input left'); await drag([1, 20], [1, 24]);
  const wv = [await line(6), await line(1)];
  const p1 = [await line(2), await line(5), await line(3), await line(7)];
  check('a part: a click puts its characters in their order with the one that sits in the wire under the mouse (the resistor\'s two from the click on, the FET\'s second (v256-pre7: the right piece with the arrow, 20) and the upright capacitor\'s middle one at the click); a waveform piece dragged to the side is followed by the steady line of the state on its right (a rise: high) or led up to by the one on its left (low), and a wire\'s end by its wire',
    p1[0].slice(7, 9) === U(0xF0BD, 0xF0BE) && p1[1].slice(13, 15) === U(0xF019, 0xF014) && p1[2].slice(13, 16) === U(0xF0AC, 0xF0AD, 0xF0AE) && p1[3] === '    ' + U(0xF081).repeat(6) &&
    wv[0] === ' '.repeat(10) + U(0xF082) + U(0xF086).repeat(4) + '     ' + U(0xF08C) + U(0x2500).repeat(3) && wv[1] === '      ' + U(0xF081).repeat(4) + U(0xF082) + ' '.repeat(9) + U(0xF0A9) + U(0x2500).repeat(4), p1.concat(wv).map(escape));
  // BOX and TABLE: a rectangle; a divider drawn with Table meets it in plain tees
  await pick('Box'); await drag([8, 20], [11, 32]);
  await pick('Table'); await drag([8, 26], [11, 26]); await drag([9, 20], [9, 32]);
  const b1 = [await line(8), await line(9), await line(10), await line(11)];
  check('Box draws a rectangle; Table\'s lines meet it and each other in the plain tees and the plain crossing',
    b1[0].slice(20) === U(0x250C) + U(0x2500).repeat(5) + U(0x252C) + U(0x2500).repeat(5) + U(0x2510) && b1[1].slice(20) === U(0x251C) + U(0x2500).repeat(5) + U(0x253C) + U(0x2500).repeat(5) + U(0x2524) &&
    b1[2].slice(20) === U(0x2502) + '     ' + U(0x2502) + '     ' + U(0x2502) && b1[3].slice(20) === U(0x2514) + U(0x2500).repeat(5) + U(0x2534) + U(0x2500).repeat(5) + U(0x2518), b1);
  // ERASE: the cells go, and the wire beside them loses the arm that led there
  await pick('Select'); await drag([9, 21], [9, 31]); await pg.keyboard.press('Delete');
  const e1 = [await line(9), await line(8)];
  check('Select, a rectangle marked and Delete: the cells are blanked, and the wires beside them lose the arm that led there (the tees at the box\'s sides become plain upright wire, the tee above the erased crossing a plain line)',
    e1[0].slice(20) === U(0x2502) + ' '.repeat(11) + U(0x2502) && e1[1][26] === U(0x2500), e1.map(escape));
  // SELECT: a rectangle, then moved; a wire that left it in the line of the move is drawn out
  await click([2, 7]);                                           // (Select is in hand; a press on the resistor takes both its characters)
  const s0 = await pg.evaluate(() => ({ sel: spin2diagram.selection, mark: !!document.querySelector('.dg-mark:not([hidden])') }));
  await drag([2, 7], [2, 9]);
  const s1 = { line: await line(2), sel: await pg.evaluate(() => spin2diagram.selection) };
  check('Select: a drag marks a rectangle (shown dashed); a drag inside it moves its cells (the resistor along its wire), and the wire that came up to it on the side it moves away from is drawn out behind it',
    s0.mark && s0.sel.c0 === 7 && s0.sel.c1 === 8 && s1.sel.c0 === 9 && s1.sel.c1 === 10 && s1.line === '    ' + U(0x2500).repeat(5) + U(0xF0BD, 0xF0BE) + U(0x2500).repeat(3) + U(0x2510), { s0, line: escape(s1.line), sel: s1.sel });
  // (v253-pre12; Chip, 16 Dec 2026) A WIRE BY CLICKS: it follows the mouse from the last point clicked; a click sets a point (a
  // corner there when it turns); the same point twice ends it; a click on another wire joins it and ends; Esc ends it
  await pg.evaluate(s => { PropellerBench.open('dg2.spin2', s, { top: true, replace: true }); }, SRC); await pg.waitForTimeout(300);
  const hover = async a => { const p = await at(...a); await pg.mouse.move(p.x, p.y, { steps: 3 }); await pg.waitForTimeout(40); };
  const laying = () => pg.evaluate(() => spin2diagram.wire && spin2diagram.wire.length);
  await pick('Wire'); const c0 = await steps();
  await click([2, 4]); await hover([2, 8]); const k1 = { line: await line(2), n: await laying() };
  await hover([2, 10]); await click([2, 10]); await hover([5, 10]); await click([5, 10]); await hover([5, 16]); await click([5, 16]);
  const k2 = await laying(); await click([5, 16]);
  const k3 = { l: [await line(2), await line(3), await line(4), await line(5)], n: await laying(), steps: (await steps()) - c0 };
  await hover([8, 20]); const k4 = [await line(5), await line(6), await line(8)];
  await click([7, 13]); await hover([6, 13]); await click([5, 13]); const k5 = { n: await laying(), l5: await line(5), l6: await line(6), l7: await line(7) };
  await click([9, 4]); await hover([9, 8]); await click([9, 8]); await hover([11, 12]); const k6 = await line(11);
  await pg.keyboard.press('Escape'); await hover([11, 20]);
  const k7 = { n: await laying(), l9: await line(9), l10: await line(10), l11: await line(11), now: await pg.evaluate(() => spin2diagram.now) };
  check('Wire by clicks: after a click the wire follows the mouse from that point; each click sets the next point and the wire turns a corner there; the same point clicked twice ends it (it no longer follows); the whole wire is ONE undo step',
    k1.line === '    ' + U(0x2500).repeat(5) && k1.n === 1 && k2 === 4 && k3.n == null && k3.steps === 1 && k3.l[0] === '    ' + U(0x2500).repeat(6) + U(0x2510) && k3.l[1] === ' '.repeat(10) + U(0x2502) && k3.l[2] === k3.l[1] &&
    k3.l[3] === ' '.repeat(10) + U(0x2514) + U(0x2500).repeat(6) && k4[0] === k3.l[3] && k4[1] === '' && k4[2] === '', { k1, k2, k3, k4 });
  check('Wire by clicks: a click on another wire joins it (the dotted tee) and ends the wire; Esc ends a wire at its last point (what led to the mouse goes) and the tool stays in hand',
    k5.n == null && k5.l5[13] === U(0x2533) && k5.l6 === ' '.repeat(13) + U(0x2502) && k5.l7 === ' '.repeat(13) + U(0x2502) && k6.length > 4 && k7.n == null && k7.l9 === '    ' + U(0x2500).repeat(5) && k7.l10 === '' && k7.l11 === '' && k7.now === 'Wire', { k5, k6, k7 });
  // (v253-pre14) A DOUBLE-CLICK ON A CROSSING (no wire laid): its connection point on / off; ERASE shows its rectangle while dragged
  await drag([1, 44], [5, 44]); await drag([3, 41], [3, 47]); const j0 = (await line(3))[44], ju = await steps();
  await click([3, 44]); await click([3, 44]); const j1 = (await line(3))[44], ju1 = await steps(); await click([3, 44]); await click([3, 44]); const j2 = (await line(3))[44];
  await click([3, 42]); await click([3, 42]); const j3 = { l: (await line(3)).slice(41, 48), n: await laying() };
  check('Wire: a double-click on a crossing with no wire laid joins it (the dotted crossing) in one undo step, and again takes the dot off; on a plain stretch of wire it changes nothing',
    j0 === U(0x253C) && j1 === U(0x254B) && ju1 === ju + 1 && j2 === U(0x253C) && j3.l === U(0x2500).repeat(3) + U(0x253C) + U(0x2500).repeat(3) && j3.n == null, { j0: escape(j0), j1: escape(j1), j2: escape(j2), j3, ju, ju1 });
  // (v253-pre13) THE ENDS drag their wire: dragged the way the wire leaves, the end stays; the other way, it goes with the mouse
  await pick('Output right'); await drag([2, 24], [2, 30]); await pick('Stop right'); await drag([8, 30], [8, 24]);
  await pick('Arrow up'); await drag([6, 34], [2, 34]); await pick('Arrow down'); await drag([6, 38], [3, 38]); await pick('Output left'); await drag([10, 30], [10, 24]);
  const en = { out: (await line(2)).slice(24, 31), stop: (await line(8)).slice(24), up: [], dn: [], outl: (await line(10)).slice(24) };
  for (let r = 2; r <= 6; r++) { const t = await line(r); en.up.push(t[34] || ' '); en.dn.push(t[38] || ' '); }
  check('the Ends drag their wire: an arrow to the right dragged right is a wire with the arrow at the mouse; a right stop dragged left stays and its wire runs out; an arrow to the left dragged left goes with the mouse; the tall arrow up dragged up tops its wire, the tall arrow down dragged up stays under it',
    en.out === U(0x2500).repeat(6) + U(0xF0BB) && en.stop === U(0x2500).repeat(6) + U(0xF0B4) && en.outl === U(0xF0BA) + U(0x2500).repeat(6) &&
    en.up.join('') === U(0xF0A0) + U(0x2502).repeat(4) && en.dn.join('') === ' ' + U(0x2502).repeat(3) + U(0xF0A2), { out: escape(en.out), stop: escape(en.stop), outl: escape(en.outl), up: escape(en.up.join('')), dn: escape(en.dn.join('')) });
  // (v253-pre16) THE PARTS drag a wire out of themselves
  await pick('Resistor'); await drag([2, 58], [4, 66]); await pick('Resistor upright'); await drag([7, 58], [10, 58]);
  await pick('N-FET'); await drag([8, 64], [8, 60]); await pick('Ground'); await drag([6, 70], [8, 70]); await pick('Supply'); await drag([6, 74], [8, 76]);
  await pick('NPN'); await drag([11, 58], [11, 64]); await pick('Supply'); await drag([4, 72], [1, 72]);
  const tl = { npn: (await line(11)).slice(58, 65), sup: [1, 2, 3, 4].map(() => ''), g8: (await line(8))[70] }; for (let r = 1; r <= 4; r++) tl.sup[r - 1] = (await line(r))[72];
  const pw = { l2: (await line(2)).slice(58, 67), l3: (await line(3))[66], l4: (await line(4))[66], up: [7, 8, 9, 10].map(() => ''), l8: (await line(8)).slice(60, 65), g6: (await line(6))[70], g7: (await line(7))[70] || ' ', s: [(await line(6))[74], (await line(7))[74], (await line(8)).slice(74, 77)] };
  for (let r = 7; r <= 10; r++) pw.up[r - 7] = (await line(r))[58];
  check('the parts drag a wire out of themselves: a resistor dragged right and down (its wire from its right end, one bend); an upright resistor dragged down; an N-FET dragged left (its gate lead); the ground dragged down is put at the end of its wire, the supply dragged up on top of its wire, an NPN dragged right at the end of its base wire; the supply goes down and bends',
    pw.l2 === U(0xF0BD, 0xF0BE) + U(0x2500).repeat(6) + U(0x2510) && pw.l3 === U(0x2502) && pw.l4 === U(0x2502) && pw.up.join('') === U(0xF0BC) + U(0x2502).repeat(3) && pw.l8 === U(0x2500).repeat(3) + U(0xF019, 0xF014) &&
    pw.g6 === U(0x2502) && pw.g7 === U(0x2502) && tl.g8 === U(0xF018) && tl.npn === U(0x2500).repeat(5) + U(0xF01C, 0xF01E) && tl.sup.join('') === U(0xF017) + U(0x2502).repeat(3) && pw.s[0] === U(0xF017) && pw.s[1] === U(0x2502) && pw.s[2] === U(0x2514) + U(0x2500).repeat(2), { l2: escape(pw.l2), l3: escape(pw.l3), up: escape(pw.up.join('')), l8: escape(pw.l8), g: escape(pw.g6 + pw.g7), s: pw.s.map(escape) });
  // (v253-pre17) SELECT: the wires that join the rectangle go with it - bent when it moves across them, their corner carried along when it moves toward them
  await pg.evaluate(s => { PropellerBench.open('dg3.spin2', s, { top: true, replace: true }); }, SRC); await pg.waitForTimeout(300);
  await pick('Wire'); await drag([5, 10], [5, 24]); await pick('Resistor'); await click([5, 16]);
  await pick('Select'); await drag([5, 16], [8, 16]);            // (grabbed and moved in one drag)
  const m1 = [5, 6, 7, 8].map(() => ''); for (let r = 5; r <= 8; r++) m1[r - 5] = (await line(r)).slice(10).replace(/ +$/, '');
  await drag([8, 16], [8, 19]);
  const m2 = [5, 6, 7, 8].map(() => ''); for (let r = 5; r <= 8; r++) m2[r - 5] = (await line(r)).slice(10).replace(/ +$/, '');
  const RR = U(0xF0BD, 0xF0BE), Hh = n => U(0x2500).repeat(n), Vv = U(0x2502);
  check('Select: a resistor in a wire moved DOWN takes its wires with it (each turns down beside where it was and comes in level with it); moved on to the RIGHT, the wire behind it is drawn out and the one ahead has its corner carried along',
    m1[0] === Hh(5) + U(0x2510) + '  ' + U(0x250C) + Hh(6) && m1[1] === '     ' + Vv + '  ' + Vv && m1[2] === m1[1] && m1[3] === '     ' + U(0x2514) + RR + U(0x2518) &&
    m2[0] === Hh(5) + U(0x2510) + '     ' + U(0x250C) + Hh(3) && m2[1] === '     ' + Vv + '     ' + Vv && m2[2] === m2[1] && m2[3] === '     ' + U(0x2514) + Hh(3) + RR + U(0x2518), { m1: m1.map(escape), m2: m2.map(escape) });
  // (v253-pre18) A DRAG PAST THE BOTTOM OR THE TOP OF THE { } COMMENT PUTS LINES INTO IT
  const nL = () => pg.evaluate(() => window.editor.buf.lines.length), n0 = await nL(), gu = await steps();
  await drag([8, 19], [14, 19]);                                 // the resistor (still selected), six rows down: the comment closes on row 12
  const g1 = { n: await nL(), l14: (await line(14)).slice(19, 21), l15: await line(15), l12: await line(12), steps: (await steps()) - gu, sel: await pg.evaluate(() => spin2diagram.selection) };
  await pick('Arrow up'); await drag([3, 40], [0, 40]);         // up onto the line the comment opens on (row 0): one line goes in under it
  const g2 = { n: await nL(), l0: await line(0), l1: (await line(1))[40], l4: (await line(4))[40], l5: (await line(5))[40] || ' ' };
  await pick('Wire'); { const p = await at(6, 44), p7 = await at(7, 44), q = { x: p.x, y: p.y + 14 * (p7.y - p.y) }, r = await at(8, 46); await pg.mouse.move(p.x, p.y); await pg.mouse.down(); await pg.mouse.move(q.x, q.y, { steps: 4 }); await pg.waitForTimeout(60); g2.mid = await nL(); await pg.mouse.move(r.x, r.y, { steps: 4 }); await pg.mouse.up(); await pg.waitForTimeout(60); }
  g2.end = await nL();
  check('a drag past the bottom of its { } comment puts lines in before the line it closes on (a resistor moved six rows down, three past it: three lines, the closing line after them, one undo step), past the top after the line it opens on; a drag that comes back inside leaves none',
    g1.n === n0 + 3 && g1.l14 === RR && g1.l15 === '}}' && g1.l12 === ' '.repeat(18) + Vv + '  ' + Vv && g1.steps === 1 && g1.sel && g1.sel.r0 === 14 && g2.n === n0 + 4 && g2.l0 === '{{' && g2.l1 === U(0xF0A0) && g2.l4 === U(0x2502) && g2.l5 === ' ' && g2.mid > n0 + 4 && g2.end === n0 + 4, { n0, g1, g2 });
  await pg.keyboard.press('Escape');
  await pg.evaluate(() => PropellerBench.open('dg.spin2', undefined, { top: true })).catch(() => {}); await pg.waitForTimeout(200);
  // ONLY IN A COMMENT, and back to typing
  await pg.evaluate(s => { PropellerBench.open('dg4.spin2', s, { top: true, replace: true }); }, SRC); await pg.waitForTimeout(300);
  // (v253-pre20) SELECT: a press on a part takes all its characters; dragged at once, it moves
  await pick('N-FET'); await click([3, 10]); await pick('Capacitor upright'); await click([3, 20]); await pick('Resistor'); await click([6, 10]);
  await pick('Select'); await click([3, 9]); const sp1 = await pg.evaluate(() => spin2diagram.selection);
  await click([3, 21]); const sp2 = await pg.evaluate(() => spin2diagram.selection);
  await drag([6, 11], [8, 14]); const sp3 = { sel: await pg.evaluate(() => spin2diagram.selection), l6: (await line(6)).trim(), l8: await line(8) };
  await pg.keyboard.press('Escape');
  check('Select: a press on one character of a part takes the whole part (an N-FET\'s two, an upright capacitor\'s three), and a press on a part dragged at once moves all of it (a resistor grabbed by its second character)',
    sp1 && sp1.c0 === 9 && sp1.c1 === 10 && sp1.r0 === 3 && sp2 && sp2.c0 === 19 && sp2.c1 === 21 && sp3.sel && sp3.sel.r0 === 8 && sp3.sel.c0 === 13 && sp3.sel.c1 === 14 && sp3.l6 === '' && sp3.l8 === ' '.repeat(13) + U(0xF0BD, 0xF0BE), { sp1, sp2, sel: sp3.sel, l6: escape(sp3.l6), l8: escape(sp3.l8) });
  // (v253-pre21) PARTS WHOSE TERMINALS TOUCH get a wire between them when one is dragged away
  await pick('Resistor'); await click([10, 30]); await click([10, 32]); await pick('N-FET'); await click([3, 40]); await click([4, 40]);
  await pick('Select'); await drag([10, 30], [10, 26]); await drag([4, 40], [7, 42]);
  const ab = { r: (await line(10)).slice(26, 34), f4: (await line(4)).slice(40, 43), f5: (await line(5))[42], f6: (await line(6))[42], f7: (await line(7)).slice(41, 43), f3: (await line(3)).slice(39, 41) };
  check('parts whose terminals touch get a wire between them when one is dragged away: two resistors in series pulled four cells apart; the lower of two stacked N-FETs moved down and to the right (the wire leaves the upper one\'s source, turns, and comes down into the lower one\'s drain)',
    ab.r === U(0xF0BD, 0xF0BE) + U(0x2500).repeat(4) + U(0xF0BD, 0xF0BE) && ab.f3 === U(0xF019, 0xF014) && ab.f4 === U(0x2514, 0x2500, 0x2510) && ab.f5 === U(0x2502) && ab.f6 === U(0x2502) && ab.f7 === U(0xF019, 0xF014), Object.fromEntries(Object.entries(ab).map(([k, v]) => [k, escape(v)])));
  // (v253-pre23) THE SWITCH drags as the transistors do; the phototransistor has no lead to its left
  await pick('Switch open'); await drag([1, 10], [1, 6]); await drag([11, 10], [11, 16]); await pick('Phototransistor'); await drag([8, 6], [8, 2]); await pick('Select');
  const sw = { l1: (await line(1)).slice(6, 11), l11: (await line(11)).slice(10, 17), l8: (await line(8)).slice(0, 7) };
  check('the switch (v256-pre11: a wire, 18 27) dragged left draws its lead out of its left side (its own first character left as it is), dragged right it is put at the end of a wire from the press; a phototransistor dragged left draws nothing',
    sw.l1 === U(0x2500).repeat(3) + U(0xF012, 0xF01B) && sw.l11 === U(0x2500).repeat(5) + U(0xF012, 0xF01B) && sw.l8 === '     ' + U(0xF01D, 0xF01E), Object.fromEntries(Object.entries(sw).map(([k, v]) => [k, escape(v)])));
  // (v253-pre22) SELECT: Delete or Backspace erases what is selected
  const du = await steps(); await click([10, 26]); await pg.keyboard.press('Delete');
  const de = { l10: (await line(10)).slice(26, 34), sel: await pg.evaluate(() => spin2diagram.selection), steps: (await steps()) - du };
  await click([7, 42]); await pg.keyboard.press('Backspace'); de.l7 = (await line(7)).slice(41, 43).trim(); de.now = await pg.evaluate(() => spin2diagram.now);
  await pg.keyboard.press('Escape');
  check('Select: Delete erases what is selected (a resistor: its two cells blank, its wire left, one undo step, the rectangle gone); Backspace does the same; the tool stays in hand',
    de.l10 === '  ' + U(0x2500).repeat(4) + U(0xF0BD, 0xF0BE) && de.sel == null && de.steps === 1 && de.l7 === '' && de.now === 'Select', { ...de, l10: escape(de.l10) });
  // (v253-pre22) SELECT: copy, cut and paste - the rectangle's text on the clipboard; a paste goes in at the mouse and is then the rectangle
  await pick('Select'); await click([3, 40]);                    // the upper N-FET (its two characters)
  const clip = async (type, text) => pg.evaluate(([type, text]) => { const dt = new DataTransfer(); if (text != null) dt.setData('text/plain', text); const ev = new ClipboardEvent(type, { clipboardData: dt, bubbles: true, cancelable: true }); window.editor.ta.dispatchEvent(ev); return { text: dt.getData('text/plain'), stopped: ev.defaultPrevented }; }, [type, text]);
  const cc = await clip('copy'), c3 = await line(3);
  await hover([9, 50]); const cu = await steps(); const cv = await clip('paste', cc.text + '\n' + cc.text);
  const cp = { l9: (await line(9)).slice(50, 52), l10: (await line(10)).slice(50, 52), sel: await pg.evaluate(() => spin2diagram.selection), steps: (await steps()) - cu };
  const cx = await clip('cut'); cp.cut = { text: cx.text, l9: (await line(9)).slice(50).trim(), l10: (await line(10)).slice(50).trim(), l3: (await line(3)) === c3 };
  await pg.keyboard.press('Escape');
  check('Select: Ctrl+C puts the rectangle\'s text on the clipboard and leaves the drawing; a paste of two rows goes in at the cell the mouse is over, in one undo step, and is then the rectangle; Ctrl+X puts it on the clipboard and erases it',
    cc.text === U(0xF019, 0xF014) && cc.stopped && cv.stopped && cp.l9 === cc.text && cp.l10 === cc.text && cp.sel && cp.sel.r0 === 9 && cp.sel.r1 === 10 && cp.sel.c0 === 50 && cp.sel.c1 === 51 && cp.steps === 1 &&
    cp.cut.text === cc.text + '\n' + cc.text && cp.cut.l9 === '' && cp.cut.l10 === '' && cp.cut.l3, { cc: escape(cc.text), cv, cp: { ...cp, l9: escape(cp.l9), l10: escape(cp.l10), cut: { ...cp.cut, text: escape(cp.cut.text) } } });
  // (v253-pre25; Chip: "Does undo work with all these features we've added?") UNDO AND REDO of what the tools do: the text is as
  // it was, and as it became; a wire given up with Esc leaves nothing for Redo; an Undo lets the Select rectangle go
  const whole = () => pg.evaluate(() => window.editor.buf.lines.join('\n')), redoN = () => pg.evaluate(() => window.editor.buf.redoStack.length);
  const und = [];
  for (const [name, fn] of [
    ['wire by clicks', async () => { await pick('Wire'); await click([1, 30]); await click([1, 36]); await click([2, 36]); await click([2, 36]); }],
    ['a transistor dragged right', async () => { await pick('PNP'); await drag([5, 20], [6, 28]); }],
    ['a move past the bottom', async () => { await pick('Select'); await drag([6, 28], [13, 30]); }],
    ['Delete', async () => { await click([13, 30]); await pg.keyboard.press('Delete'); }],
    ['a paste', async () => { await hover([2, 44]); await clip('paste', 'AB\nCD'); }]]) {
    const t0 = await whole(), s0 = await steps(); await fn(); const t1 = await whole(), n = (await steps()) - s0;
    for (let i = 0; i < n; i++) await pg.evaluate(() => editor.undo()); const tu = await whole(), selU = await pg.evaluate(() => spin2diagram.selection);
    for (let i = 0; i < n; i++) await pg.evaluate(() => editor.redo()); const tr = await whole();
    und.push({ name, n, changed: t1 !== t0, undo: tu === t0, redo: tr === t1, selU });
  }
  await pick('Wire'); await click([9, 30]); await hover([10, 36]); const rdBefore = await redoN(), tEsc = await whole(); await pg.keyboard.press('Escape'); const rd = { n: await redoN(), same: (await whole()) !== tEsc };
  await pg.keyboard.press('Escape');
  check('undo and redo: a wire laid by clicks, a transistor dragged to the end of its wire, a part moved past the comment\'s end, Delete and a paste are each ONE step that Undo takes back whole and Redo brings back whole; an Undo lets the Select rectangle go; a wire started and given up with Esc leaves nothing for Redo',
    und.every(u => u.n === 1 && u.changed && u.undo && u.redo && u.selU == null) && rd.n === 0 && rd.same, { und, rd, rdBefore });
  // (v253-pre26; Chip: "I just erased a block of diagram stuff and Ctrl+Z doesn't bring it back.") WITH THE REAL KEYS, the keyboard
  // not in the editor (as after Edit > Diagram…): a tool picked with the mouse and used gives the editor the keyboard
  await pg.evaluate(() => { document.activeElement && document.activeElement.blur(); });
  await pg.click('#dg-win .dg-b[data-name="Box"]'); await drag([5, 60], [8, 70]); const kz0 = await whole();
  await pg.evaluate(() => { document.activeElement && document.activeElement.blur(); });
  await pg.click('#dg-win .dg-b[data-name="Select"]'); await pg.evaluate(() => { document.activeElement && document.activeElement.blur(); });
  await drag([4, 59], [9, 71]); await pg.keyboard.press('Delete'); const kz1 = await whole();
  await pg.keyboard.press('Control+z'); const kz2 = await whole(); await pg.keyboard.press('Control+y'); const kz3 = await whole();
  await pg.evaluate(() => { document.activeElement && document.activeElement.blur(); }); await pg.keyboard.press('Control+z'); const kz4 = await whole();
  await pg.keyboard.press('Escape');
  check('the keys after a tool was used: a block erased with Delete comes back with Ctrl+Z and goes again with Ctrl+Y, though the keyboard was not in the editor when the tool was picked - and Ctrl+Z works even with the keyboard taken from the editor again',
    kz1 !== kz0 && kz2 === kz0 && kz3 === kz1 && kz4 === kz0, { erased: kz1 !== kz0, back: kz2 === kz0, again: kz3 === kz1, back2: kz4 === kz0 });
  const codeBefore = await line(14); await pick('Wire'); await drag([14, 2], [14, 8]);
  const refuse = { same: (await line(14)) === codeBefore, hint: await pg.evaluate(() => document.querySelector('#dg-win .dg-hint').textContent) };
  await pg.keyboard.press('Escape');
  const off = await pg.evaluate(() => ({ now: spin2diagram.now, cursor: window.editor.scroller.style.cursor }));
  check('the tools draw in comments only (a drag over code changes nothing and the window says why); Esc puts the tool down and the editor is for typing again',
    refuse.same && /comments only/.test(refuse.hint) && off.now == null && off.cursor === '', { refuse, off });
  // (v258-pre8; Chip: "When it is in diagram mode, it should never leave crosshair mode while in the editor") the crosshair
  // holds over the editor's own pointers - a live control's finger (set on the scroller) and the text bar of the lines inside.
  { await pick('Resistor');
    const on = await pg.evaluate(() => { const sc = window.editor.scroller; sc.style.cursor = 'pointer'; const inner = sc.querySelector('*');
      return { sc: getComputedStyle(sc).cursor, inner: inner ? getComputedStyle(inner).cursor : 'crosshair' }; });
    await pg.keyboard.press('Escape');
    const offC = await pg.evaluate(() => { const sc = window.editor.scroller; sc.style.cursor = 'pointer'; const c = getComputedStyle(sc).cursor; sc.style.cursor = ''; return c; });
    check('with a Diagram tool in hand the pointer is a crosshair all over the editor, even where a live control would show a finger; after Esc the editor\'s own pointers come back',
      on.sc === 'crosshair' && on.inner === 'crosshair' && offC === 'pointer', { on, offC }); }
  // (v258-pre9; Chip: "These symbols are way undersized and unreadable ... have the '+' and '-' marks on them.") drawn pictures
  { const ic = await pg.evaluate(() => ['Op-amp', 'Comp', 'Comp OC', 'Vreg', 'Gen'].map(n => { const b = [...document.querySelectorAll('#dg-win .dg-b')].find(b => b.dataset.name === n), v = b && b.querySelector('.dg-g svg'), r = v && v.getBoundingClientRect(), br = b && b.getBoundingClientRect();
      return { n, svg: !!v, w: r ? Math.round(r.width) : 0, inside: !!r && r.left >= br.left && r.right <= br.right && r.top >= br.top }; }));
    check('the Op-amp, Comp, Comp OC, Vreg and Gen buttons show drawn pictures about as wide as the other full-size symbols, inside their buttons',
      ic.every(q => q.svg && q.w >= 40 && q.inside), ic); }
  // (16 Dec 2026; Chip: "a slightly-different-colored box in the upper-right ... lets you select one of the 23 symbols in a
  // temporary box laid over the other stuff ... it doesn't waste a bunch of space" - "Do what you think is right.") SYMBOLS
  { const size = () => pg.evaluate(() => { const r = document.getElementById('dg-win').getBoundingClientRect(); return Math.round(r.width) + 'x' + Math.round(r.height); });
    const S = () => pg.evaluate(() => { const el = document.getElementById('dg-win'), b = el.querySelector('.dg-sym'), p = el.querySelector('.dg-pop'), br = b.getBoundingClientRect(), pr = p.getBoundingClientRect(), wr = el.getBoundingClientRect(), tr = b.closest('.dg-row').getBoundingClientRect();
      return { glyph: b.querySelector('.dg-g').textContent, on: b.classList.contains('on'), open: !p.hidden, n: p.querySelectorAll('.dg-s').length, inRow: br.top >= tr.top && br.bottom <= tr.bottom + 1, right: Math.round(wr.right - br.right), under: pr.top >= br.bottom, inside: pr.left >= wr.left && pr.right <= wr.right + 1 && pr.bottom <= wr.bottom, now: spin2diagram.now, hint: el.querySelector('.dg-hint').textContent }; });
    const z0 = await size(), s0 = await S();
    await pg.click('#dg-win .dg-sym'); const z1 = await size(), s1 = await S();
    await pg.keyboard.press('Escape'); const s1b = await S();
    await pg.click('#dg-win .dg-sym'); await pg.click('#dg-win .dg-s[data-name="Omega"]'); const z2 = await size(), s2 = await S();
    check('Symbols: one button at the right end of the Tools row; a press lays a box of the 23 over the rows below (the window keeps its size), Esc shuts it; a pick shuts it with the symbol in hand, shown on the button',
      s0.glyph === 'Ω±√' && !s0.open && s0.inRow && s0.right < 20 && s1.open && s1.n === 23 && s1.under && s1.inside && z1 === z0 && /pick one/.test(s1.hint) && !s1b.open && s1b.now == null
      && !s2.open && s2.now === 'Omega' && s2.glyph === 'Ω' && s2.on && z2 === z0 && /Ω Omega/.test(s2.hint), { z0, z1, z2, s0, s1, s1b, s2 });
    const rows = await pg.evaluate(() => { const L = window.editor.buf.lines, code = L.findIndex(t => /^PUB go/.test(t)); return { code, com: code - 3, n: L.length }; });
    await pg.evaluate(r => window.editor.revealLine ? window.editor.revealLine(r) : 0, rows.com);
    const n0 = await steps();
    await click([rows.com, 40]); const c1 = await line(rows.com); await click([rows.com, 42]); const c2 = await line(rows.com), n1 = await steps();
    await pg.click('#dg-win .dg-sym'); await pg.click('#dg-win .dg-s[data-name="Micro"]'); await click([rows.com, 40]); const c3 = await line(rows.com);
    const codeBefore2 = await line(rows.code);
    await click([rows.code, 6]); const k1 = await line(rows.code), n2 = await steps();
    await pg.keyboard.press('Control+z'); const k2 = await line(rows.code);
    await pg.keyboard.press('Escape'); const s3 = await S();
    check('a symbol in hand is placed again and again: in a comment it goes OVER the cell (nothing shifts), outside a comment it is INSERTED there as if typed, one undo step each (Ctrl+Z); Esc puts it down and the button is as it was',
      c1[40] === 'Ω' && c2[40] === 'Ω' && c2[42] === 'Ω' && n1 === n0 + 2 && c3[40] === 'µ' && c3[42] === 'Ω' && c3.length === c2.length
      && codeBefore2 === 'PUB go()' && k1 === 'PUB goµ()' && k2 === 'PUB go()' && s3.now == null && s3.glyph === 'Ω±√' && !s3.on, { c1, c2, c3, n0, n1, n2, k1, k2, s3, rows });
    const font = await pg.evaluate(async () => { const w = c => { const x = document.createElement('canvas').getContext('2d'); x.font = '40px Spin2Mono'; const a = x.measureText(c).width; x.font = '40px serif'; return [a, x.measureText(c).width]; };
      await document.fonts.load('40px Spin2Mono', '\u2023'); return { ok: document.fonts.check('40px Spin2Mono', '\u2023\uF016ΩΔ∞'), syms: spin2diagram.symbols.length, blk: w('\u2023'), m: w('M') }; });
    check('every symbol is in the editor\'s font - the rounded block (U+2023, from the Parallax font) too: one cell wide', font.ok && font.syms === 23 && Math.abs(font.blk[0] - font.m[0]) < 0.01, font);
  }
  // (v256-pre7; Chip: "add these two new PFET and NFET right-side characters" - "two new characters that are each full-height,
  // half-width solid rectangles ... to show both open and closed pushbuttons" - "How about we just make 4 proper corner pieces?")
  // (v258-pre4) PART OF A THICK BOX SELECTED AND DRAGGED AWAY GROWS THE BOX (Chip: "Dragging a thick box selection should grow it, right?")
  { await pg.keyboard.press('Escape');
    await pg.evaluate(s => { PropellerBench.open('dg8.spin2', s, { top: true, replace: true }); }, '{{\n' + '\n'.repeat(12) + '}}\nPUB go()\n  repeat\n');
    await pg.waitForTimeout(300);
    const box = async (r0, r1) => { const o = []; for (let r = r0; r <= r1; r++) o.push((await line(r)).replace(/\s+$/, '')); return o; };
    const want = (c0, c1, rows) => [' '.repeat(c0) + U(0xF004) + U(0xF010).repeat(c1 - c0 - 1) + U(0xF005), ...Array(rows).fill(' '.repeat(c0) + U(0xF012) + ' '.repeat(c1 - c0 - 1) + U(0xF013)), ' '.repeat(c0) + U(0xF006) + U(0xF011).repeat(c1 - c0 - 1) + U(0xF007)];
    const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
    await pick('Thick box'); await drag([2, 10], [5, 20]);
    await pick('Select'); await drag([1, 16], [6, 21]); await drag([3, 18], [3, 23]); const g1 = await box(2, 5);          // its right half, five to the right
    await pg.keyboard.press('Escape'); await pick('Select'); await drag([4, 9], [6, 26]); await drag([5, 12], [7, 12]); const g2 = await box(2, 7);   // its lower part, two down
    await pg.keyboard.press('Escape'); await pick('Select'); await drag([1, 22], [8, 26]); await drag([4, 24], [4, 21]); const g3 = await box(2, 7);   // its right end, three back to the left
    await pg.keyboard.press('Escape');
    check('a thick box, part of it selected and dragged: its right half moved right leaves the top and the bottom whole (the box is wider), its lower part moved down lengthens both walls, and moved back toward the rest the box is smaller - never torn',
      same(g1, want(10, 25, 2)) && same(g2, want(10, 25, 4)) && same(g3, want(10, 22, 4)), { g1: g1.map(escape), g2: g2.map(escape), g3: g3.map(escape) });
  }
  // THE NEW PIECES: the FETs are put with the arrowed right piece (20, 21); the push buttons (18 27, 19 27); the Thick box tool;
  // a FET drawn before (25 27) is still one part to Select.
  { await pg.keyboard.press('Escape');
    await pg.evaluate(s => { PropellerBench.open('dg7.spin2', s, { top: true, replace: true }); }, '{{\n' + '\n'.repeat(8) + ' '.repeat(40) + U(0xF019, 0xF01B) + '\n\n}}\nPUB go()\n  repeat\n');
    await pg.waitForTimeout(300);
    await pick('Thick box'); await drag([2, 10], [5, 20]); const tb = [await line(2), await line(3), await line(4), await line(5)], n0 = await steps();
    await pick('P-FET'); await click([7, 12]); await pick('Button open'); await click([7, 20]); await pick('Button closed'); await click([7, 30]); const l7 = await line(7);
    await pick('Wire'); await drag([3, 6], [3, 10]); const l3 = await line(3);          // a wire up to the wall: the wall stays
    await pick('Select'); await click([9, 41]); const so = await pg.evaluate(() => spin2diagram.selection);
    await click([7, 19]); const sb = await pg.evaluate(() => spin2diagram.selection);
    await pg.keyboard.press('Escape');
    const fonts = await pg.evaluate(async () => { const all = '\uF004\uF005\uF006\uF007\uF010\uF011\uF012\uF013\uF014\uF015'; await document.fonts.load('40px Spin2Mono', all);
      const x = document.createElement('canvas').getContext('2d'); x.font = '100px Spin2Mono'; const m = c => { const t = x.measureText(c); return [Math.round(t.width), Math.round(t.actualBoundingBoxLeft), Math.round(t.actualBoundingBoxRight), Math.round(t.actualBoundingBoxAscent + t.actualBoundingBoxDescent)]; };
      return { ok: document.fonts.check('40px Spin2Mono', all), l: m('\uF012'), r: m('\uF013'), t: m('\uF010'), wire: m('\u2502'), arrowP: m('\uF015'), plain: m('\uF01B'), dia: [...all].every(c => /[\uF000-\uF015]/.test(c)) }; });
    check('the Thick box tool: a drag lays the round corners (4 5 6 7), the top\'s bars (16), the bottom\'s (17) and the walls (18 left, 19 right), in one undo step; a wire drawn up to the wall leaves the wall as it is',
      tb[0] === ' '.repeat(10) + U(0xF004) + U(0xF010).repeat(9) + U(0xF005) && tb[1] === ' '.repeat(10) + U(0xF012) + ' '.repeat(9) + U(0xF013) && tb[2] === tb[1] && tb[3] === ' '.repeat(10) + U(0xF006) + U(0xF011).repeat(9) + U(0xF007)
      && l3.slice(6, 11) === U(0x2500).repeat(4) + U(0xF012), { tb: tb.map(escape), l3: escape(l3), n0 });
    check('the P-FET is put with its arrowed right piece (26 21), the push buttons as 18 27 (open) and 19 27 (closed) with the contacts under the mouse; Select takes a button\'s two characters as one part, and a FET drawn before with the plain right piece (25 27) too',
      l7.slice(11, 13) === U(0xF01A, 0xF015) && l7.slice(19, 21) === U(0xF012, 0xF01B) && l7.slice(29, 31) === U(0xF013, 0xF01B) && so && so.r0 === 9 && so.c0 === 40 && so.c1 === 41 && sb && sb.c0 === 19 && sb.c1 === 20, { l7: escape(l7), so, sb });
    check('the new characters are in the editor\'s font, one cell wide: the half blocks fill the left and the right half of the cell and are as tall as an upright wire (and a little over, into the lines above and below), the bar is a quarter of that, and the P-FET\'s arrow reaches back into the cell before it (the channel\'s line is there)',
      fonts.ok && fonts.dia && fonts.l[0] === 60 && fonts.r[0] === 60 && Math.abs(fonts.l[2] - 30) <= 1 && Math.abs(fonts.r[1] + 30) <= 1 && fonts.l[3] >= fonts.wire[3] && fonts.l[3] <= fonts.wire[3] + 14 &&      /* (a wall runs 64 into the cells above and below: no hairline across it where two lines meet) */ Math.abs(fonts.t[3] - fonts.wire[3] / 4) <= 2 && fonts.arrowP[1] >= 6 && fonts.plain[1] <= 1, fonts);
  }
  // ── (v257-pre14) THE POT'S TWO BUTTONS, AND CHECK ──
  // Chip, 20 Dec 2026, 02:12: "do 1 through 6 above" - 3: "A POT / KNOB IN A DRAWING ... in the Diagram window's parts"; 5: "A CHECK / READ BUTTON IN THE
  // DIAGRAM WINDOW. One press reads the schematic the cursor is in ... and says in the window what was understood - the block's lines - and what was not"
  { const fs = require('fs'), PT = fs.readFileSync(path.join(__dirname, 'fixtures', 'schematic', 'Pot_Schematic.spin2'), 'utf8');
    await pg.evaluate(s => { PropellerBench.open('dg2.spin2', s, { top: true, replace: true }); spin2diagram.open(); }, SRC); await pg.waitForTimeout(300);
    const row = await pg.evaluate(() => [...document.querySelectorAll('#dg-win .dg-row')].map(r => r.querySelector('.dg-n').textContent + ' ' + [...r.querySelectorAll('.dg-b')].map(b => b.querySelector('.dg-l').textContent).join(',')).find(s => /^Controls/.test(s)));
    const hex = (r, c0, n) => pg.evaluate(([r, c0, n]) => [...editor.buf.lines[r].slice(c0, c0 + n)].map(x => x.charCodeAt(0).toString(16)).join(' '), [r, c0, n]);
    const n1 = await pick('Pot'); await click([3, 20]); const potL = await hex(3, 19, 2);
    const n2 = await pick('Pot right'); await click([5, 20]); const potR = await hex(5, 20, 2); await drag([7, 20], [7, 26]); const potW = await hex(7, 20, 7);
    await pg.keyboard.press('Escape');
    check('(v257) THE POT IS IN THE DIAGRAM WINDOW, TWICE - (v258) first in the Controls row (it is put and dragged as a transistor is): "Pot" puts 187 188 - the wiper\'s arrow, then the upright resistor under the mouse - and the second "Pot" puts 188 186, the resistor under the mouse and the arrow to its right; that one dragged to the right draws its wiper\'s wire out',
      row === 'Controls Pot,Pot,LDR,Open,Closed,Toggle,Gen' && n1 === 'Pot' && potL === 'f0bb f0bc' && n2 === 'Pot right' && potR === 'f0bc f0ba' && potW === 'f0bc f0ba 2500 2500 2500 2500 2500', { row, n1, potL, n2, potR, potW });
    const press = sel => pg.evaluate(sel => { const b = document.querySelector('#dg-win ' + sel); if (!b) return false; b.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })); return true; }, sel);
    const pane = () => pg.evaluate(() => { const el = document.getElementById('dg-win'), p = el.querySelector('.dg-read'), h = el.querySelector('.dg-hint'); return { shown: !p.hidden, head: p.hidden ? '' : (p.querySelector('.dg-rh span') || {}).textContent, lines: p.hidden || !p.querySelector('.dg-rl') ? '' : p.querySelector('.dg-rl').textContent, ok: !!p.querySelector('.dg-rt.ok'), probs: [...p.querySelectorAll('.dg-p')].map(x => x.textContent), go: p.querySelectorAll('.dg-p.go').length, hint: h.textContent, bad: h.classList.contains('bad'), now: spin2diagram.now || null,
      at: (() => { const b = el.querySelector('.dg-chk'), s = el.querySelector('.dg-sym'), g = b.parentElement; return [b.offsetLeft - g.offsetLeft, s.offsetLeft - b.offsetLeft, b.querySelector('.dg-l').textContent]; })(), w: [p.hidden ? 0 : p.offsetWidth, el.querySelector('.dg-grid').offsetWidth] }; });
    await press('.dg-chk'); const none = await pane();      // (the scratch file: two pots and nothing else - a drawing, with ends that join nothing)
    await pg.evaluate(s => { PropellerBench.open('Pot_Schematic.spin2', s, { top: true, replace: true }); editor.setSelection({ line: 5, ch: 3 }, { line: 5, ch: 3 }); }, PT); await pg.waitForTimeout(300);
    await press('.dg-chk'); const good = await pane(), text0 = await pg.evaluate(() => editor.text);
    await pg.evaluate(() => { const L = editor.buf.lines, r = L.findIndex(l => l.includes('P8')), c = L[r].indexOf('\u2500') + 2; editor.buf.replace({ line: r, ch: c }, { line: r, ch: c + 1 }, ' ', { ...editor.sel }, null);
      const r2 = L.findIndex(l => l.includes('220') && l.includes('red')), c2 = L[r2].indexOf('220'); editor.buf.replace({ line: r2, ch: c2 }, { line: r2, ch: c2 + 3 }, '   ', { ...editor.sel }, null); editor.setSelection({ line: 5, ch: 3 }, { line: 5, ch: 3 }); });
    await press('.dg-chk'); const bad = await pane(); await press('.dg-p.go'); const went = await pg.evaluate(() => editor.sel.head.line + 1 + ',' + (editor.sel.head.ch + 1));
    await press('.dg-rx'); const shut = await pane();
    check('(v257) CHECK, beside Symbols in the Tools row ((v258) the seventh of eight columns): one press reads the schematic the cursor is in, with no run, and a pane in the window says what was understood - "Schematic knob, lines 1-16: 5 parts, 6 nodes." and its breadboard lines, the pot first, with "Everything joins" - and the text is not touched and no tool is taken in hand; with a wire cut and a value rubbed out it lists what is to look at, each with its line and column (R1 has no value; R2\'s end is on a wire that goes nowhere), the lines it still understood, and the hint says how many; a click on one puts the cursor there; its x shuts the pane; the pane is as wide as the rows above it and no wider',
      none.shown && none.probs.length >= 2 && good.shown && good.head === 'Schematic knob, lines 1-16: 5 parts, 6 nodes.' && /^POT1:\s+pot\s+3V3 P0 GND 10k\nR1:\s+r\s+P0 n1 220\n/.test(good.lines) && good.ok && !good.probs.length && !good.bad && /reads as a whole circuit/.test(good.hint) && good.now === null && text0 === PT
      && good.at[0] === 6 * 58 && good.at[1] === 58 && good.at[2] === 'Check' && good.w[0] >= good.w[1] && good.w[0] <= good.w[1] + 100
      && bad.shown && bad.probs.length === 2 && bad.go === 2 && /^line 6, column \d+: R1 \(resistor\) has no value beside it$/.test(bad.probs[0]) && /^line 11, column \d+: R2's a is on a wire that goes nowhere else/.test(bad.probs[1]) && !/^R1:/m.test(bad.lines) && /^R2:/m.test(bad.lines) && bad.bad && /2 things to look at/.test(bad.hint)
      && /^6,\d+$/.test(went) && !shut.shown && /Pick a tool/.test(shut.hint), { none, good, same: text0 === PT, bad, went, shut });
  }
  // ── (v258-pre1) THE PANE IN EIGHT COLUMNS - PASSIVE, ACTIVE IN TWO LINES, CONTROLS -, THE TOGGLE, THE GENERATOR'S BOX ──
  // Chip, 20 Dec 2026, 05:13 - 05:28, of mock-ups: "That all looks good." - "give Active a 2nd line and also move the active switches
  // there" - "Move the FETs down to the line below and you can save a column"; the crystal goes ("it's confusing to present and not
  // support"); "ONE Toggle button (arm up; a click on a placed one flips it)"; the generator "presented in a box with setup and value info".
  { await pg.evaluate(s => { PropellerBench.open('dg3.spin2', s, { top: true, replace: true }); spin2diagram.open(); }, SRC); await pg.waitForTimeout(300);
    const rows = await pg.evaluate(() => [...document.querySelectorAll('#dg-win .dg-row')].map(r => r.querySelector('.dg-n').textContent + ': ' + [...r.querySelectorAll('.dg-b, .dg-gap')].map(b => b.classList.contains('dg-gap') ? '_' : b.dataset.name).join(',')));
    const cols = await pg.evaluate(() => [...document.querySelectorAll('#dg-win .dg-grid')].map(g => getComputedStyle(g).gridTemplateColumns.split(' ').length));
    const hex = (r, c0, n) => pg.evaluate(([r, c0, n]) => [...editor.buf.lines[r].slice(c0, c0 + n)].map(x => x.charCodeAt(0).toString(16)).join(' '), [r, c0, n]);
    check('(v258) THE PANE: EIGHT COLUMNS; Passive (Resistor, Capacitor and Inductor each sideways and upright, Supply, Ground), Active in two lines (Diode and LED, each sideways and upright, Photo, NPN, PNP; then N-FET, P-FET and the two switches worked by a wire), Controls (Pot twice, LDR, the two buttons, Toggle, Gen); no Crystal; the op-amp, comparators and regulator are not shown before they are parts',
      rows[1] === 'Passive: Resistor,Resistor upright,Capacitor,Capacitor upright,Inductor,Inductor upright,Supply,Ground' && rows[2] === 'Active: Diode,Diode upright,LED,LED upright,Phototransistor,NPN,PNP,_,N-FET,P-FET,Switch open,Switch closed,Op-amp,Comp,Comp OC,Vreg'
      && rows[3] === 'Controls: Pot,Pot right,LDR,Button open,Button closed,Toggle,Gen' && cols.every(n => n === 8) && !rows.some(r => /Crystal/.test(r)), { rows, cols });
    await pick('Diode upright'); await click([2, 20]); const du = await hex(2, 19, 3); await pick('LED upright'); await click([4, 20]); const lu = await hex(4, 19, 3); await pick('LDR'); await click([6, 20]); const ld = await hex(6, 19, 2);
    await pick('Toggle'); await click([8, 20]); const t0 = await hex(8, 18, 3), n0 = await steps(); await click([8, 19]); const t1 = await hex(8, 18, 3); await click([8, 20]); const t2 = await hex(8, 18, 3), n2 = await steps();
    await pg.evaluate(() => editor.undo()); const t3 = await hex(8, 18, 3);
    check('(v258) the new parts go in as their recipes: Diode upright 156 157 158 and LED upright 156 157 159 with the middle one under the mouse, LDR 164 188 (the resistor under the mouse); Toggle a wire, its arm up (2) and 27, the contacts under the mouse - and a click with it in hand on a toggle already drawn turns its arm over (3), again back (2), each one Undo',
      du === 'f09c f09d f09e' && lu === 'f09c f09d f09f' && ld === 'f0a4 f0bc' && t0 === '2500 f002 f01b' && t1 === '2500 f003 f01b' && t2 === '2500 f002 f01b' && n2 === n0 + 2 && t3 === '2500 f003 f01b', { du, lu, ld, t0, t1, t2, t3, n0, n2 });
    await pick('Gen'); await click([1, 2]); const box = await pg.evaluate(() => editor.buf.lines.slice(1, 7));
    await pg.keyboard.press('Escape');
    const rd = await pg.evaluate(() => { const R = Schematic.read(editor.text, { from: 1, to: 8, named: true }); return { boxes: R.boxes.map(b => [b.id, b.kind, b.extra.join(' '), b.pins.map(q => q.pin).join()]), lines: Schematic.toBreadboard(R).lines.map(l => l.trim().replace(/\s+/g, ' ')) }; });
    check('(v258; narrowed in v258-pre9) GEN drops the signal generator\'s box whole, its top left at the mouse, 13 cells inside like the op-amp\'s: GEN1 and its pin out on the first line (a tee in the wall, a wire out of it), then gen sine, 1.65V \u00B11V and 100kHz (v258-pre9) - and the reader takes it as that generator',
      /^\{?\s*\u250C\u2500{13}\u2510/.test(box[0].slice(1)) && box[1].includes('\u2502 GEN1    out \u251C\u2500') && box[2].includes('\u2502 gen    sine \u2502') && box[3].includes('\u2502 1.65V   \u00B11V \u2502') && box[4].includes('\u2502 100kHz      \u2502') && /\u2514\u2500{13}\u2518/.test(box[5])
      && rd.boxes.length === 1 && rd.boxes[0][1] === 'gen' && rd.boxes[0][2] === 'sine 1.65V \u00B11V 100kHz' && rd.boxes[0][3] === 'out' && rd.lines.some(l => /^GEN1: gen n1 GND sine 1\.65V \u00B11V 100kHz/.test(l)), { box, rd });
  }
  // ── (v258-pre2) THE FOUR CHIP BOXES: Op-amp, Comp, Comp OC, Vreg - dropped whole, 13 inside, the next free U number ──
  { await pg.evaluate(s => { PropellerBench.open('dg4.spin2', s, { top: true, replace: true }); spin2diagram.open(); }, SRC); await pg.waitForTimeout(300);
    await pick('Op-amp'); await click([1, 2]); await pick('Comp'); await click([1, 24]); await pick('Comp OC'); await click([6, 2]); await pick('Vreg'); await click([6, 24]);
    await pg.keyboard.press('Escape');
    const L = await pg.evaluate(() => editor.buf.lines.slice(1, 12));
    const rd = await pg.evaluate(() => { const R = Schematic.read(editor.text, { from: 1, to: 12, named: true }); return { boxes: R.boxes.map(b => [b.id, b.kind, b.pins.map(q => q.pin).join()]), lines: Schematic.toBreadboard(R).lines.map(l => l.trim().replace(/\s+/g, ' ').replace(/ ' .*$/, '')) }; });
    const inner = L.flatMap(l => [...l.matchAll(/[\u2502\u2524]([^\u2502\u251C\u2524]{13})[\u2502\u251C]/g)].map(m => m[1]));
    const kinds = rd.boxes.map(b => b[1]).sort().join();
    check('(v258-pre2) OP-AMP, COMP, COMP OC AND VREG drop their boxes whole, each 13 cells inside (left words one space from the left wall, right words ending one space from the right wall, Vreg two lines tall with no gnd pin since v258-pre9 - its ground is GND); each takes the next free U number (U1, U2, U3); the reader takes them as an op-amp (LM358), a comparator, an open-collector comparator (LM393) and a regulator',
      L[0].includes('\u250C' + '\u2500'.repeat(13) + '\u2510') && L[1].includes('\u2500\u2524 in+     out \u251C\u2500') && inner.some(t => t === ' opamp    U1 ') && inner.some(t => t === ' comp     U2 ') && inner.some(t => t === ' comp oc  U3 ')
      && inner.some(t => t === ' vreg   3.3V ') && !inner.some(t => /gnd/.test(t)) && !L.some(l => l.includes('\u252C')) && rd.lines.some(l => /^U4: vreg n\d+ n\d+ GND 3\.3/.test(l))
      && kinds === 'comp,comp,opamp,vreg' && rd.lines.some(l => /^U1: opamp n\d+ n\d+ n\d+ LM358$/.test(l)) && rd.lines.some(l => /^U3: comp .* LM393/.test(l)), { L, rd, inner });
  }
  // (v258-pre7; Chip, 20 Dec 2026, of a pin label's lead moved from below its wire to above it, the lead still opening down
  // and the wire laid through it: "Can you think of other such things ...? We should fix these" - "Let's try all five.")
  // On text, through spin2diagram._move (a drag does the same, below): Wire ends turn; parts with a direction go round;
  // a mirrored end turns and takes its word across; landing on something is refused; a press takes a part's labels.
  { const R = await pg.evaluate(() => { const C = n => String.fromCharCode(0xF000 + n);
      const run = (rows, s, dr, dc) => { const L = ['{{', ...rows, '', '', '', '}}'], r = spin2diagram._move(L, { r0: s[0] + 1, c0: s[1], r1: s[2] + 1, c1: s[3] }, dr, dc); return { ok: r.ok, lines: r.lines.slice(1, -1).filter((l, i, a) => i < a.length) }; };
      const o = {};
      o.lead = run(['', '', '', '', '──────┬──────', '      │', '      └' + C(187) + 'P0'], [6, 6, 6, 9], -4, 0);
      o.leadDown = run(['', '      ┌' + C(187) + 'P0', '      │', '──────┴──────', '', '', ''], [1, 6, 1, 9], 4, 0);
      o.leadSide = run(['', '│', '├──' + C(187) + 'P0', '│', ''], [2, 1, 2, 5], 0, -1).ok;
      o.ground = run(['', '', '', '', '────┬────', '    │', '    ' + C(24)], [6, 4, 6, 4], -4, 0);
      o.led = run(['', '', '         │', '───' + C(166) + C(168) + '────┤', '         │', '', ''], [3, 3, 3, 4], 0, 10);
      o.pin = run(['', '         │', 'P8 ' + C(169) + '─────┤', '         │', ''], [2, 0, 2, 3], 0, 12);
      o.land = run(['', '  ' + C(189) + C(190), '', '──────────', ''], [1, 2, 1, 3], 2, 3);
      o.along = run(['', '──────┬──────', '      │', '      │', '      └' + C(187) + 'P0'], [4, 6, 4, 9], -2, 0);
      const LL = ['{{', '   R1', '──' + C(189) + C(190) + '──', '  220', '', 'POT1 ' + C(187) + C(188), '10k', '}}'];
      o.press1 = spin2diagram._press(LL, 2, 2); o.press2 = spin2diagram._press(LL, 5, 6);
      return o; });
    const L = x => x.lines, C = n => String.fromCharCode(0xF000 + n);
    check('Select, a move PAST the wire a cell joins (v258-pre7): a pin label\'s lead moved from below its wire to above it turns (└ to ┌) and its wire comes up from the junction to it, nothing left below and nothing laid through it; moved back down it turns again (┌ to └); a move toward the junction that stays short of it only shortens the wire',
      R.lead.ok && L(R.lead)[2] === '      ┌' + C(187) + 'P0' && L(R.lead)[3] === '      │' && /^─{6}[┴┻]─{6}$/.test(L(R.lead)[4]) && !L(R.lead)[5].trim() && !L(R.lead)[1].trim() &&
      R.leadDown.ok && L(R.leadDown)[5] === '      └' + C(187) + 'P0' && L(R.leadDown)[4] === '      │' && /^─{6}[┬┳]─{6}$/.test(L(R.leadDown)[3]) && !L(R.leadDown)[1].trim() &&
      R.along.ok && L(R.along)[2] === '      └' + C(187) + 'P0' && /[┬┳]/.test(L(R.along)[1]) && !L(R.along)[3].trim(), R);
    check('Select, a part with a direction moved past its wire is NOT turned - its wire goes round to the terminal it was on: a ground moved above the wire it hangs from (the wire up beside it and down into its top), an LED moved past the junction its wire came from (round over it into its right end; its left wire crosses the junction plainly, not joined)',
      R.ground.ok && L(R.ground)[2] === '   │' + C(24) && L(R.ground)[1] === '   ┌┐' && /^───[┴┻]─────$/.test(L(R.ground)[4]) &&
      R.led.ok && L(R.led)[3] === '─────────┼───' + C(166) + C(168) + '┘' && /^ {9}[├┣]─────┐$/.test(L(R.led)[2]), R);
    check('Select, a pin\'s input arrow and its word moved past the wire it feeds: the arrow is turned to face the wire and the word goes to its other side ("P8 >" is "< P8"); a cell that would land on a wire is a move refused (nothing changes)',
      R.pin.ok && /^ {9}[├┣]──/.test(L(R.pin)[2]) && L(R.pin)[2].endsWith(C(170) + ' P8') && !R.land.ok && L(R.land)[1] === '  ' + C(189) + C(190), R);
    check('Select, a press on a part takes its labels too: a resistor\'s name above it and its value below; a pot\'s name beside it (one space away) and the value under that name',
      JSON.stringify(R.press1) === JSON.stringify({ r0: 1, c0: 2, r1: 3, c1: 4 }) && JSON.stringify(R.press2) === JSON.stringify({ r0: 5, c0: 0, r1: 6, c1: 6 }), R); }
  // the same with the mouse: the label's lead dragged up past its wire; a drop on a wire shows red and on letting go nothing is moved
  { const C2 = n => String.fromCharCode(0xF000 + n), DR = '{{\n\n\n\n\n──────┬──────\n      │\n      └' + C2(187) + 'P0\n\n  ' + C2(189) + C2(190) + '\n\n──────────\n}}\nPUB go()\n  repeat\n';
    await pg.evaluate(s => { PropellerBench.open('dg7.spin2', s, { top: true, replace: true }); }, DR); await pg.waitForTimeout(300);
    await pg.evaluate(() => spin2diagram.tool('Select')); await drag([7, 6], [7, 9]); await drag([7, 7], [3, 7], [5, 7]);      // (tool(), not a button press: a press on Select with it in hand puts it down)
    const m1 = [await line(3), await line(4), await line(5), await line(6), await line(7)];
    const r0 = await line(9); await click([10, 20]); const p = await at(9, 2), q = await at(11, 4); await pg.mouse.move(p.x, p.y); await pg.mouse.down(); await pg.mouse.move(q.x, q.y, { steps: 4 });
    const red = await pg.evaluate(() => { const m = document.querySelector('.dg-mark:not(.dg-point)'); return !!m && m.classList.contains('bad') && !m.hidden; }), hint = await pg.evaluate(() => document.querySelector('#dg-win .dg-hint').textContent);
    await pg.mouse.up(); await pg.waitForTimeout(80); const after = [await line(9), await line(11)], gone = await pg.evaluate(() => !document.querySelector('.dg-mark.bad'));
    check('Select with the mouse: P0\'s lead dragged from below its wire to above it turns and is wired from the junction; a resistor dragged onto a wire shows its rectangle red and says why, and let go there nothing is moved',
      m1[0] === '      ┌' + C2(187) + 'P0' && m1[1] === '      │' && /^─{6}[┴┻]─{6}$/.test(m1[2]) && !m1[3].trim() && !m1[4].trim() && red && /would land on a wire or a part/.test(hint) && after[0] === r0 && after[1] === '──────────' && gone, { m1, red, hint, after }); }
  // (v258-pre8; Chip: "Why can I select from the lower right inward, but not from the upper left inward?" - "Let's do 1") a press
  // on a thick box's wall or corner starts a rectangle: dragged from the box's top-left corner inward, it marks a rectangle
  // and moves nothing; dragging inside that rectangle still moves what it holds (here: grows the box, as v258-pre4)
  { const T = n => String.fromCharCode(0xF000 + n), B = [T(4) + T(16).repeat(8) + T(5), T(18) + ' '.repeat(8) + T(19), T(18) + ' '.repeat(8) + T(19), T(6) + T(17).repeat(8) + T(7)];
    const DR = '{{\n\n' + B.map(r => '  ' + r).join('\n') + '\n\n}}\nPUB go()\n  repeat\n';
    await pg.evaluate(s => { PropellerBench.open('dg8.spin2', s, { top: true, replace: true }); }, DR); await pg.waitForTimeout(300);
    await pg.evaluate(() => spin2diagram.tool('Select')); const before = await pg.evaluate(() => window.editor.buf.lines.join('\n'));
    await drag([2, 2], [4, 6]); const s1 = await pg.evaluate(() => spin2diagram.selection), same = before === await pg.evaluate(() => window.editor.buf.lines.join('\n'));
    await drag([5, 11], [3, 7]); const s2 = await pg.evaluate(() => spin2diagram.selection);
    check('Select: a press on a thick box\'s top-left corner, dragged inward, marks a rectangle from that corner (rows 2..4, columns 2..6) and moves nothing; a drag from its lower right inward does the same',
      s1 && s1.r0 === 2 && s1.c0 === 2 && s1.r1 === 4 && s1.c1 === 6 && same && s2 && s2.r0 === 3 && s2.c0 === 7 && s2.r1 === 5 && s2.c1 === 11 && before === await pg.evaluate(() => window.editor.buf.lines.join('\n')), { s1, s2, same }); }
  // (v258-pre9) THE GEN MENU AND THE GEN BOX'S FORM: the Gen button opens the seven waveforms (sine in hand); noise picked and
  // dropped is a noise box; a double-click on a sine box opens its form, sweep and Apply writes a sweep box two lines taller
  // (the comment grows), the reader takes it; Undo puts the sine back
  { const H2 = '\u2500', G0 = ['{{ schematic g', '', '  \u250C' + H2.repeat(13) + '\u2510', '  \u2502 GEN1    out \u251C' + H2 + H2 + ' sig', '  \u2502 gen    sine \u2502', '  \u2502 1.65V   \u00B11V \u2502', '  \u2502 100kHz      \u2502', '  \u2514' + H2.repeat(13) + '\u2518', '}}', 'PUB main()', ''].join('\n');
    await pg.evaluate(s => { PropellerBench.open('dg9.spin2', s, { top: true, replace: true }); spin2diagram.open(); }, G0); await pg.waitForTimeout(300);
    await pick('Gen'); const m = await pg.evaluate(() => ({ open: !document.querySelector('#dg-win .dg-gpop').hidden, n: document.querySelectorAll('#dg-win .dg-gpop .dg-w').length, now: spin2diagram.now }));
    await pg.evaluate(() => document.querySelector('#dg-win .dg-w[data-gen="noise"]').dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))); const now2 = await pg.evaluate(() => spin2diagram.now);
    await click([1, 30]); await pg.keyboard.press('Escape'); const noise = await pg.evaluate(() => editor.buf.lines.slice(0, 7).join('\n'));
    await pg.waitForTimeout(250);
    const at9 = await at(4, 6); await pg.mouse.dblclick(at9.x, at9.y); await pg.waitForTimeout(150); const form = await pg.evaluate(() => !!document.querySelector('.dg-genform'));
    await pg.selectOption('.dg-genform select', 'sweep'); await pg.click('.dg-genform .ok'); await pg.waitForTimeout(150);
    const sw = await pg.evaluate(() => { const R = Schematic.read(editor.text, { named: true }); return { text: editor.buf.lines.slice(2, 11).join('\n'), lines: Schematic.toBreadboard(R).lines.map(l => l.trim().replace(/\s+/g, ' ').replace(/ ' .*$/, '')) }; });
    await pg.evaluate(() => editor.undo()); const back = await pg.evaluate(() => editor.buf.lines.slice(2, 8).join('\n'));
    check('(v258-pre9) the Gen button opens its menu of seven waveforms with sine in hand; noise picked and dropped is a noise box (GEN2, 1.65V, rms=0.1V); a double-click on a sine box opens its form, and sweep Applied writes a sweep box (f0=100kHz f1=1MHz dur=100us) that the reader takes; Undo puts the sine box back',
      m.open && m.n === 7 && m.now === 'Gen' && now2 === 'Gen noise' && /GEN2    out/.test(noise) && /gen   noise/.test(noise) && /rms=0\.1V/.test(noise) && form
      && sw.lines.some(l => l === 'GEN1: gen sig GND sweep 1.65V \u00B11V f0=100kHz f1=1MHz dur=100us') && /gen    sine/.test(back) && /100kHz      /.test(back), { m, now2, noise, form, sw, back }); }
  // (v258-pre10) SELECT TAKES A WHOLE BOX: a press on an op-amp box's word, dragged down three rows, moves the box; the two
  // wires to its left side are staggered (they do not join), the one to its right follows, and the reader reads the same
  // pins; dragged left onto its short wires, it is refused (a wire to a name is never taken back to nothing)
  { const H3 = '\u2500', B = ['{{ schematic g', '', '      \u250C' + H3.repeat(13) + '\u2510', ' P0 ' + H3 + H3 + '\u2524 in+     out \u251C' + H3 + H3 + H3 + ' P1', ' P2 ' + H3 + H3 + '\u2524 in-   LM358 \u2502', '      \u2502 opamp    U1 \u2502', '      \u2514' + H3.repeat(13) + '\u2518', '', '', '', '', '}}', 'PUB main()', ''].join('\n');
    const rd = () => pg.evaluate(() => { const R = Schematic.read(editor.text, { named: true }); return { lines: Schematic.toBreadboard(R).lines.map(l => l.trim().replace(/\s+/g, ' ').replace(/ ' .*$/, '')), problems: R.problems.length }; });
    await pg.evaluate(s => { PropellerBench.open('dg10.spin2', s, { top: true, replace: true }); spin2diagram.open(); spin2diagram.tool('Select'); }, B); await pg.waitForTimeout(300);
    await drag([5, 10], [8, 10]); const down = await rd(), text = await pg.evaluate(() => editor.buf.lines.slice(2, 11).join('\n'));
    await pg.evaluate(s => { PropellerBench.open('dg10.spin2', s, { top: true, replace: true }); spin2diagram.tool('Select'); }, B); await pg.waitForTimeout(300);
    await drag([5, 10], [5, 7]); const left = await pg.evaluate(s => editor.text === s, B);
    const why = await pg.evaluate(s => spin2diagram._move(s.split('\n'), { r0: 2, c0: 6, r1: 6, c1: 20 }, 0, -3).why, B);
    await pg.keyboard.press('Escape');
    check('(v258-pre10) Select: a press on an op-amp box takes the whole box; dragged down, its wires follow (the two on one side staggered, not joined) and it reads as before (U1 opamp P0 P2 P1 LM358); dragged left over its short wires, nothing changes',
      down.lines.includes('U1: opamp P0 P2 P1 LM358') && !down.problems && left, { down, text, left });
    check('(v258-pre21) a move refused because a wire to its name would be taken back to nothing says so, naming the wire (not "it would land on a wire")',
      /^That would take the wire to P[02] back to nothing/.test(why || ''), { why }); }
  // (v258-pre11) THE HOVER GLOW: with the window open, the mouse over a box lights its frame and over a resistor its two
  // characters (spin2diagram.hover: the lit cells); over empty comment nothing; the window shut, nothing
  { const H4 = '\u2500', B = ['{{ schematic g', '', '      \u250C' + H4.repeat(13) + '\u2510', ' P0 ' + H4 + H4 + '\u2524 in+     out \u251C' + H4 + H4 + H4 + ' P1', ' P2 ' + H4 + H4 + '\u2524 in-   LM358 \u2502', '      \u2502 opamp    U1 \u2502', '      \u2514' + H4.repeat(13) + '\u2518', '', '  P3 ' + H4 + '\uF0BD\uF0BE' + H4 + ' GND', '', '}}', 'PUB main()', ''].join('\n');
    await pg.evaluate(s => { PropellerBench.open('dg11.spin2', s, { top: true, replace: true }); spin2diagram.open(); spin2diagram.tool('Select'); spin2diagram.tool('Select'); }, B); await pg.waitForTimeout(300);
    const mv = async (r, c) => { const q = await at(r, c); await pg.mouse.move(q.x, q.y); await pg.waitForTimeout(120); return pg.evaluate(() => spin2diagram.hover); };
    const hb = await mv(4, 10), hr = await mv(8, 7), h0 = await mv(1, 30);
    await mv(4, 10); await pg.evaluate(() => spin2diagram.close()); const hc = await pg.evaluate(() => spin2diagram.hover);
    check('(v258-pre11) the Diagram window open, the part or box under the mouse throbs and glows: an op-amp box its frame (36 cells), a resistor its two characters; nothing over an empty place, or once the window is shut',
      hb && hb.length === 36 && hr && hr.join(' ') === '8,6 8,7' && h0 == null && hc == null, { hb: hb && hb.length, hr, h0, hc }); }
  // (v258-pre12) THE PARTS' FORMS: a double-click on a resistor opens its form, 4k7 Applied is written where 220 was; on the
  // LED's colour word, its form: green; on a regulator box, its form: 5V; Undo takes the last back
  { const H5 = '\u2500', P = await pg.evaluate(() => { const o = {}; for (const [, ps] of spin2diagram.parts) for (const q of ps) o[q.name] = q.chars; return o; });
    const B = ['{{ schematic g', '', '       R1       LED1', '  P0 ' + H5 + P['Resistor'] + H5 + H5 + H5 + P['LED'] + H5 + ' GND', '       220      red', '',
      '  \u250C' + H5.repeat(13) + '\u2510', H5 + H5 + '\u2524 in      out \u251C' + H5 + H5 + ' 3V3', '  \u2502 vreg   3.3V \u2502', '  \u2514' + H5.repeat(13) + '\u2518', '', '}}', 'PUB main()', ''].join('\n');
    await pg.evaluate(s => { PropellerBench.open('dg12.spin2', s, { top: true, replace: true }); spin2diagram.close(); }, B); await pg.waitForTimeout(300);
    const dbl = async (r, c, k, v) => { const q = await at(r, c); await pg.mouse.dblclick(q.x, q.y); await pg.waitForTimeout(120); const head = await pg.evaluate(() => { const f = document.querySelector('.dg-partform'); return f && f.querySelector('.bb-props-head').textContent; });
      if (head) { await pg.fill(`.dg-partform input[data-k="${k}"]`, v); await pg.click('.dg-partform .ok'); await pg.waitForTimeout(120); } return head; };
    const h1 = await dbl(3, 6, 'value', '4k7'), h2 = await dbl(4, 16, 'value', 'green'), h3 = await dbl(8, 8, 'volts', '5V');
    const rd = await pg.evaluate(() => { const R = Schematic.read(editor.text, { named: true }); return Schematic.toBreadboard(R).lines.map(l => l.trim().replace(/\s+/g, ' ').replace(/ ' .*$/, '')); });
    await pg.evaluate(() => editor.undo()); const back = await pg.evaluate(() => editor.buf.lines[8]);
    check('(v258-pre12) a double-click opens a part\'s form - a resistor (its value 4k7 written where 220 was), an LED by its colour word (green), a regulator\'s box (5V) - and the reader reads them; one Undo takes one back',
      h1 === 'Resistor R1' && h2 === 'LED LED1' && /^Regulator/.test(h3 || '') && rd.some(l => /^R1: r P0 n1 4k7$/.test(l)) && rd.some(l => /^LED1: led n1 GND green$/.test(l)) && rd.some(l => /vreg .* 5V/.test(l)) && /3\.3V/.test(back), { h1, h2, h3, rd, back }); }
  // (v258-pre15) A STUB GOES WITH ITS BOX: an op-amp as dropped (three one-cell leads, nothing beyond) dragged right keeps its
  // three stubs one cell long and leaves nothing behind
  { const H6 = '\u2500', B = ['{{', '', '      \u250C' + H6.repeat(13) + '\u2510', '     ' + H6 + '\u2524 in+     out \u251C' + H6, '     ' + H6 + '\u2524 in-   LM358 \u2502', '      \u2502 opamp    U1 \u2502', '      \u2514' + H6.repeat(13) + '\u2518', '', '}}', 'PUB main()', ''].join('\n');
    await pg.evaluate(s => { PropellerBench.open('dg15.spin2', s, { top: true, replace: true }); spin2diagram.open(); spin2diagram.tool('Select'); }, B); await pg.waitForTimeout(300);
    await drag([4, 10], [4, 22]); const L = await pg.evaluate(() => editor.buf.lines.slice(2, 7)); await pg.keyboard.press('Escape');
    check('(v258-pre15) an op-amp box as dropped, dragged right twelve cells, takes its three one-cell stubs with it: no wire is drawn out to where it was',
      L[1] === ' '.repeat(17) + H6 + '\u2524 in+     out \u251C' + H6 && L[2] === ' '.repeat(17) + H6 + '\u2524 in-   LM358 \u2502' && L[0] === ' '.repeat(18) + '\u250C' + H6.repeat(13) + '\u2510', L); }
  // (v258-pre21) MORE FORMS: a toggle's arm (up to down: 2 becomes 3), a push button drawn closed (18 becomes 19), a
  // transistor's part number (2N3904 to 2N3906 is not its kind: a PNP's list; an NPN keeps 2N3904 and its form says so),
  // a sub-circuit box's r=220 changed to 330 in place
  { const fx = n => require('fs').readFileSync(path.join(__dirname, 'fixtures', 'schematic', n), 'utf8');
    const find = ch => pg.evaluate(ch => { const L = editor.buf.lines; for (let r = 0; r < L.length; r++) { const c = L[r].indexOf(ch); if (c >= 0) return [r, c]; } return null; }, ch);
    const form = async (rc, k, v) => { const q = await at(rc[0], rc[1]); await pg.mouse.dblclick(q.x, q.y); await pg.waitForTimeout(150);
      const o = await pg.evaluate(() => { const f = document.querySelector('.dg-partform'); return f && { head: f.querySelector('.bb-props-head').textContent, keys: [...f.querySelectorAll('[data-k]')].map(i => i.dataset.k + '=' + i.value) }; });
      if (o && k) { const sel = await pg.$(`.dg-partform select[data-k="${k}"]`); if (sel) await sel.selectOption(v); else await pg.fill(`.dg-partform input[data-k="${k}"]`, v); await pg.click('.dg-partform .ok'); await pg.waitForTimeout(150);
        o.err = await pg.evaluate(() => { const f = document.querySelector('.dg-partform'); return f ? f.querySelector('.bb-props-err').textContent : ''; }); }
      return o; };
    await pg.evaluate(s => { PropellerBench.open('dg21a.spin2', s, { top: true, replace: true }); spin2diagram.close(); }, fx('Controls_Schematic.spin2')); await pg.waitForTimeout(300);
    const t0 = await find('\uF002'), ft = await form(t0, 'state', 'down'), t1 = await pg.evaluate(rc => editor.buf.lines[rc[0]][rc[1]], t0);
    await pg.evaluate(s => { PropellerBench.open('dg21b.spin2', s, { top: true, replace: true }); }, fx('Button_LED_Schematic.spin2')); await pg.waitForTimeout(300);
    const b0 = await find('\uF012'), fb = await form(b0, 'state', 'closed (NC)'), b1 = await pg.evaluate(rc => editor.buf.lines[rc[0]][rc[1]], b0);
    const H7 = '\u2500', NPN = '\uF01C\uF01E', TB = ['{{ schematic q', '', '        Q1', '  P0 ' + H7 + H7 + NPN + H7 + ' GND', '        2N3904', '', '}}', 'PUB main()', ''].join('\n');
    await pg.evaluate(s => { PropellerBench.open('dg21c.spin2', s, { top: true, replace: true }); }, TB); await pg.waitForTimeout(300);
    const fq = await form([3, 8], 'value', 'BC547'), fq2 = await pg.evaluate(() => editor.buf.lines[4]);
    await pg.evaluate(s => { PropellerBench.open('dg21d.spin2', s, { top: true, replace: true }); }, fx('Sub_Values.spin2')); await pg.waitForTimeout(300);
    const s0 = await find('r=220'), fs2 = await form([s0[0], s0[1] + 2], 'v:r', '330'), s1 = await pg.evaluate(rc => editor.buf.lines[rc[0]].slice(rc[1], rc[1] + 5), s0);
    check('(v258-pre21) forms for the rest: a toggle\'s arm (up to down redraws 2 as 3), a push button drawn closed (18 as 19), a transistor\'s part number (with the breadboard\'s list), a sub-circuit box\'s r=220 made 330 in place',
      ft && /Arm|state=up/.test(ft.keys.join()) && t1 === '\uF003' && fb && fb.keys.includes('state=open (NO)') && b1 === '\uF013' && fq && fq.keys.includes('value=2N3904') && fq2.includes('BC547') && fs2 && fs2.head === 'LED_DRV U1' && s1 === 'r=330', { ft, t1, fb, b1, fq, fq2, fs2, s1 }); }
  // (v258-pre21) A LONGER VALUE NUDGES THE LABEL BESIDE IT: R1's 220 made 10000 runs into LED1's "red" one space after it - red
  // moves right by one, the reader still reads both
  { const H8 = '\u2500', P = await pg.evaluate(() => { const o = {}; for (const [, ps] of spin2diagram.parts) for (const q of ps) o[q.name] = q.chars; return o; });
    const B = ['{{ schematic g', '', '      R1   LED1', '  P0 ' + H8 + P['Resistor'] + H8 + H8 + H8 + P['LED'] + H8 + ' GND', '      220  red', '', '}}', 'PUB main()', ''].join('\n');
    await pg.evaluate(s => { PropellerBench.open('dg21e.spin2', s, { top: true, replace: true }); spin2diagram.close(); }, B); await pg.waitForTimeout(300);
    const q = await at(4, 7); await pg.mouse.dblclick(q.x, q.y); await pg.waitForTimeout(150); await pg.fill('.dg-partform input[data-k="value"]', '10000'); await pg.click('.dg-partform .ok'); await pg.waitForTimeout(150);
    const o = await pg.evaluate(() => ({ line: editor.buf.lines[4], form: !!document.querySelector('.dg-partform'), rd: Schematic.toBreadboard(Schematic.read(editor.text, { named: true })).lines.map(l => l.trim().replace(/\s+/g, ' ').replace(/ ' .*$/, '')) }));
    check('(v258-pre21) a form\'s longer value nudges the label in its way over instead of refusing (220 to 10000 moves LED1\'s "red" right one cell) and both still read',
      o.line === '      10000 red' && !o.form && o.rd.some(l => /^R1: r P0 \S+ 10000$/.test(l)) && o.rd.some(l => /^LED1: led \S+ GND red$/.test(l)), o); }
  // (v258-pre21) WIRES TO FOUR SIDES, DIAGONAL MOVES: a box with two wires on its left (one bent), one on its right, one on its top
  // and one on its bottom, each bent to its name, moved by every diagonal step within 6 rows and 14 columns, and the same drawing
  // flipped top to bottom and left to right: of the moves taken, none joins two wires or leaves the reader a problem (before,
  // a staggered wire routed back down its own wire made a junction and a stub into its neighbour's)
  { const sweep = await pg.evaluate(() => {
      const H = '\u2500', V = '\u2502', W = n => H.repeat(n), rows = [], put = (r, c, t) => { while (rows.length <= r) rows.push(''); rows[r] = rows[r].padEnd(c); rows[r] = rows[r].slice(0, c) + t + rows[r].slice(c + t.length); };
      for (let r = 0; r < 26; r++) put(r, 0, '');
      put(5, 2, 'P3 ' + W(23) + '\u2510'); for (let r = 6; r < 10; r++) put(r, 28, V); put(10, 20, '\u250C' + W(7) + '\u2534' + W(6) + '\u2510');
      put(11, 2, 'P0 ' + W(15) + '\u2524    BOX       \u251C' + W(5) + '\u2518'); for (let r = 4; r < 11; r++) put(r, 41, V); put(3, 40, 'P1');
      put(12, 20, '\u2524              \u2502'); put(12, 10, '\u250C' + W(9)); for (let r = 13; r < 17; r++) put(r, 10, V); put(17, 9, 'P2');
      put(13, 20, '\u2514' + W(3) + '\u252C' + W(10) + '\u2518'); for (let r = 14; r < 18; r++) put(r, 24, V); put(18, 24, '\u2514' + W(10) + ' P4');
      const VF = { '\u250C': '\u2514', '\u2514': '\u250C', '\u2510': '\u2518', '\u2518': '\u2510', '\u252C': '\u2534', '\u2534': '\u252C' }, HF = { '\u250C': '\u2510', '\u2510': '\u250C', '\u2514': '\u2518', '\u2518': '\u2514', '\u251C': '\u2524', '\u2524': '\u251C' };
      const width = Math.max(...rows.map(r => r.length)) + 2, out = [];
      for (const v of ['', 'v', 'h', 'vh']) { let rs = rows; if (v.includes('v')) rs = rs.slice().reverse().map(r => [...r].map(ch => VF[ch] || ch).join(''));
        if (v.includes('h')) rs = rs.map(r => [...r.padEnd(width)].reverse().map(ch => HF[ch] || ch).join('').replace(/[A-Za-z0-9]+/g, w => [...w].reverse().join('')));
        const base = ['{{ schematic g'].concat(rs, ['}}', 'PUB main()', '']), R0 = v.includes('v') ? rows.length - 13 : 11, C0 = v.includes('h') ? width - 36 : 20;
        const rd = L => { const R = Schematic.read(L.join('\n'), { named: true }), bx = R.boxes[0]; return bx ? bx.pins.map(p => p.node).sort().join(',') + (R.problems.length ? ' !' : '') : 'nobox'; };
        let taken = 0, bad = []; const b0 = rd(base);
        for (let dr = -6; dr <= 6; dr++) for (let dc = -14; dc <= 14; dc++) { if (!dr || !dc) continue; const r = spin2diagram._move(base, { r0: R0, c0: C0, r1: R0 + 3, c1: C0 + 15 }, dr, dc); if (!r.ok) continue; taken++; if (rd(r.lines) !== b0) bad.push([dr, dc]); }
        out.push({ v, b0, taken, bad: bad.slice(0, 6), nbad: bad.length }); }
      return out; });
    check('(v258-pre21) a box with wires to all four sides, moved by every diagonal step (and the drawing flipped both ways): no move taken joins two wires or leaves a problem',
      sweep.every(o => o.b0 === 'P0,P1,P2,P3,P4' && o.taken > 80 && !o.nbad), sweep); }
  check('diagram tools: no page errors', errs.length === 0, errs);
  if (process.env.SHOT) await pg.screenshot({ path: process.env.SHOT });
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext();
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2500))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
