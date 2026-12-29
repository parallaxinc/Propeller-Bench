' tests: Spin line stepping on the Virtual P1 - statements, a call into a method, a call into another object,
' if / elseif, a counted loop, a PASM cog beside it.
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
OBJ
  led : "spinstep_led"
VAR
  long count
PUB main | i
  dira[16..17]~~
  cognew(@blink, 0)
  repeat
    repeat i from 0 to 2
      count := plus(count, i)
    led.toggle(16)
    if count > 20
      count := 0
    elseif count == 6
      outa[17]~~
    waitcnt(clkfreq / 1000 + cnt)

PRI plus(a, b)
  result := a + b
  return

DAT
              org     0
blink         or      dira, pin
:loop         xor     outa, pin
              mov     t, cnt
              add     t, delay
              waitcnt t, #0
              jmp     #:loop
pin           long    1 << 18
delay         long    8_000
t             res     1
