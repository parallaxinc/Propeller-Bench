' a program for the debug interpreter: prints through a small PASM transmitter; Spin of many kinds
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
  BAUD     = 115_200
OBJ
  ser : "FullDuplexSerial"
VAR
  long  txreq
  byte  buf[100]
  long  n
  long  stk[40]
  long  shared
PUB main | i, j
  bitticks := clkfreq / BAUD
  ser.start(31, 30, 0, 115200)
  n := 0
  str(string("size "))
  dec(strsize(string("hello there")))
  str(string(" same "))
  dec(strcomp(string("abc"), string("abc")))
  str(string(" differ "))
  dec(strcomp(string("abc"), string("abd")))
  str(string(" short "))
  dec(strcomp(string("ab"), string("abc")))
  str(string(" empty "))
  dec(strsize(@nul))
  line
  cognew(worker(7), @stk)
  repeat until shared
  str(string("worker says "))
  dec(shared)
  str(string(" look "))
  dec(lookup(3: 10, 20, 30, 40))
  dec(lookdown(30: 10, 20, 30, 40))
  str(string(" math "))
  dec(1000 * 1000 / 7 // 13)
  dec(^^1_000_000)
  dec(>| $1234)
  dec(-5 #> -3)
  i := 0
  repeat j from 1 to 10
    case j
      1, 3..5: i += j
      other: i -= 1
  dec(i)
  dec(sum3(1, 2, 3))
  line
  str(string("done"))
  line
  repeat
    i++

PUB worker(k) | q
  q := k * 6
  shared := q

PRI sum3(a, b, c) : r
  r := a + b + c

PRI line
  buf[n++] := 13
  buf[n++] := 10
  buf[n] := 0
  ser.str(@buf)
  n := 0

PRI str(s)
  repeat while byte[s]
    buf[n++] := byte[s++]

PRI dec(v) | div, z
  buf[n++] := " "
  if v < 0
    buf[n++] := "-"
    -v
  div := 1_000_000_000
  z := 0
  repeat 10
    if v => div or z or div == 1
      buf[n++] := v / div + "0"
      v //= div
      z := 1
    div /= 10

DAT
nul     byte    0

DAT
        org     0
tx      or      outa, txmask
        or      dira, txmask
:idle   rdlong  ptr, par wz
if_z    jmp     #:idle
:next   rdbyte  ch, ptr wz
        add     ptr, #1
if_z    jmp     #:done
        or      ch, #$100
        shl     ch, #1
        mov     bits, #10
        mov     t, cnt
        add     t, bitticks
:bit    shr     ch, #1 wc
        muxc    outa, txmask
        waitcnt t, bitticks
        djnz    bits, #:bit
        jmp     #:next
:done   wrlong  zero, par
        jmp     #:idle
txmask    long  1 << 30
bitticks  long  0
zero      long  0
t         res   1
ptr       res   1
ch        res   1
bits      res   1
