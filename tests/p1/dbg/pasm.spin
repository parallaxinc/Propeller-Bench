CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
VAR
  long shared
  long spins
PUB main
  cognew(@entry, @shared)
  repeat
    spins++
DAT
        org 0
entry   mov     dira, mask
loop    add     count, #1
        wrlong  count, par
        call    #twice
        test    count, #3  wz
  if_z  xor     outa, mask
        mov     n, #3
:in     add     acc, n
        djnz    n, #:in
        cmp     acc, limit  wc
  if_nc mov     acc, #0
        jmp     #loop
twice   add     dbl, count
        add     dbl, count
twice_ret ret
mask    long    1 << 16
limit   long    1000
count   long    0
acc     long    0
dbl     long    0
n       res     1
