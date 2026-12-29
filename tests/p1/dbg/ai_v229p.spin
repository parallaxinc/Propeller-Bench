' v229 on the QuickStart: the PASM debug build - two Spin cogs in idle, a PASM loop that blinks P16
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
VAR
  long beats
  long stk[40]
PUB main | i
  cognew(@entry, @beats)
  repeat i from 0 to 1
    cognew(idle(i + 1), @stk[i * 20])
  repeat
    beats++
PUB idle(id) | c
  repeat
    c += id
DAT
        org 0
entry   mov     dira, mask
loop    add     acc, #1
        add     acc2, #3
        test    acc, #$1FF  wz
  if_z  xor     outa, mask
        jmp     #loop
mask    long    1 << 16
acc     long    0
acc2    long    0
