// (v228-pre10) SPIN2'S STRUCTURES AND TYPED POINTERS in the Values boxes, the hovers and a breakpoint's condition (Chip, 30 Nov:
// "For Spin2, we need to handle byte/word/long/struct pointers, as well." - "And any of those pointers, if expressed in
// brackets, means the pointer address, not what is being pointed to."). BEFORE: a structure variable or a pointer in VAR
// had no value, and every VAR after a structure was read from the wrong place.
// Called from run.js; also alone: node tests/structptr-checks.js
const path = require('path');
const SRC = `{Spin2_v51}
CON _clkfreq = 20_000_000
  STRUCT point(x, y)
  STRUCT seg(point a, point b, BYTE color)
  STRUCT mixed(BYTE f1, WORD f2, LONG f3, BYTE arr[3], point p)
VAR
  byte b1
  point pt
  seg sg
  ^point pp
  ^byte bp {zstr}
  ^word wp
  ^long lp
  mixed mx
  point pts[2]
  point ph {hex}
  long val
  word ww
  byte text[8]
PUB go() | i, ^byte lbp, ^point lpp, point lpt
  bytemove(@text, @hello, 6)
  [pp] := @pt
  [bp] := @text
  [wp] := @ww
  [lp] := @val
  [lbp] := @hello
  [lpp] := @sg.b
  repeat
    i++
    pt.x := i
    pt.y := -i
    sg.b.x := i * 2
    sg.color := i
    mx.arr[2] := i + 100
    mx.f2 := i
    pts[1].y := i * 7
    pts[i & 1].x := i
    ph.x := i
    lpt.y := i + 1
    val := i * 3
    ww := -i
    lp := lp + 1
    wp := wp
    bp := bp
    pp.x := pp.y
    lbp := lbp
    lpp.y := i
    pt.x {hex} := pt.x
    wp {sdec} := wp
    val := val
DAT
hello   byte "Hello", 0
`;
module.exports = async function structPtrChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.setViewportSize({ width: 1300, height: 900 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.spin2vp2 && window.editor && window.editor.buf && window.spin2project && window.spin2values);
  await pg.evaluate(() => { try { localStorage.removeItem('spin2.valBase'); localStorage.removeItem('spin2.valOffCogs'); } catch (e) {} spin2values.offCogs.clear(); spin2values.userBase.clear(); });
  await pg.evaluate(async src => { await window.spin2project.openFile({ name: 'sp.spin2' }, new TextEncoder().encode(src), { asTop: true }); }, SRC);
  const L = (re, nth = 0) => SRC.split('\n').map((l, i) => (re.test(l) ? i + 1 : 0)).filter(Boolean)[nth];
  const dump = async () => { const o = {}, pages = await pg.evaluate(() => Math.ceil(editor.scroller.scrollHeight / Math.max(60, editor.scroller.clientHeight - 60)));
    for (let n = 0; n < pages; n++) { await pg.evaluate(n => { editor.scroller.scrollTop = n * Math.max(60, editor.scroller.clientHeight - 60); }, n); await pg.evaluate(() => spin2values.refresh()); await pg.waitForTimeout(450);
      Object.assign(o, await pg.evaluate(() => { const m = editor.valueMarks, o = {}; if (m && m.lines) for (const [l, a] of m.lines) o[l + 1] = a.map(k => [editor.buf.lines[l].slice(k.s, k.e), k.dot ? '-' : k.parts ? k.parts.map(p => p.text).join('|') : k.text, k.tag || '']); return o; })); }
    return o; };
  const g = (o, l, n, k = 0) => ((o[l] || []).filter(x => x[0] === n)[k] || [])[1];
  const start = async rule => { await pg.evaluate(() => { if (spin2vp2.active) spin2vp2.stop(); }); await pg.waitForFunction(() => !spin2vp2.active && !spin2vp2.debug, null, { timeout: 5000 }).catch(() => {});
    await pg.evaluate(([l, rule]) => { for (const x of [...editor.breakpoints]) editor.toggleBreakpoint(x); editor.setBreakpointRule(l, rule); spin2vp2.simulate(); }, [L(/val := val$/) - 1, rule]);
    await pg.waitForFunction(() => spin2vp2.debug && spin2vp2.debug.cog, null, { timeout: 30000 }).catch(() => {}); return pg.evaluate(() => document.getElementById('vp2-state').textContent); };

  const st0 = await start({ every: 5 });
  await pg.evaluate(() => spin2values.set(true)); await pg.waitForTimeout(600);
  const a = await dump();
  const A = /^\$[0-9A-F]{4,5}/, addr = t => (A.exec(t || '') || [''])[0];
  check('Spin2 structures and pointers, the layout: with a byte, three structure variables (8, 17 and 18 bytes), four pointers and an array of structures before them in VAR, "long val" shows 16, "word ww" 65531 and "byte text[8]" "Hello" - everything is packed in the order declared and a pointer is a long (before this a structure was counted as one long and every VAR after it was read from the wrong place)',
    /pass 5, every 5/.test(st0) && g(a, L(/long val/), 'val') === '16' && g(a, L(/word ww/), 'ww') === '65531' && g(a, L(/byte text/), 'text') === '[8] "Hello"' && g(a, L(/byte b1/), 'b1') === '0' && g(a, L(/^    val := i \* 3/), 'val') === '16', { st0, a });
  check('Spin2 structures: a structure variable shows its members at its declaration - "point pt" as "x -5, y -5", "seg sg" with the structures inside it in brackets and its byte, "mixed mx" with its array as [3], an array of structures its first, a local structure in the method\'s header; in the code THE LAST MEMBER OF A CHAIN CARRIES THE VALUE - pt.x, sg.b.x, sg.color, mx.f2 (a word), mx.arr[2] (an element), pts[1].y (an element\'s member), lpt.y (a local\'s) - and the names before it none; an index that is not a plain number (pts[i & 1].x) shows a dash, not a guess; "@sg.b" shows that part\'s address',
    g(a, L(/point pt$/), 'pt') === 'x -5, y -5' && g(a, L(/seg sg/), 'sg') === 'a (x 0, y 0), b (x 10, y 5), color 5' && g(a, L(/mixed mx/), 'mx') === 'f1 0, f2 5, f3 0, arr [3], p (x 0, y 0)' && g(a, L(/point pts\[2\]/), 'pts') === 'x 4, y 0' && g(a, L(/PUB go/), 'lpt') === 'x 0, y 6' &&
    g(a, L(/pt\.x := i/), 'x') === '-5' && g(a, L(/pt\.x := i/), 'pt') === undefined && g(a, L(/pt\.y := -i/), 'y') === '-5' && g(a, L(/sg\.b\.x := /), 'x') === '10' && g(a, L(/sg\.b\.x := /), 'b') === undefined && g(a, L(/sg\.color/), 'color') === '5' && g(a, L(/mx\.f2/), 'f2') === '5' && g(a, L(/mx\.arr\[2\]/), 'arr') === '105' &&
    g(a, L(/pts\[1\]\.y/), 'y') === '35' && g(a, L(/pts\[i & 1\]/), 'x') === '-' && g(a, L(/lpt\.y/), 'y') === '6' && A.test(g(a, L(/\[lpp\] := @sg\.b/), 'b') ? g(a, L(/\[lpp\] := @sg\.b/), 'b').slice(1) : '') && g(a, L(/\[lpp\] := @sg\.b/), 'b')[0] === '@', a);
  const ppA = addr(g(a, L(/\^point pp/), 'pp')), bpA = addr(g(a, L(/\^byte bp/), 'bp'));
  check('Spin2 pointers: a pointer\'s name is WHAT IT POINTS AT, as the code reads it - lp is 16 (val, which it points at, after "lp := lp + 1"), wp 65531, lbp 72 (the H of hello), pp.x and pp.y the point\'s through the pointer, lpp.y the y of sg.b - and IN BRACKETS IT IS THE ADDRESS IT HOLDS: [pp] shows the address that @pt shows beside it, [bp], [wp], [lp], [lbp], [lpp] theirs; at its DECLARATION a pointer shows the address, an arrow and what is there ("^point pp": $....→x -5, y -5), a local one in the method\'s header the same',
    A.test(ppA) && g(a, L(/\^point pp/), 'pp') === ppA + '→x -5, y -5' && g(a, L(/\^word wp/), 'wp') === addr(g(a, L(/\^word wp/), 'wp')) + '→65531' && g(a, L(/\^long lp/), 'lp') === addr(g(a, L(/\^long lp/), 'lp')) + '→16' && /^\$[0-9A-F]{4,5}→72$/.test(g(a, L(/PUB go/), 'lbp') || '') && /^\$[0-9A-F]{4,5}→x 10, y 5$/.test(g(a, L(/PUB go/), 'lpp') || '') &&
    g(a, L(/\[pp\] := @pt/), 'pp') === ppA && g(a, L(/\[pp\] := @pt/), 'pt') === '@' + ppA && g(a, L(/\[bp\] := @text/), 'bp') === bpA && g(a, L(/\[wp\] := @ww/), 'wp') === addr(g(a, L(/\^word wp/), 'wp')) && g(a, L(/\[lp\] := @val/), 'lp') === addr(g(a, L(/\^long lp/), 'lp')) && A.test(g(a, L(/\[lbp\] := @hello/), 'lbp') || '') && !/→/.test(g(a, L(/\[lbp\] := @hello/), 'lbp')) &&
    g(a, L(/lp := lp \+ 1/), 'lp') === '16' && g(a, L(/lp := lp \+ 1/), 'lp', 1) === '16' && g(a, L(/wp := wp$/), 'wp') === '65531' && g(a, L(/pp\.x := pp\.y/), 'x') === '-5' && g(a, L(/pp\.x := pp\.y/), 'y') === '-5' && g(a, L(/lbp := lbp/), 'lbp') === '72' && g(a, L(/lpp\.y := i/), 'y') === '5', { ppA, bpA, a });
  check('Spin2 structures and pointers, the tags: "^byte bp {zstr}" shows the string its pointer points at - "Hello" - where it is used, and the address, an arrow and "Hello" at its declaration; "point ph {hex}" makes its members hex (ph.x: $00000005); "pt.x {hex}" applies to that occurrence only ($FFFFFFFB, the pt.x after it -5); "wp {sdec}" shows the word it points at as -5, the wp after it 65531',
    g(a, L(/\^byte bp/), 'bp') === bpA + '→"Hello"' && g(a, L(/bp := bp$/), 'bp') === '"Hello"' && g(a, L(/ph\.x := i/), 'x') === '$00000005' && g(a, L(/pt\.x \{hex\}/), 'x') === '$FFFFFFFB' && g(a, L(/pt\.x \{hex\}/), 'x', 1) === '-5' && g(a, L(/wp \{sdec\}/), 'wp') === '-5' && g(a, L(/wp \{sdec\}/), 'wp', 1) === '65531', a);
  // the hover's own answers, and the panel
  const hv = await pg.evaluate(async ([l1, l2, l3]) => { const T = editor.buf.lines, at = (l, w, k, nth = 0) => { let s = -1; for (let q = 0; q <= nth; q++) s = T[l].indexOf(w, s + 1); return { s, e: s + w.length, kind: k }; }, o = {};
    const ask = (l, w, a) => spin2vp2.values.read(snap => spin2vp2.values.lookup(snap, l, w, a));
    o.x = await ask(l1, 'x', at(l1, 'x', 'structMember')); o.b = await ask(l1, 'b', at(l1, 'b', 'structMember')); o.sg = await ask(l1, 'sg', undefined); o.y = await ask(l2, 'y', at(l2, 'y', 'structMember')); o.pp = await ask(l2, 'pp', undefined); o.self = await ask(l2, '[pp]', undefined); o.el = await ask(l3, 'y', at(l3, 'y', 'structMember'));
    return Object.fromEntries(Object.entries(o).map(([k, r]) => [k, r && [r.title, (r.detail || []).join(' | ')]])); }, [L(/sg\.b\.x := /) - 1, L(/pp\.x := pp\.y/) - 1, L(/pts\[1\]\.y/) - 1]);
  await pg.evaluate(() => spin2values.set(false));
  check('Spin2 structures and pointers, a hover: over the x of sg.b.x it answers "sg.b.x = 10" with its hub address; over the b, the structure inside ("sg.b = x 10, y 5"); over sg, all of it; over the y of pp.y, "pp.y = -5" and that it is through a ^point pointer and where it points; over pp, the point it points at; "[pp]" is the address it holds; over the y of pts[1].y, that element\'s',
    hv.x && hv.x[0] === 'sg.b.x = 10' && /hub \$[0-9A-F]{4}/.test(hv.x[1]) && hv.b && hv.b[0] === 'sg.b = x 10, y 5' && hv.sg && /^sg = a \(x 0, y 0\), b \(x 10, y 5\), color 5$/.test(hv.sg[0]) && hv.y && hv.y[0] === 'pp.y = -5' && /\^point · points at hub \$/.test(hv.y[1]) && hv.pp && hv.pp[0] === 'pp = x -5, y -5' &&
    hv.self && hv.self[0] === '[pp] = ' + ppA && hv.el && hv.el[0] === 'pts[1].y = 35', hv);
  // a breakpoint's condition over a member and through a pointer
  const st1 = await start({ when: 'pt.y == -3 and pp.y < 0 and lp == 10' });
  const i1 = await pg.evaluate(async l => { const r = await spin2vp2.values.read(snap => spin2vp2.values.lookup(snap, l, 'i', undefined)); return r && r.title; }, L(/^    i\+\+/) - 1);
  await pg.evaluate(() => { spin2vp2.stop(); for (const x of [...editor.breakpoints]) editor.toggleBreakpoint(x); });
  check('Spin2 structures and pointers, a breakpoint\'s condition: "pt.y == -3 and pp.y < 0 and lp == 10" - a member, a member through a pointer and what a pointer points at - stops at its first pass with i = 3; the guides and the news tell of structures and pointers; no page errors',
    /when pt\.y == -3 and pp\.y < 0 and lp == 10 · pass 1/.test(st1) && i1 === 'i = 3' && errs.length === 0 && await pg.evaluate(() => BENCH_NEWS.some(t => /STRUCTURES AND POINTERS/.test(t)) && /in brackets/.test(AI_TOOL_NOTES)), { st1, i1, errs });
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1300, height: 900 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 5000))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
