// a program that talks over a serial pin (kitty_demo: P0, 8 clocks a bit): the bytes it sends, as bytecode and as PASM
const H = require('./harness.js'), { compile } = require('./gen.js'), fs = require('fs');
const file = process.argv[2], CL = +(process.argv[3] || 80e6), PIN = +(process.argv[4] || 0), BIT = +(process.argv[5] || 8);
const sib = H.siblings(file), src = H.readText(file), out = compile(src, 'p.spin', { files: sib.text }); fs.writeFileSync('/tmp/serial.pasm.spin', out.text, 'latin1');
function go(bin) {
  const p = new H.P1(); p.setRom(H.rom); H.start(p, bin); const ed = []; let last = 1;
  p.onPins = (clk, o, d) => { const v = (d >>> PIN & 1) ? (o >>> PIN & 1) : 1; if (v !== last) { ed.push([clk, v]); last = v; } };
  p._lastOut = -1; const t = Date.now(); while (p.clk < CL) p.run(200000);
  // decode: a falling edge while idle starts a byte; the bits are sampled in their middles
  const bytes = [], when = []; let k = 0; const lvl = t => { while (k + 1 < ed.length && ed[k + 1][0] <= t) k++; return ed[k][0] <= t ? ed[k][1] : 1; };
  let i = 0; while (i < ed.length) { if (ed[i][1] !== 0) { i++; continue; } const t0 = ed[i][0]; k = i; let b = 0; for (let n = 0; n < 8; n++) b |= lvl(t0 + BIT * (n + 1) + BIT / 2) << n; bytes.push(b); when.push(t0); const endT = t0 + BIT * 9 + BIT / 2; while (i < ed.length && ed[i][0] < endT) i++; }
  return { bytes, when, ms: Date.now() - t };
}
const r1 = go(H.compile('p.spin', src, sib.bytes)), r2 = go(H.compile('p.spin', out.text));
const n = Math.min(r1.bytes.length, r2.bytes.length); let d = -1; for (let k = 0; k < n; k++) if (r1.bytes[k] !== r2.bytes[k]) { d = k; break; }
console.log(`bytes sent in ${CL / 80e6} s: bytecode ${r1.bytes.length}, pasm ${r2.bytes.length}; the first ${n} are ${d < 0 ? 'THE SAME' + (process.argv.includes('-t') ? ' ' + JSON.stringify(String.fromCharCode(...r2.bytes.slice(0, 80))) : '') : 'DIFFERENT at ' + d + ': ' + r1.bytes.slice(d - 3, d + 5) + ' / ' + r2.bytes.slice(d - 3, d + 5)}  (${r1.ms} ms, ${r2.ms} ms)`);
for (const c of out.report) console.log(`  cog ${c.root}: ${c.longs} of 496${c.kernel ? ', ' + c.hub + ' longs in the hub' : ''}`);
