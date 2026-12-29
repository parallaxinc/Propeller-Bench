{ addon leds
  DIN=P0
  ring 12 ccw @-0.5,-0.5
  ring 12 ccw @5.5,-0.5
  ring 12 ccw @11.5,-0.5
  ring 12 ccw @17.5,-0.5
  matrix 8x8 @-0.5,5.5
  arc 11 180 @11.5,7.5 rot 270
}
'' Dancer: swirling rings, a dancing man on the 8x8 matrix, and two bouncing glow balls on the arc.
'' One PASM cog sends the 123 pixels in hub RAM to the WS2812B string over and over; Spin only fills the pixels.
'' No waitcnt anywhere in the animation: it runs flat out.

CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000

  LEDPIN  = 0
  NLEDS   = 123
  MATRIX0 = 48                  ' first LED of the 8x8 matrix (after 4 rings of 12)
  ARC0    = 112                 ' first LED of the arc (after the matrix)
  BRIGHT  = 110                 ' palette brightness, 0..255

VAR
  long pix[NLEDS]               ' G<<16 | R<<8 | B, one long a LED
  long pal[256]                 ' colour wheel
  long t                        ' frame counter

PUB main
  makepal
  long[@d_mask] := |< LEDPIN
  cognew(@driver, @pix)
  repeat
    rings
    dancer
    arc
    t++

PRI makepal | h, k, f, q, rr, gg, bb
  repeat h from 0 to 255
    k := h / 43
    f := (h - k * 43) * 6                ' 0..252 across a sixth of the wheel
    q := BRIGHT * (255 - f) / 255
    f := BRIGHT * f / 255
    case k
      0:
        rr := BRIGHT
        gg := f
        bb := 0
      1:
        rr := q
        gg := BRIGHT
        bb := 0
      2:
        rr := 0
        gg := BRIGHT
        bb := f
      3:
        rr := 0
        gg := q
        bb := BRIGHT
      4:
        rr := f
        gg := 0
        bb := BRIGHT
      other:
        rr := BRIGHT
        gg := 0
        bb := q
    pal[h] := (gg << 16) | (rr << 8) | bb

PRI rings | r, j, b, s
  ' four rings: colour wheels turning at different speeds and directions
  repeat r from 0 to 3
    b := lookup(r + 1: t * 2, 64 - t * 2, t * 3, 128 - t * 3)
    s := lookup(r + 1: 21, 21, 43, -43)
    repeat j from 0 to 11
      pix[r * 12 + j] := pal[(b + j * s) & 255]

PRI dancer | beat, k, x, y, row, idx, c
  ' a stick man changes pose every 16 frames on a dim colour checker floor
  beat := t >> 4
  k := lookup((beat & 7) + 1: 0, 2, 1, 3, 0, 1, 2, 3)
  repeat y from 0 to 7
    row := byte[@poses + k * 8 + y]
    repeat x from 0 to 7
      if y & 1
        idx := MATRIX0 + y * 8 + 7 - x     ' odd rows run right to left (zigzag)
      else
        idx := MATRIX0 + y * 8 + x
      if row & ($80 >> x)
        c := $707070
      elseif (x + y + beat) & 1
        c := (pal[(t * 3 + x * 12 + y * 12) & 255] >> 2) & $003F3F3F
      else
        c := 0
      pix[idx] := c

PRI arc | i, p
  ' two glowing balls bounce along the arc in opposite directions and cross in the middle
  p := (t >> 1) // 20
  if p > 10
    p := 20 - p
  repeat i from 0 to 10
    pix[ARC0 + i] := glow(i, p, t * 3) | glow(i, 10 - p, t * 3 + 128)

PRI glow(i, p, hue) | d
  d := ||(i - p)
  if d > 3
    return 0
  return (pal[hue & 255] >> d) & (($FF >> d) * $010101)

DAT
              org    0
driver        or     dira, d_mask
:frame        mov    d_ptr, par
              mov    d_n, #NLEDS
:led          rdlong d_col, d_ptr
              add    d_ptr, #4
              shl    d_col, #8
              mov    d_bits, #24
:bit          shl    d_col, #1 wc         ' next bit into C
              or     outa, d_mask         ' rise
              nop
              nop
              nop
              nop
              nop
              nop
              nop
              if_nc  andn outa, d_mask    ' a 0 falls after 0.4 us
              nop
              nop
              nop
              nop
              nop
              nop
              nop
              andn   outa, d_mask         ' a 1 falls after 0.8 us
              nop
              nop
              nop
              nop
              nop
              nop
              djnz   d_bits, #:bit        ' 25 instructions = 1.25 us a bit
              djnz   d_n, #:led
              mov    d_t, cnt
              add    d_t, d_reset
              waitcnt d_t, #0             ' reset low, over 50 us
              jmp    #:frame

d_mask        long  1
d_reset       long  6000
d_ptr         res   1
d_n           res   1
d_col         res   1
d_bits        res   1
d_t           res   1
              fit   496

poses         byte  $18, $18, $3C, $5A, $18, $18, $24, $24     ' standing, arms down
              byte  $99, $5A, $3C, $18, $18, $24, $42, $81     ' arms up, legs wide
              byte  $98, $58, $3C, $1A, $18, $28, $24, $24     ' left arm up
              byte  $19, $1A, $3C, $58, $18, $14, $24, $24     ' right arm up
