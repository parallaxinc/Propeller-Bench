# P2 learning: the abilities, and what rests on what

DRAFT 2, 26 Nov 2026: the six questions are settled (see the end). Not lessons. This is the list an AI tutor would steer by: what a
person can DO at each point, what each ability rests on, and how the lab can tell they have it. The route
between them (theme, tasks, wording, pace) is made up fresh for each person.

How to read the columns:

- **Kind**: G = general microcontroller knowledge (someone who knows another chip already has it, and is
  checked and passed through quickly); P = particular to the Propeller 2 (everyone needs it).
- **Rests on**: the abilities that must be in place first.
- **Shown when**: what the simulator or a real chip can observe. "Done" is decided by this, not by the tutor.
- **Knowledge base**: where the tutor reads the facts.

Things I was unsure of are collected at the end as questions.

---

## Stage A. First light: a program runs and a pin does something

The aim of this stage is that the person sees something happen because of what they typed, within minutes.

| # | The person can... | Kind | Rests on | Shown when | Knowledge base |
|---|---|---|---|---|---|
| A1 | Run a given program and see its result | G | - | A supplied program is run unchanged and the LED pin toggles | guides/spin2-getting-started |
| A2 | Change a number in a program and predict the effect | G | A1 | The blink rate changes to a rate they were asked for | language/spin2/methods (waitms) |
| A3 | Drive a pin high, low, and toggle it | G | A1 | A named pin reaches each state on request | methods: pinhigh, pinlow, pintoggle, pinwrite |
| A4 | Make something happen at a chosen time interval | G | A2, A3 | A pin toggles at a requested rate within 1% | methods: waitms, waitus, getct, waitct |
| A5 | Read a pin and act on it | G | A3 | An output follows an input (a button lights an LED) | methods: pinread; smart-pins-002-button-reading |
| A6 | Read and fix a compile error | G | A1 | A program with one planted error is made to compile | guides/compiler-errors, guides/pitfalls |

## Stage B. A program of your own: Spin2 as a language

| # | The person can... | Kind | Rests on | Shown when | Knowledge base |
|---|---|---|---|---|---|
| B1 | Use variables and constants (VAR, CON, local) | G | A2 | A program's behaviour is changed by editing one constant | language/spin2/constructs, fundamentals |
| B2 | Repeat and decide (REPEAT forms, IF, CASE) | G | B1 | A requested pattern appears on a group of pins | language/spin2/keywords |
| B3 | Write and call a method with parameters and a result | G | B1 | The same pattern, now produced by one method called several ways | language/spin2/constructs; pitfalls (parentheses) |
| B4 | Work with several pins at once (pin fields, `56..63`) | P | A3, B2 | Eight LEDs show a counting or chasing pattern | methods: pinwrite, pinread; special-symbols (ADDPINS) |
| B5 | Use bytes, words, longs, arrays and strings | G | B1 | A table of values is played out on pins in order | language/spin2/concepts |
| B6 | Use the operators that are unusual here (bit ops, `:=`, `?`, shifts, `FRAC`, `SCA`) | P | B1 | A value is computed to a stated result | language/spin2/operators |
| B7 | Print to the terminal and read from it | G | B3 | Requested text appears in the terminal | language/spin2/debug-commands; serial objects |
| B8 | Use DEBUG to see inside a running program | P | B7 | A variable's changing value is shown by DEBUG | debug-commands, debug-displays |
| B9 | Use an object someone else wrote (OBJ) | G | B3 | A supplied object is used to produce a result | language/spin2/constructs; community/obex |

## Stage C. The clock and time

| # | The person can... | Kind | Rests on | Shown when | Knowledge base |
|---|---|---|---|---|---|
| C1 | Set the system clock (`_clkfreq`, crystal, PLL) and know what it changes | P | A4 | The same blink rate is kept at two clock frequencies | architecture/clock_system |
| C2 | Time things without drift (GETCT / WAITCT) | P | A4, C1 | A 1 kHz square wave holds its period over many cycles | methods: getct, waitct; pitfalls |
| C3 | Measure how long something took | G | C2 | A reported duration matches what the scope shows | methods: getct; muldiv64 |

## Stage D. More than one thing at once: cogs

This is the first idea that is truly the Propeller's own. Someone from another chip expects interrupts or an
RTOS here and needs the comparison made plainly.

| # | The person can... | Kind | Rests on | Shown when | Knowledge base |
|---|---|---|---|---|---|
| D1 | Explain what a cog is, and that there are eight | P | B3 | (said in their own words; no pin check) | architecture/cog, p2-architecture-mental-model |
| D2 | Start a second cog running a Spin2 method, and stop it | P | D1 | Two pins toggle at unrelated rates at the same time | methods: cogspin, cogstop, cogid |
| D3 | Share data between cogs safely | P | D2 | One cog's variable sets the other's blink rate, with no glitches | architecture/hub, locks; variable scoping |
| D4 | Use a lock where two cogs touch the same thing | P | D3 | Two cogs print whole lines without mixing them | architecture/locks; methods: locknew, locktry, lockrel |
| D5 | Decide what deserves a cog of its own | P | D2 | (a plan, judged in conversation) | architecture/decomposition, resource-budget |

## Stage E. Smart pins: the pin does the work

| # | The person can... | Kind | Rests on | Shown when | Knowledge base |
|---|---|---|---|---|---|
| E1 | Explain what a smart pin is: a mode, X, Y, Z, and that it runs on its own | P | A3, C1 | (in their own words) | architecture/smart-pins/smart_pins |
| E2 | Set one up and take it down (PINSTART, WRPIN/WXPIN/WYPIN, PINCLEAR) | P | E1 | A pin put in a mode produces its output with no code running | methods: pinstart, wrpin, wxpin, wypin, pinclear |
| E3 | Make a frequency (NCO) | P | E2 | A pin gives a requested frequency within 0.1% | smart-pin-00110-nco-frequency |
| E4 | Make PWM and control a brightness or a servo | P | E2 | A requested duty or pulse width is on the pin | smart-pin-01000/01001 (pwm) |
| E5 | Put out an analogue voltage (DAC modes) | P | E2 | A requested level, then a ramp, is on the pin | smart-pin-00010/00011; pin-drive-configuration |
| E6 | Read an analogue voltage (ADC modes) | P | E2 | A reported value follows a voltage applied to the pin | smart-pin-11000-adc-internal-clock |
| E7 | Count and time things arriving on a pin | P | E2 | A reported count or period matches a signal applied | smart-pin-01100 to 10111 |
| E8 | Read a quadrature encoder | P | E7 | A reported position follows a simulated encoder | smart-pin-01011-quadrature-encoder |
| E9 | Send and receive serial with smart pins | P | E2, B7 | Text is sent at a requested baud and read back | smart-pin-11110 / 11111 (async serial) |
| E10 | Send and receive synchronous serial (SPI-like) | P | E2 | A byte clocked out is read back correctly | smart-pin-11100 / 11101; spi-implementation-guide |
| E11 | Choose a mode from the documentation for a job they have not met | P | E3 to E7 | A new requirement is met with a mode they picked | the 33 smart-pin pages |

## Stage F. Talking to the outside world

| # | The person can... | Kind | Rests on | Shown when | Knowledge base |
|---|---|---|---|---|---|
| F1 | Know the pin's electrical limits and drive options | G/P | A3 | (answers about a given circuit) | pin-drive-configuration, pin-power-domains, io_pin_timing |
| F2 | Drive a real load safely (LED with resistor, transistor, motor driver) | G | F1, E4 | The breadboard circuit behaves; nothing is overdriven | hardware/addon-motor-driver; breadboard examples |
| F3 | Talk I2C to a device | G | B9 or E10 | A device's register is read correctly | patterns/applications; community objects |
| F4 | Talk SPI to a device | G | E10 | A device's ID is read correctly | spi-implementation-guide |
| F5 | Read a sensor and act on its value | G | F3 or F4 or E6 | An output responds to the sensor as specified | community/quick-bytes; patterns/applications |
| F6 | Store data that survives power-off (flash, SD) | G/P | F4 | A value written is read back after a reset | architecture/boot-rom (spi-flash-boot, sd-card-boot) |

## Stage G. Assembly: PASM2

Optional for many people. A learner can reach useful work in Spin2 alone; this stage is for those who want
speed or want to understand the chip itself.

| # | The person can... | Kind | Rests on | Shown when | Knowledge base |
|---|---|---|---|---|---|
| G1 | Read a short PASM2 routine and say what it does | G | B6 | A given routine's result is predicted, then confirmed | guides/pasm2-getting-started; language/pasm2 |
| G2 | Write a routine: registers, flags, conditions, jumps | G | G1 | A requested computation gives the right result | language/pasm2/concepts, groups |
| G3 | Start a cog in PASM2 and pass it data | P | D2, G2 | A PASM2 cog toggles a pin at a rate set from Spin2 | methods: coginit; pasm2 idioms |
| G4 | Call PASM2 from Spin2 inline, and Spin2-callable routines | P | G2 | An inline routine returns a correct value | spin2/assembly-directives (ORG/END); integration |
| G5 | Use the instructions that are the P2's own (REP, SKIP/SKIPF, ALTx, the Q register) | P | G2 | A loop meets a stated cycle count | language/pasm2 (rep, skipf, alts...) |
| G6 | Count clock cycles and meet exact timing | P | G5, C2 | A pin's edges fall on stated clock counts in the scope | io_pin_timing; pasm2 timing fields |
| G7 | Use hub memory well: RDxxxx/WRxxxx, the FIFO, hub execution | P | G3 | A block is moved or streamed at a stated rate | architecture/hub, fifo |
| G8 | Use events and WAITxxx | P | G3 | A cog sleeps until a pin edge and responds within a stated time | architecture/event_system |
| G9 | Use interrupts, and know when a cog is the better answer | P | G8, D5 | An interrupt routine runs without disturbing a timed main loop | architecture/interrupts |

## Stage H. The big machines

| # | The person can... | Kind | Rests on | Shown when | Knowledge base |
|---|---|---|---|---|---|
| H1 | Use CORDIC for rotation, polar/rectangular, multiply, divide, square root, log | P | B6 (Spin2) or G2 | A stated result is produced; a sine table drives a DAC | architecture/cordic |
| H2 | Use the streamer to send or capture data at a fixed rate | P | G7, E5 | A waveform or pin pattern comes out at a stated rate | architecture/streamer |
| H3 | Produce video: VGA, then HDMI, then NTSC/PAL | P | H2 | A stated picture is on the simulator's monitor | streamer; hardware/addon-av-breakout, digital-video-out |
| H4 | Produce and capture audio | P | E5, E6 or H2 | A stated tone is on the DAC pins | hardware/addon-hd-audio; smart pin DAC/ADC |
| H5 | Use the colour-space converter and pixel modes | P | H3 | A stated colour transformation is seen | architecture/streamer (colorspace) |
| H6 | Use USB (host, low/full speed) | P | E2, G3 | A keyboard's keys are read | smart-pin-11011-usb-host-device |
| H7 | Use the lookup RAM | P | G2 | A table lookup or stack in LUT gives the right result | architecture/lookup_ram |

## Stage I. Finding out what went wrong

These run alongside everything else; a tutor should bring each in the first time it would have helped.

| # | The person can... | Kind | Rests on | Shown when | Knowledge base |
|---|---|---|---|---|---|
| I1 | Use the scope to see what the pins really did | G | A3 | A fault planted in a signal is found and named | (app guide) |
| I2 | Use DEBUG displays (scope, logic, plot, term) | P | B8 | A changing value is graphed live | debug-displays |
| I3 | Single-step, set a breakpoint, look at registers | G | G1 | A planted bug is found by stepping | architecture/debug_interrupt; (app guide) |
| I4 | Work on the simulator and then on a real chip, and know where they differ | P | A1 | The same program runs on both | (app guide); silicon_errata |
| I5 | Look something up and trust the right source | G | - | A question is answered with the page it came from | whole knowledge base |

## Stage J. Making something of your own

The end the tutor is steering toward. No fixed checks: by here the person sets the goal.

| # | The person can... | Kind | Rests on | Shown when |
|---|---|---|---|---|
| J1 | Take a goal of their own and split it into parts | G | D5, several of E-H | A plan they wrote, with what each cog and pin does |
| J2 | Build it one part at a time, proving each part before the next | G | J1, I1 | Each part passes a check they chose themselves |
| J3 | Read someone else's object and adapt it | G | B9, G1 | A borrowed driver changed to do something new |
| J4 | Put it on real hardware and make it start from power-up | P | F6, I4 | It runs from flash or SD with no computer attached |

---

## The shortest routes

Not everyone needs everything. Three paths through the table that each end in real work:

- **Spin2 maker** (lights, sound, sensors, motors): A, B, C1-C2, D1-D3, E1-E7, F, I1-I2, J.
- **Coming from another chip**: A and B checked quickly, then C, D, E in full, G5-G9, H1-H2, I4.
- **Video and signals**: A, B, C, D1-D3, E1-E5, G1-G7, H1-H5.

## Settled with Chip (26 Nov 2026)

Chip, on the six questions this draft ended with: "I am in agreement with you on all your proposals." So, for the trial:

1. **Cogs before smart pins.** Stage D stays ahead of Stage E.
2. **PASM2 is optional and late.** It stays at Stage G.
3. **Nothing is taken out.** The SMPS PWM mode, the lookup RAM and the colour-space converter stay in the list;
   the routes decide who meets them.
4. **Nothing is added yet.** The boot process and loader, TAQOZ and the monitor, Edge versus Eval differences, and
   the P1 are left out of this list. The P1 gets a list of its own later.
5. **The first moment is a blinking LED.** A1-A3 stand as written.
6. **Checks the simulator cannot judge stay, as conversation.** "In their own words" and "a plan" count as done
   on the tutor's judgement; everything else is decided by what the pins do.

Points 3 to 6 were open questions more than proposals, so the readings above are mine. Chip can change any of them.
