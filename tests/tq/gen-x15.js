// gen-x15: THE NIXINT HAZARD, IN FULL (tqx14 showed it for INT1, CT1, cog code). For one interrupt (INT1, 2 or 3), in cog RAM or in
// hub code, with three kinds of source - CT1 passed (stays up), a pin's RISE (SE1: one clock) and a pin HIGH (SE1: stays
// up; the pin is driven by cog 1 at a clock set from here) - the event is swept across 40 clocks, and where the hazard
// sits one of five things is run:
//   ctl  NOP              NOP      NOP        nothing nixed
//   nix  NIXINTx          NOP      NOP        the hazard
//   stl  STALLI           NIXINTx  ALLOWI     way round A
//   off  SETINTx #0       NIXINTx  NOP        way round B without a spacer
//   ofn  SETINTx #0       NOP      NIXINTx    way round B with one instruction between
// and with a last argument "rep" (tqx22 .. 27), two more:
//   rep  REP #1,#1        NIXINTx  NOP        the NIXINT alone in a REP block (run once)
//   rp2  REP #2,#1        NOP      NIXINTx    the NIXINT last of two in a REP block
// and with "rep3" (tqx28 .. 33):
//   rp3  REP #2,#1        NIXINTx  NOP        the NIXINT first of two in a REP block
//   rp4  REP #3,#1        NIXINTx  NOP        the NIXINT first of three (the block's last is the NOP in the template behind)
// The routine counts its entries (ent: its first instruction) and its passes (cnt), reads the interrupt states at its
// first pass (GETBRK WCZ: bits 3:2 INT1, 5:4 INT2, 7:6 INT3 - %11 in its routine, %00 idle) and IRETx, and gets out by
// itself after 20,000 passes.   A row: section, q :: ent cnt states IRETx
// node tests/tq/gen-x15.js <outdir> <name> <interrupt 1..3> <cog | hub> [rep | rep3]
const fs = require('fs'), path = require('path'); const { compile } = require(path.resolve(__dirname, '..', 'simrun.js'));
const [out, name = 'tqx15', J = '1', where = 'cog'] = process.argv.slice(2), T = name.toUpperCase(), PIN = 20, N = 40, KW = 150;
const srcs = [['ct', 'c', 0, 140, 0], ['rise', 's', 1, 130, 0b001_000000 + PIN], ['high', 's', 1, 130, 0b110_000000 + PIN]];
const SET = process.argv[6] || '';
const vars = SET === 'rep' ? { rep: ['tRep', 'tN', 'tNop'], rp2: ['tRep2', 'tNop', 'tN'] } : SET === 'rep3' ? { rp3: ['tRep2', 'tN', 'tNop'], rp4: ['tRep3', 'tN', 'tNop'] } : { ctl: ['tNop', 'tNop', 'tNop'], nix: ['tN', 'tNop', 'tNop'], stl: ['tStl', 'tN', 'tAlw'], off: ['tSz', 'tN', 'tNop'], ofn: ['tSz', 'tNop', 'tN'] };
const secs = []; for (const s of srcs) for (const v of Object.keys(vars)) secs.push({ name: s[0] + '-' + v, set: 'tS' + s[1], v: vars[v], pin: s[2], base: s[3], sem: s[4] });
const I = (lab, ins) => (lab || '').padEnd(16) + ins + '\n';
const tmpl = p => I(p + 'seq', 'waitct2') + I(p + 'set', 'nop') + I('', 'getct   c0') + I('', 'getct   c1') + I(p + 'v0', 'nop') + I(p + 'v1', 'nop') + I(p + 'v2', 'nop') + I('', 'nop') + I('', 'nop') + I('', 'nop') + I('', 'nop') + I('', 'waitx   #80') + I('', 'ret');
let s = `' ${name} (gen-x15.js): the NIXINT hazard - INT${J}, ${where} code; sections: ${secs.map((x, i) => i + ' ' + x.name).join(', ')}\n' A row: section, q :: entries, passes, the interrupt states at the first pass (GETBRK WCZ), IRET${J} at the first pass.\nCON _clkfreq = 200_000_000\n\nPUB go()\n  coginit(1, @cog1, @hubbase)\n  waitms(20)\n  coginit(0, @bench, @hubbase)\n\nDAT             org\nbench           mov     ijmp${J}, #isr\n                mov     pdesc, ptra\n                add     pdesc, #4\n                mov     hp, ##(@hseq - @hubbase)\n                add     hp, ptra\n                mov     sn, #0\n`;
s += I('seclp', 'rdlong  d0, pdesc') + I('', 'add     pdesc, #4') + I('', 'rdlong  d1, pdesc') + I('', 'add     pdesc, #4') + I('', 'rdlong  sem, pdesc') + I('', 'add     pdesc, #4');
// patch the template (cog: the registers; hub: the longs)
const patch = (sh, src, k) => I('', `mov     i, ${src}`) + (sh ? I('', `shr     i, #${sh}`) : '') + I('', 'and     i, #$1FF') + I('', 'alts    i') + I('', 'mov     x, 0-0') + (where === 'cog' ? I('', `mov     ${['cset', 'cv0', 'cv1', 'cv2'][k]}, x`) : I('', 'mov     y, hp') + I('', `add     y, #${[4, 16, 20, 24][k]}`) + I('', 'wrlong  x, y'));
s += patch(0, 'd0', 0) + patch(9, 'd0', 1) + patch(18, 'd0', 2) + patch(0, 'd1', 3);
s += I('', 'mov     base, d1') + I('', 'shr     base, #11') + I('', 'mov     q, #0');
s += I('qlp', 'mov     ent, #0') + I('', 'mov     cnt, #0') + I('', 'mov     b0, #0') + I('', 'mov     i0, #0') + I('', 'setse1  sem') + I('', 'rdlong  x, ptra') + I('', 'getct   t0') + I('', 'mov     tt, t0') + I('', 'add     tt, base') + I('', 'add     tt, q') + I('', 'mov     x, t0') + I('', `add     x, #${KW}`) + I('', 'addct2  x, #0') + I('', 'testb   d1, #9                  wc') + '        if_c    wrlong  tt, ptra\n        if_nc   addct1  tt, #0\n' + (where === 'cog' ? I('', 'call    #cseq') : I('', 'call    hp'));
s += I('resume', 'stalli') + I('', `setint${J} #0`) + I('', `nixint${J}`) + I('', 'allowi') + I('', 'waitx   ##4000') + I('', 'and     i0, ##$FFFFF') + I('', `debug("${T} ", udec_(sn), " ", udec_(q), " :: ", udec_(ent), " ", udec_(cnt), " ", uhex_(b0), " ", uhex_(i0))`) + I('', 'add     q, #1') + I('', `cmp     q, #${N}                wc`) + '        if_c    jmp     #qlp\n' + I('', 'add     sn, #1') + I('', `cmp     sn, #${secs.length}               wc`) + '        if_c    jmp     #seclp\n' + I('', `debug("${T} isr is at ", uhex_(aisr), ", resume at ", uhex_(ares))`) + I('', 'debug("BENCH DONE")') + I('done', 'jmp     #done');
s += I('isr', 'add     ent, #1') + I('', `setint${J} #0`) + I('', 'getbrk  tmp                     wcz') + I('', 'cmp     cnt, #0                 wz') + '        if_z    mov     b0, tmp\n' + `        if_z    mov     i0, iret${J}\n` + I('', 'add     cnt, #1') + I('', 'cmp     cnt, lim                wz') + `        if_z    mov     iret${J}, #resume\n` + I('', `reti${J}`);
s += tmpl('c');
s += I('tRep', 'rep     #1, #1') + I('tRep2', 'rep     #2, #1') + I('tRep3', 'rep     #3, #1') + I('tNop', 'nop') + I('tStl', 'stalli') + I('tAlw', 'allowi') + I('tSc', `setint${J} #1`) + I('tSs', `setint${J} #4`) + I('tSz', `setint${J} #0`) + I('tN', `nixint${J}`);
s += I('aisr', 'long    isr') + I('ares', 'long    resume') + I('lim', 'long    20_000');
for (const r of ['pdesc', 'hp', 'sn', 'q', 'd0', 'd1', 'sem', 'base', 'i', 'x', 'y', 'ent', 'cnt', 'b0', 'i0', 'tmp', 't0', 'tt', 'c0', 'c1']) s += I(r, 'long    0');
s += `\n                org\ncog1            rdlong  r1, ptra                wz\n        if_z    jmp     #cog1\n                addct1  r1, #0\n                waitct1\n                drvh    #${PIN}\n                waitx   #300\n                drvl    #${PIN}\n                wrlong  #0, ptra\n                jmp     #cog1\nr1              long    0\n`;
s += `\n                orgh\nhubbase         long    0\n` + secs.map(x => I('', `long    ${x.set} | ${x.v[0]} << 9 | ${x.v[1]} << 18, ${x.v[2]} | ${x.pin} << 9 | ${x.base} << 11, ${x.sem}`)).join('') + tmpl('h').replace(/^h(seq|set|v\d)/gm, m => m);
(async () => { fs.writeFileSync(path.join(out, name + '.spin2'), s); const r = await compile(s, { debug: true }); fs.writeFileSync(path.join(out, name + '.binary'), Buffer.from(r.binary)); console.log(name, r.binary.length, secs.length + ' sections'); })().catch(e => console.log('ERR', e.message.slice(0, 500)));
