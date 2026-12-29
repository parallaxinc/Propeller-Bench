# Virtual P2 vs. "Parallax Propeller 2 Documentation v35 – Rev B/C Silicon"

An audit of `src/p2sim.js` against the v35 document, chapter by chapter. Spec line numbers refer to the plain-text
extraction of the PDF. Regression checks for the fixes are in `tests/run.js` (tests/sim/audit.spin2, luts.spin2).

## Fixed

**Instructions**
- SETR/SETD/SETS, BMASK, MUXNIBS, MUXQ, MOVBYTS, the pixel ops and MULS's C bit: these opcodes use bits 20/19 as part
  of the opcode, but the simulator read them as WC/WZ and cleared C and/or Z. They no longer touch the flags.
- MIXPIX now follows the SETPIX mode (DMIX/SMIX: $00 $FF V !V S !S D !D); all pixel ops use the spec's
  `((D*DMIX + S*SMIX + $FF) >> 8) max $FF` per byte and take 7 clocks.
- SETQ before DIRx/OUTx/FLTx/DRVx and AKPIN overrides the pin span.
- Q: XORO32 and RDLUT set it, GETXACC sets it to 0, COGINIT/QDIV/QFRAC/QROTATE without SETQ clear it.
- SCA/SCAS: Z is for the value passed to the next instruction.
- ALTI: x10 decrements and x11 increments (they were swapped); %RRR=001 cancels the result write; %RRR=101 substitutes
  D[31:18] into the next instruction for any %DDD/%SSS.

**Cog execution**
- SKIP/SKIPF/EXECF/XBYTE suspension is a CALL depth counted from the pattern (CALL up, RET down), so `_RET_ SKIPF`
  in a subroutine skips in the caller.
- COGINIT loads $000-$1F7; with no free cog it writes $F to D; `%x_1_xxx1` starts a free even/odd pair; cog IDs are
  4 bits. Cogs that stop or restart release their locks.
- A branch to cog/LUT from hub costs 4 clocks; to hub 13 (+1 if not long-aligned).

**Debug interrupt**
- Entry clears the break conditions and jumps through IJMP0; IJMP0/IRET0 are readable/writable in place of INA/INB;
  RETI0 or any `CALLD D,INB WCZ` ends the ISR.
- COGBRK only works from inside a debug ISR, to a cog with bit I (asynchronous break) enabled.
- GETBRK: WCZ keeps the last BRK code and the normal status bits (streamer, WRFAST, hubexec start); WC event bits are
  bit n = event n, CT1 in bit 1 (the v35 GETBRK list had CT1/CT3 reversed; Chip confirmed bit 1 on silicon and has
  corrected the document).
- All debug interrupts (BRK, COGBRK, address match, single step) wait out AUGx/ALTx/SETQ/REP and pending SCA/XORO32
  results. Single steps and address breaks never stop on an instruction that SKIP/SKIPF/EXECF/XBYTE will skip.
- SETLUTS and LUT sharing (GETBRK WC bit 26).

**Hub**
- PTRx[##index20] (AUGS) indexes are unscaled. Block moves (SETQ/SETQ2 + RDLONG/WRLONG/WMLONG) step PTRx by the long
  count, and use the plain PTRx address for PTRx[index]. Block RDLONG sets WC/WZ from the last long.
- Write protect: with it on, the top 16 KB is only at $FC000-$FFFFF.
- LOCKTRY fails on unallocated locks; LOCKREL WC returns the current or last owner.
- QMT is a sticky event set by GETQX/GETQY with no result ready.
- WAITxxx with SETQ: waits for the event or the CT deadline; WC gives C = timed out. CT events re-arm 2^32 clocks on.

**Smart pins and streamer**
- DIR low holds a smart pin in reset: IN low, TX buffer/shifter cleared, WYPIN ignored (so `pinstart` no longer sends
  a NUL byte), repository WXPIN ignored. Raising DIR on an async TX pin raises IN.
- %00010/%00011 are repositories too (unless DAC_MODE M[20:18] = %101). RDPIN acknowledges in every mode.
- Async TX: a word buffered while another shifts out follows it with no gap.
- Async RX: fractional bit periods, N-bit words in Z[31:32-N], RQPIN sees a landed word, landing at N+1.5 bits.
- Streamer: %ppp selects pins in 8-pin steps across all 64 pins; count 0 stops, $FFFF runs for ever; the NCO rate
  used for a capture is the one it started with.

## Not done yet

**Not modelled at all**
- Interrupts INT1-3 (SETINTx/TRGINTx/NIXINTx, STALLI/ALLOWI, IJMPx/IRETx, RESIx, the INT event, GETBRK's INT bits)
  and the debug triggers that depend on them (F/G/H entry, B/C/D single-step) plus event breaks (J, %eeee).
- Smart pin modes other than repository and async serial: NCO, PWM, pulse/transition, sync serial (SPI), counters,
  quadrature, ADC/DAC, USB, SMPS. (Ranked list in the audit notes: NCO, PWM, sync serial and pulse output first.)
- Streamer output modes (LUT/immediate/RDFAST to pins and DACs), DDS/Goertzel, ADC capture.
- Selectable events SE1-4 and pattern match (SETSEx/SETPAT), FIFO block wrap (RDFAST/WRFAST D, FBLOCK, FBW),
  streamer events XMT/XRO/XRL. WAITxxx on these without a SETQ timeout still returns at once.
- HUBSET's L bit (lock W and D settings).

**Known differences kept for now**
- XZERO/XCONT don't queue behind the running streamer command, and XCONT doesn't keep the NCO phase.
- Streamer hub writes happen when the capture is finished (other cogs don't see them during it).
- CORDIC: no hub-slot wait per command, and results queue rather than overwrite when not read in time.
- The A/B input logic/filter field (%FFF) is ignored; A-selector `x100` reads the pin, not its OUT bit; async RX
  takes its bytes straight from the host, not from the pin's A input; overrun queues instead of overwriting.
- The self-modifying-code pipeline is one instruction deep (silicon: two).
- SKIPF always skips for free in cog/LUT (silicon cancels as a 2-clock NOP the first instruction after SKIPF/EXECF and
  every 8th skip in a row); REP in hub exec has no hidden-jump cost.
- RNG: xoshiro128** per call, not the silicon's per-clock xoroshiro128**; SEUSSF/SEUSSR are placeholders.
- FIFO instructions are allowed during hub execution.

## Smart-pin waveform modes (added)
Pulse/cycle (%00100), transition (%00101), NCO frequency (%00110), NCO duty (%00111), PWM triangle (%01000) and
PWM sawtooth (%01001) are now simulated (`waveStart` … `waveRun` in src/p2sim.js). Checked by bench/bench1.spin2,
whose simulator output is the baseline in tests/sim/bench1-expected.txt. Open question for silicon: pulse mode's
phase within each base period (the doc text says high while counter > X[31:16] counting down, i.e. high first;
its example 0-0-1 says low first; the sim follows the example). The B5 pulse tests in the bench will show it.

### Silicon results, 7 Nov 2026 (bench1 on a P2 Edge)
- Pulse mode is **high first** (counter B..1, high while > X[31:16]), as the doc text says; the doc's "0-0-1" example is the other way round.
- NCO frequency output is registered at each add: low until the first add (seen in the X[31:16] phase test).
- Timing from DIRH, as seen by another pin's TESTP: NCO's base period starts 5 clocks later; pulse, transition and PWM 10.
- IN rises ahead of the pin (internal): NCO 3 clocks, triangle 4, sawtooth one base period + 3.
- RDPIN: PWM gave X[31:16] in both halves, transition 1 (level?), pulse 0. NCO Z matched in 1 of 3 tests: open.
After the changes the simulator reproduces all 16 pin patterns and all IN timings; bench2 reads Z and IN clock by clock.

### bench2 on silicon (7 Nov 2026, run twice, identical)
- RDPIN/RQPIN in these modes read a result register loaded only when IN is raised, kept through reset:
  NCO = Z *before* the overflowing add; PWM = X[31:16] in both halves; transition = the final level; pulse = 0.
- IN vs the pin-visible waveform: pulse/transition −5, NCO 0, PWM −4 clocks. AKPIN/RDPIN acknowledge 3 clocks late
  (an event in that window is cleared as well).
- With these, the simulator matches both batches exactly, except the B6 NCO RDPIN value, which is one NCO wrap off
  because DEBUG output takes slightly longer on silicon than in the simulator (open).

### bench3 on silicon (7 Nov 2026, jumpers P0-P2 and P1-P3, 20 and 200 MHz)
- Loop-back: after DRVH/DRVL, INA shows the change 9 clocks later (own pin, the A-input path and the jumper alike).
- At 200 MHz every pin read is one clock later than at 20 MHz (the ~5 ns pad delay reaches a clock): padProp().
- The 13 input modes (%01011-%10111) are now simulated (imAdvance/imClock in p2sim.js); timings fitted:
  start 4 clocks after DIRH, IN/Z show an event 1 clock later, live counts are read one clock later still.
- After a second identical run (14:48): quadrature's periodic Z shows 4 clocks before its IN; %01111 (counting
  levels) samples a clock later than the edge modes; the timeout raises IN a clock after X. With those, batches 1,
  2 and 3 match silicon line for line at 20 and 200 MHz, except the B6 NCO RDPIN value (one wrap; see above).

### bench6: batches 1-3 recorded every clock by the streamer (20, 80, 120, 160, 200 MHz)
- The streamer takes its first sample 2 clocks after XINIT. A register read of INA/INB samples a clock ahead of
  TESTP. A cog's DRVH/DRVL reaches INA 8 clocks later (plus the pad delay below).
- Pad delay: reading a pin (its own, or another through the selector) ~5.6 ns, i.e. an extra clock at 200 MHz but
  not at 160; through the jumper ~1.8 ns more (extra from 160 MHz; at 160 MHz silicon itself varies by an edge).
- NCO: the first add lands 10 clocks after DIRH whatever the base period; IN keeps its timing (B=4 vs B=5 data).
- PWM: IN rises a clock earlier than fitted from batch 1 (now 5 before the pin event).
- Timeout mode: a timeout due on the same clock as an input event still raises IN.
With these, batch 6 matches silicon line for line at 20, 80, 120 and 200 MHz, and batches 1-3 still match.

### From the P2 Verilog (pin.sv, pin_mod.sv, pin_mtr.sv, pin_usb.sv, pin_ser.sv, cog.sv, CORE.sv; 8 Nov 2026)
- Smart-pin IN is one register: set by the mode's `signal`, cleared by any WRPIN/WXPIN/WYPIN/AKPIN/RDPIN to that pin
  (`ack`); RQPIN sends no command. The result register (`pin_czr`) loads only on the mode's `update` and is never
  cleared by DIR: that is why RDPIN keeps the last event's value through reset.
- NCO (pin_mod.sv): the output is bit 31 (frequency) or the carry (duty) of Z+Y *before* the add, i.e. it shows the
  next add's result; so the waveform appears one base period early, which is the "first add at DIRH+10 whatever B" fit.
  The carry flag is a look-ahead too, so the latched result is Z before the overflowing add. WXPIN sets Z to
  X[31:16]<<16 (low half cleared; now so in the simulator). WXPIN does not restart the base-period counter.
- Timeout mode (pin_mtr.sv): Y is loaded from X on the clock it fires, then counts X down: a period is X+1 clocks
  (the "fires a clock after X" fit).
- Inputs: every pad input passes two synchronizer registers (CORE.sv piz/piy) before the pin logic, then the mode's
  own A/B registers. Async serial TX: the load raises IN, starts the start bit and the busy flag on the same clock.
- B6 (bench2's NCO RDPIN value) is not a pin effect: the pin runs on through the DEBUG output between passes, so the
  value it latches measures how long DEBUG took. The simulator's TX busy period counted from the pin instead of the
  load, making every DEBUG byte 5 clocks slow; with that fixed (and the debug ROM's SETQ/RDLONG/WRLONG timed as
  instructions) batch 2 matches silicon completely, B6 included, at 20 and 200 MHz.
- USB: pin_usb.sv is now ported clock by clock (p2sim.js, usbClock). The first packet of batch 5 at each clock (low
  speed at 20 MHz, full speed at 200 MHz) matches the streamer recording clock for clock; every other packet matches
  in waveform and receiver timing once aligned, the offset being the NCO's absolute phase, which depends on how long
  the DEBUG output before it took. Batches 4 and 5 now zero the NCO (NCO mode in reset loads X[31:16] from X[15:0])
  before each packet, so a re-run can be compared exactly.
- USB idle status $49: the error bit is SE1 seen at the first receiver clock after enable. The P2 Edge's floating
  pins read high, and the line left to the host's 15k pull-down takes a while to fall. The simulator models pulled
  lines with an RC settling time (C = 100 pF, an estimate: bench4 needs at least ~65 pF); BENCH-FLOAT-HIGH 0-7 tells
  it those pins float high. DP's IN starts low simply because nothing has emptied the FIFO yet (it rises when a byte
  is taken). WYPIN to both pins clears both INs because each addressed pin takes the command as an acknowledge.

### Batches 4 and 5 re-run with the NCO zeroed (silicon, 8 Nov 2026 01:52; tests/sim/bench-silicon-2026-11-08b.txt)
- Batch 5 (USB packets both ways, low speed at 20 MHz, low and full speed at 200 MHz, every clock recorded): the
  simulator matches silicon on every line at both clocks.
- Batch 4: a pair re-enabled after sitting at J showed no error bit, while the first enable after boot did: a line
  nothing drives keeps the level it was left at. The simulator now holds an undriven USB line at its last level
  (keeping it across mode changes), and uses the outside level only for a line never driven.
- Batch 4's remaining differences are the logger cog's polls landing either side of a status change by a few
  clocks: the cog-to-cog handshake through hub RAM (WRLONG in one cog seen by RDLONG in another) is only
  approximately timed in the simulator.

### bench7 on silicon (8 Nov 2026, run by p2run.py; 20 and 200 MHz): timing between cogs through hub RAM
- A cog polling a long with RDLONG/JMP sees another cog's WRLONG 14..29 clocks after the writer's GETCT, a 16-clock
  sawtooth over the writer's hub phase (WRBYTE alike). The simulator had the same sawtooth 8 phases out of step,
  and a minimum 3 clocks too long.
- Now modelled: a single RDxxxx samples hub RAM at its hub slot (the result lands before the cog's next instruction)
  and a single WRxxxx lands at its slot (`noteWrite`/`rdAt`/`finishRead`), instead of both acting when the instruction
  starts. COGINIT waits for the cog's turn on the hub's sys counter (hub.sv `sys_s`), and the new cog runs the
  warm-boot ROM (cog.sv `booti`: 3 MOVs, SETQ #$1F7, RDLONG 0,PTRB timed against its hub slot, JMP).
  Fitted: P2.SYS_PHASE = 4, P2.START_DELAY = 5 (several settings fit bench7; this one fits bench4 best).
- With these, bench7's 32 hub lines match at both clocks, and batches 1, 2, 3, 5, 6 still match line for line.
- bench7's "probe" and "debug" lines print absolute CT values, which differ (silicon's CT runs from power-up),
  so their lengths and DEBUG costs aren't comparable, except "short" (a fixed text): the simulator is 2 clocks
  cheaper per DEBUG statement at both clocks (open).
- bench4: 20 MHz 3 of 5, 200 MHz 9 of 10. What's left is the order in which the logger sees the host's and the
  device's receivers change, a few clocks apart (open; not hub timing, which a search over the write/read slot
  offsets didn't change).

### bench8 and bench9 on silicon (8 Nov 2026, 20/80/200 MHz): DEBUG timing is what's left
- bench8 is bench4 with the handshake timed. The time from enabling the USB pairs to the SOP WYPIN differs from
  silicon by 1 to 49 clocks from test to test. That stretch starts right after DEBUG output, and the USB NCO runs
  from the enable, so the packet's bit phase (and so what the logger sees) depends on how long the DEBUG statements
  before it took. bench4's remaining lines are a DEBUG timing problem, not a USB or hub one.
- bench9 times DEBUG statements whose output is fixed (silicon / simulator, clocks):

  | statement | 20 MHz | 80 MHz | 200 MHz |
  |---|---|---|---|
  | `debug()` (no output) | 2098 / 2090 | 2098 / 2090 | 2098 / 2090 |
  | `"x"` (2nd pass) | 3190 / 3198 | 5886 / 5902 | 11286 / 11302 |
  | ten characters | 4202 / 4242 | 9634 / 9634 | 20434 / 20434 |
  | `udec(cv)` | 4554 / 4570 | 9650 / 9682 | 20418 / 20442 |
  | three `udec_` | 6298 / 6346 | 13498 / 13562 | 29530 / 29602 |
  | `ubin_byte_` | 4218 / 4218 | 9210 / 9210 | 19410 / 19410 |

  Every difference is a multiple of 8 clocks (whole hub cycles): the debugger's code reaches some hub accesses a
  cycle early or late. Changing the fixed part of block RDLONG/WRLONG by ±1 changes nothing (the next hub access
  absorbs it). Next: trace which hub accesses in the debugger land in a different cycle (open).

### Events and interrupts (bench10 on silicon, 8 Nov 2026, 20 and 200 MHz; ported from cog.sv)
All 16 event traps now follow cog.sv: a source signal sets the trap, JEV/JNEV/POLLEV/WAITEV clear it, and a
level source (CT passed, a pin-high/low mode) sets it again on the next clock. Sources are worked out lazily
(`fire`, `trapAt`): CT1-3, SE1-4 (pin rise/fall/change/high/low, hub lock owned/freed/changed, this or the
companion cog's LUT read/write of $1FC-$1FF), PAT, XFI, ATN, QMT and INT. Not modelled yet: FBW, XMT, XRO, XRL.
INT1-3 follow the int_state machine: SETINTx source or TRGINTx, NIXINTx, STALLI/ALLOWI, RETIx/RESIx, priority
INT1 > INT2 > INT3 (INT1 can interrupt INT2's handler), never inside AUGx/ALTx/SETQ/REP or the debug ISR.
What silicon showed (all reproduced now, 71 of 72 lines at each clock):
- The CT events are levels: after WAITCT1, POLLCT1 keeps returning 1, and a second WAITCT1 returns at once,
  until the next ADDCT1 (the simulator used to treat them as one-shot). WAITCT1 ends 4 clocks after CT reaches
  the target.
- SETSEx/SETPAT report nothing for 2 clocks. A pin edge reaches an SE trap 3 clocks after INA shows it, and the
  PAT trap 2 clocks after (one register fewer). After SETSEx, the previous setting's last signal can still set the
  trap once.
- SETPAT takes its port and its =/!= from the cog's current C and Z (C = 0 INA; Z = 1 equal), not from the
  instruction.
- Interrupt entry: the CALLD goes in at least 3 clocks after the interrupt's signal, in place of the next
  instruction or of a taken branch's refetch (so after TRGINT1 or ALLOWI one more instruction runs). WAITX holds
  interrupts off until it's done. A WAITxxx with a SETQ timeout ends a clock after the deadline.
- Open: an ATN interrupt (int-atn) enters a clock later on silicon than the simulator can place it.

### Streamer and FIFO events (bench11 on silicon, 8 Nov 2026, 20 and 200 MHz; cog_xfr.sv, cog_mem.sv)
- The streamer now follows cog_xfr.sv for timing: XINIT starts at once; XZERO/XCONT fill a one-command buffer
  (2 clocks when it is empty; while it is full they stall until the running command ends) and start on the running
  command's last NCO rollover (XZERO restarts the NCO, XCONT carries its phase on). The NCO starts at the frequency
  value and a command ends on its count'th rollover. All modes now keep this timing; only pin-capture modes move
  data. Events: XRO on each rollover while running, XMT when a buffered command moves in (so never after a plain
  XINIT: on silicon a WAITXMT there waits for ever), XFI when the streamer stops.
- The FIFO now wraps: RDFAST/WRFAST D = 64-byte blocks, FBLOCK sets the next region. Reads run up to 19 longs ahead
  of the program, so the wrap (FBW) comes early: RDFAST #1 shows FBW after the first byte, #2 after 52 bytes;
  WRFAST #1 after the 64th byte written. RDFAST/WRFAST/FBLOCK clear the FBW trap. FBLOCK right after RDFAST still
  steers the first wrap (the hub side hasn't got there yet).
- bench11 matches line for line at both clocks; batches 1-10 unchanged.
- Not modelled: XRL (needs the streamer's LUT output modes, which don't drive pins in the simulator yet).

### Streamer output to pins (bench12 on silicon, 8 Nov 2026, 20 and 200 MHz; cog_xfr.sv)
- The streamer's output modes now drive pins: imm 1/2/4/8/16/32-pin, imm -> LUT (1/2/4/8-bit), RFLONG -> LUT,
  RFBYTE 1/2/4-bit, RFBYTE/RFWORD/RFLONG 8/16/32-pin and the RGB8/RGB16/RGB24 modes, with the 'alternate' bit order,
  the 1/2/4-pin shift (D[3:1]) and the port rotate (D[22:20]). As in cog.sv, outp is ORed with the cog's OUT and
  gated by DIR. The XRL event fires when a LUT mode reads $1FF. Not simulated: DAC outputs, LUMA8/RGBI8 (shown as
  0), HDMI, DDS/Goertzel.
- On silicon a sample's data reaches the pins exactly as the simulator now has it (cog 1 recording every clock),
  and the pins clear the clock the last sample period ends.
- Note: batches 3-6 need jumpers P0-P2 and P1-P3; batch 12 uses P8-P15 so they can stay in place. (With the
  jumpers, two streamer-driven pins wired together read high if either drives high.)
- Simulator detail: a cog's WAITXFI now writes its capture when the cog runs on, after the other cogs have caught
  up to that time, so a capture can record what another cog drives.

### Events and interrupts in hub execution (bench13 on silicon, 8 Nov 2026, 20 and 200 MHz)
- Events behave exactly as in cog execution (CT, SE pin edges, levels: all matched unchanged).
- Branches into hub RAM: the FIFO restarts at the target and waits for its hub slot, so a hub branch costs
  13 + (0..7) clocks (`hubBranch`; P2.HB_PHASE = 2, fitted), not a flat 13. A hub DJNZ loop takes 16 clocks per
  pass. This also applies to RETIx back into hub code and to interrupt entry into a handler in hub RAM, whose
  timing therefore steps in 8s. An interrupt into a handler in cog RAM still costs 4 clocks for the CALLD.
- Matched: TRGINT/ALLOWI entry with handlers in cog RAM, the RETI1 return into hub code (both handler kinds), the
  CT interrupt during a hub DJNZ loop (all but k = 6), NOP runs (all but k = 6), priority, nesting, POLLINT.
- Resolved (8 Nov, later): the debug interrupt's return into hub code is a hub fetch too (13 + slot wait), not
  4 clocks; that had shifted the hub phase of whatever followed a DEBUG statement. And, from cog.sv (state 'go' ->
  'hub fetch' only `if jump (hub) and !interrupt`): a taken branch into hub while an interrupt is pending skips the
  fetch, and the CALLD goes in its place (P2.INT_HUBMID). bench13 now matches all 38 lines at both clocks.

### Pin DACs (bench14 on silicon, 8 Nov 2026; pin.sv pad_m, cog_xfr.sv dac)
- Modelled: DAC_MODE (P[12:10] = %101) levels from P[7:0], the cog DAC channels (TT = 01: cog P[3:0], channel pin&3,
  from SETDACS or the streamer's DAC data per D[27:24]), BIT_DAC (TT = 1x), the smart DAC modes %00001-%00011
  (dither shown as its average, Y[31:16]/256; noise as noise), and the full-scale choice (3.3 V or 2.0 V).
- On silicon a pin in DAC mode reads 0 on its own input, so bench14 drives DACs on P0/P1 and reads them through the
  P0-P2/P1-P3 jumpers on P2/P3 (high above ~1.65 V). Routing and levels matched: SETDACS, the streamer's DAC channels
  (XINIT and XCONT), BIT_DAC by OUT, a level just over half scale.
- Analog settling: the jumpered pin sees a full-swing DAC change ~25 ns later (5-6 clocks at 200 MHz, at most one at
  20 MHz); BIT_DAC a clock more (DAC_NS = 25, an estimate). Falls of a cog channel at the end of a streamer command
  showed up faster on silicon (~1 clock) than rises; not modelled. bench14 is recorded but not part of the exact checks.

## Sync serial smart pins %11100 / %11101 (bench15, 8 Nov 2026)

Ported from pin_ser.sv's sync half: the transmitter shifts on B rising, loads Y on reset/done (X[5]=0) or during the
first bit (X[5]=1); the receiver samples A one clock before (X[5]=0) or at (X[5]=1) the edge and posts Z a clock after
the last bit. The pin is stepped lazily (only around B edges and commands). The shifter and the Y buffer are not cleared
by WRPIN or DIR low, so a word that is never written is sent from whatever was left (silicon agrees).
Checked over the jumpers at 20 and 200 MHz: every receive/transmit IN time, every received word and C flag in the five
normal cases and the back-to-back pair match the P2 exactly. Open, minor: when WYPIN comes only after DIRH, the stale
bits left in the shifters differ from silicon (the transmitted word itself and all timing still match).

## SMPS smart pin %01010 (bench16, 8 Nov 2026)

Ported from pin_mod.sv (pwm_vi): sawtooth PWM where A high at a frame end stalls the restart and B high at any clock
ends the pulse until the next frame. RDPIN returns Z as latched at the last frame start (frame in the top word, the
counter at its top in the bottom word: $0008_0008 for an 8-step frame), IN rises with each frame. Stepped lazily
(base periods and B edges). Feedback came from two pulse-mode pins. A and B input lags fitted on silicon (A 5 - pad
clocks, B 4). Every sampled waveform, IN and Z match at 200 MHz; at 20 MHz all but the case fed by a 3-clock pulse
from a base-4 pulse pin, where the pulse pin itself appears 8 clocks early in the simulator (open, minor).

## Streamer LUMA8 / RGBI8 (bench17, 8 Nov 2026)

The last two RFBYTE colour modes, from cog_xfr.sv: LUMA8 takes its colour from S[2:0] (0 = orange: R = Y, G = Y/2),
RGBI8 from the byte's top three bits with a 5-bit intensity (0 = orange). Checked byte by byte on P8..P15 with the port
rotation picking R, G or B (RGB8 alongside as a reference): every recorded change matches the P2 at 20 and 200 MHz.

## Streamer DDS / Goertzel (bench18, 8 Nov 2026)

Ported from cog_xfr.sv: every clock the 31-bit NCO phase (bits 30:22, scaled by S[11:9], within the LUT block at
S[8:0]) addresses the LUT; the long goes to the DAC channels with each byte's msb inverted, and its sine/cosine bytes are
multiplied by the sum of up to four inputs (±1 each, S[15:12] enables, S[19:16] inverts; two or four inputs are halved)
and summed into the X / Y accumulators that GETXACC reads (Y into the next instruction's S) and clears. SINC2 (D[7])
keeps the products' running sum. XSTOP now ends a running command at once (pins and DACs clear).
Silicon taught two things: the inputs are the pins' IN signals (a smart pin's flag, not its level), and the sums are
read 5 clocks after the sample. With those, every steady window (2560 and 1000 clocks; one, two and three inputs,
inverted, LUT sizes 64/256/512, an off-frequency run) matches the P2 exactly at 20 and 200 MHz. Open: the first
40-clock window of each run after the first (start-up state left by the previous run, within about 900 counts) and the
SINC2 run (it starts from the running sum the previous run left, about 1% off).

## Bit-exact XORO32 / SEUSSF / SEUSSR and CORDIC (bench19, 8 Nov 2026)

XORO32 and SEUSSF/SEUSSR now follow cog_alu_log.sv exactly, and the whole CORDIC (QMUL, QDIV, QFRAC, QSQRT, QROTATE,
QVECTOR, QLOG, QEXP) is a port of hub_cor*.sv (40-bit lanes in BigInt; pipeline timing unchanged at 55 clocks). All 89
results of bench19 (scrambles, an XORO32 chain, and every CORDIC command over a table of awkward inputs, including
division by zero) match the P2 exactly. Only GETRND's sequence still differs (the hub's free-running generator).

## ADC pads and SINC smart pins (bench20, 8 Nov 2026)

P[12:10] = %100 puts a pad in ADC mode: its read state becomes a sigma-delta bitstream from the selected input (GIO,
VIO, the A or B pin at 1x / 3.16x / 10x / 31.6x / 100x). The modulator is ideal and noiseless, with its density fitted
on the P2 Edge: 0.507 + gain × 0.6552 × (V − VIO/2) / VIO (GIO 17.9%, VIO 83.5%). Pin voltages come from what drives
the pin (digital 0 / 3.3 V, DAC levels, through jumpers too) or setAnalog(pin, volts) (default VIO/2). SINC smart pins
%11000 / %11001 follow pin_snc.sv (SINC2 conversion, SINC2 / SINC3 periodic, raw bitstream; internal clock or B rising),
with Z taken as the registers stand when a period ends. Checked with a DAC on P0 read through the P0-P2 jumper:
8192-clock SINC2 conversions of GIO, VIO and DAC levels 0 / 64 / 128 / 192 / 255 and a 3.16x reading all land within a
few counts of silicon (2940 / 13674 / 2962 / 5642 / 8323 / 11021 / 13668 / 9956 on the chip). SINC3 values depend on
the integrators' start state and are not compared.

## Scope smart pin %11010 and SETSCP / GETSCP (bench21, 8 Nov 2026)

Ported from pin_scp.sv: the A input runs through a 70-bit tap line and the selected window (70-tap Tukey, 47-tap Tukey,
30-tap Hann), integrated twice into an 8-bit sample (RDPIN, every clock; C = armed); crossing the trigger levels raises
IN. GETSCP returns the low bytes of the four pins SETSCP picks (hub.sv scp_sig). Checked with an ADC scope pin on P2
reading a DAC on P0 through the jumper: samples for six DAC levels × three filters, C and GETSCP land within the chip's
own noise (a count or two; the shortest window a few counts), and the trigger behaves the same.

### Goertzel, from the P2 Knowledge Base (8 Nov 2026)

Two hardware-verified notes in the P2 Knowledge Base (getxacc.yaml, errata E4 and E5) explained the open first-window
differences of bench18: GETXACC clears the sums only during a Goertzel burst (read idle or in another mode it returns
the live sums and clears nothing), and the sums trail by one term (a burst's last term lands on the first clock of the
next burst). Both are now modelled; every window of bench18 matches the P2 exactly except the SINC2 run and the first
window of the run after it.

## A DAC pin's own ADC (bench22, 8 Nov 2026; pointed out by Chip Gracey)

In DAC mode, OUT high turns the pad's ADC on (pin.sv pad_po; TT = 0x, not in BIT_DAC): IN is then the bitstream of
the pin's own voltage at 1x, and with OUT low IN reads 0. Now modelled (and INA reads ADC / DAC pads through the
same path). On silicon, ones in 4096 samples for DAC levels 0 / 51 / 102 / 153 / 204 / 255 with OUT high:
738 / 1284 / 1805 / 2366 / 2895 / 3439; the simulator gives 734 / 1269 / 1809 / 2344 / 2881 / 3423 (within 1%);
0 everywhere with OUT low and in BIT_DAC, as on silicon.
