' tests/p1rtl: CLKSET with bit 7 resets the chip (top.tdf's nres flip-flop): the booter runs again from power-on
' and, with nothing on RX, starts reading the EEPROM. (Launched; the run stops while the booter reads.)
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
PUB main
  dira[16]~~
  outa[16]~~
  waitcnt(2000 + cnt)
  clkset($80, 0)
