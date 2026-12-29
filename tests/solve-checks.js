// (v259-pre4) SOLVE: AN EXPRESSION ONE OPERATION AT A TIME, ON THE RUNNING CHIP. rogloh, 21 Dec 2026: "you might be able to have the
// intermediate results printed on screen for each nesting level"; Chip: "a special step button that steps through solver steps
// ... we could progressively show what each solver step resolves, converting to constants along the way".
// src/solve.js in both simulators' threads (from the compilers' expression maps: tools/pnut-web/patches.js, tools/openspin-web/
// exprmap.patch), src/solveview.js the working line, src/editor.js _drawSolve. The numbers below were worked out by hand.
// Called from run.js; also alone: node tests/solve-checks.js
const path = require('path');
const S2 = `CON _clkfreq = 200_000_000
OBJ m : "solve_m"
VAR long x, buf[8]
PUB go() | a, b, c, p, i
  a := 7
  b := 3
  c := 20
  buf[2] := 1234
  p := @buf[2]
  x := (a + b * 4) << 2 - ((c - a) / b + long[p]) // 100
  if a * 2 > b++ and buf[i+2] <> c*2
    x := m.mix(a+1, -b) + buf[i | 2] * (2 + 3) ' a (comment)
  repeat i from a-6 to c-18
    x += i*2
  case a + b
    1+2 : x := 1
    b+7, 5 : x := b*2
  x := a*b*1_000_000 + x
  repeat
`, M2 = `PUB mix(q, r) : z
  z := q * r + 1
`;
const S1 = S2.replace('CON _clkfreq = 200_000_000', 'CON _clkmode = xtal1 + pll16x, _xinfreq = 5_000_000').replace('PUB go()', 'PUB go').replace("  p := @buf[2]", "  p := @buf + 8");
const LINE10 = ['x := (7 + [3 * 4]) << 2 - ((c - a) / b + long[p]) // 100', 'x := ([7 + 12]) << 2 - ((c - a) / b + long[p]) // 100', 'x := [19 << 2] - ((c - a) / b + long[p]) // 100', 'x := 76 - (([20 - 7]) / b + long[p]) // 100',
  'x := 76 - ([13 / 3] + long[p]) // 100', 'x := 76 - (4 + [long[$P]]) // 100', 'x := 76 - ([4 + 1234]) // 100', 'x := 76 - [1238 // 100]', 'x := [76 - 38]', 'x := 38'];
module.exports = async function solveChecks(ctx, DIST, check) {
  // the compilers: what they build is not changed by the map (a program compiled with it is the one the listing shows), and every piece fits its text
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.setViewportSize({ width: 1400, height: 860 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2project && window.spin2build);
  await pg.evaluate(() => { window.__noPit = true; const f = document.getElementById('vp2-fly'); if (f.checked) f.click(); });
  // what the editor shows: the line, and the working line with the operation to come in [ ]
  const look = () => pg.evaluate(() => { const v = editor.solveView(), d = spin2vp2.state && spin2vp2.state.debug; const L = editor.debugLine; let s = null;
    if (v) { s = ''; let open = false; for (const p of v.pieces) { if (p.kind === 'raw') { for (let c = p.c0; c < p.c1; c++) { if (v.box && c === v.box.c0) { s += '['; open = true; } if (open && c === v.box.c1) { s += ']'; open = false; } s += v.text[c]; } } else { if (v.box && p.c0 === v.box.c0) { s += '['; open = true; } if (open && p.c0 >= v.box.c1) { s += ']'; open = false; } s += p.text; } if (open && p.c1 === v.box.c1) { s += ']'; open = false; } } }
    return { file: spin2project.active && spin2project.active.name, line: L == null ? null : L + 1, says: s, next: v && v.next, seq: spin2vp2.state && spin2vp2.state.seconds, status: (document.getElementById('bp-status').textContent + ' | ' + document.getElementById('vp2-state').textContent), text: editor.buf.lines[L] }; });
  const press = async (id = 'vp2-solve') => { await pg.evaluate(id => { window.__was = spin2vp2.debug; document.getElementById(id).click(); }, id);      // (v260-pre29: a new stop, not a new title - the title keeps the program's name)
    for (let i = 0; i < 80; i++) { await pg.waitForTimeout(25); if (await pg.evaluate(() => !!spin2vp2.debug && spin2vp2.debug !== window.__was && !spin2vp2.state.running)) { await pg.waitForTimeout(30); return look(); } } return look(); };
  for (const chip of ['p2', 'p1']) {
    const ext = chip === 'p2' ? '.spin2' : '.spin', top = 'solve_t' + ext, name = chip === 'p2' ? 'the Virtual P2' : 'the Virtual P1';
    await pg.evaluate(async ([top, src, mod, child]) => { await spin2vp2.stop(); PropellerBench.open(mod, child, { replace: true }); PropellerBench.open(top, src, { top: true, replace: true });
      for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); await spin2vp2.simulate({ step: true }); }, [top, chip === 'p2' ? S2 : S1, 'solve_m' + ext, M2]);
    await pg.waitForFunction(() => window.editor && editor.debugLine != null, null, { timeout: 20000 }).catch(() => {}); await pg.waitForTimeout(300);
    const before = await pg.evaluate(() => editor.buf.lines.join('\n'));
    const lines = [await look()]; for (let i = 0; i < 12 && lines[lines.length - 1].line < 10; i++) lines.push(await press());
    check(`${name}: Solve on lines with no operation goes line by line, nothing over them (a := 7 ... buf[2] := 1234)`, [5, 6, 7, 8].every(l => lines.some(x => x.line === l && x.says === null)), lines.map(x => x.line + ' ' + x.says));
    const ten = [lines[lines.length - 1]]; for (let i = 0; i < 9; i++) ten.push(await press());
    const got = ten.map(x => (x.says || '').trim().replace(/long\[\$[0-9A-F]+\]/, 'long[$P]'));
    check(`${name}: x := (a + b * 4) << 2 - ((c - a) / b + long[p]) // 100 worked through in nine presses, each part its value in its place, the next operation with its operands as numbers`, got.join('\n') === LINE10.join('\n') && ten.every(x => x.line === 10), got);
    check(`${name}: the status line says what comes next`, /next: 3 \* 4/.test(ten[0].status) && !/next:/.test(ten[9].status), [ten[0].status, ten[9].status]);
    const eleven = []; for (let i = 0; i < 9; i++) eleven.push(await press());
    check(`${name}: IF: comparisons and logic as TRUE / FALSE, b++ boxed, then as it was read, an array's index and then its element`, eleven.every(x => x.line === 11) && eleven[0].next === '7 * 2' && eleven[1].next === 'b++' && eleven[2].next === '14 > 3' && eleven[4].next === 'buf[2]' && eleven[6].next === '1234 <> 40' && eleven[7].next === 'TRUE and TRUE' && /if TRUE$/.test(eleven[8].says), eleven.map(x => x.line + ' ' + x.says));
    // into a method from the middle of a line and back
    const tw = []; for (let i = 0; i < 3; i++) tw.push(await press());
    const into = await press('vp2-step'), in1 = [await press(), await press(), await press()], back = await press();
    check(`${name}: a method called is one operation, its arguments worked out first; Step goes into it, Solve works its line there and, after its last operation, is back in the caller's line as it was, the call's value in it`,
      tw[2].next === 'm.mix(8, -4)' && into.line === 2 && into.file === 'solve_m' + ext && into.says === null && in1[0].next === '8 * -4' && in1[1].next === '-32 + 1' && /z := -31$/.test(in1[2].says) && back.file === top && back.line === 12 && /^\s*x := -31 \+ buf\[\[0 \| 2\]\] \* \(2 \+ 3\)$/.test(back.says),
      { tw: tw.map(x => x.says), into, in1: in1.map(x => x.says), back });
    let w = back, n = 0; const twelve = []; while (n++ < 14 && !(w.line === 13)) { w = await press(); twelve.push(w); }
    check(`${name}: on it goes from there: -31 + 1234 * 5 = 6139 (parentheses gone with their value; the comment after the line is left out)`, twelve.some(x => x.line === 12 && x.next === '-31 + 6170') && twelve.some(x => /x := 6139$/.test(x.says || '')), twelve.map(x => x.line + ' ' + x.says));
    const rest = [w]; for (let i = 0; i < 60 && !(w.line === 18 && w.says && !w.next); i++) { w = await press(); rest.push(w); if (w.line >= 19) break; }
    const R = rest.map(x => x.line + ' ' + (x.says || '').trim());
    check(`${name}: REPEAT's from and to on its own line, CASE's arms on theirs`, R.includes('13 repeat i from 1 to 2') && R.some(t => /^15 case 11$/.test(t)) && R.some(t => /^17 \[?4\+7\]?, 5 : x := b\*2$/.test(t)) && R.some(t => /^17 .*x := 8$/.test(t)), R);
    check(`${name}: a value wider than its text (28000000 for a*b*1_000_000) and the last result`, R.some(t => /^18 x := \[28000000 \+ 8\]$/.test(t)) && R.some(t => /^18 x := 28000008$/.test(t)), R.slice(-5));
    // the program's own result: every operation was done once, by the running chip
    const x = await pg.evaluate(async () => { document.getElementById('vp2-over').click(); await new Promise(r => setTimeout(r, 500)); const val = async n => { const r = await editor.debugValue(17, n, { e: 0, kind: '', rest: '' }); return r && (/ = (-?\d+)/.exec(r.title) || [])[1]; }; return { t: await val('x'), b: await val('b'), line: editor.debugLine + 1, v: editor.solveView(), text: editor.buf.lines.join('\n') }; });
    check(`${name}: the program went on as it does without Solve: x is 28000008, b++ was done once (4); the text is as it was; past the line nothing is left over it`, x.t === '28000008' && x.b === '4' && !x.v && x.text === before, { x: x.t, b: x.b, v: !!x.v, same: x.text === before });
  }
  // a REPEAT whose lines go round, Pause / Continue, an edit: the working line goes
  const g = await pg.evaluate(async () => { const P = PropellerBench; await spin2vp2.stop(); P.open('solve_t2.spin2', 'CON _clkfreq = 200_000_000\nPUB go() | a, x\n  a := 5\n  x := (a > 3 ? a + 1 : a - 1) * 2 ...\n    + a\n  x := round(1.5 *. 2.0 +. float(a))\n  repeat\n    waitms(1)\n', { top: true, replace: true });
    for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); await spin2vp2.simulate({ step: true }); return true; });
  await pg.waitForFunction(() => editor.debugLine === 2, null, { timeout: 20000 }).catch(() => {}); await pg.waitForTimeout(200);
  const m = []; for (let i = 0; i < 12; i++) m.push(await press());
  const M = m.map(x => x.line + ' ' + (x.says || '').trim());
  check('a ternary (both sides are worked out, as Spin2 does), a line continued with ... shown as one, floating-point values as decimals', g && M.includes('4 x := ([TRUE ? 6 : 4]) * 2 + a') && M.includes('4 x := 17') && M.some(t => /3 \+\. 5\]/.test(t)) && M.includes('6 x := 8'), M);
  // (v259-pre5; Chip: "temporarily make the current line, which is shaded, into TWO lines, by pushing every line below down ... Then, we are not covering another code line")
  await pg.evaluate(async () => { await spin2vp2.stop(); PropellerBench.open('solve_t3.spin2', 'CON _clkfreq = 200_000_000\nPUB go() | a, x\n  a := 5\n  x := a*1_000_000*100\n  x := (a + 2) * 3\n  x~\n  repeat\n    waitms(1)\n' + "' more\n".repeat(120), { top: true, replace: true });
    for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); await spin2vp2.simulate({ step: true }); });
  await pg.waitForFunction(() => editor.debugLine === 2, null, { timeout: 20000 }).catch(() => {}); await pg.waitForTimeout(200);
  const lay = () => pg.evaluate(() => ({ t: Array.from(editor.tops).slice(2, 9), h: [2, 3, 4, 5].map(i => editor._codeH(i)), st: editor.scroller.scrollTop, line: editor.debugLine, rooms: [...editor._rooms] }));
  const flyOn = await pg.evaluate(() => { const f = document.getElementById('vp2-fly'); if (!f.checked) f.click(); return f.checked; });
  const l0 = await lay(); await press(); await pg.waitForTimeout(350); const l1 = await lay(); let w1 = null; for (let i = 0; i < 4 && (!w1 || w1.line !== 5); i++) w1 = await press(); await pg.waitForTimeout(350); const l2 = await lay();
  const values = await pg.evaluate(async () => { editor.setValuesMode(true); const a = [editor._codeH(4), editor._rooms.get(4)]; editor.setValuesMode(false); return a; });
  for (let i = 0; i < 4; i++) await press(); await pg.waitForTimeout(350); const l3 = await lay();
  const H = l0.h[0], room = l1.rooms[0] && l1.rooms[0][1];
  check('room is made for the working line under the line: that line and those above stand still, every line below is pushed down by the room (about a line), the line\'s own code keeps its height',
    flyOn && l1.line === 3 && l1.rooms.length === 1 && room > H && room < H * 1.6 && l1.t[1] === l0.t[1] && l1.t[2] === l0.t[2] + room && l1.t[6] === l0.t[6] + room && l1.h.join() === l0.h.join() && l1.st === l0.st, { l0, l1 });
  check('on the next line the one room has closed and the other opened (what is below both has not moved); past the lines with operations every line is back where it was; the Values mode keeps the room too',
    l2.line === 4 && l2.rooms.length === 1 && l2.t[2] === l0.t[2] && l2.t[3] === l0.t[3] + room && l2.t[6] === l1.t[6] && !l3.rooms.length && l3.t.join() === l0.t.join() && values[0] === H && values[1] === room, { l2, l3, values });
  // (v259-pre10) STEP & SOLVE. Chip: "Could solve also show the method calls like Step does?" - "Maybe we should have a button 'Step & Solve', which does both"
  for (const chip of ['p2', 'p1']) {
    const ext = chip === 'p2' ? '.spin2' : '.spin', b = chip === 'p2' ? '()' : '', src = (chip === 'p2' ? 'CON _clkfreq = 200_000_000\n' : 'CON _clkmode = xtal1 + pll16x, _xinfreq = 5_000_000\n') + `OBJ m : "solve_n"\nPUB go${b} | a, x\n  a := 5\n  x := (a + 1) * m.mix(a - 2, 4) - fact(2)\n  show(x + 1)\n  a++\n  repeat\nPRI fact(n) : r\n  if n < 2\n    return 1\n  r := n * fact(n - 1)\nPRI show(v)\n  v += 0\n`;
    await pg.evaluate(async ([top, t, vid, v]) => { await spin2vp2.stop(); PropellerBench.open(vid, v, { replace: true }); PropellerBench.open(top, t, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); await spin2vp2.simulate({ step: true }); }, ['solve_s' + ext, src, 'solve_n' + ext, 'PUB mix(q, r) : z\n  z := q * r + 1\n']);
    await pg.waitForFunction(() => spin2vp2.debug && editor.debugLine === 3, null, { timeout: 20000 }).catch(() => {}); await pg.waitForTimeout(300);
    const say = w => (w.file.startsWith('solve_n') ? 'mix ' : '') + w.line + ' ' + (w.says || '-').trim(), S = [], end = q => q.line === 7 || q.line === 8;
    let w = await press('vp2-stepsolve'); for (let i = 0; i < 40 && !end(w); i++) { S.push(say(w)); w = await press('vp2-stepsolve'); }
    const want = ['5 x := ([5 + 1]) * m.mix(a - 2, 4) - fact(2)', '5 x := 6 * m.mix([5 - 2], 4) - fact(2)', '5 x := 6 * [m.mix(3, 4)] - fact(2)', 'mix 2 -', 'mix 2 z := [3 * 4] + 1', 'mix 2 z := [12 + 1]', 'mix 2 z := 13', '5 x := [6 * 13] - fact(2)', '5 x := 78 - [fact(2)]',
      '10 -', '10 if [2 < 2]', '10 if FALSE', '12 r := 2 * fact([2 - 1])', '12 r := 2 * [fact(1)]', '10 -', '10 if [1 < 2]', '10 if TRUE', '11 -', '12 r := [2 * 1]', '12 r := 2', '5 x := [78 - 2]', '5 x := 76'];
    check(`${chip === 'p2' ? 'the Virtual P2' : 'the Virtual P1'}, STEP & SOLVE: into a method of an object, into a method that calls itself and that one's own call, each line worked, and back each time to the calling line half worked as it was, the result in the call's place`, JSON.stringify(S.slice(0, want.length)) === JSON.stringify(want), S);
    check(`... a line that is a call is gone into as well: show(x + 1)`, S.includes('14 -') && S.some(t => /^6 show\(\[?76 \+ 1/.test(t)), S.slice(want.length));
    // Solve runs the call whole; Step & Solve, then Out: the method's rest at once, back in the working line; the button's key
    await pg.evaluate(() => spin2vp2.simulate({ step: true })); await pg.waitForTimeout(700); for (let i = 0; i < 3; i++) w = await press('vp2-solve'); const s1 = say(w), s2 = say(await press('vp2-solve'));
    await pg.evaluate(() => spin2vp2.simulate({ step: true })); await pg.waitForTimeout(700); for (let i = 0; i < 3; i++) w = await press('vp2-solve'); await pg.evaluate(() => editor.focus && editor.focus()); await pg.keyboard.press('Control+Shift+F7'); await pg.waitForTimeout(500); const s3 = say(await look()); await press('vp2-stepsolve'); await press('vp2-out'); let s4 = say(await look());
    if (!/6 \* 13/.test(s4)) s4 = say(await press('vp2-solve'));
    check(`... Solve beside it still runs the call whole; Ctrl+Shift+F7 is the button's key; Out from inside comes back to the working line`, s1 === '5 x := 6 * [m.mix(3, 4)] - fact(2)' && s2 === '5 x := [6 * 13] - fact(2)' && s3 === 'mix 2 -' && s4 === s2, { s1, s2, s3, s4 });
    // the page moves as Step moves it: the name flies there and back
const fl = await pg.evaluate(async () => { const f = document.getElementById('vp2-fly'); if (!f.checked) f.click(); await spin2vp2.simulate({ step: true }); await new Promise(r => setTimeout(r, 800)); const out = []; window.__flew = window.__glide = null;
      for (let i = 0; i < 12; i++) { document.getElementById('vp2-stepsolve').click(); await new Promise(r => setTimeout(r, 1300)); const F = window.__flew, G = window.__glide; if (F) out.push('FLY:' + F.name + (F.back ? '<' : '>')); if (G && G.name) out.push('glide:' + G.text + (G.back ? '<' : '>')); window.__flew = window.__glide = null; } f.click(); return out; });
    check('... with Fly ticked the page flies into the object and back, and glides to a method of the same file, the name with it, as with Step', fl.join() === 'FLY:mix>,FLY:mix<,glide:fact>', fl);
  }
  // (v259-pre13) WHAT A LINE CHANGES ON THE WAY: y++ is an operation of its own, and the variable's new value is said behind the line. Chip: "yes"
  for (const chip of ['p2', 'p1']) { const p2 = chip === 'p2';
    const src = (p2 ? 'CON _clkfreq = 200_000_000\n' : 'CON _clkmode = xtal1 + pll16x, _xinfreq = 5_000_000\n') + `VAR long buf[8]\n    byte k\nPUB go${p2 ? '()' : ''} | x, y, z, i\n  y := 3\n  i := 2\n  buf[3] := 9\n  k := 255\n  x := y++\n  x := y++ + ++y * 2\n  x := buf[i + 1]++ + i--\n  x := (z := y * 2) + 1\n  x := k++ + y~\n  x := buf[i]~~ + 1\n  x := long[@buf][3]++ + y\n  repeat\n`;
    await pg.evaluate(async ([t, n]) => { await spin2vp2.stop(); PropellerBench.open(n, t, { top: true, replace: true }); for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); await spin2vp2.simulate({ step: true }); }, [src, 'solve_y' + (p2 ? '.spin2' : '.spin')]); await pg.waitForFunction(() => spin2vp2.debug && editor.debugLine === 4, null, { timeout: 20000 }).catch(() => {}); await pg.waitForTimeout(200);
    const S = []; for (let i = 0; i < 34; i++) { const r = await pg.evaluate(async () => { document.getElementById('vp2-solve').click(); await new Promise(r => setTimeout(r, 200)); const v = editor.solveView(); if (v && v.wait) await v.wait; return v ? (v.line + 1) + ' ' + v.says.trim() + ' | ' + v.next + ' | ' + v.now : (editor.debugLine + 1) + ' -'; }); S.push(r.replace(/\$[0-9A-F]{2,5}\b/g, '$P')); if (/^16/.test(r)) break; }
    const want = ['9 x := y++ | y++ | ', '9 x := 3 |  | y is now 4', '10 x := y++ + ++y * 2 | y++ | ', '10 x := 4 + ++y * 2 | ++y | y is now 5', '10 x := 4 + 6 * 2 | 6 * 2 | y is now 6', '11 x := buf[3]++ + i-- | buf[3]++ | ', '11 x := 9 + 2 | 9 + 2 | buf[3] is now 10 · i is now 1', '12 x := 12 + 1 | 12 + 1 | z is now 12', '13 x := 255 + 6 | 255 + 6 | k is now 0 · y is now 0', '14 x := 0 + 1 | 0 + 1 | buf[1] is now -1', '15 x := long[$P][3]++ + y | long[$P][3]++ | ', '15 x := 10 + 0 | 10 + 0 | long[$P][3] is now 11'], miss = want.filter(w => !S.includes(w));
    check(`${p2 ? 'the Virtual P2' : 'the Virtual P1'}: y++, ++y, i--, y~, buf[i]~~, long[p][3]++ and (z := ...) in an expression are operations of their own, and behind the line stands what the variable is now - read from the chip (a byte's 255 goes to 0)`, !miss.length, { miss, S }); }
  if (process.env.SHOT) { await pg.setViewportSize({ width: 1150, height: 800 }); await pg.waitForTimeout(400); await pg.screenshot({ path: '/tmp/ss.png' }); await pg.setViewportSize({ width: 1400, height: 860 }); }
  // (v259-pre6) the AI's: live_p2 step, kind solve
  const ai = await pg.evaluate(async () => { const P = PropellerBench, go = o => P.tool('live_p2', { action: 'step', ...o }); await spin2vp2.stop(); P.open('solve_t4.spin2', 'CON _clkfreq = 200_000_000\nPUB go() | a, x\n  a := 5\n  x := (a + 2) * 3 - a\n  x := x << 1\n  repeat\n    waitms(1)\n', { top: true, replace: true });
    for (let i = 0; i < 200 && spin2build.busy; i++) await new Promise(r => setTimeout(r, 50)); await spin2vp2.simulate({ step: true }); for (let i = 0; i < 100 && !spin2vp2.debug; i++) await new Promise(r => setTimeout(r, 50));
    const one = await go({ kind: 'solve' }), all = await go({ kind: 'solve', count: 0 }), two = await go({ kind: 'solve', count: 2 }), over = await go({ kind: 'over' }); return { one, all, two, over }; });
  const st = x => x && x.stages ? x.stages.map(q => q.reads + ' | ' + q.next).join('; ') : JSON.stringify(x);
  check('the AI presses Solve: once, to the end of the line (count: 0) and twice - each stage as the line then reads and the operation to come; an ordinary step after it gives no stages',
    st(ai.one) === 'x := (5 + 2) * 3 - a | 5 + 2' && st(ai.all) === 'x := 7 * 3 - a | 7 * 3; x := 21 - 5 | 21 - 5; x := 16 | null' && st(ai.two) === 'x := 16 << 1 | 16 << 1; x := 32 | null' && !ai.over.stages && /line 7|line 6/.test(ai.over.at), ai);
  const gone = await pg.evaluate(async () => { document.getElementById('vp2-restart').click(); await new Promise(r => setTimeout(r, 900)); /* (v264: Restart begins as the run was begun - by Step here: stopped; Continue runs it) */ if (spin2vp2.state && spin2vp2.state.debug) { document.getElementById('vp2-continue').click(); await new Promise(r => setTimeout(r, 600)); } return { v: editor.solveView(), run: spin2vp2.state && spin2vp2.state.running, off: document.getElementById('vp2-solve').disabled }; });
  check('running, nothing is shown and the button is greyed as the other steps are', !gone.v && gone.run && gone.off, gone);
  check('no error on the page', !errs.length, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  process.env.PLAYWRIGHT_BROWSERS_PATH = process.env.PLAYWRIGHT_BROWSERS_PATH || '/opt/pw-browsers';
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let n = 0, bad = 0;
  const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 1800))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); await b.close(); console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
})();
