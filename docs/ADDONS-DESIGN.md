# User-made virtual peripherals ("add-ons") - a first design, for Chip to correct

6 Dec 2026. Nothing here is built. It is written from Chip's words of 6 Dec, 03:36 - 04:03 (in HANDOFF.md, "A FUTURE
IDEA OF CHIP'S") and from a first reading of the simulator's code. Where a line says CHECKED it was read in the source;
where it says ASSUMED it was not.

**v239 (7 Dec 2026): THE TWO BUILT-IN DEVICES THIS DESIGN STARTED FROM ARE GONE.** src/plant.js and src/leds.js, the
simulators' `setMotor` / `setLeds`, `board.motor` / `board.leds` and live_p2's `motor` / `leds` are out of the app
(Chip: "I want everything to be an ADDON"). They live on as tests/addons/motor.addon.txt and leds.addon.txt, held to
the numbers the built-in ones gave (tests/addons/frozen.json). Where the text below names those files or calls, read
it as the history of how the interface was found.

## The aim, in Chip's words

"Can we make a system where these [Smart LEDs, Motors] can be designed by users and then included into the app at run
time? They would need to be performative and probably have some AI instructions on how to use them and what kind of
data they require from the simulator." - "It should be able to do anything that the customer could imagine." - "I want
to build a virtual add-on that is a NCV7724B": the AI finds the data sheet, decides, makes a prototype, the user hones
it through the AI; its outputs "available to the virtual breadboard and the scope"; the AI picks a picture for it. A
P-FET "by part number". A sub-circuit of several parts, with "its own SPICE solver, if necessary, that may or may not
connect to the breadboard". A checkbox for "more precise SPICE-type solving".

## What the app has already (CHECKED)

1. **A device mechanism in the Virtual P2** (src/p2sim.js, `devNew` / `devSet` / `devRun` / `devEdges` / `devOut` /
   `devNextEv` / `devCap`). The flash, the SD card, the PSRAMs, the motor, the AS5600 and the LED strings are all
   devices of it. A device names the pins it WATCHES; it is not called every clock. It is RUN TO A CLOCK when somebody
   needs its state (a pin read that it may drive, a window, an AI's question), and is then given its watched pins'
   changes since it last ran, in time order, batched (`devEdges`: a PWM at 25 kHz on three pins is 150,000 changes a
   second - finding them one by one cost ten times the whole simulation). It drives pins back with `devOut`, open drain
   or push-pull. This is the performance model the add-ons need, and it exists.
2. **Two such devices written as plain modules**: src/plant.js (297 lines: driver + motor + sensor, its own physics in
   steps of 2 us or less, "plain data" so it can be copied) and src/leds.js (318 lines). Each is a class with
   `edge(seconds, level)` / `set(seconds, bits)`, `advance(seconds)` / `at(seconds)` and a `view()` / `state()` for the
   window. They know nothing of the simulator: p2sim.js's `moRun` / `ldRun` (some 20 lines each) feed them.
3. **The same two modules run on the Virtual P1** (src/p1sim.js `setMotor` / `setLeds`): one model, two simulators.
   The P1 side has NO general device mechanism (no `devNew`): each is wired in by hand.
4. **A SPICE-style solver on the breadboard** (src/bbparts.js, used by p2sim.js `bbStep` and src/p1circuit.js): Newton's
   method, Shockley diodes with series resistance, Gummel-Poon transistors with the 2N3904 / 2N3906 numbers and their
   charges. Left out by its own header: Early effect, RB / RC / RE, breakdown, temperature. NO MOSFET. Parts by kind:
   r, c, l, d, led, npn, pnp, pot, button, switch, ldr, wire. Diodes already come BY PART NUMBER (1N4148, 1N4001,
   1N5817) as three numbers each: `{ is, n, rs }`.
5. **A program carries its board** in a block at its top: `{ breadboard ... }`, `{ leds ... }`, `{ scope ... }`.
6. **An AI works in the page** (AI Access, v238): reads and changes the program, runs it privately (test_program, with
   a board: `board.motor`, `board.leds`), reads the visible chip (live_p2 `motor`, `leds`), draws a window
   (show_display). Private runs and the helper run the SAME simulator code with no page (tools/bench-headless.js).
7. **Copies of the chip**: a Step looks ahead on a copy, and the P1's strips run on copies. A device's state must be
   copyable ("A Plant is plain data"; the flash shares its pages and copies one before writing: `cowClone`).

## The four kinds of add-on (agreed in talk, 6 Dec)

Each add-on SAYS which it is, so the app and an AI know what it can connect to.

| Kind | What it is | Code? | Solved by |
|---|---|---|---|
| 1. Part | a named set of numbers for an equation the solver has (a diode, a transistor, a FET by part number) | no | the breadboard's solver |
| 2. Device | a thing on the chip's pins with its own behaviour and physics (an NCV7724B, a motor, a display) | yes | itself, run to a clock |
| 3. Sub-circuit | several parts wired together, with named terminals (SPICE's .subckt) | no | a private copy of the solver, or merged into the breadboard |
| 4. Device with terminals | kind 2 whose outputs are also circuit nodes | yes | itself + the solver |

Order to build: 1, then 2 (after the motor and the LEDs are rebuilt on its interface), then 3, then 4.

## Kind 1 - parts by number: BUILT (v239-pre3, 6 Dec 2026)

**A part is ONE LINE of its data sheet's figures.** Not a JSON file, as the first draft had it: a line can sit in the
program's own `{ breadboard }` block, so the part travels with the program that uses it (Chip: "maybe through block
comments and unique names"), a person can read it against the sheet, and an AI can write it.

    { breadboard
      part AO3400A nmos vth=1.05 rds=0.018@10 rds=0.019@4.5 rds=0.024@2.5 gfs=33@5.7 ciss=630p coss=75p crss=50p vsd=0.7@1   ' Alpha & Omega AO3400A, typical
      nmos  load P8 GND AO3400A        ' drain, gate, source
      r     3V3 load 33
    }

- KINDS: `nmos`, `pmos`, `npn`, `pnp`, `d` - the equations the solver has. A line that uses a part names it as its last
  word (`npn c b GND BC547B`), as `type=`, or as its keyword (`ao3400a load P8 GND`).
- THE MOSFET (src/bbparts.js, header): the square law (SPICE level 1) behind a drain resistance, three fixed
  capacitances, the body diode. `fetFrom` makes the model from the sheet's figures: the threshold; RDS(on) at each gate
  voltage the sheet gives (two or more: a least-squares line RDS = RD + 1 / (K (vgs - VTO)); one with gfs: K from gfs, RD
  the rest; one alone: all of it the channel's, and the part SAYS it assumed that); Ciss / Coss / Crss; the diode's
  forward voltage. Left out: conduction below the threshold, the capacitances' change with voltage, the gate's own
  resistance, breakdown, temperature.
- DIODES from two forward voltages (a third gives the series resistance) or `is= n= rs=`; TRANSISTORS from `hfe=`,
  `vbe=V@A`, `cobo=`, `cibo=`, `ft=` or the SPICE model's own names.
- THE APP'S OWN PARTS ARE SUCH LINES (`BBParts.LIBRARY`): 2N7000, BS170, BS250, IRLZ44N, AO3400A, AO3401A, each with the
  sheet it is from in its comment (and what is a maximum, what a second maker's). So the built-in parts prove the
  road an AI's part takes.
- BOTH CHIPS: one parser, the P2's solver (src/p2sim.js) and the P1's (src/p1circuit.js) build the same devices.
- AN AI'S SIDE: the tool `part_check { line }` works a line out and answers the model, each RDS(on) beside what the
  model makes of it, what was assumed, and the part's resistance and current limit with 3.3 V on its gate ("A 3.3 V PIN
  CANNOT SWITCH THIS PART ON" for a 3 V threshold); nothing is changed. "PARTS BY NUMBER" in its instructions says how
  to read the figures off a sheet. It then puts the line into the block with propose_edits (marked, Keep / Undo).
- THE WINDOW: a MOSFET's symbol, its state in words (on / limiting / body diode / off) and colour; its properties offer
  the parts of its kind, the app's and the block's own; "Add part" has an N-channel and a P-channel switch.
- CHECKED: tests/fet-checks.js (8): the lines, the fitting and its refusals, EVERY RDS(on) of the six parts read back
  in a circuit against the sheet (worst 12.5 %: the IRLZ44N, whose three MAXIMUM figures do not lie on one curve),
  seven circuits on both solvers, a transistor and a diode by number, switching through a gate resistor, the window.

NOT BUILT, OF KIND 1:
- A LIBRARY THE PERSON KEEPS (parts they or their AI made, offered in every program): today a part lives in the program
  that uses it, or in the app. The "Add-ons" item in the Tools bar (Chip's answer to question 3) is where it will show.
- A part FILE to pass around. The line is the file's content; a `.part` text file of such lines, dropped on the app or
  given to an AI, is the natural form. Not decided.
- MORE KINDS OF THE SAME SORT (data only, an equation the solver gets once): a JFET, an IGBT, a Zener (the diode has no
  breakdown), an op-amp and a comparator as behavioural blocks, an optocoupler. Each needs its equation first.
- THE "MORE PRECISE" CHECKBOX: a fuller MOSFET equation (the capacitances by voltage, sub-threshold) for the same lines
  plus the figures it needs (the gate charge curve). The line format takes new keys without breaking old lines.

## Kind 2 - devices (code)

**v239-pre5 (6 Dec 2026, evening): AN AI MAKES ONE ON REQUEST, END TO END, ON THE VIRTUAL P2.** Chip, 16:21: "can you
go through the process of readying things, such that I can talk to the AI and have it cook up a custom add-on on my
request? This is kind of the end-point I've been envisioning, for now." and 16:22: "I think you just need to offer a
recipe to an AI, which, if it follows, it will be able to build its own custom window interface and interact with the
simulators." BUILT AS THAT: THE RECIPE (docs/ADDON-RECIPE.md -> src/addon-guide.js, given by addon { action: "guide" }
and kb_read guides/addons.md) AND THREE SOCKETS -
- THE MODEL: an add-on is ONE TEXT that calls addon({ about, pins, settings, make, edge, advance, wake, view, signals,
  actions, act, window }). src/addons.js makes the object inside THE FENCE (the thread's doors named and undefined,
  `import` refused, and in a simulator's thread no function leads to the Function constructor), checks it without a
  chip (VAddons.check), and reads the { addons } block. P2 setAddons takes { text }; an add-on that throws is taken off
  its pins (aoFail) and its error kept; edge() has a fifth argument `more` (pins changing at one clock); pull: "up".
- THE WINDOW: the add-on's own page (its `window` text), in a sandboxed frame with a Content-Security-Policy that
  fetches nothing; Bench.on(fn) gives it the live data, Bench.act(action, args) calls the model's act() in the
  simulator (recorded for Share run), Bench.size(w, h). src/addonwin.js. With no window: a plain table and buttons.
- THE WAY IN: the addon tool (guide, put, check, list, get, remove, read, act, window - src/bench-core.js t_addon),
  the person's library (the browser's storage; with no page the folder's NAME.addon.txt files), the { addons } block
  (`U1 74HC595 SER=P8 ... Q0..Q7=P16 start=$0F`), test_program running the block, Tools bar > Add-ons….
PROVEN BY two add-ons written to the recipe: tests/addons/74HC595.addon.txt (the recipe's own example) and
keypad4x4.addon.txt (a key HELD in its window is read by the running program). tests/addon-checks.js: 12.
**DECIDED BY CHIP, 16:19: NO NETWORK-FED ADD-ONS** - "The live data could be set by a user establishing some data
pattern or live-clicking a control in the add-on. Let's not worry about network-fed stimulus, since that seems
complicated." So the live-data question below is CLOSED: no network is the whole protection, as his answer 2 had it.
**v239-pre6: ONE WINDOW, TWO FACES** (Chip, 17:19 / 17:29 "Sounds perfect.") - with no run the window is in SETUP (mode
"setup", the block's settings with the defaults in, the view at power-on, from a private thread); Bench.set(name, value)
writes the setting into the add-on's line of the block (the editor: undoable), holding from the next Run; at Run the
same window is LIVE. ASKED BY CHIP AND NOT BUILT: Bench.ask (a window asks the person's AI: queued, or on call) and
add-ons as HTML files that show themselves when double-clicked (HANDOFF.md has what he was told).
STILL NOT: the Virtual P1; an input another device or the breadboard drives; output delays; the solver side (kinds 3,
4); an add-on's text edited by the person in a tab and put
back; the motor on the interface (its before-numbers are recorded, nothing changed); a thread of their own for
add-ons (a model that loops for ever hangs the simulator's thread; the fence is a fence, not a second thread).

**THE PIN SIDE IS BUILT IN THE VIRTUAL P2 (v239-pre4, 6 Dec 2026)** - src/p2sim.js `aoNew` / `setAddons` / `aoRun` /
`addonsNow` / `addonAct`, a device of kind 'ao'. As built the functions take the state first and answer what they
drive: `edge(state, t, pin, level) -> [{ pin, level: 0 | 1 | null }]`, `advance(state, t)` the same, `wake(state) -> t`,
`act(state, action, args) -> { ..., drive: [...] }`; pins are `{ name, dir: 'in' | 'out' | 'io', drive: 'open-drain',
idle }`. PROVEN BY: the LED strings running on it (their checks unchanged, their speed the same), a 74HC595 and a
self-waking one-shot (tests/addon-checks.js). NOT YET: the motor on it, the P1, a way onto the board from a program,
the wall, the window, the AI's tools, and all of the solver side. The sketch below is the first draft, kept for what is
still to come (`draw`, `ai`, `test`, `settings`).

THE INTERFACE IS WHAT plant.js AND leds.js ALREADY ARE, written down:

```
addon = {
  about:   { addon: 1, kind: 'device', name, version, describes, from },
  pins:    [{ name: 'CSB', dir: 'in' }, { name: 'SO', dir: 'out', drive: 'push-pull' | 'open-drain', pull: 'up' | 'down' | null }, ...],
  settings:[{ name, type, default, min, max, unit, says }],          // what the person may set (a motor's pole pairs)
  make(settings) -> state                                             // PLAIN DATA: numbers, arrays, typed arrays
  edge(state, t, pin, level) -> [{ pin, level }] | nothing            // a watched pin changed at t seconds
  advance(state, t)                                                   // physics on to t (may be asked for any t >= the last)
  wake(state) -> t | null                                             // when it wants to be run next with no edge (a timeout)
  view(state) -> plain data for its window                            // read at screen rate, never in the chip's path
  signals(state) -> [{ name, unit, value }]                           // what the Scope and an AI may read (OUT1's volts)
  ai: { says, readings: [...], actions: [{ name, args, says }] }      // what an AI is told and may do
  act(state, action, args)                                            // an AI's (or its window's) action
  draw: an HTML page for its window, given view() as data             // sandboxed, as show_display's frame is
  test: [{ program, clocks, expect }]                                 // its own checks, run by test_addon
}
```

- State is plain data so it is copied with the chip and so it can cross to a worker. No closures, no DOM.
- The model has no page: private runs and the helper load it too. Only `draw` is for the page.
- On the P2 it becomes a `devNew` device with `watch` = its input pins; `edge` is fed from `devEdges`. On the P1 a
  small device layer is written once (today each device is wired by hand) so both simulators give add-ons the same
  calls. THIS P1 LAYER IS NEW WORK.
- FIRST PROOF: the motor and the LED strings re-expressed in exactly this interface, at their present speed, passing
  plant-checks and leds-checks unchanged. If they do not fit, the interface is wrong.

## Kinds 3 and 4 - sub-circuits and terminals

**v241-pre1 (7 Dec 2026): KIND 3 IS BEGUN, IN THE BREADBOARD BLOCK.** `sub NAME node node ...` to `end` holds part
lines; a line `U1: NAME P3 m1 vmot` uses it. P2.parseBreadboard (the one parser both chips, the window and an AI's
private runs read the block through) expands each use into ordinary parts - `U1.R1` on `U1.g` - so the solvers did
not change: it is "merged into the breadboard's matrix", always. A sub may use another. NOT YET: a sub-circuit as a
file of its own (NAME.addon.txt, used as { addon NAME U1 in=P3 ... }); values handed to a use (r=...); one box a use
in the window that opens to show its inside. The text below is the first draft, kept as history.

- A sub-circuit file is a `{ breadboard }` block with named terminals. Alone it is solved by a private instance of
  the solver over its own few nodes (cheap); with a terminal joined to a breadboard node its parts are merged into the
  breadboard's matrix and solved with it. An isolated one cannot see what else hangs on the same pin: said to the user.
- Kind 4: a device declares some pins as terminals with a sub-circuit behind them (the NCV7724B's output stage as two
  FETs and their diodes). "Precise" on = the sub-circuit; off = the behavioural level. THE HAND-OFF BETWEEN THE
  CLOCK-EXACT CHIP AND THE SOLVER'S OWN STEPS is the hard part; the breadboard does it today for the chip's pins
  (ASSUMED the same way will serve: `bbStep` has not been read in full).
- The motor today is NOT on breadboard nodes. Making it so is kind 4 for the motor - later, and optional.

## Where add-ons live, and how they get in

- With the project: files beside the program (`ncv7724b.addon.json` + its model in the same file as text), named in a
  block at the program's top: `{ addons   ncv7724b CSB=P10 SCLK=P11 SI=P12 SO=P13 EN=P14 }`. The program carries its
  board, as with `{ leds }`.
- The Board menu of the VIRTUAL frame lists them (add, remove, settings); each gets a button in the Tools bar's ON THE
  BOARD group that opens its window.
- A library the person keeps (browser storage, and a folder); sharing a file is sharing an add-on.

## Other people's code (kinds 2 and 4)

A model is code. It must not reach the serial port, the files, the network or the page.
- It already runs in the simulator's WORKER (no DOM, no serial). To OPEN: a worker can still fetch. Options: (a) run
  add-on models in a second, locked-down realm inside the worker (a function built from the text with the globals
  shadowed - a fence, not a wall); (b) a worker of their own created with a Content-Security-Policy that forbids
  network, talking to the simulator by messages - a wall, but every edge crosses a thread: too slow for PWM unless
  edges go in batches, which `devEdges` already makes them. (b) WITH BATCHES IS THE CANDIDATE; to be measured.
- `draw` runs in a sandboxed frame with scripts only, as show_display's does today.
- The app says, on adding one that is code: who made it (the file's own word), and that it is code.

## What an AI is told, and the tools

- A page in the app's own guide, `guides/addons.md`: this interface, the four kinds, a worked device (a 74HC595) and a
  worked part, the rules (plain-data state, no clock-by-clock work, say what was left out, write the tests first).
- Tools (ONE set, whatever add-ons exist - no new helper per add-on):
  `addon_list`, `addon_put { file }` (adds or replaces one in the person's project - marked and undoable like
  propose_edits), `test_addon { name }` (runs its own tests on a private simulator), `addon { name, action, args }`
  (its declared actions and readings). bench_state lists what is on the board with each one's `ai.says`.
- THIS NEEDS THE PARKED AI-TOOLS PASS FIRST: today the catalog lives in the installed helper, so a new tool reaches no
  AI until a new helper is installed. The page should give its catalog to the helper when it connects.

## The interface is a promise

`addon: 1` in every file. The app keeps running version 1 files when version 2 comes. Nothing is published as "the
add-on interface" until the motor, the LEDs and two AI-written devices have run on it.

## Decided by Chip, 6 Dec 2026, 09:41

- "The first MOSFET model should be one that AI can fill from a datasheet." = question 5: the SIMPLE equation
  (level-1 style: threshold, transconductance, on-resistance, the capacitances, the body diode), its numbers all things
  a data sheet states.
- "The P1 needs devices, just like the P2 does." = question 4: the P1 gets the device layer from the start; kind 2
  does not begin on the P2 alone.

## Decided by Chip, 6 Dec 2026, 09:49 (questions 1, 2 and 3)

- Question 1, which kind of device first: "You can decide 1 of 3. Both are needed. Physical things are the really
  unique ones, while chips are maybe the starting points." DECIDED (Claude): CHIPS ON A BUS FIRST - they prove the
  interface with the least physics (a 74HC595, an I2C sensor, the NCV7724B's SPI side) - THEN PHYSICAL THINGS, which are
  what no other tool has; the motor and the LEDs rebuilt on the interface come between the two.
- Question 2: "A shared add-on can run without clicking." So no prompt. THIS MAKES THE WALL AROUND AN ADD-ON'S CODE
  THE WHOLE PROTECTION (no network, no serial port, no files, no page): it must be a real wall before sharing is
  offered. If it cannot be made one, say so to Chip again.
- How they are kept and chosen: "Not sure how they will be arranged/stored/selected, maybe through block comments and
  unique names." = a `{ addons }` block in the program naming each add-on (as `{ leds }` does); a name must be unique.
  CHANGED, v239-pre13 (Chip, 6 Dec 2026: "all addons should have an '{ addon name_of_addon }' sort of instantiation ...
  I want to make addons very generic and not load up the name namespace"; and of old names: "Let's just move them to
  {addon leds/motor/etc}. Nobody will care."): ONE BLOCK AN ADD-ON - `{ addon NAME [its own name]  PIN=Pn setting=value }`,
  lines that are not KEY=VALUE being the add-on's own text (settings.text). `{ addons }` is read no more; `{ leds }` and
  the motor are to become `{ addon leds }` / `{ addon motor }` when they are add-ons (src/addons.js findBlocks).
  OPEN: what makes a name unique between two makers (the maker's name in it? a version?).
- Question 3: "I think the Tools window should have an item called maybe 'Add-ons' that opens a list of available
  add-ons. That would keep the management simpler for what is always there." = ONE item, Add-ons, in the Tools bar; it
  opens the list (add, remove, settings, each one's window). The built-in tools stay as they are.
- "If you have a compelling reason to do anything different, just say so."

## The questions as they were asked (all five are answered above)

1. Which kind do users want first: chips on a bus (displays, sensors, expanders) or physical things (motors, heaters)?
2. May a shared add-on that is code run at all without a click from the person saying so?
3. Does an add-on's window sit in the Tools bar like the built-in ones, or apart, marked as an add-on?
4. Is the P1 worth the extra device layer at the start, or does kind 2 begin on the P2 only?
5. The MOSFET equation: a simple level-1 that an AI can fill from any data sheet, or a fuller one that needs the
   maker's model?


TERMINALS - AN ADD-ON'S PINS THAT CARRY VOLTS (a DESIGN, 6 Dec 2026, 20:45; NOTHING OF IT IS BUILT; for Chip to correct)
Chip, of the NCV7724B's OUT1..OUT8=P16: "those are 24V signals. They need to be available to the breadboard and scope,
but cannot be connected to pins. How is this difference handled?" (it was not); "So we need breadboard/scope terminal
names, not just P0..P63 names. We still need to integrate these signals into the solver"; "Let's add the P1 logic layer,
then the nodes."
WHAT WAS READ. Both breadboard solvers (the P2's: src/p2sim.js bbBuild / bbStep; the P1's: src/p1circuit.js build / step)
are nodal: the unknowns are the nets' voltages, GND and 3V3 fixed, every net of the { breadboard } block's parts found by
its NAME. Both already have a part that is "a voltage behind a resistance between two nets" - gen (a DC supply to 400 V,
r its output resistance) - put in as a conductance 1/r and a current v/r, with its value looked at again every step
(c.sig: a change is a jump). A chip pin's own drive goes in the same way (c.pg / c.pv). Both put clamp diodes from each
pad to 3V3 and GND, so a node at 24 V reaching a chip pin through a resistor is clamped as on the real chip. The Scope
takes a net's name as a channel. The P2's circuit keeps its steps and can be taken back to a clock (bbSync); the P1's is
stepped by its thread (circSolve) and set at a clock as a part is (P1Circuit.setPart).
THE DESIGN.
1. THE ADD-ON SAYS WHICH PINS ARE TERMINALS:  pins: [{ name: "OUT1", terminal: true }, { name: "CSB", dir: "in" }].
   A logic pin is as now (a chip pin, 0 / 1 / let go). A terminal has volts and amps and never a P number.
2. THE BLOCK NAMES A NET FOR IT, in the same KEY=VALUE:  OUT1=m1a OUT2=m1b   - the names a { breadboard } block uses (a
   net is made by being named; GND and 3V3 may be named too). WHICH KEYS ARE PINS is the add-on's to say: the block's
   reader keeps KEY=VALUE as written and the simulator, which has the add-on's pins, sorts them - a pin's name is a
   connection, anything else a setting. OUT1=P16 for a terminal is REFUSED ("OUT1 carries volts: name a breadboard
   net for it, not a chip pin"); CSB=m1a for a logic pin is refused too, for now.
   (v242, Chip 7 Dec 2026 "Yep, we need that to work": BOTH REFUSALS ARE GONE - any pin on a chip pin or a node.
   OUT1=P16: the terminal's source is on the net P16, which the solver always had. CSB=m1a: the simulators keep the
   logic pin as one of the add-on's nodes and translate - in: the node's volts after each solver step against 1.85 /
   1.45 V (hysteresis), a change is an edge at that step's clock; out: 0 / 3.3 V behind 25 ohm, open-drain lets go, a
   pull-up is 10 k to 3.3 V. The add-on's code is untouched. P2: bbLogic / bbLogicAt, aoApply; such an add-on goes
   with the solver's steps instead of being run ahead of them. P1: aoLogicScan at the end of the thread's circSolve.)
3. WHAT IT PUTS ON A TERMINAL, in what its functions already answer:  [{ pin: "OUT1", volts: 24, ohms: 0.8 }]  - that
   voltage behind that resistance, to ground;  { pin: "OUT1", volts: null }  lets go. In the solver: one more of what a
   gen is, its value the add-on's (in c.sig, so a change is a jump and the step is cut fine after it).
4. WHAT IT IS TOLD: when it is called anyway (edge, advance, act, view) it is given its terminals as they are then -
   advance(state, t, io),  io = { OUT1: { volts, amps } }  (amps: out of the add-on into the net). It is NOT called
   every solver step. One that must look again soon (25 us after switching on, for an overcurrent) asks by wake(), as
   now. One whose terminal must follow its own physics continuously (a motor's back-EMF) would have to ask for a wake
   every few microseconds - slow: THE MOTOR KEEPS ITS PHYSICS INSIDE, logic pins in, as planned.
5. TIME. P2: an add-on with terminals is brought up to date before the circuit is advanced past it; at each of its calls
   the circuit is taken to that clock (bbSync), its nets read, the add-on called, its new values set from that clock.
   P1: at the clock of the call the thread solves, reads, calls, sets, solves again (as a part's change does).
6. THE BREADBOARD AND THE SCOPE: nothing new to see a terminal's net - it is a net. The Breadboard window should draw
   each add-on's terminals as a labelled stub on its net (so a net with no part on it is not invisible). A circuit is
   built when a program has terminals even with no { breadboard } block.
7. THE NCV7724B THEN: OUT1..OUT8 terminals; its loads= and ohms= settings GO - the loads are parts on the breadboard, and
   the currents it shuts down on are the solver's. vs= stays a setting at first (a VS terminal fed by a gen is a later
   step, with brown-out from the circuit).
CHIP'S WORD ON IT (20:44) AND WHAT WAS BUILT - v239-pre15: "Let's use 'node', not 'terminal'. Could we use
OUT1..OUT8=m1..m8 ? To say OUT1..OUT8=m1 looks like OUT1..OUT8 are all shorted to m1. Logic pins should be allowed to be
used as nodes, too, because they have instantaneous and clocked output modes through internal resistors (that can be done
later, if you'd rather). Later on the nodes serving as current sources." SO: the word is NODE (pins: { name, node: true });
a run has both its ends (OUT1..OUT8=m1..m8, and Q0..Q7=P16..P23 for chip pins; Q0..Q7=P16 still read); BUILT AS DESIGNED
above in both solvers (src/addons.js connect / pinList / kvInto; src/p2sim.js aoNodeSet / aoNodeAt / aoIo, the 'aon' part
in bbRebuild / bbBuild / bbStep / bbNext, the hook at bbAdvance's head; src/p1sim.js _aoNode / _aoIo with the thread's
aoNodeSet / aoNodeGet; src/p1circuit.js terms / setNode / nodeV), with the P2's node values kept as a log by clock so a
rewind and a copy of the chip step the circuit again exactly. NOT BUILT: a logic pin on a node; a node as a current
source; the Breadboard window's stub for a node (6); a VS node.
(the points as they were put to him:) (a) the word - terminal? node? (b) OUT1..OUT8=m1 as a run of nets m1, m2 ...? (not proposed: say each)
(c) should a logic pin be allowed on a net (through a level shifter) at once, or later? (d) current sources ({ amps })
later, or with it?

## STATUS AND NOTES (v242-pre8) - the add-on's internal state, named and followed

Chip, 8 Dec 2026: "Add-ons need to carry internal state variables, so that the AI writing code for the P1/P2 can know
whether the attached add-on is in the state it should be in, long before some eventual progress would be indicated
over an I/O pin response from the add-on." Not required of an add-on ("I don't think we need to make them a
requirement, but any new add-on is going to have them"): one without status works as before and check() says so in
a warning.

- THE ADD-ON: status: { NAME: { is, values | unit, get(state) } } (get left out: the state's field NAME), and
  { note: "text" } entries among what edge / advance / act's drive answer. A function called status is the add-on's own
  helper, not a declaration (the NCV7724B had one before v242; it is word() now).
- src/addons.js: statusBad (shape), statusDecl, statusNow, the Log (entries [t, name, to, from] / [t, null, note];
  base = the variables before the first entry kept; LOG_CAP 20,000, the older half folded into base; ckClone shares
  the entries with a copy of the chip), statusStart(d), track(d, t, outs) - called by
  both simulators' aoApply / _aoApply, the one place every call into an add-on comes back through - statusAt(d, t),
  history(d, from, to, max), statusFace(d) (what addonsNow adds: status, statusIs, notes (the newest 5), history
  counts). The same note straight after itself is logged once.
- The simulators: P2 aoNew / aoApply / addonsNow / addonStatus (src/p2sim.js); P1 setAddons / _aoApply / addonsNow /
  addonStatus, and clone() honours ckClone (src/p1sim.js). Times in the log are seconds.
- The AI: test_program's addons has status / notes / history; ai-query what 'addon' (name; at | at_s; from | from_s;
  to | to_s; max) in both threads -> inspect_run what 'addon'; expect { addon, status, is | equals | min | max, at |
  at_s }, { addon, status, reaches, by | by_s }, { addon, notes: N }, { addon, note: 'text' } (src/bench-core.js
  _expect); addon use lists the declared variables; the instructions' ADD-ON STATUS (src/assistant.js).
- The person: the plain window has a status table and the notes; under an add-on's own window the app shows the
  status and the newest note (.ao-st, src/addonwin.js); a window's data has status, statusIs, notes, history.
- The add-ons with code that come with the app have status and notes: 74HC595 (register, outputs, enabled, since),
  keypad4x4 (down, seen), NCV7724B (awake, frame, frames, last, enabled, high, driving, overcurrent, underload, fault;
  notes: an ignored frame, a frame while asleep, an output shut down, an underload), leds (phase, frames, shown,
  first; notes a frame at most of each kind), motor (driver, phases, i2c, pointer, angle_read, naks; notes: a wrong
  I2C address, a write that changed nothing). Their behaviour is unchanged (tests/addons/frozen.json holds).

## THE EDITOR PART (v249-pre2) - an add-on that works with the editor instead of the simulator
R Baggett, the forum, 12 Dec 2026: "Would it be possible to add a 'plugin' for extensions?" - his JSON object maker
"could easily reside in the HTML instead of Python": read the file for structs and directives, write an object, open
it in a tab, prompt to save, add it to the OBJ section, fill the clipboard with an example instantiation.
Chip, the same day: "It's kind of like an add-on but instead of working with the simulator, it works with the editor
and clipboard?" - then: "Would there be any sense in just expanding the definition of an 'add-on' to include other
functions, like these?" So it is NOT a second kind of thing: an add-on is one file with any of these parts -
  model (the simulator calls it) . circuit (a sub-circuit of the breadboard) . window (its own page) . EDITOR (new).
WHAT IT IS: `editor: { commands: [{ name, says, menu }], run(command, args, project, tools) }`. run is a plain
function in the fence (a simulator's thread - the page still runs no add-on code). It is GIVEN the project (the file
in front, the top file, the chip, every open tab's text, the cursor, the selection, its settings) and ANSWERS what it
wants done - { open: [{ name, text }], edit: [{ file, text }], copy, view, say } - and the app does it
(src/addons.js editorRun checks the answer; src/addonwin.js runEditor carries it out). An add-on never holds the
editor: it cannot touch a file it was not given, a file outside the tabs, or anything between presses.
HIS FOUR DECISIONS (12 Dec 2026, 14:17):
1. ENGAGED BOTH WAYS ("agreed"): by an { addon NAME } block - its settings travel with the program - or from the
   Add-ons window alone (Open), on the file in front, with no block ("loose": its settings hold while the page does).
2. A PRESS CHANGES THINGS; ANYTHING ELSE ASKS ("agree, but also provide an option to not ask in the future"): a click
   in the add-on's window (the frame has the focus and the browser saw a press), a menu entry, a button of the Add-ons
   window does open / edit / copy at once. A run no press began gets its view back, but an open or edit is asked of
   the person: Allow / Always allow NAME / No. "Always" is kept (localStorage spin2.addonEdits) and shown in the
   Add-ons window ("may change files without asking", Ask again). The clipboard is filled on a press only.
3. A MENU ENTRY ("yes"): in THE RIGHT-CLICK MENU OF EVERY FILE TAB. First (pre2) each command marked menu: true was
   an entry; he, of table_maker's three lines there (15:13): "Why do all three appear ...? Is this more efficient than
   just opening the table maker and checking a box?" - "yes" to ONE ENTRY AN ADD-ON (pre5): "NAME…" opens its window
   on that tab's file, and the Add-ons window has Open alone. Only an add-on with no window has its menu: true
   commands as entries and buttons. Also (pre4) the Add-ons window is in the top bar's Edit menu. NOT in a right-click menu of the text itself: the editor has
   none of its own there, and making one would take away the browser's Copy / Paste menu.
4. THE FIRST ONE ("come up with something interesting and useful, so that we don't have to wait for his response"):
   table_maker - a lookup table from a formula, plotted in its window. He then set its three outputs ("making an OBJ,
   as you have proposed, or inserting it into the current file in a DAT section, or putting it on the clipboard")
   and asked "Does it let the user select byte, word, or long table entries?" - it does, signed or not.
HOW A CHANGE IS MADE: edit gives a file's WHOLE new text; the app applies only what differs as ONE edit (the tab in
front through the editor, another tab into its own text and undo list - no change of tab), so Ctrl+Z takes it back.
A made file goes into a tab beside the person's (the one in front stays in front) and they are asked to save it; a
tab of that name is replaced by one edit (asked first if it has edits of theirs).
NOT DONE: R Baggett's own JSON maker (his directive format is his to say - the recipe's THE EDITOR PART is what an AI
needs to write it for him); events (compile finished) - a window is told when the text or the tab in front changes,
which serves; files that are not open in a tab (an object on the disk); a command in the text's own right-click menu;
`tools` has addObj only.

## A BLOCK BRINGS ITS ADD-ON (v250-pre13, 13 Dec 2026)
He: "If we simulate a file with add-on blocks, it would be very nice if they could load them automatically, if they
are not loaded. Is there anything preventing us from doing that?" Of the four defaults offered (where to look; keep
it among his add-ons and say so; never replace one he has; no asking, since the folder is one he chose): "defaults
are good". Then: "can you have it check for a zip file called Add-ons.zip, and have it extract the needed file from
there, if present?" and "The add-on search order should be: folder, Add-ons.zip file in folder, Add-ons sub-folder."
Then: "Can you update documentation for AI's and humans, so that this is covered?"
WHAT IS BUILT: src/addonwin.js ensure (awaited by src/vp2.js simulate, both chips, the visible run): NAME.addon.txt by
spin2build.locate (an open tab, the added files, the chosen folder, beside the top file), then out of Add-ons.zip
(zipEntry: stored or deflated), then Add-ons/NAME.addon.txt; VAddons.check must pass and about.name must be NAME; an
add-on with an editor part is passed over; lib.put, and the run's status line names the place. tests/addon-load-checks.js.
NOT DONE: the private runs of an AI (test_program) and the Add-ons window before a run do not look on the disk; a
missing add-on's "there is no add-on called X" is replaced at once by the running status line.

## THE MEMORY PART (v255-pre2, 17 Dec 2026) - an add-on that reads and writes the running program's memory
Chip, 13:00: "Can we make new types of add-ons which work through the P1 debugger to peek and poke variables? So,
instead of just talking to the simulator, they make debug requests to read and write variables. Can we expand add-ons
to be able to do these things, also?" - 13:03: "I think we should support variable names as well as hard locations
for flexibility." - 13:05: "Names are much safer, but for some kind of General debugging add-on that somebody might
want, it would be necessary to be able to look anywhere and poke anywhere." - 13:06: "Go".
NOT A SECOND KIND OF THING (as the editor part was not): model . circuit . window . editor . MEMORY (new).
WHAT IT IS: `memory: { }` (names only) or `memory: { anywhere: true }` (hard locations too) in the add-on's text,
read WITHOUT RUNNING IT (VAddons.memoryIn / memoryAnywhere; check() refuses a declaration the text does not show
plainly). The add-on's WINDOW asks - Bench.read(list) / Bench.write(list) / Bench.watch(list, fn, ms) ('addon-mem'
messages, src/addonwin.js) - and src/addonmem.js (AddonMem, in the page) does it THROUGH THE VALUES MODE'S OWN ROUTE:
  window.spin2p1dbg.values when a real-P1 session is on (mem(fn): one s.lookup, exactly the bytes touched, none of
  the Values boxes' keeping disturbed; write: s.setHub; area(): the debugger's own places), else spin2vp2.values
  (read: the simulator's snapshot; write: its 'poke'). So one add-on serves Virtual P1, Virtual P2 and the real P1.
A NAME -> ITS PLACE is what each chip's own lookup says of it (V.lookup(snap, -1, name, undefined, file), the text
the hover shows: "VAR at hub $18B8", "VAR long . hub $0040", "DAT in hub at $1890", "N elements", "[0..7]") - the
same reading the Values mode makes; kept per build. Top file unless "file.spin:name".
HIS RULE, KEPT: NO ADDRESS IS FENCED OFF. I had proposed refusing writes into the debugger's kernel area; he said
anywhere must mean anywhere. So: the add-on DECLARES its reach and the Add-ons window SHOWS it ("reads and writes any
memory" / "reads and writes the program's variables"); a write into the real P1 debugger's area (Session.debugArea:
the wrapper's code and DAT, its VAR, the kernel's parameters) GOES OUT and is SAID (item.debugger, the status line).
A memory add-on with no pins has ONE FACE (state "memory", not "setup"), and is not put away with the Virtual side.
LIMITS: no cog registers and no locals by name yet; the real P2 waits for its debugger; when a real P1 session and a
Virtual chip both run, the real one is read (an add-on cannot choose yet); 256 items / 65,536 bytes a read (v255-pre4;
64 / 4,096 before). THE MODEL REACHES MEMORY TOO since v255-pre4, on the virtual chips: io.hub (below).
PROVEN BY tests/addons/memory.addon.txt (watch list, 128-byte dump, click to write; its watch list is the block's own
lines) with memory_demo.spin2 / .spin, and tests/addon-memory-checks.js.


WHAT ROSSH'S DEBUGGER ADD-ON ASKED FOR (v255-pre4, 17 Dec 2026)
RossH built Catalina's blackbox debugger as a Bench add-on and posted ten requests and faults (the forum, #245).
Chip: "What do you make of this?" - and to the order proposed: "in that order, please". WHAT WAS DONE:
- act(state, action, args, io, t): act IS GIVEN THE TIME. AN ACT IS AT THE CHIP'S TIME NOW (P2.addonAct ran the add-on
  to devCap(now) - the last instruction's clock, which is right for a READ from outside a run and wrong for an act: a
  program that waits between looks had the act, and all it began, put in its past). A SCHEDULE BEGUN IN THE PAST KEEPS
  ITS SPACING (d.lag: aoRun1's wakes on the P2, _aoWake on the P1): its first wake-up now, the rest as far apart as
  the add-on set them; advance is told the add-on's own times.
- THE VIRTUAL P2'S P_ASYNC_RX RECEIVES WHAT AN ADD-ON (or a device) DRIVES: the receiver's own model takes the host's
  bytes only; a pin with a device on it is run by the pin.sv port (rbNew), as a jumpered pin is. And a pad that is on
  the solver only for its drive's resistor (P_HIGH_15K) reads the device that drives the pin (levelAt, levelRaw).
- Bench.act answers a promise of what act() returned ('addon-act' with an id, 'addon-ran' back).
- Bench.store(key, value) / Bench.load(key): the page keeps them for the add-on's type (localStorage
  'spin2.addon.kept.NAME', JSON, 1,000,000 characters) - a window's frame has no storage.
- PARTS: parts: ['a.js', 'b.wasm'] (src/addons.js partsIn, read from the text) - files that go with the add-on, not in
  its 400,000 characters. Found where the objects are (the added files, the chosen folder), KEPT by the page
  (IndexedDB 'spin2-addon-parts', type|file), given to the window: Bench.part -> { name, bytes }, Bench.script runs
  one. The frame's policy has 'wasm-unsafe-eval': WebAssembly from bytes; still no network.
- THE MODEL'S io.hub (aoHubIo in p2sim.js / p1sim.js): read(addr, size, count) / write(addr, size, values) for an
  add-on with memory: { anywhere: true }, the memory as it is at the chip's clock now.
- A FILE REWRITTEN ON DISK: a dropped file keeps its handle (DataTransferItem.getAsFileSystemHandle) so v254's
  question covers it, the files are looked at every 2 s while the page is in view, and a dropped data file is read
  again by a build when it is newer.
NOT DONE: his P_SYNC_TX report ("ignores a word primed with WYPIN during a second reset") - five reset sequences with
DIR low send the primed word; ONE sequence does what he says: WRPIN 0, WYPIN, WRPIN mode, DIR high - and there the
pin.sv port says the chip does the same (with the smart mode off a WYPIN writes no register), so nothing was changed.
His own sequence and a run on silicon decide it. USB keyboard emulation: later.
PROVEN BY tests/addon-late-checks.js, tests/addon-window-api-checks.js, tests/disk-change-checks.js.