// gen-g: a third wide set of Spin2 operations (pins, floats, CORDIC, method pointers, SEND, strings, inline PASM, CASE_FAST,
// REPEAT with a step ...), each twice at different alignments, timed at 1, 2, 3 and 64 iterations.
// node tests/tq/gen-g.js <outdir> <first seed> [cog]     cog: run the loops in that cog (cogspin), 0 = the boot cog
const path = require('path'), fs = require('fs'); const { compile } = require(path.resolve(__dirname, '..', 'simrun.js'));
const bodies = [
 ['waitus(3)'],
 ['wypin(20, i)', 'k += rdpin(20)'],
 ['wrpin(21, 0)', 'wxpin(21, i)', 'akpin(21)'],
 ['k += rqpin(22)', 'pinfloat(22)'],
 ['k := locktry(0)', 'lockrel(0)'],
 ['case i & 3', '  0: k += 3', '  1: k -= 2', '  2: k ^= 5', '  other: k++'],
 ['case i', '  1..3: k++', '  4, 9, 20..30: k--', '  other: k := 0'],
 ['k := lookup(i & 3: 5, 3, 1, 7, 2) + lookupz(i & 3: 9, 8, 7, 6)'],
 ['repeat 3', '  k++'],
 ['j := 0', 'repeat while j < 3', '  j++'],
 ['k := muldiv64(i, 1_000_003, 7 + i)'],
 ['a, b := polxy(i * 50, i << 24)', 'k := a - b'],
 ['k := qlog(i + 1) + qexp(i << 20)'],
 ['f := fsqrt(float(i)) *. f', 'k := f <. 2.0', 'f := 1.5'],
 ['k := sqrt(i * 1000) + abs(-i)'],
 ['k := \\Ab(i)'],
 ['k := getms() & 0', 'k += getsec() & 0'],
 ['a := string("hello")', 'k += byte[a][i & 3]'],
 ['k := Deep1(i)'],
 ['bytefill(@destData, i, 37)', 'wordfill(@destData + 40, i, 9)', 'wordmove(@destData + 80, @destData + 41, 9)'],
 ['k := i // 7 + i / 3 + (i +/ 5) + (i +// 3)'],
 ['k := (i #> 3 <# 9) + (k zerox 4)', 'k := k sar 2 + (k ror 3) + (k rol 5)'],
 ['k := (k and i) or (k xor i)', 'k := not k'],
 ['sourceData[i & 15] := destData[i & 7]++', '--destData[i & 3]'],
 ['a := @destData', 'long[a] += word[a + 2]~~', 'byte[a + 9]~'],
 ['k, a := a, k', 'k, a, b := Three(i)'],
 ['k := ones i + (i addbits 3) + (i addpins 2)'],
 ['pinstart(23, P_OE, 5, i)', 'pinclear(23)'],
 ['k := sq.byte[i & 3] + sq.word[i & 1]', 'sq.byte[1] := i'],
 ['if k > 5 and i < 9', '  k -= 3', 'ifnot i & 1', '  k++', 'repeat j from 0 to 2', '  if j == 1', '    next', '  if k == 99', '    quit', '  k++'],
];
function src(seed, cog) {
  let s = '{Spin2_v45}\nCON\n  _clkfreq = 200_000_000\nVAR\n  LONG sourceData[80], destData[80], k, a, b, j, f, mp, sq, cnt\n  LONG stk[64*8]\n\n';
  const N = 10, set = (seed % 6) * 5, body = 'Run';
  if (cog) { s += 'PUB Main()\n'; for (let q = 1; q < cog; q++) s += `  cogspin(NEWCOG, Idle(), @stk[${q * 64}])\n`; s += '  cogspin(NEWCOG, Run(), @stk)\n  repeat\n\nPRI Idle()\n  repeat\n    waitms(1000)\n\nPRI Run() | r, n\n'; }
  else s += 'PUB Main() | r, n\n';
  s += '  mp := @Helper1\n  send := @Sink\n';
  for (let q = 0; q < N; q++) s += `  debug("TQ ${seed} ${q} ", udec_(L${q}(1)), " ", udec_(L${q}(2)), " ", udec_(L${q}(3)), " ", udec_(L${q}(64)))\n`; s += '  debug("BENCH DONE")\n\n';
  s += 'PRI Ab(x) : r\n  if x & 1\n    abort x\n  return x * 2\n\nPRI Deep1(x) : r\n  return Deep2(x + 1) + 1\n\nPRI Deep2(x) : r\n  return Deep3(x, x) * 2\n\nPRI Deep3(x, y) : r\n  return x - y + 3\n\nPRI Three(x) : p, q, r\n  return x, x + 1, x + 2\n\nPRI Helper1(x) : r\n  r := x + 7\n\nPRI Sink(ch)\n  cnt += ch\n\nPRI Fib(x) : r\n  if x < 2\n    return x\n  return Fib(x - 1) + Fib(x - 2)\n\nPRI Helper3(x, y, z) : r\n  r := x * 5 + long[z][x & 7] - y\n\nPRI Two2(x, y) : r | u, v\n  u, v := x + y, x - y\n  r := u * v\n\nPRI abc(x) | t1, t2[4]\n  t2[x & 3] := x\n  cnt += t2[0]\n\n';
  for (let q = 0; q < N; q++) { const bd = bodies[(set + (q % 5)) % bodies.length], pad = (q * 3 + seed * 5 + (q >= 5 ? 2 : 0)) % 9;
    s += `PRI L${q}(n) : e | i, t, u\n`; for (let x = 0; x < pad; x++) s += '  k++\n'; s += '  t := getct()\n  repeat i from 1 to n\n'; for (const l of bd) s += '    ' + l + '\n'; s += '  e := getct()-t\n\n'; }
  s += 'DAT\nstr1 byte "Propeller 2 timing",0\nstr2 byte "Propeller 2 timinG",0\n';
  return s; }
(async () => { const out = process.argv[2], first = +process.argv[3] || 92, cog = +process.argv[4] || 0; for (let seed = first; seed < first + 6; seed++) { const s = src(seed, cog); fs.writeFileSync(path.join(out, `tq${seed}.spin2`), s); try { const r = await compile(s, { debug: true }); fs.writeFileSync(path.join(out, `tq${seed}.binary`), Buffer.from(r.binary)); console.log('tq' + seed, r.binary.length); } catch (e) { console.log('tq' + seed, 'ERR', e.message.slice(0, 300)); } } })();
