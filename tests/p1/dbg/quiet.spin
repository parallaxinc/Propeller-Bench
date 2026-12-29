' a program that leaves P30 and P31 alone
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
VAR
  long  count
  long  spare[4]
PUB main | i
  dira[16]~~
  repeat
    count++
    bump(3)
    !outa[16]

PUB bump(k) | q
  q := k * 2
  spare[0] += q
