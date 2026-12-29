// gen-f: a second wide set of Spin2 operations (pins, floats, CORDIC, method pointers, SEND, strings, inline PASM, CASE_FAST,
// REPEAT with a step ...), each twice at different alignments, timed at 1, 2, 3 and 64 iterations.
// node tests/tq/gen-f.js <outdir> <first seed> [cog]     cog: run the loops in that cog (cogspin), 0 = the boot cog
const path = require('path'), fs = require('fs'); const { compile } = require(path.resolve(__dirname, '..', 'simrun.js'));
const bodies = [
 ['pinhigh(8)', 'pinlow(8)'],
 ['pinwrite(9 addpins 3, i)', 'k += pinread(9 addpins 3)'],
 ['pintoggle(10)', 'k += pinread(10)'],
 ['f := float(i) *. 1.5 +. f', 'k := trunc(f)'],
 ['f := f /. 3.0 -. float(k & 15)', 'k += round(f) & 7'],
 ['a, b := rotxy(i * 1000, k, i << 20)', 'k := a + b'],
 ['a, b := xypol(i * 37, 1000 - i)', 'k += a'],
 ['k := mp(i):1 + k'],
 ['send("A" + (i & 7))'],
 ['strcopy(@destData, @str1, 20)', 'k += byte[@destData + (i & 7)]'],
 ['org', '  add u, i', '  ror u, #3', 'end'],
 ['case_fast i & 3', '  0: k += 3', '  1: k -= 2', '  2: k ^= 5', '  3: k++'],
 ['repeat j from 10 to 0 step 3', '  k += j'],
 ['k := lookdown(i & 7: 5, 3, 1, 7, 2) + k'],
 ['k := Fib(4) + i'],
 ['a := @sourceData', 'k += long[a][i & 3] + word[a][i & 1] + byte[a][i & 7]'],
 ['k := (i < 5) ? k + 1 : k - 1', 'k := k signx 7'],
 ['k := k frac (i + 3)', 'k := k sca (i | 1)'],
 ['longfill(@destData, i, 12)', 'longmove(@sourceData + 4, @destData, 11)'],
 ['k := getct() & 0', 'k := getrnd() & 0', 'k += cogid()'],
 ['k := strsize(@str1 + (i & 7))', 'k += strcomp(@str1, @str1)'],
 ['repeat until k & 1', '  k++', 'k--'],
 ['byte[@destData][i & 31]++', 'word[@destData][i & 15] += i', 'long[@destData][i & 7] -= i'],
 ['k := Two2(i, k)'],
 ['k := (k +< i) + (k <=> i) + (encod k)'],
 ['bytemove(@destData + 3, @destData, 61)'],
 ['k := sq.[10..3] + i', 'sq.[5..2] := k'],
 ['if i & 1', '  k := Helper3(i, k, @sourceData)', 'elseif i & 2', '  k++', 'else', '  k := 0'],
 ['k := decod (i & 31) | bmask (i & 15)', 'k := k rev 31 + qsin(100, i, 64)'],
 ['abc(i)'],
];
function src(seed, cog) {
  let s = '{Spin2_v45}\nCON\n  _clkfreq = 200_000_000\nVAR\n  LONG sourceData[80], destData[80], k, a, b, j, f, mp, sq, cnt\n  LONG stk[64*8]\n\n';
  const N = 10, set = (seed % 6) * 5, body = 'Run';
  if (cog) { s += 'PUB Main()\n'; for (let q = 1; q < cog; q++) s += `  cogspin(NEWCOG, Idle(), @stk[${q * 64}])\n`; s += '  cogspin(NEWCOG, Run(), @stk)\n  repeat\n\nPRI Idle()\n  repeat\n    waitms(1000)\n\nPRI Run() | r, n\n'; }
  else s += 'PUB Main() | r, n\n';
  s += '  mp := @Helper1\n  send := @Sink\n';
  for (let q = 0; q < N; q++) s += `  debug("TQ ${seed} ${q} ", udec_(L${q}(1)), " ", udec_(L${q}(2)), " ", udec_(L${q}(3)), " ", udec_(L${q}(64)))\n`; s += '  debug("BENCH DONE")\n\n';
  s += 'PRI Helper1(x) : r\n  r := x + 7\n\nPRI Sink(ch)\n  cnt += ch\n\nPRI Fib(x) : r\n  if x < 2\n    return x\n  return Fib(x - 1) + Fib(x - 2)\n\nPRI Helper3(x, y, z) : r\n  r := x * 5 + long[z][x & 7] - y\n\nPRI Two2(x, y) : r | u, v\n  u, v := x + y, x - y\n  r := u * v\n\nPRI abc(x) | t1, t2[4]\n  t2[x & 3] := x\n  cnt += t2[0]\n\n';
  for (let q = 0; q < N; q++) { const bd = bodies[(set + (q % 5)) % bodies.length], pad = (q * 3 + seed * 5 + (q >= 5 ? 2 : 0)) % 9;
    s += `PRI L${q}(n) : e | i, t, u\n`; for (let x = 0; x < pad; x++) s += '  k++\n'; s += '  t := getct()\n  repeat i from 1 to n\n'; for (const l of bd) s += '    ' + l + '\n'; s += '  e := getct()-t\n\n'; }
  s += 'DAT\nstr1 byte "Propeller 2 timing",0\nstr2 byte "Propeller 2 timinG",0\n';
  return s; }
(async () => { const out = process.argv[2], first = +process.argv[3] || 71, cog = +process.argv[4] || 0; for (let seed = first; seed < first + 6; seed++) { const s = src(seed, cog); fs.writeFileSync(path.join(out, `tq${seed}.spin2`), s); try { const r = await compile(s, { debug: true }); fs.writeFileSync(path.join(out, `tq${seed}.binary`), Buffer.from(r.binary)); console.log('tq' + seed, r.binary.length); } catch (e) { console.log('tq' + seed, 'ERR', e.message.slice(0, 300)); } } })();
