MAKING AN ADD-ON FOR PROPELLER BENCH - THE RECIPE (for an AI; follow it step by step)

An add-on is a part or device that is not built into the app - a chip on a bus, a keypad, a display, a sensor, a
motor driver, anything the person can name - which you write on their request. It has two halves, both in ONE TEXT:
  THE MODEL   plain functions the simulator calls: a pin changed, time has passed, here is what I drive.
  THE WINDOW  a small page of your own (HTML / SVG / canvas) that shows the add-on and lets the person work it.
The app supplies the sockets; everything that makes the add-on what it is, you write. All of it is done with the
`addon` tool, test_program and the tools you already have. Add-ons run on the Virtual P2 and the Virtual P1 alike: the same text, a .spin2 or a .spin program (a P1 has P0..P31).
AN ADD-ON MAY ALSO - OR ONLY - WORK WITH THE EDITOR (v249): read the project's files, make a file, change one, fill the
clipboard - a code generator, a table maker, a converter. That is its EDITOR PART, below; such an add-on needs no
model at all (no make, no pins).

WHEN THE THING IS ONLY A CIRCUIT - A SUB-CIRCUIT IN A FILE (v241). A few parts wired together and used more than
once or in more than one program (a half bridge, a level shifter, a filter, an LED with its resistor) need NO MODEL
AND NO WINDOW: the add-on is about and circuit, the breadboard lines of ONE sub in backticks (no ${...} in it - the
app reads it from the text):
    addon({
      // == WHAT IT IS ==
      about: { name: 'HALFBRIDGE', describes: '...', from: 'the parts and what is left out', use: `how a program uses it` },
      // == CIRCUIT ==
      circuit: `
        sub HALFBRIDGE in out vm r=100      ' its name, its nodes, then its values with what each is
          r    in g $r                      ' a value is written $r in its lines
          nmos out g GND AO3400A
          pmos out g vm AO3401A
        end`,
    });
Its lines are the { breadboard } block's lines (guide: the breadboard page - parts, parts by number, sub-circuits; a
part's own "part NAME KIND ..." line may stand inside the sub). A program uses it as any add-on, each node on a chip
pin or a breadboard node, each value by its name:   { addon HALFBRIDGE U1  in=P8 out=m1 vm=3V3 r=47 }
It becomes a sub-circuit of the program's breadboard: a box U1 in the Breadboard window (U1.R1, U1.M1 inside, its
inner node U1.g), solved with everything else on the board, on both chips. addon check reads it as the breadboard
does and says what is wrong; test_program's breadboard reading and a { scope } channel name its parts and nodes as
U1.R1, U1.g. If the thing has behaviour of its own (a protocol, a state, time) it is a device: the steps below.

THE STEPS
1. GET THE FACTS. Ask what the person wants it for if that is not plain. Read the part's data sheet (search for it) -
   pins, protocol, timing, register map, power-on state. Decide what you model and what you leave out, and write the
   left-out things into about.from. Model behaviour at the pins; do not model what no program could notice.
2. WRITE THE TEXT (below: THE TEXT, NODES, LABEL THE PARTS, THE MODEL'S RULES, THE WINDOW).
3. HAND IT OVER:  addon { action: "put", source: <the text> }.  It is read and checked without a chip: does it parse,
   is it shaped right, does a first use of each function throw, is the state plain data. It is kept only when ok is
   true. Mend every problem and put again (the person can put back the one before).
4. TEST IT ON A PRIVATE CHIP: test_program with a small Spin2 program that works the add-on, with an { addon NAME } block
   at its top (THE BLOCK, below). The result's `addons` gives each one's view, what it drives, how often it was
   called, and its error if its code threw. Check what the PROGRAM read back from the add-on (expect, inspect_run),
   not only the add-on's own view. To click one of its controls in the test:
   addon { action: "act", on: "test", name: "keypad4x4", do: "press", args: {...} } then continue_run.
5. PUT IT ON THE PERSON'S BOARD: the block and the code that uses it into their program (propose_edits, or
   PropellerBench.open for a new file), live_p2 start, then addon { action: "read" } to see it live. Its window
   opens by itself at Run; addon { action: "window", name } brings it to the front.
6. TELL THE PERSON, briefly: what it models, what it leaves out, which pins it is on, what its window's controls do.

THE TEXT - one call of addon({ ... }):
  addon({
    about:    { name: "74HC595", describes: "one line saying what it is", from: "the sheet it was read from; what is left out",
                use: `HOW A PROGRAM USES IT. ...its block with an example, its settings, what its view reports...` },
    pins:     [{ name: "SER", dir: "in" }, { name: "Q0", dir: "out" }, { name: "SDA", dir: "io", drive: "open-drain", idle: 1 }],
    settings: [{ name: "ms", default: 2, min: 0.1, max: 1000, unit: "ms", says: "the pulse length" }],
    make(settings, wired) { return { ... }; },
    edge(s, t, pin, level, more) { ... },
    advance(s, t) { ... },
    wake(s) { return null; },
    view(s) { return { ... }; },
    signals(s) { return [{ name: "OUT", unit: "V", value: 3.3 }]; },
    actions:  [{ name: "press", args: { key: "number 0..15" }, says: "presses a key" }],
    act(s, action, args, io, t) { ... },
    editor:   { commands: [{ name: "make", says: "what it does", menu: true }], run(command, args, project, tools) { ... } },
    window:   `...a whole HTML page...`,
  });
  about.name    the add-on's name: letters, digits, _ . + - (no spaces). The program's { addon NAME } block uses it.
  about.chip    OPTIONAL: 'p1' or 'p2' (also 'spin' / 'spin2') when the add-on is for ONE chip only - a tool that reads
                Spin and not Spin2, a part only one chip can drive. Write it right after name. Leave it out for an
                add-on that serves both. The app then leaves the add-on out of a file tab's right-click menu when the
                file is the other chip's (a .spin file is the P1's, a .spin2 file the P2's). It is still listed in the
                Add-ons window, and its own code should still say so if it is run on the wrong kind of file.
  about.use     ITS NOTES ON ITS USE, as text (a `...` string; no backticks or ${ inside): what an AI - another one,
                later, who has never seen this add-on - must know to write a program for it. THE APP DESCRIBES NO
                ADD-ON: these notes are all that AI gets (addon { action: "use", name } gives them). Write: the
                { addon NAME ... } block with a worked example; each pin and which may be left out; each setting and
                the block's free lines if it takes any; how the program talks to it (the protocol's essentials, the
                timings that matter); what its view and signals report, by their names; its actions; what to watch
                for; its demo program's name if it has one. Keep them true as the add-on changes.
  pins          its pins BY ITS OWN NAMES; the block says what each is on: a chip pin (CLK=P8) or a breadboard node by
                its name (CLK=clk_far) - ANY PIN ON A CHIP PIN OR A NODE, below. dir "in": it is told the pin's
                changes. "out": it may drive it. "io": both (a bus line). drive "open-drain": it can only pull low.
                idle: what an input reads while the P2 does not drive it (1 = it has a pull-up; default 0).
                float: true (an input on a chip pin; v254): it is TOLD when the pin floats - its edge's level is 0 or
                1 while the Propeller drives the pin and null while it does not. For a part that tells three states
                apart: a Charlieplexed LED matrix, a tri-state bus. It STARTS as null (nothing drives it yet) and
                gets no edge to say so: begin its level in the state as null. A P2 pin driven through a drive that
                is "float" (P_HIGH_FLOAT with the pin high, P_LOW_FLOAT with it low) is not driven: null. (Not with
                idle: 1 or pull: "up" - a floating input has no level of its own; the add-on is refused. On a
                breadboard node the pin reads the node's volts against its threshold as any logic pin does, never null.)
                TWO INPUTS MAY BE ON ONE CHIP PIN (F=P0 G=P0): each is told the pin's changes as its own kind sees
                them (a float: true one null, a plain one its idle level, while the pin floats). Any other two
                pins on one chip pin: the second is left off and the add-on's warning says so.
                pull: "up": the pin has a pull-up resistor on the add-on's side, so the P2 reads 1 on it while
                nobody drives it (an open-drain output; a keypad's column). Without one an undriven pin floats.
                optional: true: a pin the block may leave out (an enable that is tied high when it is not wired, a
                sensor that need not be there) - no warning for it; make() is told which pins are wired.
  settings      what the board may set per instance (key=value in the block); make() gets them with the defaults in.
  make          make(settings, wired) answers the STATE: everything the add-on remembers. Required. wired says which
                of its pins the block connected, by name: { IN_A: "P0", OUT1: "m1" } - a pin not in it is not on the
                board (treat an optional input as tied: keep its level in the state from the start).
  edge          a watched pin changed, at t seconds. Required when it has an "in" or "io" pin.
  advance       its own doings on to time t (physics, a conversion finishing, a timeout).
  wake          the time (seconds) at which advance must be called even if no pin changes; null for never.
  status        ITS INTERNAL STATE BY NAME, followed by the simulator - STATUS, below. Every new add-on has it.
  view          what its window and an AI read: small plain data.
  signals       named numbers for the person and an AI (volts, rpm, degrees).
  actions, act  what a click in its window, or an AI, can do to it.
  editor        ITS EDITOR PART - what it does with the editor, the project's files and the clipboard: THE EDITOR PART,
                below. With it and nothing else, make and pins may be left out.
  memory        ITS MEMORY PART (v255) - its window reads and writes the RUNNING PROGRAM'S MEMORY: memory: { } for
                the program's variables by name, memory: { anywhere: true } for hard locations too. THE MEMORY PART,
                below. With it and nothing else, make and pins may be left out.
  uses          WHAT OF THE APP ITS WINDOW USES (v256) - uses: ['run', 'terminal'] - so that its window can work the
                app itself: run control, the debugger, the Terminal, the Scope, the breadboard, files, the editor's
                notes, results. ITS WINDOW USES THE APP, below. With it and nothing else, make and pins may be left out.
  Helper functions: plain functions above the addon(...) call, or more functions on the object (this.outs(s)).

STATUS - WHAT STATE IT IS IN, INSIDE (v242; every new add-on has it)
An AI that writes a program for your add-on must be able to tell whether the device is in the state it should be in
LONG BEFORE a pin would show it: that the address byte was taken, that the register pointer is where it meant, that
the frame in hand has 11 bits and not 16. So an add-on DECLARES its internal state, by name:
    status: {
      phase:   { is: "where it is in a transfer", values: ["idle", "address", "data", "ack"] },
      pointer: { is: "the register the next byte goes to", get(s) { return s.ptr; } },
      bits:    { is: "bits of the byte in hand taken so far" },
    },
- One entry a variable: is (one line: what it MEANS), values (the ones it can have, when they are few) or unit, and
  get(state) for its value now - left out, it is the state's field of that name. A value is a number, a text, true /
  false or null: several things are several variables.
- THE SIMULATOR DOES THE REST: after every call into the add-on it reads them, and logs each that changed with its
  time. You write no logging. An AI then asks for the status as it was at any time of the run and for the changes
  between two times, and a test checks them ("by 5 ms, U1's phase is ready").
- CHOOSE WHAT MOVES AT THE PACE OF WHAT THE PROGRAM DOES: the phase of a bus, a pointer, a mode, which outputs are
  on, a fault, "has it been read at all". NOT what moves at the pace of the wire or of physics - a PWM input, a rotor's
  angle, a count of edges: those are view and signals (every change is logged; the log holds the last 20,000).
- NAME THEM IN about.use ("ITS STATUS: phase (idle, address, data, ack), pointer, bits") and say what a program
  should look for after each thing it does.
NOTES - WHAT IT IGNORED OR REFUSED, AND WHY. Whenever the add-on does not take what the program sent - an address that
is not its own, a frame of the wrong length, a command in the wrong mode, a clock while it is asleep - and whenever it
does something of its own that the program should know (it shut an output down), it SAYS SO: an entry { note: "..." }
in the list edge / advance / act's drive answer, beside its { pin, level } entries:
    if ((byte >> 1) !== ADDR) return [{ note: "address $" + hex(byte >> 1) + " is not mine ($36): not acknowledged" }];
The note is logged with its time and shown to the AI before anything else. Write it for someone who cannot see inside:
what came, what was expected, what was done with it, with the numbers. The same note straight after itself is logged
once. A device that silently does nothing is the hardest thing there is to write a program for; a note costs a line.
(A helper of your own that needs to hand notes out of a deeper function: keep them in the state - s.msgs.push("...") -
and add them to the answer on the way out, as the NCV7724B's say() does.)

ANY PIN ON A CHIP PIN OR A NODE (the person's choice in the block; you write the add-on ONCE, as logic)
A logic pin (dir in / out / io) is usually on a chip pin:  SER=P8.  The block may instead put it on a breadboard node
by its name -  SER=d1  (GND and 3V3 too: an enable tied low is  OE=GND)  - when something stands between it and the
chip, or it is on no chip pin at all: a level shifter, a divider, an RC, a transistor, another add-on's output (two
add-ons that name the same node are wired to each other). YOUR CODE DOES NOT CHANGE and cannot tell the difference:
- an INPUT on a node is told edges as ever: edge(state, t, pin, level). The level is made from the node's volts as the
  circuit is solved: above 1.85 V it is 1, below 1.45 V it is 0, between them what it was (a slow edge is one edge,
  at the time the node crosses). A pin tied to 3V3 is told one edge to 1 at time 0; your state should start as if
  every input were 0 (or its idle; a float: true input on a chip pin starts as null).
- an OUTPUT on a node: { pin, level: 1 } is 3.3 V behind 25 ohm on the node, level: 0 is 0 V behind 25 ohm, null
  lets go; an open-drain output lets go for 1. A pin with a pull-up (idle: 1 on an input, pull: "up") has 10 k to
  3.3 V on the node while it does not drive. What the node then IS depends on what else is on it - as on a real board.
- wired (make's second argument) has it by the node's name ({ SER: "d1" }), and io.SER = { volts, amps } is there if
  you care to look, as for a node pin. So do not refuse or special-case a pin by what it is on.
In your notes (about.use) say it once: "any pin may go on a chip pin (PIN=P8) or on a breadboard node (PIN=name)".

NODES - A PIN THAT CARRIES VOLTS (a driver's 24 V output, a sensor's analog output, an input that is measured)
A logic pin is 0, 1 or let go, on a chip pin. A pin that is NOT logic - more than 3.3 V, an analog level, a current
that matters - is a NODE:   pins: [{ name: "OUT1", node: true }, ...]   (no dir, drive, idle or pull).
- IT GOES ON A BREADBOARD NODE BY NAME: in the block  OUT1=m1a  (the names a { breadboard } block uses; a node is
  there by being named; GND and 3V3 may be named). The person puts the loads, dividers and whatever joins it to a
  chip pin on the breadboard, and the Scope shows the node by its name. It may be put straight on a chip pin too -
  OUT1=P16  - as a wire from it to the pin: the pin is a node of the circuit (P16), your volts meet the pin's own
  drive there, and the chip reads the result (an analog output into an ADC pin; a level above about 1.65 V reads 1).
- WHAT YOU PUT ON IT, in what your functions already answer:   { pin: "OUT1", volts: 24, ohms: 0.8 }   - that voltage
  behind that resistance, from the node to ground (a switch that is on: the rail it switches, behind its on-resistance;
  an op-amp's output: its level behind a few ohms);   { pin: "OUT1", volts: null }   lets go of it (an input, a switch
  that is off). A node you never answer for is only looked at. It holds until you answer for it again.
- WHAT YOU ARE TOLD: edge, advance and act get one more argument, io -
      edge(state, t, pin, level, more, io)      advance(state, t, io)      act(state, action, args, io, t)
  io.OUT1 = { volts, amps } as the circuit stands at t: the node's voltage, and the current flowing OUT of your add-on
  into the node (negative: into you). It is read from the breadboard's solver only when you look, so look only when
  you need it. io is not state: copy what you want to keep into the state (for view and signals).
- YOU ARE NOT CALLED AT THE SOLVER'S STEPS. To look again - 25 us after switching on, for an overcurrent; every 200 us
  while an output is on - give that time from wake() and look in advance(). A node whose level must follow your own
  physics continuously (a motor's back-EMF) would need a wake every few microseconds: keep such physics inside the
  add-on, with logic pins in.
- Do not model the load: the breadboard has it. Say in about.describes that its outputs are nodes and what volts they
  carry, and in the window show each node's name, volts and amps (data.nodes, below).
NOT YET: a node as a current source. (A logic pin on a node is there: ANY PIN ON A CHIP PIN OR A NODE, above.)

LABEL THE PARTS - the person reads your code (Add-ons, View / edit code) and jumps through it by these lines
Put a comment line of exactly this shape ahead of each part, with these words (a colon and a few words of your own may
follow them):   // == PINS ==      or      // == BEHAVIOUR: the SPI frames ==
  // == WHAT IT IS ==            ahead of about
  // == PINS ==                  ahead of pins
  // == SETTINGS ==              ahead of settings - what the person configures
  // == POWER-ON STATE ==        ahead of make
  // == BEHAVIOUR: ... ==        ahead of each piece of the part's own workings (helpers, its protocol, its physics) -
                                 as many as it has, each named for what it does; this is where add-ons differ
  // == SIMULATOR INTERFACE ==   ahead of edge / advance / wake - where the simulator calls in
  // == WHAT IT SHOWS ==         ahead of view / signals
  // == CONTROLS ==              ahead of actions / act
  // == EDITOR ==                ahead of editor - what it does with the editor and the project's files
  // == MEMORY ==                ahead of memory - what of the running program's memory it reaches, and why
  // == USES ==                  ahead of uses - what of the app its window uses, and why
  // == WINDOW ==                ahead of window, and INSIDE the page's script:
  // == WINDOW: SETUP FACE ==    where the code is that only the setup face uses (its settings' controls, Bench.set)
  // == WINDOW: LIVE FACE ==     where the code is that only the live face uses (Bench.act)
  // == WINDOW: DRAWING ==       the drawing both faces share (Bench.on)
Leave out the label of a part the add-on has not. Keep a label true when you change the code under it. The check
warns when a part has no label.

THE MODEL'S RULES (each one is there because the simulator needs it)
- TIME IS t, IN SECONDS, the chip's own time. There is no Date, no timer, no random source of the system: a run must
  be the same run every time (the person can step BACK, which replays). For noise use your own generator with its
  seed in the state.
- THE STATE IS PLAIN DATA: numbers, strings, booleans, arrays, plain objects, typed arrays. No functions, Maps, Sets
  or class instances in it. EVERYTHING that changes goes in the state - never in a variable outside it: the
  simulator may copy the state with the chip, and several instances of your add-on share your code.
  Constants (tables, register names) may be ordinary variables above addon(...).
- IT IS NOT CALLED EVERY CLOCK. edge() is called when one of ITS input pins changes; advance() when somebody needs it
  up to date (a pin of its is read, its window is drawn, a wake time comes) - for any t at or after the last one, so
  work out how far to go from a time you keep in the state. Keep edge() small: a 10 MHz clock is 20 million calls a
  second of chip time.
- WHAT IT DRIVES: edge, advance (and act, as { drive: [...] }) may answer a list [{ pin: "Q0", level: 0 | 1 | null }].
  null lets go of the pin. A pin not mentioned stays as it was. Open-drain: 0 pulls low, 1 or null lets go.
  The level is on the pin at once: for a delay that matters, set a time in the state, give it from wake(), and
  drive in advance() when t has reached it.
- wake(): after advance() has dealt with the time wake() gave, wake() must give a LATER time or null.
- act(state, action, args, io, t) IS GIVEN THE TIME (v255): t, seconds, the chip's time as the act arrives. BEGIN WHAT AN
  ACT BEGINS FROM t (a UART's start bit at t, its bits a bit time apart after it, each given from wake() and driven in
  advance()) - not from a time kept in the state, which may be long past: the chip may have run on since the add-on
  was last called. A schedule that does begin in the past is not lost: its first wake-up is served at once and the
  ones after it keep their spacing (v255; before, all of them fell on one clock), but it runs late by that much.
- AN OUTPUT THAT IDLES HIGH (a UART's TX): give the pin  pull: "up"  so the line is high before your first drive, and
  drive it from then on. A receiver that has never seen the line high does not take the first start bit.
- PINS THAT CHANGE TOGETHER (at the same clock) come one after the other, `more` true on all but the last. If your
  part must see them together (SCL with SDA, a parallel bus), note the level and wait for more === false.
- WHAT AN INPUT SEES: what the P2 drives on that pin - plain OUT/DIR pins and smart pins alike (a PWM arrives as its
  edges) - and its idle level while the P2 does not drive it (an input with float: true is told null then: the
  line is high, low or FLOATING - no resistor network on the breadboard is needed to tell them apart). NOT YET: what another add-on or a breadboard part
  drives on a LOGIC pin (a pin that has volts is a NODE: above).
- NO WAY OUT: no network, no files, no page, no console - fetch, WebSocket, importScripts, setTimeout, Function, eval,
  import and the like do not exist in an add-on. "Live data" is a pattern the person sets (a setting, an action) or a
  control they click in the window.
- AN EXCEPTION STOPS THE ADD-ON: it is taken off its pins and its error shown (and given to you in test_program's
  result). A loop that never ends hangs the simulator: bound every loop.

THE WINDOW - the add-on's own face, written by you
- window: a string holding a self-contained HTML page: its own <style>, markup and <script>. No network: nothing
  can be loaded from outside (no CDN, no web fonts, no images by URL - draw with SVG, canvas or CSS, or data: URLs).
- Write it as a template string (backticks) and, INSIDE the page's script, use no backticks and no ${ - use '...'
  strings and +. (Or build the page from an array of lines joined with "\n".)
  A BACKSLASH IN THE PAGE'S SCRIPT IS WRITTEN TWICE: the page is inside a template string, so '\n' there becomes a
  real line break in the middle of the script's string and the script does not run - write '\\n' (ctwardell, v242).
- The app gives the page a global, Bench:
    Bench.on(function (data) { ... })   called at every update (several a second while the chip runs, and once when it
                                        pauses) with data = { name, addon, mode: "setup" | "live", settings, t (seconds),
                                        running, pins: { SER: "P8" }, drives: { Q0: 0 | 1 | null },
                                        nodes: { OUT1: { node: "m1a", volts, amps } } (its nodes: live; in setup the names only), view, signals, error }
    Bench.act(action, args)             live: calls the model's act(state, action, args, io, t) in the simulator and
                                        answers a PROMISE OF WHAT act() RETURNED (its drive left out) - or { error }
                                        (v255: it used to answer nothing): Bench.act("send", { byte: 65 }).then(...)
    Bench.store(key, value)             KEEPS something of the window's own (v255) - a layout, a list of breakpoints -
    Bench.load(key)                     in the page, for this add-on (every use of it, every program, the next
                                        visit): any JSON value; 1,000,000 characters in all for one add-on. store
                                        answers a promise of { ok } or { error }; load a promise of the value, or
                                        null for a key never stored; store(key, null) takes it away. (The page of a
                                        window has no storage of its own: localStorage does not work in it.)
    Bench.part(name)                    THE ADD-ON'S PARTS (below): a file that goes with the add-on - a promise of
    Bench.script(name)                  { name, bytes (a Uint8Array) }; script runs one as a script of this page.
    Bench.set(name, value)              sets one of the add-on's SETTINGS: written into its { addon } block in the
                                        program (the person can undo it in the editor); holds from the next Run
    Bench.text(text)                    sets the add-on's OWN TEXT: the lines of its { addon } block that are not
                                        KEY=VALUE (settings.text in the model) - all of them replaced by these, one
                                        a line; the pins and settings stay. For an add-on whose setup is more than
                                        a few settings - the leds add-on's shape (ring 12 @0,0, matrix 8x8 ...) is
                                        drawn and dragged in its setup face and written this way. Undo as for set.
    Bench.run(command, args)            runs one command of the add-on's EDITOR PART (below) and answers a promise of
                                        { view, say, opened: [names], edited: [names], copied: true | false,
                                          copy (the text, when the clipboard could not be filled), held, error }
    Bench.read(list)                    THE MEMORY PART (below): reads variables and locations of the running program;
    Bench.write(list)                   writes them; Bench.watch(list, fn, ms) reads again and again, fn(answer)
    Bench.watch(list, fn, ms)           each time, and answers a function that stops it.
    Bench.chip / .board / .debug /      ITS WINDOW USES THE APP (below; v256): run control, the real board, the
    .terminal / .scope / .breadboard /  debugger, the Terminal, the Scope, the breadboard, the chosen folder's files,
    .files / .editor / .profile         the editor's notes, the profiler - each call a promise, for what uses: states.
    Bench.result(name, pass, detail)    reports a pass or a fail; Bench.send(to, data) / Bench.onMessage(fn) talk to
    Bench.say(text, kind)               another add-on's window; Bench.say puts a line in the app's status line.
    Bench.ask(text, data)               ASKS THE PERSON'S AI (v250) - you, or another one, later - for what the
                                        add-on's maker did not foresee: "make this legend into a key map", "the
                                        person wants a 5x7 font here". Answers a promise of { answer: "text", data }
                                        once an AI has answered, or { held: "why not" }. The question WAITS in the
                                        app (the person is told; one open question an add-on) until an AI connected
                                        to the Bench looks: addon { action: "asks" } / "wait" / "answer". Ask on a
                                        press, say in the window that it is waiting, and take the answer's data as
                                        untrusted input like any other. text to 2,000 characters; data plain, small.
    Bench.fit(width)                    THE WINDOW AS TALL AS WHAT THE PAGE SHOWS NOW (v260): the app measures the
                                        page and makes the frame that tall and `width` wide - no empty band under
                                        the page, no scroll bar. Call it once the page is first drawn (in Bench.on,
                                        when a face is first shown), and again whenever what it shows gets taller
                                        or shorter (a row added, a box opened). PREFER IT TO Bench.size.
    Bench.size(width, height)           the size the page wants, in pixels, when you know both
                                        NO SCROLL BARS: the frame starts at 420 x 300. Lay the page out at a fixed
                                        width - in pixels, not percentages - so that the size is known. If the page
                                        is still bigger than its frame, the app grows the frame to fit it (in the
                                        app and in a detached window alike), but it never shrinks it by itself: a
                                        size that is too big stays too big (Bench.fit does not have that trouble).
    Bench.look("form")                  THIS PAGE IS A FORM, NOT A SCREEN (v260): it follows the app's theme - see
    Bench.theme, data.theme             THE LOOK below. "light" or "dark", the app's theme now, for what the page
                                        draws itself (a canvas); Bench.on is called again when the theme changes.
  (THE PINS NEED NO CONTROLS OF YOUR OWN: in setup the app puts a row above your page with a list of the chip's pins
  for each of the add-on's pins and a box for each node's name, and writes the choice into the block.)
- DRAW FROM data.view EVERY TIME. Keep no model state in the page: the page can be made anew at any Run, and the
  truth is the model's state. A control (button, slider, key) calls Bench.act; the model changes; the next update
  shows it. For a slider send the action on input, and show the value from data.view.
- ONE WINDOW, TWO FACES. The window can be opened with no program running: then data.mode is "setup" - there is no
  model running, data.view is the add-on as it would be at power-on with data.settings, and Bench.act does nothing.
  THE SETUP FACE is where the person configures the add-on: show its settings as controls (a slider, a choice, a
  text box, the thing itself made clickable) and call Bench.set when one changes; the page is then given the new
  settings and view. At Run the same page gets data.mode "live": THE LIVE FACE shows the add-on working and its
  controls call Bench.act. Draw the two faces from data.mode every update (the page is the same page across Run if
  its text has not changed). Every setting in `settings` should have a control on the setup face.
- Make it look like the thing: a keypad as keys, a display as its glass, a motor as a rotor, a chip as its package
  with the pins' levels. Say what each control does with a title.
- THE LOOK IS THE APP'S (v260) - BRING NONE OF YOUR OWN FOR WHAT THE APP ALREADY HAS. Every add-on's page is given:
    the ground and the text        dark (#101318), text light, 13 px - write no background or colour on body
    the controls                   a plain <button>, <select>, <input>, <textarea>, a check box, a radio button and
                                   a slider (<input type="range">) ARE ALREADY THE APP'S: write NO colours, borders,
                                   corners or fonts for them - only what is yours (a width, where it stands).
                                   <button class="main"> is the one main action of a form (Convert, Compile).
                                   A special control - a keypad's key, a lamp - is yours to style: your rule wins.
    the font                       the app's fixed-pitch font for figures, addresses, hex: font-family: var(--mono)
                                   (never monospace, ui-monospace or Consolas by name)
    the colours, as variables      --bg the ground, --fg the text, --dim quiet text, --edge a line or a border,
                                   --field / --field-fg / --field-edge a box to type in or a list's ground,
                                   --accent, --head a heading, --ok good news, --warn, --bad an error, --lit a
                                   value that has just changed. Use them for everything that is not the thing
                                   itself (a label, a hint, a table, an error line); the thing's own colours - a
                                   lamp's yellow, a trace's green - are yours.
    the scroll bar, the dark       a list that scrolls inside the page has the app's slim bar; nothing of the
    scheme                         browser's own comes out light
  A SCREEN OR A FORM. A page that shows a thing - lamps, a motor's traces, a chip, a keypad - is a SCREEN: it stays dark
  whatever the app's theme, as an instrument's face does. That is what a page is unless it says otherwise. A page that
  is fields, lists and buttons - a memory watch, a table maker, a converter - is a FORM: call Bench.look("form") once and
  it has the app's own colours in every theme, light ones too (the variables are turned for it; so a form writes NO
  colour of its own as a number, only variables). What a form draws itself, on a canvas, it draws by Bench.theme.
- NOTHING JUMPS, NOTHING IS LEFT EMPTY. Make the two faces the same size where you can: one place under the thing that
  holds the setup controls in setup and the counts when live. Do not repeat what the window's title bar says (the
  add-on's name, "setup" / "live"). A line of text that can be long is ONE line (white-space: nowrap; overflow: hidden;
  text-overflow: ellipsis) with its whole text in its title; a list that can be long has a fixed height and scrolls.
  A box laid over a value to change it is as big as the value, and opens on the press (mousedown), not the click.
- With no window the app shows the view as a table and the actions as buttons - fine for a first test, not for the
  person.

THE EDITOR PART - an add-on that works with the editor, the project's files and the clipboard (v249)
It is like the model, but instead of the simulator calling it, the PERSON does: a button in its window (which a file
tab's right-click menu and the Add-ons window open). It is one function, run inside the same fence as the
model (no network, no page, no files of its own, no clock, no eval) - and IT NEVER TOUCHES THE EDITOR: it is GIVEN the
project and ANSWERS WHAT IT WANTS DONE; the app does it.
  editor: {
    commands: [{ name: "object", says: "Make the table as an object and add it to OBJ", menu: true },
               { name: "preview", says: "Work the table out and show it (changes nothing)" }],
    run(command, args, project, tools) { ... return { open, edit, copy, view, say }; }
  }
  commands      name: letters, digits, _ . says: one line, as the person reads it.
                HOW THE PERSON REACHES THEM: an add-on WITH A WINDOW has ONE entry - "NAME…" - in the right-click menu
                of every file tab, and Open in the Add-ons window (Edit menu, or the Tools list): both show its
                window, and the choosing is done THERE, with its buttons (Bench.run). So give it a window, with a
                button for each thing it does. Only an add-on with NO window has its commands themselves as menu
                entries and buttons - those marked menu: true (says is the entry's text).
  run is given  command (one of its names); args (from Bench.run or an AI; {} from a menu);
                project = { file     the file in front (or the tab that was right-clicked),
                            top      the top file,   chip: "p2" | "p1" (by the top file: .spin2 / .spin),
                            files    { "name.spin2": "its text as the editor has it now", ... } - every open tab,
                                     AND (v250) the files those name as OBJ / #include that are in no tab,
                                     where the app can find them (the added files, the chosen folder),
                            unopened [the names of those: in files, but in no tab. An edit to one opens it in a
                                     tab first; do it only when the job is about that file],
                            cursor   { file, line, ch } (from 0),   selection (the selected text, or ""),
                            range    { from: { line, ch }, to: { line, ch } } - where the selection is in the file
                                     in front, in order (the same place twice: nothing is selected, it is the
                                     cursor). To put text in place of the selection, or at the cursor, answer
                                     an edit of that file with the text between from and to replaced,
                            clipboard the clipboard's text - ONLY when args.clipboard is true (Bench.run("x",
                                     { clipboard: true })) AND a press began it; else null. Null too when the
                                     browser would not give it: then give the window a box to paste into,
                            settings its { addon } block's key=value with the defaults in (opened with no block:
                                     what its window has set), settings.text its block's own lines }
                tools   = (v250: all but addObj are new. They know a comment and a string from code - use them
                           instead of a search of your own. Lines count from 0.)
                          { addObj(text, name, file)     -> the text with   name : "file"   in its OBJ section (made
                                                            ahead of the first method if there is none; unchanged
                                                            if that object is there already)
                            code(text)                   -> { lines, bare }: the text's lines with every comment
                                                            blanked to spaces (columns stay); bare has the insides
                                                            of "strings" blanked too. Search these, change the text.
                            sections(text)               -> [{ kind: "CON" | "VAR" | "OBJ" | "PUB" | "PRI" | "DAT",
                                                               line, end (the line after it), name (a method's) }]
                            methods(text)                -> [{ name, pub, line, end, params: [], results: [],
                                                               locals: [], doc: "its comment lines" }]
                            objects(text)                -> [{ name, file, count, line }]
                            rename(text, from, to)       -> the text with the name changed wherever it is code: not
                                                            in a comment or a string, not after a dot (obj.name)
                            block(text, name, lines, o)  -> { text, again }: lines between the marker lines
                                                            ' {name}  and  ' {end name}  - put anew when the markers
                                                            are there (again: true), else at the end of the last
                                                            o.section ("DAT"; made if the file has none). o.note:
                                                            words after the first marker. THE WAY TO PUT MADE LINES
                                                            INTO A FILE so that the next run replaces them.
                            dataLines(values, o)         -> DAT lines of numbers: o.size "byte" | "word" | "long",
                                                            o.per a line (8), o.radix "hex" | "dec" | "bin",
                                                            o.label (on the first line), o.indent (2) }
  run answers   (any of these, or nothing)
                open: [{ name, text }]   a file it made: into a tab beside the person's (they are asked to save it).
                                         Two things a made file may add, for a tool whose whole purpose is that file (a
                                         compiler's output): top: true - it becomes the TOP FILE and comes to the front;
                                         quiet: true - the person is not asked to save it (it is in its tab, unsaved).
                                         A plain name ending .spin2 / .spin / .txt; pick .spin for project.chip "p1".
                edit: [{ file, text }]   a file of project.files as it should now read - THE WHOLE TEXT. The app makes
                                         it ONE edit of the editor (only what differs), so Ctrl+Z takes it back.
                                         Change as little as the job needs; keep the person's line ends and layout.
                copy: "text"             onto the clipboard (an example call, the made lines). On a press only.
                view: plain data         for its window: what Bench.run's promise answers as .view
                say:  "one line"         shown in the app's status line
- A PRESS DOES IT AT ONCE; ANYTHING ELSE IS ASKED ABOUT. A click in the add-on's window, a menu entry or a button in
  the Add-ons window is the person's press: open / edit / copy are done. When the window calls Bench.run by itself
  (in Bench.on, on a timer), view and say come back, but an open or edit is first asked of the person (Allow / Always
  allow NAME / No) and a copy is dropped. So: WORK THINGS OUT FREELY WITHOUT A PRESS (a preview command that answers
  only view), AND CHANGE THINGS ON A PRESS.
- NO STATE: run gets everything each time and remembers nothing. What must be kept is a setting (Bench.set, Bench.text)
  or is in the person's file - mark what you put into a file (a comment line ahead and after) so the next run finds
  and replaces it instead of adding it again.
- Both chips: Spin2 and Spin differ (PUB name() : r / PUB name : r, signx / ~>, debug). Write for project.chip.
- ENGAGED TWO WAYS. With no block: Tools, Add-ons, Open - its window on the file in front; its settings hold while the
  window does. With a block - { addon NAME  key=value ... } and its own lines - its settings travel with the program
  (Bench.set / Bench.text write them there), and it sits on the board like any add-on (doing nothing in a run).
- Its window gets data.project = { file, top, chip, files: [names] } and data.editor (its commands) with every update,
  and an update whenever the text or the tab in front changes: draw a preview there (Bench.run("preview")).
- The check uses each command once on a P2 and on a P1 program of a few lines, with no args: none may throw, and each
  must answer the shape above. test it yourself:  addon { action: "run", name, do: "object", args }  answers what the
  command WOULD do (nothing is changed); with apply: true it is done in the person's editor, as their press would.
- A WORKED ONE: the table_maker add-on (addon get table_maker, when the person has it): a formula's lookup table as
  an object, into DAT, or onto the clipboard, with a plot in its window.

ITS WINDOW USES THE APP - an add-on that works the Bench itself (v256)
Chip, 19 Dec 2026: add-ons get much of the app - run control, the debugger, the Terminal, Scope captures, the
breadboard, project files, the editor, add-on to add-on messages, pass / fail results, profiler numbers. So an add-on
can be a TEST RIG (start the program, read what it prints, check values, report what passed), a TUNING PANEL, a LOGGER
that writes a capture to a file, a BUILD HOOK, a DEBUGGING AID. It is one more part of an add-on, written plainly so
the app can read it without running the add-on, and shown to the person in the Add-ons window:
    // == USES ==
    uses: ['run', 'terminal', 'results'],
The names: run, board, debug, terminal, scope, breadboard, files, editor, messages, results, profile. State only what
the window calls; a call into a part not stated is refused with the line to add. An add-on that has uses and nothing
on the pins needs no { addon } block: the person opens it from the Add-ons window (Open), on whatever program is in
front. EVERY CALL ANSWERS A PROMISE and never throws: the answer, or { error: "why" } - a call that gets no answer in
its time (20 s; a compile, a start or a load longer) answers an error too. Await each one and look for error.
  run        Bench.chip.state()      { chip: 'p1' | 'p2', top, active, running, seconds, stopped: { why, cog, file, line } }
             Bench.chip.compile()    { ok, chip, bytes, errors: ['file:line: error: text'], missing }
             Bench.chip.start()      compiles the program in the editor and runs it on the Virtual chip; restart() the same
                                     from nothing; run() / pause(); stop(); step('into' | 'over' | 'out') or
                                     step({ clocks: N }) -> where it stopped. NOTHING IS ASKED OF THE PERSON.
             Bench.chip.load({ file: 'prog.bin' }) or ({ bytes, name })   runs A BINARY on the Virtual chip - not the
                                     editor's program: a file of the chosen folder (state 'files' too) or bytes the
                                     window has; a P1 image runs on the Virtual P1. -> { loaded, bytes, chip, started }.
                                     No source goes with it, so no lines to stop on. For a build hook: below.
  board      Bench.board.state()     the REAL board: its port, what runs. Bench.board.load({ to: 'ram' | 'flash' |
                                     'eeprom', debug }) compiles the editor's program and loads it - into RAM, or the
                                     board's own memory (flash on a P2, EEPROM on a P1) - NOT ASKED either: loading a
                                     Propeller is an ordinary thing. The person must have chosen the port (Port... in
                                     the Terminal) - only a person's click can. stop(); text({ from, new }) what it
                                     printed; type({ text }) to it.
  debug      Bench.debug.breakpoints([lines])   of the file in front, 1-based: replaces them ([] clears; no argument
                                     lists). Bench.debug.where() -> { running } or { stopped: { why, cog, file, line,
                                     pc, c, z }, calls: [{ file, line }] the stopped cog's calls, innermost first,
                                     cogs: [{ cog, file, line }] }. Bench.debug.values(['speed', 'tbl[3]']) reads VAR
                                     and DAT names as the memory part does (read only; writing takes memory: { }).
  terminal   Bench.terminal.read({ from })      { text, from, next, lines } what the program printed (DEBUG, the
                                     terminal's pin); give next back as from for only what is new.
             Bench.terminal.send('text\r')      typed to the program. Bench.terminal.baud() tells it, baud(9600) sets it.
  scope      Bench.scope.set({ channels: [0, 'vout'], time_div, volts_div, trigger: { channel, edge, level }, mode })
             Bench.scope.read({ points })       what it captured: { triggered, from, to, seconds, period, channels:
                                     [{ channel, what, min: [..], max: [..] }] } - each channel's lowest and highest
                                     volts at each of up to `points` places (1000; 4000 at most) across the window.
  breadboard Bench.breadboard.read() { nodes: { name: volts }, parts: [...] }. Bench.breadboard.set({ id, pos | pressed |
                                     on | light }) works a knob, a button, a switch, a light sensor.
  files      THE FOLDER THE PERSON CHOSE (File > Choose folder...) AND NOTHING OUTSIDE IT. Bench.files.list() ->
             { folder, files: [{ name, size, at }] }; read('name') -> { name, text, at } for a text file, { name,
             bytes } for another (read({ name, bytes: true }) always bytes); stat('name'); write({ name, text | bytes })
             -> { written, bytes, made }. A file open in the editor, and a .spin / .spin2 file that is there already,
             are NOT written over: source is changed by the editor part, on the person's press. 16 MB a file.
             Bench.files.watch(['prog.bin'], fn, ms) tells the window WHEN A FILE OF THE FOLDER CHANGES: fn({ name,
             at, size }) each time one is written anew (looked at every ms, 1000; { ms, first: true } also tells of
             each file as it is found). It answers a function that stops it. A BUILD HOOK is this and chip.load:
             the person's own compiler writes prog.bin into the folder, the window sees it and runs it.
  editor     Bench.editor.where() { file, top, line, ch, files, lines }; show({ file, line }) brings a line into view;
             note({ file, line, text, kind: 'note' | 'ok' | 'bad' }) puts words BESIDE a line (text '' takes it away) -
             the file's text is not changed; clear() takes this add-on's notes away. A note stays on its line number.
  profile    Bench.profile.on() / off() / read() -> { clocksCounted, lines: [{ file, line, clocks, pct }] }
  build      THE PERSON'S OWN BUILD COMMAND, RUN ON THEIR COMPUTER (v257). Bench.build() -> { code, output, seconds,
             command, folder }: the command's exit code (0: it worked) and everything it printed. The add-on GIVES NO
             COMMAND: the person gave one to the helper -  node bench-mcp.js link --dir FOLDER --build "COMMAND"  ,
             left running, with AI Access > This page ticked - and only that one is ever run, in FOLDER. Bench.build
             .state() -> { ready, command, folder, building } or { ready: false, why } (say `why` to the person: it
             is the line to type). One build at a time; it may take minutes. A REBUILD BUTTON is: build(), show
             output, and when code is 0  files.read / chip.load  the new file and  chip.restart() .
  results    Bench.result('the pin toggles', true | false, 'what was measured') - counted, in the status line, and
             listed for the person's AI; Bench.results() lists them. Report every check a test rig makes.
  messages   Bench.send('other_addon', data) -> { delivered: n } to the open window(s) of that add-on (its name on
             the board, or the add-on's own name); there Bench.onMessage(m => ...) gets { from, addon, data }.
             Receiving needs no uses.
  (none)     Bench.say('text', 'ok' | 'err') - a line in the app's status line, under the add-on's name.
WHAT AN ADD-ON NEVER GETS: the app's insides or its page, its windows, menus, look and Styles, the person's settings,
AI Access, the keyboard or the clipboard outside its own window, programs on the person's computer.
- Do things ON A PRESS in the window where they change something (a load, a write); say in the window what is going on.
- A TEST RIG in a few lines:
    const r = await Bench.chip.start(); if (r.error || !r.started) return show('did not start');
    await new Promise(f => setTimeout(f, 500));
    const t = await Bench.terminal.read(), v = await Bench.debug.values(['count']);
    await Bench.result('prints Ready', /Ready/.test(t.text), t.text.slice(0, 60));
    await Bench.result('count runs', v.items[0].values[0] > 0, 'count = ' + v.items[0].values[0]);

THE MEMORY PART - an add-on that reads and writes the running program's variables and memory (v255)
Chip, 17 Dec 2026: "new types of add-ons which work through the P1 debugger to peek and poke variables ... instead of
just talking to the simulator, they make debug requests to read and write variables"; "variable names as well as hard
locations"; "for some kind of General debugging add-on ... it would be necessary to be able to look anywhere and poke
anywhere". It is one more part of an add-on, like the editor part: a tuning panel with sliders for a control loop, a
live plot of a few variables, a dashboard, a table's editor, a memory viewer. It may also have pins and a model, or
nothing else at all.
- DECLARE IT, PLAINLY (the app reads it from the text without running the add-on, and shows the person its reach):
    memory: { }                  the program's VAR and DAT variables, BY NAME. Nothing else can be reached.
    memory: { anywhere: true }   hard locations too: any place in the chip's hub memory, read or written. The Add-ons
                                 window then says "reads and writes any memory". Ask for it only when the add-on needs
                                 it (a memory viewer, a buffer at a fixed place, an address the program publishes).
- THE WINDOW ASKS, THE APP DOES IT - the way the Values mode does, on WHATEVER RUNS THE PROGRAM:
    a Virtual P2 or P1    through the simulator (a Run)
    the real P1           through its debugger's kernel, WHILE THE PROGRAM RUNS (Debug; no stop is needed). All the
                          bytes of one read go in one request. Expect some ten reads a second, not thousands.
    the real P2           not yet (its debugger is to come): the answer says no program is running.
  When a real P1 is being debugged and a Virtual chip runs too, the real one is read. THE ADD-ON NEVER HOLDS THE
  DEBUGGER, and the model (edge, advance ...) cannot reach memory: only the window, through Bench.
- AN ITEM of a list is text or an object:
    "speed"             a VAR or DAT name of the TOP file: all of it (an array: its elements, 256 at most)
    "tbl[3]"            one element                  "tbl+8"    8 BYTES on from where tbl begins
    "driver.spin:n"     a name of another file of the program (its first instance)
    "$7F00"  or 32512   a hard location: one byte (needs anywhere: true)
    { name: "tbl", index: 3, count: 2 }      { name: "buf", offset: 8, size: 1, count: 16 }
    { addr: 0x7F00, size: 4, count: 8 }      size is 1, 2 or 4 (a name has its own; say one to read it another way)
  A NAME STAYS RIGHT WHEN THE PROGRAM IS COMPILED AGAIN; A HARD LOCATION DOES NOT. Prefer names, and name+offset.
  A method's LOCAL cannot be named (it lives only while its method runs), nor a cog's own register.
  LET THE PERSON SAY WHICH VARIABLES: take the names from the add-on's settings ({ addon pid_tuner U1 kp=Kp ki=Ki }
  gives data.settings.kp === "Kp") or its own lines (Bench.text), so the same add-on serves any program.
- Bench.read(list) answers a promise of
    { chip: "virtual p2" | "virtual p1" | "real p1", running: true | false,
      items: [ { name, addr, size, count, values: [ ... ] }  or  { error: "why" } ] }     one for each item, in order
  A long is as Spin has it (signed); a word and a byte as they are. { busy: true } when the debugger is in the
  middle of a step: ask again. { error, items: [] } with chip null when NO PROGRAM RUNS - show that, do not fail.
  256 items and 65,536 bytes at most in one read (v255; the P1's whole RAM is 32,768).
- Bench.write([{ name | addr | ..., value: 5 }, { name: "tbl", values: [1, 2, 3] }]) answers { chip, items: [
  { addr, size, count, written: true } or { error } ] }. More values than a NAMED variable holds are refused (say
  where - name+offset, a location - to write past it). A value is a number (or text: "-5", "$1F", "%1010").
  NO ADDRESS IS FENCED OFF with anywhere: true. A write into the real P1 debugger's own area goes out and is SAID:
  the item has debugger: true and a note, and the app's status line tells the person.
- Bench.watch(list, function (answer) { ... }, 250) reads every 250 ms (50 at the least) and hands each answer to
  the function; it answers a function that stops it. Change the list: stop it and watch again.
- THE WINDOW HAS ONE FACE HERE: with no pins there is nothing to set up. data.mode is "setup" whenever the add-on is
  not on a running simulator's board - the program may still be running on the real P1. Go by Bench.read's answer
  (chip, running), not by data.mode.
- A WORKED ONE: the memory add-on (addon get memory, when the person has it): a watch list of names and locations,
  a dump of 128 bytes, a click on a value to change it.
- THE MODEL REACHES THE MEMORY TOO (v255, the two VIRTUAL chips): with  memory: { anywhere: true }  the io that edge,
  advance and act are given has io.hub -
      io.hub.read(addr, size, count)    size 1, 2 or 4 (little-endian; a long signed); no count: one number, else a list
      io.hub.write(addr, size, value)   one number or a list; answers how many it wrote        io.hub.length
  the memory as it is at the chip's clock NOW, between two of its instructions (the model is called when the chip
  looks at its pins, so "now" may be a little after t). Hard locations only - the model has no names; let the window
  find a name's place (Bench.read answers addr) and hand it over with Bench.act. An address outside the memory throws,
  which stops the add-on with the reason. Such an add-on needs no window. The real P1 has no model: only a window
  reaches it there.

THE ADD-ON'S PARTS - big files that go with an add-on and are not in its text (v255)
An add-on's text is 400,000 characters at most. A window that needs more - a compiled program (JavaScript, a .wasm
module), a font, a table - names the files:    parts: ['blackbox.js', 'blackbox.wasm'],    (8 at most, plain file
names, 16 MB each; written plainly: the app reads the names from the text without running the add-on).
- THE PERSON GIVES THE FILES TO THE PAGE: dropped on it, or in the folder chosen in the Build panel (where OBJ files
  are looked for). The page KEEPS them for this add-on from then on (its own store, not the add-on library), so the
  next visit needs no folder; a file that is there again and newer is taken as it is now. You cannot put a part
  with the addon tool: tell the person which files to drop, and ship them beside NAME.addon.txt.
- IN THE WINDOW:  Bench.script('blackbox.js').then(function (r) { if (r.error) show(r.error); else start(); })
  runs it as a script of the page;  Bench.part('blackbox.wasm')  answers { name, bytes }, or { error: "... was not
  found: drop it on the page ..." } - SHOW THAT ERROR, it tells the person what to do.
- WEBASSEMBLY WORKS IN A WINDOW (v255):  WebAssembly.instantiate(part.bytes, imports)  - from bytes only: the page has
  no network, so no fetch, no instantiateStreaming, no importScripts, no Worker from a URL.

THE BLOCK - how a program puts an add-on on its pins (a comment to the compiler; near the top of the top file).
A BLOCK BRINGS ITS ADD-ON (v250): at Run, an add-on a block names that the person does not have is looked for as
NAME.addon.txt - in their folder (the added files, the chosen folder, beside the top file), then inside Add-ons.zip
there, then in its Add-ons folder - checked, and put among their add-ons; the running status line says where it came
from. So GIVE AN ADD-ON'S FILE THE ADD-ON'S OWN NAME (about.name + ".addon.txt"), and a demo program beside it (or beside
an Add-ons.zip or an Add-ons folder that holds it) runs with nothing to add by hand. One the person has is never
replaced from the disk. An add-on with an editor part is not loaded this way (adding one asks the person first).
ONE BLOCK AN ADD-ON. The word addon is the app's; the add-on's name follows it; all the rest is the add-on's:
  { addon 74HC595                          ' the add-on's name (about.name)
    SER=P8 SRCLK=P9 RCLK=P10 OE=P11        ' PIN=Pn, on as many lines as you like
    Q0..Q7=P16..P23  start=$3C             ' a run of pins (Q0..Q7=P16 is the same: the first, the rest counted up); key=value that is not a pin: a setting
  }
  { addon keypad4x4  ROW0..ROW3=P0..P3 COL0..COL3=P4..P7 }        ' a short one may be on one line
  { addon NCV7724B  CSB=P8 SCLK=P9 SI=P10 SO=P11 EN=P12  OUT1..OUT8=m1..m8 }      ' its NODES on breadboard nodes, by name (OUT1..OUT8=m1 is the same)
- On the board an add-on is called by its add-on's name (its window's title; the name you give addon read / act).
  TWO OF THE SAME ADD-ON: give each after the first a name of its own, after the add-on's -  { addon 74HC595 U2 ... }
- A LINE THAT IS NOT ALL KEY=VALUE IS THE ADD-ON'S OWN TEXT - for what does not fit a key and a value (a display's
  font, an LED string's shape, a pattern). make(settings) gets those lines as settings.text, one a line, comments off.
  Say in about.describes what such lines mean, and give `text` a place in settings (default "").
- A pin left out is not connected. A block takes effect at the next Run (and in test_program, which reads the blocks
  from the program's text). Bench.set writes into the add-on's own block.

THE addon TOOL
  { action: "guide" }                          this recipe
  { action: "put", source }                    check an add-on's text and keep it (name: to keep it under another name)
  { action: "check", source }                  check only
  { action: "list" }                           the person's add-ons, and what is on the visible board
  { action: "get", name }                      an add-on's text (to change it: get, edit, put)
  { action: "remove", name }
  { action: "read", name?, on? }               the add-ons now: view, drives, signals, calls, error.  on: "board" (the
                                               person's visible simulator; the default with a page) or "test" (the last
                                               test_program run)
  { action: "act", name, do, args, on? }       one of its actions (as a click in its window does)
  { action: "run", name, do, args, apply?, files?, file? }   one command of its editor part: what it would do; apply: true does it
  { action: "window", name? }                  bring its window to the front on the person's screen

A WORKED EXAMPLE - a 74HC595, with its window. Read it as the pattern, not as text to copy.
----- 74HC595.addon.txt (an add-on is one text file of JavaScript, named NAME.addon.txt) -----
@@EXAMPLE@@
----- a program that uses it (test_program: expect what the program READ BACK) -----
{ addon 74HC595
  SER=P8 SRCLK=P9 RCLK=P10 OE=P11 QHS=P12
  Q0..Q7=P16..P23
}
CON _clkfreq = 20_000_000
  SER = 8
  SRCLK = 9
  RCLK = 10
  OE = 11
PUB go() | i, v
  pinl(SER addpins 3)
  v := $A5
  repeat i from 7 to 0
    pinw(SER, (v >> i) & 1)
    pinh(SRCLK)
    pinl(SRCLK)
  pinh(RCLK)
  pinl(RCLK)
  waitms(1)
  debug(uhex_byte(pinr(16 addpins 7)))        ' reads $A5 back from the add-on's outputs
  repeat

BEFORE YOU SAY IT IS DONE: put answered ok; a test_program run in which the PROGRAM saw the add-on behave (a value
read back, an acknowledge, a level) with addons[..].error absent; the window looked at (addon window; ask the person
what they see, or what they would change - looks are theirs to judge).
