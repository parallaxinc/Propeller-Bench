// Random Spin2 expressions and statements, run as bytecode and as compiled PASM (tools/spasm/p2/diff.js).
// node tools/spasm/p2/fuzz.js [programs] [seed] [-v]      HUB=all: every method hub-exec     NOREG=1: VARs in memory     FLOAT=1: floating point too     BITS=1: bit fields that are not constant, and that wrap
const { both } = require('./diff.js'); const fs = require('fs');
let seed = +(process.argv[3] || 1); const rnd = n => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; }, pick = a => a[rnd(a.length)];
const VALS = ['0', '1', '-1', '2', '3', '7', '31', '32', '33', '255', '256', '$7FFF_FFFF', '$8000_0000', '-2', '100', '$FFFF', '$1234_5678', '-12345', '5', '16'];
const LOC = ['a', 'b', 'c', 'd'], GL = ['gl', 'gw', 'gb', 'ga[1]', 'ga[c & 3]', 'gbb[b & 3]', 'gww[1]', 'gl2', 'gl.[7..4]', 'a.[3]', 'gw.[9..2]', 'long[$41000][c & 3]', 'byte[$41010][1]', 'word[$41020]', 'dv', 'outa.[11..8]', 'dira.[20]', 'gl.byte[1]', 'gl.[b & 31]'];
if (process.env.BITS) GL.push('gl.[b]', 'gl2.[c..a]', 'a.[b..3]', 'gl.[d & 63]', 'gw.[a]', 'ga[1].[b..c]', 'gl.[3..28]', 'gl2.[1..30]', 'd.[c]', 'long[$41000][c & 3].[a..b]');
const BINOPS = ['+', '-', '*', '/', '//', '+/', '+//', 'sca', 'scas', 'frac', '<<', '>>', 'sar', 'ror', 'rol', 'rev', 'zerox', 'signx', '&', '|', '^', '#>', '<#', 'addbits', 'addpins', '<', '>', '<=', '>=', '==', '<>', '+<', '+>', '+<=', '+>=', '<=>', 'and', 'or', 'xor', '&&', '||', '^^'];
const ASG = [':=', '+=', '-=', '&=', '|=', '^=', '<<=', '>>=', '*=', '/=', '//=', '#>=', '<#=', 'sar=', 'rol=', 'zerox=', 'signx=', 'and=', 'or=', 'rev='];
const UN = ['-', '!', 'abs ', 'encod ', 'decod ', 'bmask ', 'ones ', 'sqrt ', 'not ', '!!'];
const FL = !!process.env.FLOAT;
if (FL) { VALS.push('1.0', '2.5', '-1.5', '0.0', '3.0e3', '1.0e-3', '0.1', '123456.7', '-0.75', '1.0e38', '1.0e-40', '7.0');
  BINOPS.push('+.', '-.', '*.', '/.', '+.', '-.', '*.', '/.', '<.', '>.', '<>.', '==.', '<=.', '>=.', 'pow'); UN.push('-.', 'fabs ', 'fsqrt ', 'log2 ', 'log10 ', 'log ', 'exp2 ', 'exp10 ', 'exp ', 'fabs ', '-.'); }
const num = () => rnd(3) ? pick(VALS) : String(rnd(2) ? rnd(1000) : -rnd(100000));
const lv = () => rnd(3) ? pick(LOC) : pick(GL), rv = lv;
function expr(d) {
  const r = rnd(d <= 0 ? 3 : 16);
  if (r === 0) return num(); if (r < 3) return rv();
  if (FL && d > 0 && !rnd(6)) return `${pick(['float', 'round', 'trunc', 'nan', 'float', 'round'])}(${expr(d - 1)})`;
  if (r < 9) return `(${expr(d - 1)} ${pick(BINOPS)} ${expr(d - 1)})`;
  if (r === 9) return `(${pick(UN)}${expr(d - 1)})`;
  if (r === 10) return `(${lv()} ${pick(ASG)} ${expr(d - 1)})`;
  if (r === 11) return rnd(2) ? `(${lv()}${pick(['++', '--'])})` : `(${pick(['++', '--', '??'])}${lv()})`;
  if (r === 12) return `${pick(['lookup', 'lookupz'])}(${expr(d - 1)} & 3: ${num()}, ${num()}, ${rnd(2) ? expr(0) : num()})`;
  if (r === 13) return `(${expr(d - 1)} ? ${expr(d - 1)} : ${expr(d - 1)})`;
  if (r === 14) return `(${lv()} \\ ${expr(d - 1)})`;
  return `f${rnd(3)}(${expr(d - 1)}, ${expr(d - 1)})`;
}
function program() {
  let s = (FL ? '{Spin2_v51}\n' : '') + 'CON _clkfreq = 20_000_000\nVAR\n  long gl, ga[4], gl2\n  word gw, gww[4]\n  byte gb, gbb[4]\nPUB main() | a, b, c, d, i, j\n';
  s += `  a := ${num()}\n  b := ${num()}\n  c := ${num()}\n  d := ${num()}\n  gl := ${num()}\n  gl2 := ${num()}\n  gw := ${num()}\n  gb := ${num()}\n  repeat i from 0 to 3\n    ga[i] := ${num()} + i\n    gww[i] := ${num()}\n    gbb[i] := ${num()}\n    long[$41000][i] := ${num()}\n  long[$41010] := ${num()}\n  long[$41020] := ${num()}\n`;
  let k = 0; const n = 4 + rnd(5);
  for (let q = 0; q < n; q++) {
    const r = rnd(16);
    if (r < 6) s += `  long[$40000][${k++}] := ${expr(3)}\n`;
    else if (r === 6) s += `  if ${expr(2)}\n    long[$40000][${k++}] := ${expr(2)}\n  elseif ${expr(1)}\n    ${lv()} := ${expr(1)}\n  else\n    long[$40000][${k++}] := ${expr(2)}\n`;
    else if (r === 7) s += `  repeat i from ${num()} & 7 to ${num()} & 15 step ${rnd(3) + 1}\n    ${lv()} += ${expr(1)} + i\n  long[$40000][${k++}] := i\n`;
    else if (r === 8) s += `  repeat ${rnd(4)}\n    ${lv()} := ${expr(2)}\n`;
    else if (r === 9) s += `  repeat i from 0 to ${rnd(5)}\n    ga[i & 3] := ga[(i + 1) & 3] + ${lv()}\n    if ${expr(1)}\n      next\n    gbb[i & 3] += ${expr(1)}\n    if i == ${rnd(6)}\n      quit\n  long[$40000][${k++}] := i\n`;
    else if (r === 10) s += `  c := ${rnd(6)}\n  repeat while c > 0\n    c--\n    long[$41040][c & 7] := ${expr(1)}\n    word[$41080][c] := ${lv()}\n    byte[$410A0][b & 7] := c\n    repeat j from 3 to 1\n      gww[j] ^= gww[j - 1] + c\n  long[$40000][${k++}] := long[$41040][2] + word[$41080][1] + byte[$410A0][b & 7]\n`;
    else if (r === 11) s += `  i := 0\n  repeat\n    i += ${rnd(3) + 1}\n    ${lv()} ^= i * ${rnd(9)}\n  until i > ${rnd(9)} or ${expr(1)}\n  long[$40000][${k++}] := i\n`;
    else if (r === 12) s += `  longfill(@ga, ${num()}, ${rnd(5)})\n  bytemove(@gbb, @ga + ${rnd(3)}, ${rnd(5)})\n  wordfill(@gww[1], ${expr(1)}, 2)\n  bytemove(@ga + 1, @ga, ${rnd(9)})\n  long[$40000][${k++}] := strsize(string("ab${rnd(9)}c")) + lookdown(${expr(1)} & 7: 3, 5, 0, 7) + lookdownz(b & 3: 2, 1) + strcomp(@"abc", string("ab${pick(['c', 'd'])}"))\n`;
    else if (r === 13) s += `  a, b := g2(${expr(1)}, c)\n  c, d := d, c\n  long[$40000][${k++}] := muldiv64(a, b, c | 1) + (b +< 5 ? 1 : 2)\n`;
    else if (r === 14) s += `  repeat i from ${rnd(8)} to ${rnd(8)} - ${rnd(4)}\n    d += i\n  repeat ${expr(1)} & 3 with j\n    d += j << 4\n  long[$40000][${k++}] := d + i\n`;
    else s += `  case ${expr(1)} & 7\n    0, 3: ${lv()} := ${expr(1)}\n    4..6: ${lv()} := ${expr(1)}\n    other: ${lv()} := ${expr(1)}\n`;
  }
  for (const v of ['a', 'b', 'c', 'd', 'gl', 'gl2', 'gw', 'gb', 'outa', 'dira', 'dv']) s += `  long[$40000][${k++}] := ${v}\n`;
  s += `  repeat i from 0 to 3\n    long[$40000][${k} + i] := ga[i]\n    long[$40000][${k + 4} + i] := gww[i]\n    long[$40000][${k + 8} + i] := gbb[i]\n    long[$40000][${k + 12} + i] := long[$41000][i]\n`;
  s += '  long[$40FF0] := $600D\n  repeat\n';
  s += 'PRI f0(x, y) : r\n  return x - y * 3\nPRI f1(x, y) : r\n  r := x\n  if y & 1\n    r ^= y\n  gl += 1\nPRI f2(x, y) : r | t\n  t := x & 15\n  repeat t\n    y += 3\n  return y\nPRI g2(x, y) : p, q\n  p := x + 1\n  q := y ^ x\nDAT\ndv long 77\n';
  return s;
}
(async () => {
  const N = +(process.argv[2] || 20); let bad = 0, ok = 0, errs = {}; const copts = {}; if (process.env.HUB) copts.hub = 'all'; if (process.env.NOREG) copts.noRegVars = true; if (process.env.CALLA) copts.calla = true; if (process.env.PROTECT) copts.protect = true; if (process.env.NOREP) copts.noRep = true; if (process.env.NOSHARE) copts.noShare = true; if (process.env.SHORT) copts.shortCircuit = true; if (process.env.NOINL) copts.noInline = true; if (process.env.NOWALK) copts.noWalk = true; if (process.env.SIZE) copts.size = true; if (process.env.CONTRACTS) copts.contracts = true;
  for (let k = 0; k < N; k++) {
    const src = program(), r = await both(src, { max: 60e6, copts });
    if (r.invalid) { errs.invalid = (errs.invalid || 0) + 1; if (process.argv.includes('-i')) console.log(k, r.invalid); continue; }
    if (r.error) { const key = r.error.replace(/line \d+: /, '').slice(0, 110); errs[key] = (errs[key] || 0) + 1; if (/assemble/.test(r.error) || process.argv.includes('-v')) { fs.writeFileSync(`/tmp/fz-err-${k}.spin2`, src); if (r.pasm) fs.writeFileSync(`/tmp/fz-err-${k}.pasm.spin2`, r.pasm); } continue; }
    if (!r.ok) { bad++; fs.writeFileSync(`/tmp/fz-${k}.spin2`, src); fs.writeFileSync(`/tmp/fz-${k}.pasm.spin2`, r.pasm); if (bad < 12) console.log('DIFFERENT', k, r.diffs.slice(0, 3).join(' | ')); } else ok++;
  }
  console.log(`${N} programs: ${ok} the same, ${bad} different`, JSON.stringify(errs, null, 1));
})();
