// node tools/spasm/realtest.js [clocks] [NAME]: t/NAME.spin (a test for a REAL P1 - P1_speed_test: ten tests timed with
// CNT; P1_cog_test: the counters, video and several Spin cogs - the
// report on P30 at 115200 baud) run in the P1 simulator as bytecode and compiled, and the text each sends - what the
// real chip should send. The compiled program is left in /tmp/NAME_pasm.spin.
const H = require('./harness.js'), { compile } = require('./gen.js'), fs = require('fs');
const NAME = process.argv[3] || 'P1_speed_test', file = __dirname + '/t/' + NAME + '.spin', CL = +(process.argv[2] || 240e6), PIN = 30, BIT = 80e6 / 115200;
const sib = H.siblings(file), src = H.readText(file), out = compile(src, NAME + '.spin', Object.assign({ files: sib.text }, process.env.COPTS ? JSON.parse(process.env.COPTS) : {}));
fs.writeFileSync('/tmp/' + NAME + '_pasm.spin', out.text, 'latin1');
function go(bin) {
  const p = new H.P1(); p.setRom(H.rom); H.start(p, bin); const ed = []; let last = 1;
  p.onPins = (clk, o, d) => { const v = (d >>> PIN & 1) ? (o >>> PIN & 1) : 1; if (v !== last) { ed.push([clk, v]); last = v; } };
  p._lastOut = -1; while (p.clk < CL) p.run(200000);
  const bytes = []; let k = 0; const lvl = t => { while (k + 1 < ed.length && ed[k + 1][0] <= t) k++; return ed[k][0] <= t ? ed[k][1] : 1; };
  let i = 0; while (i < ed.length) { if (ed[i][1] !== 0) { i++; continue; } const t0 = ed[i][0]; k = i; let b = 0; for (let n = 0; n < 8; n++) b |= lvl(t0 + BIT * (n + 1) + BIT / 2) << n; bytes.push(b); const endT = t0 + BIT * 9 + BIT / 2; while (i < ed.length && ed[i][0] < endT) i++; }
  return String.fromCharCode(...bytes).replace(/\r/g, '\n');
}
const a = go(H.compile(NAME + '.spin', src, sib.bytes)), b = go(H.compile('p.spin', out.text));
console.log('AS BYTECODE:' + a + '\nCOMPILED:' + b);
for (const c of out.report) console.log(`  cog ${c.root}: ${c.longs} of 496${c.kernel ? ', ' + c.hub + ' longs in the hub' : ''}`);
const rows = t => { const m = {}; for (const l of t.split('\n')) { const x = l.match(/^\s*(\d+) (.{20}) value (-?\d+)  clocks (-?\d+)/); if (x && !(x[1] in m)) m[x[1]] = { name: x[2], v: x[3], c: +x[4] }; } return m; }, ra = rows(a), rb = rows(b);
console.log('\n' + 'test'.padEnd(24) + 'value'.padStart(12) + 'bytecode'.padStart(12) + 'compiled'.padStart(12) + '  faster');
for (const k in ra) console.log((k.padStart(2) + ' ' + ra[k].name).padEnd(24) + ra[k].v.padStart(12) + String(ra[k].c).padStart(12) + String(rb[k] ? rb[k].c : '-').padStart(12) + '  ' + (rb[k] ? (ra[k].c / rb[k].c).toFixed(1) + 'x' : '') + (rb[k] && rb[k].v !== ra[k].v ? '   VALUES DIFFER: ' + rb[k].v : ''));
