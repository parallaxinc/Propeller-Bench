// builds the bench with the debugger's wrapper (PASM parts in, dbg_begin already 1) -> pmon.binary; runs it on the simulated chip as the watcher would
const { OpenSpin, P1, P1Chip, rom, load } = require('./harness.js'); const fs = require('fs');
const P = load(), enc = t => new TextEncoder().encode(t), dec = b => new TextDecoder('latin1').decode(b);
const src0 = fs.readFileSync(__dirname + '/../../tests/p1/dbg/pmon_bench.spin', 'utf8');
const mk = src => { const b = P.build('pmon.spin', { 'pmon.spin': enc(src) }, { baud: 115200, pasm: true }); let w = dec(b.sources[b.top]); if (!/dbg_begin\s+long\s+0/.test(w)) throw new Error('dbg_begin'); w = w.replace(/(dbg_begin\s+long\s+)0/, '$11'); b.sources[b.top] = enc(w); const r = OpenSpin.compile(b.sources, b.top); if (!r.ok) throw new Error(JSON.stringify(r.error) + r.text.slice(-400)); return r; };
let r = mk(src0.replace('$PSPS', '$0100').replace('$PTPT', '$0100')); const lab = (r, n) => r.map.dat.find(e => e[4].toLowerCase() === n)[0];
const ps = lab(r, 'dbg_pslots'), pt = lab(r, 'dbg_ptab'), h4 = v => '$' + v.toString(16).toUpperCase().padStart(4, '0');
r = mk(src0.replace('$PSPS', h4(ps)).replace('$PTPT', h4(pt)));
if (lab(r, 'dbg_pslots') !== ps || lab(r, 'dbg_ptab') !== pt || lab(r, 'dbg_io') !== 0x20) throw new Error('moved');
const fin = P.finish(r.binary, r.map, { pasm: true }); if (fin.error) throw new Error(fin.error); r.loaded = fin.binary;
fs.writeFileSync((process.argv[2] || '/tmp/pmon.binary'), fin.binary); console.log('pmon.binary', r.binary.length, 'pslots', h4(ps), 'ptab', h4(pt), 'entry', h4(lab(r, 'entry')));
const chip = P1Chip(P1, rom, r.loaded, { baud: 115200 }); let out = '';
for (let i = 0; i < 4000 && !/BENCH DONE/.test(out); i++) out += String.fromCharCode(...chip.run(200000));
console.log(out.replace(/\x02/g, '<').replace(/\r/g, '\n'));
