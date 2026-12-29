# Propeller 2 silicon: NIXINTx does not cancel an interrupt whose CALLD is already fetched

A proof that runs on any P2 board in about a second, with nothing connected.

## What it shows

NIXINT1 / NIXINT2 / NIXINT3 is documented as cancelling a pending interrupt. If it is the instruction that executes
immediately before that interrupt's routine would be entered, it does not:

1. The routine is entered anyway.
2. While it runs, the interrupt is marked idle, not "in its routine". The routine is unprotected: its own interrupt
   and lower-priority interrupts can come inside it.
3. If the interrupt's source is still asserted (CT1 passed, a pin level through SE1 ...), the routine is entered
   again before it has executed one instruction. IRETx is overwritten with the routine's own first address, so every
   RETIx goes back to the routine's start. The cog never returns to the interrupted code.

`STALLI` / `NIXINTx` / `ALLOWI` is a clean way round.

## Run it

`NIXINT_Proof.spin2`, with DEBUG enabled (PNut or Propeller Tool: Ctrl+F10; PNut-TS; FlexProp; Propeller Bench).
`NIXINT_Proof.binary` is the same program compiled by PNut-TS with DEBUG, for 200 MHz; load it to RAM and listen at
2,000,000 baud.

Every number it prints is counted by the interrupt routine itself: how many times it was entered, INT1's state as the
routine reads it (`GETBRK D WCZ`, bits 3:2), and IRET1 as it found it.

## What a P2 prints

`output-P2-Edge.txt`: a P2 Edge (P2X8C4M64P) at 200 MHz, 5 December 2026, as captured (the last line is the capture
tool's own: it waited for a different end marker).

    PART 1  TRGINT1 / NOP      (control) : routine entered 1 time(s), INT1 state inside %11
    PART 2  TRGINT1 / NIXINT1            : routine entered 1 time(s), INT1 state inside %0
            >>> NIXINT1 DID NOT CANCEL THE INTERRUPT. Its routine ran with INT1 marked idle (%0): unprotected.
    PART 3A NOP / NOP / NOP            (control), CT1 event moved across it:
            24 positions: the routine was entered at most once at every one. Clean.
    PART 3B NOP / NIXINT1 / NOP        , CT1 event moved across it:
            position 7: ROUTINE ENTERED 20_000 TIMES - stuck in it. IRET1 at the first pass = $5F (the routine itself is at $5F), state at the first pass %11
            position 8: ROUTINE ENTERED 20_000 TIMES - stuck in it. IRET1 at the first pass = $5F (the routine itself is at $5F), state at the first pass %11
            24 positions: stuck in the routine at 2 of them.
    PART 3C STALLI / NIXINT1 / ALLOWI  (the way round), CT1 event moved across it:
            24 positions: the routine was entered at most once at every one. Clean.
    PROOF DONE

How to read it:

- **Part 2 is the fault in its simplest form.** TRGINT1 makes INT1 pending; NIXINT1 is the very next instruction. The
  routine runs once (documented: not at all) and sees INT1's state as %00, where Part 1's control sees %11.
- **Part 3B is the hang.** The CT1 event is moved one clock at a time across the code. At the two positions where the
  event is taken up during the instruction in front of NIXINT1, the routine is entered 20,000 times. It would be for
  ever: the routine counts its entries and forces its way out at 20,000 so that the program can finish. IRET1 at the
  first pass is $5F, the routine's own address. (The state reads %11 at the first pass and %00 from the second on.)
- **Part 3A and 3C** are the control and the way round: one entry at most at all 24 positions.

`output-Virtual-P2.txt` is the same program on Propeller Bench's Virtual P2: identical, line for line.

## Why (cog.sv)

An interrupt's state goes 00 idle -> 10 pending -> 11 in its routine. The CALLD that enters the routine is fetched
during the instruction that follows the one in which the event was taken up, while the state is 10. The state logic
gives the nix priority:

    int_nix[j]                                  ?  2'b00      // nix interrupt
    : int_state[j] == 2'b10 && go && int_entr[j]  ?  2'b11      // got event and go, wait for entry calld

So when that following instruction is NIXINTx, the state goes to 00 at its last clock, but the CALLD already fetched
is not taken back. It executes, with the state at 00.

## The full study

`P2-NIXINT-hazard.md`: the width of the window (as wide as the instruction in front of the NIXINT: 22 clocks behind
a WAITX #20), INT1 / INT2 / INT3, cog and hub code, four kinds of source, eight sequences tried as ways round (REP
helps only if the NIXINT is not the block's last instruction), 6,480 swept rows measured on the chip, what was not
measured, and suggested wording for the documentation.

`p2kb-findings-2026-12-05-nixint.yaml`: the same as findings for the P2 Knowledge Base.

## Files

| File | What |
|---|---|
| `NIXINT_Proof.spin2` | the proof, commented |
| `NIXINT_Proof.binary` | compiled (PNut-TS, DEBUG on, 200 MHz) |
| `output-P2-Edge.txt` | what the P2 Edge printed |
| `output-Virtual-P2.txt` | what Propeller Bench's Virtual P2 printed |
| `P2-NIXINT-hazard.md` | the full study |
| `p2kb-findings-2026-12-05-nixint.yaml` | the findings for the P2 Knowledge Base |

Chip Gracey, with Propeller Bench. 5 December 2026.
