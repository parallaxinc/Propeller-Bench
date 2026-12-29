const fs = require('fs'), vm = require('vm'); const { P1 } = require('/home/claude/work/pb/src/p1sim.js');
const ctx = {}; vm.createContext(ctx); vm.runInContext(fs.readFileSync('/home/claude/work/pb/src/p1rom.js', 'utf8'), ctx);
const romB = Buffer.from(ctx.P1_ROM_B64, 'base64'), rom = new Uint32Array(8192); for (let i = 0; i < 8192; i++) rom[i] = romB.readUInt32LE(i * 4);
const img = new Uint8Array(fs.readFileSync(process.argv[2] || 'wrap.binary'));
const p = new P1(); p.setRom(rom); p.launch(img);
module.exports = { p, img };
if (require.main === module) {
  const from = +(process.argv[3] || 29000), n = +(process.argv[4] || 4000); const g = p.cogs[0]; let lastPc = -1, out = [];
  for (let c = 0; c < from + n; c++) { p.step(); if (c < from) continue; const pc = (g.p - 1) & 0x1FF; if (g.m === 1 && pc !== lastPc) { lastPc = pc; if (pc === 9 || pc === 0x1DE - 0 && 0) out.push(`clk ${p.clk} FETCH pcurr ${ (g.ram[0x1EE] & 0xFFFF).toString(16)} dcurr ${(g.ram[0x1EF] & 0xFFFF).toString(16)}`); else if (process.argv[5]) out.push('  ' + pc.toString(16)); } }
  console.log(out.join('\n'));
}
