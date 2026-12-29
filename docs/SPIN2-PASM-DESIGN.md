# Spin2 to PASM for the P2: what is built, for Chip to correct (13 Dec 2026; that afternoon: the newer Spin2, tasks, shared registers, inline ORG in the cog, the switches)

He, 12 Dec 23:46: "If you are able to get this working, it would be good to start a P2 (Spin2) compiler."
He, 13 Dec 02:30: "Use your judgment. Maybe there are cases where whole programs can run in the LUT and use registers
for variables." - "Look in the 'Propeller Tool' folders for code examples." - "I think DEBUG should be supported.
However, if the user compiles with DEBUG unchecked, there's no DEBUG then." - "Take this as far as you can."

THE COMPILER WORKS (tools/spasm/p2/: parse.js the reader, gen.js the code generator, 1,100 long lines together).
In the app it is the editor add-on Compile_Spin2_to_PASM (tools/spasm/p2/Compile_Spin2_to_PASM.addon.txt, made by make-addon.js).

## The shape of a compiled program
ONE PASM-ONLY .spin2 FILE: no Spin2 method, no interpreter in the image. PNut-TS builds it, any P2 runs it.
- $000 THE COG'S IMAGE (ORG): a jump, the methods placed in the cog, the start code, then THE REGISTERS: every
  parameter, result, local and temporary of every method has its own register (LONG 0 lines with their names).
- THE LUT (ORG $200): the methods that run most. The start code loads it with SETQ2 + RDLONG.
- HUB-EXEC (ORGH, at $400 or above by a pad that sizes itself): the methods that did not fit, the run-time routines
  that are used (moves, string work, GETMS, SCAS), the start code of COGSPIN cogs, the stubs of method pointers.
- MEMORY: the VAR and local variables that must be in the hub, the strings, the stack (only when CALLA is used).
- THE PROGRAM'S OWN CON AND DAT, as they are (PASM in DAT is untouched).
THE START: the clock is set as the Spin2 start-up sets it (clkmode_ / clkfreq_, the two longs at $40 / $44), then
the first PUB is called; when it returns the cog stops.
WHERE A METHOD LIES: by a weight (main 1, a call inside a loop x10 a level, its own loops x10 a level); the
heaviest fill the LUT's 512 longs, then what the cog has left after the registers, the rest is hub-exec. A small
program is WHOLLY IN THE LUT WITH ITS VARIABLES IN REGISTERS - his idea, and it is what comes out by itself.
MEASURED (tools/spasm/p2/measure.js), the same loop: 296,152 clocks as bytecode, 31,985 hub-exec, 16,004 in the
cog or LUT. A branch in hub-exec costs what several instructions cost, so loops belong in the LUT.

## What the compiler does with the language
- VARIABLES: in a program of one cog (no COGSPIN) a VAR long is a register, and so is an array of up to 64
  elements that is only indexed (ALTS / ALTD reach it in 4 clocks, a hub read takes 9 or more). A variable whose
  address is taken, or that another cog may see, stays in the hub in Spin2's order. A local array is registers
  too; a method whose locals are addressed (@x, x[1] on a scalar) keeps them all in the hub, side by side.
- EXPRESSIONS: every Spin2 integer operator, the ternary, assignments of every kind (op=, ++, --, ??, \, !!=),
  bit fields .[ ], BYTE/WORD/LONG[ ], var.BYTE[ ], REG[ ], LOOKUP/LOOKDOWN, constants folded, a multiply by a
  constant as shifts, a multiply of two small values by MUL (2 clocks) with QMUL as the fallback, a divide by a
  power of two as shifts. Conditions jump on the flags (CMP + IF_x JMP, TJZ / TJNZ, TEST for &).
- STATEMENTS: IF / IFNOT / ELSEIF / ELSE, every REPEAT (count, WITH, FROM TO STEP, WHILE, UNTIL, both ends),
  NEXT / QUIT, CASE / CASE_FAST with ranges, RETURN with several values, a, b := f() and x, y := y, x.
- CALLS: CALL / RET on the hardware stack; CALLA / RETA with a hub stack when calls go deeper than 6, when a
  method calls itself (its registers are saved around the call: RECURSION WORKS), or when method pointers are used.
- OBJECTS: each use of an object file is compiled with its own variables and code (its names get a prefix); its DAT
  is one for all the uses.
- METHOD POINTERS, SEND, RECV: @method and @obj.method are the address of a small stub; ptr(a, b):2 and
  SEND("text", 13, obj.method()) call through a register.
- ABORT AND THE \ TRAP: the trap leaves the stack pointer and the place to go on in a frame on the hub stack;
  ABORT goes back to the nearest one (with no trap the cog stops). A trapped call that returns gives 0, as the
  interpreter does.
- COGSPIN(cog, method(a, b), stack): the new cog loads the same image, finds its method and parameters in a small
  block, and runs it with its own registers. COGINIT of PASM, COGSTOP, COGID, the locks: one instruction each.
- THE PINS AND THE REST: PINW/PINL/PINH/PINT/PINF/PINR (one instruction for a constant pin), PINSTART, PINCLEAR,
  WRPIN/WXPIN/WYPIN/RDPIN/RQPIN/AKPIN, GETCT, WAITMS/WAITUS (a WAITX), WAITCT, POLLCT, GETMS, GETSEC, GETRND,
  HUBSET, CLKSET, MULDIV64, QSIN/QCOS, ROTXY/POLXY/XYPOL, MOVBYTS, ENDIANL/W, the fills and moves, STRSIZE,
  STRCOMP, STRCOPY, STRING / LSTRING / BYTE( ) data, CALL(address).
- INLINE ORG ... END: a routine of its own, in the cog (see "Inline PASM"); the method's variables are named by their
  registers; when they live in the hub the first 16 longs come into registers and go back, as the interpreter does
  it. An object's constants used in it are written as their values.
- FLOATING POINT: +. -. *. /. and the six comparisons, -. FABS FSQRT, FLOAT / ROUND / TRUNC / NAN, and with {Spin2_v51}
  POW LOG2 LOG10 LOG EXP2 EXP10 EXP. THE ROUTINES ARE THE INTERPRETER'S OWN (its unpack and pack, the same rounding, the
  same NaN rules), taken into the program only when used (a program that adds and compares takes 78 longs, all of it
  193), and placed IN THE LUT OR THE COG beside the hottest method that uses them: in the hub each of their jumps costs.
  -. and FABS are one instruction. A {Spin2_vNN} line is carried into the output.
- REGEXEC(@chunk) / REGLOAD(@chunk): the chunk is read where it lies in DAT (its ORG and its length) and THE PROGRAM'S OWN
  REGISTERS KEEP OUT OF THAT WINDOW (ORGF steps over it; no method lies in the cog then, the LUT and the hub hold them).
  The load is six instructions in line, REGEXEC then calls the first register. REG[name] of a DAT register is that
  register itself (mov name, x), REG[name][i] an ALTS / ALTD. A chunk's interrupt runs under the compiled code.
- BIT FIELDS that are not constant: var.[a..b] and var.[field] with any value (first bit in the low 5 bits, bits more in
  the next 5), rotated as the interpreter does, so a field may wrap past bit 31 (the constant ones too).
- DEBUG( ): each value is worked out into a register and the statement goes into the PASM. A named command
  (UDEC(x)) is written as its text and the nameless form ("x = ", UDEC_(reg)), so THE OUTPUT IS THE SAME, comma
  for comma; display strings with `(..) keep working. With DEBUG unchecked PNut leaves the statements out.

## The newer Spin2 (13 Dec, afternoon; the P2 Knowledge Base says the syntax, the interpreter and PNut-TS the meaning)
- STRUCT (CON): BYTE / WORD / LONG members, arrays, structures in structures, STRUCT a = b, an object's structure
  (obj.type), named bit fields (v54) and the nameless single member. A structure VARIABLE is memory (VAR, or a local);
  a member is plain memory at an address the compiler works out (constants folded: Line[3].b.y is one RDBYTE).
- A STRUCTURE BY VALUE IS ITS LONGS: as a parameter, a result, a local, in a, b := f( ), in _[TYPE], and in
  s := v1, v2 ... (QueueCmd's "cmd := cycl, jerk"). When all of it is longs (BIG(n[4])) and nothing takes its address,
  IT LIVES IN REGISTERS: a.n[3] is one register, r := a is four MOVs, and inline PASM that says r+0, a+1 works on those
  registers themselves (his math_128: no copy in, no copy out). With byte members, or @, it is memory and its longs
  are read and written (through PTRB when the address is worked out).
- TYPE[address] lays a structure over memory. SIZEOF( ) and OFFSETOF( ) are numbers, also in DAT and inline text.
- POINTERS ^BYTE ^WORD ^LONG ^structure: the pointer is a long (a register like any local); its name alone is what it
  points to; [p] is the pointer; p[++] [++]p p[--] [--]p step it by the size in use (the override .BYTE/.WORD/.LONG
  when there is one); [p]++ steps by the pointed-to size; then size, index, bit field. :=: swaps (structures too);
  s~ and s~~ fill; a := b copies (a block move when large and both are memory).
- TASKS. TASKSPIN starts the new task AT ONCE (the interpreter's way), TASKNEXT goes to the next higher task that is
  not halted, a task's method that returns ends the task, the cog stops with its last task; TASKHALT / TASKCONT /
  TASKSTOP / TASKCHK / TASKID / TASKHLT (bit 31 is task 0) as the interpreter has them. HOW: the methods that can be in
  the middle of their work at a switch (they reach a TASKNEXT ...) have their registers in ONE RUN; a switch is
  SETQ + WRLONG of that run to the task's place in memory, SETQ + RDLONG of the next task's, and a jump: about 100
  clocks with 17 longs. A task's stack (the one TASKSPIN names) holds its return addresses (CALLA). The places are
  memory after the program (32 tasks a cog, cogs apart), not part of the file. So a method two tasks are inside at
  once (a socket wait) has each task's own variables. The switch code lies in the LUT when there is room.
- ARRAYS OF OBJECTS: each has its own copy; obj[2].m( ) is a plain call, obj[i].m( ) compares i and calls.
- A METHOD'S LOCALS ARE CLEARED WHEN IT IS CALLED, as Spin2 does it (this was missing: a second call saw the first
  call's values). A register local is cleared only where the method could read it before giving it a value.

## The registers of a large program (13 Dec, afternoon)
METHODS THAT ARE NEVER BUSY TOGETHER SHARE REGISTERS. A method's registers lie at its depth of calls (the longest way
down to it from the start); all methods of one depth lie over one another (ORG rt_d3 + RES: the names stay). A caller
is always less deep than what it calls, so nothing it holds is touched. A method that calls itself keeps its own.
P2_Industrial_Mini_Coordinator: 1,209 registers before, 325 now (his largest, P2_Master: 337 of 496). Temporaries are
free again as soon as their value is used, and a call's results are taken where they lie when nothing comes between.

## Registers $000..$11F are the program's (his word, 13 Dec 22:12 - 22:24)
He: "I think you must leave cog registers 0..$11F free, in order to make Spin2, right?" - "there's a chance that some
inline ORG code will treat up to $11F as a buffer" - "Registers $000..$11F should always remain unused unless that
switch is set and the compiler tries to make smart allocations. There's always a chance that a CALL may load those
registers, as well." - "The first 16 LUT locations are free, too, right? They may be used by user code, as well."
SO, FOR EVERY PROGRAM, WHATEVER IT SHOWS (the default):
- The compiler's own part of the cog begins at $120 (ORGF $120): its methods in the cog, then its registers, to $1EF.
  That is 208 longs. Its LUT code begins at $210. A program that names PR0..PR7 keeps $1D8..$1DF too (single VAR
  registers go above them, at $1E0..).
- The start code lies BELOW $120: it has run before the program does anything there. What runs after the first method
  returns (rt_main) is in the hub. Hub $40 / $44 (registers $10 / $11 of a COGSPIN cog's image) fall in that area.
- AN INLINE ORG BLOCK IS LOADED AT EACH CALL, AS THE INTERPRETER LOADS IT: its text lies in the hub, assembled for the
  address its ORG line names ($000 without one; "ORG $100, $120" gives a limit too); the call is SETQ + RDLONG + CALL.
  So a block's own data is fresh at each call, a register named by number ($40) keeps its value from one block to
  the next, RES takes registers without loading them, and the RET that ends a block is loaded where its last RES run
  begins (PNut lays it so: buf after an explicit RET is the next register). All matched against the interpreter by
  t/lowregs.spin2. REGLOAD chunks and REG[ ] below $120 need no care any more. A local is reached by its name, not as
  $1E0..$1EF: the compiler says so.
- WHEN THE REGISTERS DO NOT FIT THE 208: the methods that run least keep their parameters, results and locals in the
  hub (the largest of each call depth first, coldest first; not a method that calls itself or one a task waits in),
  then the VAR arrays, then the VARs. The report says how many. P2_Master: 344 registers wanted, 5 methods moved.
THE SWITCH "Use registers $000..$11F too" (args pack; opts.pack): the compiler as it was before - its image from $000,
the LUT from $200, an inline block a routine that stays where the compiler puts it (see "Inline PASM") - with
ALLOWANCE FOR WHAT IT CAN SEE: a block whose ORG line names an address, or that names a register by number, is loaded
at its address as above, and $000 up to the highest such register is kept (never less than $40); a block that reaches
beyond its own end (label + n) is made that long; RES and LONG in a block are its registers; a REGLOAD chunk's range
is kept clear. WHAT IT CANNOT SEE: REG[ ] at an address worked out as the program runs, code a CALL reaches that loads
registers. Under the switch the output is the text the compiler gave that evening for 17 of 20 programs compared; the
other three differ as meant (PR0..PR7 kept in two, the ORG $100 of TASKCONT_ISR_demo honoured).
THE COST OF THE DEFAULT: none on the eight benchmarks (they fit the LUT and 208 registers); a call of an inline block
costs its load (t/inline: 2,028 clocks in place of 1,652; his math_128 test 136,158 in place of 135,291).

THE LIST OF 14 Dec 02:37 ("Can you do these?" - the faults, what was not compiled, the DAT edge, the quality):
- NTSC_PAL.spin2 AND NTSC_PAL_4bpp_interrupt.spin2 ARE NOT THE COMPILER'S FAULT: PNut-TS refuses the files THEMSELVES at
  the same lines (a DAT label named "field": FIELD is a word of the language now). His to rename, or PNut-TS's matter.
- AN UNKNOWN NAME IS REFUSED BY THE COMPILER, WITH ITS LINE: a name that the program does not declare and that is not
  one of the language's own (AUTO in gen.js: the 930 names of PNut-TS's own table, and CLKMODE_ / CLKFREQ_). Only
  while a method's code is made (cnum with F and G.genNow): before that, locals are not known.
- GETMS / GETSEC THROUGH CLKSET were never wrong; they were 10 ms AHEAD: the start code set the clock, and PNut had
  set it already (its 16-long clock setter ahead of a PASM-only program that names a clock). The start code no longer
  sets the clock (it does when the program says _AUTOCLK = 0); it writes hub $40 / $44, which the setter does not.
  Every compiled program starts 10 ms sooner. t/clkset.spin2: the same milliseconds both ways.
- A STRUCTURE IN DAT:  name  structure  on a line of its own gives the label the type; it takes no room; the data on
  the lines after it is what it lies over (PNut-TS: so; no pointer and no [n] in DAT there). parse.js marks the row,
  gen.js's slotOf answers a structure in memory at the label. t/datstruct.spin2: members, the whole structure out and
  in, a pointer to a nested one, by value into a method, compared - the same both ways.
- THE DAT EDGE: a constant given another value that nothing in the object names makes no other object (the name is
  looked for in the object's text).
- A FRAME METHOD'S ADDRESSES: the address register keeps what it holds; the next use adds the difference (one
  instruction, or none) until a label. t/frames: 23 full addresses where there were 82.
- LINE NUMBERS WITH #INCLUDE: a message names the file and its own line ("in inc.spin2, line 4"); prep keeps where
  each line came from (lines().from, P.lineMap; fixLine in parse.js).
- NOT DONE: THE TEMPORARIES (20-25 a method in large programs). They are statement-local by how they are made, so a
  pass that gives each statement's temporaries the fewest registers would do it - but it must know what each
  instruction reads and writes, and a mistake there is silent. A piece of work of its own, with a measurement first.

AN OBJECT'S DAT IS ONE FOR ALL ITS INSTANCES (he, 14 Dec 01:11: "It is like a VAR that all instances have in common. To
give each instance its own DAT loses this quality." - 01:15: "If an object parameter causes the resulting object
instance to be unique, it winds up being a unique object with its own DAT. DATs are only common if all the code and
data in the object are identical."). THERE WAS NO REASON FOR THE COPIES: each use of an object is a unit of its own with
a prefix for its names (its VARs and its code must be its own), and the DAT was copied along with them. NOW the first
unit of an object owns the DAT; every other unit of the same object names the owner's labels (U.datOf) and emits none.
"The same object" is the same file with the same values for the constants its parent gives it: a constant given the
value it has anyway makes no other object (PNut-TS: the same); one given another value does - also when nothing in the
object uses it, which is not looked into (under PNut the two would be one binary, so one DAT). The code of each
instance is still its own copy (its VARs are fixed places): larger, not different. t/datshare: two instances, an array
of three, two with another constant, one with the constant's own value - the same both ways (before: 6 of 8 wrong).

A FRAME ON THE STACK FOR THE METHODS THAT NEED ONE (he, 14 Dec 00:55: "If the real fix is only going to be implemented on
an as-needed basis, then add the fix, since it won't slow everything down."). BEFORE: a method that calls itself had
ONE copy of what it keeps in memory (arrays, bytes and words, structures not all longs, variables whose address is
taken) - said in the report; a method a task waits in the same - NOT said. t/frames.spin2: 9 of its 14 answers wrong.
NOW such a method (F.frame: F.recursive or F.yields, with a slot in memory) has a frame: at its start fp := PTRA and PTRA
steps over the frame; at its end PTRA steps back. Each call and each task has its own, as in Spin2, also when a deeper
call reaches an outer call's variable through a pointer. No other method is touched (the benchmarks are to the clock
what they were).
- HOW IT IS BUILT: the method's code is generated as before, with fixed places (##@l_name + n); then one pass over that
  method's code puts fp + the place's offset into a register of the method (name_fq) before each instruction that names
  one - before the SETQ or ALTx that belongs to it - and the register takes the place's place. Two more instructions
  for each use of memory in such a method: the price, paid only there.
- PARAMETERS AND RESULTS IN MEMORY are still handed over in fixed places (the "stage": what the caller, a COGSPIN start
  and a method pointer's stub write and read); the method copies its parameters into the frame at its start and its
  results out at its end (rt_move). The code at a call that writes the stage is marked (nf) and not redirected.
- THE FIRST COG'S STACK is then the free memory after the program (rt_free, after the tasks' registers), not the 256
  longs of rt_stack: frames need room. A stack given to TASKSPIN or COGSPIN must have room for them, as under Spin2.
- FOUND ON THE WAY: "jmp #.ret" was replaced by whatever instruction followed .ret (right only when that is the RET).
- His Ethernet programs have such methods (TaskUDP; task_TCP_server, task_UDP_discovery, task_UDP_data): the report
  names them.
- A trap for tests: Spin2 works out BOTH sides of a ? b : c, so "return n < 2 ? 1 : n * f(n - 1)" never ends as bytecode.

THE PREPROCESSOR IS PNut-TS'S (he, 14 Dec 00:39: "maybe we should use the preprocessor commands from PNut-TS, instead,
since that is more where things are heading"; 00:43: "Yes, add them. Match by case."). ITS COMMANDS: #DEFINE NAME
[value], #UNDEF, #IFDEF, #IFNDEF, #ELSEIFDEF, #ELSEIFNDEF, #ELSE, #ENDIF, #ERROR, #WARN, #INCLUDE "file", #PRAGMA
EXPORTDEF NAME. (OpenSpin's #INFO is not PNut-TS's; OpenSpin is the P1 lane's matter.)
- A NAME WITH A VALUE takes the name's place in the lines after it: the whole word, in the same case, not in a string
  or a comment or a directive; a value may use an earlier name. A name without a value is a flag. The first
  definition of a name stays. #IFDEF takes a name in any case (PNut-TS does).
- THE DEFINES ARE EACH FILE'S OWN: an included file and a child object start with the names given to the compiler
  (opts.defines) and those a file before has exported with #PRAGMA EXPORTDEF; nothing of theirs comes back.
- #INCLUDE "name" (a .spin2 file, with or without the ending) puts that file's lines there - constants, methods,
  anything. THE LINE NUMBERS IN MESSAGES AFTER AN INCLUDE COUNT THE INCLUDED LINES (a comment line in the text says so).
- #WARN's text is in the report (the add-on's window).
- WHERE PNut-TS (the copy in the Bench) DOES OTHERWISE, AND THIS COMPILER DOES NOT FOLLOW (told him; his to say):
  it puts the value in place of the name inside longer words (#define VAL 5 makes VALX 5X; #define B spoils PUB) and
  inside strings; a value that uses another name fails; an exported name does not carry its value. Here: whole words,
  strings left alone, values in values, the value exported too.
- t/prep (a folder: an include with a method, two child objects, an export, every conditional): the same both ways.

GETREGS, SETREGS, GETCRC ARE COMPILED (14 Dec 00:05: "Let's handle GETREGS/SETREGS/GETCRC.")
- GETREGS / SETREGS(hub, register, count): SETQ count-1, ALTD the register, WRLONG / RDLONG - one fast block move, nothing
  for a count of 0. SETREGS with a constant range into $120..$1D7 or $1E0..$1EF is refused (the compiler's own; a local
  is reached by name); PR0..PR7 ($1D8..$1DF) and $000..$11F are the program's. A range worked out as the program runs is
  not checked.
- GETCRC(address, polynomial, count): the CRC starts as ones over the polynomial's width (ENCOD, BMASK), each byte goes
  into Q from the top (SHL #24, SETQ) and through two CRCNIBs; the loop runs under REP. 9 cases against the
  interpreter in t/crcregs.spin2 (widths 1 to 32 bits, counts 0, 1 and by a variable): the same.
- FOUND ON THE WAY: PR0..PR7 WERE NOT ZERO AT THE START (the cog loads 496 longs whatever the image's length, so they
  held what followed in the hub; the interpreter starts them at 0). A program that names PR0..PR7, or uses REG[ ],
  GETREGS or SETREGS (which may reach them by number), now has them kept clear and zero in the image (ORGF $1E0); a
  pool of registers or single VARs of up to 16 longs lie above them.
- ON HIS P2 (14 Dec 00:35): crcregs gave the simulator's result, $F039_9815 - CRCNIB, the block moves and PR0..PR7 on
  the silicon. (real_board load { file } with no source loads a tab that is open already.)

TASKHLT IS REACHED BY NAME ONLY (he, 23:08: "I agree. Reachable by name only. It might be good to make a note of this,
in case someone is trying to debug something later."). Under the interpreter the tasks' halt bits are register $1CC
and each task's pointer lies at $11F minus its number. COMPILED, TASKHLT is the register rt_thlt, wherever the layout
puts it (the output says so beside it, and the report), with the interpreter's bit order (bit 0 is task 31); the
tasks' state is in the compiler's registers and in the hub, and NOTHING of the tasks lies at $100..$11F. It was not
pinned at $1CC: one fixed register splits the 208 into 172 and 35 for everything that must lie in one piece. So: a
block or REG[ ] that names $120..$1D7 by number is refused with the line ($1CC with a word about TASKHLT); TASKHLT
named only inside an inline block turns the tasks' registers on (t/taskhlt.spin2). IF SOMETHING WITH TASKS MISBEHAVES
COMPILED AND NOT AS BYTECODE, LOOK FIRST FOR CODE THAT COUNTS ON THE INTERPRETER'S OWN REGISTERS.

## Inline PASM under the switch "Use registers $000..$11F too" (his word, 13 Dec 12:42: "There is an assumption by the author that inline ORG code runs in the cog")
EVERY INLINE BLOCK IS A ROUTINE OF ITS OWN, called from wherever its method lies: an ORG block IN THE COG (two clocks
an instruction; its data and RES are registers; an interrupt routine in it stays where it is - TASKCONT_ISR_demo),
an ORGH block in the hub. A block's own labels are its own (two methods may both say "loop"). When the cog is full,
a block that is code only goes to the LUT (as fast); one that keeps data in itself must be in the cog, and the
compiler says so when it cannot be. ONE DIFFERENCE (under the switch only): under the interpreter a block is copied into the cog each time it
runs, so data a block changes in itself starts fresh each call; compiled, the block stays, and so does what it changed.

## The switches (his idea of 12:04, "Let's do them all" at 12:42, "Go ahead with the six remaining items" at 13:52)
WITHOUT A SWITCH (the same answers):
- An IF whose condition is a constant loses its dead arms; a counted REPEAT whose body is straight code runs under REP.
- SMALL METHODS GO IN LINE: a method of up to 6 longs, or one called from one place only, is its code at the call (its
  registers stay its own); a method all of whose calls are in line is not in the output any more. "Method calls"
  went from 19.8x to 28.7x the bytecode.
- POINTER WALKS: an array or an array of structures in memory, indexed by the variable of the REPEAT ... FROM / WITH
  around it (which the body does not change), is read through a pointer that steps beside the variable:
  x += a[i] + b[i] is RDLONG, RDBYTE and two ADDs to step. (An array kept in registers is ALTS already.)
- WHOSE VARIABLE IT IS: a VAR that only the first cog's code names is a register also in a program with COGSPIN
  (before, one COGSPIN put every VAR in memory).
THE SWITCHES (boxes in the add-on's window; args for an AI):
- PROTECT (on by itself when the program sets an interrupt - SETINT / IJMP anywhere in it): STALLI ... ALLOWI around
  every SETQ / Qxxx / GETQx run, in the compiled code and in the run-time routines; no REP loops then.
- SHORT: AND / OR stop at the first side that decides also when the other side calls or assigns.
- DIRTY: locals are not cleared on a call.
- FAST (fast float): +. -. *. by routines of their own - three 16-bit MULs in place of the CORDIC for *., the larger
  operand first with 7 bits to spare for +. and -. The last bit is cut where Spin2 rounds, there is no NaN, a number
  below the smallest normal one counts as 0. /. FSQRT and the rest are the interpreter's still. The three operators
  alone: 33,136 clocks as bytecode, 8,388 compiled (4.0x; 2.0x without the switch); the series benchmark 2.0x -> 2.7x.
  Proved by fastfloat.js: 1,200 results against the interpreter, every one within 2 of the last bits.
- CONTRACTS: a VAR that ONE started cog's code alone names is that cog's own register. Not right when two cogs are
  started on the same method and are meant to share its VARs - that is what the switch says of the program. (His
  wider idea - a variable two cogs share cached in a register between the places where the other cog looks - is not
  done: it needs the places named.)
- SIZE: smaller code first - the CORDIC for every multiply, only methods of 2 longs in line.
- PACK ("Use registers $000..$11F too"): see "Registers $000..$11F are the program's".
NOT DONE, AND WHY: A DIVIDE BY A CONSTANT AS A MULTIPLY. The P2 multiplies 16 x 16 in 2 clocks; the high half of a
32 x 32 product takes four of them and the adds: measured in the cog, 54 clocks against the CORDIC's 60, for 20 longs
and before the signs are handled. It is not worth its place. (A power of two is shifts already.)

## Learned from the interpreter (and matched)
- The ternary works out BOTH sides, then chooses. REPEAT n WITH i is REPEAT i FROM 0 TO n - 1, and a from-to loop
  runs at least once, its direction from the two ends, the step's sign ignored; after it the variable is a step past.
- In an assignment the VALUE is worked out before the target's index (a[i++] := i stores the old i).
- An assignment's value, and ++var's, is trimmed to the variable's size; a one-bit field gives 0 or 1.
- ??var: XORO32 on the variable, the value is the instruction's second result.
- / and // work on absolute values and put the sign back (and by zero give what the CORDIC gives).
- FLOAT CONSTANTS: PNut works a float expression out itself ONLY WHEN THE WHOLE EXPRESSION IS CONSTANT (the right side of
  :=, a parameter, a LOOKUP entry; x := fsqrt 7.04394 gives $4029DBD4). A constant part of a larger expression
  (x +. fsqrt 7.04394, also in parentheses, also a branch of ? :) is worked out when the program runs ($4029DBD3: the
  last bit can differ). The compiler folds exactly where PNut does, by handing PNut the text; everything else calls
  the routines. ROUND and TRUNC of a constant are left to run time (an overflow is PNut's error in DAT, 0 at run time).
- AN INTEGER OPERATOR ON A FLOAT works on its 32 bits (-(1.5) is not -1.5; -1.5 written out is). PNut's DAT block takes
  such an operator as floating point, and PNut-TS's bits for a written float are not always the nearest (1.0e-3 is
  $3A83126E, not ..6F): so these are never folded here, the float is loaded and the integer instruction runs.
- A bit field is rotated into place, not shifted: var.[3..28] is 8 bits that wrap. BITL / BITH take the same 10-bit field.
- In a Spin2 DEBUG, #name is a DAT register's address. A { } comment that runs over a line end joins the two lines
  (Mario0 byte { / }$00,$00 ... in DEBUG_PLOT_Sprites). Tabs go to columns of 8. A statement on a CASE label's line is
  indented where it stands (a WHILE under "9: repeat" lines up with the REPEAT).

## On a real P2 (13 Dec, 22:00: his board on the Bench's AI Access, loaded with DEBUG, the result printed by DEBUG)
- THREE COMPILED PROGRAMS RAN ON THE SILICON AND GAVE THE SIMULATOR'S ANSWERS: inline (ORG blocks in the cog, ORGH in
  the hub, REP, data in a block): the same result and the same 1,644 clocks; walks (COGSPIN, methods in line, pointer
  walks, a VAR of the first cog in a register): the same result and the same 36,937 clocks; tasks (TASKSPIN, TASKNEXT,
  halt / cont / stop, a method two tasks are inside, a recursive task): the same result. Not yet on the chip:
  structs, structval, his math_128 (they are large to send through the tool: tools/spasm/p2 has no loader of
  its own), the Ethernet programs.
- THEN field (FIELD[ ], field pointers): the same result and the same 57,305 clocks. AND, WITH $000..$11F LEFT TO THE
  PROGRAM (later that evening), lowregs (blocks loaded at $000, $20, $60, $80, a register by number from block to block, RES,
  REGLOAD, REG[ ]): the simulator's result, $88A8_40FD - the new start (below $120, rt_main in the hub) runs on the chip.
- A FAULT FOUND WHILE GETTING READY FOR IT (in every build until then): the first cog writes the clock's mode and
  frequency to hub $40 and $44 - which are registers $10 and $11 of the image a cog started by COGSPIN loads. Whatever
  lay there (start code, a method in the cog, a register) was spoilt for the started cog; the tests passed by where
  things happened to lie. Now, with COGSPIN, the code only the first cog runs lies over $10 and $11 (ORGF $12 after
  it). The random programs have no COGSPIN: that is why they never showed it.

## What is proved (all in the Virtual P2, against the Spin2 interpreter itself)
- (13 Dec, afternoon) HIS OWN CODE: math_128.spin2 - every method, 114 values, the same (t/big128); MultiMotorDrive_SWAP
  with math_128 - a COGSPIN driver with inline PASM and DITTO, the planner's 13 values from one method into another:
  the motor stands at the same place after each of three moves, and the velocity change and cancel answer the same
  (t/motor). 13 OF HIS 15 NewerCode1 FILES COMPILE AND ASSEMBLE (P2_Master: 95 methods, 337 registers; the two others:
  MotorDrive_CoreXY_ENIP names MultiMotorSensor.spin2, which is not in the folder; MotorDrive_CoreXY_P2_Mini calls
  mmDrive.EnterCoreXYMovementCommand, which MultiMotorDrive_SWAP does not have - PNut stops there too). The Ethernet
  programs need their W6100 chips: they are not run.
- THE NEWER PNut EXAMPLES: PointerFlexibility (its 5 dumps) and TASKSPIN_demo (66 lines, 32 tasks) print the same DEBUG
  text; StructureExample too with its GETRND made a fixed sequence (245 lines); TASKCONT_ISR_demo (an interrupt routine
  in an inline ORG block un-halts a task) toggles its LED every 25,000,000 clocks both ways.
- FEATURE PROGRAMS added: structs (members of every size, pointers of every kind, stepping), structval (by value, lists,
  TYPE[ ], recursion), tasks (two tasks inside one method, halt / cont / stop / chk, a recursive task), inline (ORG and
  ORGH, the same labels twice, data, RES, REP). All the same, also with everything forced into the hub.
- 1,600 MORE RANDOM PROGRAMS across the option sets (floats, bit fields, all hub, PROTECT): 0 different. The 16
  Propeller Tool DEBUG examples again the same; 40 of 41 Examples programs compile and assemble here (the 41st names a
  Library object that was not staged). The add-on in the real page: DEBUG_Simple_FFT and TASKSPIN_demo the same.
- TASK SWITCHES: three tasks, 3,000 TASKNEXTs with a little work: 1,914,752 clocks as bytecode, 440,396 compiled (4.3x).
  structs 5.3x, structval 5.5x, his math_128 test 3.7x (most of it is his own inline PASM, the same either way).
- (13 Dec, later) ABOUT 2,300 MORE RANDOM PROGRAMS, now with floating point (FLOAT=1: every float operator on any bit
  pattern, NaNs and denormals among them) and with bit fields that are not constant or wrap (BITS=1), in the LUT / cog
  and all hub-exec: 0 different, but for the one kind noted under "Not yet".
- RANDOM PROGRAMS (fuzz.js: every operator, bit fields, memory of all sizes, loops of every kind, CASE, lookups,
  fills and moves, strings, calls with one and two results, the swap): 1,500 with the methods in the LUT and
  cog - 1,477 the same, 0 different (23 the bytecode itself does not finish); 800 with every method hub-exec,
  every variable in the hub and CALLA - 788 the same, 0 different.
- THE PROPELLER TOOL'S EXAMPLES (suite.js; DEBUG on, the DEBUG text compared): 16 of 16 the same - floating_point_demo
  (its 85 lines of FDEC and hex), DEBUG_demo,
  _Simple_Demo1/2, _term, _scope, _scope2, _scope3, _Simple_FFT, _FFT_Demo, _BITMAP_Doc/HSV16/polar16, _logic,
  _plot_eggbeater, _PLOT_HubRAM.
- ALL 43 PROGRAMS OF THE PROPELLER TOOL'S Examples FOLDER COMPILE AND ASSEMBLE (corpus.js, 13 Dec later: the four with
  REGEXEC, the float demo, the bitmaps by FILE). Library and Library\_Demos were not run again that day.
- (before) OF 94 PROGRAMS AND OBJECTS from Examples, Library and Library\_Demos (corpus.js), 82 COMPILE AND ASSEMBLE; the
  12 others: 8 name files that were not staged (objects, .bmp), 2 use REGEXEC, 1 floating point, 1 names a
  constant its object does not have.
- fmt_demo (three objects, SEND through @ser.tx, a smart-pin serial port): the same 453 characters on its pin.
- THE FEATURE PROGRAMS (features.js, tools/spasm/p2/t): floats.spin2 (constants folded and not, every operator, a series,
  Newton's root, recursion); regexec.spin2 (a chunk at $30 with a timer interrupt that runs under 400 turns of a loop,
  REG[ ] by name, REGLOAD, the program's registers stepping over the chunk); two uses of one object with constants and DAT; SEND and
  method pointers; COGSPIN of two workers with a lock; ABORT through recursion - each the same both ways, also
  with everything forced into the hub.
- THE ADD-ON IN THE REAL PAGE (page-test.js): put, opened, Compile pressed, the new tab run: the same DEBUG text.
- SEVEN BENCHMARKS (bench.js), clocks, the same results:
                              bytecode   LUT / cog           all hub-exec
    sieve of 2240 bits         1599416     177307    9.0x      362105   4.4x
    fibonacci loop              536560      26091   20.6x       51513  10.4x
    bubble sort of 40           479984      39405   12.2x       54747   8.8x
    multiply and divide         568288     231179    2.5x      239177   2.4x
    number to text             1530768     427723    3.6x      497001   3.1x
    method calls               1032240      52011   19.8x      112001   9.2x
    pin toggles and bit work    640152      34019   18.8x       56201  11.4x
    floating point (a series)   599256     305571    2.0x      440257   1.4x
  (Multiply and divide are the CORDIC's 55 clocks either way, so code that mostly divides gains least. Floating point
  is the interpreter's own routines either way: what is gained is the bytecode around them and the hub's jumps.)
  A compiled image is also small: a few hundred bytes where the interpreter alone is 6 KB.

## Not yet (the compiler says so, with the line)
- (A structure in DAT is compiled; PNut-TS has no pointer there.)
- (IN SINCE 14:21, "carry on": FIELD[pointer][index] and ^@variable.[bits] - the interpreter's own packing and sums, on
  memory and on registers; structures compared whole (== and <>, their longs one after another); a structure by value
  into COGSPIN; the preprocessor (#DEFINE #UNDEF #IFDEF #IFNDEF #ELSEIFDEF #ELSEIFNDEF #ELSE #ENDIF #ERROR; symbols
  are a file's own, plus opts.defines); a constant an object gets from its parent now reaches the object's own CON
  and DAT lines. Feature programs field.spin2 and the folder over: the same both ways.)
- (A method that calls itself, or that a task waits in, now keeps what it has in memory on the stack: see the frame.)
- DATA AN INLINE ORG BLOCK CHANGES IN ITSELF stays changed (the interpreter loads the block fresh each time).
- (An object's DAT is one for all its instances now.) An instance given another value for a constant nothing in it
  uses is still another object here.
- AN INTEGER CONSTANT AS A FLOAT OPERAND IN A CONSTANT EXPRESSION (1.0e-3 /. -84237): PNut folds it with its own
  arithmetic (no NaN test), the compiled program divides at run time and gives NaN. Float with float is exact.
- Faster float routines than the interpreter's. The jm_ library's demos are not run against their bytecode yet.
- LOADED LOOPS (a hot loop of a hub-exec method copied into the LUT while it runs, as the P1 compiler does).
- THE REAL P2: nothing here is simulator-only, but no compiled program has been loaded into a real chip yet.
- NOT IN THE APP'S TEST SUITE: a unit for tests/fast.js (the random programs, the examples, the benchmark values).
