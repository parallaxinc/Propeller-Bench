// motor_four.spin as bytecode and as PASM: the loops counted, the duty values, the PWM on the pins
const H = require('./harness.js'), { compile } = require('./gen.js'), fs = require('fs');
const src = fs.readFileSync(__dirname + '/t/motor_four.spin', 'latin1'), out = compile(src, 'motor_four.spin'); fs.writeFileSync('/tmp/m4.spin', out.text, 'latin1');
const CL = +(process.argv[2] || 60e6);
function go(bin, vbase, offs) {
  const p = new H.P1(); p.setRom(H.rom); H.start(p, bin); const hi = new Array(12).fill(0), last = new Array(12).fill(0); let lo = 0, t0 = 0; const start = CL - 4e6;
  p.onPins = (clk, o, d) => { const v = o & d; if (clk >= start) for (let k = 0; k < 12; k++) { const b = v >>> k & 1; if (b && !(lo >>> k & 1)) last[k] = clk; if (!b && (lo >>> k & 1) && last[k]) hi[k] += clk - last[k]; } lo = v; };
  p._lastOut = -1; const t = Date.now(); while (p.clk < CL) p.run(100000);
  const L = a => H.long(p, a);
  return { loops: L(vbase + offs.loops - 0x18), duty: Array.from({ length: 12 }, (_, k) => L(vbase + offs.duty - 0x18 + 4 * k)), raw: [0, 1, 2, 3].map(k => L(vbase + offs.raw - 0x18 + 4 * k)), hi: hi.map(h => Math.round(h / 500)), ms: Date.now() - t, dira: p.pinDir >>> 0 };
}
const b1 = H.compile('m.spin', src), b2 = H.compile('m.spin', out.text);
const r1 = go(b1, b1[8] | b1[9] << 8, out.vars), r2 = go(b2, 0x18, out.vars);
console.log('bytecode', JSON.stringify(r1)); console.log('pasm    ', JSON.stringify(r2));
console.log('main loop passes in', CL / 80e6, 's:', r1.loops, 'vs', r2.loops, '=', (r2.loops / r1.loops).toFixed(1) + 'x');
