{{
  For the memory add-on: a program with a few variables to watch and change while it runs.

  Run it on the Virtual P1 - or load it into a real P1 with DEBUG on - then Tools > Add-ons... > memory > Open.
  Its WATCH list below (the block's own lines) comes with the program. Click a value to change it: set gain to 50
  and speed climbs ten times as fast; set blink to 0 and the LED on P16 stops. On the real P1 the reading and the
  writing go through the debugger while the program runs.
}}
{ addon memory M1
  speed
  gain
  blink
  tbl
  name
}
CON _clkmode = xtal1 + pll16x
    _xinfreq = 5_000_000
    LED = 16

VAR long speed, tbl[8]
    byte name[8]

DAT
gain  long 5
blink long 1

PUB go | i
  bytemove(@name, string("P1 demo"), 8)
  dira[LED]~~
  repeat
    i++
    speed += gain
    tbl[i & 7] := i
    if blink and (i & 255) == 0
      !outa[LED]
    waitcnt(clkfreq / 500 + cnt)
