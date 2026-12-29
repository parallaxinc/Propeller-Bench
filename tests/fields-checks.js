// (v260-pre33) Chip, 24 Dec 2026, after an array's pane lost what he typed on Tab: "I am worried there may be other such troubles
// lurking in the app. Can you check and fix them?" The fields a value is typed into: the debugger panel's values on both Virtual
// chips (a click, Enter, Tab to the next), the Memory window's address (gone to when the field is left), and the number fields
// that used to keep on screen what had taken no effect. (The real P1's panel: p1-realdebug-checks, on the simulated board.)
// Called from run.js; also alone: node tests/fields-checks.js
const path = require('path');
const P2 = `CON _clkfreq = 20_000_000
VAR long total
PUB go() | i, k, hist[3]
  hist[1] := 7
  repeat i from 1 to 100000
    total += i + k
  repeat
`;
const P1 = P2.replace('CON _clkfreq = 20_000_000', 'CON _clkmode = xtal1 + pll16x\n    _xinfreq = 5_000_000').replace('PUB go() |', 'PUB go |');
module.exports = async function fieldsChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message)); await pg.setViewportSize({ width: 1400, height: 950 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2build);
  const stopAt = (ext, src) => pg.evaluate(async ([ext, src]) => { if (spin2vp2.active) await spin2vp2.stop(); PropellerBench.open('fl' + ext, src, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50));
    editor.breakpoints.clear(); editor.toggleBreakpoint(src.split('\n').findIndex(l => l.includes('total +='))); await spin2vp2.simulate({}); }, [ext, src]).then(() => pg.waitForFunction(() => spin2vp2.debug && document.querySelector('#vp2-debug td.val[data-set]'), null, { timeout: 30000 }));
  const rows = () => pg.evaluate(() => Object.fromEntries([...document.querySelectorAll('#vp2-debug tr')].filter(r => r.cells.length > 1 && !r.querySelector('input')).map(r => [r.cells[0].textContent.trim(), r.cells[1].textContent.trim()])));
  const cell = n => pg.evaluateHandle(n => [...document.querySelectorAll('#vp2-debug tr')].find(r => r.cells[0] && r.cells[0].textContent.trim() === n).querySelector('td.val'), n);
  for (const [who, ext, src] of [['the Virtual P2', '.spin2', P2], ['the Virtual P1', '.spin', P1]]) {
    await stopAt(ext, src); await pg.waitForTimeout(200); const a = await rows();
    await (await cell('i')).dblclick(); await pg.waitForSelector('#vp2-debug input.p1d-set'); await pg.keyboard.press('Control+A'); await pg.keyboard.type('4242'); await pg.keyboard.press('Tab');
    await pg.waitForFunction(() => { const f = document.querySelector('#vp2-debug input.p1d-set'); return f && f.closest('tr').cells[0].textContent.trim() === 'k'; }, null, { timeout: 5000 }).catch(() => {});
    const next = await pg.evaluate(() => { const f = document.querySelector('#vp2-debug input.p1d-set'); return f ? f.closest('tr').cells[0].textContent.trim() : null; });
    await pg.keyboard.type('$63'); await pg.keyboard.press('Enter'); await pg.waitForFunction(() => !document.querySelector('#vp2-debug input.p1d-set'), null, { timeout: 5000 }).catch(() => {}); await pg.waitForTimeout(300); const b = await rows();
    // Esc leaves the value alone; and the chip has what was typed: a step, and the loop goes on from 4242
    await (await cell('total')).dblclick(); await pg.waitForSelector('#vp2-debug input.p1d-set'); await pg.keyboard.type('5'); await pg.keyboard.press('Escape'); await pg.waitForTimeout(200); const c = await rows();
    await pg.click('#vp2-continue'); await pg.waitForTimeout(700); await pg.waitForFunction(() => spin2vp2.debug); const d = await rows();
    check(who + ': a value in the debugger\'s panel is set by a double click (v261, his word: one click flips it hex / decimal) - Tab sets it and opens the next value, Enter sets, Esc leaves it; the program goes on with what was typed; a local array shows its elements',
      a.i === '1' && next === 'k' && b.i === '4242' && b.k === '99' && c.total === b.total && d.total === '4341' && /^0, 7, 0$/.test(a['hist[3]']), { a, next, b, c, d });
  }
  // (Chip, 24 Dec 2026, of an array's pane on his real P1: "clicking is really hit or miss in this window ... If I click in one of those boxes, it should
  // immediately go into edit mode") the cells are drawn anew at every reading: the press alone opens the field, though the cell is redrawn before the release;
  // and a press on another cell while one is open goes there at once
  { await pg.evaluate(async () => { await spin2vp2.stop(); PropellerBench.open('pane.spin2', 'CON _clkfreq = 20_000_000\nVAR long buf[16]\nPUB go() | i\n  repeat\n    buf[15] := i++\n', { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); await spin2vp2.simulate({}); });
    await pg.waitForTimeout(600); await pg.evaluate(() => spin2values.set(true)); await pg.waitForFunction(() => (editor._valRects || []).some(r => r.k && r.k.arr), null, { timeout: 8000 }).catch(() => {});
    const q = await pg.evaluate(() => { const r0 = editor.scroller.getBoundingClientRect(), q = (editor._valRects || []).find(r => r.k && r.k.arr && r.cx); return q ? { x: r0.left + q.x + 3, y: r0.top + q.y + q.h / 2 } : null; });
    if (q) await pg.mouse.click(q.x, q.y); const opened = !!q && await pg.waitForSelector('.arr-pane .arr-v[data-i="5"]', { timeout: 5000 }).then(() => true, () => false);
    // (v260-pre35) a value's box: a right click is its name's menu (not the browser's); a double click opens the field with the box as it was - the base
    // changes only when no second click comes
    {
      const bx = () => pg.evaluate(() => { const r0 = editor.scroller.getBoundingClientRect(), q = (editor._valRects || []).find(r => r.k && !r.k.arr && r.k.hub); return q ? { x: r0.left + q.x + q.w - 6, y: r0.top + q.y + q.h / 2, w: q.w, text: String(q.k.text) } : null; });
      const a = await bx(); let menu = false, def = null, dbl = null, one = null;
      if (a) { def = await pg.evaluate(([x, y]) => { const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 2 }); document.elementFromPoint(x, y).dispatchEvent(e); return e.defaultPrevented; }, [a.x, a.y]);
        menu = await pg.waitForSelector('.name-menu', { timeout: 3000 }).then(() => true, () => false); await pg.keyboard.press('Escape'); await pg.evaluate(() => { const m = document.querySelector('.name-menu'); if (m) m.remove(); });
        await pg.mouse.click(a.x, a.y); await pg.waitForTimeout(90); const mid = await bx(); await pg.mouse.dblclick(a.x, a.y); const f = await pg.waitForSelector('.val-edit input', { timeout: 3000 }).then(() => true, () => false); const then = await bx();
        // (v260-pre36) a press elsewhere - in the program's text, where the editor keeps the focus - leaves the field
        const ed0 = await pg.evaluate(() => { const r = editor.scroller.getBoundingClientRect(); return { x: r.left + r.width - 60, y: r.top + r.height - 30 }; }); await pg.mouse.click(ed0.x, ed0.y); await pg.waitForTimeout(150);
        const left = await pg.evaluate(() => !document.querySelector('.val-edit input'));
        // (v261, lane 3: the call path's strip keeps its room while a run lives, so the editor is 28 px lower while this runs and the code can scroll by more than a box is high -
        // the press above, on the minimap, scrolls it back) where the box is NOW is asked again: the presses that follow go there
        const a2 = (await bx()) || a; await pg.mouse.dblclick(a2.x, a2.y); const f2 = await pg.waitForSelector('.val-edit input', { timeout: 3000 }).then(() => true, () => false);
        dbl = { f, left, f2, mid: mid && mid.text, then: then && then.text }; await pg.keyboard.press('Escape'); await pg.waitForTimeout(500); const kept = await bx();
        await pg.mouse.click(a2.x, a2.y); await pg.waitForTimeout(700); const fl = await bx(); one = { kept: kept && kept.text, flipped: fl && fl.text }; await pg.mouse.click(a2.x, a2.y); await pg.waitForTimeout(600); }
      check('a value\'s box: a right click on it opens its name\'s menu, and the browser\'s own does not come; a double click opens its field with the box unchanged under the second click, a press elsewhere in the editor leaves the field and the next double click opens one again; one click alone changes the base, a moment later',
        !!a && def === true && menu && dbl && dbl.f && dbl.left && dbl.f2 && [a.text, dbl.mid, dbl.then, one && one.kept].every(t => /^-?\d+$/.test(t || '')) && one && /^\$/.test(one.flipped), { a, def, menu, dbl, one });
      }
    let press = null;      // (the cells are drawn anew all the time: where one is, asked of the page until it is there)
    const cellAt = async i => { for (let n = 0; n < 40; n++) { const c = await pg.evaluate(i => { const e = document.querySelector(`.arr-pane .arr-v[data-i="${i}"]`), r = e && e.getBoundingClientRect(); return r && r.width ? { x: r.left, y: r.top, width: r.width, height: r.height } : null; }, i); if (c) return c; await pg.waitForTimeout(50); } return null; };
    if (opened) { const c = await cellAt(2); await pg.mouse.move(c.x + c.width / 2, c.y + c.height / 2); await pg.mouse.down(); await pg.waitForTimeout(700);      /* (several readings pass with the button down) */
      const a = await pg.evaluate(() => { const f = document.querySelector('.arr-pane input'); return f ? +f.closest('.arr-v').dataset.i : -1; }); await pg.mouse.up(); await pg.waitForTimeout(100);
      const b = await pg.evaluate(() => { const f = document.querySelector('.arr-pane input'); return f ? +f.closest('.arr-v').dataset.i : -1; });
      const d = await cellAt(5); await pg.mouse.click(d.x + d.width / 2, d.y + d.height / 2); await pg.waitForTimeout(300);
      const e = await pg.evaluate(() => { const f = document.querySelector('.arr-pane input'); return f ? +f.closest('.arr-v').dataset.i : -1; }); await pg.keyboard.type('77'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(500);
      const v5 = await pg.evaluate(() => document.querySelector('.arr-pane .arr-v[data-i="5"]').textContent.trim()); press = { a, b, e, v5 }; await pg.evaluate(() => document.querySelector('.arr-pane .arr-x').click()); }
    check('an array\'s pane while the program runs: the press on an element opens its field at once and it stays over the redrawing; a press on another element while one is open goes there; what is typed is written', opened && press && press.a === 2 && press.b === 2 && press.e === 5 && press.v5 === '77', { opened, press });
    await pg.evaluate(() => spin2values.set(false)); }
  // the Memory window's address: Tab (the field left) goes there as Enter does; what is no address puts the shown one back
  await stopAt('.spin2', P2); await pg.click('#vp2-mem'); await pg.waitForSelector('#sy-mem .sy-maddr');
  const mem = async (text, key) => { const f = pg.locator('#sy-mem .sy-maddr'); await f.click(); await pg.keyboard.press('Control+A'); await pg.keyboard.type(text); await pg.keyboard.press(key); await pg.waitForTimeout(350);
    return pg.evaluate(() => ({ field: document.querySelector('#sy-mem .sy-maddr').value, first: (document.querySelector('#sy-mem table tbody tr td, #sy-mem .sy-mrow') || {}).textContent })); };
  await pg.selectOption('#sy-mem .sy-mspace', 'hub'); await pg.waitForTimeout(300);
  // (v260-pre37) the box over a Memory cell: a press in the program's text shuts it
  { const c = await pg.locator('#sy-mem .sy-mem td[data-i="3"]').first().boundingBox(); await pg.mouse.click(c.x + c.width / 2, c.y + c.height / 2); const o1 = await pg.waitForSelector('#sy-mem .sy-edit', { timeout: 3000 }).then(() => true, () => false);
    const p = await pg.evaluate(() => { const r = editor.scroller.getBoundingClientRect(); return { x: r.left + 200, y: r.top + 12 }; }); const top = await pg.evaluate(([x, y]) => !document.elementFromPoint(x, y).closest('#sy-mem'), [p.x, p.y]);
    await pg.mouse.click(p.x, p.y); await pg.waitForTimeout(150); const gone = await pg.evaluate(() => !document.querySelector('#sy-mem .sy-edit'));
    check('the Memory window\'s box over a cell is shut by a press outside the window, in the program\'s text', o1 && top && gone, { o1, top, gone }); }
  const m1 = await mem('$1000', 'Tab'), m2 = await mem('zz', 'Tab'), m3 = await mem('$2000', 'Enter'), m4 = await mem('$3000', 'Escape');
  check('the Memory window\'s address: left by Tab it is gone to, as by Enter; what is no address, and Esc, put back the address shown',
    /1000/.test(m1.field) && /1000/.test(m1.first || '') && m2.field === m1.field && /2000/.test(m3.field) && /2000/.test(m3.first || '') && m4.field === m3.field, { m1, m2, m3, m4 });
  // a cog field and the Clock's count: left with what took no effect, they say what is in force
  const cogF = pg.locator('#sy-mem .xs-cog'); let cg = null;
  if (await cogF.count()) { await cogF.click(); await pg.keyboard.press('Control+A'); await pg.keyboard.type('9'); await pg.keyboard.press('Tab'); await pg.waitForTimeout(150); cg = await cogF.inputValue(); }
  await pg.locator('#vp2-clock-n').fill('0'); await pg.keyboard.press('Tab'); const ck0 = await pg.locator('#vp2-clock-n').inputValue(); await pg.locator('#vp2-clock-n').fill('2.5'); await pg.keyboard.press('Tab'); const ck1 = await pg.locator('#vp2-clock-n').inputValue();
  await pg.locator('#vp2-clock-n').fill('1'); await pg.keyboard.press('Tab');
  check('a number field left with what took no effect says what is in force: the Memory window\'s cog after a 9, the Clock\'s count after 0 and 2.5', (cg === null || /^[0-7]$/.test(cg)) && ck0 === '1' && ck1 === '1' /* (v261, lane 3: the count is the app's number field now - 2.5 is not a count, so the last one that could be read stands; it was cut to 2) */, { cg, ck0, ck1 });
  // paused, Pause keeps its place, dimmed
  const run = await pg.evaluate(() => { const r = document.getElementById('vp2-run'), c = document.getElementById('vp2-continue'), x = c.getBoundingClientRect(); return { text: c.textContent.trim(), na: r.classList.contains('na'), both: r.getClientRects().length > 0, x: Math.round(x.left), w: Math.round(x.width) }; });      // (v264-pre4: stopped, the one button's face is Continue)
  await pg.evaluate(() => { document.querySelector('#sy-mem button.x, #sy-mem [title="Close"]').click(); editor.toggleBreakpoint(5); }); await pg.waitForTimeout(200); await pg.click('#vp2-continue'); await pg.waitForFunction(() => !spin2vp2.debug, null, { timeout: 5000 }).catch(() => {});
  const run2 = await pg.evaluate(() => { const r = document.getElementById('vp2-run'), x = r.getBoundingClientRect(); return { text: r.textContent.trim(), na: r.classList.contains('na'), x: Math.round(x.left), w: Math.round(x.width) }; });
  check('stopped, the row\'s one button reads Continue (v264-pre4; it was a dimmed Pause beside Continue); running, it is Pause at the same place and width', run.text === 'Continue' && run.na && !run.both && run2.text === 'Pause' && !run2.na && run.x === run2.x && run.w === run2.w && run.w > 0, { run, run2 });
  // (v260-pre39; Chip, 24 Dec 2026, a local of a method two cogs are in, on his real P1: "When trying to modify a value from one of two cogs, it always picks the
  // value from the first cog to modify.") A box of several cogs' values: the right click's menu and the double click's field are for THE VALUE UNDER THE POINTER
  for (const [who, ext, src] of [['the Virtual P2', '.spin2', 'CON _clkfreq = 20_000_000\nVAR long stk[64]\nPUB go()\n  cogspin(NEWCOG, work(7), @stk)\n  waitms(2)\n  work(3)\nPRI work(a) | w\n  w := a * 100\n  repeat\n    w += 0\n'],
    ['the Virtual P1', '.spin', 'CON _clkmode = xtal1 + pll16x\n    _xinfreq = 5_000_000\nVAR long stk[64]\nPUB go\n  cognew(work(7), @stk)\n  waitcnt(clkfreq / 500 + cnt)\n  work(3)\nPRI work(a) | w\n  w := a * 100\n  repeat\n    w += 0\n']]) {
    await pg.evaluate(async ([ext, src]) => { if (spin2vp2.active) await spin2vp2.stop(); PropellerBench.open('two' + ext, src, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50));
      editor.breakpoints.clear(); await spin2vp2.simulate({}); }, [ext, src]);
    await pg.waitForTimeout(1500); await pg.evaluate(() => PropellerBench.tool('live_p2', { action: 'pause' }).catch(() => null)); await pg.waitForFunction(() => spin2vp2.debug, null, { timeout: 15000 }).catch(() => {});
    await pg.evaluate(() => spin2values.set(true));
    const find = () => pg.evaluate(() => { const r0 = editor.scroller.getBoundingClientRect(), q = (editor._valRects || []).find(r => r.k && r.k.parts && r.k.parts.length === 2 && r.pxs && r.pxs.length === 2 && /w \+= 0/.test(editor.buf.lines[r.line] || ''));
      return q ? { y: r0.top + q.y + q.h / 2, x0: r0.left + q.txs[0] + 3, x1: r0.left + q.txs[1] + 3, cogs: q.k.parts.map(p => p.cog), texts: q.k.parts.map(p => p.text), right: r0.left + q.x + q.w, left: r0.left + q.x } : null; });
    let q = null; for (let i = 0; i < 60 && !q; i++) { q = await find(); if (!q) await pg.waitForTimeout(150); }
    if (!q) { check(who + ': a box of two cogs\' values: the program stopped with both cogs in the method and the local\'s box has two parts', false, await pg.evaluate(() => (editor._valRects || []).map(r => [r.line, r.k && r.k.parts && r.k.parts.map(p => [p.cog, p.text])]))); continue; }
    const heads = [];
    for (const x of [q.x0, q.x1]) { await pg.mouse.click(x, q.y, { button: 'right' }); await pg.waitForSelector('.name-menu', { timeout: 4000 }).catch(() => {}); heads.push(await pg.evaluate(() => { const m = document.querySelector('.name-menu .nm-h'); return m ? m.textContent : null; })); await pg.keyboard.press('Escape'); await pg.mouse.click(5, 5).catch(() => {}); await pg.waitForTimeout(350); }
    // the double click on the SECOND cog's value: the field is over that value only, and what is typed goes to that cog's local
    await pg.mouse.dblclick(q.x1, q.y); await pg.waitForSelector('.val-edit input', { timeout: 4000 }).catch(() => {});
    const fld = await pg.evaluate(() => { const i = document.querySelector('.val-edit input'), r = i && i.getBoundingClientRect(); return i ? { v: i.value, l: r.left, r: r.right } : null; });
    await pg.keyboard.press('Control+A'); await pg.keyboard.type('5555'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(700);
    const after = await find();
    // and on the FIRST cog's: the field ends before the second cog's tag
    await pg.mouse.dblclick(q.x0, q.y); await pg.waitForSelector('.val-edit input', { timeout: 4000 }).catch(() => {});
    const fld0 = await pg.evaluate(() => { const i = document.querySelector('.val-edit input'), r = i && i.getBoundingClientRect(); return i ? { v: i.value, l: r.left, r: r.right } : null; }); await pg.keyboard.press('Escape'); await pg.waitForTimeout(200);
    const t = q.texts.map(x => String(x).replace(/^.*\u2192/, ''));
    check(who + ': A BOX OF TWO COGS\' VALUES (a local of a method both cogs are in): a right click on each value gives ITS menu - the head names the cog and has that cog\'s value; a double click on the second cog\'s value opens the field over it with that value, and what is typed is written to THAT cog\'s local (the first cog\'s is as it was); the field over the first value ends before the second cog\'s tag',
      t[0] !== t[1] && heads[0] && heads[1] && heads[0].includes('cog ' + q.cogs[0]) && heads[0].includes(t[0]) && heads[1].includes('cog ' + q.cogs[1]) && heads[1].includes(t[1]) && fld && fld.v === t[1] && fld.l > q.x0 &&
      after && String(after.texts[1]).replace(/^.*\u2192/, '') === '5555' && String(after.texts[0]).replace(/^.*\u2192/, '') === t[0] && fld0 && fld0.v === t[0] && fld0.r <= q.x1, { q, heads, fld, after, fld0 });
    await pg.evaluate(() => spin2values.set(false));
  }
  check('the fields: no error on the page', !errs.length, errs); await pg.evaluate(() => spin2vp2.stop()); await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(); const ctx = await b.newContext(); let bad = 0;
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), (n, ok, d) => { if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + n + (ok ? '' : ' ' + JSON.stringify(d))); });
  await b.close(); process.exit(bad ? 1 : 0);
})();
