{{ P1 COG TEST - the counters, the video generator and several Spin cogs, each test reported over the serial
   port (P30, 115200 baud) with a value and the CNT clocks it took.

   Load this file as it is (Spin bytecode) and note the report; then load P1_cog_test_pasm.spin, which is this same
   program compiled to PASM by Compile_Spin_to_PASM: every "value" must be the same in both.

   It drives no pin but P30. The report is sent five times, a second apart, then the program stops.
   Board: a 5 MHz crystal (80 MHz). }}
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
  TESTS = 8
  NAMELEN = 20
  TXPIN = 30
VAR
  long t, val[TESTS], el[TESTS], pass, txreq
  long stk1[40], stk2[40], stk3[40]
  long total, done, tick, lck, answer
  byte str[16]
PUB main | i
  cognew(@txdrv, @txreq)
  lck := locknew
  repeat 5
    pass++
    run_tests
    report
    waitcnt(clkfreq + cnt)
  text(string(13, "P1 COG TEST  finished", 13))
PRI run_tests | a, b, c, d, k, id1, id2, id3
  ' 1: counter A in its "always" mode: PHSA gains FRQA on every clock - 80,000 clocks between two readings
  t := cnt
  frqa := 3
  phsa := 0
  ctra := %11111 << 26
  k := cnt
  waitcnt(k += 20_000)
  a := phsa
  waitcnt(k += 80_000)
  b := phsa
  ctra := 0
  val[0] := b - a
  el[0] := cnt - t
  ' 2: both counters at once, B seven times as fast as A
  t := cnt
  frqa := 1
  frqb := 7
  ctra := %11111 << 26
  ctrb := %11111 << 26
  k := cnt
  waitcnt(k += 20_000)
  a := phsa
  c := phsb
  waitcnt(k += 40_000)
  b := phsa
  d := phsb
  ctra := 0
  ctrb := 0
  val[1] := (d - c) * 1000 / (b - a) + (b - a)
  el[1] := cnt - t
  ' 3: counter A counts the rising edges of the serial pin while 16 letters are sent on it
  t := cnt
  repeat while txreq
  waitcnt(40_000 + cnt)
  frqa := 1
  phsa := 0
  ctra := %01010 << 26 | TXPIN
  text(string(13, "(edges on P30..)"))
  repeat while txreq
  waitcnt(40_000 + cnt)
  val[2] := phsa
  ctra := 0
  el[2] := cnt - t
  ' 4: counter A counts the clocks the serial pin is high over 100,000 clocks, with nothing being sent
  t := cnt
  frqa := 1
  ctra := %01000 << 26 | TXPIN
  k := cnt
  waitcnt(k += 20_000)
  a := phsa
  waitcnt(k += 100_000)
  b := phsa
  ctra := 0
  val[3] := b - a
  el[3] := cnt - t
  ' 5: the video generator: 20 frames of 4,000 pixel clocks at 20 MHz (16,000 clocks each), no pins driven
  t := cnt
  frqa := $1000_0000
  ctra := %00001 << 26 | %101 << 23
  vscl := 1 << 12 | 4000
  vcfg := %01 << 29
  waitcnt(clkfreq / 100 + cnt)
  waitvid(0, 0)
  k := cnt
  repeat 20
    waitvid(0, 0)
  a := cnt - k
  vcfg := 0
  ctra := 0
  val[4] := (a + 8_000) / 16_000
  el[4] := a
  ' 6: three more Spin cogs add into one total, each under the lock, and this cog waits for them
  t := cnt
  total := 0
  done := 0
  id1 := cognew(adder(1, 200), @stk1)
  id2 := cognew(adder(10, 150), @stk2)
  id3 := cognew(adder(100, 100), @stk3)
  repeat until done == 3
  val[5] := total + id1 * 1_000_000 + id2 * 10_000_000 + id3 * 100_000_000
  el[5] := cnt - t
  ' 7: a cog that counts until it is stopped, and one that works out an answer from its parameters
  t := cnt
  tick := 0
  answer := 0
  id1 := cognew(ticker, @stk1)
  id2 := cognew(power(3, 13, @answer), @stk2)
  repeat until answer
  repeat until tick > 50
  cogstop(id1)
  a := tick
  waitcnt(200_000 + cnt)
  val[6] := answer + (tick - a) + cogid * 10_000_000
  el[6] := cnt - t
  ' 8: this cog and another take turns: each waits for the other's number, 100 times
  t := cnt
  tick := 0
  id1 := cognew(pong, @stk1)
  repeat k from 0 to 198 step 2
    repeat until tick == k
    tick := k + 1
  repeat until tick == 200
  val[7] := tick + id1
  el[7] := cnt - t
PRI adder(amount, times)
  repeat times
    repeat until not lockset(lck)
    total += amount
    lockclr(lck)
  repeat until not lockset(lck)
  done++
  lockclr(lck)
PRI ticker
  repeat
    tick++
PRI power(base, n, p) | x
  x := 1
  repeat n
    x *= base
  long[p] := x
PRI pong | k
  repeat k from 1 to 199 step 2
    repeat until tick == k
    tick := k + 1
PRI report | i, j
  tx(13)
  text(string("P1 COG TEST  pass "))
  num(pass)
  if el[5] > 300_000
    text(string("  running as SPIN BYTECODE"))
  else
    text(string("  running as COMPILED PASM"))
  tx(13)
  repeat i from 0 to TESTS - 1
    num(i + 1)
    tx(" ")
    repeat j from 0 to NAMELEN - 1
      tx(names[i * NAMELEN + j])
    text(string(" value "))
    num(val[i])
    text(string("  clocks "))
    num(el[i])
    tx(13)
PRI tx(ch)
  repeat while txreq
  txreq := ch | $100
PRI text(p)
  repeat strsize(p)
    tx(byte[p++])
PRI num(v) | d, p
  if v < 0
    tx("-")
    v := -v
  p := 0
  d := 1_000_000_000
  repeat 10
    if v => d
      str[p++] := v / d + "0"
      v //= d
    elseif p or d == 1
      str[p++] := "0"
    d /= 10
  str[p] := 0
  text(@str)
DAT
names   byte "counter, always mode"
        byte "two counters at once"
        byte "edges on the pin    "
        byte "clocks the pin high "
        byte "video, 20 frames    "
        byte "three cogs, one lock"
        byte "stop a cog; an arg  "
        byte "two cogs take turns "

' the serial sender: a byte with bit 8 set, put in the long PAR points at, is sent on P30 (8N1); the long is then 0
        org     0
txdrv   or      outa, txmask
        or      dira, txmask
txwait  rdlong  txd, par  wz
  if_z  jmp     #txwait
        shl     txd, #1
        mov     txn, #10
        mov     txt, cnt
        add     txt, txbit
txloop  shr     txd, #1  wc
        muxc    outa, txmask
        waitcnt txt, txbit
        djnz    txn, #txloop
        wrlong  txzero, par
        jmp     #txwait
txmask  long    1 << 30
txbit   long    80_000_000 / 115_200
txzero  long    0
txd     res     1
txn     res     1
txt     res     1
