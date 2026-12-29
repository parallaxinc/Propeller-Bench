' pll_sync2_p1.spin - the same question for six settings, ten synchronised starts each:
' set 0: 114.5 MHz VCO (NTSC x 16) undivided; 1: 141.9 MHz (PAL x 16) undivided; 2, 3, 4: 114.5 MHz divided by 2, 4, 8;
' 5: 141.9 MHz divided by 2. (A divider out of phase would put the cogs a whole VCO clock apart.)
' Two cogs each run their video generator in VGA mode from their own PLLA (16 x 7.159 MHz, undivided), each sending
' the same square wave - 16 pixels high, 16 low, a pixel 8 PLL clocks - one on P8, the other on P9. The Spin cog's
' counter A counts the clocks on which P8 and P9 DIFFER, counter B the clocks P8 is high. If the two are in step the
' pins never differ; d PLL clocks apart, they differ for d / 128 of the time.
' "sync": started by the recipe of Chip's 1600x1200 VGA driver (VCFG and FRQA set with the counter off, VSCL = 1, all
' cogs WAITCNT to one clock, start the counter, WAITCNT 3 ms, set VSCL). "free": each cog starts when it starts.
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
  BAUD     = 115_200
  PIN_A    = 8
  PIN_B    = 9
  TRIALS   = 10

VAR
  long  txreq
  long  parA[5], parB[5]                  ' VCFG, the shared clock, sync?, FRQA, CTRA
  byte  buf[80]
  long  n

PUB main | trial, how, a, b, d, h, set, worst
  bitticks := clkfreq / BAUD
  cognew(@tx, @txreq)
  waitcnt(clkfreq / 2 + cnt)
  out(string("PLL sync test: P8 and P9, differ / high clocks in 5,000,000", 13, 10))
  ctra := %10110 << 26 | PIN_B << 9 | PIN_A    ' counts clocks where A <> B
  ctrb := %11010 << 26 | PIN_A                 ' counts clocks where A is high
  frqa := 1
  frqb := 1
  how := 1
  repeat set from 0 to 5
    worst := 0
    repeat trial from 1 to TRIALS
      parA[3] := parB[3] := frqs[set]
      parA[4] := parB[4] := ctrs[set]
      parA[0] := %01 << 29 | 1 << 9 | %0000_0001
      parB[0] := %01 << 29 | 1 << 9 | %0000_0010
      parA[1] := parB[1] := cnt + clkfreq / 50
      parA[2] := parB[2] := how
      a := cognew(@vid, @parA)
      if how == 0
        waitcnt(clkfreq / 997 * trial + cnt)   ' "free": the second cog starts some odd time later
      b := cognew(@vid, @parB)
      waitcnt(clkfreq / 10 + cnt)
      phsa := 0
      phsb := 0
      waitcnt(5_000_000 + cnt)
      d := phsa
      h := phsb
      n := 0
      str(string("set "))
      dec(set)
      str(string(" trial "))
      dec(trial)
      str(string(": differ "))
      dec(d)
      str(string(" high "))
      dec(h)
      str(string(" apart "))
      dec(d / (h / 6400))                      ' PLL clocks apart x 100 (h = half the clocks: d / 2h x 128 x 100)
      buf[n++] := 13
      buf[n++] := 10
      buf[n] := 0
      out(@buf)
      cogstop(a)
      cogstop(b)
      waitcnt(clkfreq / 100 + cnt)
  out(string("done", 13, 10))
  repeat

PRI out(s)
  repeat while txreq
  txreq := s
  repeat while txreq

PRI str(s)
  repeat while byte[s]
    buf[n++] := byte[s++]

PRI dec(v) | div, z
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
frqs    long    384350718, 476056215, 384350718, 384350718, 384350718, 476056215
ctrs    long    %00001_111 << 23, %00001_111 << 23, %00001_110 << 23, %00001_101 << 23, %00001_100 << 23, %00001_110 << 23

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

DAT
        org     0
vid     mov     p, par
        rdlong  v_vcfg, p
        add     p, #4
        rdlong  v_at, p
        add     p, #4
        rdlong  v_how, p wz             ' z: free
        add     p, #4
        rdlong  v_frq, p
        add     p, #4
        rdlong  v_ctra, p
        mov     v_pins, v_vcfg
        and     v_pins, #$FF
        shl     v_pins, #8
        mov     frqa, v_frq             ' the counter is still off
        mov     vcfg, v_vcfg
        mov     dira, v_pins
        mov     vscl, #1                ' the shifter reloads every pixel clock: no frame to be out of step with
if_nz   waitcnt v_at, v_settle          ' every cog: the same clock
        mov     ctra, v_ctra            ' the PLLs start together
if_z    mov     v_at, cnt
if_z    add     v_at, v_settle
        waitcnt v_at, #0                ' 3 ms for the PLL to settle
        mov     vscl, v_vscl            ' ... and the frames begin on the same clock
:loop   waitvid v_colors, v_pixels
        jmp     #:loop
v_frq     long  384350718
v_ctra    long  %00001_111 << 23
v_vscl    long  8 << 12 | 256
v_colors  long  $0000_FF00
v_pixels  long  $0000_FFFF
v_settle  long  240_000
p         res   1
v_vcfg    res   1
v_at      res   1
v_how     res   1
v_pins    res   1
