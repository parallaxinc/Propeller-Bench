// v105 (item 6, second batch): hub / FIFO / CORDIC / pin behaviours changed from a reading of the Verilog
// (docs/verilog-vs-simulator.md parts 1 and 4): one PASM program, its results read from hub RAM.
// bench/bench82.spin2 is the same on a P2.
const { compile, P2Sim } = require('../simrun.js');
const src = `DAT             org
                setq    ##$40001                ' block count is Q[17:0] + 1 = 2
                wrlong  #$55, ##$4400
                coginit #%10_0001, ##spin       ' cogs 0, 1, 4 running
                coginit #%10_0100, ##spin
                waitx   #100
                mov     r0, #%11_0000
                coginit r0, ##spin      wc      ' new: the free cog of the half-used pair = 5
                wrc     r1
                waitx   #100
                mov     r2, #%11_0000
                coginit r2, ##spin              ' no WC: D stays; starts 2
                waitx   #100
                cogid   #2              wc
                wrc     r3
                mov     r4, #%10_0011
                coginit r4, ##spin      wc      ' explicit odd cog: C = no free pair (6 / 7 is free: 0), D = 3
                wrc     r5
                waitx   #100
                coginit #%10_0110, ##spin
                waitx   #100
                mov     r6, #%10_0111
                coginit r6, ##spin      wc      ' explicit odd cog, no pair free: C = 1 (and it starts)
                wrc     r7
                waitx   #100
                mov     r8, #%11_0000
                coginit r8, ##spin      wc      ' new, none free: D = 15, C = 1
                wrc     r9
                cogid   #9              wc      ' cogs 8..15 are not there
                wrc     r10
                cogid   #7              wc
                wrc     r11
                locknew r12
                locktry r12             wc
                mov     r13, r12
                lockrel r13             wc      ' own release: C = 0, D = the owner
                wrc     r14
                mov     i, #15
.ln             locknew a
                djnz    i, #.ln
                mov     r15, #0
                locknew r15             wc      ' the 17th: D = 15, C = 1
                wrc     r16
                qmul    #3, #5
                qmul    #7, #11
                getqx   r17                     ' back to back: in order
                getqx   r18
                qmul    #3, #5
                qmul    #7, #11
                qmul    #2, #9
                waitx   #200
                getqx   r19                     ' one result register: the last, then the same again with QMT
                getqx   r20
                pollqmt                 wc
                wrc     r21
                qmul    #4, #4
                waitx   #200
                qmul    #6, #6
                getqx   r22                     ' an unread result does not answer for the new command
                wrfast  #0, ##$4500
                mov     r23, #7
                rflong  r23             wz      ' RFLONG in write mode: 0, Z
                wrz     r24
                rdfast  #0, ##$4500
                wfbyte  #$AA                    ' WFBYTE in read mode: nothing
                rdbyte  r25, ##$4500
                drvh    #32
                drvl    #31
                wrpin   ##%0001 << 28, #31      ' P31's A = +1: P32
                wrpin   ##%0111 << 28, #32      ' P32's A = -1: P31
                waitx   #20
                testp   #31             wc
                wrc     r26
                testp   #32             wc
                wrc     r27
                wrpin   ##%0001 << 28 | %0010 << 24 | %001 << 21, #36   ' P36 = P37 AND P38
                drvh    #37
                drvl    #38
                waitx   #20
                testp   #36             wc
                wrc     r28
                drvh    #38
                waitx   #20
                testp   #36             wc
                wrc     r29
                wrpin   ##%0001 << 28 | %0010 << 24 | %011 << 21, #36   ' XOR
                waitx   #20
                testp   #36             wc
                wrc     r30
                wrpin   #%01_00101_0, #40       ' transition: RDPIN = 1 after a train, whatever the level
                wxpin   #10, #40
                dirh    #40
                wypin   #2, #40
                waitx   #100
                rdpin   r31, #40
                setq    #31
                wrlong  r0, ##$4000
                jmp     #$
${Array.from({ length: 32 }, (_, k) => ('r' + k).padEnd(16) + 'long    0').join('\n')}
a              long    0
i               long    0
                orgh    $1000
spin            jmp     #spin
`;
async function check() {
  const img = await compile(src);
  const p = new P2Sim(); p.load(img.binary); p.run(400000);
  const r = []; for (let k = 0; k < 32; k++) r.push(p.rdL(0x4000 + k * 4) >>> 0);
  return { blk: [p.rdL(0x4400), p.rdL(0x4404), p.rdL(0x4408)], newD: [r[0], r[1]], noWc: [r[2], r[3]], expl: [r[4], r[5]], odd: [r[6], r[7]], full: [r[8], r[9]],
    cogid: [r[10], r[11]], lockrel: [r[13], r[14]], locknew: [r[15], r[16]], inOrder: [r[17], r[18]], last: [r[19], r[20], r[21]], fresh: r[22],
    rf: [r[23], r[24]], wf: r[25], sel: [r[26], r[27]], logic: [r[28], r[29], r[30]], tra: r[31], running: p.cogs.map(c => c.running ? 1 : 0).join(''), halted: p.halted || null };
}
module.exports = { check };
if (require.main === module) check().then(r => console.log(JSON.stringify(r)));
