// (v227) the Values mode (src/values.js; the editor's setValuesMode / _drawValues): every name's value in a white box over
// it - green up, red down, blue the same -, special registers in 32-bit hex, the flags on the code; the Values button on
// the run's bar. On the Virtual P1 and the Virtual P2. Called from run.js; also alone.
const path = require('path');
const P1 = `CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
VAR
  long shared
  long count
PUB main | i, t
  cognew(@entry, @shared)
  dira[16..23]~~
  repeat
    i++
    t := i * 3
    count := count + 1
    outa[16..23] := $A5
DAT
        org 0
entry   mov dira, mask
loop    add acc, #1
        test acc, #1 wz
  if_z  xor outa, mask
  if_nz add odd, #1
        cmp acc, limit wc
  if_nc mov acc, #0
        wrlong acc, par
        jmp #loop
mask    long $0F00_0000
limit   long 1000
acc     long 0
odd     long 0
`;
const P2 = `CON _clkfreq = 20_000_000
VAR long count, total
PUB go() | i, t
  coginit(1, @entry, @count)
  repeat
    i++
    t := -i
    count := count + 1
    total += t
    pintoggle(8)
DAT
        org
entry   or dirb, mask
loop    add acc, #1
        test acc, #1 wz
  if_z  xor outb, mask
  if_nz add odd, #1
        cmp acc, limit wc
  if_nc mov acc, #0
        jmp #loop
mask    long $0000_0F00
limit   long 1000
acc     long 0
odd     long 0
`;
// DAT lines of data: labelled and not, lists, a repeat, strings, mixed sizes, RES, and a second DAT block after the cog's
const D1 = `CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
PUB main
  cognew(@entry, 0)
  repeat
    hubcnt++
DAT
        org 0
entry   add count, #1
        add pair+1, #2
        jmp #entry
mask    long 1 << 16
count   long 0
pair    long 10, 20, -3
        long $FF, 7[3]
tmp     res 2
        res 1
DAT
hubcnt  long 0
text    byte "Hi!", 0
        byte 1, 2, word 300, long 70000
ws      word 1000, 2000
`;
const D2 = `CON _clkfreq = 20_000_000
PUB go()
  coginit(1, @entry, 0)
  repeat
    hubcnt++
DAT
        org
entry   add count, #1
        add pair+1, #2
        jmp #entry
mask    long 1 << 16
count   long 0
pair    long 10, 20, -3
        long $FF, 7[3]
tmp     res 2
DAT
hubcnt  long 0
text    byte "Hi!", 0
        byte 1, 2, word 300, long 70000
ws      word 1000, 2000
`;
// local labels (.name / :name), the same name in two stretches
const L2 = `CON _clkfreq = 20_000_000
PUB go()
  coginit(1, @entry, 0)
  repeat
DAT
        org
entry   add .x, #1
.pixel  sub .y, #2
        cmp .x, .lim wc
  if_c  neg .z, #480/2
        jmp #.pixel
.x      long -800/2
.y      long -480/2
.z      long 0
.lim    long 100
second  add .x, #1
        jmp #second
.x      long 5
`;
const L1 = `CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
PUB main
  cognew(@entry, 0)
  repeat
DAT
        org 0
entry   add :x, #1
:pixel  sub :y, #2
        cmp :x, :lim wc
  if_c  neg :z, #480/2
        jmp #:pixel
:x      long -800/2
:y      long -480/2
:z      long 0
:lim    long 100
second  add :x, #1
        jmp #second
:x      long 5
`;
// RES (local and not), and what an instruction puts in it
const R2 = `CON _clkfreq = 20_000_000
PUB go()
  coginit(1, @entry, 0)
  repeat
DAT
        org
entry   mov .px+3, #33
        mov .py, ##123456
        mov buf+1, #9
.loop   add .z, #1
        sub .y, #1
        jmp #.loop
.y      long -480/2
.z      long 0
.px     res 16
.py     res 16
buf     res 2
last    res 1
`;
const R1 = R2.replace('CON _clkfreq = 20_000_000\nPUB go()\n  coginit(1, @entry, 0)', 'CON\n  _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\nPUB go\n  cognew(@entry, 0)').replace('org\n', 'org 0\n').replace('mov .py, ##123456', 'mov .py, big').replace('last    res 1', 'big     long 123456\nlast    res 1').replace(/\./g, ':');
// decimal or hex: a name for each rule
const B1 = `CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
VAR
  long stk[20]
  long count, flags, ptr, total
  byte ch
PUB main | i, m
  cognew(turn, @stk)
  ptr := @total
  repeat
    i++
    count := count + 1
    flags := flags ^ $10
    flags |= i & 3
    m := |< 20
    long[ptr] := count * 2
    ch := "A" + (i & 7)
    if ch == "C"
      total++
PUB turn | k
  repeat
    k -= 3
DAT
        org 0
entry   add acc, #1
        xor bits, mask
        rdlong tmp, pp
        jmp #entry
mask    long $0F00_0000
acc     long 0
bits    long 0
pp      long 16
tmp     long 0
big     long $8000_0000
pat     long %1010_0101
`;
// each cog's own: two cogs in one method, two cogs running one PASM program
const PC1 = `CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
VAR
  long stkA[20], stkB[20]
  long total
PUB main | i
  cognew(count(1), @stkA)
  cognew(count(5), @stkB)
  cognew(@entry, 0)
  cognew(@entry, 0)
  repeat
    i++
    total := i
PUB count(by) | k
  k := 0
  repeat
    k += by
DAT
        org 0
entry   mov dira, mask
loop    add acc, #1
        xor outa, mask
        jmp #loop
mask    long $0001_0000
acc     long 0
`;
const PC2 = `CON _clkfreq = 20_000_000
VAR
  long stkA[40], stkB[40]
  long total
PUB go() | i
  cogspin(NEWCOG, count(1), @stkA)
  cogspin(NEWCOG, count(5), @stkB)
  coginit(NEWCOG, @entry, 0)
  coginit(NEWCOG, @entry, 0)
  repeat
    i++
    total := i
PRI count(by) | k
  repeat
    k += by
DAT
        org
entry   add acc, #1
        jmp #entry
acc     long 0
`;
module.exports = async function valuesChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.setViewportSize({ width: 1500, height: 1700 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.spin2vp2 && window.spin2values && window.editor && window.editor.buf);
  // what the editor has been given: { line (1-based): [[name, the value as read, dir, the text shown (in its base)]] }, the dimmed lines, the lamps
  const marks = () => pg.evaluate(() => { const m = editor.valueMarks; if (!m || !m.lines) return { none: true, note: m && m.note };
    const o = {}; for (const [l, a] of m.lines) o[l + 1] = a.map(k => k.dot ? ['.'] : [editor.buf.lines[l].slice(k.s, k.e), k.raw, k.dir, k.text]);
    return { o, dim: [...m.dim].map(x => x + 1), lamps: [...m.lamps].map(([l, a]) => [l + 1, a.map(k => [k.c, k.z])]), running: m.running }; });
  const open = (name, src) => pg.evaluate(async ([name, src]) => { await window.spin2project.openFile({ name }, new TextEncoder().encode(src), { asTop: true }); }, [name, src]);
  const stopAt = async line => { await pg.evaluate(l => editor.toggleBreakpoint(l - 1), line); await pg.waitForFunction(() => !document.getElementById('vp2-debug').hidden, null, { timeout: 20000 }); await pg.evaluate(() => spin2values.refresh()); await pg.waitForTimeout(350); };

  // ── the conditions by C and Z; which way a value went ──
  const cs = await pg.evaluate(() => { const c = spin2values.cond; return [c('if_z', 0, 1), c('if_z', 0, 0), c('IF_NC_AND_NZ', 0, 0), c('if_a', 1, 0), c('if_be', 0, 1), c('if_c_eq_z', 1, 1), c('if_z_ne_c', 1, 1), c('if_00', 0, 0), c('if_x1', 1, 0), c('if_not_11', 1, 1), c('if_same', 0, 0), c('_ret_', 0, 0), c('if_never', 1, 1), c('if_always', 0, 0), c('if_what', 0, 0)]; });
  check('Values: an IF_ condition is worked out from C and Z (P1 and P2 names; one it does not know is left alone)', JSON.stringify(cs) === JSON.stringify([true, false, true, false, true, true, false, true, false, false, true, true, false, true, null]), cs);
  const ws = await pg.evaluate(() => { const w = spin2values.way; return [w('5', '3'), w('3', '5'), w('-1', '0'), w('-2', '-3'), w('$0000000F', '$00000010'), w('$FFFFFFFF', '$00000000'), w('1, 2, 3', '1, 2, 2'), w('80,000,000', '80,000,001'), w('"ab"', '"ac"')]; });
  check('Values: up or down is by the numbers (signed decimals, hex, the first element of a list that differs)', JSON.stringify(ws) === JSON.stringify([-1, 1, 1, -1, 1, -1, -1, 1, 1]), ws);

  // ── the button is on the run's bar, not in the View menu; no run: the lines spread, a note, no values ──
  await open('values.spin', P1); await pg.waitForTimeout(200);
  const h0 = await pg.evaluate(() => editor.tops[5] - editor.tops[4]), px0 = await pg.evaluate(() => editor.fontSize);
  const where = await pg.evaluate(() => { const b = document.getElementById('values-btn'); return { bar: !!(b && b.closest('#ctl-row') && b.closest('#ctl-row').querySelector('#vp2-run') && b.closest('#ctl-row').querySelector('#vp2-restart')), view: !!document.querySelector('#tbm-view #values-btn'), text: b && b.textContent }; });
  check('Values: the button is in the control row with Pause / Run and Restart (v263-pre9; it was on the run\'s bar), and not in the View menu', where.bar && !where.view && where.text === 'Values', where);
  await pg.evaluate(() => spin2values.set(true)); await pg.waitForTimeout(400);
  const off = await pg.evaluate(() => ({ h: editor.tops[5] - editor.tops[4], on: spin2values.on, pressed: document.getElementById('values-btn').getAttribute('aria-pressed'), note: editor.valueMarks && editor.valueMarks.note, px: editor.fontSize, x: editor.layout(4).xs[8] }));
  await pg.evaluate(() => spin2values.set(false)); const x0 = await pg.evaluate(() => editor.layout(4).xs[8]);
  check('Values: on with NO RUN, the button is lit and the lines are NOT spread - there is nothing to show yet; nothing of the code changes', off.on && off.pressed === 'true' && off.h === h0 && off.px === px0 && off.x === x0 && !off.note, { h0, off });

  // ── the Virtual P1, running: the button turns it on ──
  await pg.evaluate(() => spin2vp2.simulate()); await pg.waitForFunction(() => spin2vp2.active); await pg.waitForTimeout(500);
  await pg.click('#values-btn'); await pg.waitForTimeout(900);
  const r1 = await marks(), o1 = r1.o || {};
  const nm = (l, n) => (o1[l] || []).find(k => k[0].toLowerCase() === n);
  check('Values, P1 running (the bar\'s button turned it on): a VAR, a local and a PASM register have their values over their names; one that counts up is green (dir 1), one that does not change gray (0); an instruction\'s label (entry, loop) has none; nothing is dimmed and no lamp is shown while it runs',
    !r1.none && r1.running && nm(6, 'count') && +nm(6, 'count')[1] > 0 && nm(6, 'count')[2] === 1 && nm(11, 'i') && nm(12, 't') && [0, 3].includes(3 * +nm(12, 'i')[1] - +nm(12, 't')[1]) && nm(18, 'acc') && (o1[27] || []).some(k => k[0] === '1000' && k[1] === '1000' && k[2] === 0)
    && !nm(17, 'entry') && !nm(8, 'entry') && !nm(25, 'loop') && r1.dim.length === 0 && r1.lamps.length === 0, r1);
  check('Values, P1: every special register is in 32-bit hex, a pin register being the one of the cog that runs the line - DIRA in the Spin line is cog 0\'s $00FF0000 and in the PASM line cog 1\'s $0F000000; OUTA over "outa[16..23]" is read as the whole register, $00A50000, and (v232) SHOWN AS THE FIELD\'S EIGHT BITS, %10100101 - as "dira[16..23]" is %11111111; PAR is 8 hex digits; and whatever else is on a line that works on a pin register is in 32-bit hex too (mask in "mov dira, mask" and in "xor outa, mask") and on its own line, written "$0F00_0000", it is hex as well',
    nm(9, 'dira') && nm(9, 'dira')[1] === '$00FF0000' && nm(17, 'dira') && nm(17, 'dira')[1] === '$0F000000' && nm(14, 'outa') && nm(14, 'outa')[1] === '$00A50000' && nm(14, 'outa')[3] === '%10100101' && nm(9, 'dira')[3] === '%11111111' && nm(24, 'par') && /^\$[0-9A-F]{8}$/.test(nm(24, 'par')[1]) && nm(17, 'mask')[3] === '$0F000000' && nm(20, 'mask')[3] === '$0F000000' && (o1[26] || []).some(k => k[0] === '$0F00_0000' && k[1] === '251658240' && k[3] === '$0F000000') && /^\$0[0F]000000$/.test(nm(20, 'outa')[1]), [o1[9], o1[11], o1[14], o1[17], o1[20], o1[24], o1[26]]);

  // ── stopped in the PASM cog: the flags on the code; a step: what it raised is green and stays green ──
  await stopAt(18);
  const s1 = await marks(); const z = s1.lamps.find(x => x[0] === 19), c = s1.lamps.find(x => x[0] === 22);
  const Z = z && z[1][0][1], C = c && c[1][0][0];
  check('Values, P1 stopped at a PASM breakpoint: C and Z lamps over WC and WZ show the cog\'s flags, and exactly the conditional lines those flags will skip are dimmed (IF_Z or IF_NZ, never both; IF_NC by C)',
    !s1.running && z && c && z[1][0][0] === null && c[1][0][1] === null && s1.dim.includes(20) === !Z && s1.dim.includes(21) === !!Z && s1.dim.includes(23) === !!C, s1);
  await pg.evaluate(() => document.getElementById('vp2-step').click()); await pg.waitForTimeout(300); await pg.evaluate(() => spin2values.refresh()); await pg.waitForTimeout(200);
  const acc0 = +s1.o[18].find(k => k[0] === 'acc')[1], accData = t => (t.o[28] || []).map(k => k[1] + ':' + k[2]).join();
  const stepped = async () => { const t = await marks(), all = Object.values(t.o).flat(); return { accs: all.filter(k => k[0] === 'acc'), others: all.filter(k => ['limit', 'odd', 'mask', 'shared', 'count', 'i', 't', 'dira', 'par', '1000', '$0F00_0000'].includes(k[0])) }; };
  const t1 = await stepped(); await pg.waitForTimeout(1300); const t2 = await stepped();          // (several more readings of the same moment)
  check('Values, P1: after a Step over "add acc, #1" every appearance of acc shows the new value in green and everything else is gray - and it stays so while the chip stands (the colours are of the last step, not of the last reading)',
    t1.accs.length >= 5 && t1.accs.every(k => +k[1] === acc0 + 1 && k[2] === 1) && t1.others.length >= 10 && t1.others.every(k => k[2] === 0) && JSON.stringify(t1) === JSON.stringify(t2), { acc0, t1, t2 });
  const drawn = await pg.evaluate(() => { const cv = document.querySelector('#editor canvas'), g = cv.getContext('2d'), d = g.getImageData(0, 0, cv.width, cv.height).data; let white = 0, green = 0, blue = 0; for (let i = 0; i < d.length; i += 4) { const r = d[i], gg = d[i + 1], b = d[i + 2]; if (r === 255 && gg === 255 && b === 255) white++; else if (r < 40 && gg > 120 && gg < 160 && b < 70) green++; else if (r > 85 && r < 100 && gg > 95 && gg < 110 && b > 108 && b < 122) blue++; } return { white, green, blue }; });
  check('Values: the editor draws them - white boxes with green digits (went up) and gray ones (no change) are on the canvas', drawn.white > 2000 && drawn.green > 30 && drawn.blue > 200, drawn);

  // ── off again by the button ──
  await pg.click('#values-btn'); await pg.waitForTimeout(100);
  const back = await pg.evaluate(() => ({ h: editor.tops[5] - editor.tops[4], m: editor.valueMarks, pressed: document.getElementById('values-btn').getAttribute('aria-pressed') }));
  check('Values: off - the lines close up and nothing is left', back.h === h0 && back.m === null && back.pressed === 'false', back);
  await pg.evaluate(() => { spin2vp2.stop(); editor.toggleBreakpoint(17); });

  // ── the Virtual P2 ──
  await open('values.spin2', P2); await pg.evaluate(() => spin2vp2.simulate()); await pg.waitForFunction(() => spin2vp2.active); await pg.waitForTimeout(700);
  await pg.evaluate(() => editor.ta.focus()); await pg.keyboard.press('Control+Shift+U'); await pg.waitForTimeout(700);
  const r2 = await marks(), o2 = r2.o || {}, n2 = (l, n) => (o2[l] || []).find(k => k[0].toLowerCase() === n);
  check('Values, P2 running (Ctrl+Shift+U turns it on): VAR, locals and PASM registers have values - count going up is green, t (t := -i) going down is red, limit gray; code labels none; DIRB is cog 1\'s in 32-bit hex',
    !r2.none && r2.running && n2(2, 'count') && +n2(2, 'count')[1] > 0 && n2(2, 'count')[2] === 1 && n2(7, 't') && [0, 1].includes(+n2(7, 'i')[1] + +n2(7, 't')[1]) && n2(7, 't')[2] === -1 && n2(14, 'acc') && (o2[22] || []).some(k => k[0] === '1000' && k[1] === '1000' && k[2] === 0) && !n2(13, 'entry') && !n2(20, 'loop') && n2(13, 'dirb') && n2(13, 'dirb')[1] === '$00000F00' && n2(13, 'mask')[3] === '$00000F00' && (o2[21] || []).some(k => k[0] === '$0000_0F00' && k[1] === '3840' && k[3] === '$00000F00'), r2);
  await stopAt(14);
  const s2 = await marks(); const z2 = s2.lamps.find(x => x[0] === 15), c2 = s2.lamps.find(x => x[0] === 18), Z2 = z2 && z2[1][0][1], C2 = c2 && c2[1][0][0];
  check('Values, P2 stopped at a PASM breakpoint: the lamps and the dimmed conditional lines follow cog 1\'s C and Z',
    !s2.running && z2 && c2 && s2.dim.includes(16) === !Z2 && s2.dim.includes(17) === !!Z2 && s2.dim.includes(19) === !!C2, s2);
  await pg.evaluate(() => { spin2values.set(false); spin2vp2.stop(); editor.toggleBreakpoint(13); }); await pg.waitForTimeout(200);
  // ── DAT lines of data: the values are over the ELEMENTS, not the symbol ──
  const dataOf = async (name, src) => { await open(name, src); await pg.evaluate(() => spin2vp2.simulate()); await pg.waitForFunction(() => spin2vp2.active); await pg.waitForTimeout(600);
    await pg.evaluate(() => spin2values.set(true)); await pg.waitForTimeout(800);
    const o = await pg.evaluate(() => { const m = editor.valueMarks, o = {}; for (const [l, a] of m.lines) o[l + 1] = a.map(k => [editor.buf.lines[l].slice(k.s, k.e), k.raw, k.dir, k.text]); return o; });
    await pg.evaluate(() => { spin2values.set(false); spin2vp2.stop(); }); await pg.waitForTimeout(200); return o; };
  const el = (o, l) => (o[l] || []).map(k => k[0]), tx = (o, l) => (o[l] || []).map(k => k[1]);
  const d1 = await dataOf('valdat.spin', D1);
  check('Values, P1, DAT data: each value is over its data element and none over the symbol - "mask long 1 << 16" has 65536 over "1 << 16"; a counter the cog adds to goes up (green) over its "0"; a list has one each (the middle one, added to, running on); an unlabelled line has them too; a repeat shows its elements; RES shows its registers',
    JSON.stringify(el(d1, 13)) === '["1 << 16"]' && tx(d1, 13)[0] === '65536' && JSON.stringify(el(d1, 14)) === '["0"]' && +tx(d1, 14)[0] > 1000 && d1[14][0][2] === 1
    && JSON.stringify(el(d1, 15)) === '["10","20","-3"]' && tx(d1, 15)[0] === '10' && +tx(d1, 15)[1] > 1000 && tx(d1, 15)[2] === '-3'
    && JSON.stringify(el(d1, 16)) === '["$FF","7[3]"]' && JSON.stringify(tx(d1, 16)) === '["255","7, 7, 7"]' && JSON.stringify(el(d1, 17)) === '["2"]' && el(d1, 18).length === 1, d1);
  check('Values, P1, DAT data in a block after the cog\'s: the HUB copy (the cog\'s registers hold a dead, shifted copy of it) - the counter Spin adds to goes up over its "0" and equals the value over its name in the Spin line; a string is shown as text; mixed sizes on one line each read right',
    +tx(d1, 20)[0] > 100 && d1[20][0][2] === 1 && Math.abs(+tx(d1, 20)[0] - +tx(d1, 7)[0]) < 50 && JSON.stringify(tx(d1, 21)) === '["\\"Hi!\\"","0"]'
    && JSON.stringify(el(d1, 22)) === '["1","2","word 300","long 70000"]' && JSON.stringify(tx(d1, 22)) === '["1","2","300","70000"]' && JSON.stringify(tx(d1, 23)) === '["1000","2000"]', d1);
  const d2 = await dataOf('valdat.spin2', D2);
  check('Values, P2, DAT data: the same - over the elements, the cog\'s registers for its own block, hub for the block after it',
    JSON.stringify(el(d2, 11)) === '["1 << 16"]' && tx(d2, 11)[0] === '65536' && +tx(d2, 12)[0] > 1000 && d2[12][0][2] === 1 && JSON.stringify(el(d2, 13)) === '["10","20","-3"]' && +tx(d2, 13)[1] > 1000 && tx(d2, 13)[2] === '-3'
    && JSON.stringify(tx(d2, 14)) === '["255","7, 7, 7"]' && +tx(d2, 17)[0] > 100 && Math.abs(+tx(d2, 17)[0] - +tx(d2, 5)[0]) < 500 && JSON.stringify(tx(d2, 18)) === '["\\"Hi!\\"","0"]' && JSON.stringify(tx(d2, 19)) === '["1","2","300","70000"]' && JSON.stringify(tx(d2, 20)) === '["1000","2000"]', d2);
  // ── local labels ──
  const l2 = await dataOf('valloc.spin2', L2), l1 = await dataOf('valloc.spin', L1);
  const loc = (o, base, dot) => JSON.stringify(el(o, base)) === JSON.stringify([dot + 'x']) && tx(o, base)[0] === '-399' && JSON.stringify(el(o, base + 1)) === JSON.stringify([dot + 'y']) && +tx(o, base + 1)[0] < -1000 && o[base + 1][0][2] === -1
    && JSON.stringify(el(o, base + 2)) === JSON.stringify([dot + 'x', dot + 'lim']) && JSON.stringify(tx(o, base + 2)) === '["-399","100"]' && JSON.stringify(el(o, base + 3)) === JSON.stringify([dot + 'z'])
    && !o[base + 4] && tx(o, base + 5)[0] === '-399' && tx(o, base + 6)[0] === tx(o, base + 1)[0].replace(/\d$/, tx(o, base + 6)[0].slice(-1)) && JSON.stringify(tx(o, base + 9)) === '["5"]' && JSON.stringify(el(o, base + 9)) === JSON.stringify([dot + 'x']);
  check('Values: a local label has its value over it where an instruction names it (P2 ".y", P1 ":y") - read from its data line in the same stretch between two ordinary labels, so the second ".x" (5) is not the first (-399); one that is counted down is red; a local label of an instruction (.pixel) has none',
    loc(l2, 7, '.') && loc(l1, 9, ':'), { l2, l1 });
  // ── RES: all its registers; the hover of a local label ──
  const resOf = async (name, src, dot, base) => { await open(name, src); await pg.evaluate(() => spin2vp2.simulate()); await pg.waitForFunction(() => spin2vp2.active); await pg.waitForTimeout(600);
    await pg.evaluate(() => spin2values.set(true)); await pg.waitForTimeout(800);
    const o = await pg.evaluate(() => { const m = editor.valueMarks, o = {}; for (const [l, a] of m.lines) o[l + 1] = a.map(k => [editor.buf.lines[l].slice(k.s, k.e), k.raw, k.dir, !!k.wide, k.text]); return o; });
    const hov = await pg.evaluate(async ([dot, base]) => { const ask = async (w, l) => { const line = editor.buf.lines[l], col = line.indexOf(w), tok = editor.lex[l].tokens.find(t => t.s === col); return editor.debugValue(l, w, { ch: col, s: col, e: col + w.length, kind: tok && tok.k, instr: editor.lex[l].tokens.some(t => t.k === 'pasmInstr') }); };
      return { y: await ask(dot + 'y', base + 4), px: await ask(dot + 'px', base), pxOwn: await ask(dot + 'px', base + 8), loop: await ask(dot + 'loop', base + 5) }; }, [dot, base]);
    await pg.evaluate(() => { spin2values.set(false); spin2vp2.stop(); }); await pg.waitForTimeout(200); return { o, hov }; };
  const r2x = await resOf('valres.spin2', R2, '.', 6), r1x = await resOf('valres.spin', R1, ':', 8);
  const resOk = (x, L, dot) => { const px = (x.o[L + 8] || [])[0], py = (x.o[L + 9] || [])[0], bf = (x.o[L + 10] || [])[0]; if (!px || !py || !bf) return false;
    const a = px[1].split(', '), b = py[1].split(', ');
    return px[0] === '16' && px[3] && a.length === 16 && a[3] === '33' && b.length === 16 && bf[1] === '0, 9' && (x.o[L] || [])[0][0] === dot + 'px' && (x.o[L] || [])[0][1] === a[0]; };
  check('Values, RES: "res 16" shows ALL 16 of its registers (not cut short), over the 16 - a local one and an ordinary one, on a P2 (whose RES has no place in the image: it follows the last thing above that has) and a P1; what the program moved into .px+3 (33) and buf+1 (9) is there',
    resOk(r2x, 7, '.') && r2x.o[16][0][1].split(', ')[0] === '123456' && resOk(r1x, 9, ':'), { p2: [r2x.o[7], r2x.o[15], r2x.o[16], r2x.o[17]], p1: [r1x.o[9], r1x.o[17], r1x.o[18], r1x.o[19]] });
  const hovOk = (h, dot) => h.y && new RegExp('^\\' + dot + 'y = -\\d+$').test(h.y.title) && /^\$FF/.test(h.y.detail[0]) && /local label/.test(h.y.detail[1]) && /^cog 1 register \$00[67]$/.test(h.y.detail[2]) && /^hub copy at \$[0-9A-F]+: -240 /.test(h.y.detail[3]) && /cog 1/.test(h.y.note)
    && h.px && new RegExp('^\\' + dot + 'px\\[0\\.\\.15\\] = ').test(h.px.title) && h.px.title.split(', ').length === 16 && /registers \$00[89]\.\.\$01[78]/.test(h.px.detail[2]) && /no hub copy/.test(h.px.detail[3]) && h.pxOwn && h.pxOwn.title === h.px.title && h.loop === null;
  check('the hover of a LOCAL LABEL (the chips\' own hovers did not know them): ".y" over an instruction gives its value, its hex, the cog\'s register and the hub copy, like an ordinary label; ".px" (res 16) gives all 16 with their registers; the label of an instruction (.loop) gives nothing - P2 and P1 (":y")',
    hovOk(r2x.hov, '.') && hovOk(r1x.hov, ':'), { p2: r2x.hov, p1: r1x.hov });
  // ── the HDMI spiral (tests/bench): a RES the chip's own lookup has no value for, named by an instruction ──
  { const fs = require('fs'), src = fs.readFileSync(path.join(__dirname, 'bench', 'HDMI_Spiral_Demo_800x480.spin2'), 'utf8'), L = src.split(/\r?\n/).findIndex(t => /_ret_\s+xcont\s+m_bv,hsync0/.test(t));
    await open('HDMI_Spiral_Demo_800x480.spin2', src); await pg.evaluate(() => spin2vp2.simulate()); await pg.waitForFunction(() => spin2vp2.active); await pg.waitForTimeout(700);
    await pg.evaluate(l => { editor.scroller.scrollTop = editor.tops[Math.max(0, l - 12)]; spin2values.set(true); }, L); await pg.waitForTimeout(900);
    const h = await pg.evaluate(async l => { const m = editor.valueMarks, at = n => ((m.lines.get(n) || []).map(k => [editor.buf.lines[n].slice(k.s, k.e), k.raw, k.text]));
      const res = editor.buf.lines.findIndex(t => /^hsync0\s+res\b/i.test(t)), col = editor.buf.lines[l].indexOf('hsync0');
      const hov = await editor.debugValue(l, 'hsync0', { ch: col, s: col, e: col + 6, kind: 'datRef_long', instr: true });
      // the P2's own lookup, asked directly (not through values.js's reading of the data line): it must find the cog that holds the label
      const snap = await spin2vp2.values.peek(); snap.sel = -1; const own = DebugView.liveLookup(snap, { source: () => editor.buf.lines.join('\n'), lineMap: spin2build.last.lineMap }, 'HDMI_Spiral_Demo_800x480.spin2', l + 1, col, 'hsync0', 'datRef_long', true);
      return { line: at(l), own: at(res), hov: hov && { title: hov.title, detail: hov.detail }, lookup: own && own.title, note: own && own.note }; }, L);
    await pg.evaluate(() => { spin2values.set(false); spin2vp2.stop(); }); await pg.waitForTimeout(200);
    const v = (h.line.find(k => k[0] === 'hsync0') || [])[1];
    check('Values, the HDMI spiral: "_ret_ xcont m_bv,hsync0" has a value over hsync0 as well as m_bv (Chip: "Line 64 should show the hsync0 value") - the one over "hsync0 res 1" itself - and its hover gives the value and the cog\'s register, with no "hub copy" (a RES has none); and the P2\'s own lookup finds it now - it asked cog 0 (which draws) for a register of cog 1\'s (the video driver), the first of two cogs running PASM from the one file',
      L > 0 && h.line.length === 2 && /^-?\d+$/.test(v || '') && h.own.length === 1 && h.own[0][1] === v && h.hov && h.hov.title === 'hsync0 = ' + v && h.hov.detail.some(d => /(?:in cog|cog 1) register \$0[0-9A-F]{2}$/.test(d || '')) && !h.hov.detail.some(d => /hub copy/.test(d || '')) && h.lookup === 'hsync0 = ' + v, h); }
  // ── decimal or hex, one base for a name; the address after @; an array's length; a click flips it ──
  { await open('valbase.spin', B1); await pg.evaluate(() => spin2vp2.simulate()); await pg.waitForFunction(() => spin2vp2.active); await pg.waitForTimeout(600);
    await pg.evaluate(() => spin2values.set(true)); await pg.waitForTimeout(900);
    const dump = () => pg.evaluate(() => { const m = editor.valueMarks, o = {}; for (const [l, a] of m.lines) o[l + 1] = a.map(k => [editor.buf.lines[l].slice(k.s, k.e), k.text, k.base, k.raw]); return o; });
    const b0 = await dump(); await pg.evaluate(() => { editor.scroller.scrollTop = 1e6; }); await pg.waitForTimeout(600); const b = Object.assign({}, await dump(), b0); await pg.evaluate(() => { editor.scroller.scrollTop = 0; }); await pg.waitForTimeout(600);
    const g = (l, n, k = 0) => (b[l] || []).filter(x => x[0] === n)[k] || [];
    const every = (n, re, base) => { const all = Object.values(b).flat().filter(x => x[0] === n && x[1][0] !== '@'); return all.length > 1 && all.every(x => re.test(x[1]) && x[2] === base); };
    check('Values, decimal or hex - ONE base for a name wherever it stands: a counter (i++, count := count + 1) is decimal though it is also masked once or twice; flags (|=, ^) is 8-digit hex; a pointer (long[ptr], RDLONG\'s second operand) is hex at an address\'s width; a byte compared with "C" shows as a character; m, with nothing said of it, holding one high bit, is hex by its look, and k, counting down from 0, stays decimal',
      every('i', /^\d+$/, 'dec') && every('count', /^\d+$/, 'dec') && every('flags', /^\$[0-9A-F]{8}$/, 'hex') && every('ptr', /^\$[0-9A-F]{4}$/, 'ptr') && every('ch', /^"[A-H]"$/, 'chr') && every('m', /^\$00100000$/, 'hex') && every('k', /^-?\d+$/, 'dec') && g(28, 'pp')[1] === '$0010' && g(27, 'bits')[2] === 'hex' && g(26, 'acc')[2] === 'dec', b);
    check('Values: a DAT value is shown as it is written - "$0F00_0000" hex, "%1010_0101" binary, "$8000_0000" hex - and its name the same way where an instruction uses it; a name after @ shows its ADDRESS ("@stk", "@total"), not what it holds; an array says how long it is and, holding stack words like $FFF9FFFF, is hex by its look',
      g(30, '$0F00_0000')[1] === '$0F000000' && g(36, '%1010_0101')[1] === '%10100101' && g(35, '$8000_0000')[1] === '$80000000' && g(27, 'mask')[1] === '$0F000000' && /^@\$[0-9A-F]{4}$/.test(g(9, 'stk')[1]) && /^@\$[0-9A-F]{4}$/.test(g(10, 'total')[1]) && g(10, 'total')[1].slice(1) === g(10, 'ptr')[1]
      && /^\[20\] \$FFFFFFFF, \$FFF9FFFF, /.test(g(5, 'stk')[1]), [b[5], b[9], b[10], b[27], b[30], b[35], b[36]]);
    // a click on count's box: hex for count everywhere, and back; nothing else changes; the caret does not move
    const click = async name => { const pt = await pg.evaluate(name => { const q = editor._valRects.find(q => q.k.key === name), r = editor.scroller.getBoundingClientRect(); return q && { x: r.left + q.x + q.w / 2, y: r.top + q.y + q.h / 2 }; }, name); await pg.mouse.click(pt.x, pt.y); await pg.waitForTimeout(500); };
    const caret0 = await pg.evaluate(() => JSON.stringify(editor.sel.head));
    await click('count'); const c1 = await dump(), cur = await pg.evaluate(() => { const r = editor._valRects.find(q => q.k.key === 'count'), b = editor.scroller.getBoundingClientRect(); editor.scroller.dispatchEvent(new MouseEvent('mousemove', { clientX: b.left + r.x + 3, clientY: b.top + r.y + 3, bubbles: true })); return editor.scroller.style.cursor; });
    await click('count'); const c2 = await dump(), caret1 = await pg.evaluate(() => JSON.stringify(editor.sel.head));
    const all = (o, n) => Object.values(o).flat().filter(x => x[0] === n);
    check('Values: a click on a value\'s box flips that NAME between decimal and hex wherever it stands (the pointer shows it can be clicked), a second click flips it back, the other names keep theirs, and the caret stays where it was',
      all(c1, 'count').length >= 3 && all(c1, 'count').every(x => /^\$[0-9A-F]{8}$/.test(x[1]) && x[2] === 'hex') && all(c1, 'i').every(x => x[2] === 'dec') && cur === 'pointer' && all(c2, 'count').every(x => /^\d+$/.test(x[1]) && x[2] === 'dec') && caret0 === caret1, { c1: all(c1, 'count'), c2: all(c2, 'count'), cur, caret0, caret1 });
    const fm = await pg.evaluate(() => { const f = spin2values.inBase, L = spin2values.looksHex; return [f('-1', 'hex', 4), f('-1', 'hex', 1), f('300', 'hex', 2), f('5, -6, …', 'hex', 4), f('"Hi!"', 'hex', 1), f('65', 'chr', 1), f('7', 'chr', 1), f('$FFFFFFFB', 'dec', 4), f('200', 'dec', 1), f('1024', 'ptr', 4), f('200', 'bin', 1), f('70000', 'bin', 4), L(-393217), L(-5), L(1 << 20), L(0x00FF0000), L(80000000), L(1000), L(1 << 12)]; });
    check('Values: a value in a base - hex at its size\'s width, a list with its "...", text left alone, a character only while printable, a pointer at four digits, binary to 16 bits and hex over; and what "looks hex": a big negative, one bit or a solid run from bit 16 up - not -5, not 80,000,000, not 1000',
      JSON.stringify(fm) === JSON.stringify(['$FFFFFFFF', '$FF', '$012C', '$00000005, $FFFFFFFA, …', '"Hi!"', '"A"', '7', '-5', '200', '$0400', '%11001000', '$00011170', true, false, true, true, false, false, false]), fm);
    await pg.evaluate(() => { spin2values.set(false); spin2vp2.stop(); }); await pg.waitForTimeout(200); }
  // ── the lines spread only for a file of the program that runs (Chip, 29 Nov 23:49) ──
  { const A = 'CON\n  _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\nVAR\n  long n\nPUB main\n  repeat\n    n++\n', B = 'PUB other | q\n  q := 1\n  repeat\n    q++\n';
    await pg.evaluate(async src => { await spin2project.openFile({ name: 'vsother.spin' }, new TextEncoder().encode(src), {}); }, B);   // (open before the run: a tab opened during a run makes the run "not of the code in the tabs")
    await open('vsrun.spin', A); const h0 = await pg.evaluate(() => editor.tops[5] - editor.tops[4]);
    await pg.evaluate(() => spin2values.set(true)); await pg.waitForTimeout(400); const idle = await pg.evaluate(() => editor.tops[5] - editor.tops[4]);
    await pg.evaluate(() => spin2vp2.simulate()); await pg.waitForFunction(() => spin2vp2.active); await pg.waitForFunction(() => editor.valuesMode, null, { timeout: 4000 }).catch(() => {});
    const h = () => pg.evaluate(() => ({ h: editor.tops[3] - editor.tops[2], spread: editor.valuesMode, marks: !!(editor.valueMarks && editor.valueMarks.lines && editor.valueMarks.lines.size), file: spin2project.activeName(), lit: document.getElementById('values-btn').getAttribute('aria-pressed') }));
    await pg.waitForTimeout(500); const run = await h(), hr = await pg.evaluate(() => editor.tops[5] - editor.tops[4]);
    await pg.evaluate(() => spin2project.activate(spin2project.byName('vsother.spin'))); await pg.waitForTimeout(700); const other = await h();
    await pg.evaluate(() => spin2project.activate(spin2project.byName('vsrun.spin'))); await pg.waitForTimeout(700); const back = await h();
    // a NEW source file opened while it runs becomes the top: the run is still the first program's, and that file's values go on
    await pg.evaluate(async src => { await spin2project.openFile({ name: 'vsnew.spin' }, new TextEncoder().encode(src), {}); }, B.replace('other', 'fresh')); await pg.waitForTimeout(700);
    const fresh = await h(), topNow = await pg.evaluate(() => spin2project.top && spin2project.top.name);
    await pg.evaluate(() => spin2project.activate(spin2project.byName('vsrun.spin'))); await pg.waitForTimeout(700); const again = await h();
    const hov = await pg.evaluate(async () => { const snap = await spin2vp2.values.peek(); const r = snap && spin2vp2.values.lookup(snap, 7, 'n', 4); return r && r.title; });
    await pg.evaluate(() => { editor.buf.replace({ line: 7, ch: 7 }, { line: 7, ch: 7 }, ' ', null); }); await pg.waitForTimeout(700); const edited = await h();
    check('Values: a NEW source file opened while the program runs becomes the top - it keeps its ordinary lines, and back in the running program\'s file the values (and the hover) go on, for the run is still of that file as it stands; once that file is EDITED the run is no longer of it and the lines close',
      topNow === 'vsnew.spin' && fresh.file === 'vsnew.spin' && !fresh.spread && again.file === 'vsrun.spin' && again.spread && again.marks && /^n = \d+/.test(hov || '') && !edited.spread, { topNow, fresh, again, hov, edited });
    await pg.evaluate(() => spin2vp2.stop()); await pg.waitForTimeout(700); const stopped = await h();
    check('Values: the lines spread (about 1.75 times) only where there are values to show - not before the run starts; spread in the running program\'s file once it runs; a file that is NOT of that program, chosen meanwhile, keeps its ordinary lines and has no boxes (the button stays lit); back in the program\'s file they spread again; the run stopped, they close',
      idle === h0 && run.spread && run.marks && hr > h0 * 1.6 && hr < h0 * 1.9 && other.file === 'vsother.spin' && !other.spread && !other.marks && other.lit === 'true' && back.file === 'vsrun.spin' && back.spread && back.marks && !stopped.spread && stopped.lit === 'true', { h0, idle, hr, run, other, back, stopped });
    await pg.evaluate(() => spin2values.set(false)); }
  // ── each cog's own values wear the cog's number; the chips by the button turn a cog's off (Chip, 30 Nov 02:04) ──
  for (const [chip, name, src, kl, al, tl] of [['P1', 'valcogs.spin', PC1, 18, 22, 14], ['P2', 'valcogs.spin2', PC2, 15, 18, 12]]) {
    await open(name, src); await pg.evaluate(() => spin2vp2.simulate()); await pg.waitForFunction(() => spin2vp2.active, null, { timeout: 15000 }); await pg.waitForTimeout(900);
    await pg.evaluate(() => spin2values.set(true)); await pg.waitForFunction(() => editor.valuesMode, null, { timeout: 5000 }).catch(() => {});
    const dump = async () => { const o = {}; const n = await pg.evaluate(() => Math.ceil(editor.scroller.scrollHeight / Math.max(60, editor.scroller.clientHeight - 60))); for (let q = 0; q < n; q++) { await pg.evaluate(q => { editor.scroller.scrollTop = q * Math.max(60, editor.scroller.clientHeight - 60); }, q); await pg.waitForTimeout(700);
        Object.assign(o, await pg.evaluate(() => { const m = editor.valueMarks, o = {}; if (m && m.lines) for (const [l, a] of m.lines) o[l + 1] = a.map(k => [editor.buf.lines[l].slice(k.s, k.e), k.parts ? k.parts.map(p => [p.cog, p.text]) : k.text]); return o; })); } await pg.evaluate(() => { editor.scroller.scrollTop = 0; }); return o; };
    const d1 = await dump(), g = (o, l, n) => ((o[l] || []).find(x => x[0] === n) || [])[1];
    const chipsOf = () => pg.evaluate(() => { const e = document.getElementById('values-cogs'); return { shown: !e.hidden && e.offsetWidth > 0, cogs: [...e.querySelectorAll('.val-cog')].map(c => [+c.dataset.cog, c.classList.contains('off'), getComputedStyle(c).backgroundColor]) }; });
    const c1 = await chipsOf();
    await pg.evaluate(() => { editor.scroller.scrollTop = 0; }); await pg.waitForTimeout(700); const cTop = await chipsOf(); await pg.evaluate(() => { editor.scroller.scrollTop = 1e6; }); await pg.waitForTimeout(700); const cEnd = await chipsOf(); await pg.evaluate(() => { editor.scroller.scrollTop = 0; });
    check(`Values, Virtual ${chip}: the chips do not come and go with scrolling - the same five at the top of the file and at its end`, JSON.stringify(cTop.cogs.map(x => x[0])) === '[0,1,2,3,4]' && JSON.stringify(cEnd.cogs.map(x => x[0])) === '[0,1,2,3,4]', { cTop, cEnd });
    const k = g(d1, kl, 'k'), by = g(d1, kl, 'by'), acc = g(d1, al, 'acc'), i0 = g(d1, tl, 'i'), tot = g(d1, tl, 'total');
    check(`Values, Virtual ${chip} - each cog's own: two cogs run count() and two run the PASM program, so k and by show BOTH cogs' values, each after its cog's number (cogs 1 and 2: by = 1 and 5, k two different counts), acc shows cogs 3 and 4's registers, main's local i wears cog 0's number - and total, a VAR in hub, has no number; the chips by the button list cogs 0..4, each in its own colour`,
      Array.isArray(k) && k.length === 2 && k[0][0] === 1 && k[1][0] === 2 && k[0][1] !== k[1][1] && JSON.stringify(by) === JSON.stringify([[1, '1'], [2, '5']]) && Array.isArray(acc) && acc.length === 2 && acc[0][0] === 3 && acc[1][0] === 4 && Array.isArray(i0) && i0.length === 1 && i0[0][0] === 0 && typeof tot === 'string' && /^\d+$/.test(tot)
      && c1.shown && JSON.stringify(c1.cogs.map(x => x[0])) === '[0,1,2,3,4]' && c1.cogs.every(x => !x[1]) && new Set(c1.cogs.map(x => x[2])).size === 5, { k, by, acc, i0, tot, c1 });
    // cog 2's chip: its values go (cog 1's stay); cog 3's too: acc is cog 4's alone; back again
    await pg.click('#values-cogs .val-cog[data-cog="2"]'); await pg.click('#values-cogs .val-cog[data-cog="3"]'); await pg.waitForTimeout(600);
    const d2 = await dump(), c2 = await chipsOf();
    await pg.click('#values-cogs .val-cog[data-cog="2"]'); await pg.click('#values-cogs .val-cog[data-cog="3"]'); await pg.waitForTimeout(600);
    const d3 = await dump(), c3 = await chipsOf();
    check(`Values, Virtual ${chip} - the cogs' chips: a click on cog 2's and on cog 3's takes those cogs' values off the code (k and by are cog 1's alone, acc cog 4's alone; total and cog 0's i as they were) and the chips stay there, struck out; a click on each again brings them back`,
      (g(d2, kl, 'k') || []).length === 1 && g(d2, kl, 'k')[0][0] === 1 && JSON.stringify(g(d2, kl, 'by')) === JSON.stringify([[1, '1']]) && (g(d2, al, 'acc') || []).length === 1 && g(d2, al, 'acc')[0][0] === 4 && (g(d2, tl, 'i') || [])[0][0] === 0 && typeof g(d2, tl, 'total') === 'string'
      && JSON.stringify(c2.cogs.map(x => [x[0], x[1]])) === '[[0,false],[1,false],[2,true],[3,true],[4,false]]' && (g(d3, kl, 'k') || []).length === 2 && (g(d3, al, 'acc') || []).length === 2 && c3.cogs.every(x => !x[1]), { d2k: g(d2, kl, 'k'), d2acc: g(d2, al, 'acc'), c2, d3k: g(d3, kl, 'k') });
    await pg.evaluate(() => { spin2values.set(false); spin2vp2.stop(); }); await pg.waitForTimeout(300);
    const cOff = await chipsOf();
    check(`Values, Virtual ${chip}: Values off, the chips go`, !cOff.shown && cOff.cogs.length === 0, cOff);
  }
  check('Values: no page errors', errs.length === 0, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1300, height: 1500 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 2500))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
