' p1bench1 - the first P1 bench: is the loader right, is the board as assumed, is the ROM the one in the repository?
' Prints on P30 at 115200 (a small PASM transmitter: the P1 has no DEBUG). Assumes a 5 MHz crystal: with another
' crystal the text comes out at the wrong rate (garbled) - that is itself the answer.
' The ROM sums are compared with hub_rom_low.hex / hub_rom_high.hex of github.com/parallaxinc/Propeller_1_Design.
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000

VAR
  long txreg

PUB main | i, s, t
  bitticks := clkfreq / 115_200
  cognew(@txentry, @txreg)
  waitcnt(clkfreq / 5 + cnt)
  str(string("BENCH START p1bench1", 13, 10))
  str(string("BENCH clkfreq "))
  dec(clkfreq)
  str(string(" clkmode $"))
  hex(clkmode, 2)
  str(string(" version "))
  dec(byte[$FFFF])
  crlf
  ' the ROM in five parts: font, log, antilog, sine, booter + interpreter
  sum(string("font"), $8000, $C000)
  sum(string("log"), $C000, $D000)
  sum(string("antilog"), $D000, $E000)
  sum(string("sine"), $E000, $F002)
  sum(string("code"), $F002, $1_0000)
  ' a WAITCNT of 1 ms measured with CNT: Spin's own overhead is what is over 80_000
  t := cnt
  waitcnt(t + 80_000)
  i := cnt - t
  str(string("BENCH waitcnt 80000 took "))
  dec(i)
  crlf
  ' the pins as they read with everything an input
  str(string("BENCH ina $"))
  hex(ina, 8)
  crlf
  str(string("BENCH DONE", 13, 10))
  repeat

PRI sum(name, a, b) | s, x
  s := 0
  x := 0
  repeat while a < b
    s += byte[a]
    x := (x <- 1) ^ byte[a]
    a++
  str(string("BENCH rom "))
  str(name)
  str(string(" sum $"))
  hex(s, 8)
  str(string(" rolxor $"))
  hex(x, 8)
  crlf

PRI crlf
  tx(13)
  tx(10)

PRI tx(c)
  txreg := c | $100
  repeat while txreg

PRI str(p)
  repeat strsize(p)
    tx(byte[p++])

PRI dec(v) | d, z
  if v < 0
    tx("-")
    -v
  d := 1_000_000_000
  z := false
  repeat 10
    if v => d
      tx(v / d + "0")
      v //= d
      z := true
    elseif z or d == 1
      tx("0")
    d /= 10

PRI hex(v, n)
  v <<= (8 - n) << 2
  repeat n
    tx(lookupz((v <-= 4) & $F : "0".."9", "A".."F"))

DAT
              org
txentry       or      outa, txmask
              or      dira, txmask
:wait         rdlong  txd, par        wz
        if_z  jmp     #:wait
              shl     txd, #1                   ' start bit, 8 data bits, the stop bit Spin put in bit 8
              mov     txn, #10
              mov     txt, cnt
              add     txt, bitticks
:bit          shr     txd, #1         wc
              muxc    outa, txmask
              waitcnt txt, bitticks
              djnz    txn, #:bit
              wrlong  txzero, par
              jmp     #:wait
txmask        long    1 << 30
bitticks      long    0
txzero        long    0
txd           res     1
txn           res     1
txt           res     1
