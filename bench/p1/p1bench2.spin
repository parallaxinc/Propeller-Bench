' p1bench2 - the ROM's code region ($F000..$FFFF: booter, interpreter) as hex, 32 bytes a line, to compare with
' hub_rom_high.hex: p1bench1 found it differs (the font, log, antilog and sine tables match)
' Prints on P30 at 115200 (a small PASM transmitter: the P1 has no DEBUG). Assumes a 5 MHz crystal: with another
' crystal the text comes out at the wrong rate (garbled) - that is itself the answer.
' The ROM sums are compared with hub_rom_low.hex / hub_rom_high.hex of github.com/parallaxinc/Propeller_1_Design.
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000

VAR
  long txreg

PUB main | a, i
  bitticks := clkfreq / 115_200
  cognew(@txentry, @txreg)
  waitcnt(clkfreq / 5 + cnt)
  str(string("BENCH START p1bench2", 13, 10))
  a := $F000
  repeat while a < $1_0000
    str(string("BENCH "))
    hex(a, 4)
    tx(" ")
    repeat i from 0 to 31
      hex(byte[a + i], 2)
    crlf
    a += 32
  str(string("BENCH DONE", 13, 10))
  repeat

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
