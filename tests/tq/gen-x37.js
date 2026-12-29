// gen-x37: EVENT SOURCES A COG MAKES FOR ITSELF, as INT1's source: QMT (GETQX / GETQY with nothing coming), SE1 on this cog's LUT read /
// write of $1FC, SE2 on a hub lock owned / freed, FBW (the FIFO's block wrapping, RDFAST #1), and the streamer's XFI
// (command finished), XMT (ready for a command) and XRO (NCO rollover) - XFI and XMT swept by the command's length,
// XRO by the NCO's starting phase, 60 steps each. The routine turns its source off.
// A row: section, q :: c0 .. c7 less the first GETCT (0 = not run), 0, the routine's GETCT; its entries
// node tests/tq/gen-x37.js <outdir>
const fs = require('fs'), path = require('path'); const { compile } = require(path.resolve(__dirname, '..', 'simrun.js'));
const I = (lab, ins) => (lab || '').padEnd(16) + ins + '\n', G = n => I('', 'getct   c' + n), g4 = G(4) + G(5) + G(6) + G(7);
const one = (name, ev, pre, body) => ({ name, ev, pre, body, n: 1 }), secs = [
  one('qmt-x', 15, [], G(0) + I('', 'getqx   x') + G(1) + G(2) + G(3) + g4), one('qmt-y', 15, [], G(0) + I('', 'getqy   x') + G(1) + G(2) + G(3) + g4),
  one('qmt-no', 15, [], G(0) + I('', 'qmul    x, x') + I('', 'getqx   x') + G(1) + G(2) + G(3) + g4),
  one('lut-wr', 4, ['setse1  #%000_00_01_00'], G(0) + I('', 'wrlut   x, a1fc') + G(1) + G(2) + G(3) + g4), one('lut-rd', 4, ['setse1  #%000_00_00_00'], G(0) + I('', 'rdlut   x, a1fc') + G(1) + G(2) + G(3) + g4),
  one('lock-own', 5, ['lockrel #5', 'setse2  #%000_01_0101'], G(0) + I('', 'locktry #5                      wc') + G(1) + G(2) + G(3) + g4), one('lock-free', 5, ['locktry #5                      wc', 'setse2  #%000_10_0101'], G(0) + I('', 'lockrel #5') + G(1) + G(2) + G(3) + g4),
  one('fbw', 9, [], G(0) + I('', 'rdfast  #1, ptrb') + G(1) + Array.from({ length: 9 }, () => I('', 'rflong  x')).join('') + G(2) + Array.from({ length: 9 }, () => I('', 'rflong  x')).join('') + G(3) + g4),
  { name: 'xfi', ev: 11, pre: ['setxfrq xf1', 'mov     x, xcmd', 'add     x, #10', 'add     x, q'], body: G(0) + I('', 'xinit   x, #0') + G(1) + G(2) + G(3) + I('', 'waitx   #9') + g4 + I('', 'rdlong  y, ptrb') + I('', 'nop') + I('', 'nop'), n: 60 },
  { name: 'xmt', ev: 10, pre: ['setxfrq xf1', 'mov     x, xcmd', 'add     x, #10', 'add     x, q'], body: G(0) + I('', 'xinit   x, #0') + G(1) + G(2) + G(3) + I('', 'waitx   #9') + g4 + I('', 'rdlong  y, ptrb') + I('', 'nop') + I('', 'nop'), n: 60 },
  { name: 'xro', ev: 12, pre: ['setxfrq xf64', 'mov     y, q', 'shl     y, #26', 'mov     x, xcmd', 'add     x, #4'], body: G(0) + I('', 'xinit   x, y') + G(1) + G(2) + G(3) + I('', 'waitx   #9') + g4 + I('', 'rdlong  y, ptrb') + I('', 'nop') + I('', 'nop'), n: 60 },
];
let s = `' tqx37 (gen-x37.js): QMT, SE1 on a LUT read / write, SE2 on a lock, FBW, and the streamer's XFI / XMT / XRO as INT1's source.\n' A row: section, q :: c0 .. c7 less the first GETCT, 0, the routine's GETCT; its entries.\nCON _clkfreq = 200_000_000\n\nPUB go()\n  coginit(0, @bench, @hubbase)\n\nDAT             org\nbench           mov     ijmp1, #isr\n                mov     ptrb, ptra\n`;
secs.forEach((S, k) => { const L = 'l' + k;
  s += I('', 'mov     q, #0') + I(L, 'call    #clear') + I('', 'mov     zz, #0') + I('', 'xstop') + S.pre.map(x => I('', x)).join('') + I('', 'rdlong  t, ptrb') + I('', 'getct   t0') + I('', `setint1 #${S.ev}`) + S.body + I('', 'waitx   #200') + I('', 'setint1 #0') + I('', 'call    #fixup');
  s += I('', `debug("TQX37 ${S.name} ", udec_(q), " :: ", udec_reg_array_(#c0, #10), udec_(zz))`) + (S.n > 1 ? I('', 'add     q, #1') + I('', `cmp     q, #${S.n}                  wc`) + `        if_c    jmp     #${L}\n` : ''); });
s += I('', 'debug("BENCH DONE")') + I('done', 'jmp     #done') + I('isr', 'setint1 #0') + G(9) + I('', 'add     zz, #1') + I('', 'reti1');
s += I('clear', 'mov     n, #9') + I('clr', 'altd    n, #c0') + I('', 'mov     0-0, #0') + I('', 'djnf    n, #clr') + I('', 'ret');
s += I('fixup', 'mov     n, #0') + I('fix', 'alts    n, #c0') + I('', 'mov     t, 0-0                  wz') + '        if_nz   sub     t, t0\n' + I('', 'altd    n, #c0') + I('', 'mov     0-0, t') + I('', 'incmod  n, #9                   wc') + '        if_nc   jmp     #fix\n' + I('', 'ret');
s += I('xcmd', 'long    X_IMM_32X1_1DAC1 | X_DACS_OFF') + I('xf1', 'long    $8000_0000') + I('xf64', 'long    $0400_0000') + I('a1fc', 'long    $1FC');
for (const r of ['q', 'n', 't', 't0', 'x', 'y', 'zz', 'c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9']) s += I(r, 'long    0');
s += '\n                orgh\nhubbase         long    0[64]\n';
(async () => { const out = process.argv[2]; fs.writeFileSync(path.join(out, 'tqx37.spin2'), s); const r = await compile(s, { debug: true }); fs.writeFileSync(path.join(out, 'tqx37.binary'), Buffer.from(r.binary)); console.log('tqx37', r.binary.length); })().catch(e => console.log('ERR', e.message.slice(0, 500)));
