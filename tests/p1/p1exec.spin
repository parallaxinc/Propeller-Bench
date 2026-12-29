' the P1 Executor window's test program (tests/p1-exec-checks.js): cog 0 is Spin, three calls deep in a WAITCNT;
' cog 1 is PASM, toggling P16 between WAITCNTs
CON _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
VAR long total
PUB main | i
  cognew(@blink, 0)
  repeat i from 1 to 3
    total := outer(i, 10)
  repeat
PRI outer(a, b) | t
  t := a + b
  return inner(t) * 2
PRI inner(x) | k
  k := x
  waitcnt(clkfreq / 10 + cnt)
  return k + 1
DAT
        org 0
blink   mov dira, pin
        mov t1, cnt
        add t1, dly
:loop   waitcnt t1, dly
        xor outa, pin
        jmp #:loop
pin     long 1 << 16
dly     long 8_000_000
t1      res 1
