// (v232) A bit field named after a name is shown as its bits in the Values mode on the Virtual chips too (Chip, 2 Dec: "syntax is
// different on the P2. it would be "outa.[16..23]". In that case, yes."): the P1's reg[a..b] (registers), Spin2's name.[a..b]
// (registers and variables), numbers or CON names, the first number the field's top bit. Called from run.js; also alone.
const path = require('path');
const P1 = `CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
  LO = 4
  HI = 7
VAR
  long a, big[8]
PUB main
  dira := $FFFF
  outa[4..7] := %0001
  a := outa
  big[3] := 9
  repeat
    a := outa[4..7] + outa[7..4]
    a := outa[LO..HI] + outa[HI]
    a := big[3]
`;
const P2 = `CON _clkfreq = 20_000_000
  LO = 4
  HI = 7
VAR long a, n
PUB go()
  a.[4..7] := %0001
  dira := $FFFF
  outa.[11..8] := %0011
  repeat
    n := outa.[11..8] + outa.[8..11]
    n := a.[LO..HI] + a.[HI..LO]
    n := a.[7] + outa.[9]
`;
module.exports = async function bitfieldChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.setViewportSize({ width: 1400, height: 1200 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.spin2vp2 && window.spin2values && window.editor && window.editor.buf);
  const run = async (name, src) => { await pg.evaluate(async ([name, src]) => { await window.spin2project.openFile({ name }, new TextEncoder().encode(src), { asTop: true }); }, [name, src]); await pg.waitForTimeout(200);
    await pg.evaluate(() => spin2vp2.simulate()); await pg.waitForFunction(() => spin2vp2.active, null, { timeout: 30000 }); await pg.waitForTimeout(700);
    const r = await pg.evaluate(() => spin2values.ai({ on: true })), o = {}; for (const [l, a] of Object.entries((r && r.lines) || {})) o[l] = a.map(k => [k.name.toLowerCase(), k.cogs ? k.cogs.map(c => c.value).join('|') : k.value, !!k.writable]);
    await pg.evaluate(() => { spin2values.set(false); spin2vp2.stop(); }); await pg.waitForTimeout(300); return o; };
  const L = (src, re) => src.split('\n').findIndex(l => re.test(l)) + 1, v = (o, l, n, k = 0) => ((o[l] || []).filter(x => x[0] === n)[k] || [])[1];
  const o1 = await run('bitfield.spin', P1), a1 = L(P1, /a := outa\[4\.\.7\] \+/), c1 = L(P1, /a := outa\[LO/), b1 = L(P1, /a := big\[3\]/), d1 = L(P1, /dira :=/);
  check('Values, Virtual P1 - a register\'s field as its bits: "outa[4..7] := %0001" made OUTA $00000080 (the first number is the top bit), so "outa[4..7]" is %0001 and "outa[7..4]" %1000; with CON names "outa[LO..HI]" is %0001 and "outa[HI]" one bit, %1; the whole DIRA is still $0000FFFF; and a VARIABLE\'s [3] is an index, not a field (big[3] = 9)',
    v(o1, a1, 'outa') === '%0001' && v(o1, a1, 'outa', 1) === '%1000' && v(o1, c1, 'outa') === '%0001' && v(o1, c1, 'outa', 1) === '%1' && v(o1, d1, 'dira') === '$0000FFFF' && /^9$|^\[8\]/.test(String(v(o1, b1, 'big') || '')), { a: o1[a1], c: o1[c1], b: o1[b1], d: o1[d1] });
  const o2 = await run('bitfield.spin2', P2), a2 = L(P2, /n := outa\.\[11/), c2 = L(P2, /n := a\.\[LO/), n2 = L(P2, /a\.\[7\]/), s2 = L(P2, /a\.\[4\.\.7\] :=/);
  check('Values, Virtual P2 - Spin2\'s name.[a..b]: OUTA is $00000300, so "outa.[11..8]" is %0011 and "outa.[8..11]" %1100; a VARIABLE takes it too - a is 128, "a.[4..7]" %0001, "a.[LO..HI]" %0001, "a.[HI..LO]" %1000, "a.[7]" %1 and "outa.[9]" %1; a field\'s box is not one to write (the variable\'s own box is)',
    v(o2, a2, 'outa') === '%0011' && v(o2, a2, 'outa', 1) === '%1100' && v(o2, s2, 'a') === '%0001' && v(o2, c2, 'a') === '%0001' && v(o2, c2, 'a', 1) === '%1000' && v(o2, n2, 'a') === '%1' && v(o2, n2, 'outa') === '%1' && (o2[c2] || []).filter(x => x[0] === 'a').every(x => x[2] === false) && (o2[L(P2, /VAR long a/)] || []).some(x => x[0] === 'a' && x[1] === '128' && x[2] === true), { a: o2[a2], c: o2[c2], n: o2[n2], s: o2[s2], decl: o2[L(P2, /VAR long a/)] });
  // ── (v232) an edit with Values on closes the lines (the run is no longer of that text): the line being typed in stays where it is on the screen ──
  { let src = 'CON _clkfreq = 20_000_000\nVAR long n, m\nPUB go()\n  repeat\n    n++\n'; for (let i = 0; i < 300; i++) src += `    m := n + ${i}\n`;
    await pg.evaluate(async ([name, src]) => { await window.spin2project.openFile({ name }, new TextEncoder().encode(src), { asTop: true }); }, ['longfile.spin2', src]); await pg.waitForTimeout(200);
    await pg.evaluate(() => spin2vp2.simulate()); await pg.waitForFunction(() => spin2vp2.active, null, { timeout: 30000 }); await pg.evaluate(() => spin2values.set(true)); await pg.waitForFunction(() => editor.valuesMode, null, { timeout: 15000 }); await pg.waitForTimeout(500);
    await pg.evaluate(() => { editor.scroller.scrollTop = editor.tops[150]; }); await pg.waitForTimeout(200);
    const q = await pg.evaluate(() => { const r = editor.scroller.getBoundingClientRect(); return { x: r.left + 260, y: r.top + 380 }; }); await pg.mouse.click(q.x, q.y); await pg.waitForTimeout(150);
    const where = () => pg.evaluate(() => { const l = editor.sel.head.line; return { line: l, bottom: Math.round(editor.tops[l] + editor._lineHeight(l) - editor.scroller.scrollTop), spread: editor.valuesMode, top: editor.lineAtY(editor.scroller.scrollTop) }; });
    const w0 = await where(); await pg.keyboard.type('x'); await pg.waitForTimeout(500); const w1 = await where();
    await pg.keyboard.press('Control+z'); await pg.waitForTimeout(900); const w2 = await where();
    check('Values, an edit while the lines are spread (Chip: a paste "throws me to somewhere else in the editor"): typing closes the lines - the run is no longer of that text - and THE LINE TYPED IN STAYS WHERE IT WAS ON THE SCREEN (it was the top line that was kept, and the cursor\'s line jumped up); undone, the lines spread again and it is still there',
      w0.spread && w0.line > w0.top + 5 && !w1.spread && w1.line === w0.line && Math.abs(w1.bottom - w0.bottom) <= 2 && w2.spread && Math.abs(w2.bottom - w0.bottom) <= 2, { w0, w1, w2 });
    await pg.evaluate(() => { spin2values.set(false); spin2vp2.stop(); }); await pg.waitForTimeout(300); }
  check('Values, bit fields: no page errors', errs.length === 0, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let bad = 0, n = 0;
  await module.exports(ctx, 'file://' + path.resolve(__dirname, '..', 'dist', 'p2-bench.html'), (name, ok, detail) => { n++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '\n     ' + JSON.stringify(detail).slice(0, 1800))); if (!ok) bad++; });
  console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
