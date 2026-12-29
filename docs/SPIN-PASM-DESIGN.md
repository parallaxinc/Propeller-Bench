# Spin to PASM for the P1: the design, for Chip to correct (12 Dec 2026)

IT IS BEING BUILT (he, 12 Dec 23:46: work on it "for a while without prompting me"). The state is in the last
section, "WHERE IT STANDS". His words are quoted; the rest is proposal.

## What he asked for
- "Do you think you could build a compiler which would translate Spin into very efficient PASM?"
- The goal (12 Dec, 23:21): "I love looking at clever compiler output, so very efficient code is educational, even
  if not immediately understandable. Can you weight tradeoffs? Don't be afraid to be daring. Some speed/size
  compromises may have to be evaluated by the compiler."
- The programs: "Pick a few programs in the directories that look like worthy candidates."

So: speed first, daring, the compiler itself weighs speed against size, and the output is PASM source worth
reading. Whole programs only (no bytecode left in a compiled program). VAR and DAT keep their layout; PASM that is
already in DAT is left exactly as it is.

## The big idea: one tailored image per cog
A P1 cog is 496 longs of registers that execute. Bytecode Spin gives every cog the same interpreter. We give each
cog ITS OWN image, built from the method that cog starts in:
- The compiler walks the calls from each start point (main, and every method named in a COGNEW / COGINIT).
- For each cog it decides what lives IN THE COG (full speed, 4 clocks an instruction) and what stays in the hub.
- A cog whose whole job fits in 496 longs gets no kernel at all: it is simply a PASM program. In motor_four the six
  PWM cogs (pwm2) become about a dozen instructions each, as if written by hand.
- A cog with more code than fits gets a small kernel that runs the rest from the hub.

## Three places code can live (the compiler chooses, per loop and per method)
1. COG-RESIDENT: in the cog from the start. Fastest; costs cog longs.
2. LOADED LOOP: a loop that lives in the hub but is copied into a free cog area when it is entered, runs at full
   speed, and is left when it ends. Costs a copy on entry; pays for itself after a few passes.
3. HUB-RUN: fetched and executed one instruction at a time by the kernel (rdlong, execute, next). Several times
   slower than cog code, still far faster than bytecode. For code that runs once or rarely.

## How it weighs the trade-offs
- Each piece of code gets a weight: how often it runs. First from the source (loop depth, constant loop counts, code
  after a waitcnt runs once per period), THEN, THE DARING PART, FROM THE BENCH: the Virtual P1's profile of the
  bytecode run gives real counts, and the compiler uses them on the next compile (profile-guided).
- Each piece has a size in each form. The compiler fills each cog's 496 longs with the heaviest code first, then
  loaded loops, then hub-run for the rest.
- The same weighing decides: inline a method or call it; open-code a multiply by a constant as shifts and adds or
  call the multiply routine; unroll a short constant loop; a table for lookup / case or a chain of compares.
- When the hub is over 32 KB: the coldest code goes to a denser form (calls to shared helper routines in place of
  open code). If it still does not fit, a report: every method's size and weight, and how far over.
- A report with every compile: per cog, what went where, the sizes, and why.

## What makes the code fast
- NO STACK FRAMES where there is no recursion: each method's parameters, locals and result are fixed cog registers;
  a call is the P1's own CALL (the return address written into the callee's RET). Recursion is found from the call
  graph and only those methods get a hub stack. Each cog has its own registers, so this is safe between cogs.
- Constants carried through: CON values, clkfreq when the clock mode is fixed, addresses of VAR and DAT when an
  object has one instance (they become immediate values or constant longs).
- Hub variables are read into registers and written back as late as is safe. THE RULE: never held across a call, a
  wait, or a loop's back-edge, because another cog may change them (main writes duty[], the PWM cogs read it).
- Self-modifying code where the P1 wants it: indexed access to arrays kept in the cog (movs / movd), jump tables,
  loaded loops patched with their bounds.
- repeat N is a DJNZ loop. repeat v from a to b (13 Dec 2026) ends in "add v, step / djnz count" - two instructions
  a pass where there were fifteen - when v is a local in a register that the body does not set, the step is 1 or
  -1 (or left out), a is a constant and b cannot change in the loop (numbers, register locals the body does not
  set, + - << >> & | ^ and unary - of those): the count |b - a| + 1 is worked out once, before the loop, and the
  direction with it. Any other repeat from..to keeps the full form (the interpreter's: v stepped, then tested
  against both ends). repeat while / until with the test first has the test at the BOTTOM (one jump into it at the
  start, then one conditional jump a pass, not two). In the smallest form (3) both keep their old, shorter shape.
  waitcnt, waitpeq, waitpne, the lock and cog operations are the single native instructions.
- Multiply, divide and sqrt are routines in the cog, shared, in a short form when the operands are known to be
  small; by a constant they are shifts and adds when that is cheaper.
- Whole-program: unused methods dropped, a method called from one place inlined, a method called with a constant
  argument specialised when its weight is worth the size.

## What must stay the same
- The values a program computes: every Spin operator exactly (~>, ->, ><, **, //, sign and zero extension, the
  assignment forms, the order of evaluation, post and pre ++ / --, ?var).
- VAR and DAT layout, @ and @@, string(), byte / word / long access and their move and fill forms, lookup /
  lookdown, case with ranges, abort and the \ trap, result, SPR[], the registers by name.
- COGNEW(method, @stack): the stack address is still taken; it is used only if that cog's code recurses.
- COGNEW(@pasm, par) and all PASM in DAT: untouched.
- The binary still boots the normal way: the chip starts the Spin interpreter, so the image begins with one
  bytecode statement that starts cog 0 again with its compiled image.

## What changes, and is accepted
- TIMING. Everything runs much faster. A loop used as a delay ("repeat 1000") becomes too short; waitcnt code is
  right as it is. The report lists every loop with no wait and no pin or memory effect, as a likely delay loop.
- Deep recursion needs the stack the bytecode needed, in a different shape (the report gives its size).
- A program that reads its own bytecode or the interpreter's stack will not work (rare; reported if detected).

## The output
- ONE .spin FILE OF PASM, readable: each Spin line as a comment above the instructions it became, the register
  each variable got, a header per cog saying what lives where and what was weighed. Optional: no comments.
- It compiles with the normal P1 compiler in the app, so the binary is ordinary and loads on a real P1.
- In the app: a choice beside Compile for a .spin top file. On the Virtual P1 a step by source line works from the
  start (the compiler writes the line map); on the real P1 later.

## How it is proved
- THE SAME PROGRAM TWICE in the Virtual P1, bytecode and compiled: the same VAR and DAT at chosen points, the same
  order of pin edges (the times differ, the order must not where waits set it).
- Random expressions and statements, generated by the thousand, run both ways: every operator, every assignment
  form, every size of variable (as the random-walk tests do for the debugger).
- The speed: clocks for the same work, both ways, per program.

## The programs (picked from his folders)
1. motor_four.spin (Add-ons; 81 Spin lines, 8 methods, 7 cogs, no PASM): FIRST. Six Spin cogs make the PWM
   (phsa := -duty[ch], waitcnt), main reads four sensors and does the sine and multiply for four motors. It counts
   its own passes (loops++), so the speed-up is one number. The whole program may fit with no kernel in any cog.
2. kitty_demo.spin (Add-ons; 183 Spin lines, 11 methods, one PASM cog): gait arithmetic, a buffer handed to a PASM
   cog: Spin beside PASM that must stay untouched.
3. JEFFMARTIN TWO ENCODERS ... .spin with quadrature_encoder and fullduplexserial (170 Spin lines, 14 methods,
   two objects): objects, method calls between them, 37 repeats.
4. starswarm_p1.spin (Testing Area; 323 Spin lines, 24 methods, three PASM cogs, 581 DAT lines): LAST. The big
   one: the size pressure, where the weighing has to choose.

## The stages (each proved against the bytecode before the next)
1. The front end (our own Spin reader, in the page; the P1 compiler stays as it is for the PASM we emit).
2. Expressions and assignments; the random tests.
3. Control: if, case, the repeats, the waits. One cog, cog-resident only. (pwm2 runs.)
4. Calls, registers for locals, recursion found. COGNEW of a method: the image per cog. (motor_four runs.)
5. The kernel, hub-run code and loaded loops; the weighing. (kitty_demo.)
6. Objects, several instances, abort, strings, the rest of the language. (the two encoders.)
7. The profile fed back; the size pressure; the report. (starswarm_p1.)

## His answers (12 Dec 2026, 23:41)
- ONE IMAGE PER COG: "If this is doable, some people might be encouraged to write Spin code, shaping it to run in
  a single cog, in order to get a HUGE speed advantage." So the report gives every cog its budget (longs used of
  496, how far over, what was pushed out to the hub and what it weighs), and a way for the writer to DEMAND that a
  method's cog holds everything (the compile fails with the sizes if it does not) is to be designed.
- HUB VARIABLES: "Spin source code should be written with variable contracts in mind, like one process writes and
  another reads, or reads and cancels to signify completion. It's probably safe to go with that assumption." So:
  EVERY WRITE TO A HUB VARIABLE IS REAL AND IN SOURCE ORDER (never dropped as dead, never moved past a call, a
  wait or a back-edge: "flag := 1 ... flag := 0" writes twice); reads may be shared within a straight run.
- DELAYS: "If someone wants a certain amount of delay, they should always use a WAITCNT, not some Spin loop." So
  no care is taken for delay loops. A loop with no effect is kept (it just runs fast) and named in the report.

## For him to say
## For him to say
- Is "one image per cog" the right daring? (It is what makes a Spin PWM cog as good as a hand-written one.)
- The rule for hub variables (never held across a call, a wait or a back-edge): strict enough, too strict?
- Anything in "accepted" that is not acceptable.
- The name of the thing in the app.

## When the program does not fit in the 32 KB (13 Dec, the afternoon)
He, of the 13 programs that were too big as PASM: a denser form "for cases in which the standard treatment falls
short". So: the standard form is tried first, always. The compiler works out the size of its own output (the DAT's
bytes by the P1 compiler's rules - parse.js datSize - exact for everything but a FILE) and makes the P1 compiler's own
sum: the program, its _STACK and its _FREE, in 32 KB. If it is over, the next form is tried, and the file's first
lines and the add-on's report say which was needed and why:
- FORM 1, COG 0'S OWN PROGRAM LAST. Cog 0's image is needed once, to load cog 0, before any of the program runs. So it
  goes at the end of the file, and the program's _STACK / _FREE are lowered by its longs: they may lie over it. (The
  graphics demos reserve 24 KB for their bitmaps this way.) Its first act is to clear its own image in the hub, the
  Spin statement that started it, the booter's two longs and what that statement left on its stack - so free memory
  reads 0, as it does after a reset. No cost in speed. Not when the first method is also started by a COGNEW.
- FORM 2, A FILE'S METHODS ONCE FOR ALL ITS OBJECTS. The standard form gives each object its own copy of its file's
  methods, with its VARs' addresses as constants: the fastest, and twice the code for two objects. Shared, a method
  reaches the VARs through a register (vb_file) that holds the object's VAR address, set by whoever calls into the
  object. The four SD card profilers (two FAT engines each) went from 7,400 longs in the hub to 4,700. A file is shared
  when one cog reaches two or more of its objects; not when it starts one of its own methods in a cog.
  (SEEN ON THE WAY: for t/share.spin the shared form is smaller AND faster - everything then fits in the cog. The
  standard form could weigh that. Not done.)
- FORM 3, NO LOADED LOOPS. The cog's buffer for loaded loops (68 longs) holds methods instead; a loop in the hub is
  run from there, slower.
What is still too big: Graphics_Demo (148 longs) and Memsic2125v2_Graphics_Demo (264). Their Spin is one long main
method; PASM is 4 bytes an instruction where bytecode is about 1, and nothing short of a second, bytecode-like form
for cold code (an interpreter of our own in the cog) would close that. NOT TO BE BUILT (he, 13 Dec: "Some programs are
just going to be too big to compile to PASM and there's no shame in that").
ALSO SMALLER NOW, IN EVERY FORM: only the locals from the first one that is indexed or has its address taken are in
the hub (before: all of the method's); a value worked out in a temporary and then moved is worked out where it goes.

## The proof by actions (tools/spasm/judge.js; 13 Dec, his "Absolutely! That would go a long way")
behave.js looks at the pins from outside, and cannot tell when video, a counter or several cogs are at them: the
compiled program is faster, so the changes fall in another order. judge.js compares WHAT EACH SPIN COG DOES, one cog at
a time, so the speed does not matter: every write to VAR, DAT and the memory beyond the program, every change to its
OUTA and DIRA, every write to its counter and video registers, every cog it starts - in order. When both come to rest
having done the same, the memory they leave is compared byte for byte (what the PASM drivers drew is in it).
- The two programs are not laid out alike: the compiler gives a map (opts.map), the bytecode's object tables are
  walked, and every address is put into the bytecode's. Stacks are left out. A value that differs is passed when it is
  the same address in both, or a clock value; and when the SOURCE says it can hold a measured time (the compiler's
  timed(): what comes from CNT, PHSx or INA, and what is worked out from that).
- When that is not enough (TV_Terminal puts its bitmap on a 64-byte boundary worked out from @bitmap), the program is
  compiled once more with its VARs where the bytecode has them (opts.varBase) and compared again.
- The simulator has no hook for a hub write and src/ is the app's: judge.js patches a copy of its text in memory.
WHAT IT FOUND IN THE COMPILER (each mended, each with a test in tools/spasm/t, run by tools/spasm/small.js):
- bytemove / wordmove / longmove onto itself a little higher copied wrongly: the interpreter goes from the top down
  when the destination is above the source (t/moves.spin). ("The moves copy upwards only", below, was wrong.)
- a CASE range with a bound that is worked out, written high..low, never matched: FloatString's -1..digits - 13, so
  some numbers printed wrongly (t/caserange.spin).
- PASM with a label before its first ORG (H48C, HM55B, xbee_loader) was assembled at the wrong cog address: a file's
  DAT now begins at cog address 0, as it does in its own object (t/noorg.spin).
- CHIPVER read $FFF9, not $FFFF: the SD card engine's start asks, and stopped (t/logic.spin).
- a := lookup(i: 1, 2, a) lost a (found by the random programs; t/logic.spin).
- a cog's first method found junk in locals it never set: bytecode finds 0 (the PE Kit's LedDutySweep leans on it).
- (the seventh, 13 Dec, the evening, by the random programs) an address worked out inside a LOOKUP / LOOKDOWN list
  value was remembered for the rest of the statement, though only the value that is picked is ever worked out:
  lookupz(i: 256, 16, b[j]) & (d // b[j]) then read b[j] through a register nothing had set. No address is
  remembered across a list value now (t/logic.spin).
AND IN THE TESTS THEMSELVES: the simulator's bare launch() loads an image without the booter's two longs below the
stack ($FFF9FFFF twice), so a program whose first method ends ran on from address 0 where the chip stops the cog. The
app's Virtual P1 writes them (src/p1sim-worker.js ramImage()); tools/spasm's harness did not. harness.start() does now.

## WHERE IT STANDS (14 Dec 2026, the small hours; rewritten as it moves)
IT WORKS. Four of his programs and over 4,000 random ones run the same compiled as they do as bytecode, and of THE
PROPELLER TOOL'S OWN 287 P1 PROGRAMS 285 compile and assemble (274 this morning, 192 at the first try): none is
refused, 2 are too big as PASM even in the smallest form, 13 needed a smaller form. ON HIS REAL P1 (13 Dec, 21:30) a test
of ten timed pieces of work sent, as bytecode and compiled, exactly what the simulator says - every value and every
clock count (below: ON THE REAL CHIP). Compared with the bytecode in the
simulator, at their pins or action for action in every Spin cog: 252 the same (over 512,000 actions in all at the last run, 14 Dec - how
far a run gets is set by the machine's time, not the verdict; 141 programs came to rest, with all 303,237 bytes of their
VAR and DAT the same), 4 the same until a measured time or a matter of timing decides,
29 whose Spin cogs do nothing that can be seen. NONE DIFFERS UNEXPLAINED. The table, file by file:
tools/spasm/t/propeller-tool-survey.txt (a copy in the Testing Area's Spin-to-PASM folder).

- THE CODE: tools/spasm/ in the repository. parse.js the Spin reader, gen.js the code generator (one file each).
  node tools/spasm/cc.js FILE.spin OUT.spin compiles a file (the objects beside it are found).
- IN THE APP, WITH NO CHANGE TO THE APP: the add-on Compile_Spin_to_PASM (his name, 14 Dec, to go with the P2 one's
  Compile_Spin2_to_PASM; it was P1_Spin_to_PASM_Compiler from 13 Dec; an editor add-on; tools/spasm/make-addon.js makes Compile_Spin_to_PASM.addon.txt from the two
  files; a copy is in the Testing Area's Add-ons folder). Add-ons..., Add from a file, Open: its window compiles the
  top .spin file and shows the program's size, the form that was needed, and each cog (longs of 496, where each
  method went); "Compile to PASM" opens NAME_pasm.spin in a new tab. Tried in the real page (tools/spasm/page-test.js).
  He said yes to it going into the app's add-ons (tests/addons, so the release zip): that is the app chat's to do.
- COMPILED COPIES OF HIS PROGRAMS: the Testing Area's Spin-to-PASM folder (READ_ME.txt there).

WHAT IS BUILT
- The language: every operator and assignment form, if / case / every repeat, next / quit / return, ABORT and the
  \ trap, calls, objects (each instance its own variables; a sub-object's DAT and constants carried into the output
  under a prefix), COGNEW / COGINIT of a method (its own program) and of PASM, the pin registers and their bit
  fields, byte / word / long[], fills and moves, strsize / strcomp, lookup / lookdown, string(), the locks, waits.
- One program per cog; registers for parameters, locals and temporaries, laid out by call depth (methods that are
  never active together share registers); the locals from the first that is indexed or has its address taken live in
  the hub, the ones before it are registers.
- THE KERNEL (20 longs) for code in the hub; calls work all four ways (cog-cog, hub-cog, hub-hub, cog-hub).
- LOADED LOOPS: when a cog needs the kernel, 48 longs or more of it are kept as a buffer. A loop in hub code that
  is hot (3 passes or more expected), fits, and calls only methods that stay wholly in the cog is copied into the
  buffer when it is entered (15 instructions do it; a loop that is still there is not copied again) and runs at
  the cog's full speed. With them, code in the hub does the benchmarks below as fast as code in the cog.
- RECURSION: the methods of a cycle in the call graph are found; a call inside a cycle first puts the caller's
  registers, its hub variables and its return address on a stack in the hub (z_sp), and takes them back after.
- SPR[n] with any index; obj[i].method with any index; a CON that names a later constant or an object's constant.
- A BIG PROGRAM (the cog too small even with every method in the hub): the constants and addresses the hub code
  uses stay in the hub, each use fetching its long (z_lit1 / z_lit2); the most used stay in the cog.
- THE THREE SMALLER FORMS for a program that does not fit (above).
- SHARING FOR SPEED (14 Dec): the standard form too has a file's methods once for all its objects when the program has
  methods in the hub and sharing leaves much less heat there (both are built; the shared one is taken when the hub's
  heat falls to under 0.6 of what it was). t/share.spin: 2368 -> 1344 bytes, everything in the cog. The file's first
  lines say so; opts.noShareStd turns it off.
- THE WEIGHING, FIRST FORM: every instruction gets a heat (loops x10, arms x0.5, a method by its call sites); the
  hottest methods fill the cog, the rest go to the hub. A method called from one place goes inside its caller.
- Speed work so far: compare-and-branch in one (tjz / tjnz / djnz, test for &), constants folded, a multiply by a
  constant as shifts and adds (signed digits; a negative constant is the positive one and a NEG; the value is taken
  from where it is, without a copy first), a divide or remainder by a power of two in 3 instructions, the interpreter's own
  divide method otherwise, hub addresses that do not change worked out once before a loop (the PWM loop of
  motor_four is 7 instructions), addresses shared within a statement, unreachable code dropped, a value worked out
  where it is going.
- 14 Dec, his "Do 1 through 8":
  POINTERS THAT STEP WITH A COUNTED LOOP'S VARIABLE: a VAR or DAT array's element at v, v + k or v - k (k fixed in the
  loop) is reached through a register that holds its address - worked out once before the loop, moved by the
  element's size where v is moved (up to four a loop; the way may be known only when it runs). A sort's arr[j] and
  arr[j + 1] then cost nothing to find: the bubble sort went from 25.9x to 37.7x. opts.noStep turns it off.
  FILLS, MOVES, STRSIZE AND STRCOMP: in a cog whose methods all fit they are loops in line, as before. In a cog with
  methods in the hub they are ROUTINES IN THE COG (z_fillb.., z_moveb.., z_ssz, z_scmp: 5 to 15 longs each, only
  the ones used) - run from the hub an instruction at a time their loops were SLOWER THAN THE INTERPRETER'S OWN
  (0.8x: the real-P1 test showed it), and loaded into the cog one at a time they push each other out. Now 2.5x to
  2.8x in every form. (The compiler builds once, sees a cog with a kernel that uses them, and builds again.)
  A DIVIDE OR REMAINDER BY 10, 100 OR 1000 is shifts and adds (z_dv10, 32 longs: q = n/2 + n/4, three doublings of
  its precision, / 8, and a correction from the remainder - about 130 clocks where the bit-by-bit z_div takes about
  600; 100 and 1000 are it twice and three times). Checked against n / 10 and n // 10 for EVERY 32-bit value (a C
  program). Number to text went from 3.8x to 5.7x. Standard form only. Any other divisor that is not a power of
  two still goes to z_div: a multiply by the reciprocal is no faster on a chip with no multiply instruction.
  AN ABORT OUT OF A RECURSION: a trapped call (\\method) keeps the recursion stack's place when the trap is set
  (z_trsp, chained like the trap itself) and, when the ABORT comes back, goes back to it and takes the trapping
  method's own registers off the stack again. Before, the stack was left deep (it crept with every ABORT) and the
  trapping method's locals were a deeper call's (t/abort.spin: wrong values, then no end).
  A BIT RANGE WHOSE ENDS ARE WORKED OUT WHEN IT RUNS, reg[a..b] (his "do it", 13 Dec 23:50; it was refused before):
  the lowest bit, the width's mask and the order are found by a dozen instructions (the lower of a & 31 and b & 31;
  (2 << |a - b|) - 1; C set when a < b, and then the field is turned round with REV) - read, written, ~~, ~, !, and
  the forms that read and write (+=, ++). About 18 instructions where a constant range takes 2 to 6. Ends that change
  something (a call, an assignment) were refused at first and are compiled since (below). t/bitrange.spin; the random
  programs make them now.
  A RANGE IN LOOKUP / LOOKDOWN IS ARITHMETIC (his "that range can be HUGE because ranges can be expressed, like
  $100..$10000000", 13 Dec 23:58; before, a constant range of up to 256 was written out as a list and anything else
  refused): a..b takes |b - a| + 1 places; LOOKUP gives a + n or a - n for the n-th, LOOKDOWN the place of a value
  between the ends; the ends may be anything that can be worked out, and the list goes on after such a range (the
  place reached is then a constant plus a register). A LOOKUP of constants with at most 256 places is still a table.
  MENDED WITH IT: a LOOKUP value that changes something (n++, a call) and stands BEFORE the one that fits was not
  worked out; the interpreter works each out as it comes to it. t/lookup.spin; the random programs make ranges now.
  LOCALS THAT LIVE IN THE HUB (arrays, and locals whose address is taken) - TWO FAULTS MENDED, his "This needs fixing"
  (14 Dec 00:04):
  (a) A METHOD IN TWO COGS AT ONCE. A method's frame was at one fixed place in the program, so two cogs started on the
  same method shared it. Now a cog that is STARTED has its methods' frames IN THE STACK IT WAS GIVEN, after its
  parameters, laid out by call depth as the registers are (two methods that cannot be running together share the
  place): no more of the stack than the interpreter would use. Every address of such a frame is a register holding
  its place in the stack; the cog's first instructions add PAR (past the parameters) to each, once. Cog 0's frames
  stay at their fixed place (there is one cog 0). opts.fixedFrames is the old way. t/twocogs.spin.
  (b) THE ADDRESS OF A LOCAL HANDED DOWN INTO A RECURSION. A recursive method's one frame was copied to the stack
  before a call that could come back into it and copied back after - so the address of a local, given to the deeper
  call, read the DEEPER call's values (bytecode $3C, compiled $1E in five lines). Now EVERY CALL HAS ITS OWN FRAME:
  before such a call a new frame is taken on the recursion stack and the registers that hold the frame's addresses
  are moved on by the distance; after it they are moved back. Nothing is copied (z_pushm / z_popm are gone). An
  ABORT that comes back to a trap moves them back by what the trap's call kept. t/recframe.spin.
  THE PREPROCESSOR (his "Can you add the preprocessor commands like we just did for the P2 Spin2 to PASM compiler?",
  14 Dec 01:02). ITS RULES ARE THE P2 COMPILER'S, which are PNut-TS's - his word, 02:48: "For consistency, let's have
  the preprocessor use the P2 compiler's rules." (For an hour and a half it did what the Bench's P1 compiler,
  OpenSpin, does; 136 small programs had been tried on OpenSpin to find that out, and they are still the test's.)
  #define NAME [value], #undef, #ifdef, #ifndef, #elseifdef, #elseifndef, #else, #endif (nested), #include
  "file.spin", #error (stops), #warn (a message: messages in the output, the add-on's window), #pragma exportdef
  NAME. First on a line, blanks before it allowed, the word in any case. A name with a value is put in as a whole
  word, by its case, not in strings, comments or # lines, and what is put in is looked through again; a name with
  no value is a flag only; the first definition stays; an #ifdef's name is taken in any case. THE DEFINES ARE EACH
  FILE'S OWN: an included file and an object start with opts.defines and what a file read before has exported.
  parse.js: preprocess(), objFiles(); gen.js reads every file through it first (the top file, then each object where
  it is first named, its own objects before the next one). A file with no # line is not touched: none of the
  Propeller Tool's 287 has one, so nothing of the proof moved.
  WHERE THIS PARTS FROM OPENSPIN - and so where a P1 program that uses the preprocessor can come out differently
  compiled to PASM than it does as bytecode in the Bench (tools/spasm/pp-test.js has each: 155 programs, 27 of them
  these): OpenSpin's defines are the whole program's in reading order (an object sees its parent's; an includer its
  include's) where here they are each file's unless exported; OpenSpin goes on after #error; it takes a command
  only in small letters with the # in column 1; its last definition of a name wins; a define's comment is part of
  its text; a name defined with no text is taken out of the lines; an #include that is not found is passed over; it
  knows no #pragma (a program with #pragma exportdef does not compile as bytecode); __SPIN__ and __TARGET__ are
  defined. t/prepro.spin (+ ppinc, ppkid) keeps to what both say the same and is run against the bytecode.
  A BIT FIELD WHOSE ENDS CHANGE SOMETHING (outa[a++..b] += 1, outa[n++]++): the ends are worked out once, also when
  the statement reads the field and writes it (what was found is kept for the write; the order goes into a register
  and back into C). The one-bit form had worked its bit number out twice in such a statement, unnoticed.
  A FILE'S BYTES are in the compiler's size sum when the file is given (opts.files: its bytes as a string, or
  opts.fileSizes): the sum is now exact for all 285. THE REPORT AS A TEXT: describe(out, name) in gen.js - the size,
  the form, each cog, where every method went, its longs and its share of the heat; cc.js writes it beside the
  output (NAME_pasm.txt).

WHAT IS PROVED (all in the P1 simulator, against the chip's own interpreter from the ROM)
- Over 4,000 random programs (tools/spasm/fuzz.js) leave the same values - with every method in the cog, every method
  in the hub, mixed, and as a big program. The small tests (tools/spasm/small.js: recursion, SPR, object index, moves,
  frames, CASE ranges, PASM with no ORG, logic and lookup, loops, shared objects, ABORT in a recursion, fills and
  moves, stepped pointers, divides by ten, bit ranges worked out as it runs, LOOKUP / LOOKDOWN ranges, one method in two cogs, a frame for every call of a recursion, the preprocessor), each in eleven
  forms: 264 runs the same.
- THE PROPELLER TOOL'S FILES: survey.js (does each compile, does the PASM assemble, is the compiler's own sum of the
  size the real one: it is, for all 285), judge.js (above) and behave.js (the pins from outside).
- motor_four: the same duty values, exact PWM on the pins; the main loop 41.8 TIMES FASTER (tools/spasm/m4.js).
- kitty_demo: the same bytes on its serial pin over a simulated minute (tools/spasm/serial.js).
- starswarm_p1: the same game state every 30 frames for 240 frames, buttons pressed by frame (tools/spasm/swarm.js).
- The two-encoders program with FullDuplexSerial and the encoder object: the same serial output over 10 s.
- SIX BENCHMARKS (tools/spasm/bench.js), clocks, the same results:
                          bytecode   in the cog           from the hub
    sieve of 2240 bits    23095904       524800   44.0x         526160   43.9x
    fibonacci loop         1913536        24768   77.3x          25312   75.6x
    bubble sort of 40      3290176        87216   37.7x          89456   36.8x
    multiply and divide    1393504       350448    4.0x         351264    4.0x
    number to text         2538304       449168    5.7x         452464    5.6x
    method calls           1537504        20848   73.7x          21504   71.5x
  (The bubble sort was 20.1x before the counted loops of 13 Dec and 25.9x before the stepped pointers of 14 Dec;
  number to text 3.8x before the divide by ten.)
- ON THE REAL CHIP (his P1 on the app's real_board tool, 13 Dec 21:30): tools/spasm/t/P1_speed_test.spin - ten pieces of
  work, each timed with CNT, reported on P30 - sent as bytecode and compiled EXACTLY what the simulator sends, every
  value and every clock count (the Spin form over 164 passes). So the compiled code's self-modifying instructions,
  its kernel, its recursion stack and its flags do on silicon what they do in the simulator, and the speeds above are
  the chip's. AGAIN ON 14 DEC (23:20, his time, still the evening of the 13th), with the compiler as it is now: the
  compiled form sent exactly the new clocks (526144 / 25312 / 89456 / 425792 / 451344 / 24512 / 883632 / 61280 /
  534112 / 800112, and test 1 sixteen more from pass 2 on, as the simulator has it).
  A SECOND TEST, tools/spasm/t/P1_cog_test.spin: the counters (PHSA read twice 80,000 clocks apart, both counters at
  once, the rising edges of the serial pin counted while 16 letters go out on it, the clocks the pin is high), the
  video generator (20 frames by WAITVID, no pin driven), and several Spin cogs (three adding into one total under a
  lock, a cog stopped, a cog given parameters, two cogs taking turns). In the simulator its eight values are the same
  as bytecode and compiled. ON THE CHIP (the same evening): both forms sent exactly what the simulator says, every
  value and every clock count, over all five passes - but for ONE number: the simulator has the compiled form's video
  test at 320000 clocks in its fourth pass and 320016 in the others; the chip said 320016 five times. (Where a
  WAITVID falls against the video generator's own clock: the simulator's model of that phase is a little off. Not the
  compiler's doing.)
  node tools/spasm/realtest.js [clocks] [NAME] prints what each form sends.

LEARNED FROM THE INTERPRETER (and matched)
- An assignment's value is the whole 32 bits even into a byte; ++ and -- give the variable's own width.
- x? and ?x both give the new value. x / 0 and x // 0 are 0.
- The moves copy upwards, but from the top down when the destination is above the source.
- repeat-from evaluates from, to and step again each pass; after the loop the variable is one step past.
- A CASE range holds whichever of its two bounds is the lower.
- Indentation: only if / repeat / case take the deeper lines after them; other lines need not line up.
- CNT (or INA, PAR, PHSx) in an instruction's destination field reads the shadow register, not the counter.
- A cog's first method finds its locals 0; a called method finds what the last call left.
- A program whose first method ends stops its cog (through the booter's two longs).

NOT YET
- The profile fed back from the Virtual P1 (the heat is from the source only).
- A method that must run in two cogs at once with a local in the hub (one copy now).
- A bit range that is not constant, #ifdef. An ABORT out of a recursion leaves the stack pointer where it was.
- SIZE: Graphics_Demo and Memsic2125v2_Graphics_Demo (above). A FILE in DAT is not counted in the compiler's own sum.
- A program that uses memory at a fixed address WITHOUT reserving it (_STACK / _FREE) and is small enough as bytecode
  to miss it: compiled it is bigger and may lie there. Nothing tells (none of the Propeller Tool's does this compiled).
- A demand that a cog holds everything (his idea of shaping Spin to fit a cog): the report shows the longs now.
- The real P1: nothing here is simulator-only, but no compiled program has been loaded into a real chip yet.
- NOT IN THE TEST SUITE YET: a unit for tests/fast.js (tests/ is the app chat's).
- THE P2: the other lane (docs/SPIN2-PASM-DESIGN.md).
- A STEP BY SOURCE LINE in compiled code (the line map is known to the compiler; the debugger is not told).
