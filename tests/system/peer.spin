' a peer of a system, a P1 (tests/system-checks.js): as peer.spin2
#ifndef _CHIP_ID
CON _CHIP_ID = 0
#endif
#ifndef ROLE
CON ROLE = 0
#endif
CON _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
  BUS = 0
  BT = 80_000_000 / 9600
PUB go
  waitcnt(80_000 * 20 * _CHIP_ID + 8_000 + cnt)
  tx("0" + _CHIP_ID)
#ifdef _CHIP_LOGGER
  tx("L")
#endif
  if ROLE
    tx("r")
    tx("0" + ROLE)
  repeat
PRI tx(c) | i, t
  outa[BUS]~
  t := cnt
  dira[BUS]~~
  waitcnt(t += BT)
  repeat i from 0 to 7
    dira[BUS] := ((c >> i) & 1) ^ 1
    waitcnt(t += BT)
  dira[BUS]~
  waitcnt(t += BT)
