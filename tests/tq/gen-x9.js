// gen-x9: SKIPF / SKIP / EXECF patterns WITH AN INTERRUPT (CT1) landing at every clock of the sequence - cog.sv's isr_busy: the
// pattern waits, unshifted, from the instruction before the interrupt's CALLD to the slot behind the RETI1.
// A row: section, the interrupt's clock offset, c0 .. c8 less the first GETCT (0 = did not run), then the ISR's GETCT (its first), and how many times the ISR ran.
// node tests/tq/gen-x9.js <outdir>
const fs = require('fs'), path = require('path'); const { compile } = require(path.resolve(__dirname, '..', 'simrun.js'));
const P1 = 0b011010110, P2 = 0b000101001, N = 36, BASE = 6;
const plain = ['getct c0', 'getct c1', 'getct c2', 'getct c3', 'getct c4', 'getct c5', 'getct c6', 'getct c7', 'getct c8'];
const secs = [
  { name: 'sf1', start: 'skipf', pat: P1, seq: plain }, { name: 'sf2', start: 'skipf', pat: P2, seq: plain },
  { name: 'sl1', start: 'skip', pat: P1, seq: plain }, { name: 'sl2', start: 'skip', pat: P2, seq: plain },
  { name: 'ex1', start: 'execf', pat: P1, seq: plain }, { name: 'ex2', start: 'execf', pat: P2, seq: plain },
  { name: 'cl1', start: 'skipf', pat: 0b01011010, seq: ['getct c0', 'call #\\sbr', 'getct c3', 'getct c4', 'getct c5', 'getct c6', 'getct c7', 'getct c8'] },
  { name: 'jm1', start: 'skipf', pat: 0b0110100, seq: ['getct c0', 'jmp #\\KJ', 'getct c1', 'getct c2', 'KJ getct c3', 'getct c4', 'getct c5', 'getct c6', 'getct c8'] },
];
const L = (lab, ins) => (lab || '').padEnd(16) + ins + '\n';
let s = `' tqx9 (gen-x9.js): skip patterns with a CT1 interrupt landing at every clock.\n' A row: section, the interrupt's offset, c0 .. c8 less the first GETCT (0 = did not run), the ISR's first GETCT; zz = times the ISR ran.\nCON _clkfreq = 200_000_000\n\nPUB go()\n  coginit(0, @bench, 0)\n\nDAT             org\nbench\n`;
s += L('', 'mov     ijmp1, #isr') + L('', 'mov     q, #0');
secs.forEach((S, k) => { const p = 's' + k;
  s += L(p + 'lp', 'call    #clear') + L('', 'mov     zz, #0') + L('', 'getct   t0') + L('', 'mov     tt, t0') + L('', `add     tt, #${BASE}`) + L('', 'add     tt, q') + L('', 'addct1  tt, #0') + L('', 'setint1 #1');
  if (S.start === 'execf') s += L('', `call    #${p}do`);
  else { s += L('', `${S.start.padEnd(8)}${p}pat`); for (const i of S.seq) { const m = i.match(/^(K\w+ )?(.*)$/); s += L(m[1] ? m[1].trim() : '', m[2].replace(/^(\w+) /, (x, a) => a.padEnd(8))); } }
  s += L('', 'skipf   #0') + L('', 'waitx   #80') + L('', 'setint1 #0') + L('', 'call    #fixup');
  s += L('', `debug("TQX9 ${S.name} ", udec_(q), " :: ", udec_reg_array_(#c0, #10), udec_(zz))`) + L('', 'add     q, #1') + L('', `cmp     q, #${N}                 wc`) + L('if_c', 'jmp     #' + p + 'lp').replace('if_c            ', '        if_c    ') + L('', 'mov     q, #0'); });
s += L('', 'debug("BENCH DONE")') + L('done', 'jmp     #done');
s += L('isr', 'cmp     c9, #0                  wz') + '        if_z    getct   c9\n' + L('', 'add     zz, #1') + L('', 'reti1') + L('sbr', 'getct   c1') + L('', 'getct   c2') + L('', 'ret');
s += L('clear', 'mov     n, #9') + L('clr', 'altd    n, #c0') + L('', 'mov     0-0, #0') + L('', 'djnf    n, #clr') + L('', 'ret');
s += L('fixup', 'mov     n, #0') + L('fix', 'alts    n, #c0') + L('', 'mov     t, 0-0                  wz') + '        if_nz   sub     t, t0\n' + L('', 'altd    n, #c0') + L('', 'mov     0-0, t') + L('', 'incmod  n, #9                   wc') + '        if_nc   jmp     #fix\n' + L('', 'ret');
secs.forEach((S, k) => { const p = 's' + k; if (S.start !== 'execf') return; s += L(p + 'do', `execf   ${p}pat`); S.seq.forEach((i, x) => { const last = x === S.seq.length - 1; s += (x === 0 ? (p + 'seq').padEnd(8) : '        ') + (last ? '_ret_   ' : '        ') + i.replace(/^(\w+) /, (y, a) => a.padEnd(8)) + '\n'; }); });
secs.forEach((S, k) => { const p = 's' + k; s += L(p + 'pat', 'long    ' + (S.start === 'execf' ? `${S.pat} << 10 | ${p}seq` : S.pat)); });
for (const r of ['q', 'n', 't', 't0', 'tt', 'zz', 'c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9']) s += L(r, 'long    0');
(async () => { const out = process.argv[2]; fs.writeFileSync(path.join(out, 'tqx9.spin2'), s); const r = await compile(s, { debug: true }); fs.writeFileSync(path.join(out, 'tqx9.binary'), Buffer.from(r.binary)); console.log('tqx9', r.binary.length); })().catch(e => console.log('ERR', e.message.slice(0, 400)));
