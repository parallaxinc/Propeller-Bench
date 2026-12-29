// (v231) In the Values mode an array shows its first four elements and its [N] opens a pane of all of them; an element is
// written by a click on it, a single variable by a double click on its box - the same on the Virtual P1 and the Virtual P2
// (the real P1: tests/p1-sreg-checks.js). And the pane's sizes (Chip, 2 Dec, a picture of a field smaller than its value and
// of dead space at the pane's right): a cell holds its digits, the field over a cell is the cell's size, the pane is as wide
// as its rows. Called from run.js; also alone.
const path = require('path');
const P1 = `CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
VAR
  long big[300], n
  word ws[40]
  byte flag
PUB main | i
  repeat i from 0 to 299
    big[i] := i
  flag := 5
  repeat
    n++
    ws[n & 7] := n
`;
const P2 = `CON _clkfreq = 20_000_000
VAR long big[300], n
  word ws[40]
  byte flag
PUB go() | i
  repeat i from 0 to 299
    big[i] := i
  flag := 5
  repeat
    n++
    ws[n & 7] := n
`;
module.exports = async function arrPaneChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.setViewportSize({ width: 1400, height: 1000 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.spin2vp2 && window.spin2values && window.editor && window.editor.buf);
  const open = (name, src) => pg.evaluate(async ([name, src]) => { await window.spin2project.openFile({ name }, new TextEncoder().encode(src), { asTop: true }); }, [name, src]);
  // a name's box on screen: where it is (page coordinates), what it says
  const box = name => pg.evaluate(name => { const m = editor.valueMarks, r0 = editor.scroller.getBoundingClientRect(); if (!m || !m.lines) return null;
    for (const [l, a] of m.lines) for (const k of a) if (editor.buf.lines[l].slice(k.s, k.e).toLowerCase() === name) { const q = (editor._valRects || []).find(r => r.k === k) || (editor._valRects || []).find(r => r.k.key && JSON.stringify(r.k.key) === JSON.stringify(k.key)); if (!q) continue;
      return { x: r0.left + q.x, y: r0.top + q.y, w: q.w, h: q.h, cx: q.cx ? r0.left + q.cx : 0, text: k.text, arr: k.arr ? { count: k.arr.count, open: !!k.arr.open } : null, hub: k.hub ? k.hub.size : 0 }; } return null; }, name);
  const pane = () => pg.evaluate(() => { const el = document.querySelector('.arr-pane'); if (!el) return null; const r = el.getBoundingClientRect(), body = el.querySelector('.arr-body'), rows = [...el.querySelectorAll('.arr-row:not(.arr-size)')];
    const cells = [...el.querySelectorAll('.arr-row:not(.arr-size) .arr-v')], cut = cells.filter(c => c.scrollWidth > c.clientWidth).length, right = Math.max(...cells.map(c => c.getBoundingClientRect().right)), b = body.getBoundingClientRect();
    return { name: el.querySelector('b').textContent, n: el.querySelector('.arr-n').textContent, rows: rows.length, first: rows.length ? [...rows[0].querySelectorAll('.arr-v')].map(c => c.textContent) : [], idx: rows.map(w => +w.querySelector('i').textContent.trim()),
      cells: Object.fromEntries(cells.map(c => [c.dataset.i, c.textContent])), cut, w: Math.round(r.width), dead: Math.round(b.left + body.clientWidth - right), bar: body.offsetWidth - body.clientWidth, base: el.dataset.base, foot: el.querySelector('.arr-foot').textContent }; });
  const cellAt = i => pg.evaluate(i => { const c = document.querySelector(`.arr-pane .arr-v[data-i="${i}"]`); if (!c) return null; const r = c.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }, i);
  const fieldAt = sel => pg.evaluate(sel => { const f = document.querySelector(sel); if (!f) return null; const r = f.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, value: f.value, focus: document.activeElement === f }; }, sel);
  const status = () => pg.evaluate(() => document.getElementById('bp-status').textContent);
  const near = (a, b, d = 1.5) => Math.abs(a - b) <= d;

  for (const [chip, name, src] of [['P1', 'arrpane.spin', P1], ['P2', 'arrpane.spin2', P2]]) {
    await open(name, src); await pg.waitForTimeout(200);
    await pg.evaluate(() => spin2vp2.simulate()); await pg.waitForFunction(() => spin2vp2.active, null, { timeout: 30000 }); await pg.waitForTimeout(700);
    await pg.evaluate(() => spin2values.set(true)); await pg.waitForFunction(() => { const m = editor.valueMarks; return m && m.lines && m.lines.size; }, null, { timeout: 15000 }); await pg.waitForTimeout(900);
    const b0 = await box('big'), bn = await box('n'), bw = await box('ws');
    check(`Values, Virtual ${chip} - an array: "long big[300]" shows [300] and its FIRST FOUR elements, "..." after them (0, 1, 2, 3 as the program set them); a word array the same; a single variable has no [N]`,
      b0 && b0.text === '[300] 0, 1, 2, 3, …' && b0.arr && b0.arr.count === 300 && !b0.arr.open && b0.cx > b0.x && b0.hub === 4 && bw && /^\[40\] \d+, \d+, \d+, \d+, …$/.test(bw.text) && bw.hub === 2 && bn && !bn.arr && bn.cx === 0, { b0, bn, bw });

    // ── the [N] is a button: a pane of all the elements ──
    await pg.mouse.click(b0.cx - 6, b0.y + b0.h / 2); await pg.waitForFunction(() => { const p = document.querySelector('.arr-pane'); return p && p.querySelectorAll('.arr-row:not(.arr-size) .arr-v').length && p.querySelector('.arr-v[data-i="0"]').textContent === '0'; }, null, { timeout: 8000 }).catch(() => {}); await pg.waitForTimeout(400);
    const p1 = await pane(), b1 = await box('big');
    check(`Values, Virtual ${chip} - a click on [300] opens the array's pane: its name, "[300] long" and its hub address in the head, rows of four with the row's first index (0, 4, 8 ...), only the rows in view (12 of 75, and one more), the elements 0, 1, 2, 3 - and the box's [N] is marked open`,
      p1 && p1.name === 'big' && /^\[300\] long · hub \$[0-9A-F]{4}$/.test(p1.n) && p1.rows >= 12 && p1.rows <= 14 && JSON.stringify(p1.first) === '["0","1","2","3"]' && p1.idx[0] === 0 && p1.idx[1] === 4 && p1.idx[2] === 8 && p1.cells['47'] === '47' && b1 && b1.arr.open, { p1, b1 });
    check(`Values, Virtual ${chip} - the pane's sizes: no element is cut by its cell, the rows end at the pane's edge (no dead space at the right: what is left is the row's own margin), and with more than twelve rows it has a scroll bar`,
      p1 && p1.cut === 0 && p1.dead >= 4 && p1.dead <= 9 && p1.bar >= 0, p1);

    // ── the end of the array; an element written by a click on it ──
    await pg.evaluate(() => { document.querySelector('.arr-pane .arr-body').scrollTop = 1e6; }); await pg.waitForFunction(() => { const c = document.querySelector('.arr-pane .arr-v[data-i="299"]'); return c && c.textContent === '299'; }, null, { timeout: 8000 }).catch(() => {}); await pg.waitForTimeout(300);
    const p2 = await pane();
    check(`Values, Virtual ${chip} - the pane scrolled to its end reads those rows: the last begins at 296 and holds big[296] .. big[299]`, p2 && p2.idx[p2.idx.length - 1] === 296 && p2.cells['296'] === '296' && p2.cells['299'] === '299' && p2.cut === 0, p2);
    const c299 = await cellAt(299); await pg.mouse.click(c299.x + c299.w / 2, c299.y + c299.h / 2); await pg.waitForTimeout(150);
    const f1 = await fieldAt('.arr-pane .arr-v input.val-set');
    check(`Values, Virtual ${chip} - a click on an element puts a field there: AS BIG AS THE ELEMENT'S CELL (it was 8 px narrower than the value), holding the value, selected`,
      f1 && f1.focus && f1.value === '299' && near(f1.x, c299.x) && near(f1.y, c299.y) && near(f1.w, c299.w) && near(f1.h, c299.h), { f1, c299 });
    await pg.keyboard.type('$1234'); await pg.keyboard.press('Enter');
    await pg.waitForFunction(() => { const c = document.querySelector('.arr-pane .arr-v[data-i="299"]'); return c && c.textContent === '4660'; }, null, { timeout: 8000 }).catch(() => {});
    const p3 = await pane(), s3 = await status();
    check(`Values, Virtual ${chip} - "$1234" and Enter WRITES big[299] in the running chip: the pane reads 4660 back, the status line says what was set, its neighbour is as it was`, p3 && p3.cells['299'] === '4660' && p3.cells['298'] === '298' && /big\[299\] set to 4660 \(\$00001234\)/.test(s3), { cells: p3 && [p3.cells['298'], p3.cells['299']], s3 });
    // not a number: the field stays; Esc leaves the element alone
    const c298 = await cellAt(298); await pg.mouse.click(c298.x + c298.w / 2, c298.y + c298.h / 2); await pg.waitForTimeout(120); await pg.keyboard.type('twelve'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(150);
    const f2 = await fieldAt('.arr-pane .arr-v input.val-set'), s4 = await status(); await pg.keyboard.press('Escape'); await pg.waitForTimeout(500); const p4 = await pane();
    check(`Values, Virtual ${chip} - what is not a number is not written: the field stays (and says so), Esc takes it away and the element is as it was`, f2 && /Not a number/.test(s4) && p4 && p4.cells['298'] === '298' && !(await fieldAt('.arr-pane input.val-set')), { f2, s4, c: p4 && p4.cells['298'] });

    // (v260-pre31; Chip, 24 Dec 2026: "it reverts to the old value as soon as I hit Tab or Enter. Tab should write my value and advance to the next cell, right?")
    { const o = await pg.evaluate(async ([a]) => { const E = i => document.querySelector(`.arr-pane .arr-v[data-i="${i}"]`), txt = i => { const e = E(i), f = e && e.querySelector('input'); return f ? '(field)' : e && e.textContent; }, wait = ms => new Promise(r => setTimeout(r, ms));
          const type = (v, key, shift) => { const f = document.querySelector('.arr-pane input.val-set'); if (!f) return false; if (v !== null) f.value = v; f.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey: !!shift, bubbles: true, cancelable: true })); return true; };
          const at = () => { const f = document.querySelector('.arr-pane input.val-set'); return f && !f.readOnly ? +f.closest('.arr-v').dataset.i : -1; }, out = { at: [], seen: [] };
          E(a).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 })); await wait(30); const w1 = txt(a + 1); out.at.push(at());
          type('501', 'Tab'); await wait(0); out.seen.push(txt(a)); await wait(30); out.at.push(at()); type('502', 'Tab'); await wait(30); out.at.push(at()); type(null, 'Tab', true); await wait(30); out.at.push(at()); type(null, 'Tab', true); await wait(30); out.at.push(at());
          type('503', 'Enter'); for (let k = 0; k < 60; k++) { out.seen.push(txt(a)); await wait(25); } out.end = [txt(a), txt(a + 1), at()]; return out; }, [292]);
      const seen = new Set(o.seen);
      check(`Values, Virtual ${chip}` + ' - Tab writes an element and goes to the next (Shift+Tab back, a value left as it was not written); what is typed shows at once and the old number never comes back, with Tab and with Enter',
        o.at.join() === '292,293,294,293,292' && [...seen].join() === '501,503' && o.end[0] === '503' && o.end[1] === '502' && o.end[2] === -1, o); }
    // (v260-pre32) the pane's hex button: the pane at once, its box with it, and back
    { const o = await pg.evaluate(async () => { const wait = ms => new Promise(r => setTimeout(r, ms)), t = () => document.querySelector('.arr-pane .arr-v[data-i="292"]').textContent, bx = () => { const q = (editor._valRects || []).find(z => z.k && z.k.arr && z.k.arr.name === 'big'); return q && String(q.k.shown === undefined ? q.k.text : q.k.shown); }, b = document.querySelector('.arr-pane .arr-hex'), out = [t()]; b.click(); out.push(t()); await wait(900); out.push(t(), bx()); b.click(); out.push(t()); await wait(900); out.push(t(), bx()); return out; });
      check(`Values, Virtual ${chip} - the pane's hex button: every element in hex at once, the box over the name with it, and decimal again`, /^\d+$/.test(o[0]) && o[1] === '$' + (+o[0]).toString(16).toUpperCase().padStart(8, '0') && o[2] === o[1] && /\$0000/.test(o[3]) && o[4] === o[0] && o[5] === o[0] && !/\$/.test(o[6]), o); }
    // ── the box's base is the pane's ──
    const b2 = await box('big'); await pg.mouse.click(b2.cx + 14, b2.y + b2.h / 2);
    await pg.waitForFunction(() => { const c = document.querySelector('.arr-pane .arr-v[data-i="299"]'); return c && c.textContent === '$00001234'; }, null, { timeout: 8000 }).catch(() => {}); await pg.waitForTimeout(300);
    const p5 = await pane(), b3 = await box('big');
    check(`Values, Virtual ${chip} - a click on the box's numbers changes the base of the box AND of its pane: $00001234, eight digits each - none cut, the pane wider for them and still ending at its rows`,
      b3 && /^\[300\] \$00000000, \$00000001, /.test(b3.text) && p5 && p5.cells['299'] === '$00001234' && p5.cells['296'] === '$00000128' && p5.cut === 0 && p5.w > p3.w && p5.dead >= 4 && p5.dead <= 9, { b3: b3 && b3.text, p5 });
    await pg.mouse.click(b3.cx + 14, b3.y + b3.h / 2); await pg.waitForTimeout(700);

    // ── a single variable: a double click on its box ──
    const bf = await box('flag'); await pg.mouse.dblclick(bf.x + bf.w / 2, bf.y + bf.h / 2); await pg.waitForTimeout(300);
    const f3 = await fieldAt('.val-edit input.val-set');
    check(`Values, Virtual ${chip} - a DOUBLE click on a single variable's box puts a field over it, the box's size (it was 96 px over a box of 15, lying on its neighbours), holding the value`,
      bf && bf.text === '5' && f3 && f3.focus && f3.value === '5' && near(f3.x, bf.x, 2.5) && near(f3.y, bf.y, 2.5) && f3.w >= bf.w && f3.w <= Math.max(24, bf.w + 6) && /* (v260-pre9: 24 px at least) */ f3.h <= bf.h + 4, { bf, f3 });
    await pg.keyboard.type('77'); await pg.keyboard.press('Enter'); await pg.waitForFunction(() => /flag set to 77/.test(document.getElementById('bp-status').textContent), null, { timeout: 8000 }).catch(() => {}); await pg.waitForTimeout(700);
    const bf2 = await box('flag'), s5 = await status();
    check(`Values, Virtual ${chip} - "77" and Enter writes the byte: its box reads 77 (in the base it was in - the double click's two clicks are taken back), the status line says so`, bf2 && bf2.text === '77' && /flag set to 77 \(\$4D\)/.test(s5) && !(await fieldAt('.val-edit input')), { bf2, s5 });

    // ── the AI's hands: values { set } writes as the double click does ──
    const ai1 = await pg.evaluate(() => spin2values.ai({ set: [{ name: 'big', index: 7, value: '$77' }, { name: 'flag', value: 9 }, { name: 'big', value: 1 }, { name: 'nope', value: 1 }, { name: 'n', value: 'x' }] }));
    await pg.evaluate(() => { document.querySelector('.arr-pane .arr-body').scrollTop = 0; }); await pg.waitForFunction(() => { const c = document.querySelector('.arr-pane .arr-v[data-i="7"]'); return c && c.textContent === '119'; }, null, { timeout: 8000 }).catch(() => {});
    const p6 = await pane(), aiL = ai1 && ai1.lines ? Object.values(ai1.lines).flat() : [], aiBig = aiL.find(k => k.name === 'big'), aiFlag = aiL.find(k => k.name === 'flag');
    check(`Values, Virtual ${chip} - the AI's hands: values { set: [...] } writes big[7] = $77 and flag = 9 as the person's clicks do (the pane reads 119, flag's box 9) and says ok for each; an array without an index, a name with no box and a value that is not a number are each refused with the reason; a box says array: 300 and writable`,
      ai1 && ai1.set && ai1.set.length === 5 && ai1.set[0].ok === true && ai1.set[0].index === 7 && ai1.set[1].ok === true && /index 0\.\.299/.test(ai1.set[2].error || '') && /no box/.test(ai1.set[3].error || '') && /a number/.test(ai1.set[4].error || '')
      && p6 && p6.cells['7'] === '119' && p6.cells['6'] === '6' && aiBig && aiBig.array === 300 && aiBig.writable === true && aiFlag && aiFlag.value === '9', { set: ai1 && ai1.set, c: p6 && [p6.cells['6'], p6.cells['7']], aiBig, aiFlag });

    // ── shut: a second click on [N]; with the mode ──
    const b4 = await box('big'); await pg.mouse.click(b4.cx - 6, b4.y + b4.h / 2); await pg.waitForTimeout(400); const gone = !(await pane()), b5 = await box('big');
    await pg.mouse.click(b5.cx - 6, b5.y + b5.h / 2); await pg.waitForTimeout(500); const back = !!(await pane());
    await pg.evaluate(() => spin2values.set(false)); await pg.waitForTimeout(300); const off = !(await pane());
    check(`Values, Virtual ${chip} - a second click on [300] shuts the pane (the box's [N] no longer marked open), a third opens it again, and Values off shuts it`, gone && b5 && !b5.arr.open && back && off, { gone, b5, back, off });
    await pg.evaluate(() => spin2vp2.stop()); await pg.waitForTimeout(300);
  }
  check('Values, arrays: no page errors', errs.length === 0, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let bad = 0, n = 0;
  await module.exports(ctx, 'file://' + path.resolve(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, detail) => { n++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '\n     ' + JSON.stringify(detail).slice(0, 1500))); if (!ok) bad++; });
  console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
