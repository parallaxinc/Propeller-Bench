// gen-d: timed Spin2 loops over a wide set of operations (the fills and moves, divide, strings, CASE, LOOKUP, calls with
// several parameters and results, nested loops, CORDIC, bit fields ...), each body twice at different alignments,
// each timed at 1, 2, 3 and 64 iterations. node tests/tq/gen-d.js <outdir> <first seed>
const path = require('path'), fs = require('fs'); const { compile } = require(path.resolve(__dirname, '..', 'simrun.js'));
const custom = process.argv[4] ? JSON.parse(require('fs').readFileSync(process.argv[4], 'utf8')) : null;
const bodies = custom || [
 ['bytefill(@destData, i, 37)'],
 ['bytefill(@destData+1, i, 3)', 'longfill(@sourceData, k, 5)'],
 ['bytemove(@destData+1, @sourceData+2, 29)'],
 ['longmove(@destData, @sourceData, 7)', 'wordmove(@destData+2, @sourceData, 5)'],
 ['k := (k + i * 7919) / (i + 3)'],
 ['k += i // 10', 'byte[@destData+7][1] := 48 + (i // 10)'],
 ['k := strsize(@str1) + k'],
 ['k += strcomp(@str1, @str2)'],
 ['case i & 3', '  0: k++', '  1: k--', '  other: k ^= i'],
 ['k := lookupz(i & 3: 5, 7, 11, 13) + k'],
 ['k := Helper3(i, k, @sourceData)'],
 ['a, b := Two(i)', 'k += a - b'],
 ['repeat j from 0 to 3', '  byte[@destData][j] := byte[@sourceData][j]'],
 ['k := i', 'repeat while k & 3', '  k++'],
 ['k := abs(k - i) <# 1000 #> 5', 'k := sqrt(k * i)'],
 ['k := k.[7..4] + i', 'k.[3..0] := i'],
 ['k := muldiv64(k | 1, i, 7)'],
 ['byte[@destData + (i & 31)] := byte[@sourceData + (i & 15)] ^ i'],
 ['if k > i and i < 100 or k == 3', '  k++'],
 ['k := (k rol 3) ^ (i sar 1) + (k zerox 15)'],
 ['sourceData[i & 15] := -destData[i & 7]'],
 ['k += byte[string("abc")][i & 1]'],
 ['k := long[@sourceData][i & 7]++', 'destData[3]--'],
 ['word[@destData+1] := word[@sourceData+3] << 2'],
 ['bytefill(@destData, $5A, 264)'],
 ['k := EqualBytes(@sourceData, @destData, 9)'],
 ['k := k * i + (k >> 5)', 'k := k +/ 7 + k +// 5'],
 ['p := @destData + 4', 'long[p] := i', 'k := byte[p++] + word[p]'],
 ['k := not k', 'k := k ? i : -i', 'k := encod (k | 1) + ones i'],
 ['repeat 3', '  k += i'],
];
function src(seed) {
  let s = '{Spin2_v45}\nCON\n  _clkfreq = 200_000_000\nVAR\n  LONG sourceData[80], destData[80], k, a, b, j, p\n\nPUB Main() | r, n\n';
  const N = 10, set = custom ? 0 : (seed % 6) * 5;
  for (let q = 0; q < N; q++) s += `  debug("TQ ${seed} ${q} ", udec_(L${q}(1)), " ", udec_(L${q}(2)), " ", udec_(L${q}(3)), " ", udec_(L${q}(64)))\n`; s += '  debug("BENCH DONE")\n\n';
  s += 'PRI Helper3(x, y, z) : r\n  r := x * 5 + long[z][x & 7] - y\n\nPRI Two(x) : u, v\n  u := x + 1\n  v := x >> 1\n\nPRI EqualBytes(m, n, c) : ok | q\n  repeat q from 0 to c-1\n    if byte[m][q] <> byte[n][q]\n      return 0\n  return 1\n\n';
  for (let q = 0; q < N; q++) { const bd = bodies[(set + (q % 5)) % bodies.length], pad = (q * 3 + seed * 5 + (q >= 5 ? 2 : 0)) % 9;
    s += `PRI L${q}(n) : e | i, t\n`; for (let x = 0; x < pad; x++) s += '  k++\n'; s += '  t := getct()\n  repeat i from 1 to n\n'; for (const l of bd) s += '    ' + l + '\n'; s += '  e := getct()-t\n\n'; }
  s += 'DAT\nstr1 byte "Propeller 2 timing",0\nstr2 byte "Propeller 2 timinG",0\n';
  return s; }
(async () => { const out = process.argv[2], first = +process.argv[3] || 31; for (let seed = first; seed < first + (custom ? +process.argv[5] || 1 : 6); seed++) { const s = src(seed); fs.writeFileSync(path.join(out, `tq${seed}.spin2`), s); const r = await compile(s, { debug: true }); fs.writeFileSync(path.join(out, `tq${seed}.binary`), Buffer.from(r.binary)); console.log('tq' + seed, r.binary.length); } })().catch(e => console.log('ERR', e.message.slice(0, 600)));
