{ addon leds A
  DIN=P0
  ring 12, line 8
}
{ addon leds B
  DIN=P2
  matrix 8x8
}
' Two strings of addressable LEDs on the Virtual P1 (the leds add-on: Tools, Add-ons...): string A on P0 - a ring of 12 then a line of 8 -
' and string B on P2 - an 8x8 matrix wired zig-zag. A WS2812B driver in PASM (its own cog): each bit a high of 0.4 us
' (a 0, 32 clocks at 80 MHz) or 0.8 us (a 1), 1.25 us a bit, G R B most significant first; the Spin side waits 300 us
' after each string to show it. The first 20 ms hold a test frame (string A: LED k red 10k, green 255-10k, blue k;
' string B: the diagonal white, the rest dim blue), then a rainbow turns round the ring and a dot runs through the matrix.
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
  PIN_A = 0
  PIN_B = 2
  NA = 20
  NB = 64
VAR
  long cmd[3], a[NA], b[NB]
PUB main | f, k
  cognew(@drv, @cmd)
  repeat k from 0 to NA - 1
    a[k] := grb((k * 10) << 16 | (255 - k * 10) << 8 | k)
  repeat k from 0 to NB - 1
    if k // 9 == 0
      b[k] := grb($FFFFFF)
    else
      b[k] := grb($000010)
  show(PIN_A, @a, NA)
  show(PIN_B, @b, NB)
  waitcnt(cnt + clkfreq / 50)
  f := 0
  repeat
    repeat k from 0 to NA - 1
      a[k] := grb(wheel((k * 256 / NA + f * 6) & 255))
    repeat k from 0 to NB - 1
      if k == f // NB
        b[k] := grb($FF8000)
      else
        b[k] := grb($000004)
    show(PIN_A, @a, NA)
    show(PIN_B, @b, NB)
    f++

' $RRGGBB to G R B in the top 24 bits, the order the bits go out
PRI grb(c)
  return (c >> 8 & $FF) << 24 | (c >> 16 & $FF) << 16 | (c & $FF) << 8

PRI wheel(p)
  if p < 85
    return (255 - p * 3) << 16 | (p * 3) << 8
  if p < 170
    p -= 85
    return (255 - p * 3) << 8 | p * 3
  p -= 170
  return (p * 3) << 16 | (255 - p * 3)

PRI show(pin, adr, n)
  cmd[1] := pin
  cmd[2] := n
  cmd[0] := adr                                  ' (last: the driver starts on it)
  repeat while cmd[0]
  waitcnt(cnt + clkfreq / 3333)                  ' 300 us low: the frame shows

DAT
        org     0
drv     mov     d_mb, par
:wait   rdlong  d_adr, d_mb  wz
  if_z  jmp     #:wait
        mov     d_t, d_mb
        add     d_t, #4
        rdlong  d_pin, d_t
        add     d_t, #4
        rdlong  d_n, d_t
        mov     d_mask, #1
        shl     d_mask, d_pin
        andn    outa, d_mask
        or      dira, d_mask
:pix    rdlong  d_c, d_adr
        add     d_adr, #4
        mov     d_bits, #24
        mov     d_tm, cnt                       ' (a hub read waits up to 23 clocks: the low between two LEDs
        add     d_tm, #24                       '  runs a little long - far short of the reset, as the parts allow)
:bit    shl     d_c, #1   wc
        waitcnt d_tm, #0
        or      outa, d_mask
  if_c  add     d_tm, d_t1h
  if_nc add     d_tm, d_t0h
        waitcnt d_tm, #0
        andn    outa, d_mask
  if_c  add     d_tm, d_t1l
  if_nc add     d_tm, d_t0l
        djnz    d_bits, #:bit
        djnz    d_n, #:pix
        waitcnt d_tm, #0
        wrlong  d_zero, d_mb
        jmp     #:wait
d_t0h     long    32                              ' 0.4 us
d_t1h     long    64                              ' 0.8 us
d_t0l     long    68                              ' 0.85 us
d_t1l     long    36                              ' 0.45 us
d_zero    long    0
d_mb      res     1
d_adr     res     1
d_t       res     1
d_pin     res     1
d_n       res     1
d_mask    res     1
d_tm      res     1
d_c       res     1
d_bits    res     1
