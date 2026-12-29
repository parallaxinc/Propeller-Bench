// Makes two pages of the assistant's P2 knowledge that are TRUE TO THE COMPILER AND THE SIMULATOR BY CONSTRUCTION:
//   guides/pitfalls.md         - what a P1 or C habit does in Spin2 / PASM2 (in the P2 prompt of the assistant pane)
//   guides/compiler-errors.md  - each PNut-TS message met here, with the code that produced it and the cure
// Every "wrong" text below is compiled with the vendored PNut-TS and its real message recorded; every "right" text
// must compile (the script stops if one does not); every "compiles, but" case is RUN on src/p2sim.js and what it left
// in hub RAM is written into the page. Nothing in the pages is from memory. (Modelled on the P1 Knowledge Base's
// guides/compiler-errors and guides/pitfalls, which were made the same way with OpenSpin and a real P8X32A.)
//   node tools/gen-p2-guides.js            writes src/kb-gen.js
//   node tools/gen-p2-guides.js --check    exits 1 if src/kb-gen.js is not what the compiler and simulator give now
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
const { compile, P2Sim } = require(path.join(root, 'tests', 'simrun.js'));
const H = 'CON _clkfreq = 200_000_000\n';
const body = b => /^\{Spin2_v\d+\}\n/.test(b) ? b.split('\n')[0] + '\n' + H + b.slice(b.indexOf('\n') + 1) : H + b;      // (a language-version line stays the file's first)
// ── does not compile: [what was meant, wrong, right, note] (a body after the CON line; PUB go() is the program) ──
const ERR = [
  ['A method needs its parentheses, also with no parameters', 'PUB go\n  repeat\n', 'PUB go()\n  repeat\n', 'PUB name() and PRI name() always. In Spin 1 they were left off.'],
  ['A call needs its parentheses too', 'PUB go()\n  blink\nPRI blink()\n  pintoggle(56)\n', 'PUB go()\n  blink()\nPRI blink()\n  pintoggle(56)\n', ''],
  ['WAITCNT and CNT are the P1\'s', 'PUB go()\n  waitcnt(clkfreq + cnt)\n', 'PUB go()\n  waitms(1000)\n', 'waitms(), waitus(), or for a steady period: t := getct() then waitct(t += clkfreq / 10) in the loop.'],
  ['The system counter is GETCT()', 'PUB go() | t\n  t := cnt\n', 'PUB go() | t\n  t := getct()\n', ''],
  ['Sign extension is SIGNX, not ~~x', 'PUB go() | x\n  x := ~~x\n', 'PUB go() | x\n  x := x signx 15\n', 'x signx 15 extends from bit 15 (a word), signx 7 a byte.'],
  ['The or-equal comparisons are <= and >=', 'PUB go() | x\n  if x =< 3\n    x := 1\n', 'PUB go() | x\n  if x <= 3\n    x := 1\n', 'The reverse of Spin 1, where =< and => compared and <= assigned.'],
  ['Not-equal is <>', 'PUB go() | x\n  if x != 3\n    x := 1\n', 'PUB go() | x\n  if x <> 3\n    x := 1\n', ''],
  ['Equal is ==, assignment is :=', 'PUB go() | x\n  if x = 3\n    x := 1\n', 'PUB go() | x\n  if x == 3\n    x := 1\n', ''],
  ['Absolute value is ABS', 'PUB go() | x\n  x := ||x\n', 'PUB go() | x\n  x := abs x\n', ''],
  ['|< is DECOD', 'PUB go() | x\n  x := |< 5\n', 'PUB go() | x\n  x := decod 5\n', ''],
  ['>| is ENCOD - and counts from 0', 'PUB go() | x\n  x := >| 32\n', 'PUB go() | x\n  x := encod 32\n', 'ENCOD gives the top bit\'s number (see the measured values below); the P1\'s >| gave one more.'],
  ['>< is REV', 'PUB go() | x\n  x := x >< 8\n', 'PUB go() | x\n  x := x rev 7\n', 'REV\'s operand is the top bit number: x rev 7 reverses the low 8 bits (the P1\'s x >< 8).'],
  ['** is SCA (the unsigned product\'s high 32 bits); SCAS is signed and scales by 2^30', 'PUB go() | x\n  x := x ** 3\n', 'PUB go() | x\n  x := x sca 3\n', 'Measured below.'],
  ['Rotate right is ROR (-> is not an operator)', 'PUB go() | x\n  x := x -> 3\n', 'PUB go() | x\n  x := x ror 3\n', ''],
  ['Random is ?? on a variable, or GETRND()', 'PUB go() | x\n  x := ?x\n', 'PUB go() | x\n  x := ??x\n  x := getrnd()\n', ''],
  ['COGNEW is the P1\'s: a PASM cog', 'PUB go()\n  cognew(@entry, 0)\nDAT\n  org\nentry jmp #entry\n', 'PUB go()\n  coginit(COGEXEC_NEW, @entry, 0)\nDAT\n  org\nentry jmp #entry\n', 'The third parameter arrives in PTRA (the P1\'s PAR).'],
  ['COGNEW is the P1\'s: a Spin2 method in a new cog', 'VAR long stk[32]\nPUB go()\n  cognew(blink(), @stk)\nPRI blink()\n  repeat\n', 'VAR long stk[32]\nPUB go()\n  cogspin(NEWCOG, blink(), @stk)\nPRI blink()\n  repeat\n', ''],
  ['There is no implicit RESULT', 'PUB go()\n  f(1)\nPRI f(a)\n  result := a + 1\n', 'PUB go()\n  f(1)\nPRI f(a) : r\n  r := a + 1\n', 'Results are declared after a colon: PRI f(a) : r, or several: : x, y.'],
  ['A method that returns a value must declare a result', 'PUB go() | x\n  x := f(1)\nPRI f(a)\n  return a + 1\n', 'PUB go() | x\n  x := f(1)\nPRI f(a) : r\n  return a + 1\n', ''],
  ['Results come before locals', 'PUB go() | x\n  x := f(1)\nPRI f(a) | t : r\n  r := a\n', 'PUB go() | x\n  x := f(1)\nPRI f(a) : r | t\n  r := a\n', 'PUB name(params) : results | locals.'],
  ['The lock methods are LOCKNEW() / LOCKTRY() / LOCKREL() / LOCKRET()', 'PUB go() | l\n  l := locknew\n  lockset(l)\n', 'PUB go() | l\n  l := locknew()\n  if locktry(l)\n    lockrel(l)\n', ''],
  ['A constant is defined with =', 'CON X := 5\nPUB go()\n', 'CON X = 5\nPUB go()\n', ''],
  ['WAITPEQ / WAITPNE are the P1\'s', 'PUB go()\n  waitpeq(1, 1, 0)\n', 'PUB go()\n  repeat until pinread(0)\n', 'Or a smart pin / an event in PASM2 (SETSE1, WAITSE1).'],
  ['REBOOT is the P1\'s', 'PUB go()\n  reboot\n', 'PUB go()\n  hubset($1000_0000)\n', ''],
  ['CONSTANT() is not needed (and not there)', 'PUB go() | x\n  x := constant(1 + 2)\n', 'PUB go() | x\n  x := 1 + 2\n', 'Constant expressions are folded anyway.'],
  ['Hex is $FF, binary %1010, not 0xFF', 'PUB go() | x\n  x := 0xFF\n', 'PUB go() | x\n  x := $FF\n', ''],
  ['A comment starts with \' (or is { ... }), not //', 'PUB go() | x\n  x := 1 // set\n', 'PUB go() | x\n  x := 1 \' set\n', '// is the remainder operator.'],
  ['ELSEIF is one word', 'PUB go() | x\n  if x\n    x := 1\n  else if x == 2\n    x := 3\n', 'PUB go() | x\n  if x\n    x := 1\n  elseif x == 2\n    x := 3\n', ''],
  ['Loops are left with QUIT and continued with NEXT', 'PUB go() | i\n  repeat i from 0 to 3\n    if i == 1\n      continue\n    if i == 2\n      break\n', 'PUB go() | i\n  repeat i from 0 to 3\n    if i == 1\n      next\n    if i == 2\n      quit\n', ''],
  ['A pin range in OUTA is a bit field: .[7..0]', 'PUB go()\n  outa[7..0] := $FF\n', 'PUB go()\n  dira.[7..0] := $FF\n  outa.[7..0] := $FF\n', 'Or pinwrite(7..0, $FF), which also drives the pins.'],
  ['Variables cannot be given a value where they are declared', 'VAR long x = 5\nPUB go()\n', 'VAR long x\nPUB go()\n  x := 5\n', 'For data with values use DAT: x long 5.'],
  ['A local cannot be initialised in the PUB line', 'PUB go() | x = 5\n', 'PUB go() | x\n  x := 5\n', ''],
  ['A structure is CON STRUCT name(members)', 'CON sPoint(x, y)\nVAR sPoint p\nPUB go()\n  p.x := 1\n', '{Spin2_v45}\nCON STRUCT sPoint(x, y)\nVAR sPoint p\nPUB go()\n  p.x := 1\n', 'Structures need the language version line {Spin2_v45} (or later) as the first line of the file; without it: "STRUCT" requires {Spin2_v45} or later.'],
  ['Some plain words are taken: STEP, END, FIELD ... cannot be names', 'PUB go() | step\n  step := 1\n', 'PUB go() | stepN\n  stepN := 1\n', ''],
  ['A name is at most 30 characters', 'PUB go() | a_name_that_is_longer_than_thirty\n', 'PUB go() | a_shorter_name\n', ''],
  ['PASM2: flags are WC, WZ or WCZ - one word, no comma', 'PUB go()\nDAT\n  org\ne cmp x, #1 wc, wz\nx long 0\n', 'PUB go()\nDAT\n  org\ne cmp x, #1 wcz\nx long 0\n', ''],
  ['PASM2: there is no NR; use the instruction that only tests', 'PUB go()\nDAT\n  org\ne and x, #1 wz, nr\nx long 0\n', 'PUB go()\nDAT\n  org\ne test x, #1 wz\nx long 0\n', ''],
  ['PASM2: an immediate above 511 needs ##', 'PUB go()\nDAT\n  org\ne mov x, #600\nx long 0\n', 'PUB go()\nDAT\n  org\ne mov x, ##600\nx long 0\n', '## makes an AUGS / AUGD instruction in front (4 more bytes, 2 more clocks).'],
  ['PASM2: WAITCNT is the P1\'s', 'PUB go()\nDAT\n  org\ne waitcnt x, #0\nx long 0\n', 'PUB go()\nDAT\n  org\ne waitx ##20_000_000\nx long 0\n', 'WAITX waits D + 2 clocks; for a steady period GETCT / ADDCT1 / WAITCT1.'],
  ['PASM2: PAR is PTRA', 'PUB go()\nDAT\n  org\ne rdlong x, par\nx long 0\n', 'PUB go()\nDAT\n  org\ne rdlong x, ptra\nx long 0\n', ''],
  ['PASM2: JMPRET is the P1\'s', 'PUB go()\nDAT\n  org\ne jmpret x, #e\nx long 0\n', 'PUB go()\nDAT\n  org\ne calld x, #e\nx long 0\n', 'CALL / RET use the cog\'s 8-level stack; CALLD keeps the return address in a register.'],
  ['PASM2: MOVS / MOVD / MOVI are SETS / SETD / SETI (or better: ALTS / ALTD / ALTI)', 'PUB go()\nDAT\n  org\ne movs e, #1\n', 'PUB go()\nDAT\n  org\ne sets e, #1\n', ''],
  ['PASM2: MIN / MAX are FGE / FLE (unsigned), FGES / FLES (signed)', 'PUB go()\nDAT\n  org\ne min x, #1\n  max x, #3\nx long 0\n', 'PUB go()\nDAT\n  org\ne fge x, #1\n  fle x, #3\nx long 0\n', ''],
];
// ── compiles, and does something else: [title, program writing longs at R, how many longs, text(values) => what it says] ──
const R = '  R = $4000\n', hx = v => '$' + (v >>> 0).toString(16).toUpperCase().padStart(8, '0').replace(/(....)(....)/, '$1_$2');
const RUN = [
  ['x ~> 2 is not a shift', 'PUB go() | x\n  x := -16\n  long[R] := x ~> 2\n  long[R+4] := x\n  x := -16\n  long[R+8] := x sar 2\n', 3,
    v => `With x = -16, "x ~> 2" gave ${v[0]} and LEFT x AS ${v[1]}: it is x~ (use x, then clear it) followed by > 2. The arithmetic shift is SAR: "x sar 2" gave ${v[2]}.`],
  ['x <- 1 is not a rotate', 'PUB go() | x\n  x := $8000_0001\n  long[R] := x <- 1\n  long[R+4] := x rol 1\n', 2,
    v => `With x = $8000_0001, "x <- 1" gave ${v[0]}: it is the comparison x < -1 (true is -1). Rotate left is ROL: "x rol 1" gave ${v[1]}.`],
  ['outa[3] is not pin 3', 'PUB go()\n  dira[3] := 1\n  outa[3] := 1\n  waitms(1)\n  long[R] := pinread(3)\n  long[R+4] := outa\n  long[R+8] := dira\n', 3,
    v => `After "dira[3] := 1" and "outa[3] := 1", pin 3 read ${v[0]}, OUTA was ${v[1]} and DIRA ${v[2]}: the index counts REGISTERS on from OUTA / DIRA, so other registers were written.`],
  ['a pin of OUTA is a bit field, .[3]', 'PUB go()\n  dira.[3] := 1\n  outa.[3] := 1\n  waitms(1)\n  long[R] := pinread(3)\n  long[R+4] := outa\n', 2,
    v => `"dira.[3] := 1" and "outa.[3] := 1": pin 3 read ${v[0]}, OUTA was ${v[1]}. Simpler, and it sets the direction too: pinhigh(3), pinlow(3), pinwrite(7..0, value), pintoggle(3).`],
  ['2.5 * 2 is not 5.0', 'PUB go() | x\n  x := 2.5 * 2\n  long[R] := x\n  long[R+4] := 2.5 *. 2.0\n  long[R+8] := round(2.5 *. 2.0)\n', 3,
    v => `"2.5 * 2" gave ${hx(v[0])}: * multiplied the float's bit pattern as an integer. Float operators have a dot: "2.5 *. 2.0" gave ${hx(v[1])} (5.0 as a float), and round() of it ${v[2]}. Variables have no type: a float is 32 bits you must use float operators on (+. -. *. /. <. and so on, float(), round(), trunc()).`],
  ['an IF with nothing indented under it', 'PUB go() | x, y\n  x := 0\n  y := 0\n  if x == 5\n  y := 1\n  long[R] := y\n', 1,
    v => `"if x == 5" with the next line at the SAME indent: y was ${v[0]} though x was 0. The IF had an empty body and the line ran always. Indentation is the block structure; nothing warns.`],
  ['_xinfreq without _clkfreq', '', 1,
    v => `A program with the P1's "_xinfreq = 5_000_000" and no _clkfreq ran with clkfreq = ${v[0].toLocaleString('en-US')}. Give "_clkfreq = 200_000_000" (or the rate wanted) and nothing else: every program on this page has it and runs at it. "_clkmode = xtal1 + pll16x" does not compile ("Undefined symbol").`, 'CON R = $4000\n  _xinfreq = 5_000_000\nPUB go()\n  long[R] := clkfreq\n'],
  ['an array index is not checked', 'VAR byte b[4]\n  byte c\nPUB go()\n  b[4] := 7\n  long[R] := c\n', 1,
    v => `"b[4] := 7" on "VAR byte b[4]" put ${v[0]} into the next variable, c. No bounds are checked, in VAR, DAT or locals.`],
  ['ENCOD, DECOD, ABS, REV, SIGNX as they are', 'PUB go()\n  long[R] := encod 32\n  long[R+4] := decod 5\n  long[R+8] := abs -5\n  long[R+12] := $1234 rev 15\n  long[R+16] := $FF signx 7\n', 5,
    v => `encod 32 = ${v[0]} (the P1's >| 32 was 6), decod 5 = ${v[1]}, abs -5 = ${v[2]}, $1234 rev 15 = ${hx(v[3])} (the low 16 bits reversed), $FF signx 7 = ${v[4]}.`],
  ['division, remainder, shifts', 'PUB go()\n  long[R] := -7 / 2\n  long[R+4] := -7 // 2\n  long[R+8] := $FFFF_FFF9 +/ 2\n  long[R+12] := 1 << 33\n  long[R+16] := 3 == 3\n', 5,
    v => `-7 / 2 = ${v[0]}, -7 // 2 = ${v[1]} (signed; the remainder has the dividend's sign); unsigned is +/ and +//: $FFFF_FFF9 +/ 2 = ${hx(v[2])}. A shift count is taken modulo 32: 1 << 33 = ${v[3]}. True is ${v[4]}.`],
  ['SCA and SCAS', 'PUB go()\n  long[R] := $4000_0000 sca 12\n  long[R+4] := $4000_0000 scas 12\n  long[R+8] := -12 scas $4000_0000\n', 3,
    v => `$4000_0000 sca 12 = ${v[0]} (the unsigned 64-bit product >> 32); $4000_0000 scas 12 = ${v[1]} and -12 scas $4000_0000 = ${v[2]} (the signed product >> 30: $4000_0000 is 1.0).`],
  ['PASM2: JMP #label - with the #', 'VAR long n\nPUB go()\n  coginit(COGEXEC_NEW, @e, @n)\n  waitms(2)\n  long[R] := n\nDAT\n  org\ne   mov c, #0\nlp  add c, #1\n    wrlong c, ptra\n    jmp #lp\nc   long 0\n', 1,
    v => `A cog counting in a loop that ends "jmp #lp" had counted to ${v[0].toLocaleString('en-US')} after 2 ms.`],
  ['PASM2: JMP label without the # jumps somewhere else', 'VAR long n\nPUB go()\n  coginit(COGEXEC_NEW, @e, @n)\n  waitms(2)\n  long[R] := n\nDAT\n  org\ne   mov c, #0\nlp  add c, #1\n    wrlong c, ptra\n    jmp lp\nc   long 0\n', 1,
    v => `The same with "jmp lp": it counted to ${v[0]} and was gone. Without # the operand is a REGISTER whose contents are the address (here the instruction at lp itself, read as a number). It compiles without a word. The same holds for CALL, DJNZ, TJZ and every branch.`],
];
// ── the habits the pitfalls page calls right: each must compile ──
const OK = [
  'PUB go() | x, y\n  x++\n  x--\n  x += 2\n  y := x~\n  y := x~~\n  y := x > 2 ? 1 : 0\n  if x && y or !!x\n    x := 0\n',
  'PUB go() | t\n  pinhigh(56)\n  pinlow(7..0)\n  pintoggle(56 addpins 7)\n  pinwrite(7..0, $A5)\n  t := pinread(0)\n  pinfloat(1)\n  waitms(1)\n  waitus(10)\n  t := getct()\n  waitct(t += clkfreq / 10)\n  debug("x", udec(t))\n',
  'PUB go()\n  send := @out\n  send("hi", 13)\nPRI out(c)\n  pinwrite(7..0, c)\n',
  'PUB go()\n  coginit(COGEXEC_NEW, @e, 0)\nDAT\n  org\ne   cmp x, #1 wcz\n  if_c_and_z mov x, #1\n:a  djnz x, #:a\n.b  tjz x, #.b\n    tjnz x, #e\n    muxc x, #1\n    cmpsub x, #1 wc\n    rep #1, #4\n    nop\n    call #s\n    jmp #e\ns   ret\nx   long 0\ny   res 1\n    fit 496\n    orgh\nh   long 0\n',
];
async function make() {
  const say = async (src, files) => { try { await compile(src); return null; } catch (e) { const l = String(e.message).split('\n').find(x => /:error:/.test(x)) || String(e.message); const m = /:(\d+):error:([^\r\n]*)/.exec(l); return m ? { line: +m[1] - 1, text: m[2].replace(/\s*\(m\d+\)\s*$/, '').trim() } : { line: 0, text: l.trim() }; } };      // (line: within the body - the CON line is the file's first)
  const errs = [];
  for (const [title, wrong, right, note] of ERR) {
    const w = await say(body(wrong)), r = await say(body(right));
    if (!w) throw new Error('compiles, but was listed as an error: ' + title);
    if (r) throw new Error('the cure does not compile (' + r.text + '): ' + title);
    errs.push({ title, wrong, right, note, msg: w.text, line: w.line });
  }
  for (const src of OK) { const r = await say(body(src)); if (r) throw new Error('a habit the page calls right does not compile (' + r.text + '):\n' + src); }
  const runs = [];
  for (const [title, src, n, text, whole] of RUN) {
    const full = whole || H + R + src, r = await compile(full), p = new P2Sim(); p.load(new Uint8Array(r.binary)); p.run(12e6);
    runs.push({ title, src: whole || src, text: text(Array.from({ length: n }, (_, i) => p.rdL(0x4000 + i * 4) | 0)) });
  }
  const ind = t => t.replace(/\n$/, '').split('\n').map(l => '    ' + l).join('\n'), ver = (await compile(H + 'PUB go()\n')).output ? '' : '';
  const lineOf = e => e.wrong.split('\n')[e.line - 1] !== undefined ? e.wrong.split('\n')[e.line - 1].trim() : '';
  // ── pitfalls: short, for the prompt ──
  let pit = `# Spin2 / PASM2 pitfalls: what a P1 or C habit does here (compiled and run, not remembered)

Category: Guides. Aliases: pitfalls, mistakes, gotchas, P1 to P2, Spin 1, porting, migration, common errors.

Made by tools/gen-p2-guides.js: every line on the left below was refused by the PNut-TS in this app, every line
on the right compiles, and every value was read from a run on the simulator. If your memory of Spin2 differs from this page, the page is right.
The cures all compile. guides/compiler-errors.md has the same by message, with whole programs.

## Does not compile (the line as written -> what to write)

`;
  for (const e of errs) pit += `- ${lineOf(e)}   ->   ${e.right.split('\n').filter(l => !e.wrong.split('\n').includes(l)).map(l => l.trim()).slice(0, 2).join(' / ')}     ${e.title}.${e.note ? ' ' + e.note : ''}\n`;
  pit += `\n## Compiles, and does something else (measured)\n\n`;
  for (const r of runs) pit += `- ${r.title.toUpperCase()}. ${r.text}\n`;
  pit += `
## Habits that are right in Spin2 (each was compiled)

- x++, x--, x += 2, x~ (use, then clear), x~~ (use, then set to -1), a ? b : c, && || and AND OR, !! (logical not).
- pinhigh / pinlow / pintoggle / pinwrite drive a pin or a range (7..0, or 56 addpins 7); pinread reads, pinfloat
  lets go. waitms / waitus / waitct. getct(). send(...) through a method pointer. debug(...)
  makes code only when compiled with DEBUG (the toolbar's DEBUG box): without it the line is nothing.
- PASM2 keeps IF_C_AND_Z and its kin, :local labels (also .local), CALL #sub with a plain RET, TJZ / TJNZ / DJNZ,
  MUXC and friends, CMPSUB, REP, RES and FIT. An ORG starts cog code; ORGH hub code.
`;
  // ── compiler errors: by message ──
  const by = new Map(); for (const e of errs) { if (!by.has(e.msg)) by.set(e.msg, []); by.get(e.msg).push(e); }
  let ce = `# PNut-TS compiler messages: what each really means, with the cure

Category: Guides. Aliases: compiler error, error message, syntax error, will not compile, ${[...by.keys()].map(k => k.replace(/"/g, '')).join(', ')}.

Made by tools/gen-p2-guides.js: each message below was produced by compiling the "wrong" text shown with the PNut-TS
in this app, and each cure compiles. PNut-TS stops at the first error and its messages name what the parser wanted
next, not what you did - so the same few messages cover very different mistakes. Find the message, then the line
that looks like yours. (Each program starts with CON _clkfreq = 200_000_000.)

`;
  for (const [msg, list] of [...by].sort((a, b) => b[1].length - a[1].length)) {
    ce += `## ${msg}\n\n`;
    for (const e of list) ce += `${e.title}.${e.note ? ' ' + e.note : ''}\n\n  wrong (line ${e.line}: ${lineOf(e)}):\n\n${ind(e.wrong)}\n\n  right:\n\n${ind(e.right)}\n\n`;
  }
  ce += `## Compiles without a message, and is wrong\n\nSee guides/pitfalls.md, "Compiles, and does something else": ${runs.map(r => r.title).join('; ')}.\n`;
  const js = `// MADE BY tools/gen-p2-guides.js - do not edit: change the cases there and run it. Two pages of the assistant's P2\n// knowledge, each line of them produced by compiling with the vendored PNut-TS or by a run on src/p2sim.js.\n// tests/app-guide-checks.js runs the tool with --check: the suite fails if these pages are no longer what the\n// compiler and the simulator give.\nObject.assign(window.P2KB_EXTRA, {\n'guides/pitfalls.md': ${JSON.stringify(pit)},\n'guides/compiler-errors.md': ${JSON.stringify(ce)},\n});\n`;
  return { js, pit, ce, errs: errs.length, runs: runs.length, msgs: by.size };
}
module.exports = make;
if (require.main === module) make().then(r => {
  const f = path.join(root, 'src', 'kb-gen.js');
  if (process.argv.includes('--check')) { const same = fs.existsSync(f) && fs.readFileSync(f, 'utf8') === r.js; console.log(same ? 'src/kb-gen.js is what the compiler and simulator give' : 'src/kb-gen.js DIFFERS: run node tools/gen-p2-guides.js'); process.exit(same ? 0 : 1); }
  fs.writeFileSync(f, r.js); console.log(`src/kb-gen.js: ${r.errs} mistakes that do not compile (${r.msgs} different messages), ${r.runs} measured runs; pitfalls ${r.pit.length} chars, compiler-errors ${r.ce.length} chars`);
}).catch(e => { console.error(String(e.message || e)); process.exit(1); });
