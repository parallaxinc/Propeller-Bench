// Runs tests/sim/ops.spin2 on the simulator and checks every result against JavaScript arithmetic.
const { compile, P2Sim } = require('../simrun.js');
const fs = require('fs'), path = require('path');
const u = v => v >>> 0, s = v => v | 0;
const big = v => BigInt.asUintN(32, BigInt(v));
module.exports = async function check(log = console.log) {
  const r = await compile(fs.readFileSync(path.join(__dirname, 'ops.spin2'), 'latin1'));
  const p = new P2Sim(); p.load(r.binary);
  for (let i = 0; i < 400 && p.rdL(0x7F000 + 400) !== 0xC0DE; i++) p.run(p.now + 2e6);
  const got = i => p.rdL(0x7F000 + i * 4);
  const a = 1234567, b = -89; let c = 7;
  const tdiv = (x, y) => Math.trunc(x / y), trem = (x, y) => x % y;
  const sqrt = x => Math.floor(Math.sqrt(x));
  const rev = (x, n) => { let v = 0; for (let i = 0; i <= n; i++) v |= ((x >>> i) & 1) << (n - i); return v; };
  const signx = (x, n) => (x << (31 - n)) >> (31 - n);
  const exp = [
    a + b, a - b, a * b, tdiv(a, b), trem(a, b), tdiv(b, c), trem(b, c), Math.floor(a / c), a % c,
    a << c, u(b) >>> 3, b >> 3, u((a >>> 5) | (a << 27)), u((a << 5) | (a >>> 27)),
    a & 0xF0F0, a | 0xF0F0, a ^ 0xF0F0, ~a, -a, Math.abs(b), 31 - Math.clz32(a), 1 << c, (2 << c) - 1,
    a.toString(2).split('1').length - 1, sqrt(a), -1, 0, -1, 0, -1 /* b +< a: unsigned $FFFFFFA7 < a is false → 0 */, 2000000, 1000,
    a & 0xFF, signx(b & 0xFFFF, 7), rev(a, 15), Number((BigInt(a) * 3000n) >> 32n), Number((BigInt(b) * 3000n) >> 32n),
    Number((BigInt(a) << 32n) / 3000000n & 0xFFFFFFFFn), Number(BigInt(a) * 1000n / 7n), 3628800, 610,
    55, 10741, 15, 20, 12, 36, 99, 30, 3, 8, -1, 'o'.charCodeAt(0), 10, 0x67, 0x123456AB, 222,
    Math.trunc((a + 3) * (b - 5) / 7), 8, 8, 7,
    -1,
  ];
  exp[29] = 0;                           // b +< a : unsigned compare, $FFFF_FFA7 < 1234567 is FALSE
  let bad = 0;
  exp.forEach((e, i) => { const g = got(i); if (u(g) !== u(e)) { bad++; log(`  #${i}: got ${s(g)} ($${u(g).toString(16)}), expected ${s(e)} ($${u(e).toString(16)})`); } });
  return { total: exp.length, bad, done: p.rdL(0x7F000 + 400) === 0xC0DE, instructions: p.instructions, ms: p.now / p.freq * 1000 };
};
if (require.main === module) module.exports().then(r => console.log(r));
