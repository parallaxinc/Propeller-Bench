// gen-x11: more of the interrupt logic on silicon - TWO interrupts (INT1 on CT1 swept across INT2's routine on CT2: priority, a
// routine interrupted), STALLI / ALLOWI and NIXINT1 with the interrupt landing at every clock, TRGINT1 before a plain
// instruction, a JMP, a WAITX, a hub read, under STALLI, nixed - and all of it in the cog asked for.
// (INT3's vector is set to a routine that marks c7: "nix 7" hung the P2 in the first form of this bench - NIXINT1 in the very
// cycle the CALLD is fetched for - and with nothing pending the CALLD's fields are INT3's, cog.sv interrupti.)
// A row: section, the offset, c0 .. c7 less the first GETCT, then INT1's GETCT (c8, "pri") and the other routine's (c9).
// (tqx11 and tqx12 in tests/tq were made by this file's first form - "nix" before "trg", no mark on INT3 - and stop at "nix 6",
// before any TRGINT row; their .spin2 are beside them. tqx13 is this form.)
// node tests/tq/gen-x11.js <outdir> <name> <cog>
const fs = require('fs'), path = require('path'); const { compile } = require(path.resolve(__dirname, '..', 'simrun.js'));
const [out, name = 'tqx11', cog = '0'] = process.argv.slice(2), T = name.toUpperCase();
const I = (lab, ins) => (lab || '').padEnd(16) + ins + '\n', G = n => I('', 'getct   c' + n);
const head = (lab, isr, base) => I(lab, 'call    #clear') + I('', `mov     ijmp1, #${isr}`) + I('', 'getct   t0') + (base === null ? '' : I('', 'mov     tt, t0') + I('', `add     tt, #${base}`) + I('', 'add     tt, q') + I('', 'addct1  tt, #0') + I('', 'setint1 #1'));
const tail = (sec, n, lab, wait = 40) => I('', `waitx   #${wait}`) + I('', 'setint1 #0') + I('', 'setint2 #0') + I('', 'allowi') + I('', 'call    #fixup') + I('', `debug("${T} ${sec} ", udec_(q), " :: ", udec_reg_array_(#c0, #10))`) + (n > 1 ? I('', 'add     q, #1') + I('', `cmp     q, #${n}                wc`) + '        if_c    jmp     #' + lab + '\n' : '') + I('', 'mov     q, #0');
let s = `' ${name} (gen-x11.js): two interrupts, STALLI / ALLOWI, NIXINT1 with a CT1 interrupt landing at every clock; TRGINT1 - in cog ${cog}.\n' A row: section, the offset, c0 .. c7 less the first GETCT, INT1's GETCT (c8, in "pri"), the other routine's (c9).\nCON _clkfreq = 200_000_000\n\nPUB go()\n  coginit(${cog}, @bench, @hubbase)\n${cog === '0' ? '' : '  repeat\n'}\nDAT             org\nbench           mov     ptrb, ptra\n                mov     ijmp2, #isr2\n                mov     ijmp3, #isr3\n                mov     q, #0\n`;
// pri: INT1 (CT1, swept) against INT2 (CT2, fixed), whose routine is 14 clocks before it turns its source off
s += I('prlp', 'call    #clear') + I('', 'mov     ijmp1, #isr1') + I('', 'getct   t0') + I('', 'mov     tt, t0') + I('', 'add     tt, #10') + I('', 'add     tt, q') + I('', 'addct1  tt, #0') + I('', 'mov     tt, t0') + I('', 'add     tt, #32') + I('', 'addct2  tt, #0') + I('', 'setint1 #1') + I('', 'setint2 #2')
  + G(0) + G(1) + G(2) + G(3) + G(4) + G(5) + I('', 'waitx   #10') + G(6) + G(7) + tail('pri', 64, 'prlp', 60);
s += head('stlp', 'isrA', 6) + G(0) + I('', 'stalli') + G(1) + G(2) + I('', 'allowi') + G(3) + G(4) + G(5) + tail('stl', 40, 'stlp');
const trg = [[G(0), I('', 'trgint1'), G(1), G(2), G(3)], [G(0), I('', 'trgint1'), I('', 'jmp     #tj1'), I('', 'nop'), I('tj1', 'getct   c1'), G(2)], [G(0), I('', 'trgint1'), I('', 'waitx   #9'), G(1), G(2)],
  [G(0), I('', 'stalli'), I('', 'trgint1'), G(1), I('', 'allowi'), G(2), G(3), G(4)], [G(0), I('', 'trgint1'), I('', 'nixint1'), G(1), G(2)], [G(0), I('', 'trgint1'), I('', 'rdlong  x, ptrb'), G(1), G(2)],
  [G(0), I('', 'trgint1'), I('', 'stalli'), G(1), G(2), I('', 'allowi'), G(3), G(4)], [G(0), I('', 'setq    #0'), I('', 'trgint1'), G(1), G(2), G(3)]];
trg.forEach((t, k) => { s += head('', 'isrB', null) + I('', 'mov     q, #' + k) + t.join('') + tail('trg', 1, ''); });
s += head('nxlp', 'isrA', 6) + G(0) + G(1) + I('', 'nixint1') + G(2) + G(3) + G(4) + G(5) + tail('nix', 40, 'nxlp');
s += I('', 'debug("BENCH DONE")') + I('done', 'jmp     #done');
s += I('isr1', 'setint1 #0') + G(8) + I('', 'reti1') + I('isr2', 'getct   c9') + I('', 'nop') + I('', 'nop') + I('', 'nop') + I('', 'nop') + I('', 'setint2 #0') + I('', 'reti2');
s += I('isr3', 'getct   c7') + I('', 'reti3');
s += I('isrA', 'setint1 #0') + G(9) + I('', 'reti1') + I('isrB', 'getct   c9') + I('', 'reti1');
s += I('clear', 'mov     n, #9') + I('clr', 'altd    n, #c0') + I('', 'mov     0-0, #0') + I('', 'djnf    n, #clr') + I('', 'ret');
s += I('fixup', 'mov     n, #0') + I('fix', 'alts    n, #c0') + I('', 'mov     t, 0-0                  wz') + '        if_nz   sub     t, t0\n' + I('', 'altd    n, #c0') + I('', 'mov     0-0, t') + I('', 'incmod  n, #9                   wc') + '        if_nc   jmp     #fix\n' + I('', 'ret');
for (const r of ['q', 'n', 't', 't0', 'tt', 'x', 'c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9']) s += I(r, 'long    0');
s += '                orgh\nhubbase         long    $0123_4567, 0\n';
(async () => { fs.writeFileSync(path.join(out, name + '.spin2'), s); const r = await compile(s, { debug: true }); fs.writeFileSync(path.join(out, name + '.binary'), Buffer.from(r.binary)); console.log(name, r.binary.length); })().catch(e => console.log('ERR', e.message.slice(0, 400)));
