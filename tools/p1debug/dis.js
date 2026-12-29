const fs = require('fs'), vm = require('vm');
const ctx = {}; vm.createContext(ctx); vm.runInContext(fs.readFileSync('/home/claude/work/pb/src/p1rom.js', 'utf8'), ctx);
const rom = Buffer.from(ctx.P1_ROM_B64, 'base64'); const D = require('/home/claude/work/pb/src/p1disasm.js'); const { unscramble } = require('/home/claude/work/pb/src/p1sim.js');
const L = a => unscramble(rom.readUInt32LE(a - 0x8000)) >>> 0;
const out = [], W = [];
for (let i = 0; i < 496; i++) { const w = L(0xF004 + i * 4); W.push(w); let t; try { t = D.disasm(w).text; } catch (e) { t = '?'; } out.push(i.toString(16).toUpperCase().padStart(3, '0') + '  ' + w.toString(16).toUpperCase().padStart(8, '0') + '  ' + t); }
fs.writeFileSync('interp.txt', out.join('\n')); fs.writeFileSync('interp.json', JSON.stringify(W));
console.log(out.slice(0, 30).join('\n')); console.log('...'); console.log(out.slice(0x1D0, 0x1F0).join('\n'));
console.log('zero longs:', W.map((w, i) => w === 0 ? i.toString(16) : null).filter(Boolean).join(' '));
