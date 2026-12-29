{ 74HC595 with LEDs on the breadboard - the add-on's pins on NODES (v242)

  The shift register's three inputs are on chip pins, as before. Its eight outputs are not on chip pins at all:
  each is on a breadboard node (q0 .. q7) with a resistor and an LED, as on a real board. OE is tied to GND, and
  QHS, the serial output, is on a node of its own with nothing else on it.

  Open Tools, Breadboard to see the LEDs; the 74HC595's own window shows the same bits.
}
{ breadboard
  sub LAMP q
    r q a 330
    led a GND red
  end
  L0: LAMP q0
  L1: LAMP q1
  L2: LAMP q2
  L3: LAMP q3
  L4: LAMP q4
  L5: LAMP q5
  L6: LAMP q6
  L7: LAMP q7
}
{ addon 74HC595
  SER=P8 SRCLK=P9 RCLK=P10
  OE=GND QHS=qhs
  Q0..Q7=q0
}
CON _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
  SER = 8
  SRCLK = 9
  RCLK = 10
PUB go | v
  dira[SER..RCLK]~~
  v := $A5
  repeat
    send595(v)
    waitcnt(clkfreq / 4 + cnt)
    v := (v << 1 | v >> 7) & $FF          ' the pattern walks along the LEDs

PRI send595(v) | i
  repeat i from 7 to 0
    outa[SER] := (v >> i) & 1
    outa[SRCLK]~~
    outa[SRCLK]~
  outa[RCLK]~~
  outa[RCLK]~
