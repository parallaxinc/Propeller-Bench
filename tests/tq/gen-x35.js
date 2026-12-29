// gen-x35: THREE INTERRUPTS AT ONCE. INT1, INT2 and INT3 on CT1, CT2 and CT3; two of them at fixed clocks (INT3 first, then INT2, then
// INT1, four clocks apart - so each routine is interrupted by the next higher one) and the third swept across 64 clocks,
// in three sections (s1: INT1 swept, s2: INT2, s3: INT3). Each routine notes GETCT and its IRET, runs a few NOPs (INT2
// two, INT3 four), turns its source off and returns.
// (behind c6 the main code is a NOP / DJNZ loop, so there is an instruction boundary every 2 or 4 clocks for the CALLDs)
// A row: section, q :: c0 .. c6 (the main code), c7 / c8 / c9 (INT1 / INT2 / INT3's GETCT), all less the first GETCT; IRET1, IRET2, IRET3
// node tests/tq/gen-x35.js <outdir>
const fs = require('fs'), path = require('path'); const { compile } = require(path.resolve(__dirname, '..', 'simrun.js'));
const I = (lab, ins) => (lab || '').padEnd(16) + ins + '\n', G = n => I('', 'getct   c' + n);
let s = `' tqx35 (gen-x35.js): three interrupts at once - one swept (s1: INT1, s2: INT2, s3: INT3), the others at fixed clocks.\n' A row: section, q :: c0 .. c6 (main), c7 / c8 / c9 (INT1 / INT2 / INT3's GETCT) less the first GETCT; IRET1, IRET2, IRET3.\nCON _clkfreq = 200_000_000\n\nPUB go()\n  coginit(0, @bench, 0)\n\nDAT             org\nbench           mov     ijmp1, #isr1\n                mov     ijmp2, #isr2\n                mov     ijmp3, #isr3\n`;
const fixed = { 1: 74, 2: 70, 3: 66 };
for (const sw of [1, 2, 3]) {
  s += I('', 'mov     q, #0') + I('lp' + sw, 'call    #clear') + I('', 'mov     i1, #0') + I('', 'mov     i2, #0') + I('', 'mov     i3, #0') + I('', 'getct   t0');
  for (const j of [1, 2, 3]) s += I('', 'mov     tt, t0') + I('', `add     tt, #${j === sw ? 44 : fixed[j]}`) + (j === sw ? I('', 'add     tt, q') : I('', 'nop')) + I('', `addct${j}  tt, #0`);
  s += I('', 'setint1 #1') + I('', 'setint2 #2') + I('', 'setint3 #3') + G(0) + G(1) + G(2) + G(3) + G(4) + G(5) + I('', 'waitx   #10') + G(6) + I('', 'mov     n2, #40') + I('w' + sw, 'nop') + I('', `djnz    n2, #w${sw}`);
  s += I('', 'setint1 #0') + I('', 'setint2 #0') + I('', 'setint3 #0') + I('', 'call    #fixup') + I('', 'and     i1, ##$FFFFF') + I('', 'and     i2, ##$FFFFF') + I('', 'and     i3, ##$FFFFF');
  s += I('', `debug("TQX35 s${sw} ", udec_(q), " :: ", udec_reg_array_(#c0, #10), uhex_(i1), uhex_(i2), uhex_(i3))`) + I('', 'add     q, #1') + I('', 'cmp     q, #64                  wc') + `        if_c    jmp     #lp${sw}\n`; }
s += I('', 'debug("TQX35 isr1, isr2, isr3 are at ", uhex_(a1), uhex_(a2), uhex_(a3))') + I('', 'debug("BENCH DONE")') + I('done', 'jmp     #done');
s += I('isr1', 'getct   c7') + I('', 'mov     i1, iret1') + I('', 'setint1 #0') + I('', 'reti1');
s += I('isr2', 'getct   c8') + I('', 'mov     i2, iret2') + I('', 'nop') + I('', 'nop') + I('', 'setint2 #0') + I('', 'reti2');
s += I('isr3', 'getct   c9') + I('', 'mov     i3, iret3') + I('', 'nop') + I('', 'nop') + I('', 'nop') + I('', 'nop') + I('', 'setint3 #0') + I('', 'reti3');
s += I('clear', 'mov     n, #9') + I('clr', 'altd    n, #c0') + I('', 'mov     0-0, #0') + I('', 'djnf    n, #clr') + I('', 'ret');
s += I('fixup', 'mov     n, #0') + I('fix', 'alts    n, #c0') + I('', 'mov     t, 0-0                  wz') + '        if_nz   sub     t, t0\n' + I('', 'altd    n, #c0') + I('', 'mov     0-0, t') + I('', 'incmod  n, #9                   wc') + '        if_nc   jmp     #fix\n' + I('', 'ret');
s += I('a1', 'long    isr1') + I('a2', 'long    isr2') + I('a3', 'long    isr3');
for (const r of ['q', 'n', 'n2', 't', 't0', 'tt', 'i1', 'i2', 'i3', 'c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9']) s += I(r, 'long    0');
(async () => { const out = process.argv[2]; fs.writeFileSync(path.join(out, 'tqx35.spin2'), s); const r = await compile(s, { debug: true }); fs.writeFileSync(path.join(out, 'tqx35.binary'), Buffer.from(r.binary)); console.log('tqx35', r.binary.length); })().catch(e => console.log('ERR', e.message.slice(0, 500)));
