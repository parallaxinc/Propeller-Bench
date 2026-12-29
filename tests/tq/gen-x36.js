// gen-x36: THE OTHER EVENT SOURCES AS AN INTERRUPT'S SOURCE, each landing at every one of 60 clocks: SE2 on a pin's rise, SE3 on its
// fall, SE4 on any transition, SE1 on the pin low (a level), PAT on INA equal / not equal to a pattern, and ATN
// (COGATN from another cog). Cog 1 makes the event at a clock set from here (WAITCT1, then DRVH / DRVL / COGATN #1).
// The main code is GETCTs with a WAITX #9 and a hub read among them; the routine turns its source off.
// A row: section, q :: c0 .. c5 less the first GETCT, 0 0 0, the routine's GETCT; its entries
// node tests/tq/gen-x36.js <outdir>
const fs = require('fs'), path = require('path'); const { compile } = require(path.resolve(__dirname, '..', 'simrun.js'));
const I = (lab, ins) => (lab || '').padEnd(16) + ins + '\n', G = n => I('', 'getct   c' + n), PIN = 20, N = 60, KW = 150, BASE = KW - 14;
const secs = [
  { name: 'se2-rise', set: [`setse2  #%001_000000 + ${PIN}`], ev: 5, op: 0 }, { name: 'se3-fall', set: [`setse3  #%010_000000 + ${PIN}`], ev: 6, op: 2 },
  { name: 'se4-tran', set: [`setse4  #%011_000000 + ${PIN}`], ev: 7, op: 0 }, { name: 'se1-low', set: [`setse1  #%100_000000 + ${PIN}`], ev: 4, op: 2 },
  { name: 'pat-z0', set: ['modcz   _clr, _clr              wcz', 'setpat  pmask, pmask'], ev: 8, op: 0 }, { name: 'pat-z1', set: ['modcz   _clr, _set              wcz', 'setpat  pmask, pmask'], ev: 8, op: 0 },
  { name: 'atn', set: [], ev: 14, op: 1 } ];
let s = `' tqx36 (gen-x36.js): SE2 rise, SE3 fall, SE4 transition, SE1 low, PAT (Z = 0 / 1), ATN as INT1's source, the event at each of ${N} clocks.\n' A row: section, q :: c0 .. c5 less the first GETCT, 0 0 0, the routine's GETCT; its entries.\nCON _clkfreq = 200_000_000\n\nPUB go()\n  coginit(1, @cog1, @hubbase)\n  waitms(20)\n  coginit(0, @bench, @hubbase)\n\nDAT             org\nbench           mov     ijmp1, #isr\n                mov     ptrb, ptra\n                add     ptrb, #4\n`;
secs.forEach((S, k) => { const L = 'l' + k;
  s += I('', 'mov     q, #0') + I(L, 'call    #clear') + I('', 'mov     zz, #0') + S.set.map(x => I('', x)).join('') + I('', 'rdlong  x, ptra') + I('', 'getct   t0') + I('', 'mov     tt, t0') + I('', `add     tt, #${BASE}`) + I('', 'add     tt, q') + I('', 'mov     x, t0') + I('', `add     x, #${KW}`) + I('', 'addct2  x, #0') + I('', `wrlong  #${S.op}, ptrb`) + I('', 'wrlong  tt, ptra') + I('', 'waitct2');
  s += I('', `setint1 #${S.ev}`) + G(0) + G(1) + G(2) + I('', 'waitx   #9') + G(3) + I('', 'rdlong  x, ptrb') + G(4) + G(5) + I('', 'nop') + I('', 'nop') + I('', 'nop') + I('', 'nop') + I('', 'waitx   ##3000') + I('', 'setint1 #0') + I('', 'call    #fixup');
  s += I('', `debug("TQX36 ${S.name} ", udec_(q), " :: ", udec_reg_array_(#c0, #10), udec_(zz))`) + I('', 'add     q, #1') + I('', `cmp     q, #${N}                  wc`) + `        if_c    jmp     #${L}\n`; });
s += I('', 'debug("BENCH DONE")') + I('done', 'jmp     #done') + I('isr', 'setint1 #0') + G(9) + I('', 'add     zz, #1') + I('', 'reti1');
s += I('clear', 'mov     n, #9') + I('clr', 'altd    n, #c0') + I('', 'mov     0-0, #0') + I('', 'djnf    n, #clr') + I('', 'ret');
s += I('fixup', 'mov     n, #0') + I('fix', 'alts    n, #c0') + I('', 'mov     t, 0-0                  wz') + '        if_nz   sub     t, t0\n' + I('', 'altd    n, #c0') + I('', 'mov     0-0, t') + I('', 'incmod  n, #9                   wc') + '        if_nc   jmp     #fix\n' + I('', 'ret');
s += I('pmask', `long    1 << ${PIN}`);
for (const r of ['q', 'n', 't', 't0', 'tt', 'x', 'zz', 'c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9']) s += I(r, 'long    0');
s += `\n                org\ncog1            mov     pb1, ptra\n                add     pb1, #4\nc1lp            rdlong  r1, ptra                wz\n        if_z    jmp     #c1lp\n                rdlong  op, pb1\n                alts    op, #acts\n                mov     act, 0-0\n                cmp     op, #2                  wz\n        if_z    drvh    #${PIN}\n                addct1  r1, #0\n                waitct1\nact             nop\n                waitx   #300\n                drvl    #${PIN}\n                wrlong  #0, ptra\n                jmp     #c1lp\nacts            drvh    #${PIN}\n                cogatn  #1\n                drvl    #${PIN}\nr1              long    0\nop              long    0\npb1             long    0\n`;
s += '\n                orgh\nhubbase         long    0, 0\n';
(async () => { const out = process.argv[2]; fs.writeFileSync(path.join(out, 'tqx36.spin2'), s); const r = await compile(s, { debug: true }); fs.writeFileSync(path.join(out, 'tqx36.binary'), Buffer.from(r.binary)); console.log('tqx36', r.binary.length); })().catch(e => console.log('ERR', e.message.slice(0, 500)));
