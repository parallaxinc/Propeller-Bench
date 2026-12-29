CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
  N = 4
  #0, RED, GREEN, BLUE
  MASK = |< 17 | (%1010 >< 4) << 8
  HALF = round(float(N) * 1.25) + (5 => 3)
OBJ
  led : "p1ed_led"
VAR
  long total
  byte buf[8]
  word w[3]
PUB main | i, sq[N], last
  dira[16..19]~~
  repeat i from 0 to N - 1
    sq[i] := i * i
    buf[i] := 10 + i
    w[i // 3] := 1000 * i
  last := 77
  total := outer(3)
  cognew(@entry, 0)
  repeat
    waitcnt(clkfreq / 100 + cnt)
PRI outer(x) : r | k
  k := x + 1
  r := inner(k) + led#MASK
PRI inner(y) | j
  j := y * 2
  tbl[1] := j
  return j + tbl[y - 3]
DAT
tbl     long    5, 6, 7
        org     0
entry   mov     dira, pinmask
:loop   xor     outa, pinmask wz, nr
        if_nz   add     t1, #1
        jmp     #:loop
pinmask long    |< 20
t1      res     1
        fit     496
