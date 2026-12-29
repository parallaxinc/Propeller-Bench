// Eight small benchmarks as Spin2 bytecode and compiled, in clocks (the P2 simulator, timing held to a P2 Edge).
// node tools/spasm/p2/bench.js [hub]     (hub: every method forced to hub-exec)
const { both } = require('./diff.js');
const wrap = (vars, body, more) => `CON _clkfreq = 20_000_000\nVAR\n${vars}\nPUB go() | i, j, k, t, x, y, n\n  t := getct()\n${body}\n  long[$40FF4] := getct() - t\n  long[$40FF0] := $600D\n  repeat\n${more || ''}`;
const B = {
  'sieve of 2240 bits': wrap('  byte flags[2240]', `  bytefill(@flags, 1, 2240)
  repeat i from 2 to 47
    if flags[i]
      j := i * i
      repeat while j < 2240
        flags[j] := 0
        j += i
  repeat i from 2 to 2239
    if flags[i]
      n++
  long[$40000] := n`),
  'fibonacci loop': wrap('  long q', `  repeat k from 1 to 40
    x := 0
    y := 1
    repeat i from 1 to 40
      n := x + y
      x := y
      y := n
  long[$40000] := y`),
  'bubble sort of 40': wrap('  long a[40]', `  x := 12345
  repeat i from 0 to 39
    x := x * 1103515245 + 12345
    a[i] := x >> 16 & $7FFF
  repeat i from 0 to 38
    repeat j from 0 to 38 - i
      if a[j] > a[j + 1]
        a[j], a[j + 1] := a[j + 1], a[j]
  long[$40000] := a[0]
  long[$40004] := a[39]
  long[$40008] := a[20]`),
  'multiply and divide': wrap('  long q', `  x := 7
  repeat i from 1 to 1000
    x := (x * i + 12345) / 7 + i // 13
  long[$40000] := x`),
  'number to text': wrap('  byte buf[16]\n  long sum', `  repeat i from 1 to 200
    dec(i * 7919)
  long[$40000] := sum`, `PRI dec(v) | d, p
  d := 1_000_000_000
  p := 0
  repeat 10
    if v >= d or d == 1
      buf[p++] := v / d // 10 + "0"
    d /= 10
  buf[p] := 0
  sum += strsize(@buf) + buf[0]
`),
  'method calls': wrap('  long q', `  repeat i from 1 to 1000
    x += sum2(i, x) + twice(i)
  long[$40000] := x`, `PRI sum2(a, b) : r
  return a + b
PRI twice(a) : r
  r := a << 1
`),
  'pin toggles and bit work': wrap('  long q', `  x := $1234_5678
  repeat i from 0 to 999
    pinw(8, x & 1)
    if x.[3]
      pint(9)
    x := x ror 1 ^ i
    n += ones x
  long[$40000] := n + x`),
  'floating point (a series)': wrap('  long q', `  x := 0.0
  y := 1.0
  repeat i from 1 to 300
    x := x +. 1.0 /. (float(i) *. float(i))
    y := y *. 1.01
    if y >. 10.0
      y := fsqrt y
  long[$40000] := round(x *. 1000.0) + round(y *. 1000.0)`),
};
module.exports = { B };
if (require.main === module) (async () => { const hub = process.argv.includes('hub'); console.log((hub ? 'every method hub-exec' : 'methods in the LUT / cog') + '\n' + 'benchmark'.padEnd(28) + 'bytecode'.padStart(10) + 'compiled'.padStart(10) + '   faster');
  for (const [name, src] of Object.entries(B)) { const r = await both(src, { max: 400e6, n: 4, copts: hub ? { hub: 'all' } : {} });
    if (r.error || r.invalid) { console.log(name.padEnd(28) + ' ' + (r.error || r.invalid)); continue; }
    console.log(name.padEnd(28) + String(r.clocksA).padStart(10) + String(r.clocksB).padStart(10) + (r.clocksA / r.clocksB).toFixed(1).padStart(8) + 'x' + (r.ok ? '' : '   RESULTS DIFFER ' + r.diffs.join(' '))); } })();
