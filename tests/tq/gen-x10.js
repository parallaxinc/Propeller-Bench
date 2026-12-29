// gen-x10: A CT1 INTERRUPT LANDING AT EVERY CLOCK OF A RUN OF MIXED INSTRUCTIONS - hub reads and writes, a taken JMP, CALL / RET,
// the CORDIC (GETQX waiting), WAITX, DJNZ, REP, AUGS - in cog RAM and the same in hub code. cog.sv's int_state: the signal
// is taken up at a cycle's end, the next cycle runs whole, then the CALLD. One entry a row (the ISR turns its source off).
// A row: section, the interrupt's clock offset, c0 .. c8 less the first GETCT, then the ISR's GETCT.
// node tests/tq/gen-x10.js <outdir>
const fs = require('fs'), path = require('path'); const { compile } = require(path.resolve(__dirname, '..', 'simrun.js'));
const N = 190, BASE = 6;
const seq = k => `                getct   c0
                rdlong  x, ptrb
                getct   c1
                jmp     #A${k}
                nop
A${k}              getct   c2
                call    #\\sbr
                getct   c4
                qmul    x, x
                getqx   y
                getct   c5
                wrlong  y, ptrb
                waitx   #5
                getct   c6
                mov     n2, #2
B${k}              nop
                djnz    n2, #B${k}
                getct   c7
                rep     #2, #2
                nop
                nop
                mov     x, ##$1234_5678
                getct   c8
`;
let s = `' tqx10 (gen-x10.js): a CT1 interrupt landing at every clock of a run of mixed instructions, in cog RAM and in hub code.
' A row: section, the interrupt's offset, c0 .. c8 less the first GETCT, the ISR's GETCT.
CON _clkfreq = 200_000_000

PUB go()
  coginit(0, @bench, @hubbase)

DAT             org
bench           mov     ijmp1, #isr
                mov     hp, ##(@hseq - @hubbase)
                add     hp, ptra
                mov     ptrb, ##(@hdata - @hubbase)
                add     ptrb, ptra
                mov     q, #0
`;
for (const [k, name] of [[0, 'cog'], [1, 'hub']]) {
  s += `s${k}lp            call    #clear
                getct   t0
                mov     tt, t0
                add     tt, #${BASE}
                add     tt, q
                addct1  tt, #0
                setint1 #1
` + (k === 0 ? seq(0) : `                call    hp\n`) + `                waitx   #30
                setint1 #0
                call    #fixup
                debug("TQX10 ${name} ", udec_(q), " :: ", udec_reg_array_(#c0, #10))
                add     q, #1
                cmp     q, #${N}                wc
        if_c    jmp     #s${k}lp
                mov     q, #0
`; }
s += `                debug("BENCH DONE")
done            jmp     #done
isr             setint1 #0
                getct   c9
                reti1
sbr             getct   c3
                ret
clear           mov     n, #9
clr             altd    n, #c0
                mov     0-0, #0
                djnf    n, #clr
                ret
fixup           mov     n, #0
fix             alts    n, #c0
                mov     t, 0-0                  wz
        if_nz   sub     t, t0
                altd    n, #c0
                mov     0-0, t
                incmod  n, #9                   wc
        if_nc   jmp     #fix
                ret
`;
for (const r of ['q', 'n', 'n2', 't', 't0', 'tt', 'x', 'y', 'hp', 'c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7', 'c8', 'c9']) s += r.padEnd(16) + 'long    0\n';
s += `                orgh\nhubbase\nhdata           long    $0123_4567, 0\nhseq\n` + seq(1) + `                ret\n`;
(async () => { const out = process.argv[2]; fs.writeFileSync(path.join(out, 'tqx10.spin2'), s); const r = await compile(s, { debug: true }); fs.writeFileSync(path.join(out, 'tqx10.binary'), Buffer.from(r.binary)); console.log('tqx10', r.binary.length); })().catch(e => console.log('ERR', e.message.slice(0, 400)));
