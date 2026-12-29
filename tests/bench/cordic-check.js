// The simulator's CORDIC (plain numbers) against the BigInt port it replaced, bit for bit:
// node tests/bench/cordic-check.js [random operands per command, default 200000]
const O = require('./cordic-bigint.js').exact, N = require('../../src/p2sim.js').CORDIC.exact;
const R = () => (Math.random() * 2 ** 32) >>> 0;
const edge = [0, 1, 2, 3, 0x7FFFFFFF, 0x80000000, 0x80000001, 0xFFFFFFFF, 0xFFFFFFFE, 0x40000000, 0xC0000000, 0x3FFFFFFF, 0x10000, 0xFFFF, 256, 255];
const pick = () => { const r = Math.random(); return r < 0.15 ? edge[(Math.random() * edge.length) | 0] : r < 0.3 ? (R() >>> ((Math.random() * 32) | 0)) : r < 0.4 ? (-(R() >>> ((Math.random() * 32) | 0))) >>> 0 : R(); };
let n = 0, bad = 0; const per = +process.argv[2] || 200000;
const one = (f, a, b, c) => { n++; const o = O(f, a, b, c), m = N(f, a, b, c); if (o.x !== m.x || o.y !== m.y) { if (bad++ < 5) console.log('mismatch', { f, a, b, c, bigint: o, numbers: m }); } };
for (let f = 0; f < 8; f++) {
  for (const a of edge) for (const b of edge) for (const c of [0, ...edge]) one(f, a, b, c);
  for (let k = 0; k < per; k++) one(f, pick(), pick(), Math.random() < 0.5 ? 0 : pick());
}
console.log('compared', n, 'mismatches', bad);
process.exitCode = bad ? 1 : 0;
