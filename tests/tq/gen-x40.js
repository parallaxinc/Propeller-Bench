// gen-x40: THE THREE SOURCES tqx37 DID NOT REALLY TEST, as INT1's source.
//   lock: first what the chip says without an interrupt (LOCKTRY's C, POLLSE2 behind it), for lock 5 used as it is and for a lock
//         got from LOCKNEW; then SE2 "lock owned" / "lock freed" / "lock changed" as the source, LOCKTRY and LOCKREL in the main code
//   xmt:  the streamer ready for another command - XINIT a command of 10 + q NCO periods, XCONT a second one behind it: the
//         buffer empties when the first ends
//   xro:  the streamer's NCO rolling over - XINIT with the NCO frequency $8000_0000 / (30 + q), so the first rollover moves with q
// A row: section, q :: c0 .. c7 less the first GETCT (0 = not run), 0, the routine's GETCT; its entries
// (tqx40 in tests/tq is this file's first form, without the three RDLUT rows; tqx41 has them)
// node tests/tq/gen-x40.js <outdir> [name]
const fs = require('fs'), path = require('path'); const { compile } = require(path.resolve(__dirname, '..', 'simrun.js'));
const I = (lab, ins) => (lab || '').padEnd(16) + ins + '\n', G = n => I('', 'getct   c' + n), g4 = G(4) + G(5) + G(6) + G(7);
const tail = I('', 'waitx   #9') + g4 + I('', 'rdlong  y, ptrb') + I('', 'nop') + I('', 'nop');
const secs = [
  { name: 'lk-own', ev: 5, pre: ['lockrel lk', 'mov     x, lk', 'or      x, #%000_01_0000', 'setse2  x'], body: G(0) + I('', 'locktry lk                      wc') + G(1) + G(2) + G(3) + g4, n: 1 },
  { name: 'lk-free', ev: 5, pre: ['locktry lk                      wc', 'mov     x, lk', 'or      x, #%000_10_0000', 'setse2  x'], body: G(0) + I('', 'lockrel lk') + G(1) + G(2) + G(3) + g4, n: 1 },
  { name: 'lk-chg', ev: 5, pre: ['lockrel lk', 'mov     x, lk', 'or      x, #%000_11_0000', 'setse2  x'], body: G(0) + I('', 'locktry lk                      wc') + G(1) + G(2) + I('', 'lockrel lk') + G(3) + g4, n: 1 },
  // (a 3-clock RDLUT behind the lock instruction puts the boundaries on the other clocks: which clock the event is at)
  { name: 'lk-own3', ev: 5, pre: ['lockrel lk', 'mov     x, lk', 'or      x, #%000_01_0000', 'setse2  x'], body: G(0) + I('', 'locktry lk                      wc') + I('', 'rdlut   x, a1fc') + G(1) + G(2) + G(3) + g4, n: 1 },
  { name: 'lk-free3', ev: 5, pre: ['locktry lk                      wc', 'mov     x, lk', 'or      x, #%000_10_0000', 'setse2  x'], body: G(0) + I('', 'lockrel lk') + I('', 'rdlut   x, a1fc') + G(1) + G(2) + G(3) + g4, n: 1 },
  { name: 'lk-free4', ev: 5, pre: ['locktry lk                      wc', 'mov     x, lk', 'or      x, #%000_10_0000', 'setse2  x'], body: G(0) + I('', 'lockrel lk') + G(1) + I('', 'rdlut   x, a1fc') + G(2) + G(3) + g4, n: 1 },
  { name: 'xmt', ev: 10, pre: ['setxfrq xf1', 'mov     x, xcmd', 'add     x, #10', 'add     x, q', 'mov     y, xcmd', 'add     y, #40'], body: G(0) + I('', 'xinit   x, #0') + I('', 'xcont   y, #0') + G(1) + G(2) + G(3) + tail, n: 60 },
  { name: 'xro', ev: 12, pre: ['mov     y, q', 'shl     y, #2', 'add     y, ptrb', 'rdlong  x, y', 'setxfrq x', 'mov     x, xcmd', 'add     x, #4'], body: G(0) + I('', 'xinit   x, #0') + G(1) + G(2) + G(3) + tail, n: 60 },
];
let s = `' tqx40 (gen-x40.js): the hub-lock events, and the streamer's XMT and XRO, as INT1's source.\n' A row: section, q :: c0 .. c7 less the first GETCT, 0, the routine's GETCT; its entries.\nCON _clkfreq = 200_000_000\n\nPUB go()\n  coginit(0, @bench, @hubbase)\n\nDAT             org\nbench           mov     ijmp1, #isr\n                mov     ptrb, ptra\n`;
// what the chip says about a lock, with no interrupt: lock 5 as it is, then one from LOCKNEW
for (const how of ['plain', 'new']) {
  s += (how === 'plain' ? I('', 'mov     lk, #5') : I('', 'locknew lk                      wc') + I('', 'mov     x, #0') + I('', 'wrc     x') + I('', 'debug("TQX40 locknew :: ", udec_(lk), udec_(x))'));
  s += I('', 'lockrel lk') + I('', 'mov     x, lk') + I('', 'or      x, #%000_01_0000') + I('', 'setse2  x') + I('', 'nop') + I('', 'nop') + I('', 'pollse2') + I('', 'locktry lk                      wc') + I('', 'wrc     x') + I('', 'nop') + I('', 'nop') + I('', 'pollse2                         wc') + I('', 'wrc     y') + I('', 'locktry lk                      wc') + I('', 'wrc     t');
  s += I('', `debug("TQX40 say-${how} :: ", udec_(x), udec_(y), udec_(t))`);
  secs.filter(S => S.name.startsWith('lk')).forEach((S, k) => { s += row(S, how + k, how); });
}
function row(S, L, tag) {
  return I('', 'mov     q, #0') + I('l' + L, 'call    #clear') + I('', 'mov     zz, #0') + I('', 'xstop') + S.pre.map(x => I('', x)).join('') + I('', 'rdlong  t, ptrb') + I('', 'getct   t0') + I('', `setint1 #${S.ev}`) + S.body + I('', 'waitx   #200') + I('', 'setint1 #0') + I('', 'call    #fixup')
    + I('', `debug("TQX40 ${S.name}${tag ? '-' + tag : ''} ", udec_(q), " :: ", udec_reg_array_(#c0, #10), udec_(zz))`) + (S.n > 1 ? I('', 'add     q, #1') + I('', `cmp     q, #${S.n}                  wc`) + `        if_c    jmp     #l${L}\n` : ''); }
secs.filter(S => !S.name.startsWith('lk')).forEach((S, k) => { s += row(S, 'x' + k, ''); });
s += I('', 'debug("BENCH DONE")') + I('done', 'jmp     #done') + I('isr', 'setint1 #0') + G(9) + I('', 'add     zz, #1') + I('', 'reti1');
s += I('clear', 'mov     n, #9') + I('clr', 'altd    n, #c0') + I('', 'mov     0-0, #0') + I('', 'djnf    n, #clr') + I('', 'ret');
s += I('fixup', 'mov     n, #0') + I('fix', 'alts    n, #c0') + I('', 'mov     t, 0-0                  wz') + '        if_nz   sub     t, t0\n' + I('', 'altd    n, #c0') + I('', 'mov     0-0, t') + I('', 'incmod  n, #9                   wc') + '        if_nc   jmp     #fix\n' + I('', 'ret');
s += I('xcmd', 'long    X_IMM_32X1_1DAC1 | X_DACS_OFF') + I('xf1', 'long    $8000_0000') + I('a1fc', 'long    $1F0');
for (const r of ['lk', 'q', 'n', 't', 't0', 'x', 'y', 'zz', 'c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9']) s += I(r, 'long    0');
s += '\n                orgh\nhubbase\n' + Array.from({ length: 60 }, (_, q) => I('', 'long    ' + Math.floor(0x80000000 / (30 + q)))).join('') + I('', 'long    0[8]');
(async () => { const out = process.argv[2], nm = process.argv[3] || 'tqx40'; s = s.replace(/TQX40/g, nm.toUpperCase()).replace(/tqx40/g, nm); fs.writeFileSync(path.join(out, nm + '.spin2'), s); const r = await compile(s, { debug: true }); fs.writeFileSync(path.join(out, nm + '.binary'), Buffer.from(r.binary)); console.log(nm, r.binary.length); })().catch(e => console.log('ERR', e.message.slice(0, 500)));
