// LANE 5 OF THE COMFORT AUDIT (25 Dec 2026): THE LIVE SCHEMATIC (src/liveschem.js) - the drawing in the code, worked with the mouse while the program runs -
// held to STYLE-GUIDE section 11, rules D (a hover says what a press will do), B (targets), F (the press lands on what is under the pointer) and M (many).
// What a press DOES there is held by tests/live-schematic-checks.js; this file holds that every thing a press works SAYS so, and that a pot's halves are not 9 px.
// The overlay is asked cell by cell (editor.liveSchematic().over(line, ch)): every cell that shows the hand is a cell a press works.
// Alone: node tests/lane-5-live-checks.js   (not registered in run.js: the integrator does that)
const path = require('path'), fs = require('fs');
const FX = f => fs.readFileSync(path.join(__dirname, 'fixtures', 'schematic', f), 'utf8');
module.exports = async function lane5LiveChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.setViewportSize({ width: 1600, height: 1000 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.editor && window.spin2liveschem && window.spin2breadboard);
  const e = (f, a) => pg.evaluate(f, a), wait = ms => pg.waitForTimeout(ms);
  const run = async name => { await e(() => spin2vp2.active && spin2vp2.stop()); await wait(150);
    await e(([n, t]) => { const h = document.querySelector('#help-win'); if (h) h.hidden = true; PropellerBench.open(n, t, { top: true, replace: true }); }, [name, FX(name)]); await wait(400);
    await e(() => document.querySelector('#vp2-run').click());
    for (let i = 0; i < 300; i++) { await wait(200); if (await e(() => !!(editor.liveSchematic && editor.liveSchematic()))) return true; } return false; };      // (a minute at most: the overlay comes with the run's first look)
  // every box of cells that shows the hand: where, how big, what its hover says, how many of its cells say nothing
  const boxes = () => e(() => { const s = editor.liveSchematic(), E = editor, cw = E.adv * E.fontSize, L = E.buf.lines, cells = []; if (!s) return null;
    for (const [row] of s.lines) for (let c = 0; c <= (L[row] || '').length + 1; c++) { const o = s.over(row, c); if (o.pointer) cells.push([row, c, o.tip ? o.tip.text : '']); }
    s.over(-1, -1); const runs = [];
    for (const [row, c, tip] of cells) { const u = runs[runs.length - 1]; if (u && u.r === row && u.c1 === c - 1 && u.tip === tip) u.c1 = c; else runs.push({ r: row, c0: c, c1: c, tip }); }
    return runs.map(u => ({ line: u.r + 1, c0: u.c0, c1: u.c1, w: Math.round((u.c1 - u.c0 + 1) * cw), tip: u.tip })); });
  const cellXY = (line, ch) => e(([line, ch]) => { const E = editor, R = E.scroller.getBoundingClientRect(), cell = E.adv * E.fontSize, r = line - 1; return { x: R.left + E.gutterW + E.padLeft + (ch + 0.5) * cell - E.scroller.scrollLeft, y: R.top + E.tops[r] + E._lineHeight(r) / 2 - E.scroller.scrollTop }; }, [line, ch]);      // (as tests/live-schematic-checks.js cellOf)
  const now = (id, k) => e(([id, k]) => spin2breadboard.partNow(id, k), [id, k]);

  // ── D: what a press works says what a press will do ──
  const all = {}; for (const f of ['Controls_Schematic.spin2', 'Named_Schematic.spin2', 'Pot_Schematic.spin2', 'Gen_Box_Schematic.spin2', 'Drawn_Sub_Circuit.spin2']) { all[f] = (await run(f)) ? await boxes() : null; }
  const flat = Object.entries(all).flatMap(([f, B]) => (B || []).map(b => ({ f, ...b }))), mute = flat.filter(b => !b.tip), plain = flat.filter(b => b.tip && !/ \u00B7 /.test(b.tip));
  check('lane 5 live schematic, D: in five drawings every cell that shows the hand has a hover, and the hover says what a press will do (a generator\'s figures and a sub-circuit\'s boxes had none; a switch, a button, a pot said only how they stand)',
    Object.values(all).every(B => B && B.length) && flat.length >= 12 && !mute.length && !plain.length, { boxes: flat.length, mute: mute.slice(0, 4), plain: plain.slice(0, 4), none: Object.keys(all).filter(f => !all[f] || !all[f].length) });
  const say = re => flat.filter(b => re.test(b.tip)).length;
  check('lane 5 live schematic, D: each kind in its own words - a switch "click to throw", a button "hold to press", a pot and an LDR "click its right or left half, or drag", a generator\'s four figures each by its name, a sub-circuit\'s box "click to see inside this one" or "the one shown inside"',
    say(/^SW\d  (open|closed)  \u00B7  click to throw$/) === 2 && say(/^BTN1  (open|closed)  \u00B7  hold to press$/) === 1 && say(/^POT1  \d+%.*\u00B7  click its right or left half, or drag$/) === 1 && say(/^LDR1 .*\u00B7  its light: click its right or left half, or drag$/) === 1
    && say(/^GEN1  (shape|centre|amplitude|frequency)  \u00B7 .*double-click: its form$/) === 4 && say(/\u00B7  click to see inside this one$/) >= 1 && say(/\u00B7  the one shown inside the drawing of INVERTER$/) >= 1, flat.map(b => b.tip));

  // ── B + F: a pot's half is two characters wide (it was one: 9 px), and a press in the added character steps the pot the way of ITS half ──
  { await run('Pot_Schematic.spin2'); const B = await boxes(), pot = (B || []).find(b => /^POT1/.test(b.tip));
    let got = null; if (pot) { await e(() => spin2breadboard.setPart('POT1', { pos: 0.5 })); await wait(250);
      const L = await cellXY(pot.line, pot.c0), R = await cellXY(pot.line, pot.c1);
      await pg.mouse.click(R.x, R.y); await wait(350); const up = await now('POT1', 'pos'); await pg.mouse.click(L.x, L.y); await wait(350); const back = await now('POT1', 'pos'); await pg.mouse.click(L.x, L.y); await wait(350); const down = await now('POT1', 'pos');
      got = { up, back, down }; }
    check('lane 5 live schematic, B + F: a drawn pot\'s press target is 36 px wide - 18 px a half; a click in its rightmost character turns it up one step (50% to 55%), in its leftmost back and then down (to 45%)',
      !!pot && pot.w >= 36 && got && Math.abs(got.up - 0.55) < 1e-9 && Math.abs(got.back - 0.5) < 1e-9 && Math.abs(got.down - 0.45) < 1e-9, { pot, got }); }

  // ── M: two boxes of one sub-circuit - each says its own, and a click on the other one changes both ──
  { await run('Drawn_Sub_Circuit.spin2'); const b0 = await boxes(), u = id => (b0 || []).find(b => new RegExp('^' + id + '  ').test(b.tip)), u2 = u('U2');
    let b1 = null; if (u2) { const at = await cellXY(u2.line + 1, u2.c0 + 2); await e(l => { const E = editor, top = E.tops[l - 1] - 200; if (E.scroller.scrollTop > top || E.scroller.scrollTop + E.scroller.clientHeight < top + 400) E.scroller.scrollTop = Math.max(0, top); }, u2.line); await wait(200); const at2 = await cellXY(u2.line + 1, u2.c0 + 2); await pg.mouse.click(at2.x, at2.y); for (let i = 0; i < 20; i++) { await wait(150); b1 = await boxes(); if ((b1 || []).some(b => /^U2  \u00B7  the one shown/.test(b.tip))) break; } }
    const t = B => [...new Set((B || []).map(b => b.tip))].sort();
    check('lane 5 live schematic, M: of two boxes of one sub-circuit, U1 says "the one shown inside" and U2 "click to see inside this one"; after a click on U2 it is the other way round',
      !!u('U1') && !!u2 && /the one shown inside/.test(u('U1').tip) && /click to see inside this one/.test(u2.tip) && t(b1).some(x => /^U2  \u00B7  the one shown/.test(x)) && t(b1).some(x => /^U1  \u00B7  click to see inside this one/.test(x)), { before: t(b0), after: t(b1) }); }

  check('lane 5 live schematic, L: no error on the page through all of it', errs.length === 0, errs.slice(0, 4));
  await e(() => spin2vp2.active && spin2vp2.stop()); await pg.close();
};
if (require.main === module) (async () => {
  process.env.PLAYWRIGHT_BROWSERS_PATH = process.env.PLAYWRIGHT_BROWSERS_PATH || '/opt/pw-browsers';
  const { chromium } = require('playwright'); const b = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] }), ctx = await b.newContext({ viewport: { width: 1600, height: 1000 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name); if (!ok) console.log('       ' + JSON.stringify(got)); };
  try { await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); } catch (x) { n++; bad++; console.log('FAIL the unit threw: ' + x.message); }
  await b.close(); console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
})();
