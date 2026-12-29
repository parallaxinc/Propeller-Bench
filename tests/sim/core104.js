// v104 (item 6): cog-core behaviours changed from a reading of the Verilog (docs/verilog-vs-simulator.md part 2, and
// part 4's WRPIN / RDPIN rows): one PASM program, its results read from hub RAM. bench/bench81.spin2 is the same on a P2.
const { compile, P2Sim } = require('../simrun.js');
const src = `DAT             org
                mov     a, ##$100
                sca     a, #$80         wz
                mov     r1, #0
                wrz     r0
                mov     a, #0
                sca     a, #5           wz
                mov     r3, #0
                wrz     r2
                modcz   _clr, _clr      wcz
                augs    #$12345
        if_c    mov     r4, #1
                mov     r4, #2
                pollct1                 wc
                wrc     r5
                getct   tt
                add     tt, #100
                setq    tt
                waitse1                 wcz
                wrc     r6
                wrz     r7
                setq    ##$DEADBEEF
                nop
                qdiv    a, #3
                mov     r8, ##-1
                muxq    r8, #0
                mov     ptrb, ##$4100
                mov     i, #0
.lp             mov     ptra, ##$5000
                waitx   i
                getct   t0
                calla   #rtn
                getct   t2
                sub     t2, t1
                sub     t1, t0
                wrlong  t1, ptrb++
                wrlong  t2, ptrb++
                incmod  i, #7           wc
        if_nc   jmp     #.lp
                jmp     #hubcode
back            stalli
                mov     ijmp1, #isr
                getct   tt
                addct1  tt, #200
                setint1 #1
                waitint
                getct   r9
                sub     r9, tt
                mov     r10, isrcnt
                allowi
                nop
                nop
                mov     r11, isrcnt
                wrpin   #$4C, #40
                wrpin   #1, #40
                wrpin   #%01_10000_0, #41
                dirh    #41
                outh    #41
                waitx   #50
                outl    #41
                waitx   #20
                rdpin   a, #41          wc
                wrc     r12
                outh    #41
                waitx   #20
                rdpin   r14, #41        wc
                wrc     r13
                setq    #15
                wrlong  r0, ##$4000
                jmp     #$
rtn             getct   t1
                reta
isr             add     isrcnt, #1
                addct1  tt, ##100_000_000
                reti1
isrcnt          long    0
r0              long    0
r1              long    0
r2              long    0
r3              long    0
r4              long    0
r5              long    0
r6              long    0
r7              long    0
r8              long    0
r9              long    0
r10             long    0
r11             long    0
r12             long    0
r13             long    0
r14             long    0
r15             long    0
a               long    0
i               long    0
tt              long    0
t0              long    0
t1              long    0
t2              long    0
                orgh    $1000
hubcode         getct   t0
                rep     #2, #4
                nop
                nop
                getct   t1
                sub     t1, t0
                wrlong  t1, ##$4200
                getct   t0
                nop
                nop
                nop
                nop
                nop
                nop
                nop
                nop
                getct   t1
                sub     t1, t0
                wrlong  t1, ##$4204
                jmp     #back
`;
async function check() {
  const img = await compile(src);
  const p = new P2Sim(); p.load(img.binary); p.run(400000);
  const r = []; for (let k = 0; k < 16; k++) r.push(p.rdL(0x4000 + k * 4) >>> 0);
  const calla = [], reta = []; for (let k = 0; k < 8; k++) { calla.push(p.rdL(0x4100 + k * 8)); reta.push(p.rdL(0x4104 + k * 8)); }
  return { scaZ: [r[0], r[2]], augs: r[4], pollct1: r[5], timeout: [r[6], r[7]], muxq: r[8], waitint: r[9], isr: [r[10], r[11]], stateC: [r[12], r[13]], ticks: r[14],
    p40: p.smart[40].mode, calla, reta, hubRep: p.rdL(0x4200), hubNops: p.rdL(0x4204), halted: p.halted || null };
}
module.exports = { check };
if (require.main === module) check().then(r => console.log(JSON.stringify(r)));