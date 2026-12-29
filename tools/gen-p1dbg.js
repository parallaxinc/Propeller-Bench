// Writes src/p1dbg-image.js: the wrapper's Spin and PASM (tools/p1dbg-wrapper.spin, with ${...} places), the ROM's Spin interpreter unscrambled, with the twelve longs changed that make it the
// DEBUG interpreter (see src/p1debug.js), and the ROM's "run a method in a new cog" routine ($FF70..$FFFB).
//   node tools/gen-p1dbg.js
const fs = require('fs'), vm = require('vm'), path = require('path');
const ctx = {}; vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/p1rom.js'), 'utf8'), ctx);
const rom = Buffer.from(ctx.P1_ROM_B64, 'base64'); const { unscramble } = require('../src/p1sim.js');
function image() {
  const W = []; for (let i = 0; i < 496; i++) W.push(unscramble(rom.readUInt32LE(0xF004 - 0x8000 + i * 4)) >>> 0);
  const chk = (i, v) => { if (W[i] !== v) throw new Error('interpreter not as expected at $' + i.toString(16)); };
  chk(0x01D, 0xD6CFC4B4); chk(0x067, 0x5CD7BDDA); chk(0x072, 0xE4FC006A); chk(0x065, (W[0x065] & ~0x1FF | 0x138) >>> 0);
  const PC = 0x06C, HB = 0x06D, RUN = 0x072, OP = 0x005;
  W[0x01D] = 0x6ECFC4B4;                                       // ops $3C..$3F come to $06E
  W[0x067] = (0xA0BC0000 | PC << 9 | HB) >>> 0;                // mov pc, hbase        (strsize / strcomp arrive here with C; a break with NC)
  W[0x068] = (0x08BC0000 | 0x06A << 9 | PC) >>> 0;             // rdlong ins, pc       the LMM loop
  W[0x069] = (0x80FC0000 | PC << 9 | 4) >>> 0;                 // add pc, #4
  W[0x06A] = 0;                                                // ins
  W[0x06B] = 0x5C7C0068;                                       // jmp #lmm
  W[0x06C] = 0; W[0x06D] = 0;                                  // pc, hbase (set by the wrapper)
  W[0x06E] = (0x867C0000 | OP << 9 | 0x3C) >>> 0;              // cmp op, #$3C wz
  W[0x06F] = 0x5C680067;                                       // if_z jmp #$067       the trap
  W[0x070] = (0x627C0000 | OP << 9 | 1) >>> 0;                 // test op, #1 wz       (Z as the dispatch left it)
  W[0x071] = 0x5C7C00D6;                                       // jmp #$0D6            the register operations
  W[0x072] = 0;                                                // the run routine's address (set by the wrapper)
  W[0x065] = (W[0x065] & ~0x1FF | RUN) >>> 0;                  // op $15: pcurr := our copy of the ROM's run routine
  return W;
}
// what the wrapper's loader needs: which registers differ from the ROM's interpreter, and the 33 rotations that unscramble a long
const romW = []; for (let i = 0; i < 496; i++) romW.push(unscramble(rom.readUInt32LE(0xF004 - 0x8000 + i * 4)) >>> 0);
const diff = image().map((w, i) => w !== romW[i] ? i : -1).filter(i => i >= 0);
const U = []; for (let k = 0; k < 32; k++) U.push(-1); for (let j = 0; j < 32; j++) { const r = unscramble((1 << j) >>> 0) >>> 0; U[31 - Math.clz32(r)] = j; }
const rot = [U[31]]; for (let i = 1; i <= 31; i++) rot.push((U[31 - i] - U[32 - i]) & 31); rot.push(0);
{ const x = rom.readUInt32LE(0xF004 - 0x8000) >>> 0; let v = x, y = 0; for (const d of rot) { const c = v & 1; v = (v >>> d | v << (32 - d)) >>> 0; y = (y << 1 | c) >>> 0; } if (y !== romW[0]) throw new Error('the rotations do not unscramble'); }
const RUN0 = 0xFF70, RUNLEN = 0xFFFC - 0xFF70, run = [...rom.subarray(RUN0 - 0x8000, RUN0 - 0x8000 + RUNLEN)];
if (run[0x72] !== 0x39 || run[0x73] !== 0xF0 || run[0x74] !== 0x04 || run[0x2D] !== 0x3B || run[0x2E] !== 0xFF || run[0x2F] !== 0xF9) throw new Error('the ROM run routine is not as expected');
// the kernel (tools/p1dbg-kernel.spin), assembled here with and without its PASM parts: the cog's image as bytes
const OpenSpin = require('../vendor/openspin.browser.js');
const parts = (text, on) => { const out = []; let keep = true; for (const l of text.split(/\r?\n/)) { const m = /^'#(if|else|end)\b\s*(\w*)/.exec(l); if (!m) { if (keep) out.push(l); } else keep = m[1] === 'end' ? true : m[1] === 'if' ? !!on[m[2]] : !keep; } return out.join('\n'); };
const caps = {};      // (v230) DBG_CAP of each build, read from the source: the samples of a capture and the bytes of a request
function kernel(pasm) {
  const src = parts(fs.readFileSync(path.join(__dirname, 'p1dbg-kernel.spin'), 'utf8'), { pasm });
  const r = OpenSpin.compile({ 'k.spin': new TextEncoder().encode(src) }, 'k.spin'); if (!r.ok) throw new Error('kernel: ' + JSON.stringify(r.error) + r.text.slice(-300));
  const at = n => { const e = r.map.dat.find(x => x[4].toLowerCase() === n); if (!e) throw new Error('kernel: no ' + n); return e; };
  const a = at('dbg_kern')[0], ob = r.map.objects[0], end = ob.base + Math.min(...r.map.syms[ob.file].methods.map(m => m.at));
  if (at('dbg_kern')[1] !== 0 || (end - a) % 4) throw new Error('kernel: not where expected');
  const st = at('dbg_start')[1] >> 2, cap = +(/DBG_CAP\s*=\s*(\d+)/.exec(src) || [])[1]; caps[pasm ? 'pasm' : 'plain'] = cap; console.log('kernel' + (pasm ? ' (PASM)' : '') + ': ' + (end - a) / 4 + ' longs; its start-up, then the ' + cap + ' samples, from register $' + st.toString(16) + ': ' + (496 - st - cap) + ' to spare');
  if ((end - a) / 4 > 496 || st + cap > 496) throw new Error('kernel: does not fit a cog');
  return [...r.binary.subarray(a, end)];
}
const kern = { plain: kernel(false), pasm: kernel(true) };
fs.writeFileSync(path.join(__dirname, '../src/p1dbg-image.js'), '// made by tools/gen-p1dbg.js from the P1\'s ROM (Parallax, Inc.; released here under the MIT licence, see LICENSE): the debug interpreter\'s 496 longs and the run routine\'s 140 bytes\n' +
  'var P1DBG_IMAGE = { interp: [' + image().map(w => '0x' + w.toString(16).toUpperCase()).join(',') + '],\n  run: [' + run.join(',') + '],\n  diff: ' + JSON.stringify(diff) + ', rot: ' + JSON.stringify(rot) + ',\n  kern: ' + JSON.stringify(kern) + ', cap: ' + JSON.stringify(caps) + ',\n  wrapper: ' + JSON.stringify(fs.readFileSync(path.join(__dirname, 'p1dbg-wrapper.spin'), 'utf8')) + ' };\nif (typeof module !== \'undefined\') module.exports = P1DBG_IMAGE;\n');
console.log('wrote src/p1dbg-image.js');
