// gen-x34: SKIPF / SKIP patterns ON THE WAYS INTO AND AROUND HUB CODE that tqx8 did not have (it had JMP and CALL from cog code into
// hub code under EXECF). cog.sv shifts the pattern not on a taken branch but on the flushed slot behind it; into hub
// code the simulator does the same without having found that slot in the Verilog - so here is the chip, every pattern:
//   hjh  hub code: JMP (relative) to hub code           hch  hub code: CALL (relative) to a hub routine, RET back into hub code
//   hcr  the same, the routine ending _RET_             hcc  hub code: CALL #\\ to a COG routine, its RET back into hub code
//   hdj  hub code: DJNZ back (taken once, then not)     hjc  hub code: JMP #\\ to cog code, the pattern going on there
//   cjh  cog code: SKIP / SKIPF, JMP into hub code (tqx8's jhub with these two starts)
// each with the pattern started by SKIPF (f) and by SKIP (s), all 64 patterns of six bits. Every instruction is a GETCT.
// A row: section, the pattern :: c0 .. c9 less the first GETCT (0 = did not run; c9 is behind the sequence).
// node tests/tq/gen-x34.js <outdir>
const fs = require('fs'), path = require('path'); const { compile } = require(path.resolve(__dirname, '..', 'simrun.js'));
const I = (lab, ins) => (lab || '').padEnd(16) + ins + '\n', G = n => I('', 'getct   c' + n), N3 = I('', 'nop') + I('', 'nop') + I('', 'nop') + I('', 'nop');
// each: hub code (ST = the start instruction), entered by CALL from cog code with no pattern running; ends RET
const kinds = {
  hjh: p => I(p, 'ST      pat') + G(0) + I('', `jmp     #${p}b`) + G(1) + G(2) + I(p + 'b', 'getct   c3') + G(4) + G(5) + G(6) + N3 + I('', 'ret'),
  hch: p => I(p, 'ST      pat') + G(0) + I('', `call    #${p}s`) + G(3) + G(4) + G(5) + G(6) + N3 + I('', 'ret') + I(p + 's', 'getct   c1') + G(2) + I('', 'ret'),
  hcr: p => I(p, 'ST      pat') + G(0) + I('', `call    #${p}s`) + G(3) + G(4) + G(5) + G(6) + N3 + I('', 'ret') + I(p + 's', 'getct   c1') + '        _ret_   getct   c2\n',
  hcc: p => I(p, 'ST      pat') + G(0) + I('', 'call    #\\sbr') + G(3) + G(4) + G(5) + G(6) + N3 + I('', 'ret'),
  hdj: p => I(p, 'mov     n2, #2') + I('', 'ST      pat') + G(0) + I(p + 'l', 'getct   c1') + I('', `djnz    n2, #${p}l`) + G(2) + G(3) + G(4) + G(5) + N3 + I('', 'ret'),
  hjc: p => I(p, 'ST      pat') + G(0) + I('', 'jmp     #\\ck') + G(1) + G(2) + N3 + I('', 'ret'),
};
const secs = []; for (const k of Object.keys(kinds)) for (const st of ['skipf', 'skip']) secs.push({ name: k + '-' + st[4 - 0] ? k + '-' + (st === 'skipf' ? 'f' : 's') : '', k, st });
let s = `' tqx34 (gen-x34.js): skip patterns on the ways into and around hub code. A row: section, pattern :: c0 .. c9 less the first GETCT.\nCON _clkfreq = 200_000_000\n\nPUB go()\n  coginit(0, @bench, @hubbase)\n\nDAT             org\nbench\n`;
secs.forEach((S, i) => { s += I('', `mov     hp${i}, ##(@H${i} - @hubbase)`) + I('', `add     hp${i}, ptra`); });
s += I('', 'mov     hpx, ##(@HX - @hubbase)') + I('', 'add     hpx, ptra');
const row = (name, lab, call) => I('', 'mov     q, #0') + I(lab, 'mov     pat, q') + I('', 'call    #clear') + I('', 'getct   t0') + call + I('', 'getct   c9') + I('', 'skipf   #0') + I('', 'call    #fixup') + I('', `debug("TQX34 ${name} ", udec_(q), " :: ", udec_reg_array_(#c0, #10))`) + I('', 'add     q, #1') + I('', 'cmp     q, #64                  wc') + '        if_c    jmp     #' + lab + '\n';
secs.forEach((S, i) => { s += row(S.name, 'l' + i, I('', `call    hp${i}`)); });
for (const st of ['skipf', 'skip']) s += row('cjh-' + (st === 'skipf' ? 'f' : 's'), 'lc' + st, I('', `call    #cs${st}`));
s += I('', 'debug("BENCH DONE")') + I('done', 'jmp     #done');
for (const st of ['skipf', 'skip']) s += I('cs' + st, `${st.padEnd(8)}pat`) + G(0) + I('', 'jmp     hpx') + G(1) + G(2) + N3 + I('', 'ret');
s += I('ck', 'getct   c3') + G(4) + G(5) + G(6) + N3 + I('', 'ret') + I('sbr', 'getct   c1') + G(2) + I('', 'ret');
s += I('clear', 'mov     n, #9') + I('clr', 'altd    n, #c0') + I('', 'mov     0-0, #0') + I('', 'djnf    n, #clr') + I('', 'ret');
s += I('fixup', 'mov     n, #0') + I('fix', 'alts    n, #c0') + I('', 'mov     t, 0-0                  wz') + '        if_nz   sub     t, t0\n' + I('', 'altd    n, #c0') + I('', 'mov     0-0, t') + I('', 'incmod  n, #9                   wc') + '        if_nc   jmp     #fix\n' + I('', 'ret');
for (const r of ['pat', 'q', 'n', 'n2', 't', 't0', 'hpx', ...secs.map((S, i) => 'hp' + i), 'c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9']) s += I(r, 'long    0');
s += '                orgh\nhubbase\n';
secs.forEach((S, i) => { s += kinds[S.k]('H' + i).replace(/ST      pat/, S.st.padEnd(8) + 'pat') + I('', 'nop') + I('', 'nop'); });
s += I('HX', 'getct   c3') + G(4) + G(5) + G(6) + N3 + I('', 'ret');
(async () => { const out = process.argv[2]; fs.writeFileSync(path.join(out, 'tqx34.spin2'), s); const r = await compile(s, { debug: true }); fs.writeFileSync(path.join(out, 'tqx34.binary'), Buffer.from(r.binary)); console.log('tqx34', r.binary.length, secs.map(x => x.name).join(' ')); })().catch(e => console.log('ERR', e.message.slice(0, 500)));
