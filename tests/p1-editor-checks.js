// v218: the editor for the P1 (Chip, 25 Nov 2026: "Let's take care of the P1 editor"). A .spin file is read as the
// P1's Spin and PASM - its own reserved words (src/keywords-p1.js), its own hover text (src/docs-p1.js, made from the
// P1 Knowledge Base by tools/gen-docs-p1.js), Spin's own constant arithmetic - and, while its program runs or is
// stopped in the Virtual P1, a hover gives a caller's locals and name[index]. Called from run.js; also alone.
const path = require('path'), fs = require('fs');
const TOP = fs.readFileSync(path.join(__dirname, 'p1', 'p1ed.spin'), 'utf8'), LED = fs.readFileSync(path.join(__dirname, 'p1', 'p1ed_led.spin'), 'utf8');
module.exports = async function p1EditorChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2 && window.spin2project && window.PropellerBench);
  const e = (fn, arg) => pg.evaluate(fn, arg);
  // 1 the words: the tables, and what the editor makes of the same text under each name
  const r = await e(([top, led]) => {
    const o = {}, K = SPIN1_KEYWORDS, D = SPIN1_DOCS, all = new Set(Object.values(K).flat());
    o.groups = Object.keys(SPIN2_KEYWORDS).join() === Object.keys(K).join();
    o.undocumented = [...K.flow, ...K.builtin, ...K.opword, ...K.register, ...K.sysvar, ...K.storage, ...K.block, ...K.constant].filter(w => !D.spin[w] && !D.sym[w]).concat([...K.pasmInstr, ...K.pasmDirective].filter(w => !D.pasm[w]));
    o.unknown = [...Object.keys(D.spin), ...Object.keys(D.pasm), ...Object.keys(D.sym)].filter(w => !all.has(w));
    o.counts = [K.pasmInstr.length, Object.keys(D.pasm).length, K.pasmCond.length];
    PropellerBench.open('p1ed_led.spin', led, { top: false, replace: true }); PropellerBench.open('p1ed.spin', top, { replace: true });
    const kinds = () => { const m = {}; editor.lex.forEach((x, i) => x.tokens.forEach(t => { const w = editor.buf.lines[i].slice(t.s, t.e).toLowerCase(); (m[w] = m[w] || new Set()).add(t.k); })); const q = {}; for (const w in m) q[w] = [...m[w]].join('|'); return q; };
    o.chip1 = editor.chip; o.k1 = kinds();
    PropellerBench.open('same.spin2', top, { top: false, replace: true }); o.chip2 = editor.chip; o.k2 = kinds();
    PropellerBench.open('dbg.spin', 'PUB go | debug\n  debug := 1\n  x := 3 ... no\n', { top: false, replace: true }); o.k3 = kinds();
    spin2project.activate(spin2project.docs.find(d => d.name === 'p1ed.spin')); o.chip3 = editor.chip;
    // 2 the hover text of a .spin file that is not running
    const tip = (line, word, nth = 0) => { const i = line - 1, ts = editor.lex[i].tokens.filter(t => editor.buf.lines[i].slice(t.s, t.e).toLowerCase() === word.toLowerCase()); const x = ts[nth] && editor.hover.info(i, ts[nth]); return x ? [x.title, ...(x.detail || []), x.note || ''].join(' | ') : null; };
    o.tips = { outa: tip(36, 'outa'), dira: tip(15, 'dira'), waitcnt: tip(24, 'waitcnt'), cognew: tip(22, 'cognew'), cnt: tip(24, 'cnt'), xor: tip(36, 'xor'), nr: tip(36, 'nr'), ifnz: tip(37, 'if_nz'), loop: tip(38, ':loop'), imm: tip(37, '#'),
      repeat: tip(16, 'repeat'), result: null, xtal1: tip(2, 'xtal1'), clkmode: tip(2, '_clkmode'), N: tip(16, 'N'), mask: tip(6, 'MASK'), half: tip(7, 'HALF'), blue: tip(5, 'BLUE'), ledmask: tip(27, 'MASK'), sq: tip(14, 'sq'), res: tip(40, 'res'), org: tip(34, 'org'), and: null };
    // 3 Spin's constant arithmetic
    const ev = s => { const v = Spin1Const.evaluate(s, () => null); return v ? (v.f ? v.v + 'f' : v.v) : null; };
    o.ev = ['1 + 2 * 3', '2 + 3 << 1', '6 | 1 & 3', '-7 // 3', '$7FFF_FFFF ** 4', '$80 ~> 3', '-16 ~> 2', '%1101 >< 4', '1 -> 1', '$8000_0001 <- 4', '3 #> 5 <# 4', '^^ 145', '|| -9', '|< 5', '>| 255', '>| 0', '!0', '3 => 3', '3 =< 2', '3 <> 3', 'not 0 and 5', '0 or 0', '1.5 * 4.0', 'round(2.5)', 'trunc(-2.9)', 'float(3)', '1.5 + 1', '7 / 0', '%%123'].map(ev);
    return o;
  }, [TOP, LED]);
  check('P1 editor, the words: SPIN1_KEYWORDS has the P2 table\'s groups; every Spin word, register, constant, instruction (83) and directive has its hover text from the P1 Knowledge Base, and the text names no word the table lacks; 32 conditions',
    r.groups && !r.undocumented.length && !r.unknown.length && r.counts[0] === 83 && r.counts[1] >= 85 && r.counts[2] === 32, { groups: r.groups, undocumented: r.undocumented, unknown: r.unknown, counts: r.counts });
  const k = r.k1, k2 = r.k2, k3 = r.k3;
  check('P1 editor, highlighting: a .spin tab is read as the P1\'s language - COGNEW, WAITCNT built-in, CNT a register, XTAL1 / PLL16X constants, :loop a local label, NR an effect, RES storage, led#MASK a constant of the child object; the same text in a .spin2 tab is read as Spin2 (COGNEW and CNT are plain names, :loop is not a label); in a .spin file "debug" is an ordinary name and "..." continues nothing; going back to the tab brings the P1\'s words back',
    r.chip1 === 'p1' && r.chip2 === 'p2' && r.chip3 === 'p1' && k.cognew === 'builtin' && k.waitcnt === 'builtin' && k.cnt === 'register' && k.xtal1 === 'constant' && k.pll16x === 'constant' && k._clkmode === 'specialConst' && k[':loop'] === 'localLabel' && k.nr === 'pasmEffect' && k.wz === 'pasmEffect' &&
    k.res === 'storage' && k.if_nz === 'pasmCond' && k.xor === 'pasmInstr' && /constRef/.test(k.mask) && k.entry === 'labelRef|label' && k.sq === 'localDecl_long|localRef_long' && k.buf === 'varDecl_byte|varRef_byte' && k.tbl === 'datRef_long|datDecl_long' &&
    k2.cognew !== 'builtin' && k2.cnt !== 'register' && !k2[':loop'] && k3.debug === 'localDecl_long|localRef_long' && !Object.values(k3).includes('continuation') && !Object.values(k3).includes('debug'),
    { chips: [r.chip1, r.chip2, r.chip3], k: { cognew: k.cognew, waitcnt: k.waitcnt, cnt: k.cnt, xtal1: k.xtal1, loop: k[':loop'], nr: k.nr, res: k.res, mask: k.mask, entry: k.entry, sq: k.sq, buf: k.buf, tbl: k.tbl, clk: k._clkmode }, k2: { cognew: k2.cognew, cnt: k2.cnt, loop: k2[':loop'] }, k3 });
  const t = r.tips;
  check('P1 editor, hover text: OUTA is "cog address $1F4" (not the P2\'s 508), DIRA $1F6, CNT $1F1; WAITCNT(Value) and COGNEW with their Spin syntax; XOR with its flags, clocks and encoding; NR, IF_NZ, :loop, # explained; REPEAT\'s forms; XTAL1 = 8; RES and ORG as the P1\'s directives',
    /cog address \$1F4/.test(t.outa) && !/508/.test(t.outa) && /\$1F6/.test(t.dira) && /\$1F1/.test(t.cnt) && /WAITCNT\(Value\)/.test(t.waitcnt) && /COGNEW\(/.test(t.cognew) && /Z: /.test(t.xor) && /4 clocks/.test(t.xor) && /011011/.test(t.xor) &&
    /do not write the result/.test(t.nr) && /Z = 0/.test(t.ifnz) && /local code label/.test(t.loop) && /0…511/.test(t.imm) && /FROM Start TO Finish/.test(t.repeat) && /= 8\b/.test(t.xtal1) && /RES/.test(t.res) && /cog address counter/.test(t.org), t);
  check('P1 editor, constants on hover (worked out with Spin\'s own operators): _CLKMODE = 1032, N = 4, the enumeration\'s BLUE = 2, MASK = |< 17 | (%1010 >< 4) << 8 = 132352, HALF = round(float(N) * 1.25) + (5 => 3) = 4, and led#MASK = 16 from the child object\'s file; sq is "array [N = 4]"',
    /= 1032/.test(t.clkmode) && /= 4\b/.test(t.N) && /= 2\b/.test(t.blue) && /= 132352/.test(t.mask) && /= 4\b/.test(t.half) && /constant of object led/.test(t.ledmask) && /= 16\b/.test(t.ledmask) && /array \[N = 4\]/.test(t.sq), { clkmode: t.clkmode, N: t.N, blue: t.blue, mask: t.mask, half: t.half, ledmask: t.ledmask, sq: t.sq });
  const want = [7, 8, 7, -1, 1, 16, -4, 11, -2147483648, 24, 4, 12, 9, 32, 8, 0, -1, -1, 0, 0, -1, 0, '6f', 3, -2, '3f', null, null, 27];
  check('P1 editor, Spin\'s constant arithmetic: precedence (shifts, then &, then | ^, then * / // **, then + -, then #> <#, then compares, NOT, AND, OR), ** the high long, ~> >< -> <-, ^^ || |< >|, compares giving -1 / 0, floats kept apart from integers, a division by zero not computed',
    JSON.stringify(r.ev) === JSON.stringify(want), { got: r.ev, want });
  // 4 the values while stopped: a breakpoint in inner(), called by outer(), called by main()
  await e(() => { editor.toggleBreakpoint(30); document.getElementById('vp2-run').click(); });
  await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.debug && spin2vp2.state.debug.why === 'breakpoint', null, { timeout: 60000 }).catch(() => {});
  const hov = (line, word, nth = 0) => e(async ([line, word, nth]) => { const i = line - 1, l = editor.buf.lines[i], ts = editor.lex[i].tokens.filter(t => l.slice(t.s, t.e).toLowerCase() === word.toLowerCase()), tk = ts[nth]; if (!tk) return null;
    const x = await editor.debugValue(i, l.slice(tk.s, tk.e), { ch: tk.s, s: tk.s, e: tk.e, kind: tk.k }); return x && { title: x.title, detail: x.detail, note: x.note }; }, [line, word, nth]);
  const at = await e(() => { const g = spin2vp2.state && spin2vp2.state.debug; return g && g.cog.loc && g.cog.loc.line; });
  const h = { j: await hov(31, 'j'), y: await hov(31, 'y'), k: await hov(26, 'k', 0), x: await hov(26, 'x'), last: await hov(20, 'last'), i: await hov(16, 'i'), sq: await hov(14, 'sq'), sq2: await hov(17, 'sq'), buf: await hov(18, 'buf'),
    tbl: await hov(30, 'tbl'), tbly: await hov(31, 'tbl'), total: await hov(21, 'total'), w: await hov(13, 'w') };
  const T = x => x ? x.title : null, A = x => x ? [x.title, ...(x.detail || []), x.note || ''].join(' | ') : '';
  check('P1 hover, a caller\'s locals: stopped at a breakpoint in inner(4) (line 31) - its own j = 8 and y = 4; outer\'s k = 4 and x = 3 are shown as "the caller"; main\'s last = 77 and i = 4 as "2 calls up"; total is still 0',
    at === 31 && T(h.j) === 'j = 8' && T(h.y) === 'y = 4' && T(h.k) === 'k = 4' && / · caller · /.test(h.k.note) && T(h.x) === 'x = 3' && T(h.last) === 'last = 77' && /2 calls up/.test(h.last.note) && T(h.i) === 'i = 4' && T(h.total) === 'total = 0',
    { at, j: A(h.j), y: A(h.y), k: A(h.k), x: A(h.x), last: A(h.last), i: A(h.i), total: A(h.total) });
  check('P1 hover, indexed names: the local array sq is sq[0..3] = 0, 1, 4, 9; sq[i] with i = 4 is said to be outside its 4 longs; buf[i] is the byte after buf[3]; tbl[1] = 8 (just written, the hub long); tbl[y - 3] works the index out (y - 3 = 1) = 8; the word array w[0..2] = 3000, 1000, 2000',
    T(h.sq) === 'sq[0..3] = 0, 1, 4, 9' && /^sq\[i\] = /.test(T(h.sq2)) && /i = 4/.test(A(h.sq2)) && /outside sq's 4 longs/.test(A(h.sq2)) && T(h.buf) === 'buf[i] = 0' && T(h.tbl) === 'tbl[1] = 8' && T(h.tbly) === 'tbl[y - 3] = 8' && /y - 3 = 1/.test(A(h.tbly)) && T(h.w) === 'w[0..2] = 3000, 1000, 2000',
    { sq: A(h.sq), sq2: A(h.sq2), buf: A(h.buf), tbl: A(h.tbl), tbly: A(h.tbly), w: A(h.w) });
  await e(() => { editor.toggleBreakpoint(30); spin2vp2.stop(); });
  // 5 the lint's reserved names, by the P1's words
  const L = await e(async () => { const B = PropellerBench, o = {};
    o.ok = await B.tool('compile', { source: 'PUB main | pinhigh, debug\n  pinhigh := 3\n  debug := pinhigh\n  repeat\n' });               // (Spin2's words are free names on a P1)
    o.cnt = await B.tool('compile', { source: 'PUB main | cnt\n  cnt := 3\n  repeat\n' });
    o.dat = await B.tool('compile', { source: 'PUB main\n  cognew(@waitvid, 0)\n  repeat\nDAT\n        org 0\nwaitvid jmp #waitvid\n' });
    o.lint = spin2lint('PUB main | cognew\n', 'p1').map(x => x.text).concat(spin2lint('PUB main() | cognew\n', 'p2').map(x => x.text));
    return o; });
  check('P1 editor, the lint by the P1\'s words: a .spin program may call a local "pinhigh" or "debug" (Spin2\'s words) and compiles; a local called "cnt" and a DAT label called "waitvid" fail to compile and the result\'s hint names the word as reserved in Spin, proved by compiling with it renamed; "cognew" is reserved for a P1 and free for a P2',
    L.ok.ok && !L.ok.hints && !L.cnt.ok && L.cnt.hints && /"cnt" is declared as a local variable.*CNT is a reserved word in Spin \(a register\).*Proved/.test(L.cnt.hints[0]) && !L.dat.ok && L.dat.hints && /"waitvid" is declared as a DAT label.*reserved word in Spin \(.*Proved/.test(L.dat.hints[0]) && L.lint.length === 1 && /COGNEW is a reserved word in Spin \(a built-in method\)/.test(L.lint[0]),
    { ok: [L.ok.ok, L.ok.hints, L.ok.errors], cnt: [L.cnt.errors, L.cnt.hints], dat: [L.dat.errors, L.dat.hints], lint: L.lint });
  check('P1 editor: no page errors', !errs.length, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  let pass = 0, fail = 0;
  const check = (name, ok, info) => { console.log(`  ${ok ? '✓' : '✗'} ${name}`); if (!ok) { fail++; if (info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 2400)); } else pass++; };
  const { chromium } = require('playwright'); const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
  try { await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); } catch (err) { console.log(err); fail++; }
  await browser.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
