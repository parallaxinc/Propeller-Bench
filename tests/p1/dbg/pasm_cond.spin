CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
VAR
  long shared
PUB main
  cognew(@entry, @shared)
  repeat
DAT
        org 0
entry   mov     dira, mask
        mov     t, cnt
        add     t, delay
loop    test    one, #1  wc
  if_c  waitcnt t, delay
        add     count, #1
        wrlong  count, par
        xor     outa, mask
        jmp     #loop
mask    long    1 << 16
delay   long    8_000_000
one     long    1
count   long    0
t       res     1
