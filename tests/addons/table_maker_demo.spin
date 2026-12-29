'' table_maker_demo.spin - a brightness ramp out of a table, on a P1's LED (P16)
''
'' 1. Tools, Add-ons: Add from a file - table_maker.addon.txt
'' 2. Its Open button: its window. Press "Insert into DAT": the table comes at the end of
''    this file's DAT section, between two marker lines (pressed again, it is made anew there).
'' 3. Take the quote off the line marked below, and Run P1.
''
'' The block keeps the table's settings with this program (the add-on's window writes them here):
{ addon table_maker  name=glow count=64 size=byte signed=0 scale=255 offset=0
  y = sin(pi*x)^2.2
}

CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
  LED = 16

PUB main | i, on
  dira[LED]~~
  repeat
    repeat i from 0 to 63
      on := 128
'     on := byte[@glow][i]              ' <- take the quote off once the table is in DAT
      outa[LED]~~                       ' a slow PWM: on for `on` of 256 parts
      waitcnt(cnt + clkfreq / 20_000 * (on + 1))
      outa[LED]~
      waitcnt(cnt + clkfreq / 20_000 * (257 - on))

DAT
