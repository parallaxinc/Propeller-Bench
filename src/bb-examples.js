// ─────────────────────────────────────────────────────────────────────────────
//  Breadboard examples: small programs, each with the circuit it runs with in a { breadboard … } block (the virtual
//  P2 wires those parts to the pins; PNut and the real chip ignore the block, it is a comment). Opened from the
//  Breadboard window's Examples menu.
// ─────────────────────────────────────────────────────────────────────────────
const BB_EXAMPLES = [
{ file: 'bb_pot_adc.spin2', title: 'Pot into the ADC (dims an LED)', text: `' A potentiometer read by a pin's ADC; its reading sets an LED's brightness by PWM.
' Turn the knob in the Breadboard window (drag it, or use the mouse wheel).
{ breadboard
  pot  P0 10k 50%              ' a 10k pot: its ends on 3V3 and GND, its wiper on P0
  r    P8 a 220                ' an LED with its series resistor, on P8
  led  a GND red
}
CON _clkfreq = 200_000_000
    POT = 0, LED = 8

PUB go() | gio, vio, mv
  gio := adc(P_ADC_GIO)                 ' what this pin's ADC reads at GND ...
  vio := adc(P_ADC_VIO)                 ' ... and at 3.3 V: the two ends of its scale
  pinstart(LED, P_PWM_SAWTOOTH | P_OE, 1 | 1000 << 16, 0)   ' PWM: 1000 clocks a frame, duty 0..1000
  repeat
    mv := (adc(P_ADC_1X) - gio) * 3300 / (vio - gio)
    wypin(LED, mv * 1000 / 3300)
    debug(udec(mv))

PRI adc(mode) : r
  pinstart(POT, P_ADC | mode, %00_1101, 0)  ' SINC2 conversions of 8192 clocks
  repeat 3                              ' (the first ones start part way: take the third)
    repeat until pinread(POT)
    r := rdpin(POT)
` },
{ file: 'bb_rctime.spin2', title: 'RC time (a pot and a capacitor on one pin)', text: `' The classic way to read a pot with just a digital pin: charge a capacitor, let it go, and time how long it
' takes to fall below the pin's threshold (1.545 V on a P2) through the pot: t = R C ln(3.3 / 1.545) = 0.76 R C.
' Watch P0 discharge on the trace, and turn the knob.
{ breadboard
  pot  P0 GND nc 100k 50%      ' the pot as a variable resistor, from P0 to GND (its third end left open)
  c    P0 GND 100n
}
CON _clkfreq = 200_000_000
    RC = 0

PUB go() | t
  repeat
    pinhigh(RC)                         ' charge the capacitor
    waitus(200)
    t := getct()
    pinfloat(RC)                        ' let it go: it discharges through the pot
    repeat while pinread(RC)
    t := getct() - t
    debug(udec(t / (clkfreq / 1_000_000)))    ' microseconds
    waitms(20)
` },
{ file: 'bb_button_led.spin2', title: 'Push button toggles an LED', text: `' A push button from P9 to GND. The pin pulls itself up through its own 15k drive, so it reads high until the
' button is pressed. Each press toggles the LED on P8. Click and hold the button in the Breadboard window.
{ breadboard
  button P9 GND                ' a push button to GND
  r      P8 a 220
  led    a GND green
}
CON _clkfreq = 200_000_000
    BTN = 9, LED = 8

PUB go()
  wrpin(BTN, P_HIGH_15K)                ' drive high through 15k: a pull-up
  pinhigh(BTN)
  repeat
    repeat while pinread(BTN)           ' wait for a press
    pintoggle(LED)
    waitms(20)                          ' (let a real button's contacts settle)
    repeat until pinread(BTN)           ' and for it to be let go
    waitms(20)
` },
{ file: 'bb_pwm_filter.spin2', title: 'PWM through an RC filter, measured by the ADC', text: `' A PWM pin into a 10k / 1uF low-pass filter makes a steady voltage: its duty times 3.3 V, with a little ripple.
' The filter's output goes to P2, whose ADC measures it. The duty steps up every 100 ms: watch P2 settle on the
' trace (time constant 10 ms) and the readings on DEBUG.
{ breadboard
  r    P8 f 10k
  c    f GND 1u
  wire f P2                    ' the filtered voltage to P2
}
{ scope                         ' the Scope's settings for this program (it opens with them)
  ch1      P8      5V/div     pos 1            ' the PWM pin
  ch2      f       500mV/div  pos -3.5         ' the filtered voltage
  time     20ms/div
  trigger  ch2 rising 1V  pre 20  auto
}
CON _clkfreq = 200_000_000
    PWM = 8, SENSE = 2

PUB go() | gio, vio, duty
  gio := adc(P_ADC_GIO)
  vio := adc(P_ADC_VIO)
  pinstart(SENSE, P_ADC | P_ADC_1X, %00_1101, 0)
  pinstart(PWM, P_PWM_SAWTOOTH | P_OE, 1 | 1000 << 16, 0)
  repeat
    repeat duty from 100 to 900 step 200
      wypin(PWM, duty)
      waitms(100)
      debug(udec(duty), udec((sample() - gio) * 3300 / (vio - gio)))

PRI adc(mode) : r
  pinstart(SENSE, P_ADC | mode, %00_1101, 0)
  r := sample()

PRI sample() : r
  repeat 3
    repeat until pinread(SENSE)
    r := rdpin(SENSE)
` },
{ file: 'bb_night_light.spin2', title: 'Light sensor night light', text: `' A light-dependent resistor in a divider with 10k: the darker it gets, the higher P0's voltage. Below about
' a third of full light the LED comes on. Slide the light level in the Breadboard window.
{ breadboard
  r    3V3 P0 10k
  ldr  P0 GND light=80%        ' about 1M dark .. 1k in bright light
  r    P8 a 220
  led  a GND yellow
}
CON _clkfreq = 200_000_000
    LDR = 0, LED = 8

PUB go() | gio, vio, mv
  gio := adc(P_ADC_GIO)
  vio := adc(P_ADC_VIO)
  repeat
    mv := (adc(P_ADC_1X) - gio) * 3300 / (vio - gio)
    pinwrite(LED, mv > 2500)            ' dark: the divider's voltage is high
    debug(udec(mv))

PRI adc(mode) : r
  pinstart(LDR, P_ADC | mode, %00_1101, 0)
  repeat 3
    repeat until pinread(LDR)
    r := rdpin(LDR)
` },
{ file: 'bb_schmitt_osc.spin2', title: 'Schmitt-trigger oscillator (a pot sets the blink rate)', text: `' A relaxation oscillator made of one pin pair and an RC, with no code running it: P1's pad is a Schmitt trigger
' listening to its neighbour P0 (P_SCHMITT_B_FB), and drives the inverse of what it hears (P_INVERT_OUTPUT) back
' through the pot and resistor into the capacitor on P0. P0 charges up to the Schmitt's upper threshold (~2.06 V),
' P1 flips low, P0 discharges to the lower one (~1.12 V), P1 flips high, and so on: a period of about 1.18 R C.
' Turn the knob and watch the LED's blink rate and P0's sawtooth on the trace. P2 measures each period.
{ breadboard
  r    P1 x 4k7                 ' P1's output through 4.7k ...
  pot  x P0 nc 100k 50%         ' ... and the pot (as a variable resistor) into the capacitor
  c    P0 GND 1u
  r    P1 a 330                 ' and an LED on P1, blinking with it
  led  a GND red
}
{ scope                         ' the Scope's settings for this program (it opens with them)
  ch1      P0      500mV/div  pos -3.3         ' the capacitor: a sawtooth between the two thresholds
  ch2      P1      5V/div     pos -3.5         ' the Schmitt's output
  time     20ms/div
  trigger  ch2 rising 1.65V  pre 20  auto
}
CON _clkfreq = 200_000_000
    CAP = 0, OSC = 1, METER = 2

PUB go() | t
  wrpin(OSC, P_SCHMITT_B_FB | P_INVERT_OUTPUT)    ' P1: NOT (P0 through a Schmitt trigger)
  pinhigh(OSC)                                     ' DIR high: P1 drives it
  pinstart(METER, P_MINUS1_A | P_MINUS1_B | P_PERIODS_TICKS, 1, 0)   ' P2 times each period of P1 (A and B inputs = pin - 1)
  repeat
    repeat until pinread(METER)
    t := rdpin(METER)
    debug(udec(t / (clkfreq / 1_000_000)))        ' the period in microseconds
` },
{ file: 'bb_level_led.spin2', title: 'Comparator: an LED lights above a level (no code)', text: `' The pad's level comparator: P1 compares its neighbour P0 (a pot's wiper) with an 8-bit level (here 160 / 256 of
' 3.3 V, about 2.06 V) and drives the answer onto its own pin through its 1.5k (P_LEVEL_B_FBP), lighting the LED.
' Nothing in the program does the comparing: turn the knob past about 62% and the LED comes on. IN shows it too.
{ breadboard
  pot  P0 10k 50%               ' a 10k pot: its ends on 3V3 and GND, its wiper on P0
  r    P1 a 330
  led  a GND green
}
CON _clkfreq = 200_000_000
    POT = 0, LED = 1, LEVEL = 160

PUB go() | was
  wrpin(LED, P_LEVEL_B_FBP | LEVEL << 8)           ' P1: P0 > LEVEL / 256 x 3.3 V, driven out through 1.5k
  pinhigh(LED)                                     ' DIR high: P1 drives it
  was := -1
  repeat
    if pinread(LED) <> was
      was := pinread(LED)
      debug(udec(was))
` },
{ file: 'bb_smps_boost.spin2', title: 'Boost converter: 5 V from 3.3 V (the SMPS smart pin mode)', text: `' A switch-mode power supply run by one smart pin, with no code in the loop. P8 (P_PWM_SMPS) switches a 2N3904:
' while it is on, the inductor's current climbs through the transistor and the 4.7 ohm shunt; when it goes off, that
' current has nowhere to go but through the diode into the 10 uF capacitor, which it charges above 3.3 V.
' Two more pins are level comparators (P_LEVEL_A: the pin against an 8-bit level, no code) and feed the smart pin:
'   P9, the VOLTAGE input: the output through a 22k / 10k divider. High (5 V reached) holds off the next frame.
'   P10, the CURRENT input: the shunt's voltage. High (about 100 mA) ends the pulse at once.
' The Scope opens on "sw" and "out" (the scope block below): bursts of pulses whenever the output sags under 5 V. Change the load (R_LOAD)
' and the bursts come more or less often; V_LEVEL sets the voltage (x 3.3 V / 256 x 3.2), I_LEVEL the peak current.
{ breadboard
  r    P8 b 470                 ' the SMPS pin drives the transistor's base
  npn  sw b P10                 ' 2N3904: collector on the switch node, emitter on the shunt
  r    P10 GND 4.7              ' the shunt: 47 mV for every 10 mA, read by P10
  l    3V3 sw 1m r=0.5          ' 1 mH from the supply to the switch node
  d    sw out                   ' the diode into the output
  c    out GND 10u
  R_LOAD: r out GND 1k          ' the load: 5 mA at 5 V
  r    out P9 22k               ' the divider: P9 sees 0.3125 of the output
  r    P9 GND 10k
}
{ scope                         ' the Scope's settings for this program (it opens with them)
  ch1      sw      5V/div     pos 1            ' the switch node
  ch2      out     2V/div     pos -3.5         ' the output
  time     100us/div
  trigger  ch1 falling 2.5V  pre 20  auto
}
CON _clkfreq = 200_000_000
    SW = 8, VFB = 9, IFB = 10
    V_LEVEL = 121                                    ' 121 / 256 x 3.3 V = 1.56 V at P9: 5.0 V at the output
    I_LEVEL = 36                                     ' 36 / 256 x 3.3 V = 0.46 V across 4.7 ohms: 99 mA

PUB go()
  wrpin(VFB, P_LEVEL_A | V_LEVEL << 8)               ' IN = the pin is above the level
  wrpin(IFB, P_LEVEL_A | I_LEVEL << 8)
  ' frames of 50 x 200 clocks (50 us), on for up to 40 of the 50; A = P9 (the pin + 1), B = P10 (+ 2)
  pinstart(SW, P_PWM_SMPS | P_OE | P_PLUS1_A | P_PLUS2_B, 200 | 50 << 16, 40)
  repeat
` },
];
// The same for the P1 (.spin programs, P0..P31)
const BB_EXAMPLES_P1 = [
{ file: 'bb_button_led.spin', title: 'Button and LED', text: `' A push button lights an LED. Press the button in the Breadboard window.
' A P1 pin is a plain digital pad: it reads high above 1.65 V and drives 3.3 V or 0 V (about 45 ohms).
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
  BUTTON = 0
  LED    = 16

PUB main
  dira[LED] := 1
  repeat
    outa[LED] := ina[BUTTON]

{ breadboard
  button P0 3V3                ' a push button to 3.3 V ...
  r      P0 GND 10k            ' ... with a 10k pull-down
  r      P16 a 220             ' an LED with its series resistor, on P16
  led    a GND red
}
` },
{ file: 'bb_duty_dac.spin', title: 'Duty-mode DAC (a counter through an RC filter)', text: `' A voltage from a counter: CTRA in duty mode drives P16 high for FRQA / 2^32 of the time, and an RC filter
' takes the average. The node "dac" ramps up and down between 0 and 3.3 V - watch its voltage in the Breadboard
' window. This is the P1's usual way to make an analog output.
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
  PIN = 16

PUB main | level, delta
  dira[PIN] := 1
  ctra := %00110 << 26 | PIN                            ' duty mode
  delta := $0100_0000
  repeat
    frqa := level
    level += delta
    if level == 0 or level == $FF00_0000
      -delta
    waitcnt(clkfreq / 5000 + cnt)                       ' 256 steps of a little over 200 us: a ramp about every 60 ms

{ breadboard
  r      P16 dac 1k            ' 1k and 100 nF: a time constant of 100 us
  c      dac GND 100n
}
{ scope                         ' the Scope's settings for this program (it opens with them)
  ch1      dac     500mV/div  pos -3.3         ' the filtered voltage: a ramp up and down
  time     20ms/div
  trigger  ch1 rising 1.65V  pre 50  auto
}
` },
{ file: 'bb_pot_rctime.spin', title: 'Pot threshold and RC time (PASM)', text: `' A pot's wiper on P1 and a button on P0, copied to P17 and the LED on P16 by one cog (a P1 pin reads high above
' 1.65 V: turn the knob past half way); another cog times a 10k / 100 nF RC on P2 the way RCTIME does - charged
' for 2 ms, let go, the clocks counted until the pin reads low (0.69 RC = about 55,000 clocks at 80 MHz, in $7000).
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
PUB main
  cognew(@copy, 0)
  cognew(@rctime, 0)

DAT
              org     0
copy          mov     dira, h30000
:loop         mov     t, ina
              and     t, #3
              shl     t, #16
              mov     outa, t
              jmp     #:loop
h30000        long    $3_0000
t             res     1

              org     0
rctime        or      outa, #4
              or      dira, #4
              mov     t2, cnt
              add     t2, ms2
              waitcnt t2, #0
              andn    dira, #4                ' let go: the cap discharges through 10k
              mov     t1, cnt
              waitpne four, #4                ' until P2 reads low
              mov     t2, cnt
              sub     t2, t1
              wrlong  t2, h7000
              jmp     #rctime
four          long    4
ms2           long    160_000
h7000         long    $7000
t1            res     1
t2            res     1

{ breadboard
  BTN1: button P0 3V3
  R1:   r P0 GND 10k
  R2:   r P16 A 220
  LED1: led A GND red
  POT1: pot 3V3 P1 GND 10k 30%
  R3:   r P2 GND 10k
  C1:   c P2 GND 100n
}
` },
// (v219) with the newer parts: a transistor, an inductor and a diode, an analog switch; a 5 V supply from a generator
{ file: 'bb_transistor_leds.spin', title: 'A transistor switches two LEDs from 5 V (dimmed by a counter)', text: `' A transistor switches what a pin cannot drive: two red LEDs in series from a 5 V supply (together they need over
' 4 V - more than a 3.3 V pin has). P16 turns a 2N3904 on through 2.2 k; a counter makes the PWM that dims them: CTRA
' in NCO mode with FRQA = 1 counts PHSA up by one a clock, and its bit 31 is the pin - so writing PHSA := -n gives a
' pulse exactly n clocks long. A pulse every 1 ms, 0.1 .. 0.9 ms long.
' The Scope opens on the pin and on the collector: high while the LEDs are off, near 0 V while they are lit.
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
  PIN    = 16
  PERIOD = 80_000                                       ' clocks: 1 ms at 80 MHz

PUB main | t, duty, delta
  ctra := %00100 << 26 | PIN                            ' NCO single-ended: the pin is PHSA's bit 31
  frqa := 1
  dira[PIN] := 1
  duty := 8_000
  delta := 4_000
  t := cnt
  repeat
    phsa := -duty                                       ' bit 31 set: the pin goes high, for that many clocks
    t += PERIOD
    waitcnt(t)
    duty += delta                                       ' brighter and dimmer by turns: 10% .. 90%
    if duty => 72_000 or duty =< 8_000
      -delta

{ breadboard
  gen  v5 GND dc 5              ' a 5 V supply
  r    P16 b 2k2                ' the pin drives the base through 2.2 k: 1.2 mA
  npn  c b GND                  ' a 2N3904: on, it pulls "c" to ground
  r    v5 a 100                 ' 100 ohms sets the current: about 7 mA (the LEDs take 2.1 V each at that)
  led  a m red
  led  m c red
}
{ scope                         ' the Scope's settings for this program (it opens with them)
  ch1      P16     5V/div     pos 1            ' the PWM pin
  ch2      c       2V/div     pos -3.5         ' the collector: 5 V less the LEDs while off, near 0 V while on
  time     500us/div
  trigger  ch1 rising 1.65V  pre 20  auto
}
` },
{ file: 'bb_boost.spin', title: 'Boost converter: 5 V from 3.3 V (an inductor, a transistor and a counter)', text: `' A boost converter: about 5 V from 3.3 V with an inductor, a transistor, a diode and one counter.
' CTRA (NCO mode) switches the 2N3904 at 50 kHz. While it is on, the inductor's current climbs; when it goes off that
' current has nowhere to go but through the diode into the capacitor, which it charges above the supply.
' Regulation is the simplest there is: the output through a 22 k / 10 k divider on P1 - a P1 pin reads high above
' 1.65 V, which is 5.3 V at the output. While P1 reads high the cog takes the pin away from the counter (DIRA = 0: the
' transistor stays off); when the output has sagged, it gives it back. So the pulses come in bursts.
' The Scope opens on the switch node and the output. Change R_LOAD in the Breadboard window: a heavier load, more bursts.
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000

PUB main
  cognew(@boost, 0)

DAT
              org     0
boost         mov     frqa, f50k
              mov     ctra, nco               ' NCO single-ended on P0: 50 kHz, half the time on
:loop         test    fb, ina         wz      ' P1: is the output above 5.3 V?
        if_z  mov     dira, #1                ' no: the counter has the pin
        if_nz mov     dira, #0                ' yes: let it go (the 10 k keeps the transistor off)
              jmp     #:loop
fb            long    |< 1
nco           long    %00100 << 26 | 0
f50k          long    2_684_355               ' 50 kHz x 2^32 / 80 MHz

{ breadboard
  r    P0 b 1k                  ' the counter's pin drives the base
  r    b GND 10k                ' ... and this holds it off while the pin is let go
  npn  sw b GND                 ' 2N3904: its collector is the switch node
  l    3V3 sw 1m r=0.5          ' 1 mH from the supply to the switch node
  d    sw out schottky          ' the diode into the output
  c    out GND 10u
  R_LOAD: r out GND 1k          ' the load: about 5 mA
  r    out P1 22k               ' the divider: P1 sees 0.3125 of the output
  r    P1 GND 10k
}
{ scope                         ' the Scope's settings for this program (it opens with them)
  ch1      sw      5V/div     pos 1            ' the switch node
  ch2      out     2V/div     pos -3.5         ' the output
  time     200us/div
  trigger  ch1 falling 2.5V  pre 20  auto
}
` },
{ file: 'bb_sample_hold.spin', title: 'Sample and hold (an analog switch)', text: `' Sample and hold with an analog switch (a 4066 gate): a 50 Hz triangle wave on "sig", and a capacitor on "held" that
' is joined to it only while P16 is high. The cog raises P16 for 20 us every 2 ms: each time the capacitor takes the
' signal's voltage, and between the pulses it keeps it. The Scope shows the triangle and its staircase.
' Try a longer PERIOD (fewer, bigger steps), or a bigger capacitor with the same 20 us (it no longer gets there).
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
  GATE   = 16
  PERIOD = 160_000                                      ' clocks between samples: 2 ms at 80 MHz
  OPEN   = 1_600                                        ' clocks the switch is closed: 20 us

PUB main | t
  dira[GATE] := 1
  ctra := %00100 << 26 | GATE                           ' NCO single-ended: the pin is PHSA's bit 31 ...
  frqa := 1
  t := cnt
  repeat
    phsa := -OPEN                                       ' ... so this is a pulse exactly OPEN clocks long
    t += PERIOD
    waitcnt(t)

{ breadboard
  gen  sig GND triangle 1.65 1.5 50    ' the signal: 0.15 .. 3.15 V, 50 Hz
  asw  sig held P16 50                 ' the switch: 50 ohms while P16 is high
  c    held GND 10n                    ' the hold capacitor: 50 ohms x 10 nF = 0.5 us, settled long before 20 us
}
{ scope                         ' the Scope's settings for this program (it opens with them)
  ch1      sig     1V/div     pos -1.65        ' the triangle
  ch2      held    1V/div     pos -1.65        ' what the capacitor holds: a staircase
  time     5ms/div
  trigger  ch1 rising 1.65V  pre 20  auto
}
` },
];
if (typeof module !== 'undefined') { module.exports = BB_EXAMPLES; module.exports.P1 = BB_EXAMPLES_P1; }
