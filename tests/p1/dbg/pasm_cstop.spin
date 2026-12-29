CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
VAR
  long shared, ticks, c
PUB main
  c := cognew(@entry, @shared)
  waitcnt(clkfreq / 2 + cnt)
  cogstop(c)
  repeat
    ticks++
    waitcnt(clkfreq / 10 + cnt)
DAT
        org 0
entry   mov     dira, mask
loop    add     count, #1
        wrlong  count, par
        xor     outa, mask
        jmp     #loop
mask    long    1 << 16
count   long    0
