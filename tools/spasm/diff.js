// The same Spin program as bytecode (the ROM's interpreter) and compiled to PASM, both in the simulator: the longs
// the program leaves at $7000..$7FEF must be equal. The program ends by long[$7FF0] := $600D.
const H = require('./harness.js'), { compile } = require('./gen.js');
const HDR = 'CON\n  _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\n';
function both(src, opts) {
  opts = opts || {}; if (!/_clkmode/.test(src)) src = HDR + src;
  const done = p => H.long(p, 0x7FF0) === 0x600D, max = opts.max || 60e6;
  let b1; try { b1 = H.compile('t.spin', src, opts.files); } catch (e) { return { invalid: e.message, src }; } const p1 = H.run(b1, done, max);
  let out; try { out = compile(src, 't.spin', opts.copts); } catch (e) { return { error: 'compile: ' + e.message, src }; }
  let b2; try { b2 = H.compile('t.spin', out.text); } catch (e) { return { error: 'assemble: ' + e.message, pasm: out.text, src }; }
  const p2 = H.run(b2, done, max);
  const diffs = []; if (!done(p1)) diffs.push('the bytecode did not finish'); if (!done(p2)) diffs.push('the PASM did not finish');
  for (let a = 0x7000; a < 0x7FF0; a += 4) { const x = H.long(p1, a), y = H.long(p2, a); if (x !== y) diffs.push(`long[$${a.toString(16)}] bytecode ${x.toString(16)} pasm ${y.toString(16)}`); }
  return { ok: !diffs.length, diffs, clocks: [p1.clk, p2.clk], pasm: out.text, report: out.report, src, p1, p2 };
}
module.exports = { both, HDR };
if (require.main === module) {
  const fs = require('fs'), src = fs.readFileSync(process.argv[2], 'latin1'), r = both(src);
  if (process.argv.includes('-s')) console.log(r.pasm);
  console.log(r.error || (r.ok ? 'SAME' : 'DIFFERENT\n' + r.diffs.slice(0, 20).join('\n')), r.clocks || '', r.clocks ? (r.clocks[0] / r.clocks[1]).toFixed(1) + 'x' : '', JSON.stringify(r.report || ''));
}
