' tests/p1rtl: long WAITCNTs with nothing else moving - three cogs blinking pins at their own rates (Spin in cog 0,
' PASM in cogs 1 and 2), a cog started and stopped between, CNT read after each wait. src/p1sim.js's run() jumps over
' these stretches; the RTL steps through them.
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
VAR
  long stack[20]
PUB main | i, t
  cognew(@blink, $0105_0000 + 3000)
  cognew(@blink, $0208_0000 + 7777)
  dira[16]~~
  t := cnt
  repeat i from 1 to 12
    !outa[16]
    waitcnt(cnt + 9000 + i * 313)
    long[$7000][i] := cnt
    if i == 6
      cognew(spinner, @stack)
  long[$7FFC] := cnt | 1
  repeat

PRI spinner
  dira[20]~~
  repeat 3
    !outa[20]
    waitcnt(cnt + 5000)
  cogstop(cogid)

DAT
              org     0
blink         mov     bpin, par
              shr     bpin, #16
              and     bpin, #31
              mov     bmask, #1
              shl     bmask, bpin
              mov     bper, par
              and     bper, hffff
              or      dira, bmask
              mov     bt, cnt
              add     bt, bper
:loop         xor     outa, bmask
              waitcnt bt, bper
              jmp     #:loop
hffff         long    $FFFF
bpin          res     1
bmask         res     1
bper          res     1
bt            res     1
