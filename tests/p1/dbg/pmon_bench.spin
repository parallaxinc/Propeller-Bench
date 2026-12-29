' PASM monitor bench: this program plays the app's part through hub memory (the kernel's part of it is only watched: its "!" lines appear in the text)
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
  IO  = $20
  PS  = $PSPS
  PT  = $PTPT
  MON = $1E5
  MRA = $1EB
  MBP = $1EE
  MCP = $1EF
  BRK = $5CFC_0000 | MRA << 9 | MON
VAR
  long v
  long c
PUB main | i, x, o2, t, pc, w
  word[PT] := @entry
  word[PT][1] := 0
  str(string(13, "PMON 1", 13))
  c := cognew(@entry, @v)
  x := waitstop
  str(string("start cog "))
  dec(c)
  str(string(" box "))
  hex(x, 8)
  str(string(" image "))
  hex(long[PS + c * 16 + 8], 4)
  str(string(" entry "))
  hex(@entry, 4)
  str(string(" r0 "))
  hex(rreg(0), 8)
  str(string(13, "monitor"))
  repeat i from MON to MCP
    tx(" ")
    hex(rreg(i), 8)
  str(string(13, "slots at "))
  hex(PS + c * 16, 4)
  wreg(0, long[@entry])
  str(string(" r0 back "))
  hex(rreg(0), 8)
  o2 := rreg(2)
  wreg(2, BRK)
  str(string(" r2 was "))
  hex(o2, 8)
  str(string(" is "))
  hex(rreg(2), 8)
  go(0)
  x := waitstop
  str(string(13, "bp box "))
  hex(x, 8)
  state
  cmd(o2)                                  ' the wrlong under the breakpoint
  str(string(13, "after wrlong v "))
  dec(v)
  w := rreg(3)                               ' the CALL
  x := took(w)
  cmd($50FC_0000 | (w >> 9 & $1FF) << 9 | 4)      ' movs twice_ret, #4
  str(string(13, "call "))
  hex(w, 8)
  str(string(" took "))
  dec(x)
  str(string(" ret "))
  hex(rreg(14), 8)
  cmd(rreg(12))
  cmd(rreg(13))
  w := rreg(14)
  x := took(w)
  str(string(" ret took "))
  dec(x)
  state
  cmd(rreg(4))                               ' test count, #3 wz
  cmd(rreg(5))                               ' if_z xor outa, mask
  cmd(rreg(6))                               ' mov n, #3
  str(string(13, "djnz"))
  repeat 3
    cmd(rreg(7))
    x := took(rreg(8))
    tx(" ")
    dec(x)
  cmd(rreg(9))                               ' cmp acc, limit wc
  state
  cmd(rreg(10))
  str(string(13, "go"))
  pc := 11
  repeat 6
    t := cnt
    go(pc)
    x := waitstop
    t := cnt - t
    cmd(o2)
    pc := 3
    tx(" ")
    hex(x, 3)
    tx(":")
    dec(rreg(17))
    tx("/")
    dec(v)
    tx("/")
    dec(t / 80)
  wreg(2, o2)
  go(3)
  waitcnt(clkfreq / 10 + cnt)
  x := v
  waitcnt(clkfreq / 10 + cnt)
  str(string(13, "free "))
  dec(x)
  tx(" ")
  dec(v)
  str(string(" box "))
  hex(long[PS + c * 16], 8)
  str(string(" out "))
  hex(ina & $FF0000, 8)
  str(string(13, "BENCH DONE", 13))
  repeat

PRI state
  str(string(" | count acc dbl n "))
  dec(rreg(17))
  tx(" ")
  dec(rreg(18))
  tx(" ")
  dec(rreg(19))
  tx(" ")
  dec(rreg(20))
  str(string(" C"))
  dec(flag($0830_0000 | MCP << 9 | MBP))
  str(string(" Z"))
  dec(flag($0828_0000 | MCP << 9 | MBP))

PRI waitstop : x | t
  t := cnt
  repeat until (x := long[PS + c * 16]) or cnt - t > clkfreq
  if x == 0
    str(string(" [NO STOP] "))

PRI cmd(ins) : ok | a, t
  a := PS + c * 16 + 4
  long[a] := ins
  t := cnt
  repeat while long[a]
    if cnt - t > clkfreq / 4
      long[a] := 0
      str(string(" [NOT TAKEN] "))
      return false
  return true

PRI rreg(r)
  cmd($083C_0000 | r << 9 | MBP)
  return long[PS + c * 16]

PRI wreg(r, val)
  long[PS + c * 16] := val
  cmd($08BC_0000 | r << 9 | MBP)

PRI took(ins)
  long[PS + c * 16] := 0
  cmd(ins & !$1FF | $0040_0000 | MON)
  return long[PS + c * 16] <> 0

PRI flag(ins)
  long[PS + c * 16] := 0
  cmd(ins)
  return long[PS + c * 16] <> 0

PRI go(pc)
  long[PS + c * 16] := 0
  long[PS + c * 16 + 12] := 0
  cmd($5C7C_0000 | pc)

PRI tx(ch) | h
  h := long[IO]
  repeat while ((h + 1) & 127) == long[IO + 4]
  byte[IO + 16][h] := ch
  long[IO] := (h + 1) & 127

PRI str(p)
  repeat strsize(p)
    tx(byte[p++])

PRI dec(val) | d, z
  if val < 0
    -val
    tx("-")
  d := 1_000_000_000
  z~
  repeat 10
    if val => d
      tx(val / d + "0")
      val //= d
      z~~
    elseif z or d == 1
      tx("0")
    d /= 10

PRI hex(val, digits)
  val <<= (8 - digits) << 2
  repeat digits
    tx(lookupz((val <-= 4) & $F : "0".."9", "A".."F"))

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
