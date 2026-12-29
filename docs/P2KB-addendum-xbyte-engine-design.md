# Building on XBYTE: how to design a bytecode engine for the P2 (addendum to the P2 Knowledge Base)

Category: Guides. Aliases: xbyte design, xbyte system, bytecode engine, bytecode interpreter, virtual machine, VM on the P2,
dispatch table, two dispatch tables, bank switching, bounded table, fault vector, skip vectors, checked return, bytecode
branch, bytecode call, guest stack, service cog, feeder cog, mailbox, LUT overlay, code overlay, LUT budget, SETLUTS
mirror, hint channel, fallback, exit cost, keeping XBYTE fed, BenchLift, TinyVM.

STATUS: an addendum, written 27 Dec 2026, to be merged into the P2 Knowledge Base. architecture/xbyte_engine.yaml says
what XBYTE does on each clock. This page says how to build a working engine around it and what each part costs. Its last
section but one maps every part to the existing page it belongs with.

IN THE APP'S REPOSITORY the programs are bench/xbyte-*.spin2 (the three dispatch loops as bench/xbyte-dispatch-xbyte,
-execf and -jmp), the app's page of this is docs/kb-pages/xbyte-engine-design.md (sections 1 to 22 and the sources),
and tests/lane-11-xbyte-guide-checks.js runs every program and holds every [SIM] number.

It was put together from three things: the existing knowledge base; refaQtor's BenchLift project (JavaScript run through
two XBYTE cogs on a P2-EC32MB; Parallax forum thread 178272, "extreme optimization", December 2026); and thirteen small
programs run for this page in Propeller Bench's simulator. Every program printed here was compiled and run exactly as
printed.

## How to read the evidence tags

Each statement carries one of these, and they are not equal:

- [DOC]: Parallax's documentation, as the named knowledge base page already carries it.
- [SILICON]: measured on a P2 Edge and already in guides/silicon-findings-cog-hub.md, under the finding named.
- [SIM]: run for this page on Propeller Bench v260's virtual P2 (PNut-TS, 250 MHz, DEBUG off), 27 Dec 2026. The simulator
  is held to the silicon clock for clock, but none of these runs has been repeated on a chip yet.
- [BENCHLIFT]: measured by the BenchLift project on a P2-EC32MB at 250 MHz. Single runs of one workload: sizes, not constants.
- [SOURCE]: read in BenchLift's source (JsXbyte.pasm, JsFeed.pasm, JsWhole.spin2, whole-build.sh): what that engine does,
  not a measurement.
- [COUNTED]: arithmetic on the lines above.

## 1. What XBYTE costs, and what the rest of an engine costs

XBYTE's dispatch is 6 clocks. That is the smallest number in an engine, and the one that matters least.

| What | Clocks | Tag |
|---|---|---|
| XBYTE dispatch, the routine not counted | 6 | [DOC] xbyte_engine.yaml |
| Whole loop, routine = `_RET_ ADD` : XBYTE | 8 | [DOC], [SIM] 8,206 clocks for 1,024 |
| The same in software: `RFBYTE` / `RDLUT` / `EXECF`, routine = `_RET_ ADD` | 13 | [DOC], [SIM] 13,325 for 1,024; 53,261 for 4,096 |
| The same with `JMP` in place of `EXECF` and a `JMP` back | 15 | [SIM] 15,373 for 1,024 |
| Routine = `RFBYTE` operand, one instruction, a separate `RET` | 12 | [SIM] 12,302 for 1,024 |
| Instructions a vector's skip pattern steps over | 0 | [SILICON] up to 7 in a row; [SIM] same 12,302 whichever one ran |
| A checked path back (13 instructions and the `JMP` to it) | +30 | [SIM] 38 per add where 8 would do; [SOURCE] |
| A taken branch bytecode (`RFVARS`, `ADD PB`, `SUB`, `RDFAST`, `RET`) | 24 | [SIM]; one instruction more made it 32: periods through `RDFAST` move in steps of 8 |
| `RDFAST` alone | 10..17 | [SILICON] hub fifo has priority over rdlong |
| Block read of n longs (`SETQ` or `SETQ2` + `RDLONG`) | 2 + 8 + n + (0..7) | [SILICON] setq block transfer cost; [SIM] 228 and 229 for 215 longs into the LUT |
| Block write of n longs (`SETQ` + `WRLONG`) | 2 + 2 + n + (0..7) | [SILICON] |
| One cog seeing another cog's `WRLONG` | 14..29 | [SILICON] cog to cog hub latency |
| A request to a service cog and its answer (section 12's protocol, a one-instruction job) | 140..144 | [SIM] |
| A Spin2 task handoff (`TASKNEXT`) | about 115 | [BENCHLIFT] study 104 |
| An average instruction of a real engine, cache stalls included | about 600 | [COUNTED] from [BENCHLIFT] study 263: 213,608,575 clocks for 351,031 |
| Leaving that engine for its Spin2 owner, with the work done there | 21,000..57,000 | [COUNTED] from [BENCHLIFT]: time saved per exit removed |

What follows from the table:

- XBYTE is 1.6 times as fast as the best software loop and 1.9 times as fast as the plain one, for a routine of one
  instruction. A longer routine dilutes that. Use XBYTE because it also gives a table, operands, skip patterns and flags
  for nothing, not for the factor.
- In a real engine the dispatch was 1% of an instruction. The fixed work around each instruction (section 8) was 6%. The
  rest was the routine itself and waiting for memory.
- One exit to the slow path cost as much as 35 to 95 instructions that stayed inside. Count exits before clocks (section 18).

- belongs with: architecture/xbyte_engine.yaml (performance)
- source: as tagged; the [SIM] programs are in section 20

## 2. The shape of an engine

Four roles, each with one owner of each thing it writes:

| Role | Runs in | Owns |
|---|---|---|
| Owner | Spin2, with cooperative tasks | Starting and resuming the engine; every rare or awkward case; devices |
| Executor | a cog of its own, in XBYTE | The guest PC, the guest stack pointer, the live frame, while a burst runs |
| Service cog (optional) | a cog of its own, in XBYTE | Bulk work on request (find, copy, fill); looking ahead while idle |
| Memory cog (when code or data is not in hub RAM) | a cog of its own | The external memory's bus |

- Give the executor a whole cog. XBYTE uses the cog's FIFO, its hardware stack, its LUT and PA / PB, and the Spin2
  interpreter in the same cog wants all four. [DOC] xbyte_engine.yaml; [SOURCE]
- The owner hands the guest state over through hub RAM and leaves it alone until the executor says it has stopped. [SOURCE]
- Two cogs can each run two tables (section 4), which makes four kinds of work on two cogs. BenchLift's are: guest
  instructions and call / object setup on the executor; reading ahead and data services on the second cog. [SOURCE]
- The second cog earned its place by doing bulk data work, not by reading ahead. [BENCHLIFT]: reading ahead alone saved
  10 ms of 28.7 s (study 253); giving the same cog copy, fill and property lookup halved the time (study 254:
  14,305 ms against 28,827 ms with it parked).

- belongs with: a new guide; architecture/p2-architecture-mental-model.yaml (a pointer)
- see also: architecture/decomposition/resource-ownership.yaml (one owner for each resource, in general) and
  shared-bus-broker.yaml (the memory cog here is that page's broker)
- source: as tagged

## 3. Starting, stopping and the $1FF marker

    rdfast  #0,stream               ' the bytecodes
    push    #$1ff                   ' the marker
    _ret_   setq    #0              ' start: 256-entry table at LUT $000

- A return to $1FF fetches a bytecode and does not pop, so one PUSH lasts the whole run. [DOC] xbyte_engine.yaml
- A routine may CALL above the marker and must return what it called: the stack has 8 levels, so 7 are left. [DOC]; [COUNTED]
- A routine that changes the table (`_RET_ SETQ`) does not push again. A second marker is never popped. [SOURCE]
- To leave, POP once, in the routine that ends the run. To come back later, PUSH again (section 20's TinyVM leaves at
  its service bytecode and comes back in). [SIM]
- Guest calls do not belong on the hardware stack: section 14.
- An interrupt is never taken between the RET and the bytecode fetch it starts, so an XBYTE cog can use interrupts. [SILICON]
  interrupt never splits ret from xbyte

- belongs with: architecture/xbyte_engine.yaml (starting_xbyte)

## 4. More than one table, and what the mode operand offers

The mode operand of `_RET_ SETQ` (it stays) or `_RET_ SETQ2` (the next bytecode only) picks the table's place and size.
All of [DOC] xbyte_engine.yaml; what is new here is how to use them, each [SIM].

- TWO TABLES THAT STAY. A bytecode whose whole routine is `_RET_ SETQ #256` moves dispatch to a second 256-entry table at
  LUT $100; one whose routine is `_RET_ SETQ #0` moves it back. The same byte value then means two things. A switch
  bytecode has no operand: the byte after it is already read through the other table. (xbyte-two-banks, section 20.)
- A TABLE FOR ONE BYTECODE. A prefix bytecode that ends in `_RET_ SETQ2 #mode` sends only the next bytecode through the
  other table, and dispatch falls back by itself. Use it for a modifier (the Spin2 interpreter does, for its variable
  operators), the persistent form for a different kind of work.
- THE FLAG BIT. With bit 0 of the mode set, C and Z arrive as bits 1 and 0 of the table index. Four bytecodes whose
  numbers differ in those two bits can share one routine and tell themselves apart with IF_C / IF_Z.
  (xbyte-flags-oneshot, section 20: both of these in one run.)
- SMALLER TABLES are in section 5.

BenchLift uses only the two persistent 256-entry modes, with no flag bit, no one-shot table and no small table. [SOURCE]

- belongs with: architecture/xbyte_engine.yaml (mode_persistence.use_case, flag_control)

## 5. A table that cannot be escaped

A 256-entry table that holds 84 real vectors has 172 entries of something else. A byte that should never arrive then
jumps into data. BenchLift's guide says so itself: its unused entries hold code and tags, and its streams must be
trusted. [SOURCE]

The small table modes close that. In the 16-entry mode the index is bytecode[3:0], so every one of the 256 byte values
lands in 16 entries; fill the unused ones with a fault vector. (128, 64 and 32 entries work the same way.) [DOC] for
the modes; [SIM] for this use: $01, $11, $21 and $F1 all ran entry 1, and $E7 ran entry 7's fault vector.

- For bytecodes from outside (a file, a link), use the smallest mode that holds the instruction set, and fill it.
- A bounded table stops a wild jump. It does not check operands or branch targets: those need a pass over the stream
  before it runs, or a check in each routine.
- What it costs is LUT longs: 128 entries for 84 bytecodes is 44 more vectors than the sparse table needs. [COUNTED]

- belongs with: architecture/xbyte_engine.yaml (configuration_patterns: what the small modes are for)

## 6. One routine for several bytecodes

A vector is (skip pattern << 10) | routine address: the 22 high bits say which of the routine's first instructions to
step over. [DOC] xbyte_engine.yaml, language/pasm2/concepts/instruction_skipping.yaml

    arith   rfbyte  arg             ' bit 0
            add     total,arg       ' bit 1
            sub     total,arg       ' bit 2
            xor     total,arg       ' bit 3
            ret                     ' bit 4
    vecAdd  long    arith | (%01100 << 10)
    vecSub  long    arith | (%01010 << 10)
    vecXor  long    arith | (%00110 << 10)

- The instructions stepped over cost nothing: 1,024 ADDs and 1,024 XORs through this routine took the same 12,302
  clocks. [SIM] Up to 7 in a row are free; the 8th, and a skipped FIRST instruction, cost 2. [SILICON] skipf execf xbyte
  skipped instructions are free
- Put `_RET_` only on an instruction that no pattern skips, or end with a plain RET as here (2 clocks). [SIM]
- An operand read and the work that depends on it are skipped together or not at all. [BENCHLIFT] study 112
- A `##` operand is two instructions and takes two pattern bits. [DOC] instruction_skipping.yaml
- What it bought BenchLift's table builder: the same 511 inserts in 17,587 clocks and 3,439 bytes of stream, where
  routines without skip patterns took 22,011 clocks and 4,105 bytes. [BENCHLIFT] study 112

- belongs with: architecture/xbyte_engine.yaml (lut_table_format), language/pasm2/concepts/instruction_skipping.yaml

## 7. Operands and branches

- At dispatch PA holds the bytecode and PB the address of the byte after it. [DOC] xbyte_engine.yaml; [SIM]: adding
  an offset to PB as it arrives reached the right target.
- Operands follow the bytecode and are read with RFBYTE / RFWORD / RFLONG / RFVAR / RFVARS. After reading them, GETPTR
  gives the address of the next bytecode. [DOC] architecture/fifo.yaml
- A branch is `RDFAST #0,target`. It costs 10..17 clocks by the target's hub slot [SILICON], so a loop through it has a
  period that is a multiple of 8: section 20's loop took 32 clocks a pass, 40 with one more 2-clock instruction in the
  branch routine, and still 40 with a second one. [SIM] The first instruction over a step costs 8 clocks; the next
  6 clocks of work cost nothing.
- Give every operand a width the engine and its tools agree on from one list. BenchLift's build script makes the
  executor's vector table and the second cog's operand-skipping table from the same 84 names, and refuses to build if
  they disagree. [SOURCE] whole-build.sh
- The FIFO has read 19 longs ahead. A byte written into the stream closer than that to the read point comes out old:
  do a new RDFAST after changing bytecodes that are about to run. [SILICON] the fifo reads ahead after rdfast

- belongs with: architecture/xbyte_engine.yaml (special_registers, relative_branch_bytecode), architecture/fifo.yaml

## 8. One checked way back

BenchLift's guest table has exactly one `_RET_`. Every routine ends by jumping to it: [SOURCE] JsXbyte.pasm

    advance getptr  zhere                   ' where the FIFO stands
            mov     vpc,zhere
            add     vpc,zbias               ' the guest PC
            cmp     zhere,zlimit    wc      ' past the staged code?
     if_ae  jmp     #mapPC
            cmp     vpc,upper0      wc      ' past the end of the code?
     if_ae  jmp     #xfault
            cmp     ptra,low0       wc      ' guest stack under its floor?
     if_b   jmp     #xfault
            cmp     ptra,high0      wcz     ' or over its roof?
     if_a   jmp     #xfault
            add     zruns,#1
     _ret_  setq    #0

- It costs 30 clocks an instruction (4 for the JMP to it, 26 for its 13 instructions) on top of XBYTE's 6: an add
  that could take 8 takes 38. [SIM] xbyte-checked-return
- It is where the engine learns that the code it is running from is about to run out, that the stream left its bounds,
  and that the guest stack is still inside its array. With bytecodes from outside, keep the bounds.
- Cheaper where the streams are trusted: check the stack only in routines that move it, check the code window only in
  routines that branch, and let the others end in `_RET_`. Not tried in BenchLift.

- belongs with: the new guide

## 9. The LUT is a budget

512 longs hold the tables, and whatever the tables do not use. BenchLift's executor: [SOURCE]

| LUT index | Longs | Holds |
|---|---|---|
| 0..83 | 84 | The guest table: one vector a bytecode |
| 84..255 | 172 | Routines (they run at $254..$2FF) |
| 256..263 | 8 | The second table |
| 264..296 | 33 | Tags: which line of code each window slot holds |
| 297..511 | 215 | One overlay window (runs at $329..$3FF): 3 images take turns in it at study 268, 20 by study 272 |

- LUT index n runs at address $200 + n. [DOC] architecture/lookup_ram.yaml
- RDLUT is 3 clocks where a hub read is 9..16: constants a routine needs belong in spare LUT longs. [DOC]; [SOURCE]
- AN OVERLAY is a block of routines assembled for one LUT address and kept in hub RAM (or further away) until wanted.
  A loader that stays in cog RAM does `SETQ2 #(longs - 1)` / `RDLONG lutIndex,hubPointer` and jumps in; a tag says which
  image is there, so the next use costs a compare. Loading 215 longs took 228 and 229 clocks, under a microsecond at
  250 MHz; one long took 17. [SIM] xbyte-overlay
- The loader must not live in the window it replaces, and nothing still to be run may be in the image being replaced.
  Live values stay in cog registers or hub RAM, never in the window. [SOURCE]
- Boot code is an overlay too: after start-up BenchLift's executor reads new code over its own first registers (up to 54). [SOURCE]

- belongs with: architecture/lookup_ram.yaml (programming_patterns), language/pasm2/setq2.yaml

## 10. Bytecode that does not live in hub RAM

When the program is in PSRAM or on a card, the FIFO still reads hub RAM. BenchLift keeps a window of 32 lines of
64 bytes in hub RAM and maps the guest PC onto it: [SOURCE]

- bias = guest address - hub address of the line. Guest PC = GETPTR + bias; to branch, find or fetch the target's line,
  then `RDFAST #0,target - bias`.
- One line more than the window, a copy of the line that follows the last one, lets an instruction whose operands cross
  the end of the window be read straight through. Before starting within the longest operand's length of a line's
  end (8 bytes there), make sure the next line is present too.
- Tags (which guest line each slot holds) are in the LUT, read with RDLUT on every change of line.
- The FIFO reads 19 longs (76 bytes) ahead, more than a 64-byte line. Do a new RDFAST whenever the line under or after
  the read point is replaced. [SILICON]
- Do not expect reading ahead to hide a slow store: five 512-byte pages fed cold from PSRAM took 203,288 clocks end to
  end, of which the bytecodes took 16,493. [BENCHLIFT] study 113

- belongs with: architecture/fifo.yaml (a pointer to the guide)

## 11. Guessing ahead safely

A second cog can walk the code ahead of the executor (code does not change, so it needs no permission) and fetch the
lines it will want. The rules that keep a wrong guess harmless: [SOURCE] JsFeed.pasm, JsXbyte.pasm

- A guess may cost a transfer. It may never change a guest value or start an input or output.
- Clear a slot's tag before filling it; write the new tag last.
- The reader copies a guessed line into registers of its own, then checks the tag and a generation count again before
  using the copy. If either moved, it fetches the line itself.
- The guesser stops at returns and at branches it cannot follow from the bytes alone.

- belongs with: the new guide

## 12. A second cog as a service

One request at a time, in hub RAM: a command long, the arguments, an answer.

    ' the caller                            ' the service cog
    wrlong  arg,ptra[4]                     idle    rdlong  wake,ptra       wz
    wrlong  command,slot                     if_nz  jmp     #startJob
    cogatn  peerBit                                 waitatn
    .again  rdlong  t,slot  wz                      jmp     #idle
     if_z   jmp     #resume                 ...
            waitatn                                 wrlong  answer,ptra[1]  ' the answer first
            jmp     #.again                         wrlong  #0,ptra         ' then the command long
                                                    cogatn  wake            ' then the wake

- The command long proves completion. Attention only wakes a cog: it is latched, it can be stale, and it does not count.
  Look at the command long first and after every wake. [SOURCE]; [DOC] architecture/cog_attention.yaml
- The caller writes the arguments before the command. The service writes the answer before it clears the command. [SOURCE]
- A cog with nothing else to do parks in WAITATN. A Spin2 task tests the long and does TASKNEXT instead, because
  parking would stop its cog's other tasks. [SOURCE]
- While a request is out, the service cog owns what it was asked to change, and the caller does not touch it. [SOURCE]
- The command long can be the service cog's bytecode: its low byte is the job number, read through the service cog's own
  table by its own FIFO. (xbyte-service-cog, section 20.)
- The round trip is 140..144 clocks for a job of one instruction. [SIM] Send work that is worth it: BenchLift's owner hands
  over copies of 64 bytes and more, fills of 16 bytes and more, and property searches. [SOURCE]

- belongs with: architecture/cog_attention.yaml (a pattern), application-notes (with P2AN007's sharing between cogs)
- see also: language/spin2/patterns/implementation/spin2_mailbox_communication.yaml and spin2_latest_wins_mailbox.yaml
  (the general patterns, in Spin2; this is the PASM2 form with attention, and its cost)

## 13. LUT sharing as a hint

SETLUTS #1 in one cog of an even / odd pair makes the other's LUT writes land in its LUT too. [DOC] architecture/lookup_ram.yaml
BenchLift uses it so the second cog can see which code lines the executor already holds: the executor's tag writes
(section 10) appear in the second cog's LUT with no hub traffic. [SOURCE]

- It is one way and write-only, and it copies every write at any index: keep that whole range free in the receiver. [DOC]; [SOURCE]
- Enable it after both cogs have filled their own tables. Nothing written earlier is copied, and a write that arrives
  during set-up would land in the receiver's vectors. [DOC]; [SOURCE]
- Treat what arrives as a hint only. A missing or stale tag costs a transfer; it must not decide what runs. [SOURCE]
- The copies take the receiver's second LUT port, which a streamer in a LUT mode also uses. [DOC]
- What it bought: 13,101 fewer line fetches in one build (7,435 against 20,536), and 20 ms of 5,769, which one run
  cannot tell from nothing. [BENCHLIFT] study 270

- belongs with: architecture/lookup_ram.yaml (LUT_sharing: a use)

## 14. Guest calls and frames in hub RAM

- The hardware stack has 8 levels and XBYTE holds one. A guest call saves its return point in hub RAM. [DOC]; [SIM] TinyVM
- BenchLift saves a call's nine longs (PC, stack pointer, frame and what goes with them) with one block write and restores
  them with one block read: `SETQ #8` / `WRLONG vpc,depth`. By the block rule that is 13..20 clocks to save and 19..26 to
  restore. [SOURCE]; [COUNTED]
- A saved address has spare high bits (hub addresses are 20 bits). BenchLift sets bit 31 of a saved pointer to say "this
  frame is a constructor's" and of a saved PC to say "return into the middle of a built-in", and tests it on return. No
  extra long a frame. [SOURCE]
- Call set-up can be a bytecode stream of the engine's own: BenchLift's CALL points the FIFO at four bytes kept in hub RAM
  (`byte 1,2,3,4`), runs them through the second table, and then points the FIFO at the callee. [SOURCE]
- Check that a frame fits before writing it, and that there is one to return to. [SIM] TinyVM

- belongs with: the new guide

## 15. Leaving the engine, and coming back

Some work will always be done outside: the rare case, the awkward type, the device.

- A fast path either finishes or leaves everything as it found it, so the slow path can do the whole operation.
  Check kinds, bounds and room first; write afterwards. [SOURCE]
- On the way out, say exactly what is done: take the inputs once, give the resume point behind the bytecode, and write
  "stopped" last. [SIM] TinyVM
- When a helper says "not now, but try again", repeat the one operation, not the whole bytecode: a repeated bytecode can
  count twice or act twice. [SOURCE]
- An operation that can call guest code (a getter, a callback) must keep its own state outside anything that code can
  overwrite, and must not repeat a call the guest has already seen. [SOURCE]

- belongs with: the new guide

## 16. Memory with a lifetime

- Code and tables needed only at start-up can sit in memory that becomes something else afterwards. BenchLift puts both
  cogs' launch images, its start-up tables and its cold pages inside what later becomes the guest stack. [SOURCE]
- Reuse it only on an explicit word from every reader. A cog's ID coming back from COGINIT says the cog started, not that
  it has finished reading its image from hub RAM. BenchLift's two cogs each clear a long when they have made their last
  copy, and the owner waits for both. [SOURCE]
- A block that is about to be overwritten whole need not be read first. [SOURCE]

- belongs with: the new guide; language/spin2/methods/coginit.yaml (the note on what a returned ID proves)

## 17. Waiting

- A dedicated cog with no work parks in WAITATN, provided the other side writes first and signals after, and the cog
  looks again after every wake. [SOURCE]; [DOC]
- The Spin2 owner tests and yields: `repeat while request` / `tasknext()`. TASKNEXT gives other tasks a turn; it does not
  make a long guest run interruptible. [SOURCE]
- An engine with no step limit can be held for ever by a guest loop. BenchLift took its 1,024-instruction limit out for
  speed and has no way to stop a runaway guest. A check on backward branches is the cheap place for one. Not tried.

- belongs with: architecture/cog_attention.yaml, application-notes/p2an005-cooperative-multitasking-tasks.yaml
- see also: language/spin2/patterns/implementation/spin2_cooperative_tasking.yaml

## 18. Measuring an engine

Keep these counters in the engine and read them before and after a job: [SOURCE]

| Counter | What it tells |
|---|---|
| Guest instructions run | The work |
| Exits to the owner, by bytecode | Where the slow path is taken: the list to work down |
| Longest run without an exit | A high-water mark; never subtract two readings of it |
| Clocks inside each table, by GETCT at job start and end | Where each cog's time goes |
| Lines fetched, and guessed lines used | Whether reading ahead is paying |

- Compare the same job with a cog parked: that measures what the cog is worth, with everything else the same. [BENCHLIFT]
- GETCT wraps in 17.18 s at 250 MHz: take differences often enough. [COUNTED]
- A count of exits by bytecode says where, not why. Before writing a fast path, log the operand kinds of the exits.
  BenchLift's largest single win in one stage was an ordinary property write that turned out to be the eighth property
  of an object, which needed a bigger index. [BENCHLIFT] study 271
- Run every timing more than once. Most of BenchLift's rows are single runs, and its smallest steps (a few ms in
  several seconds) cannot be told from noise without repeats.

- belongs with: the new guide

## 19. The order to build in

From BenchLift's own account of what it would do again: [SOURCE]

1. Write the instruction set down: each bytecode's operands, stack effect, table before and after, and what it does when
   it cannot proceed. Make the vector table and every other table from that one list.
2. Write a slow, plain version first (Spin2 will do) and keep it. It is the oracle, and later the slow path.
   The single-step XBYTE loop in architecture/xbyte_engine.yaml (debugging) traces the fast one against it.
3. One cog, code in hub RAM, one mailbox. Prove a few bytecodes and one clean exit. Run long enough to show a leaked marker.
4. Then code from elsewhere: test a branch to the last byte of a line, the wrap of the window, a line replaced mid-read.
5. Then a second cog, starting with the job that moves the most bytes, compared with that cog parked.

- belongs with: the new guide

## 20. Programs run for this page

Each is a whole program. Run one with test_program { file or source, chip: "p2", debug: false, clocks, expect }: the
EXPECT column is what was asked and what passed. P0 (or the pin named) pulses only on the right result, so "2 changes"
means the low-high-low pulse came. All [SIM], Propeller Bench v260, 250 MHz, 27 Dec 2026.

| Program | Shows | Clocks run | EXPECT that passed | Measured |
|---|---|---|---|---|
| xbyte-two-banks | Two tables that stay (section 4) | 2,000,000 | P0 changes 2 | 6,440 bytes; answer 31 |
| xbyte-flags-oneshot | The flag bit; a table for one bytecode (section 4) | 1,000,000 | P1 changes 2 | total 9 |
| xbyte-bounded-table | A 16-entry table with fault vectors (section 5) | 1,000,000 | P1 changes 2, P2 changes 0 | with $E7 in the stream: P1 0, P2 2 |
| xbyte-skip-vectors | One routine, three bytecodes (section 6) | 1,000,000 | P1 changes 2 | 243; 12,302 clocks for 1,024 ADDs and for 1,024 XORs |
| xbyte-branch-loop | A taken branch (section 7) | 1,000,000 | P1 changes 2 | 32,803 clocks for 1,024 passes: 32 a pass, 24 for the branch |
| xbyte-checked-return | The checked way back (section 8) | 1,000,000 | P1 changes 2 | 38,947 clocks for 1,024 adds: 38 each |
| xbyte-overlay | Two images in one LUT window (section 9) | 1,000,000 | P1 changes 2 | total 5 in 3 loads; P2 high 230, 19 and 231 clocks |
| xbyte-service-cog | A request to a second XBYTE cog (section 12) | 2,000,000 | P0 changes 2 | 6,612 bytes; answer 31, 2 replies |
| xbyte-service-cog-timed | The same, P1 high across each request | 2,000,000 | P0 changes 2 | P1 high 140 and 144 clocks |
| xbyte-tinyvm | All of it in one small machine | 2,000,000 | P0 changes 2, P1 changes 0 | 7056; three faults provoked, each P1 changes 2 |
| dispatch-xbyte | XBYTE, routine `_RET_ ADD` | 1,000,000 | P1 changes 2 | P0 span 8,206 for 1,024 |
| dispatch-execf | `RFBYTE` / `RDLUT` / `EXECF` | 1,000,000 | P1 changes 2 | P0 span 13,325 for 1,024; 53,261 for 4,096 |
| dispatch-jmp | `RFBYTE` / `RDLUT` / `JMP` | 1,000,000 | P1 changes 2 | P0 span 15,373 for 1,024 |

On reading the pins: a P0 span is from the DRVH in front of the stream to the DRVL in the ending routine, so it holds
a fixed few clocks more than the bytecodes; two lengths give the cost of one. A pin that is high across `DRVH`, the
work, `DRVL` is high for the work plus 2 clocks.

xbyte-two-banks, xbyte-service-cog, dispatch-xbyte and dispatch-jmp are BenchLift's own programs (BankDemo.spin2,
DualDemo.spin2, xbyte1024.spin2, explicit1024.spin2), unchanged; the rest were written for this page.

### xbyte-two-banks (BenchLift's BankDemo.spin2)

Bytecode 2 means "use the other table" in both tables; bytecode 1 adds its operand in the lower table and doubles in
the upper one. The stream 1,7, 2, 1, 1, 2, 1,3, 0 gives ((7 * 2) * 2) + 3 = 31.

    {Spin2_v47}
    CON
      _clkfreq = 250_000_000
    VAR
      long request, answer
    PUB main() | worker
      worker := coginit(newcog,@engine,@request)
      if worker < 0
        return
      request := @program
      cogatn(decod worker)
      repeat while request
        tasknext()
      cogstop(worker)
      if answer == 31
        pinlow(0)
        pinhigh(0)
        pinlow(0)
    DAT
            org 0
    engine  mov box,ptra
            wrlut #finish,#0
            wrlut #addByte,#1
            wrlut #upper,#2
            mov arg,#257
            wrlut #doubleIt,arg
            add arg,#1
            wrlut #lower,arg
    pollJob rdlong src,box wz
     if_nz  jmp #launch
            waitatn
            jmp #pollJob
    launch  mov total,#0
            rdfast #0,src
            push #$1ff
    lower
     _ret_  setq #0
    addByte rfbyte arg
     _ret_  add total,arg
    upper
     _ret_  setq #256
    doubleIt
     _ret_  shl total,#1
    finish  pop arg
            wrlong total,ptra[1]
            wrlong #0,box
            jmp #pollJob
    box     res 1
    src     res 1
    arg     res 1
    total   res 1
            fit 496
            orgh
    program byte 1,7,2,1,1,2,1,3,0

### xbyte-flags-oneshot

    {Spin2_v47}
    ' Two more XBYTE mode features in one stream:
    '   the flag bit   - with bit 0 of the mode set, C and Z arrive as bits 1 and 0 of the table index,
    '                    so four bytecodes can share one routine and one vector value;
    '   one-shot SETQ2 - a prefix bytecode sends only the NEXT bytecode through the upper table.
    ' P0 brackets the stream; P1 pulses on the expected total.
    CON
      _clkfreq = 250_000_000
    VAR
      long request
    PUB main() | worker
      request := @program
      worker := coginit(newcog,@engine,@request)
      if worker < 0
        return
      repeat while request
        tasknext()
    DAT
            org 0
    engine  rdlong src,ptra
            wrlut #finish,#0
            wrlut #addOne,#1
            wrlut #prefix,#2
            wrlut #byFlags,#4               ' bytecodes 4..7: one routine
            wrlut #byFlags,#5
            wrlut #byFlags,#6
            wrlut #byFlags,#7
            mov idx,#257
            wrlut #doubleIt,idx             ' upper table: bytecode 1 doubles
            mov total,#0
            rdfast #0,src
            drvl #0
            drvl #1
            drvh #0
            push #$1ff
     _ret_  setq #%0_000000_0_1             ' 256 entries at LUT $000, flags written
    addOne
     _ret_  add total,#1
    prefix
     _ret_  setq2 #%1_000000_0_1            ' the next bytecode only: table at LUT $100
    doubleIt
     _ret_  shl total,#1
    byFlags
     if_c   add total,#2                    ' C = index bit 1
     if_z   add total,#1                    ' Z = index bit 0
            ret
    finish  drvl #0
            pop idx
            cmp total,#9 wz
     if_z   drvh #1
     if_z   drvl #1
            wrlong #0,ptra
            cogid idx
            cogstop idx
    src     res 1
    idx     res 1
    total   res 1
            fit 496
            orgh
    program byte 1                          ' 1
            byte 2,1                        ' prefix, then 1 through the upper table: doubled, 2
            byte 1                          ' back in the lower table by itself: 3
            byte 4,5,6,7                    ' + 0 + 1 + 2 + 3 = 9
            byte 0

### xbyte-bounded-table

Change the stream to `byte $01,$11,$E7,$01,$00` and P2 pulses in place of P1: $E7 is entry 7, which faults.

    {Spin2_v47}
    ' A bounded dispatch table: the 16-entry XBYTE mode with a fault vector in every unused entry.
    ' Whatever byte arrives, dispatch lands inside the 16 entries.
    ' P0 brackets the stream; P1 pulses on the expected sum; P2 pulses on a fault.
    CON
      _clkfreq = 250_000_000
    VAR
      long request
    PUB main() | worker
      request := @program
      worker := coginit(newcog,@engine,@request)
      if worker < 0
        return
      repeat while request
        tasknext()
    DAT
            org 0
    engine  rdlong src,ptra
            mov idx,#0
    .fill   wrlut #fault,idx                ' all 16 entries: fault
            incmod idx,#15 wc
     if_nc  jmp #.fill
            wrlut #finish,#0                ' then the two real bytecodes
            wrlut #addOne,#1
            mov total,#0
            rdfast #0,src
            drvl #0
            drvl #1
            drvl #2
            drvh #0
            push #$1ff
     _ret_  setq #%00000_110_0              ' %AAAAA110F: 16 entries at LUT $000, index = bytecode[3:0]
    addOne
     _ret_  add total,#1
    fault   pop idx                         ' an unused entry: leave XBYTE, flag it
            drvl #0
            drvh #2
            drvl #2
            jmp #done
    finish  drvl #0
            pop idx
            cmp total,#4 wz
     if_z   drvh #1
     if_z   drvl #1
    done    wrlong #0,ptra
            cogid idx
            cogstop idx
    src     res 1
    idx     res 1
    total   res 1
            fit 496
            orgh
    program byte $01,$11,$21,$F1,$00

### xbyte-skip-vectors

For the timing, make the stream `word $0101[1024]` / `byte 0` with `expect long 1024` (1,024 ADDs of 1), then
`word $0103[1024]` with `expect long 0` (1,024 XORs of 1): the P0 span is 12,302 clocks both times.

    {Spin2_v47}
    ' One routine, three bytecodes: each LUT vector carries its own skip pattern.
    ' P0 brackets the stream; P1 pulses when the result is the expected one.
    CON
      _clkfreq = 250_000_000
    VAR
      long request
    PUB main() | worker
      request := @program
      worker := coginit(newcog,@engine,@request)
      if worker < 0
        return
      repeat while request
        tasknext()
    DAT
            org 0
    engine  rdlong src,ptra
            wrlut #finish,#0
            wrlut vecAdd,#1
            wrlut vecSub,#2
            wrlut vecXor,#3
            mov total,#0
            rdfast #0,src
            drvl #0
            drvl #1
            drvh #0
            push #$1ff
     _ret_  setq #0
    arith   rfbyte arg                      ' bit 0: every bytecode reads its operand
            add total,arg                   ' bit 1
            sub total,arg                   ' bit 2
            xor total,arg                   ' bit 3
            ret                             ' bit 4: back to XBYTE
    finish  drvl #0
            fltl #0
            pop arg
            cmp total,expect wz
     if_z   drvh #1
     if_z   drvl #1
            wrlong #0,ptra
            cogid arg
            cogstop arg
    vecAdd  long arith | (%01100 << 10)     ' skip SUB and XOR
    vecSub  long arith | (%01010 << 10)     ' skip ADD and XOR
    vecXor  long arith | (%00110 << 10)     ' skip ADD and SUB
    expect  long 243
    src     res 1
    arg     res 1
    total   res 1
            fit 496
            orgh
    program byte 1,10, 1,5, 2,3, 3,$FF, 0

### xbyte-branch-loop

With `getptr pb` put in after the RFVARS (and the offset $7D, counted from the byte after it) a pass takes 40 clocks;
with a NOP more, still 40.

    {Spin2_v47}
    ' A bytecode loop: what a taken branch costs. The branch bytecode reads a signed offset,
    ' counts down, and while the count is not zero restarts the FIFO at the target.
    ' At dispatch XBYTE leaves in PB the address of the byte after the bytecode (here the offset byte).
    ' P0 brackets the stream; P1 pulses on the right sum.
    CON
      _clkfreq = 250_000_000
      PASSES = 1024
    VAR
      long request
    PUB main() | worker
      request := @program
      worker := coginit(newcog,@engine,@request)
      if worker < 0
        return
      repeat while request
        tasknext()
    DAT
            org 0
    engine  rdlong src,ptra
            wrlut #finish,#0
            wrlut #addOne,#1
            wrlut #loopOp,#2
            mov total,#0
            mov count,##PASSES
            rdfast #0,src
            drvl #0
            drvl #1
            drvh #0
            push #$1ff
     _ret_  setq #0
    addOne
     _ret_  add total,#1
    loopOp  rfvars pa                       ' signed offset; PB still holds the offset byte's own address
            add pb,pa                       ' the target
            sub count,#1 wz
     if_nz  rdfast #0,pb                    ' taken: restart the FIFO there
            ret
    finish  drvl #0
            pop pa
            cmp total,##PASSES wz
     if_z   drvh #1
     if_z   drvl #1
            wrlong #0,ptra
            cogid pa
            cogstop pa
    src     res 1
    count   res 1
    total   res 1
            fit 496
            orgh
    program byte 1                          ' body: add 1
            byte 2,$7E                      ' loop: 2 bytes back from the offset byte, to the body
            byte 0

### xbyte-checked-return

    {Spin2_v47}
    ' What a checked return to XBYTE costs: every bytecode ends in a jump to one path that
    ' re-derives the guest PC and checks the code window, the code bound and both stack bounds
    ' (the shape of BenchLift's "advance"). P0 brackets the stream; P1 pulses on the right sum.
    CON
      _clkfreq = 250_000_000
    VAR
      long request
    PUB main() | worker
      request := @program
      worker := coginit(newcog,@engine,@request)
      if worker < 0
        return
      repeat while request
        tasknext()
    DAT
            org 0
    engine  mov box,ptra
            rdlong src,box
            mov ptra,#$100                  ' a stand-in guest stack pointer, inside its bounds
            wrlut #finish,#0
            wrlut #addOne,#1
            mov total,#0
            rdfast #0,src
            drvl #0
            drvl #1
            drvh #0
            push #$1ff
     _ret_  setq #0
    addOne  add total,#1
            jmp #advance
    advance getptr zhere                    ' where the FIFO stands
            mov vpc,zhere
            add vpc,zbias                   ' guest PC = hub address + bias
            cmp zhere,zlimit wc             ' past the staged window?
     if_ae  jmp #fault
            cmp vpc,upper0 wc               ' past the end of the code?
     if_ae  jmp #fault
            cmp ptra,low0 wc                ' guest stack under its floor?
     if_b   jmp #fault
            cmp ptra,high0 wcz              ' or over its roof?
     if_a   jmp #fault
            add zruns,#1                    ' count the instruction
     _ret_  setq #0
    fault   pop op
            jmp #done
    finish  drvl #0
            pop op
            cmp total,expect wz
     if_z   drvh #1
     if_z   drvl #1
    done    wrlong #0,box
            cogid op
            cogstop op
    zbias   long 0
    zlimit  long $F_FFFF
    upper0  long $F_FFFF
    low0    long 0
    high0   long $F_FFFF
    zruns   long 0
    expect  long 1024
    box     res 1
    src     res 1
    op      res 1
    total   res 1
    zhere   res 1
    vpc     res 1
            fit 496
            orgh
    program byte 1[1024],0

### xbyte-overlay

    {Spin2_v47}
    ' Code overlays in the LUT: two bytecodes whose routines share one LUT window.
    ' A loader that stays in cog RAM brings the wanted image in with one block read and jumps to it;
    ' a tag says which image is in the window, so a repeat costs nothing.
    ' Image A is padded to 215 longs to show what a large overlay costs to load.
    ' P0 brackets the stream; P1 pulses on the right total and load count; P2 is high across each load.
    CON
      _clkfreq = 250_000_000
      WINDOW = $300                         ' where the images run: LUT index $100
    VAR
      long request, imgA, imgB
    PUB main() | worker
      imgA := @imageA
      imgB := @imageB
      request := @program
      worker := coginit(newcog,@engine,@request)
      if worker < 0
        return
      repeat while request
        tasknext()
    DAT
            org 0
    engine  rdlong src,ptra
            rdlong hubA,ptra[1]
            rdlong hubB,ptra[2]
            wrlut #finish,#0
            wrlut #useA,#1
            wrlut #useB,#2
            mov total,#0
            mov loads,#0
            mov tag,#0                      ' nothing in the window yet
            rdfast #0,src
            drvl #0
            drvl #1
            drvl #2
            drvh #0
            push #$1ff
     _ret_  setq #0
    useA    cmp tag,#1 wz                   ' image A already there?
     if_z   jmp #WINDOW
            mov tag,#0                      ' not valid while it loads
            drvh #2
            setq2 #(endA - imageA - 1)      ' longs, minus one
            rdlong WINDOW - $200,hubA       ' D is the LUT index of the first long
            drvl #2
            mov tag,#1
            add loads,#1
            jmp #WINDOW
    useB    cmp tag,#2 wz
     if_z   jmp #WINDOW
            mov tag,#0
            drvh #2
            setq2 #(endB - imageB - 1)
            rdlong WINDOW - $200,hubB
            drvl #2
            mov tag,#2
            add loads,#1
            jmp #WINDOW
    finish  drvl #0
            pop tag
            cmp total,#5 wz
     if_z   cmp loads,#3 wz
     if_z   drvh #1
     if_z   drvl #1
            wrlong #0,ptra
            cogid tag
            cogstop tag
    src     res 1
    hubA    res 1
    hubB    res 1
    total   res 1
    loads   res 1
    tag     res 1
            fit 496

            org WINDOW                      ' image A: add 1
    imageA
     _ret_  add total,#1
            long 0[214]                     ' padding: a 215-long image
    endA
            fit $400

            org WINDOW                      ' image B: double
    imageB
     _ret_  shl total,#1
    endB
            fit $400

            orgh
    program byte 1,1,2,1,0                  ' A, A again (no load), B, A (loaded again): ((0+1+1)*2)+1 = 5

### xbyte-service-cog (BenchLift's DualDemo.spin2)

The executor's "double" bytecode asks a second XBYTE cog to do the doubling. The command long is
(caller's attention mask << 8) | 1: the service cog reads its low byte as bytecode 1 of its own upper table, and uses
the rest to wake the caller.

    {Spin2_v47}
    ' Simulator fixture. Only the simulator may assume P0 is available.
    CON
      _clkfreq = 250_000_000
    VAR
      long request,answer,peerMask,job,value,replies
    PUB main() | peer,worker
      peer := coginit(newcog,@serviceCog,@job)
      if peer < 0
        return
      peerMask := decod peer
      worker := coginit(newcog,@engine,@request)
      if worker < 0
        cogstop(peer)
        return
      request := @program
      cogatn(decod worker)
      repeat while request
        tasknext()
      cogstop(worker)
      cogstop(peer)
      if answer == 31 and replies == 2
        pinlow(0)
        pinhigh(0)
        pinlow(0)
    DAT
            org 0
    engine  mov box,ptra
            mov slot,box
            add slot,#12
            rdlong peerBit,ptra[2]
            cogid command
            decod command
            shl command,#8
            or command,#1
            wrlut #finish,#0
            wrlut #addByte,#1
            wrlut #upper,#2
            mov arg,#257
            wrlut #doubleIt,arg
            add arg,#1
            wrlut #lower,arg
    pollJob rdlong src,box wz
     if_nz  jmp #launch
            waitatn
            jmp #pollJob
    launch  mov total,#0
            rdfast #0,src
            push #$1ff
    lower
     _ret_  setq #0
    addByte rfbyte arg
     _ret_  add total,arg
    upper
     _ret_  setq #256
    doubleIt
            wrlong total,ptra[4]
            wrlong command,slot
            cogatn peerBit
    .again  rdlong arg,slot wz
     if_z   jmp #resume
            waitatn
            jmp #.again
    resume
     _ret_  rdlong total,ptra[4]
    finish  pop arg
            wrlong total,ptra[1]
            wrlong #0,box
            jmp #pollJob
    box     res 1
    slot    res 1
    peerBit res 1
    command res 1
    src     res 1
    arg     res 1
    total   res 1
            fit 496
            orgh
    program byte 1,7,2,1,1,2,1,3,0
            alignl
            org 0
    serviceCog mov vec,#257
            wrlut #twice,vec
            mov count,#0
    idle    rdlong wake,ptra wz
     if_nz  jmp #startJob
            waitatn
            jmp #idle
    startJob shr wake,#8
            rdfast #0,ptra
            push #$1ff
     _ret_  setq #256
    twice   pop vec
            rdlong number,ptra[1]
            shl number,#1
            wrlong number,ptra[1]
            add count,#1
            wrlong count,ptra[2]
            wrlong #0,ptra
            cogatn wake
            jmp #idle
    vec     res 1
    count   res 1
    wake    res 1
    number  res 1
            fit 496

### xbyte-tinyvm

Eleven bytecodes, a guest stack and call frames in hub RAM, a bounded table, one checked way back, and a service
bytecode that leaves for the Spin2 owner and resumes behind itself. Faults provoked, each ending with status 2 and the
P1 pulse: bytecode 12 in the stream (an unused entry); B_RET with no call outstanding; a loop that pushes until the
16-long stack is full.

    {Spin2_v47}
    ' TinyVM: a small stack machine on XBYTE, with everything a real one needs in miniature.
    '   - a bounded 16-entry table with a fault vector in every unused entry
    '   - inline operands, a conditional branch, calls with their return addresses in hub RAM
    '   - one checked path back to XBYTE (stack bounds)
    '   - a service bytecode that hands its input to the Spin2 owner and resumes behind itself
    ' The guest program adds 7 three times, quadruples that through two nested calls,
    ' has the owner square it, and ends: 7056. P0 pulses when the owner gets that; P1 on a fault.
    CON
      _clkfreq = 250_000_000
      B_END = 0, B_LIT = 1, B_ADD = 2, B_SUB = 3, B_DUP = 4, B_DROP = 5
      B_SWAP = 6, B_JNZ = 7, B_CALL = 8, B_RET = 9, B_SVC = 10
    VAR
      long request, status, value, resume           ' the mailbox: these eight longs, in this order
      long stackLo, stackHi, frameLo, frameHi
      long stack[16], frames[8]
    PUB main() | worker, pc
      stackLo := @stack
      stackHi := @stack + 16 * 4
      frameLo := @frames
      frameHi := @frames + 8 * 4
      worker := coginit(newcog, @engine, @request)
      if worker < 0
        return
      pc := @program
      repeat
        request := pc                               ' publish, then wake
        cogatn(decod worker)
        repeat while request                        ' the request long proves completion
          tasknext()
        if status <> 1                              ' 0 = ended, 2 = fault
          quit
        value := value * value                      ' the service: the slow path lives in Spin2
        pc := resume
      cogstop(worker)
      if status == 0 and value == 7056
        pinlow(0)
        pinhigh(0)
        pinlow(0)
      if status == 2
        pinlow(1)
        pinhigh(1)
        pinlow(1)
    DAT
            org 0
    engine  mov ptrb,ptra                           ' PTRB: the mailbox
            rdlong low0,ptrb[4]
            rdlong high0,ptrb[5]
            rdlong flow,ptrb[6]
            rdlong fhigh,ptrb[7]
            mov ptra,low0                           ' PTRA: the guest stack, empty
            mov fp,flow                             ' the call frames, empty
            mov x,#0
    .fill   wrlut #fault,x                          ' every entry faults ...
            incmod x,#15 wc
     if_nc  jmp #.fill
            wrlut #op_end,#B_END                    ' ... but the eleven real ones
            wrlut #op_lit,#B_LIT
            wrlut #op_add,#B_ADD
            wrlut #op_sub,#B_SUB
            wrlut #op_dup,#B_DUP
            wrlut #op_drop,#B_DROP
            wrlut #op_swap,#B_SWAP
            wrlut #op_jnz,#B_JNZ
            wrlut #op_call,#B_CALL
            wrlut #op_ret,#B_RET
            wrlut #op_svc,#B_SVC
    pollJob rdlong vpc,ptrb wz                      ' idle: a request is a guest PC
     if_nz  jmp #launch
            waitatn                                 ' this cog has nothing else to do
            jmp #pollJob
    launch  rdlong st,ptrb[1]
            cmp st,#1 wz                            ' back from a service?
     if_z   rdlong x,ptrb[2]                        ' then the owner's answer
     if_z   wrlong x,ptra++                         ' goes on the guest stack
            rdfast #0,vpc
            push #$1ff
     _ret_  setq #%00000_110_0                      ' 16 entries at LUT $000, index = bytecode[3:0]

    op_lit  rfbyte x                                ' LIT n: push an 8-bit literal
            wrlong x,ptra++
            jmp #goback
    op_add  rdlong x,--ptra
            rdlong y,--ptra
            add y,x
            wrlong y,ptra++
            jmp #goback
    op_sub  rdlong x,--ptra
            rdlong y,--ptra
            sub y,x
            wrlong y,ptra++
            jmp #goback
    op_dup  rdlong x,ptra[-1]
            wrlong x,ptra++
            jmp #goback
    op_drop sub ptra,#4
            jmp #goback
    op_swap rdlong x,--ptra
            rdlong y,--ptra
            wrlong x,ptra++
            wrlong y,ptra++
            jmp #goback
    op_jnz  rfvars pa                               ' JNZ offset: pop; branch if it was not zero
            getptr pb                               ' offsets count from the byte after them
            add pb,pa
            rdlong x,--ptra wz
     if_nz  rdfast #0,pb
            jmp #goback
    op_call rfvars pa                               ' CALL offset
            getptr pb
            cmp fp,fhigh wc                         ' room for a frame?
     if_ae  jmp #fault
            wrlong pb,fp                            ' the return address lives in hub RAM,
            add fp,#4                               ' not on the 8-level hardware stack
            add pb,pa
            rdfast #0,pb
            jmp #goback
    op_ret  cmp fp,flow wcz                         ' a frame to return to?
     if_be  jmp #fault
            sub fp,#4
            rdlong pb,fp
            rdfast #0,pb
            jmp #goback
    op_svc  mov st,#1                               ' SVC: the owner does this one
            jmp #give
    op_end  mov st,#0                               ' END: the top of the stack is the result
    give    cmp ptra,low0 wcz
     if_be  jmp #fault
            rdlong x,--ptra                         ' the input is taken exactly once ...
            getptr pb                               ' ... and the resume point is behind the bytecode
            jmp #leave
    fault   mov st,#2
            mov x,#0
            getptr pb
    leave   pop y                                   ' the $1FF marker comes off
            wrlong x,ptrb[2]
            wrlong pb,ptrb[3]
            wrlong st,ptrb[1]
            wrlong #0,ptrb                          ' cleared last: now the owner may look
            jmp #pollJob
    goback  cmp ptra,low0 wc                        ' the one way back to XBYTE:
     if_b   jmp #fault                              ' guest stack inside its bounds?
            cmp ptra,high0 wcz
     if_a   jmp #fault
            ret

    low0    res 1
    high0   res 1
    flow    res 1
    fhigh   res 1
    fp      res 1
    vpc     res 1
    st      res 1
    x       res 1
    y       res 1
            fit 496

            orgh
    program byte B_LIT,0, B_LIT,3                   ' acc, count
    again   byte B_SWAP, B_LIT,7, B_ADD, B_SWAP     ' acc += 7
            byte B_LIT,1, B_SUB, B_DUP              ' count -= 1
            byte B_JNZ, (again - after1) & $7F      ' until it is zero
    after1  byte B_DROP                             ' acc = 21
            byte B_CALL, (quad - after2) & $7F      ' acc = 84
    after2  byte B_SVC                              ' the owner squares it
            byte B_END
    twice   byte B_DUP, B_ADD, B_RET
    quad    byte B_CALL, (twice - after3) & $7F
    after3  byte B_CALL, (twice - after4) & $7F
    after4  byte B_RET

### The three dispatch loops

They differ only in these lines; around them is the same frame as the programs above, with `byte 1[1024],0` for the stream.

    ' dispatch-xbyte: 8 clocks an add          ' dispatch-execf: 13                    ' dispatch-jmp: 15
            push    #$1ff                              rep     #1,#8                   nextOp  rfbyte  op
     _ret_  setq    #0                                 push    #nextOp                         rdlut   op,op
    addOne                                     nextOp  rfbyte  op                              jmp     op
     _ret_  add     total,#1                           rdlut   op,op                   addOne  add     total,#1
                                                       execf   op                              jmp     #nextOp
                                               addOne
                                                _ret_  add     total,#1

In dispatch-execf the eight PUSHes fill the hardware stack with nextOp, so every `_RET_` lands on the loop
(the single-step method of architecture/xbyte_engine.yaml, debugging).

## 21. What BenchLift measured

One project, one board (P2-EC32MB, 250 MHz, PSRAM, HDMI and USB running), single runs. The workload is the JavaScript
of Propeller Bench's own editor and PNut-TS compiler, compiling a small Spin2 program on the P2. All [BENCHLIFT].

| Step | Result |
|---|---|
| Bytecodes dispatched by a Spin2 CASE (study 251) | 37,035 ms for the 41-unit test document |
| One XBYTE executor, slow paths in Spin2 (252) | 28,722 ms |
| A second cog reading code ahead (253) | 28,729 ms: no gain |
| The second cog's other table doing copy, fill and property lookup (254) | 14,305 ms |
| Call and object set-up as the executor's second table (255) | 13,245 ms |
| Calls and returns kept inside, frames in hub RAM (260) | 8,091 ms; exits 60,631 to 48,099 |
| The fixed 1,024-instruction slice removed (262) | 7,497 ms; longest run without an exit 10,369 (464 at study 260) |
| Study 263 | 7,423 ms: 4.99 times study 251; 20,160 ms with the second cog parked |

Then on a six-line program, 635,790 guest instructions a build, the same 6,308 bytes out every time:

| Study | Build | Exits to Spin2 | What changed |
|---|---|---|---|
| 268 | 10,152 ms | 59,768 | (the start of this series) |
| 270 | 5,749 ms | 8,115 | Getters, property writes, maps, arrays, strings kept inside; LUT sharing |
| 271 | 4,392 ms | 2,171 | Value tags, text, the property index grown inside, collections |
| 272 | 4,241 ms | 1,334 | Start-up memory reused; rarely used routines paged from PSRAM into the LUT window |
| 273 | 4,196 ms | 819 | Built-ins that call guest code (find, filter, map, sort) resumed inside |
| 273, second cog parked | 17,245 ms | 21,105 | |

- Where study 263's 7,423 ms went, by GETCT inside each table: guest table 854 ms, set-up table 48 ms, reading ahead
  88 ms, services 1,920 ms. The rest was Spin2 and waiting. The intervals overlap between cogs.
- What limited it in the end was hub RAM: 724 bytes free at study 273, after an 8 KiB stack allowance and a 48 KiB reserve.
- Its first probe (study 016) timed 63 one-instruction bytecodes with start and stop at 654 clocks on the chip.

- belongs with: the new guide (evidence), or an application note of its own
- source: BenchLift studies 016, 251..273 (study.md, banks.log, performance.csv, exits.csv in the thread's archives)

## 22. Not tried yet

- None of the [SIM] results has been run on a chip. They are bench candidates for guides/silicon-findings-cog-hub.md.
- The 128-, 64- and 32-entry modes and the compressed mode in an engine. Only the 16-entry mode was run here.
- A return path lighter than section 8's for trusted streams.
- A way to stop a runaway guest (a check on backward branches).
- Errors and exceptions handled inside the engine: BenchLift's go out to Spin2.
- An engine with no Spin2 owner at all. BenchLift proposes one; nothing was measured.
- BenchLift's last stage (study 273) survives only as the extracts in its guide: the project's repository is lost, and
  the posted source is study 268 with step patches to study 272.

## 23. Merge map

Where each part belongs in the existing knowledge base, and what to change there.

| Existing page | Add or change | From section |
|---|---|---|
| architecture/xbyte_engine.yaml, mode_persistence.use_case | The persistent two-table switch (`_RET_ SETQ #256` / `#0` as bytecodes) beside the one-shot use | 4 |
| architecture/xbyte_engine.yaml, configuration_patterns | What the small modes are for: a table no byte can leave, with fault vectors | 5 |
| architecture/xbyte_engine.yaml, flag_control | The four-bytecodes-one-routine use, run | 4 |
| architecture/xbyte_engine.yaml, performance.comparison | 8 and 13 confirmed in the simulator; 15 for the JMP loop; 12 for operand + instruction + RET | 1 |
| architecture/xbyte_engine.yaml, special_registers.pb_register | Say "the address of the byte after the bytecode: its first operand if it has one" where it says "the next bytecode" | 7 |
| architecture/xbyte_engine.yaml, limitations.stack_depth | 7 levels left for a routine's own calls; guest calls go in hub RAM | 3, 14 |
| architecture/xbyte_engine.yaml, see_also | This guide | |
| language/pasm2/concepts/instruction_skipping.yaml | The vector example; `_RET_` only on an instruction no pattern skips | 6 |
| language/pasm2/rdfast.yaml | As a bytecode branch: 24 clocks for the smallest branch routine; loop periods in steps of 8 | 7 |
| architecture/fifo.yaml | Code windows over a slower store; a new RDFAST after replacing bytes within 19 longs of the read point | 7, 10 |
| architecture/lookup_ram.yaml, programming_patterns | The LUT as a budget; overlays and their cost | 9 |
| architecture/lookup_ram.yaml, LUT_sharing | The hint-channel use and its three rules | 13 |
| language/pasm2/setq2.yaml | Block load into the LUT measured: 2 + 8 + n + (0..7), as the register form | 1, 9 |
| architecture/cog_attention.yaml | The request protocol: the long proves, attention only wakes | 12 |
| language/spin2/methods/coginit.yaml | A returned cog ID does not prove the cog has finished reading its image | 16 |
| architecture/decomposition/resource-ownership.yaml, shared-bus-broker.yaml | A pointer: an XBYTE engine as a worked case of one owner a resource; its memory cog as the broker | 2, 10 |
| language/spin2/patterns/implementation/spin2_mailbox_communication.yaml, spin2_latest_wins_mailbox.yaml | The PASM2 form with COGATN / WAITATN, and what a round trip costs | 12 |
| language/spin2/patterns/implementation/spin2_cooperative_tasking.yaml | TASKNEXT in the owner while a dedicated cog runs the engine | 17 |
| application-notes (a new note, "A bytecode engine on XBYTE") | Sections 2, 8 to 19 and 21, with xbyte-tinyvm as its worked program | |
| guides/silicon-findings-cog-hub.md | Bench candidates: every [SIM] line of section 1 | 1 |
| architecture/p2-architecture-mental-model.yaml | One line: for a stream of small operations, see this guide | |

## 24. Where this came from

- Parallax forum, "extreme optimization", discussion 178272 (refaQtor, 21 to 27 Dec 2026): the BenchLift archives
  1-100.zip, 101-200.zip, 201-250.zip, 251-274.zip, the guide BenchLift-XBYTE-274.pdf ("Keeping XBYTE fed", 52 pages)
  and xbyte-javascript.zip (the source at study 268). BenchLift's code and measurements are refaQtor's, made with an AI
  he calls Astra, and are used here with the thread's stated aim that others' AIs learn from them.
- P2 Knowledge Base pages named in the text: architecture/xbyte_engine.yaml, lookup_ram.yaml, fifo.yaml,
  cog_attention.yaml; architecture/decomposition (resource-ownership, shared-bus-broker); language/pasm2/concepts/
  instruction_skipping.yaml; language/spin2/patterns/implementation (the mailbox and tasking patterns);
  guides/silicon-findings-cog-hub.md.
- Simulator runs: Propeller Bench v260 helper, test_program, 27 Dec 2026, by Claude (Fable) for Chip Gracey.
