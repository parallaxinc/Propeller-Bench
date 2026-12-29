{{ P1 SPEED TEST - ten small tests, each timed with CNT, reported over the serial port (P30, 115200 baud).

   Load this file as it is (Spin bytecode) and note the report; then load P1_speed_test_pasm.spin, which is this
   same program compiled to PASM by Compile_Spin_to_PASM, and compare: every "value" must be the same in
   both, and the "clocks" say how much faster the compiled form is.

   The tests run again on every pass and the report is sent again every second, so the terminal can be opened
   at any time. Board: a 5 MHz crystal (80 MHz). It needs no other file: its serial sender is the small PASM
   program at the end, in a cog of its own. }}
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
  TESTS = 10
  NAMELEN = 20
VAR
  long t, flags[70], arr[40], val[TESTS], el[TESTS], pass, txreq
  byte str[32], buf[64]
PUB main
  cognew(@txdrv, @txreq)
  repeat
    pass++
    run_tests
    report
    waitcnt(clkfreq + cnt)
PRI run_tests | i, j, k, n, a, b, c
  ' 1: sieve of 2240 bits
  t := cnt
  n := 0
  longfill(@flags, -1, 70)
  repeat i from 2 to 2239
    if flags[i >> 5] & |< (i & 31)
      n++
      k := i + i
      repeat while k < 2240
        flags[k >> 5] &= !(|< (k & 31))
        k += i
  val[0] := n
  el[0] := cnt - t
  ' 2: fibonacci by loop, 30 times 40 steps
  t := cnt
  repeat j from 1 to 30
    a := 0
    b := 1
    repeat 40
      c := a + b
      a := b
      b := c
  val[1] := b
  el[1] := cnt - t
  ' 3: bubble sort of 40 longs
  t := cnt
  repeat i from 0 to 39
    arr[i] := (i * 7919) // 101
  repeat i from 0 to 38
    repeat j from 0 to 38 - i
      if arr[j] > arr[j + 1]
        k := arr[j]
        arr[j] := arr[j + 1]
        arr[j + 1] := k
  val[2] := arr[0] + arr[20] * 1000 + arr[39] * 1000000
  el[2] := cnt - t
  ' 4: multiply and divide by variables
  t := cnt
  a := 1
  b := 1103
  c := 100003
  repeat i from 1 to 300
    a := (a * b + i) // c + i / 7
  val[3] := a
  el[3] := cnt - t
  ' 5: number to decimal text, 50 times, and its length
  t := cnt
  n := 0
  repeat i from 1 to 50
    n += dec(i * 98765)
  val[4] := n + str[0]
  el[4] := cnt - t
  ' 6: method calls
  t := cnt
  n := 0
  repeat i from 1 to 400
    n += mix(i, n)
  val[5] := n
  el[5] := cnt - t
  ' 7: recursion
  t := cnt
  val[6] := fib(15)
  el[6] := cnt - t
  ' 8: multiply and divide by constants
  t := cnt
  a := 7
  n := 0
  repeat i from 1 to 500
    a := a * 10 + i
    n += a / 8 + a // 16 + a * -7 + (a * 100) >> 3
    a &= $FFFF
  val[7] := n
  el[7] := cnt - t
  ' 9: bytes: fill, move, compare, length
  t := cnt
  n := 0
  repeat i from 1 to 100
    bytefill(@buf, "a" + i // 26, 40)
    buf[40] := 0
    bytemove(@buf + 3, @buf, 20)
    buf[i // 40] := "!"
    n += strsize(@buf) + strcomp(@buf, @buf + 3) + buf[i // 7]
  val[8] := n
  el[8] := cnt - t
  ' 10: ten waits of one millisecond (80,000 clocks each: what is over 800,000 is the loop's own time)
  t := cnt
  k := cnt
  repeat 10
    waitcnt(k += 80_000)
  val[9] := 10
  el[9] := cnt - t
PRI report | i, j, sum
  tx(13)
  text(string("P1 SPEED TEST  pass "))
  num(pass)
  if el[0] > 5_000_000
    text(string("  running as SPIN BYTECODE"))
  else
    text(string("  running as COMPILED PASM"))
  tx(13)
  sum := 0
  repeat i from 0 to TESTS - 1
    if i < 9
      tx(" ")
    num(i + 1)
    tx(" ")
    repeat j from 0 to NAMELEN - 1
      tx(names[i * NAMELEN + j])
    text(string(" value "))
    num(val[i])
    text(string("  clocks "))
    num(el[i])
    tx(13)
    sum += el[i]
  text(string("   total clocks "))
  num(sum)
  tx(13)
PRI tx(ch)
  repeat while txreq
  txreq := ch | $100
PRI text(p)
  repeat strsize(p)
    tx(byte[p++])
PRI num(v)
  if v < 0
    tx("-")
    v := -v
  dec(v)
  text(@str)
PRI dec(v) | d, p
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
  return strsize(@str)
PRI mix(x, y)
  return (x ^ y >> 3) + (x & 15)
PRI fib(x)
  if x < 2
    return x
  return fib(x - 1) + fib(x - 2)
DAT
names   byte "sieve of 2240 bits  "
        byte "fibonacci loop      "
        byte "bubble sort of 40   "
        byte "multiply and divide "
        byte "number to text      "
        byte "method calls        "
        byte "recursion fib(15)   "
        byte "constant mul / div  "
        byte "byte fill move comp "
        byte "ten 1 ms waits      "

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
