' a program for the debug interpreter: prints through a small PASM transmitter; Spin of many kinds
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
  BAUD     = 115_200
VAR
  long  txreq
  byte  buf[100]
  long  n
  long  stk[40]
  long  shared
  long  count, hits, atok, lastd, orig
PUB main | i, at
  bitticks := clkfreq / BAUD
  cognew(@tx, @txreq)
  at := @@0 + word[@@0 + 12]              ' the third method's first bytecode
  orig := byte[at]
  byte[at] := $3C                         ' a breakpoint there
  cognew(watcher(at), @stk)
  repeat i from 1 to 8
    tick
  n := 0
  str(string("ticks"))
  dec(count)
  str(string(" stops"))
  dec(hits)
  str(string(" at ok"))
  dec(atok)
  str(string(" dcurr moved"))
  dec(lastd <> 0)
  str(string(" this cog"))
  dec(cogid)
  line
  str(string("done"))
  line
  repeat

PUB watcher(at) | s
  s := long[$7FFC] + 32 * 0               ' cog 0's slot
  repeat
    if long[s]
      if long[s] == at + 1
        atok++
      lastd := long[s + 4]
      if ++hits == 5
        byte[at] := orig                  ' the fifth time: the breakpoint comes out
      long[s + 20] := $100 | orig

PUB tick
  count++

PRI line
  buf[n++] := 13
  buf[n++] := 10
  buf[n] := 0
  repeat while txreq
  txreq := @buf
  repeat while txreq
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
