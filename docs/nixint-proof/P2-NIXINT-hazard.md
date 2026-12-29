# Propeller 2 silicon: NIXINT in the cycle before a pending interrupt's CALLD

4 December 2026. Measured on a P2 Edge (P2X8C4M64P, 200 MHz) through Propeller Bench's jobs watcher; read against
cog.sv. Benches and the chip's output: `tests/tq/tqx11` .. `tqx33` (`.spin2`, `.binary`, `.p2.txt`).

## In one paragraph

NIXINT1 / NIXINT2 / NIXINT3 is meant to cancel a pending interrupt. If it is the instruction that executes
immediately before that interrupt's CALLD would be taken, it does not cancel it. The interrupt routine is entered
anyway, and the interrupt is left in the idle state while its routine runs. The routine is then unprotected: its own
interrupt can come again inside it, a lower-priority interrupt is not held off, and RETIx changes nothing. If the
source is still asserted, the second entry comes before the routine has executed one instruction, IRETx is
overwritten with the routine's own first address, and RETIx returns to the start of the routine for ever. The cog
keeps running and never gets back to the interrupted code. Nothing in software can detect that it happened.

## The mechanism (cog.sv)

An interrupt goes through four states: 00 idle, 01 signal seen, 10 pending, 11 in its routine.

- The signal is taken up at the last clock ("go") of an instruction: 00 -> 10 (or 00 -> 01 -> 10 if it came earlier in
  the instruction). Call that instruction **A**.
- During the next instruction, **B**, the state is 10, `interruptx` is asserted for the whole cycle, and the CALLD
  that enters the routine is fetched in place of the instruction after B.
- At B's last clock the state normally goes 10 -> 11.

The state logic gives the nix priority over everything else:

    int_nix[j]                                  ?  2'b00      // nix interrupt
    : int_state[j] == 2'b10 && go && int_entr[j]  ?  2'b11      // got event and go, wait for entry calld

So when B is NIXINTx, the state goes to 00 at B's last clock. But the CALLD was fetched during B, while the state
was still 10, and nothing takes it back. It executes.

## When it happens

**NIXINTx is instruction B: the one instruction that runs between the interrupt becoming pending and its CALLD.**

Seen from the signal, the window is instruction A, the one in front of the NIXINT: the hazard occurs if the
interrupt's signal arrives after A's first clock and up to A's last clock.

| Instruction in front of NIXINTx | Width of the window | Measured |
|---|---|---|
| a 2-clock instruction | 2 clocks | tqx14 .. tqx20: two adjacent offsets in every case |
| WAITX #20 (22 clocks) | 22 clocks | tqx21: offsets 7 .. 28 |

So a long instruction in front of NIXINT (a WAITX, a hub read or write, GETQX waiting) makes the hazard as wide as
that instruction.

A signal that arrives during the NIXINT's own two clocks is simply dropped, as intended. One that arrives on the
clock after NIXINT's last clock is kept. A source that is still asserted becomes pending again from that clock.

## What happens then

Measured by having the routine read the interrupt states itself (GETBRK D WCZ), count its entries and its passes,
keep IRETx, and force its way out after 20,000 passes (IRETx := a resume address, RETIx).

| Source | Entries | State inside the routine | What happens |
|---|---|---|---|
| TRGINTx (one shot) | 1 | 00 idle | the routine runs once, unprotected, and returns normally |
| a pin's rise through SE1 (one clock) | 1 | 00 idle | the same |
| CT1 passed (stays asserted) | one per pass, without end | 11 at the first pass, 00 at the next | stuck in the routine |
| a pin high through SE1 (stays asserted) | one per pass, without end | 11 at the first pass, 00 at the next | stuck in the routine |

In the stuck cases IRETx at the first pass is the address of the routine's first instruction: the second entry took
the slot directly behind the first CALLD. From then on every RETIx returns to the routine's start; with the source
still asserted the interrupt is entered again each time.

With the routine entered in state 00 (tqx21, TRGINT1 then NIXINT1, the routine doing TRGINT2):

- the control (NOP in place of NIXINT1): INT1's state inside its routine is 11, and INT2 is held off until RETI1 -
  IRET2 is an address in the main code;
- with NIXINT1: INT1's state inside its routine is 00, and INT2 is entered **inside INT1's routine** - IRET2 is an
  address in that routine.

Also following from state 00, by the Verilog (`isr_busy`), not measured separately: a SKIP / SKIPF / EXECF pattern is
not frozen during the routine.

## How far this was measured

All of the following behave identically, row for row, apart from which state bits are set:

- INT1, INT2 and INT3;
- the interrupted code in cog RAM and in hub RAM (hub-exec);
- sources CT1 passed, SE1 on a pin's rise, SE1 on a pin high (the pin driven by another cog at a clock set to one
  clock's resolution), and TRGINTx;
- the event swept across 40 consecutive clocks in each case (3,600 rows, tqx15 .. tqx20; 2,880 more for REP, tqx22 .. tqx33);
- cog 0, and cog 5 for the first form of the bench (tqx12).

Not measured: the other event sources (SE2 .. SE4, PAT, FBW, XMT, XFI, XRO, XRL, ATN, QMT). The state logic is common
to every source and takes only one signal per interrupt (`ints[int_select[j]]`), so they are expected to fall into the
two groups above: one-clock events behave as the pin's rise, events that stay asserted as CT1. Also not measured:
NIXINT executed inside another interrupt's routine, a routine located in hub RAM, and clock frequencies other than
200 MHz (everything here is in clock counts, not time).

## Ways round, measured

Each was run for INT1 .. INT3, in cog and hub code, with all three swept sources, at each of 40 clocks. "Clean" means:
at every clock the interrupt was either entered properly (state 11 inside, one entry, normal return) or not entered;
never state 00 inside, never a second entry.

| Sequence | Result |
|---|---|
| `NIXINTx` | **hazard** at the clocks of the window |
| `STALLI` / `NIXINTx` / `ALLOWI` | **clean** at every clock |
| `SETINTx #0` / `NIXINTx` | **hazard** remains (2 clocks): a signal at SETINT's own last clock still counts, and NIXINT is then instruction B |
| `SETINTx #0` / one instruction / `NIXINTx` | **clean** at every clock |
| `REP #1,#1` / `NIXINTx` (the NIXINT alone in a REP block) | **hazard, and wider**: 4 clocks |
| `REP #2,#1` / instruction / `NIXINTx` (the NIXINT last of two) | **hazard, and wider**: 6 clocks |
| `REP #2,#1` / `NIXINTx` / instruction (the NIXINT first of two) | **clean** at every clock |
| `REP #3,#1` / `NIXINTx` / instruction / instruction | **clean** at every clock |

Why the first way works: STALLI holds off the CALLD both during its own cycle and after it, so a pending interrupt
cannot be entered behind the NIXINT; the NIXINT then takes it from 10 to 00 with no CALLD in the pipeline. If the
interrupt was already due, it is entered in place of the STALLI, properly, and returns before the STALLI runs.

**REP is a way round only if the NIXINT is not the block's last instruction.** A REP block holds an interrupt's
CALLD off - but not behind its last instruction, where the CALLD is fetched as anywhere else. So a NIXINT that is
last in a REP block is instruction B again, and the window is longer than without the REP: the signal may have come
during the instruction in front of the REP, during the REP itself, or during the block's instructions in front of
the NIXINT - all of them leave the interrupt pending when the NIXINT runs. With one more instruction in the block
behind the NIXINT, no CALLD is fetched during the NIXINT and it cancels cleanly.

What the clean sequences do differently:

- with STALLI / NIXINTx / ALLOWI the source stays selected: a one-clock event that came in time is cancelled, an
  event that is still asserted becomes pending again and is entered, properly, after the ALLOWI;
- with REP / NIXINTx / instruction the same as with STALLI: the source stays selected;
- with SETINTx #0 / instruction / NIXINTx the source is off: the interrupt is either entered properly before the
  NIXINT or does not happen.

What does not help: turning the source off inside the routine. In the stuck case the second entry comes before the
routine's first instruction has run.

## Suggested wording for the documentation

> **NIXINT1 / NIXINT2 / NIXINT3.** If NIXINTx is the instruction that executes immediately before a pending
> interrupt's routine would be entered, the interrupt is not cancelled: its routine is entered, and the interrupt is
> not marked as being serviced while it runs. The routine can then be interrupted by its own interrupt and by
> lower-priority interrupts, and if the interrupt's source is still active the routine is re-entered at once, IRETx
> is lost and the code does not return. To cancel a pending interrupt safely, execute NIXINTx with interrupts
> stalled - `STALLI`, `NIXINTx`, `ALLOWI` - or disable the source first and leave one instruction between -
> `SETINTx #0`, any instruction, `NIXINTx`. A REP block protects NIXINTx only if NIXINTx is not the block's last
> instruction.

## The benches

| Bench | What | Rows |
|---|---|---|
| tqx11, tqx12 | first sight: NIXINT1 swept against CT1 in cog 0 and cog 5 - the P2 prints nothing after the row that hits the window | 111 each |
| tqx13 | the same with the TRGINT rows ahead of it: TRGINT1 then NIXINT1 enters the routine | 119 |
| tqx14 | the routine reports its state, entries, passes and IRET1, and gets out by itself: INT1, TRGINT and CT1 | 34 |
| tqx15, 16, 17 | INT1, INT2, INT3 in cog code: three sources x five sequences x 40 clocks (`gen-x15.js`) | 600 each |
| tqx18, 19, 20 | the same in hub code | 600 each |
| tqx21 | WAITX #20 in front of the NIXINT (48 clocks x 3 sequences), and INT2 inside INT1's unprotected routine | 146 |
| tqx22 .. 27 | INT1 .. 3, cog and hub code: the NIXINT last in a REP block of one and of two (`gen-x15.js ... rep`) | 240 each |
| tqx28 .. 33 | the same with the NIXINT first in a REP block of two and of three (`gen-x15.js ... rep3`) | 240 each |

Propeller Bench's Virtual P2 prints the same as the chip for every one of these rows (v234; `node tests/tq.js`),
including stopping where the chip stops in tqx11 .. tqx13.
