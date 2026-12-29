{ breadboard
  r      P4 3V3 10k
  LEFT:  button P4 GND
  r      P5 3V3 10k
  RIGHT: button P5 GND
  r      P6 3V3 10k
  FIRE:  button P6 GND
  r      P7 3V3 10k
  START: button P7 GND
}
'' ============================================================================================
''  STAR SWARM for the Propeller 1 - a Galaxian-style shooter on a TV
''
''  NTSC video:  P0..P2 through 1.1 k, 560 and 270 ohm to the TV's video input (as on the Demo Board)
''  Sound:       P3, a duty-mode DAC: through 1 k to the audio input, with 100 nF from there to GND
''  Buttons:     P4 left, P5 right, P6 fire, P7 start - each to GND, with 10 k from the pin to 3.3 V
''
''  5 MHz crystal, 80 MHz. The picture is 160 x 200 pixels, 262 lines a frame, not interlaced.
''
''  Cogs:  the game (Spin)
''         video:  sync, colour burst and each line's 10 groups of 16 pixels, from a line buffer
''         render: builds the next scan line while the one before it is shown - the formation,
''                 12 moving things (ship, shot, divers, bombs, explosions), stars and 3 text rows
''         sound:  four voices (square or noise, with a slide and a fade), 22 kHz
'' ============================================================================================

CON
  _clkmode    = xtal1 + pll16x
  _xinfreq    = 5_000_000

  NOBJ        = 12                                  ' moving things the render cog draws
  O_SHIP      = 0
  O_SHOT      = 1
  O_DIVE      = 2                                   ' 3 divers
  O_BOMB      = 5                                   ' 4 bombs
  O_BOOM      = 9                                   ' 3 explosions
  MAXDIV      = 3
  MAXBOMB     = 4
  MAXEXP      = 3
  OFF         = $FF00                               ' an object's x | y << 8 when it is not shown

  FORM_Y      = 16                                  ' the formation: 10 columns 13 apart, 6 rows 10 apart
  SHIP_Y      = 176

  S_SHIP      = 8                                   ' sprite numbers
  S_BOOM      = 9
  S_SHOT      = 12
  S_BOMB      = 13

  #0, ST_ATTRACT, ST_PLAY, ST_DYING, ST_CLEAR, ST_OVER

  PAD_LEFT    = 1
  PAD_RIGHT   = 2
  PAD_FIRE    = 4
  PAD_START   = 8

VAR
  long  vline, fcount                               ' shared with the cogs: the first 38 longs stay in this order
  long  formx, anim, rowmask[6]                     ' the formation: its x, which wing picture, a bit a column
  long  oxy[NOBJ], osp[NOBJ]                        ' things: x | y << 8, palette << 16 | sprite address
  long  p_text, p_font, p_spr, p_lbuf
  long  voice[20]                                   ' sound: frequency, slide, volume, fade, kind for each voice
  long  lbuf[40]                                    ' two scan lines: 10 x (pixels, colours)
  long  score, hiscore, lives, stage, gstate, gtimer, frame, bonus, alive, rnd
  long  fdir, shipx, shotx, shoty, shoton, pads, padsold, padsnew
  long  dstat[MAXDIV], dslot[MAXDIV], dpx[MAXDIV], dpy[MAXDIV], dvx[MAXDIV], dside[MAXDIV], dtime[MAXDIV]
  long  bmbx[MAXBOMB], bmby[MAXBOMB], bmbon[MAXBOMB]
  long  expt[MAXEXP]
  byte  textbuf[60]                                 ' 3 rows of 20 letters: 0 space, 1..10 digits, 11..36 A..Z


PUB main | f

  setup
  repeat
    f := fcount                                     ' the render cog counts the frames: wait for the next
    repeat until fcount <> f
    frame++
    padsold := pads
    pads := !ina[7..4] & 15                         ' a pressed button reads low
    padsnew := pads & !padsold
    case gstate
      ST_ATTRACT: attract
      ST_PLAY:    play
      ST_DYING:   dying
      ST_CLEAR:   cleared
      ST_OVER:    gameover
    show


PRI setup | i

  p_text := @textbuf
  p_font := @font
  p_spr  := @sprites
  p_lbuf := @lbuf
  repeat i from 0 to NOBJ - 1
    oxy[i] := OFF
  osp[O_SHIP] := 4 << 16 | (@sprites + S_SHIP * 32)
  osp[O_SHOT] := 6 << 16 | (@sprites + S_SHOT * 32)
  repeat i from 0 to MAXBOMB - 1
    osp[O_BOMB + i] := 7 << 16 | (@sprites + S_BOMB * 32)
  rnd := cnt
  lives := 3
  stage := 1
  newstage
  gstate := ST_ATTRACT
  cognew(@render, @vline)
  cognew(@video, @vline)
  cognew(@sound, @voice)


PRI pstr(pos, s) | ch
' Put a string of capitals, digits and spaces into the text rows

  repeat while (ch := byte[s++])
    if ch => "A"
      textbuf[pos] := ch - "A" + 11
    elseif ch => "0"
      textbuf[pos] := ch - "0" + 1
    else
      textbuf[pos] := 0
    pos++


PRI pnum(pos, v, digits)

  pos += digits
  repeat digits
    textbuf[--pos] := v // 10 + 1
    v /= 10


PRI snd(v, hz, slide, amp, ms, kind) | p
' Start a voice: hz to begin with, sliding slide Hz a second, fading from amp (0..8000) to nothing in ms; kind 1 square, 2 noise

  p := @voice + v * 20
  long[p][0] := hz * 195226                         ' 2^32 / 22000 a Hz
  long[p][1] := slide * 8874 / 1000                 ' added 22,000 times a second
  long[p][2] := amp << 16
  long[p][3] := (amp << 16) / (ms * 22)
  long[p][4] := kind                                ' last: the cog takes the five when this is not 0


PRI kindof(slot)

  return lookupz(slot / 10 : 3, 2, 1, 0, 0, 0)


PRI newgame

  score := 0
  lives := 3
  stage := 1
  bonus := 0
  shipx := 74
  newstage
  gstate := ST_PLAY


PRI newstage | i

  rowmask[0] := %0001001000                         ' 2 chiefs
  rowmask[1] := %0011111100                         ' 6 raiders
  rowmask[2] := %0111111110                         ' 8 guards
  rowmask[3] := %1111111111                         ' 30 drones
  rowmask[4] := %1111111111
  rowmask[5] := %1111111111
  alive := 46
  formx := 14
  fdir := 1
  shoton := 0
  longfill(@dstat, 0, MAXDIV)
  longfill(@bmbon, 0, MAXBOMB)


PRI attract

  moveform
  if padsnew & PAD_START
    newgame


PRI play

  moveform
  moveship
  moveshot
  launch
  movedivers
  movebombs
  if (frame & 31) == 0                              ' the swarm's two-note drone
    if frame & 32
      snd(3, 98, 0, 1400, 420, 1)
    else
      snd(3, 131, 0, 1400, 420, 1)
  if alive == 0 and gstate == ST_PLAY
    gstate := ST_CLEAR
    gtimer := 100


PRI dying

  moveform
  movedivers
  movebombs
  if --gtimer == 0
    longfill(@bmbon, 0, MAXBOMB)
    if --lives == 0
      hiscore #>= score
      gstate := ST_OVER
      gtimer := 300
    else
      shipx := 74
      shoton := 0
      gstate := ST_PLAY


PRI cleared

  moveform
  moveship
  movebombs
  if --gtimer == 0
    stage++
    newstage
    gstate := ST_PLAY


PRI gameover

  moveform
  movedivers
  if --gtimer == 0 or padsnew & PAD_START
    stage := 1
    newstage
    gstate := ST_ATTRACT


PRI moveform

  if frame & 1
    formx += fdir
    if formx => 28
      fdir := -1
    elseif formx =< 2
      fdir := 1


PRI moveship

  if pads & PAD_LEFT
    shipx := shipx - 2 #> 0
  if pads & PAD_RIGHT
    shipx := shipx + 2 <# 148
  if pads & PAD_FIRE and not shoton and gstate == ST_PLAY
    shoton := 1
    shotx := shipx + 5
    shoty := SHIP_Y - 5
    snd(0, 1500, -6000, 3500, 170, 1)


PRI moveshot | cx, cy, c, r, i, ax, ay

  ifnot shoton
    return
  shoty -= 4
  if shoty < 12
    shoton := 0
    return
  cx := shotx - formx                               ' an alien in the formation?
  cy := shoty - FORM_Y
  if cx => 0 and cy => 0
    c := cx / 13
    r := cy / 10
    if c < 10 and r < 6 and cx // 13 < 12 and cy // 10 < 8
      if rowmask[r] & (1 << c)
        rowmask[r] &= !(1 << c)
        kill(r * 10 + c, formx + c * 13, FORM_Y + r * 10, 0)
        return
  repeat i from 0 to MAXDIV - 1                     ' a diving one?
    if dstat[i]
      ax := dpx[i] ~> 4
      ay := dpy[i] ~> 4
      if shotx => ax and shotx < ax + 12 and shoty => ay - 4 and shoty < ay + 8
        dstat[i] := 0
        kill(dslot[i], ax, ay, 1)
        return


PRI kill(slot, ax, ay, diving) | k

  alive--
  shoton := 0
  k := kindof(slot)
  if diving
    score += lookupz(k : 60, 80, 100, 150)
  else
    score += lookupz(k : 30, 40, 50, 60)
  if score => 5000 and not bonus                    ' an extra ship
    bonus := 1
    lives++
    snd(2, 600, 1800, 3000, 500, 1)
  boom(ax, ay)
  snd(1, 6000, -14000, 5000, 240, 2)


PRI boom(ax, ay) | i

  repeat i from 0 to MAXEXP - 1
    ifnot expt[i]
      expt[i] := 12
      oxy[O_BOOM + i] := (0 #> ax <# 148) | (0 #> ay <# 192) << 8
      quit


PRI shipdie

  gstate := ST_DYING
  gtimer := 150
  shoton := 0
  boom(shipx, SHIP_Y)
  boom(shipx - 7, SHIP_Y - 4)
  boom(shipx + 7, SHIP_Y - 4)
  snd(1, 3000, -2500, 8000, 1000, 2)
  snd(0, 400, -350, 5000, 1000, 1)


PRI launch | i, r, c, tries
' Now and then an alien leaves the formation and dives

  if alive == 0 or (?rnd & $FFFF) > (600 + stage * 250 <# 3000)
    return
  repeat i from 0 to (stage <# MAXDIV - 1)
    ifnot dstat[i]
      repeat tries from 1 to 12
        r := (?rnd & $7FFF) // 6
        c := (?rnd & $7FFF) // 10
        if rowmask[r] & (1 << c)
          rowmask[r] &= !(1 << c)
          dstat[i] := 1
          dslot[i] := r * 10 + c
          dpx[i] := (formx + c * 13) << 4
          dpy[i] := (FORM_Y + r * 10) << 4
          dside[i] := 1
          if c < 5
            dside[i] := -1
          dvx[i] := 0
          dtime[i] := 0
          snd(2, 1300, -1000, 2600, 900, 1)
          return
      return


PRI movedivers | i, ax, ay, hx, hy, s

  repeat i from 0 to MAXDIV - 1
    s := dslot[i]
    case dstat[i]
      1:                                            ' peel off: up, out and over
        dpx[i] += dside[i] * 14
        dpy[i] += (dtime[i] - 8) * 3
        if ++dtime[i] > 20
          dstat[i] := 2
      2:                                            ' dive, steering at the ship
        if dpx[i] < shipx << 4
          dvx[i]++
        else
          dvx[i]--
        dvx[i] := -20 #> dvx[i] <# 20
        dpx[i] += dvx[i]
        dpy[i] += 18 + stage * 2 <# 32
        ay := dpy[i] ~> 4
        if ay > 40 and ay < 140 and (?rnd & 63) == 0
          bomb((dpx[i] ~> 4) + 5, ay + 8)
        if ay > 200
          dpy[i] := 0                               ' off the bottom: come back in at the top
          dstat[i] := 3
      3:                                            ' back to its place
        hx := (formx + (s // 10) * 13) << 4
        hy := (FORM_Y + (s / 10) * 10) << 4
        dpx[i] += -16 #> hx - dpx[i] <# 16
        dpy[i] += 16
        if dpy[i] => hy
          rowmask[s / 10] |= 1 << (s // 10)
          dstat[i] := 0
    if dstat[i]
      dpx[i] := 0 #> dpx[i] <# 148 << 4
      dpy[i] #>= 0
      ax := dpx[i] ~> 4
      ay := dpy[i] ~> 4
      if gstate == ST_PLAY and ||(ax - shipx) < 10 and ||(ay - SHIP_Y) < 7
        dstat[i] := 0                               ' it rammed the ship
        kill(s, ax, ay, 1)
        shipdie


PRI bomb(ax, ay) | i

  repeat i from 0 to MAXBOMB - 1
    ifnot bmbon[i]
      bmbon[i] := 1
      bmbx[i] := ax
      bmby[i] := ay
      quit


PRI movebombs | i

  repeat i from 0 to MAXBOMB - 1
    if bmbon[i]
      bmby[i] += 2 + stage / 3 <# 4
      if bmby[i] > 199
        bmbon[i] := 0
      elseif gstate == ST_PLAY and ||(bmbx[i] - shipx - 6) < 6 and bmby[i] > SHIP_Y - 3 and bmby[i] < SHIP_Y + 7
        bmbon[i] := 0
        shipdie


PRI show | i, k
' Tell the render cog where everything is; it takes these when the picture's last line is out

  anim := frame >> 4 & 1

  if gstate == ST_PLAY or gstate == ST_CLEAR
    oxy[O_SHIP] := shipx | SHIP_Y << 8
    if shoton
      oxy[O_SHOT] := shotx | shoty << 8
    else
      oxy[O_SHOT] := (shipx + 5) | (SHIP_Y - 5) << 8 ' the next shot waits on the nose
  else
    oxy[O_SHIP] := OFF
    oxy[O_SHOT] := OFF

  repeat i from 0 to MAXDIV - 1
    if dstat[i]
      k := kindof(dslot[i])
      oxy[O_DIVE + i] := dpx[i] ~> 4 | (dpy[i] ~> 4) << 8
      osp[O_DIVE + i] := k << 16 | (@sprites + (k * 2 + (frame >> 2 & 1)) * 32)
    else
      oxy[O_DIVE + i] := OFF

  repeat i from 0 to MAXBOMB - 1
    if bmbon[i]
      oxy[O_BOMB + i] := bmbx[i] | bmby[i] << 8
    else
      oxy[O_BOMB + i] := OFF

  repeat i from 0 to MAXEXP - 1
    if expt[i]
      osp[O_BOOM + i] := 5 << 16 | (@sprites + (S_BOOM + 2 - (expt[i] - 1) / 4) * 32)
      expt[i]--
    else
      oxy[O_BOOM + i] := OFF

  pstr(0, string("SC         HI       "))
  pnum(3, score, 6)
  pnum(14, hiscore #> score, 6)
  pstr(40, string("SHIPS       STAGE   "))
  pnum(46, lives, 1)
  pnum(58, stage, 2)
  case gstate
    ST_ATTRACT:
      if frame & 64
        pstr(20, string("    PRESS START     "))
      else
        pstr(20, string("     STAR SWARM     "))
    ST_OVER:
      pstr(20, string("     GAME OVER      "))
    ST_CLEAR:
      pstr(20, string("    STAGE CLEAR     "))
    other:
      bytefill(@textbuf + 20, 0, 20)


DAT
' The sprites: 8 rows of 16 pixels, 2 bits a pixel, the leftmost in bits 1:0 (0 = nothing, 1..3 = a colour of its palette)

sprites         long    $00080020, $00021480, $00015540, $0005D750'0: drone_a
                long    $00255558, $00A1554A, $00804102, $00004100
                long    $00020080, $00021480, $00015540, $0005D750'1: drone_b
                long    $00055550, $00295568, $00284128, $00010040
                long    $00104104, $00045510, $00055550, $00159654'2: guard_a
                long    $00555555, $00455551, $00414141, $00010040
                long    $00044110, $00045510, $00055550, $00159654'3: guard_b
                long    $00155554, $00115544, $00114504, $00004100
                long    $00805502, $00A1554A, $00A9D76A, $00295568'4: raider_a
                long    $00055550, $00285528, $00A0140A, $00004100
                long    $00005500, $00215548, $0029D768, $00295568'5: raider_b
                long    $00295568, $00085520, $00001400, $00014140
                long    $00005500, $00815542, $00A1D74A, $00A9556A'6: chief_a
                long    $00A9556A, $00285528, $00204108, $00014140
                long    $00005500, $00015540, $0021D748, $00295568'7: chief_b
                long    $00295568, $00285528, $00084120, $00014140
                long    $00001400, $00001400, $00006900, $0030690C'8: ship
                long    $0031554C, $00155554, $00555555, $00507D05
                long    $00000000, $00000000, $00004100, $00001400'9: boom1
                long    $00001400, $00004100, $00000000, $00000000
                long    $00080020, $00004100, $00011440, $00085520'10: boom2
                long    $00085520, $00011440, $00004100, $00080020
                long    $00C20083, $000C0830, $00008308, $0020C003'11: boom3
                long    $00C00320, $0008C200, $000C080C, $00830083
                long    $00000001, $00000001, $00000001, $00000001'12: shot
                long    $00000001, $00000000, $00000000, $00000000
                long    $00000001, $00000001, $00000001, $00000001'13: bomb
                long    $00000000, $00000000, $00000000, $00000000

' The letters: space, 0..9, A..Z - 8 rows a letter, a word a row, 2 bits a pixel

font            word    $0000, $0000, $0000, $0000, $0000, $0000, $0000, $0000'space
                word    $0150, $0404, $0504, $0444, $0414, $0404, $0150, $0000'0
                word    $0040, $0050, $0040, $0040, $0040, $0040, $0150, $0000'1
                word    $0150, $0404, $0400, $0100, $0040, $0010, $0554, $0000'2
                word    $0154, $0400, $0400, $0150, $0400, $0400, $0154, $0000'3
                word    $0100, $0140, $0110, $0104, $0554, $0100, $0100, $0000'4
                word    $0554, $0004, $0154, $0400, $0400, $0404, $0150, $0000'5
                word    $0140, $0010, $0004, $0154, $0404, $0404, $0150, $0000'6
                word    $0554, $0400, $0100, $0040, $0010, $0010, $0010, $0000'7
                word    $0150, $0404, $0404, $0150, $0404, $0404, $0150, $0000'8
                word    $0150, $0404, $0404, $0550, $0400, $0100, $0050, $0000'9
                word    $0150, $0404, $0404, $0554, $0404, $0404, $0404, $0000'A
                word    $0154, $0404, $0404, $0154, $0404, $0404, $0154, $0000'B
                word    $0150, $0404, $0004, $0004, $0004, $0404, $0150, $0000'C
                word    $0054, $0104, $0404, $0404, $0404, $0104, $0054, $0000'D
                word    $0554, $0004, $0004, $0154, $0004, $0004, $0554, $0000'E
                word    $0554, $0004, $0004, $0154, $0004, $0004, $0004, $0000'F
                word    $0150, $0404, $0004, $0544, $0404, $0404, $0550, $0000'G
                word    $0404, $0404, $0404, $0554, $0404, $0404, $0404, $0000'H
                word    $0150, $0040, $0040, $0040, $0040, $0040, $0150, $0000'I
                word    $0540, $0100, $0100, $0100, $0100, $0104, $0050, $0000'J
                word    $0404, $0104, $0044, $0014, $0044, $0104, $0404, $0000'K
                word    $0004, $0004, $0004, $0004, $0004, $0004, $0554, $0000'L
                word    $0404, $0514, $0444, $0444, $0404, $0404, $0404, $0000'M
                word    $0404, $0414, $0444, $0504, $0404, $0404, $0404, $0000'N
                word    $0150, $0404, $0404, $0404, $0404, $0404, $0150, $0000'O
                word    $0154, $0404, $0404, $0154, $0004, $0004, $0004, $0000'P
                word    $0150, $0404, $0404, $0404, $0444, $0104, $0450, $0000'Q
                word    $0154, $0404, $0404, $0154, $0044, $0104, $0404, $0000'R
                word    $0550, $0004, $0004, $0150, $0400, $0400, $0154, $0000'S
                word    $0554, $0040, $0040, $0040, $0040, $0040, $0040, $0000'T
                word    $0404, $0404, $0404, $0404, $0404, $0404, $0150, $0000'U
                word    $0404, $0404, $0404, $0404, $0404, $0110, $0040, $0000'V
                word    $0404, $0404, $0404, $0444, $0444, $0514, $0404, $0000'W
                word    $0404, $0404, $0110, $0040, $0110, $0404, $0404, $0000'X
                word    $0404, $0404, $0110, $0040, $0040, $0040, $0040, $0000'Y
                word    $0554, $0400, $0100, $0040, $0010, $0004, $0554, $0000'Z


'' ============================================================================================
''  Video cog. PLLA runs at 16 x the colour subcarrier (57.27 MHz); a line is 3640 of its clocks:
''    656  front porch, sync, colour burst, back porch (one WAITVID: 16 pixels of 41 clocks)
''    212  border
''   2560  the picture: 10 WAITVIDs of 16 pixels, 16 clocks a pixel, 4 colours each
''    212  border
''  A frame is 3 lines of vertical sync, 31 blank, 200 of picture, 28 blank.
''  A colour byte: hue in bits 7..4, bit 3 colour on, brightness in bits 2..0 (0 sync, 2 black, 7 white).
'' ============================================================================================

                org     0

video           mov     v_pline, par                'where the render cog reads the line to build
                mov     v_a, par
                add     v_a, #37 * 4
                rdlong  v_buf, v_a                  'the two line buffers
                movi    ctra, #%00001_110           'counter A: PLL for the video generator, tap /2
                mov     frqa, v_frq
                mov     vscl, v_sblank
                mov     vcfg, v_vcfg
                or      dira, #%0111                'P0..P2
                mov     v_req, #255

vframe          mov     v_n, #3                     'vertical sync: 3 lines low, but for their ends
:vs             mov     vscl, v_svs
                waitvid v_csync, v_pvs
                djnz    v_n, #:vs
                mov     v_n, #30                    'blank lines above the picture
:top            call    #blank
                djnz    v_n, #:top
                mov     v_req, #0                   'during the last of them the render cog builds line 0
                call    #blank
                mov     v_y, #0

:line           add     v_req, #1                   'while this line shows, the next is built;
                cmp     v_req, #200 wz              'after the last: 255, the frame is over
        if_z    mov     v_req, #255
                mov     v_ptr, v_buf                'lines take the two buffers by turns
                test    v_y, #1 wz
        if_nz   add     v_ptr, #80
                mov     vscl, v_ssync
                waitvid v_csync, v_psync            'sync and burst
                wrlong  v_req, v_pline
                mov     vscl, v_sbord
                waitvid v_cblack, #0                'left border
                mov     vscl, v_spix
                mov     v_n, #10
:group          rdlong  v_pix, v_ptr                '16 pixels and their 4 colours
                add     v_ptr, #4
                rdlong  v_col, v_ptr
                add     v_ptr, #4
                waitvid v_col, v_pix
                djnz    v_n, #:group
                mov     vscl, v_sbord
                waitvid v_cblack, #0                'right border
                add     v_y, #1
                cmp     v_y, #200 wz
        if_nz   jmp     #:line

                mov     v_n, #28                    'blank lines below
:bot            call    #blank
                djnz    v_n, #:bot
                jmp     #vframe

blank           mov     vscl, v_ssync               'a line with no picture
                waitvid v_csync, v_psync
                wrlong  v_req, v_pline
                mov     vscl, v_sblank
                waitvid v_cblack, #0
blank_ret       ret

v_frq           long    384350718                   '2 x 3,579,545 Hz: x 16 in the PLL, / 2 at the tap
v_vcfg          long    %0_10_1_0_1_000 << 23 + %0000_0111'composite on the low pins, 4 colours, colour on, P0..P2
v_ssync         long    41 << 12 + 656
v_sbord         long    212 << 12 + 212
v_spix          long    16 << 12 + 256
v_sblank        long    187 << 12 + 2984
v_svs           long    228 << 12 + 3640
v_csync         long    $02_8A_02_00                'sync, black, burst
v_cblack        long    $02_02_02_02
v_psync         long    $5AA40005                   '2 black, 7 sync, 1 black, 4 burst, 2 black
v_pvs           long    $40000000                   '15 sync, 1 black
v_pline         res     1
v_buf           res     1
v_a             res     1
v_req           res     1
v_n             res     1
v_y             res     1
v_ptr           res     1
v_pix           res     1
v_col           res     1
                fit     496


'' ============================================================================================
''  Render cog. The video cog names a line; this builds it in cog registers - 10 groups of 16
''  pixels, each with its 4 colours - and copies it to the buffer that line will be shown from.
''  A sprite takes the groups it touches for its own colours. Line 255: the frame is over -
''  take the game's new positions and count the frame.
'' ============================================================================================

                org     0

render          mov     r_pline, par
                mov     r_pfc, par
                add     r_pfc, #4
                mov     r_pblk, par
                add     r_pblk, #8
                mov     r_a, par
                add     r_a, #34 * 4
                rdlong  r_ptext, r_a
                add     r_a, #4
                rdlong  r_pfont, r_a
                add     r_a, #4
                rdlong  r_pspr, r_a
                add     r_a, #4
                rdlong  r_pbuf, r_a
                mov     r_last, #254

rloop           rdlong  r_y, r_pline                'wait for the video cog to name another line
                cmp     r_y, r_last wz
        if_z    jmp     #rloop
                mov     r_last, r_y
                cmp     r_y, #255 wz
        if_z    jmp     #latch

                mov     lb_pix + 0, #0              'an empty line
                mov     lb_pix + 1, #0
                mov     lb_pix + 2, #0
                mov     lb_pix + 3, #0
                mov     lb_pix + 4, #0
                mov     lb_pix + 5, #0
                mov     lb_pix + 6, #0
                mov     lb_pix + 7, #0
                mov     lb_pix + 8, #0
                mov     lb_pix + 9, #0
                mov     lb_pix + 10, #0
                mov     lb_col + 0, r_cdef
                mov     lb_col + 1, r_cdef
                mov     lb_col + 2, r_cdef
                mov     lb_col + 3, r_cdef
                mov     lb_col + 4, r_cdef
                mov     lb_col + 5, r_cdef
                mov     lb_col + 6, r_cdef
                mov     lb_col + 7, r_cdef
                mov     lb_col + 8, r_cdef
                mov     lb_col + 9, r_cdef
                mov     lb_col + 10, r_cdef

r_star          mov     r_a, startab                'a star on this line?  (y << 8 | x, in order)
                mov     r_b, r_a
                shr     r_b, #8
                cmp     r_b, r_y wz
        if_nz   jmp     #:form
                add     r_star, #1                  'the next one
                mov     r_x, r_a
                and     r_x, #$FF
                mov     r_pat, #1
                mov     r_pal, r_cdef
                call    #draw

:form           mov     r_b, r_y                    'the formation: which row, which line of it
                sub     r_b, #FORM_Y wc
        if_c    jmp     #:text
                mov     r_row, #0
:div            cmpsub  r_b, #10 wc
        if_c    add     r_row, #1
        if_c    jmp     #:div
                cmp     r_row, #6 wc
        if_c    cmp     r_b, #8 wc
        if_nc   jmp     #:text
                mov     r_a, r_row
                add     r_a, #r_mask
                movs    :gm, r_a
                mov     r_a, r_row
                add     r_a, #rowspr
                movs    :gs, r_a
:gm             mov     r_m, 0-0 wz                 'the row's aliens, a bit each
:gs             mov     r_sp, 0-0                   'the row's sprite
        if_z    jmp     #:text
                mov     r_a, r_sp
                shr     r_a, #1
                add     r_a, #paltab
                movs    :gp, r_a
                add     r_sp, r_anim
:gp             mov     r_pal, 0-0
                shl     r_sp, #5                    '32 bytes a sprite, 4 a row
                add     r_sp, r_pspr
                shl     r_b, #2
                add     r_sp, r_b
                rdlong  r_fpat, r_sp
                mov     r_fx, r_formx
                mov     r_n, #10
:col            shr     r_m, #1 wc
        if_nc   jmp     #:ncol
                mov     r_x, r_fx
                mov     r_pat, r_fpat
                call    #draw
:ncol           add     r_fx, #13
                djnz    r_n, #:col

:text           mov     r_ty, #2                    'the three text rows
                mov     r_tp, r_ptext
                mov     r_tcol, r_ctext
                call    #trow
                mov     r_ty, #96
                mov     r_tp, r_ptext
                add     r_tp, #20
                mov     r_tcol, r_cmsg
                call    #trow
                mov     r_ty, #190
                mov     r_tp, r_ptext
                add     r_tp, #40
                mov     r_tcol, r_ctext
                call    #trow

                mov     r_n, #12                    'the moving things
                movs    :ox, #o_xy
                movs    :os, #o_sp
:ox             mov     r_a, 0-0                    'x | y << 8
                add     :ox, #1
:os             mov     r_sp, 0-0                   'palette << 16 | sprite address
                add     :os, #1
                mov     r_b, r_a
                shr     r_b, #8
                mov     r_dy, r_y
                sub     r_dy, r_b
                cmp     r_dy, #8 wc                 'one of its 8 lines?
        if_nc   jmp     #:next
                shl     r_dy, #2
                mov     r_b, r_sp
                and     r_b, r_ffff
                add     r_b, r_dy
                rdlong  r_pat, r_b wz
        if_z    jmp     #:next
                mov     r_x, r_a
                and     r_x, #$FF
                shr     r_sp, #16
                add     r_sp, #paltab
                movs    :op, r_sp
                nop
:op             mov     r_pal, 0-0
                call    #draw
:next           djnz    r_n, #:ox

                mov     r_p, r_pbuf                 'the line to the buffer it will be shown from
                test    r_y, #1 wz
        if_nz   add     r_p, #80
                movd    :c1, #lb_pix
                movd    :c2, #lb_col
                mov     r_n, #10
:c1             wrlong  0-0, r_p
                add     :c1, r_d1
                add     r_p, #4
:c2             wrlong  0-0, r_p
                add     :c2, r_d1
                add     r_p, #4
                djnz    r_n, #:c1
                jmp     #rloop

' Between frames: the formation and the 12 things from the game, in the order it keeps them

latch           mov     r_p, r_pblk
                movd    :rd, #r_formx
                mov     r_n, #32
:rd             rdlong  0-0, r_p
                add     :rd, r_d1
                add     r_p, #4
                djnz    r_n, #:rd
                movs    r_star, #startab
                rdlong  r_a, r_pfc                  'count the frame: the game waits for this
                add     r_a, #1
                wrlong  r_a, r_pfc
                jmp     #rloop

' Put the 16 pixels r_pat at x = r_x, with the colours r_pal for the groups they land in

draw            mov     r_g, r_x
                shr     r_g, #4                     'the group
                mov     r_s, r_x
                and     r_s, #15
                shl     r_s, #1                     'bits into it
                mov     r_lo, r_pat
                shl     r_lo, r_s
                add     r_g, #lb_pix
                movd    :o1, r_g
                add     r_g, #11                    'lb_col follows lb_pix
                movd    :m1, r_g
                sub     r_g, #10
:o1             or      0-0, r_lo
:m1             mov     0-0, r_pal
                tjz     r_s, #draw_ret
                mov     r_hi, r_pat                 'what spills into the next group
                neg     r_t, r_s
                add     r_t, #32
                shr     r_hi, r_t wz
        if_z    jmp     #draw_ret
                movd    :o2, r_g
                add     r_g, #11
                movd    :m2, r_g
                nop
:o2             or      0-0, r_hi
:m2             mov     0-0, r_pal
draw_ret        ret

' A text row: 8 lines from r_ty, 20 letters at r_tp, colours r_tcol

trow            mov     r_b, r_y
                sub     r_b, r_ty
                cmp     r_b, #8 wc
        if_nc   jmp     #trow_ret
                shl     r_b, #1                     'a word a line
                add     r_b, r_pfont
                movd    :o, #lb_pix
                movd    :c, #lb_col
                mov     r_n, #10
:g              rdbyte  r_a, r_tp                   'two letters a group
                add     r_tp, #1
                shl     r_a, #4                     '16 bytes a letter
                add     r_a, r_b
                rdword  r_lo, r_a
                rdbyte  r_a, r_tp
                add     r_tp, #1
                shl     r_a, #4
                add     r_a, r_b
                rdword  r_hi, r_a
                shl     r_hi, #16
                or      r_lo, r_hi wz
:o      if_nz   or      0-0, r_lo
:c      if_nz   mov     0-0, r_tcol
                add     :o, r_d1
                add     :c, r_d1
                djnz    r_n, #:g
trow_ret        ret

r_d1            long    1 << 9
r_ffff          long    $FFFF
'                       3  2  1  0     the colours of pixels 3, 2, 1 and 0 (0: black)
r_cdef          long    $07_07_04_02                'stars: grey
r_ctext         long    $07_07_07_02                'text: white
r_cmsg          long    $9E_9E_9E_02                'the middle row: yellow
paltab          long    $BC_3D_6C_02                '0 drone: green, cyan wings, red eyes
                long    $07_9E_EC_02                '1 guard: purple, yellow eyes
                long    $07_BC_AD_02                '2 raider: orange, red wings, white eyes
                long    $BC_1C_9E_02                '3 chief: yellow, blue wings, red eyes
                long    $BC_3D_07_02                '4 ship: white, cyan, red
                long    $BC_AD_9E_02                '5 explosion: yellow, orange, red
                long    $07_07_9E_02                '6 shot: yellow
                long    $07_07_07_02                '7 bomb: white
rowspr          long    6, 4, 2, 0, 0, 0            'the sprite of each row of the formation
startab         long    $1521, $183B, $1A97, $1B11, $1D95'stars: y << 8 | x
                long    $1E97, $2267, $230E, $243A, $320D
                long    $4290, $4924, $5E4C, $696D, $7126
                long    $778C, $7820, $7B94, $8D50, $9591
                long    $9930, $9C1C, $A196, $B294, $FF00

r_formx         res     1                           'these 32 as the game keeps them
r_anim          res     1
r_mask          res     6
o_xy            res     12
o_sp            res     12
lb_pix          res     11                          'the line: 10 groups and one to spill into
lb_col          res     11
r_pline         res     1
r_pfc           res     1
r_pblk          res     1
r_ptext         res     1
r_pfont         res     1
r_pspr          res     1
r_pbuf          res     1
r_last          res     1
r_y             res     1
r_a             res     1
r_b             res     1
r_x             res     1
r_pat           res     1
r_pal           res     1
r_row           res     1
r_m             res     1
r_sp            res     1
r_fpat          res     1
r_fx            res     1
r_n             res     1
r_ty            res     1
r_tp            res     1
r_tcol          res     1
r_dy            res     1
r_p             res     1
r_g             res     1
r_s             res     1
r_lo            res     1
r_hi            res     1
r_t             res     1
                fit     496


'' ============================================================================================
''  Sound cog: 22,000 samples a second to P3 through counter A in duty mode (its average
''  voltage follows FRQA). Each voice: a square wave or noise, its frequency sliding, its
''  volume fading; the game starts one by writing its five longs.
'' ============================================================================================

                org     0

sound           mov     s_mk0, par                  'each voice's fifth long: not 0 = a new sound
                add     s_mk0, #16
                mov     s_mk1, s_mk0
                add     s_mk1, #20
                mov     s_mk2, s_mk1
                add     s_mk2, #20
                mov     s_mk3, s_mk2
                add     s_mk3, #20
                mov     frqa, s_mid
                movi    ctra, #%00110_000           'duty mode
                movs    ctra, #3                    'on P3
                or      dira, #%1000
                mov     s_time, cnt
                add     s_time, s_per

s_loop          waitcnt s_time, s_per
                test    s_lfsr, s_taps wc           'noise: a shift register
                rcl     s_lfsr, #1
                mov     s_mix, #0

                rdlong  s_a, s_mk0 wz               'voice 0: a new sound?
        if_nz   mov     s_ki0, s_a
        if_nz   mov     s_p, s_mk0
        if_nz   sub     s_p, #16
        if_nz   rdlong  s_fr0, s_p
        if_nz   add     s_p, #4
        if_nz   rdlong  s_sl0, s_p
        if_nz   add     s_p, #4
        if_nz   rdlong  s_vo0, s_p
        if_nz   add     s_p, #4
        if_nz   rdlong  s_de0, s_p
        if_nz   wrlong  s_zero, s_mk0
                adds    s_fr0, s_sl0                'slide
                mins    s_fr0, #0
                cmpsub  s_vo0, s_de0 wc             'fade
        if_nc   mov     s_vo0, #0
                add     s_ph0, s_fr0 wc
                cmp     s_ki0, #2 wz                'noise: a new level each time round
     if_z_and_c mov     s_nz0, s_lfsr
        if_nz   mov     s_nz0, s_ph0                'square: high for half the cycle
                mov     s_a, s_vo0
                shr     s_a, #16
                test    s_nz0, s_b31 wc
                sumc    s_mix, s_a

                rdlong  s_a, s_mk1 wz               'voice 1: a new sound?
        if_nz   mov     s_ki1, s_a
        if_nz   mov     s_p, s_mk1
        if_nz   sub     s_p, #16
        if_nz   rdlong  s_fr1, s_p
        if_nz   add     s_p, #4
        if_nz   rdlong  s_sl1, s_p
        if_nz   add     s_p, #4
        if_nz   rdlong  s_vo1, s_p
        if_nz   add     s_p, #4
        if_nz   rdlong  s_de1, s_p
        if_nz   wrlong  s_zero, s_mk1
                adds    s_fr1, s_sl1                'slide
                mins    s_fr1, #0
                cmpsub  s_vo1, s_de1 wc             'fade
        if_nc   mov     s_vo1, #0
                add     s_ph1, s_fr1 wc
                cmp     s_ki1, #2 wz                'noise: a new level each time round
     if_z_and_c mov     s_nz1, s_lfsr
        if_nz   mov     s_nz1, s_ph1                'square: high for half the cycle
                mov     s_a, s_vo1
                shr     s_a, #16
                test    s_nz1, s_b31 wc
                sumc    s_mix, s_a

                rdlong  s_a, s_mk2 wz               'voice 2: a new sound?
        if_nz   mov     s_ki2, s_a
        if_nz   mov     s_p, s_mk2
        if_nz   sub     s_p, #16
        if_nz   rdlong  s_fr2, s_p
        if_nz   add     s_p, #4
        if_nz   rdlong  s_sl2, s_p
        if_nz   add     s_p, #4
        if_nz   rdlong  s_vo2, s_p
        if_nz   add     s_p, #4
        if_nz   rdlong  s_de2, s_p
        if_nz   wrlong  s_zero, s_mk2
                adds    s_fr2, s_sl2                'slide
                mins    s_fr2, #0
                cmpsub  s_vo2, s_de2 wc             'fade
        if_nc   mov     s_vo2, #0
                add     s_ph2, s_fr2 wc
                cmp     s_ki2, #2 wz                'noise: a new level each time round
     if_z_and_c mov     s_nz2, s_lfsr
        if_nz   mov     s_nz2, s_ph2                'square: high for half the cycle
                mov     s_a, s_vo2
                shr     s_a, #16
                test    s_nz2, s_b31 wc
                sumc    s_mix, s_a

                rdlong  s_a, s_mk3 wz               'voice 3: a new sound?
        if_nz   mov     s_ki3, s_a
        if_nz   mov     s_p, s_mk3
        if_nz   sub     s_p, #16
        if_nz   rdlong  s_fr3, s_p
        if_nz   add     s_p, #4
        if_nz   rdlong  s_sl3, s_p
        if_nz   add     s_p, #4
        if_nz   rdlong  s_vo3, s_p
        if_nz   add     s_p, #4
        if_nz   rdlong  s_de3, s_p
        if_nz   wrlong  s_zero, s_mk3
                adds    s_fr3, s_sl3                'slide
                mins    s_fr3, #0
                cmpsub  s_vo3, s_de3 wc             'fade
        if_nc   mov     s_vo3, #0
                add     s_ph3, s_fr3 wc
                cmp     s_ki3, #2 wz                'noise: a new level each time round
     if_z_and_c mov     s_nz3, s_lfsr
        if_nz   mov     s_nz3, s_ph3                'square: high for half the cycle
                mov     s_a, s_vo3
                shr     s_a, #16
                test    s_nz3, s_b31 wc
                sumc    s_mix, s_a

                maxs    s_mix, s_hi
                mins    s_mix, s_lo
                shl     s_mix, #16
                add     s_mix, s_mid
                mov     frqa, s_mix                 'the level, 0 .. 2^32
                jmp     #s_loop

s_per           long    80_000_000 / 22_000
s_mid           long    $8000_0000
s_b31           long    $8000_0000
s_hi            long    32767
s_lo            long    -32768
s_zero          long    0
s_lfsr          long    $1234_5678
s_taps          long    $8020_0003
s_fr0           long    0
s_sl0           long    0
s_vo0           long    0
s_de0           long    0
s_ki0           long    0
s_ph0           long    0
s_nz0           long    0
s_fr1           long    0
s_sl1           long    0
s_vo1           long    0
s_de1           long    0
s_ki1           long    0
s_ph1           long    0
s_nz1           long    0
s_fr2           long    0
s_sl2           long    0
s_vo2           long    0
s_de2           long    0
s_ki2           long    0
s_ph2           long    0
s_nz2           long    0
s_fr3           long    0
s_sl3           long    0
s_vo3           long    0
s_de3           long    0
s_ki3           long    0
s_ph3           long    0
s_nz3           long    0
s_mk0           res     1
s_mk1           res     1
s_mk2           res     1
s_mk3           res     1
s_time          res     1
s_mix           res     1
s_a             res     1
s_p             res     1
                fit     496
