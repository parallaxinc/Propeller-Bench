' a board's node, a P1 (tests/board-checks.js): its letter is "A" plus the number strapped on P4..P7; asked "?" and
' its letter on the bus, it answers its letter, ":" and "K"
CON _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
  BUS = 0
  BT = 80_000_000 / 9600
VAR long id
PUB go | c
  id := "A" + ina[7..4]
  repeat
    c := rx
    if c == "?"
      c := rx
      if c == id
        waitcnt(BT + cnt)
        tx(id)
        tx(":")
        tx("K")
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
PRI rx : c | i, t
  repeat while ina[BUS]
  t := cnt + BT + BT / 2
  repeat i from 0 to 7
    waitcnt(t)
    c |= ina[BUS] << i
    t += BT
  waitcnt(t)
