// (v245) TWO FAULTS A USER'S REPORT FOUND (11 Dec 2026: "PSRAM write stalls in Propeller Bench v244" - Roger Loh's
// p2memorydrv PSRAM driver, which passes on a P2 Edge 32 MB, never returned from its first write on the Virtual P2):
//  1. _RET_ ON A PUSH OR A POP. The driver's init ends  _ret_ push #notify : on the chip the return is to the caller
//     and notify is left on the stack for the next return (cog.sv: the jump takes stk[0], and the stack is written
//     once - pushed). The simulator pushed and popped: it went to notify at once, a stage of the init never ran, and
//     the first request jumped into a table. _ret_ pop likewise moves the stack once and returns to what it popped.
//  2. A CLOCKED PAD (P_SYNC_IO) REGISTERS A SMART PIN'S OUTPUT TOO (PAD_IO.sv). The driver's clock is a P_SYNC_IO
//     transition pin beside a P_SYNC_IO data bus the streamer drives; only the bus had the extra clock, so CLK rose on
//     the clock the data changed and the chips read every command a bit late ($66 as $33).
// The programs here are our own, made the same way; the driver itself is not in the repository.
// Called from run.js; also alone: node tests/psram-drv-checks.js
const path = require('path');
module.exports = async function psramDrvChecks(ctx, DIST, check) {
  const { compile, P2Sim } = require('./simrun.js');
  const R = 0x7F000, hex = v => '$' + (v >>> 0).toString(16);
  const done = async (src, setup) => { const p = new P2Sim(); p.load((await compile(src)).binary); if (setup) setup(p); const t0 = Date.now(); while (p.rdL(R) !== 0x600D && Date.now() - t0 < 20000 && p.now < 4e6) p.run(p.now + 2e4); return p; };

  // ── 1. _RET_ on PUSH and on POP ──
  { const p = await done(`CON _clkfreq = 20_000_000
DAT             org
                call    #s1
                or      rr, #1                 ' back in the caller first
                ret                             ' then to what s1 pushed
s1      _ret_   push    #s2
                bith    rr, #8                 ' (never: the return was taken)
s2              or      rr, #2
                push    #bad
                push    #good
        _ret_   pop     x                       ' x = good, and the return is to good; bad stays
                bith    rr, #9                 ' (never)
bad             bith    rr, #10                ' (never: it is only popped below)
                jmp     #fin
good            or      rr, #4
                pop     y                       ' what is left on the stack: bad
                cmp     x, #good wz
        if_z    or      rr, #8
                cmp     y, #bad wz
        if_z    or      rr, #16
fin             wrlong  rr, ##$7F004
                wrlong  ##$600D, ##$7F000
                jmp     #$
rr              long    0
x               long    0
y               long    0
`);
    check('_RET_ ON A PUSH OR A POP MOVES THE STACK ONCE (cog.sv; a user\'s report, v245): after  _ret_ push #s2  the program is back in its caller and the NEXT return goes to s2 (before: to s2 at once, the caller\'s code never run); after  _ret_ pop x  with good above bad on the stack, x is good, the return is to good and bad is still there to pop (before: two levels went and the return was to bad)',
      p.rdL(R) === 0x600D && p.rdL(R + 4) === 0x1F, hex(p.rdL(R + 4))); }

  // ── 2. a clocked transition pin as the clock of a clocked data pin the streamer drives: the PSRAM's SPI commands ──
  // CLK = P56 a transition pin, one clock a transition (100 MHz at 200); SI = P52 from the streamer, a bit every 2
  // clocks; XINIT then WYPIN at once, as the driver does. $66, $99 and $35 are sent first bit first.
  const prog = (dataSync, clkSync) => `CON _clkfreq = 200_000_000
  CK = 56, CE = 57, SI = 52
DAT             org
                asmclk
                drvh    #CE
                wrpin   ##${dataSync ? 'P_SYNC_IO' : '0'}, #SI
                wrpin   ##P_TRANSITION | P_OE${clkSync ? ' | P_SYNC_IO' : ''}, #CK
                wxpin   #1, #CK
                drvl    #CK
                setxfrq ##$4000_0000
                waitx   ##40_000
                mov     pa, #$66
                call    #snd
                mov     pa, #$99
                call    #snd
                mov     pa, #$35
                call    #snd
                wrlong  ##$600D, ##$7F000
                jmp     #$
snd             rev     pa
                shr     pa, #24                 ' the first bit of the byte first
                drvl    #CE
                drvl    #SI
                xinit   mode, pa
                wypin   #16, #CK
                waitxfi
                fltl    #SI
                drvh    #CE
        _ret_   waitx   #200
mode            long    X_IMM_32X1_1DAC1 | X_PINS_ON | SI << 17 | 8
`;
  const run = async (dataSync, clkSync, timing) => { const p = await done(prog(dataSync, clkSync), q => q.setPsram(1, timing)); p.devRun(p.ps, p.now); return { names: p.ps.log.map(e => e.name).join(', '), qpi: p.ps.chips[0].qpi, race: p.ps.wcount.race || 0, ok: p.rdL(R) === 0x600D }; };
  const both = await run(true, true, 'real'), bothI = await run(true, true, 'ideal'), none = await run(false, false, 'real'), dataOnly = await run(true, false, 'real');
  check('A CLOCKED PAD REGISTERS A SMART PIN\'S OUTPUT TOO (PAD_IO.sv; v245): a P_SYNC_IO transition pin clocking a P_SYNC_IO pin the streamer drives - XINIT, then WYPIN at once - gives the PSRAM its RESET ENABLE, RESET and ENTER QPI with the data changing a clock before each rise, no race (before: CLK had no register, rose as the data changed, and the chip read $33, $4C, $1A); the same with neither pin clocked; and with the data clocked but not the clock the data does change on the rises, which the chip model says (race) and reads a bit late',
    both.ok && both.names === 'RESET ENABLE, RESET, ENTER QPI' && both.qpi && both.race === 0 && bothI.names === both.names && bothI.qpi
    && none.names === both.names && none.qpi && none.race === 0 && dataOnly.race > 0 && !dataOnly.qpi && !/RESET/.test(dataOnly.names), { both, bothI, none, dataOnly });
};
if (require.main === module) (async () => {
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name.slice(0, 160) + (ok ? '' : '\n     got ' + JSON.stringify(got, null, 1).slice(0, 3000))); };
  await module.exports(null, '', check); console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
})();
