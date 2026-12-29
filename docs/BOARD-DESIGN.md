# Several chips on a board (design, stage 1: v242-pre10)

Chip, 8 Dec 2026: "We need to make the app capable of debugging multiple propeller chips simultaneously. We have
projects where we have multiple Propeller chips communicating." - "The chips could be in any p1/p2 combination and
there could be way more than two. Async serial would probably be the best communication medium, though it could be
multi drop and have duplex on the same wire. Maybe multiples of those. I don't think we could mix virtual and real,
so it would all be virtual."

## What there is (stage 1)

No window. An AI's tool, `test_board`, and the tests drive it.

- `src/vboard.js` - the board's text (`parse`) and its run (`Board`): `chip NAME p1|p2 FILE`, `wire NAME A.P0 B.P0 ...
  [pullup|pulldown]`, `high` / `low` pins, `delay`. `Board.uart(wire, baud)` / `said(wire, baud)` read a wire's trace
  as 8N1 with the chip that drove each byte.
- `src/vboard-worker.js` - the board's thread. Both simulators' libraries once; each chip is one copy of its kind's
  thread file (`p1sim-worker.js` / `p2sim-worker.js`) run as a function with its own `self`, `postMessage`,
  `onmessage` (and no `indexedDB`), started as a private run (`ai-run`). The board drives each chip's `self.boardChip`.
- `self.boardChip` (at the end of each thread file, before `onmessage`): `seconds()`, `runTo(seconds)`, `setIn(pin,
  level)`, `watch(pins)`, `edges()` (what the watched pins did since last asked: `[seconds, pin, 0 | 1 | 'z']`),
  `out(pin)`, `tidy()`, `summary()`, `query(q)`.
- `test_board` in `src/bench-core.js` (`t_test_board`); `build.compileAs(name, text)` in `src/compile.js` and
  `tools/bench-headless.js` compiles a file under its own name whatever the open file is; the thread is
  `vp2.newWorker('board')` in the page and `newWorker('board')` in the helper.
- `tools/board-headless.js` - the same board with every chip in a vm context of its own: the reference the tests
  hold the thread against (same bytes, same times).

## Time

Chips have their own clocks, so the board's time is seconds. A change one chip makes on a wire reaches the other
pins a fixed delay later; the board runs in slices as long as that delay, so within a slice no chip can affect
another and the chips can be run one after the other. A chip is first given the slice before's changes, each at its
own time plus the delay (the chip run up to that instant), then run to the slice's end. The delay is exact and the
same for every edge: bits keep their length.

The delay is 1 us unless the board says. At 100 ns the same run takes about three times as long (the slices defeat
the simulators' skipping of waits); from 1 us up the slicing costs little and the chips' own work is what is left.

## A wire

Each pin drives 0, 1 or nothing. A pin reads what the OTHER pins make of the wire: 0 if any drives 0, else 1 if any
drives 1, else the pull, else what it read before. Opposite levels at once are contention: the wire reads 0 and the
board notes the pins and the time from and to. The wire keeps its own trace (time, level, who drives), which is what
the serial decoding reads - so each byte has its sender.

Into a P1: `wMask` / `wBits` on the simulator (pins not driven by the chip read the wire). Into a P2: the outside
level (`setInput`: what a cog's pin read takes) AND a logic line on the pin (a 'line' source, as the Terminal's), so
a smart pin - an async receiver - reads the wire's own edges. The line is put on each wired pin before the program
starts (a receiver set up before its line is the known fault of v201).

## Measured (this machine, 8 Dec 2026)

- P2 master + 2 P1 nodes, bit-banged bus: 80 ms of board time in 1.6 s.
- 2 P2s, smart-pin serial at 115200 both ways: 20 ms in 0.5 s.
- 10 chips (a P2 master, 5 P1s, 4 P2s) on one bus at 9600 baud: 63 ms in 2.3 s - about 36 times slower than the
  chips. The P1s' Spin loops polling their pin are most of it.

## Not yet (later stages)

1. A board in the app: where the text lives (a file of the project, or a block), a chip selector, each chip's
   Terminal and DEBUG, and the per-chip windows (Memory, Hub, Pin map ...) pointed at the chosen chip.
2. Run / Pause / Step for the whole board; a breakpoint in one chip stops them all at the same instant.
3. A bus view: the wires as rows, bytes with their senders, contention marked.
4. The AI's other tools taking a chip: inspect_run, decode, expect, continue_run.
5. Breadboard parts and add-ons on a board (a wire as a node), the P2's flash / SD / PSRAM per chip, kept EEPROMs.
6. Wires that are not logic (RS-485 with its enables is logic and works now; analog between chips does not).


## THE SYSTEM IN THE APP - agreed with Chip, 10 Dec 2026 (nothing of this is built)

His words: "These systems that someone builds with Propeller chips will mostly be peer-to-peer." and "I think there
should be an organizer file which instantiates the various chips, names their top files, and describes their
interconnections. This way, one particular file is not burdened with things that go beyond itself." Of the proposals
below: "I think all your ideas are good." Two pictures were shown; the second (peers) is the one.

- NO CHIP IS THE TOP. No selector that everything follows, no master. Every chip is an equal row.
- THE ORGANIZER FILE: plain text, NAME.system.txt (as NAME.addon.txt: no new file type). The text stage 1 reads:
      chip a       p2  node.spin2    id=1
      chip b       p2  node.spin2    id=2
      chip logger  p1  logger.spin   id=7
      wire bus   a.P0  b.P0  logger.P0  pullup
      wire sync  a.P8  b.P8
  A chip's program is an ordinary file that knows nothing of the system; the same file on several chips is several
  chip lines. Later on a chip line: its flash / SD / PSRAM, add-ons, breadboard parts.
- THE ORGANIZER AS THE TOP FILE IS WHAT SELECTS THE SYSTEM: Run is "Run system" and starts every chip. With a chip's
  own file on top, Run works as today. Nothing else changes mode.
- THE NAME: "system" for the organizer and "Run system" (offered, taken with "all your ideas"; he did not speak of
  it by itself - ask if it matters). "Board" stays the one chip's memory and SD card (the VIRTUAL section's menu).
- WHAT EACH CHIP IS GIVEN (his ask: "something like "id", which can be used in a pre-processor (#IFDEF) and as a
  CON", with a name unlikely to clash): the tools' own leading underscore, as _CLKFREQ has.
      _CHIP_ID       a number (id= on the chip line; its place in the file if left off): a constant in code, and
                     its being defined says "I run in a system" (#IFDEF _CHIP_ID)
      _CHIP_<name>   defined for the chip of that name (_CHIP_LOGGER): #IFDEF tests that a symbol IS, not what it
                     is, so this is how one source takes a path per chip at compile time
      and any symbols of the person's own on the chip line (ROLE=3, HAS_DISPLAY) - their names, their namespace.
  A program that must also compile alone (in the Bench or in PNut) guards a default:
      #IFNDEF _CHIP_ID
      CON _CHIP_ID = 0
      #ENDIF
  VERIFIED AND BUILT, 11 Dec (v245-pre1; tests/system-checks.js): both compilers have #define NAME value, #ifdef,
  #ifndef, #else, #elseifdef, #elseifndef, #undef (OpenSpin too: its own preprocessor, on by default), and a #define
  with a value IS a constant in code in both. What was missing, in both: a symbol FROM OUTSIDE had no value (PNut-TS:
  defined only; OpenSpin: always 1), and OpenSpin never replaces a name with a leading underscore. So each build has
  one small patch - tools/pnut-web/patches.js ("symbols from outside") and tools/openspin-web/chipsym.patch: NAME=value
  from outside is as #define NAME value, and OpenSpin replaces names that begin _CHIP_. Nothing else changes: the
  382 programs in the repository compile byte for byte as before, and both compilers rebuild byte for byte from
  their sources without the patches (PNut-TS v1.55.12 from github ironsheep/PNut-TS; OpenSpin 1.00.81 from
  parallaxinc/OpenSpin with pip's ziglang 0.17.1).
  THE NAMES ARE CASE-SENSITIVE in both compilers' preprocessors (their own rule: #define MYID then myid is not
  replaced): _CHIP_ID is written in capitals. NOT ASKED OF HIM YET whether that should be loosened.
  IN THE TEXT: chip NAME p1|p2 FILE [id=N] [SYMBOL | SYMBOL=number ...] (src/vboard.js parse: c.id, c.defines); only
  the symbols a program names are given to its compile (usedDefines), so chips that name none share one image.
  test_board does this now; the organizer file in the page is not built yet.
- THE FIRST BUILD (v245 pre builds), in this order: (1) the organizer file and the symbols; (2) Run system, Stop and
  the Chips panel (equal rows, a colour a chip, its file, id, cogs; an icon opens that chip's windows); (3) A
  TERMINAL PER CHIP, SIDE BY SIDE; (4) THE WIRE VIEW - each run of bytes in its sender's colour, contention marked
  (brought forward: between peers the wire is the interesting thing).
  AFTER: windows opened FOR A NAMED CHIP that stay on it (Memory, Pin map, Executor, DEBUG; they detach already);
  then Pause / Step / breakpoints for the whole system. The editor shows one file: where that file runs on several
  chips, Values and breakpoints must say which chip.
- SHOW A PICTURE BEFORE EACH PART THAT CHANGES WHAT HE SEES, as always.
