// gen-x38: AN INTERRUPT AT EVERY CLOCK OF HUB CODE RUNNING UNDER A SKIP PATTERN (tqx9 had this in cog RAM). The pattern is started in hub
// code by SKIPF or SKIP (in hub code every skipped instruction is cancelled, 2 clocks); the sequence is plain (nine
// GETCTs) or has a CALL to a hub routine in it; the routine either turns its source off (one entry: "1") or leaves it
// up, so it is entered again behind every instruction ("n") - each return a branch back into hub code.
// A row: section, the interrupt's clock offset :: c0 .. c8 less the first GETCT (0 = did not run), the routine's first GETCT, its entries
// node tests/tq/gen-x38.js <outdir>
const fs = require('fs'), path = require('path'); const { compile } = require(path.resolve(__dirname, '..', 'simrun.js'));
const I = (lab, ins) => (lab || '').padEnd(16) + ins + '\n', G = n => I('', 'getct   c' + n), N = 48, BASE = 6;
const P = [0b011010110, 0b000101001];
const hub = { p: (L, st) => I(L, st.padEnd(8) + 'pat') + [0, 1, 2, 3, 4, 5, 6, 7, 8].map(G).join('') + I('', 'nop') + I('', 'nop') + I('', 'ret'),
  c: (L, st) => I(L, st.padEnd(8) + 'pat') + G(0) + I('', `call    #${L}s`) + [3, 4, 5, 6, 7, 8].map(G).join('') + I('', 'nop') + I('', 'nop') + I('', 'ret') + I(L + 's', 'getct   c1') + G(2) + I('', 'ret') };
const secs = []; for (const st of ['skipf', 'skip']) for (const k of ['p', 'c']) for (const pi of [0, 1]) for (const isr of ['1', 'n']) secs.push({ name: (st === 'skipf' ? 'f' : 's') + k + (pi + 1) + isr, st, k, pat: P[pi], isr });
const codes = [...new Set(secs.map(S => S.st + S.k))];
let s = `' tqx38 (gen-x38.js): a CT1 interrupt at every clock of hub code under a SKIPF / SKIP pattern.\n' A row: section, offset :: c0 .. c8 less the first GETCT, the routine's first GETCT, its entries.\nCON _clkfreq = 200_000_000\n\nPUB go()\n  coginit(0, @bench, @hubbase)\n\nDAT             org\nbench\n`;
codes.forEach((c, i) => { s += I('', `mov     hp${i}, ##(@H${i} - @hubbase)`) + I('', `add     hp${i}, ptra`); });
secs.forEach((S, k) => { const L = 'l' + k;
  s += I('', 'mov     q, #0') + I(L, 'call    #clear') + I('', 'mov     zz, #0') + I('', `mov     ijmp1, #isr${S.isr}`) + I('', `mov     pat, #${S.pat}`) + I('', 'getct   t0') + I('', 'mov     tt, t0') + I('', `add     tt, #${BASE}`) + I('', 'add     tt, q') + I('', 'addct1  tt, #0') + I('', 'setint1 #1') + I('', `call    hp${codes.indexOf(S.st + S.k)}`) + I('', 'skipf   #0') + I('', 'waitx   #80') + I('', 'setint1 #0') + I('', 'call    #fixup');
  s += I('', `debug("TQX38 ${S.name} ", udec_(q), " :: ", udec_reg_array_(#c0, #10), udec_(zz))`) + I('', 'add     q, #1') + I('', `cmp     q, #${N}                  wc`) + `        if_c    jmp     #${L}\n`; });
s += I('', 'debug("BENCH DONE")') + I('done', 'jmp     #done');
s += I('isrn', 'cmp     c9, #0                  wz') + '        if_z    getct   c9\n' + I('', 'add     zz, #1') + I('', 'reti1');
s += I('isr1', 'setint1 #0') + I('', 'getct   c9') + I('', 'add     zz, #1') + I('', 'reti1');
s += I('clear', 'mov     n, #9') + I('clr', 'altd    n, #c0') + I('', 'mov     0-0, #0') + I('', 'djnf    n, #clr') + I('', 'ret');
s += I('fixup', 'mov     n, #0') + I('fix', 'alts    n, #c0') + I('', 'mov     t, 0-0                  wz') + '        if_nz   sub     t, t0\n' + I('', 'altd    n, #c0') + I('', 'mov     0-0, t') + I('', 'incmod  n, #9                   wc') + '        if_nc   jmp     #fix\n' + I('', 'ret');
for (const r of ['pat', 'q', 'n', 't', 't0', 'tt', 'zz', ...codes.map((c, i) => 'hp' + i), 'c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9']) s += I(r, 'long    0');
s += '                orgh\nhubbase\n'; codes.forEach((c, i) => { s += hub[c.slice(-1)]('H' + i, c.slice(0, -1)) + I('', 'nop') + I('', 'nop'); });
(async () => { const out = process.argv[2]; fs.writeFileSync(path.join(out, 'tqx38.spin2'), s); const r = await compile(s, { debug: true }); fs.writeFileSync(path.join(out, 'tqx38.binary'), Buffer.from(r.binary)); console.log('tqx38', r.binary.length, secs.length + ' sections'); })().catch(e => console.log('ERR', e.message.slice(0, 500)));
