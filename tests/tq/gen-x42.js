// gen-x42: THE STREAMER'S XRL AND XRO AS INT1's SOURCE, at every clock. The main code is 2-clock instructions only, so the interrupt
// can land anywhere; the NCO's frequency is $8000_0000 / (8 + q), q = 0 .. 47, which moves the streamer's second sample
// and its first rollover a clock at a time.
//   xrl: XINIT X_IMM_4X8_LUT with the LUT base $1E0 and the bytes $00, $1F, $00, $00 - the second sample reads LUT $1FF
//   xro: XINIT X_IMM_32X1_1DAC1 (DACs off)
// A row: section, q :: c0 .. c7 less the first GETCT, 0, the routine's GETCT; its entries
// node tests/tq/gen-x42.js <outdir>
const fs = require('fs'), path = require('path'); const { compile } = require(path.resolve(__dirname, '..', 'simrun.js'));
const I = (lab, ins) => (lab || '').padEnd(16) + ins + '\n', G = n => I('', 'getct   c' + n), N = 48;
const secs = [{ name: 'xrl', ev: 13, cmd: 'xlut', s: 'sdat' }, { name: 'xro', ev: 12, cmd: 'xdac', s: 'zero' }];
let s = `' tqx42 (gen-x42.js): the streamer's XRL (it reads LUT $1FF) and XRO (its NCO rolls over) as INT1's source, at every clock.\n' A row: section, q :: c0 .. c7 less the first GETCT, 0, the routine's GETCT; its entries.\nCON _clkfreq = 200_000_000\n\nPUB go()\n  coginit(0, @bench, @hubbase)\n\nDAT             org\nbench           mov     ijmp1, #isr\n                mov     ptrb, ptra\n`;
secs.forEach((S, k) => { const L = 'l' + k;
  s += I('', 'mov     q, #0') + I(L, 'call    #clear') + I('', 'mov     zz, #0') + I('', 'xstop') + I('', 'mov     y, q') + I('', 'shl     y, #2') + I('', 'add     y, ptrb') + I('', 'rdlong  x, y') + I('', 'setxfrq x') + I('', 'rdlong  t, ptrb') + I('', 'getct   t0') + I('', `setint1 #${S.ev}`) + G(0) + I('', `xinit   ${S.cmd}, ${S.s}`) + [1, 2, 3, 4, 5, 6, 7].map(G).join('') + Array.from({ length: 26 }, () => I('', 'nop')).join('') + I('', 'waitx   #100') + I('', 'setint1 #0') + I('', 'xstop') + I('', 'call    #fixup');
  s += I('', `debug("TQX42 ${S.name} ", udec_(q), " :: ", udec_reg_array_(#c0, #10), udec_(zz))`) + I('', 'add     q, #1') + I('', `cmp     q, #${N}                  wc`) + `        if_c    jmp     #${L}\n`; });
s += I('', 'debug("BENCH DONE")') + I('done', 'jmp     #done') + I('isr', 'setint1 #0') + G(9) + I('', 'add     zz, #1') + I('', 'reti1');
s += I('clear', 'mov     n, #9') + I('clr', 'altd    n, #c0') + I('', 'mov     0-0, #0') + I('', 'djnf    n, #clr') + I('', 'ret');
s += I('fixup', 'mov     n, #0') + I('fix', 'alts    n, #c0') + I('', 'mov     t, 0-0                  wz') + '        if_nz   sub     t, t0\n' + I('', 'altd    n, #c0') + I('', 'mov     0-0, t') + I('', 'incmod  n, #9                   wc') + '        if_nc   jmp     #fix\n' + I('', 'ret');
s += I('xlut', 'long    X_IMM_4X8_LUT | X_DACS_OFF | $000F_0000 | 16') + I('xdac', 'long    X_IMM_32X1_1DAC1 | X_DACS_OFF | 16') + I('sdat', 'long    $0000_1F00') + I('zero', 'long    0');
for (const r of ['q', 'n', 't', 't0', 'x', 'y', 'zz', 'c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9']) s += I(r, 'long    0');
s += '\n                orgh\nhubbase\n' + Array.from({ length: N }, (_, q) => I('', 'long    ' + Math.floor(0x80000000 / (8 + q)))).join('');
(async () => { const out = process.argv[2]; fs.writeFileSync(path.join(out, 'tqx42.spin2'), s); const r = await compile(s, { debug: true }); fs.writeFileSync(path.join(out, 'tqx42.binary'), Buffer.from(r.binary)); console.log('tqx42', r.binary.length); })().catch(e => console.log('ERR', e.message.slice(0, 500)));
