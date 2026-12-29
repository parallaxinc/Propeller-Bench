'' tx_serial.spin - minimal 8N1 serial transmitter in one cog
''   start(pin, baud)   tx(char)   str(@zstring)   dec(value)
CON
  _clkmode = xtal1 + pll16x           ' used only when this file is the top object
  _xinfreq = 5_000_000

VAR
  long  cog
  long  txchar                        ' mailbox: 0 = empty, else $100 | character

PUB demo | n                          ' runs when compiled as the top object
  start(30, 115_200)
  waitcnt(clkfreq + cnt)
  n := 0
  repeat
    str(string("count "))
    dec(n++)
    tx(13)
    tx(10)
    waitcnt(clkfreq / 2 + cnt)

PUB start(pin, baud) : okay
  stop
  txmask   := |< pin
  bitticks := clkfreq / baud
  txchar   := 0
  okay := cog := cognew(@entry, @txchar) + 1

PUB stop
  if cog
    cogstop(cog~ - 1)

PUB tx(c)
  repeat while txchar                 ' wait for the cog to take the previous character
  txchar := c & $FF | $100            ' bit 8 = "valid", doubles as the stop bit

PUB str(p)
  repeat strsize(p)
    tx(byte[p++])

PUB dec(value) | div, started
  if value < 0
    -value
    tx("-")
  div := 1_000_000_000
  started := false
  repeat 10
    if value => div
      tx(value / div + "0")
      value //= div
      started := true
    elseif started or div == 1
      tx("0")
    div /= 10

DAT
              org     0
entry         or      outa, txmask            ' idle high
              or      dira, txmask
:wait         rdlong  txdata, par wz          ' anything to send?
        if_z  jmp     #:wait
              wrlong  zero, par               ' empty the mailbox (Spin may queue the next one)
              shl     txdata, #1              ' add start bit: [stop=1][8 data][start=0]
              mov     bits, #10
              mov     time, cnt
              add     time, bitticks
:bit          shr     txdata, #1 wc           ' LSB first
              muxc    outa, txmask
              waitcnt time, bitticks          ' hold one bit time
              djnz    bits, #:bit
              jmp     #:wait

zero          long    0
txmask        long    0                       ' patched by start
bitticks      long    0
txdata        res     1
bits          res     1
time          res     1
              fit     496
