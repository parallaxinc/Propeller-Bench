// LANE 2 OF THE COMFORT AUDIT (24 Dec 2026): THE GUTTER AND ITS BREAKPOINTS, THE BREAKPOINT'S MENU - held to the style guide's section 11 (rules A..M), with the
// lines plain and spread by Values, one breakpoint and then eight (rule M).
// What it found before the mends (17 of 25 rows): the second of two quick presses selected a word of the line, the third the line; the I-beam over the line
// numbers; no hover; a cog's chip in the menu with a tab stop and no key; the keyboard on the page's body after Esc.
// It runs alone: node tests/lane-2-gutter-checks.js   (the integrator registers it)
const path = require('path');
const SRC = n => 'CON _clkfreq = 20_000_000\nVAR long total\nPUB go() | i, k\n' + Array.from({ length: n }, (_, j) => `  total += ${j}`).join('\n') + '\n  repeat\n    i++\n';
// a program stopped on a Virtual chip with Values on
async function paused(pg, name, src, { run = 1500 } = {}) {
  await pg.evaluate(async ([name, src]) => { if (spin2vp2.active) await spin2vp2.stop(); PropellerBench.open(name, src, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); editor.breakpoints.clear(); await spin2vp2.simulate({}); }, [name, src]);
  await pg.waitForTimeout(run); await pg.evaluate(() => PropellerBench.tool('live_p2', { action: 'pause' }).catch(() => null)); await pg.waitForFunction(() => spin2vp2.debug, null, { timeout: 15000 }).catch(() => {});
  await pg.evaluate(() => spin2values.set(true)); await pg.waitForFunction(() => (editor._valRects || []).length > 0, null, { timeout: 8000 }).catch(() => {}); await pg.waitForTimeout(500);
}
module.exports = async function lane2GutterChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(), errs = []; pg.on('pageerror', e => errs.push(e.message)); await pg.setViewportSize({ width: 1400, height: 900 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2build && window.spin2values);
  const wait = ms => pg.waitForTimeout(ms), e = (f, a) => pg.evaluate(f, a), row = (chip, rule, thing, ok, got) => check(`lane 2, the gutter (${chip}), rule ${rule}: ${thing}`, !!ok, got);

  const cursor = () => e(() => getComputedStyle(editor.scroller).cursor), bps = () => e(() => [...editor.breakpoints].sort((a, b) => a - b)), sel = () => e(() => { const s = editor.sel; return [s.anchor.line, s.anchor.ch, s.head.line, s.head.ch]; });
  const cell = l => e(l => { const r = editor.scroller.getBoundingClientRect(); return { l: r.left, r: r.left + editor.gutterW, t: r.top + editor.tops[l] - editor.scroller.scrollTop, b: r.top + editor.tops[l + 1] - editor.scroller.scrollTop }; }, l);
  for (const [chip, values] of [['plain', false], ['Values on', true]]) {
    if (values) await paused(pg, 'gut.spin2', SRC(12), { run: 400 }); else await e(s => { PropellerBench.open('gut.spin2', s, { top: true, replace: true }); }, SRC(12)); await wait(700); await e(() => { editor.breakpoints.clear(); editor.scroller.scrollTop = 0; editor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 0 }); }); await wait(300);
    // B: four corners and the middle of a line's cell, each press on its own line
    { const bad = []; for (const l of [3, 5, 8]) { const c = await cell(l); for (const [x, y, w] of [[c.l + 1, c.t + 1, 'top left'], [c.r - 1, c.t + 1, 'top right'], [c.l + 1, c.b - 1, 'bottom left'], [c.r - 1, c.b - 1, 'bottom right'], [(c.l + c.r) / 2, (c.t + c.b) / 2, 'middle']]) { const b0 = await bps(); await pg.mouse.click(x, y); await wait(120); const b1 = await bps(); const flipped = b0.includes(l) !== b1.includes(l) && b1.filter(v => v !== l).join() === b0.filter(v => v !== l).join(); if (!flipped) bad.push([l, w, b0, b1]); await wait(450); } }
      const c = await cell(3); row(chip, 'B', 'a breakpoint\'s target is the whole gutter cell: four corners and middle, each on its own line', bad.length === 0, { bad: bad.slice(0, 5), cell: [Math.round(c.r - c.l), Math.round(c.b - c.t)] }); }
    // C: two quick presses set and clear; no text is chosen by a press in the gutter
    { await e(() => { editor.breakpoints.clear(); editor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 0 }); }); const c = await cell(6); await pg.mouse.dblclick((c.l + c.r) / 2, (c.t + c.b) / 2); await wait(200); const b = await bps(), s = await sel();
      row(chip, 'C F', 'two quick presses in the gutter set and clear the breakpoint; no text is selected', b.length === 0 && s.join() === '0,0,0,0', { bps: b, sel: s });
      await e(() => { editor.breakpoints.clear(); }); await pg.mouse.click((c.l + c.r) / 2, (c.t + c.b) / 2, { clickCount: 3 }).catch(() => {}); await wait(200); const s3 = await sel(); row(chip, 'C F', 'three quick presses: no line of text is selected', s3[0] === s3[2] && s3[1] === s3[3], { sel: s3, bps: await bps() }); await e(() => { editor.breakpoints.clear(); editor.setSelection({ line: 0, ch: 0 }, { line: 0, ch: 0 }); }); }
    // E, D: the pointer and the hover in the gutter
    { const c = await cell(4); await pg.mouse.move(c.r + 80, (c.t + c.b) / 2); await wait(100); const over = await cursor(); await pg.mouse.move((c.l + c.r) / 2 + 1, (c.t + c.b) / 2); await pg.mouse.move((c.l + c.r) / 2, (c.t + c.b) / 2); await wait(100); const g = await cursor(); await wait(800); const tip = await e(() => { const t = document.querySelector('.s2e-tip'); return t && !t.hidden ? t.innerText : (editor.scroller.title || null); });
      row(chip, 'E', 'the hand over the gutter (the I-beam over the code)', g === 'pointer' && over === 'text', { gutter: g, code: over });
      row(chip, 'D', 'a hover in the gutter says what a press, and a right click, do, and names the key (Ctrl+B: the breakpoint of the cursor\'s line)', !!tip && /breakpoint/i.test(tip) && /Ctrl\+B: the breakpoint of the cursor's line/.test(tip), tip); await pg.mouse.move(600, 5); }
    // (stage 6) ... and the key does what the tip says (lane 6's Ctrl+B, in pinmap since v261-pre3): the breakpoint of the CURSOR's line, set and taken off
    { const had = await e(() => [...editor.breakpoints.keys()]); await e(() => { editor.setSelection({ line: 5, ch: 0 }, { line: 5, ch: 0 }); editor.focus(); }); await pg.keyboard.press('Control+b'); await wait(200); const on = await e(() => editor.breakpoints.has(5)); await pg.keyboard.press('Control+b'); await wait(200); const off = await e(() => editor.breakpoints.has(5)), now = await e(() => [...editor.breakpoints.keys()]);
      row(chip, 'D', 'Ctrl+B, the key the tip names, sets the breakpoint of the cursor\'s line and takes it off again (no other line\'s is touched)', on === !had.includes(5) && off === had.includes(5) && now.join() === had.join(), { had, on, off, now }); }
    // M: many breakpoints, each its own
    { await e(() => editor.breakpoints.clear()); for (const l of [2, 3, 4, 5, 6, 7, 8, 9]) { const c = await cell(l); await pg.mouse.click(c.l + 12, (c.t + c.b) / 2); await wait(60); } const all = await bps(); const c = await cell(6); await wait(450); await pg.mouse.click(c.l + 12, (c.t + c.b) / 2); await wait(100); const less = await bps();
      row(chip, 'M', 'eight breakpoints set one by one, then one pressed again: only that one goes', all.join() === '2,3,4,5,6,7,8,9' && less.join() === '2,3,4,5,7,8,9', { all, less }); }
    // the menu: A (three ways), J (keys on its chips), B (its targets), F (it is that line's)
    { const c = await cell(5), out = {};
      for (const how of ['Esc', 'press in the code', 'press on a button']) { await pg.mouse.click(c.l + 12, (c.t + c.b) / 2, { button: 'right' }); const up = await pg.waitForSelector('.bp-cogs', { timeout: 3000 }).then(() => true, () => false); await wait(150);      /* (the menu listens for a press elsewhere from its next moment on: a robot's press in the same millisecond is no person's) */ const line = await e(() => (document.querySelector('.bp-cogs') || { dataset: {} }).dataset.line);
        if (how === 'Esc') await pg.keyboard.press('Escape'); else if (how === 'press in the code') await pg.mouse.click(c.r + 760, c.b + 60) /* (v263-pre9: 170 px under the line is the control row now, and the press was Step) */; else await pg.click('#tb-compile, button:has-text("Compile")').catch(() => {}); await wait(250); out[how] = { up, line, gone: !(await pg.$('.bp-cogs')) }; }
      row(chip, 'A F', 'the breakpoint\'s menu is its line\'s; left by Esc, a press in the code, a press on a button', Object.values(out).every(o => o.up && o.gone && o.line === '6'), out);
      await pg.mouse.click(c.l + 12, (c.t + c.b) / 2, { button: 'right' }); await pg.waitForSelector('.bp-cogs', { timeout: 3000 }).catch(() => {});
      const m = await e(() => { const el = document.querySelector('.bp-cogs'), cs = getComputedStyle(el); const g = s => [...el.querySelectorAll(s)].map(x => { const r = x.getBoundingClientRect(), c = getComputedStyle(x); return [x.textContent.slice(0, 8), Math.round(r.width), Math.round(r.height), c.fontFamily.slice(0, 14), c.fontSize, !!x.title]; }); return { focus: el.contains(document.activeElement) ? (document.activeElement.dataset.when !== undefined ? 'when' : document.activeElement.tagName) : 'outside', radius: cs.borderTopLeftRadius, chips: g('[data-cog]').slice(0, 2), btn: g('button'), inputs: g('input') }; });
      { const tt = await e(() => [...document.querySelectorAll('.bp-cogs [data-cog]')].slice(0, 2).map(x => x.title)); row(chip, 'D', 'the menu: a cog\'s chip says what a press does (lane 3: it said only "Cog 3")', tt.every(t => /press/.test(t)), tt); }
      row(chip, 'B', 'the menu: its cog chips and buttons are targets of 20 px', m.chips.every(c => c[1] >= 20 && c[2] >= 20) && m.btn.every(c => c[2] >= 20), m);
      row(chip, 'look', 'the menu: figures in Spin2Mono, corners 8 px, every button with a hover', /Spin2Mono/.test(m.chips[0][3]) && /Spin2Mono/.test(m.inputs[0][3]) && m.radius === '8px' && m.btn.every(b => b[5]), m);
      // the page made smaller: the menu shuts (it is no longer by its line)
      { await pg.setViewportSize({ width: 1280, height: 590 }); await wait(300); const gone = !(await pg.$('.bp-cogs')); await pg.setViewportSize({ width: 1400, height: 900 }); await wait(500); const c2 = await cell(5); row(chip, 'A', 'the page made smaller: the breakpoint\'s menu shuts', gone, { gone });
        await pg.mouse.click(c2.l + 12, (c2.t + c2.b) / 2, { button: 'right' }); await pg.waitForSelector('.bp-cogs', { timeout: 3000 }).catch(() => {}); await wait(150); }
      // keyboard only: Tab to a chip, the space bar: that cog alone
      await e(() => document.querySelector('.bp-cogs [data-cog="2"]').focus()); await pg.keyboard.press('Space'); await wait(150); const mask = await e(() => editor.breakpointCogs(5)); const seen = await e(() => { const a = document.activeElement; return a && a.dataset && a.dataset.cog; });
      row(chip, 'J', 'the menu by the keyboard: the space bar on a cog\'s chip sets it, and the keyboard stays on that chip', mask === 4 && seen === '2', { mask, focusOn: seen });
      await pg.keyboard.press('Escape'); await wait(200); const back = await e(() => (document.activeElement && (document.activeElement.className || document.activeElement.tagName)));
      row(chip, 'J', 'the menu shut by Esc: the keyboard is in the code', /s2e-input/.test(back), back);
      // (stage 7; his word of 24 Dec on the text fields' menu) the right-click menu of the menu's own typing boxes is not "elsewhere" - a stand-in for lane 6's
      // window.benchFieldMenu (the shape of .bench-menu, in the body, its entry taking the keyboard): Esc in it and a press on it leave the breakpoint's menu up
      { const c = await cell(5); await pg.mouse.click(c.l + 12, (c.t + c.b) / 2, { button: 'right' }); await pg.waitForSelector('.bp-cogs', { timeout: 3000 }).catch(() => {}); await wait(150); await pg.click('.bp-cogs [data-when]'); await pg.keyboard.type('k > 1');
        await e(() => { const m = document.createElement('div'); m.className = 'bench-menu'; m.id = 'l2-standin'; m.style.cssText = 'position:fixed;left:800px;top:500px;z-index:99'; m.innerHTML = '<button type="button">Paste</button>'; document.body.appendChild(m); m.firstChild.focus(); }); await wait(150);
        await pg.keyboard.press('Escape'); await wait(150); const afterEsc = !!(await pg.$('.bp-cogs')); await pg.mouse.click(812, 512); await wait(150); const afterPress = !!(await pg.$('.bp-cogs')), txt = await e(() => { const i = document.querySelector('.bp-cogs [data-when]'); return i ? i.value : null; });
        await e(() => { document.getElementById('l2-standin').remove(); const i = document.querySelector('.bp-cogs [data-when]'); if (i) { i.value = ''; i.focus(); } }); await pg.keyboard.press('Escape'); await wait(200); const shut = !(await pg.$('.bp-cogs')); await e(() => editor.breakpoints.clear());
        row(chip, 'A F', 'the breakpoint\'s menu stays, with what was typed in "only when", through Esc in its box\'s right-click menu and a press on that menu; Esc in the box itself still shuts it', afterEsc && afterPress && txt === 'k > 1' && shut, { afterEsc, afterPress, txt, shut }); }
      // K: "only when" reads the number forms
      const k = await e(() => typeof BpCond !== 'undefined' ? ['k > $FF', 'k > 0xFF', 'k > 255', 'k > %1111_1111'].map(t => [t, BpCond.check(t)]) : null);
      row(chip, 'K', '"only when" reads $FF, 0xFF, 255, %1111_1111', !!k && k.every(x => !x[1]), k); }
    if (values) await e(() => spin2vp2.stop());
  }
  // (stage 11; lane 8: "the gutter's hover in a P2 program offers what cannot be done: Shift+click: a watch mark") THE WATCH MARK IS OFFERED WHERE IT CAN BE SET
  { const tipAt = async l => { const c = await cell(l); await pg.mouse.move(600, 5); await pg.mouse.move((c.l + c.r) / 2 + 1, (c.t + c.b) / 2); await pg.mouse.move((c.l + c.r) / 2, (c.t + c.b) / 2); await wait(900); return e(() => (editor.tip.hidden ? '' : editor.tip.innerText)); };
    const shiftClick = async l => { const c = await cell(l); await pg.keyboard.down('Shift'); await pg.mouse.click((c.l + c.r) / 2, (c.t + c.b) / 2); await pg.keyboard.up('Shift'); await wait(200); return e(l => editor.watches.has(l), l); };
    await e(async () => { if (window.spin2vp2 && spin2vp2.active) await spin2vp2.stop(); if (window.spin2values) spin2values.set(false); editor.breakpoints.clear(); }); await wait(300);
    const t2 = await tipAt(4), chip2 = await e(() => document.body.dataset.chip);
    row('a P2 program', 'D', 'the hover in the gutter does not name a watch mark (Shift+click sets none there); the click, the right click and Ctrl+B are named', chip2 !== 'p1' && !/watch/i.test(t2) && /Click: a breakpoint here/.test(t2) && /right click/.test(t2) && /Ctrl\+B/.test(t2), { chip: chip2, tip: t2 });
    const P1 = 'CON _clkmode = xtal1 + pll16x, _xinfreq = 5_000_000\nPUB go\n  cognew(@entry, 0)\n  repeat\nDAT\n        org 0\nentry   add x, #1\n        jmp #entry\nx       long 0\n';
    await e(s => { PropellerBench.open('watch.spin', s, { top: true, replace: true }); }, P1); await wait(900); const chip1 = await e(() => document.body.dataset.chip);
    const tSpin = await tipAt(3), setSpin = await shiftClick(3); await pg.mouse.move(600, 5); const tDat = await tipAt(6), setDat = await shiftClick(6); await pg.mouse.move(600, 5); const tOn = await tipAt(6), offDat = await shiftClick(6);
    row('a P1 program', 'D', 'on a line of Spin the hover says where a watch mark goes ("Shift+click on a PASM line") and Shift+click there sets none; on a PASM line it offers "Shift+click: a watch mark" and that sets it; with the mark on, "take the watch mark off", and that takes it off', chip1 === 'p1' && /Shift\+click on a PASM line: a watch mark/.test(tSpin) && setSpin === false && /Shift\+click: a watch mark/.test(tDat) && setDat === true && /Shift\+click: take the watch mark off/.test(tOn) && offDat === false, { chip: chip1, tSpin, setSpin, tDat, setDat, tOn, offDat }); }
  check('lane 2, the gutter: no error on the page', errs.length === 0, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1400, height: 900 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2400))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
