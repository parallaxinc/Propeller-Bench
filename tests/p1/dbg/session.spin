' for the real-P1 debugger's checks: methods, locals, a VAR, a second Spin cog, a child object; P30 / P31 left alone
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
OBJ
  led : "session_led"
VAR
  long  count, total
  long  stk[24]
  long  beats
  byte  name[8]
PUB main | i, sum
  dira[16..17]~~
  bytemove(@name, string("abc"), 4)
  cognew(heart(3), @stk)
  repeat
    sum := 0
    repeat i from 1 to 3
      sum := add2(sum, i)
    total := sum
    count++
    led.toggle(16)

PUB add2(a, b) | t
  t := a + b
  return twice(t) / 2

PUB twice(x)
  return x * 2

PUB heart(by) | k
  repeat
    k += by
    beats := k
    waitcnt(clkfreq / 1000 + cnt)
