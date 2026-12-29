// six small benchmarks (t/bench.spin): the clocks each takes as bytecode, compiled in the cog, and compiled but run from the hub
const H = require('./harness.js'), { compile } = require('./gen.js'), fs = require('fs');
const src = 'CON\n  _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\n' + fs.readFileSync(__dirname + '/t/bench.spin', 'latin1');
const done = p => H.long(p, 0x7FF0) === 0x600D;
const run = text => { const p = H.run(H.compile('b.spin', text), done, 3e9, 20000); return { v: [0, 1, 2, 3, 4, 5].map(k => H.long(p, 0x7000 + 4 * k)), t: [0, 1, 2, 3, 4, 5].map(k => H.long(p, 0x7100 + 4 * k)), ok: done(p) }; };
const a = run(src), b = run(compile(src, 'b.spin').text), c = run(compile(src, 'b.spin', { hub: 'all' }).text);
const names = ['sieve of 2240 bits', 'fibonacci loop', 'bubble sort of 40', 'multiply and divide', 'number to text', 'method calls'];
console.log('the same values:', JSON.stringify(a.v) === JSON.stringify(b.v) && JSON.stringify(a.v) === JSON.stringify(c.v) && a.ok && b.ok && c.ok);
console.log(''.padEnd(22) + 'bytecode'.padStart(11) + 'in the cog'.padStart(12) + ''.padStart(8) + 'from the hub'.padStart(14));
names.forEach((n, k) => console.log(n.padEnd(22) + String(a.t[k]).padStart(11) + String(b.t[k]).padStart(12) + ((a.t[k] / b.t[k]).toFixed(1) + 'x').padStart(8) + String(c.t[k]).padStart(14) + ((a.t[k] / c.t[k]).toFixed(1) + 'x').padStart(8)));
