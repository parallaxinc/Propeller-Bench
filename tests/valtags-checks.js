// (v228-pre7) HOW A NAME IS SHOWN, SAID IN THE SOURCE (Chip, 30 Nov: "individual variable declarations could be followed by
// {hex} or {dec} or {chr} right in the source file ... they could appear anywhere (i.e. declaration or usage) because
// when you see the {hex} or whatever, you look at the name just before. If there is an override, switch to that until
// another override."): {dec} {udec} {sdec} {hex} {uhex} {bin} {ubin} {chr} {str N} {zstr} {lstr} after a name - the
// Values boxes on the Virtual P2 and the Virtual P1. (On the chip: tests/p1-realdebug-checks.js.)
// Called from run.js; also alone: node tests/valtags-checks.js
const path = require('path');
const P2 = `CON _clkfreq = 20_000_000
VAR
  long total {hex}
  word w {sdec}
  byte b {BIN}
  byte name[12] {zstr}
  long ptr, flags, plain {uhex}
  byte ch
  long code
  long note {hex dump of it}
PUB go() | i {dec}, p {zstr}, arr[3]
  bytemove(@name, @hello, 6)
  ptr := @hello
  p := @lmsg
  repeat
    i++
    total := i
    w := -i
    b := i
    flags := i
    plain := i
    note := i
    arr[1] := -i
    code := 65 + (i & 7)
    code {chr} := code
    p {lstr} := p
    ptr {str 3} := ptr
    arr[1] {hex} := arr[1]
    flags {ubin} := flags
    flags := flags
    flags { dec } := flags
    w {shex} := w
    w {SBIN} := w
    total {shex} := total
DAT
hello   byte "Hello", 0
lmsg    byte 4, "ABCDEFG" {lstr}
tbl     word 1, 2, $FFFE {sdec}
`;
const P1 = `CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
VAR
  long total {hex}
  word w {sdec}
  long ptr
  byte name[12] {zstr}
PUB main | i, p {zstr}
  bytemove(@name, @hello, 6)
  ptr := @hello
  p := @hello
  repeat
    i++
    total := i
    w := -i
    ptr {str 3} := ptr
    i {bin} := i
DAT
hello   byte "Hello", 0
tbl     word 1, 2, $FFFE {sdec}
`;
module.exports = async function valTagsChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.setViewportSize({ width: 1300, height: 960 });
  await pg.goto(DIST); await pg.waitForFunction(() => window.spin2vp2 && window.editor && window.editor.buf && window.spin2project && window.spin2values);
  await pg.evaluate(() => { try { localStorage.removeItem('spin2.valBase'); localStorage.removeItem('spin2.valOffCogs'); } catch (e) {} spin2values.offCogs.clear(); spin2values.userBase.clear(); });
  const open = (name, src) => pg.evaluate(async ([name, src]) => { await window.spin2project.openFile({ name }, new TextEncoder().encode(src), { asTop: true }); }, [name, src]);
  // every box of the file, by line (1-based) and name: the page is scrolled through
  const dump = async () => { const o = {}, pages = await pg.evaluate(() => Math.ceil(editor.scroller.scrollHeight / Math.max(60, editor.scroller.clientHeight - 60)));
    for (let n = 0; n < pages; n++) { await pg.evaluate(n => { editor.scroller.scrollTop = n * Math.max(60, editor.scroller.clientHeight - 60); }, n); await pg.evaluate(() => spin2values.refresh()); await pg.waitForTimeout(450);
      Object.assign(o, await pg.evaluate(() => { const m = editor.valueMarks, o = {}; if (m && m.lines) for (const [l, a] of m.lines) o[l + 1] = a.map(k => [editor.buf.lines[l].slice(k.s, k.e), k.dot ? '-' : k.parts ? k.parts.map(p => p.text).join('|') : k.text, k.tag || '', k.base || '']); return o; })); }
    return o; };
  const run = async (name, src, re, every) => { await open(name, src); const bl = src.split('\n').findIndex(l => re.test(l));
    await pg.evaluate(([l, every]) => { for (const x of [...editor.breakpoints]) editor.toggleBreakpoint(x); editor.setBreakpointRule(l, { every }); spin2vp2.simulate(); }, [bl, every]);
    await pg.waitForFunction(() => spin2vp2.debug && spin2vp2.debug.cog, null, { timeout: 30000 }).catch(() => {}); await pg.evaluate(() => spin2values.set(true)); await pg.waitForTimeout(600); };
  const L = (src, re, nth = 0) => { const a = src.split('\n').map((l, i) => (re.test(l) ? i + 1 : 0)).filter(Boolean); return a[nth]; };
  const g = (o, l, n, k = 0) => ((o[l] || []).filter(x => x[0] === n)[k] || [])[1];

  // ── the Virtual P2: every tag, at declarations and at uses ──
  await run('tags.spin2', P2, /flags \{ dec \} := flags/, 5);
  const a = await dump();
  check('How a name is shown, said in the source - the Virtual P2, at the declaration: stopped with i = 5, "long total {hex}" shows $00000005 there and where total is used; "word w {sdec}" shows -5; "byte b {BIN}" (any case) shows %00000101; "byte name[12] {zstr}" shows "Hello" - the bytes are the string; "plain {uhex}" (DEBUG\'s spelling) is hex and ptr and flags, before it on the same line, are not tagged; a comment that is not exactly a tag ({hex dump of it}) is no tag; the local "i {dec}" is tagged and the parameter-list\'s "p {zstr}", a pointer to lmsg, shows the bytes it points at up to the zero',
    g(a, L(P2, /long total/), 'total') === '$00000005' && g(a, L(P2, /total := i/), 'total') === '$00000005' && g(a, L(P2, /word w/), 'w') === '-5' && g(a, L(P2, /w := -i/), 'w') === '-5' && g(a, L(P2, /byte b /), 'b') === '%00000101' && g(a, L(P2, /byte name/), 'name') === '"Hello"' &&
    g(a, L(P2, /long ptr, flags/), 'plain') === '$00000005' && (a[L(P2, /long ptr, flags/)] || []).filter(x => x[2]).length === 1 && g(a, L(P2, /long note/), 'note') === '5' && !(a[L(P2, /long note/)] || [])[0][2] &&
    g(a, L(P2, /PUB go/), 'i') === '5' && (a[L(P2, /PUB go/)] || []).find(x => x[0] === 'i')[2] === 'dec' && /^"·ABCDEFG/.test(g(a, L(P2, /PUB go/), 'p') || ''), a);
  check('How a name is shown - the Virtual P2, at a use: IT APPLIES TO THAT OCCURRENCE ONLY (Chip: "a declaration should set the standard, then overrides are one-off") - "code {chr} := code" shows "F" over the tagged code and 70 over the other, as above it; "p {lstr}" shows that one p as a length-first string, "ABCD", and the p after := as its declaration says (zstr); "ptr {str 3}" shows "Hel" and the other ptr its address; "arr[1] {hex}" is arr\'s (past the index), the other arr decimal; "flags {ubin}" - all 32 bits, a byte at a time - is that one flags, the next on the line and the next line plain; {shex} and {SBIN} on the word w give -$0005 and -%00000000_00000101 while the other w keeps its declaration\'s {sdec}; on DAT lines "lmsg byte 4, "ABCDEFG" {lstr}" shows "ABCD" in one box and "tbl word 1, 2, $FFFE {sdec}" shows 1, 2 and -2',
    g(a, L(P2, /code := 65/), 'code') === '70' && g(a, L(P2, /code \{chr\}/), 'code') === '"F"' && g(a, L(P2, /code \{chr\}/), 'code', 1) === '70' && g(a, L(P2, /long code/), 'code') === '70' && g(a, L(P2, /p := @lmsg/), 'p') !== '"ABCD"' && g(a, L(P2, /p \{lstr\}/), 'p') === '"ABCD"' && /^"·ABCDEFG/.test(g(a, L(P2, /p \{lstr\}/), 'p', 1) || '') &&
    /^\d+$/.test(g(a, L(P2, /ptr := @hello/), 'ptr') || '') && g(a, L(P2, /ptr \{str 3\}/), 'ptr') === '"Hel"' && /^\d+$/.test(g(a, L(P2, /ptr \{str 3\}/), 'ptr', 1) || '') && /^\[3\] \$0+, \$FFFFFFFB, /.test(g(a, L(P2, /arr\[1\] \{hex\}/), 'arr') || '') && /^\[3\] 0, -5, /.test(g(a, L(P2, /arr\[1\] \{hex\}/), 'arr', 1) || '') && /^\[3\] 0, -5, /.test(g(a, L(P2, /arr\[1\] := -i/), 'arr') || '') &&
    g(a, L(P2, /flags := i/), 'flags') === '5' && g(a, L(P2, /flags \{ubin\}/), 'flags') === '%00000000_00000000_00000000_00000101' && g(a, L(P2, /flags \{ubin\}/), 'flags', 1) === '5' && g(a, L(P2, /flags := flags$/), 'flags') === '5' && g(a, L(P2, /flags \{ dec \}/), 'flags') === '5' &&
    (a[L(P2, /^lmsg/)] || []).length === 1 && a[L(P2, /^lmsg/)][0][1] === '"ABCD"' && JSON.stringify((a[L(P2, /^tbl/)] || []).map(x => x[1])) === '["1","2","-2"]' &&
    g(a, L(P2, /w \{shex\}/), 'w') === '-$0005' && g(a, L(P2, /w \{shex\}/), 'w', 1) === '-5' && g(a, L(P2, /w \{SBIN\}/), 'w') === '-%00000000_00000101' && g(a, L(P2, /total \{shex\}/), 'total') === '$00000005' && g(a, L(P2, /total \{shex\}/), 'total', 1) === '$00000005', a);      // ((v228-pre8) {shex} and {sbin}: signed at the name's size - the word -5; a positive long has no sign)

  // ── a click on a tagged box goes round and is not kept; a tag wins over a kept flip; the text changed, the box follows ──
  const TL = L(P2, /long total/) - 1, FL = L(P2, /flags := i/) - 1;
  const box = (l, n) => pg.evaluate(([l, n]) => { const a = editor.valueMarks && editor.valueMarks.lines && editor.valueMarks.lines.get(l), k = a && a.find(k => editor.buf.lines[l].slice(k.s, k.e) === n); return k ? k.text : null; }, [l, n]);
  const click = async (l, n) => { await pg.evaluate(([l, n]) => { const a = editor.valueMarks.lines.get(l), k = a.find(k => editor.buf.lines[l].slice(k.s, k.e) === n); editor.onValueClick(k); }, [l, n]); await pg.evaluate(() => spin2values.refresh()); await pg.waitForTimeout(450); };
  await pg.evaluate(() => { editor.scroller.scrollTop = 0; }); await pg.evaluate(() => spin2values.refresh()); await pg.waitForTimeout(450);
  const c0 = await box(TL, 'total'); await click(TL, 'total'); const c1 = await box(TL, 'total'); await click(TL, 'total'); const c2 = await box(TL, 'total');
  const NL = L(P2, /byte name/) - 1; await click(NL, 'name'); const n1 = await box(NL, 'name'); await click(NL, 'name'); const n2 = await box(NL, 'name'); await click(NL, 'name'); const n3 = await box(NL, 'name');
  const kept0 = await pg.evaluate(() => localStorage.getItem('spin2.valBase'));
  // flags, untagged where it is first used, flipped to hex: kept - and the tag further down still wins there
  await pg.evaluate(l => { editor.scroller.scrollTop = Math.max(0, editor.tops[l] - 12); }, FL); await pg.evaluate(() => spin2values.refresh()); await pg.waitForTimeout(450);
  await click(FL, 'flags'); const f1 = await box(FL, 'flags'), f2 = await box(L(P2, /flags \{ubin\}/) - 1, 'flags'), kept1 = await pg.evaluate(() => JSON.parse(localStorage.getItem('spin2.valBase') || '{}'));
  // the tag taken out of the text: the box follows (the rules again); put back as {sdec} on the word's line: no change needed elsewhere
  await pg.evaluate(() => { spin2vp2.stop(); spin2values.set(false); try { localStorage.removeItem('spin2.valBase'); } catch (e) {} spin2values.userBase.clear(); });
  check('How a name is shown - a click, and a kept flip: a click on the tagged total ($00000005) shows it in decimal, a second brings the tag\'s hex back - two states, as the tag is one of them; the tagged string name goes round "Hello" -> hex -> decimal -> "Hello"; none of that is stored; a flip of flags where it is NOT tagged is stored for the file as before, and three lines down its {ubin} still shows it in binary - a tag wins over a kept flip',
    c0 === '$00000005' && c1 === '5' && c2 === '$00000005' && /^\[12\] \$48, \$65, /.test(n1 || '') && /^\[12\] 72, 101, /.test(n2 || '') && n3 === '"Hello"' && (kept0 === null || kept0 === '{}') && f1 === '$00000005' && f2 === '%00000000_00000000_00000000_00000101' && kept1['tags.spin2|flags'] === 'hex' && Object.keys(kept1).length === 1,
    { c0, c1, c2, n1, n2, n3, kept0, f1, f2, kept1 });

  // ── the Virtual P1 ──
  await run('tags.spin', P1, /i \{bin\} := i/, 5);
  const b = await dump();
  await pg.evaluate(() => { spin2vp2.stop(); spin2values.set(false); });
  check('How a name is shown - the Virtual P1: total {hex} is $00000005 and w {sdec} is -5 at their declarations and uses; "byte name[12] {zstr}" shows "Hello"; the local "p {zstr}" holds @hello and shows "Hello" from where it points; "ptr {str 3}" shows "Hel" over that ptr and the address over the others; "i {bin}" shows that one i in all 32 bits and the i after := in decimal; "tbl word 1, 2, $FFFE {sdec}" shows 1, 2, -2',
    g(b, L(P1, /long total/), 'total') === '$00000005' && g(b, L(P1, /total := i/), 'total') === '$00000005' && g(b, L(P1, /word w/), 'w') === '-5' && g(b, L(P1, /w := -i/), 'w') === '-5' && g(b, L(P1, /byte name/), 'name') === '"Hello"' && g(b, L(P1, /PUB main/), 'p') === '"Hello"' && g(b, L(P1, /p := @hello/), 'p') === '"Hello"' &&
    /^\d+$/.test(g(b, L(P1, /ptr := @hello/), 'ptr') || '') && g(b, L(P1, /ptr \{str 3\}/), 'ptr') === '"Hel"' && /^\d+$/.test(g(b, L(P1, /ptr \{str 3\}/), 'ptr', 1) || '') && g(b, L(P1, /^    i\+\+/), 'i') === '5' && g(b, L(P1, /i \{bin\}/), 'i') === '%00000000_00000000_00000000_00000101' && g(b, L(P1, /i \{bin\}/), 'i', 1) === '5' && JSON.stringify((b[L(P1, /^tbl/)] || []).map(x => x[1])) === '["1","2","-2"]', b);
  check('How a name is shown: the guides and the news tell of the tags; no page errors', errs.length === 0 && await pg.evaluate(() => BENCH_NEWS.some(t => /\{hex\}/.test(t)) && /\{zstr\}/.test(AI_TOOL_NOTES)), errs);
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext({ viewport: { width: 1300, height: 900 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 4000))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); console.log(`${n - bad} of ${n}`); await b.close(); process.exit(bad ? 1 : 0);
})();
