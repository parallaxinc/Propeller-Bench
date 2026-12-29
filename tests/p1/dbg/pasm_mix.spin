CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
VAR
  long shared
  long spins
  long total
PUB main
  cognew(@entry, @shared)
  repeat
    spins++
    total := bump(total, spins)
    waitcnt(clkfreq / 50 + cnt)
PRI bump(sum, by) : r
  r := sum + by
  if r > 100_000
    r := 0
DAT
        org 0
entry   mov     dira, mask
        mov     t, cnt
        add     t, delay
loop    waitcnt t, delay
        add     count, #1
        wrlong  count, par
        xor     outa, mask
        jmp     #loop
mask    long    1 << 16
delay   long    8_000_000
count   long    0
t       res     1
