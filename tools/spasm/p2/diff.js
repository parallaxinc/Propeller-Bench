// A Spin2 program both ways: as bytecode and compiled to PASM, in the P2 simulator; the longs at $40000.. compared
// when both have written $600D to $40FF0.  both(src, { max, n, copts }) -> { ok, diffs, a, b, clocksA, clocksB, pasm }
const H = require('./harness.js'); const { compile } = require('./gen.js');
const done = p => H.long(p, 0x40FF0) === 0x600D;
async function both(src, o) {
  o = o || {}; const n = o.n || 64, max = o.max || 40e6; let A, pasm, B;
  try { A = await H.compile('t.spin2', src, o.extra); } catch (e) { return { invalid: e.message }; }
  try { pasm = compile(Object.assign({ 't.spin2': src }, o.extra || {}), 't.spin2', Object.assign(process.env.PACK ? { pack: true } : {}, o.copts || {})).pasm; } catch (e) { return { error: e.message }; }
  try { B = await H.compile('t.spin2', pasm); } catch (e) { return { error: 'assemble: ' + e.message, pasm }; }
  const pa = H.run(A.binary, done, max), pb = H.run(B.binary, done, max);
  if (!done(pa)) return { invalid: 'the bytecode did not finish' }; if (!done(pb)) return { ok: false, diffs: ['the compiled program did not finish'], pasm };
  const a = [], b = [], diffs = []; for (let k = 0; k < n; k++) { a.push(H.long(pa, 0x40000 + 4 * k)); b.push(H.long(pb, 0x40000 + 4 * k)); if (a[k] !== b[k]) diffs.push(k + ': $' + a[k].toString(16) + ' / $' + b[k].toString(16)); }
  const t = p => H.long(p, 0x40FF4);
  return { ok: !diffs.length, diffs, a, b, clocksA: t(pa), clocksB: t(pb), pasm, sizeA: A.binary.length, sizeB: B.binary.length };
}
module.exports = { both };
if (require.main === module) (async () => { const fs = require('fs'); const r = await both(fs.readFileSync(process.argv[2], 'latin1'), {}); if (r.pasm && process.argv[3]) fs.writeFileSync(process.argv[3], r.pasm); delete r.pasm; console.log(JSON.stringify(r)); })();
