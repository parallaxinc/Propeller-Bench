// Random Spin expressions and statements, run as bytecode and as compiled PASM (tools/spasm/diff.js).
// node tools/spasm/fuzz.js [programs] [seed]
const { both } = require('./diff.js'); const fs = require('fs');
let seed = +(process.argv[3] || 1); const rnd = n => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; }, pick = a => a[rnd(a.length)];
const VALS = ['0', '1', '-1', '2', '3', '7', '31', '32', '33', '255', '256', '$7FFF_FFFF', '$8000_0000', '-2', '100', '$FFFF', '$1234_5678', '-12345', '5', '16'];
const LOC = ['a', 'b', 'c', 'd'], GL = ['gl', 'gw', 'gb', 'ga[1]', 'ga[c & 3]', 'gbb[b & 3]', 'gww[1]', 'outa[11..8]', 'outa[c & 7]', 'dira[15..13]', 'outa[16..19]', 'outa[20 + (c & 3)..17 + (a & 7)]', 'dira[d & 31..b & 31]', 'outa[(b & 7) + 8..12]', 'dira[20]', 'ina[9]', 'ina[14..12]', 'frqa', 'spr[10 + (b & 1)]', 'spr[11]'];
const BINOPS = ['+', '-', '*', '/', '//', '**', '<<', '>>', '~>', '<-', '->', '><', '&', '|', '^', '#>', '<#', '<', '>', '==', '<>', '=<', '=>', 'and', 'or'];
const UN = ['-', '!', '||', '|<', '>|', '^^', 'not '];
const num = () => rnd(3) ? pick(VALS) : String(rnd(2) ? rnd(1000) : -rnd(100000));
const lv = () => { for (;;) { const x = rnd(3) ? pick(LOC) : pick(GL); if (!/^ina/.test(x)) return x; } }, rv = () => rnd(3) ? pick(LOC) : pick(GL);
function expr(d) {
  const r = rnd(d <= 0 ? 3 : 14);
  if (r === 0) return num(); if (r < 3) return rv();
  if (r < 9) return `(${expr(d - 1)} ${pick(BINOPS)} ${expr(d - 1)})`;
  if (r === 9) return `(${pick(UN)}${expr(d - 1)})`;
  if (r === 10) return `(${lv()} ${pick([':=', '+=', '-=', '&=', '|=', '^=', '<<=', '>>=', '*=', '/=', '#>=', '<#=', '~>=', '><='])} ${expr(d - 1)})`;
  if (r === 11) return rnd(2) ? `(${lv()}${pick(['++', '--', '~', '~~', '?'])})` : `(${pick(['++', '--', '~', '~~', '?'])}${lv()})`;
  if (r === 12 && rnd(2)) return `${pick(['lookup', 'lookupz', 'lookdown', 'lookdownz'])}(${expr(d - 1)} & ${pick([3, 15, 255])}: ${num()}, ${pick(['$100..$10000000', '9..2', 'a & 15..b & 31', '(c & 7)..40', '-3..d & 3'])}, ${rnd(2) ? expr(0) : num()}, ${pick(['0..5', 'b & 7..a & 7', '70'])})`;
  if (r === 12) return `${pick(['lookup', 'lookupz'])}(${expr(d - 1)} & 3: ${num()}, ${num()}, ${rnd(2) ? expr(0) : num()})`;
  return `f${rnd(3)}(${expr(d - 1)}, ${expr(d - 1)})`;
}
function program() {
  let s = 'VAR\n  long gl, ga[4]\n  word gw, gww[4]\n  byte gb, gbb[4]\nPUB main | a, b, c, d, i\n';
  s += `  a := ${num()}\n  b := ${num()}\n  c := ${num()}\n  d := ${num()}\n  gl := ${num()}\n  gw := ${num()}\n  gb := ${num()}\n  repeat i from 0 to 3\n    ga[i] := ${num()} + i\n    gww[i] := ${num()}\n    gbb[i] := ${num()}\n`;
  let k = 0; const n = 4 + rnd(5);
  for (let j = 0; j < n; j++) {
    const r = rnd(14);
    if (r < 6) s += `  long[$7000][${k++}] := ${expr(3)}\n`;
    else if (r === 6) s += `  if ${expr(2)}\n    long[$7000][${k++}] := ${expr(2)}\n  else\n    long[$7000][${k++}] := ${expr(2)}\n`;
    else if (r === 7) s += `  repeat i from ${num()} & 7 to ${num()} & 15 step ${rnd(3) + 1}\n    ${lv()} += ${expr(1)} + i\n  long[$7000][${k++}] := i\n`;
    else if (r === 8) s += `  repeat ${rnd(4)}\n    ${lv()} := ${expr(2)}\n`;
    else if (r === 9) s += `  repeat i from 0 to ${rnd(5)}\n    ga[i & 3] := ga[(i + 1) & 3] + ${lv()}\n    if ${expr(1)}\n      next\n    gbb[i & 3] += ${expr(1)}\n    if i == ${rnd(6)}\n      quit\n  long[$7000][${k++}] := i\n`;
    else if (r === 10) s += `  c := ${rnd(6)}\n  repeat while c > 0\n    c--\n    long[$7400][c & 7] := ${expr(1)}\n    word[$7440][c] := ${lv()}\n    byte[$7460][b & 7] := c\n    repeat i from 3 to 1\n      gww[i] ^= gww[i - 1] + c\n  long[$7000][${k++}] := long[$7400][2] + word[$7440][1] + byte[$7460][b & 7]\n`;
    else if (r === 11) s += `  i := 0\n  repeat\n    i += ${rnd(3) + 1}\n    ${lv()} ^= i * ${rnd(9)}\n  until i > ${rnd(9)} or ${expr(1)}\n  long[$7000][${k++}] := i\n`;
    else if (r === 12) s += `  longfill(@ga, ${num()}, ${rnd(5)})\n  bytemove(@gbb, @ga + ${rnd(3)}, ${rnd(5)})\n  wordfill(@gww[1], ${expr(1)}, 2)\n  long[$7000][${k++}] := strsize(string("ab${rnd(9)}c")) + lookdown(${expr(1)} & 7: 3, 5, 0, 7) + lookdownz(b & 3: 2, 1)\n`;
    else s += `  case ${expr(1)} & 7\n    0, 3: ${lv()} := ${expr(1)}\n    4..6: ${lv()} := ${expr(1)}\n    other: ${lv()} := ${expr(1)}\n`;
  }
  s += `  long[$7000][${k++}] := a\n  long[$7000][${k++}] := b\n  long[$7000][${k++}] := c\n  long[$7000][${k++}] := d\n  long[$7000][${k++}] := gl\n  long[$7000][${k++}] := gw\n  long[$7000][${k++}] := gb\n`;
  s += `  long[$7000][${k++}] := frqa\n  long[$7000][${k++}] := frqb\n`;
  s += `  long[$7000][${k++}] := outa\n  long[$7000][${k++}] := dira\n  long[$7000][${k++}] := ina & $FFFFFF\n`;
  s += `  repeat i from 0 to 3\n    long[$7000][${k} + i] := ga[i]\n    long[$7000][${k + 4} + i] := gww[i]\n    long[$7000][${k + 8} + i] := gbb[i]\n`;
  s += '  long[$7FF0] := $600D\n  repeat\n';
  s += 'PRI f0(x, y)\n  return x - y * 3\nPRI f1(x, y) : r\n  r := x\n  if y & 1\n    r ^= y\n  gl += 1\nPRI f2(x, y) | t\n  t := x & 15\n  repeat t\n    y += 3\n  return y\n';
  return s;
}
const N = +(process.argv[2] || 20); let bad = 0, errs = {};
for (let k = 0; k < N; k++) {
  const src = program(), r = both(src, { max: 30e6, copts: process.env.BIG ? { big: +process.env.BIG } : process.env.HUB ? { hub: process.env.HUB === 'all' ? 'all' : process.env.HUB.split(',') } : undefined });
  if (r.invalid) { errs.invalid = (errs.invalid || 0) + 1; if (process.argv.includes('-i')) console.log(r.invalid, '\n' + src.split('\n')[+r.invalid.match(/(\d+):/)[1] - 1]); continue; }
  if (r.error) { const key = r.error.replace(/line \d+: /, '').slice(0, 90); errs[key] = (errs[key] || 0) + 1; if (/assemble/.test(r.error) || process.argv.includes('-v')) { fs.writeFileSync(`/tmp/fz-err-${k}.spin`, src); if (r.pasm) fs.writeFileSync(`/tmp/fz-err-${k}.pasm.spin`, r.pasm); } continue; }
  if (!r.ok && r.diffs.length === 2 && /bytecode did not finish/.test(r.diffs[0]) && /PASM did not finish/.test(r.diffs[1])) { errs['never ends, in both (the generator made an endless loop)'] = (errs['never ends, in both (the generator made an endless loop)'] || 0) + 1; continue; }
  if (!r.ok) { bad++; fs.writeFileSync(`/tmp/fz-${k}.spin`, src); fs.writeFileSync(`/tmp/fz-${k}.pasm.spin`, r.pasm); console.log('DIFFERENT', k, r.diffs.slice(0, 3).join(' | ')); }
}
console.log(`${N} programs: ${bad} different`, JSON.stringify(errs, null, 1));
