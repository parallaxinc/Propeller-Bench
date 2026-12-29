{ addon kitty3d
  RX=P0
}
'' Kitty demo - Propeller 1
''
'' The cat in the kitty3d add-on (Tools, Add-ons…) is a puppet of 30 JOINTS, and nothing in it moves by itself.
'' This program turns the joints, over ONE PIN: serial, 10,000,000 baud, 8 data bits, no parity, 1 stop bit.
'' It walks because its legs are moved in the right order - its paws grip the grass, and push the body along.
'' Stop moving them and it stands; move them without lifting them and it goes nowhere.
''
'' THE GAIT. Each paw is to go along a path a real cat's does: straight back along the ground at a steady speed
'' (62 parts in 100 of the stride), then lifted and brought forward, toes hanging. The tables at the end are that
'' path turned into the leg's swing and knee angles, 64 steps to a stride. A WALK puts the paws down one at a
'' time - left hind, left fore, right hind, right fore; a TROT moves the diagonal pairs together. The spine
'' bends with the stride, the head stays straight, the tail sways the other way. To turn, the fore paws step
'' to one side and the hind paws to the other, and the spine bends into the turn.
''
'' ON THE WIRE. An angle is one byte: degrees = (byte - 128) x 1.5, so 128 is 0, the standing pose.
''   $80+n, a        joint n to angle a
''   $FF, 30 angles  the whole cat          $FE, 16 angles  the legs (a gait is a stream of these)
''   "T", b          the move time, b x 5 ms: a joint given a new angle gets there, at a steady speed, in that time
''   "C", b          coat 0..4              "0"             home: all joints 0, set down in the middle
''
'' THE JOINTS. Legs, four joints each: 0 left fore, 4 right fore, 8 left hind, 12 right hind -
''   +0 swing (forward)   +1 spread (outward)   +2 knee (folds the lower leg back)   +3 wrist (toes up)
'' 16 spine bend   17 spine arch   18 neck turn   19 neck nod (up)   20 head tilt   21 jaw   22, 23 ears
'' 24 eyelids   25 tail swing   26 tail lift   27 tail curl   28 tail curl up   29 roll (180: on its back)
''
'' At 80 MHz a bit of 10 Mbaud is 8 clocks - two PASM instructions. So a PASM cog sends the bytes (ten bits each,
'' unrolled: no loop would fit), and the Spin below works out WHAT to send. Run it on the Virtual P1 and watch
'' the kitty3d window; the sliders there are the same joints.

CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000          ' 80 MHz

  TX_PIN = 0                    ' the pin the cat listens on (RX=P0 in the block above)

  WALK = 0                      ' the gaits: where their rows are in the stride table
  TROT = 4
  FMEAN = 125                   ' the middle of the fore legs' swing, and of the hind legs', in quarter degrees
  HMEAN = 100

  SWING = 0                     ' a leg's joints, from its first
  KNEE  = 2
  SPINE_BEND = 16
  NECK_TURN = 18
  NECK_NOD  = 19
  JAW       = 21
  EAR_L     = 22
  EAR_R     = 23
  EYELIDS   = 24
  TAIL_SWING = 25
  TAIL_LIFT  = 26
  TAIL_CURL  = 27
  ROLL       = 29

VAR
  long  txptr, txcount          ' the mailbox: where the bytes are, and how many; the PASM cog clears the count when they have gone
  long  a[30]                   ' the pose being made, in degrees
  long  phase                   ' where the gait is in its stride, 0..63
  long  coat
  byte  buf[34]

PUB main | i
  txmask := |< TX_PIN
  cognew(@entry, @txptr)
  pause(100)

  repeat
    buf[0] := "0"               ' home: every joint to 0, in the middle of the lawn
    tx(1)
    clear
    pause(500)

    movetime(300)               ' a look to each side, an ear with it
    joint(NECK_TURN, 50)
    joint(EAR_L, 30)
    pause(600)
    joint(NECK_TURN, -50)
    joint(EAR_L, 0)
    joint(EAR_R, 30)
    pause(700)
    joint(NECK_TURN, 0)
    joint(EAR_R, 0)
    pause(400)
    movetime(100)               ' a blink
    joint(EYELIDS, 90)
    pause(150)
    joint(EYELIDS, 0)
    pause(300)
    meow

    joint(TAIL_LIFT, 30)        ' a walk in a circle to its right, then a trot in a circle to its left
    gait(200, 4, 50, WALK)
    gait(150, 6, -50, TROT)

    clear                       ' stand, then sit: the hind legs fold under it, the tail curls round
    pose(300)
    legs(1, 0, 72, 131)
    a[TAIL_LIFT] := -25
    a[TAIL_CURL] := 150
    pose(600)
    pause(500)
    movetime(250)               ' the tail swishes
    repeat 3
      joint(TAIL_SWING, 40)
      pause(250)
      joint(TAIL_SWING, -40)
      pause(250)
    joint(TAIL_SWING, 0)
    meow

    clear                       ' a jump: stand, crouch, and straighten all four legs in 30 ms -
    pose(400)                   '  the legs throw the body up, and it comes down when it comes down
    legs(55, 110, 55, 110)
    pose(400)
    pause(200)
    clear
    pose(30)
    pause(900)

    legs(55, 110, 60, 110)      ' a leap: crouch, kick back with the hind legs, tuck, land
    pose(400)
    pause(200)
    legs(30, 0, -45, 0)
    pose(35)
    pause(100)
    legs(20, 20, 20, 30)
    pose(120)
    pause(250)
    clear
    pose(200)
    pause(500)

    legs(80, -7, 66, 134)       ' lie down, and sleep
    a[TAIL_CURL] := 150
    a[TAIL_LIFT] := -20
    pose(700)
    pause(500)
    movetime(600)
    joint(EYELIDS, 85)
    joint(NECK_NOD, -30)
    pause(3000)
    joint(EYELIDS, 0)
    joint(NECK_NOD, 0)
    pause(800)

    a[TAIL_CURL] := 0           ' over onto its back, paws at the air, and on round
    a[ROLL] := 90
    pose(400)
    a[ROLL] := 180
    pose(400)
    movetime(200)
    repeat 3
      joint(0 + SWING, 40)
      joint(4 + SWING, 100)
      pause(200)
      joint(0 + SWING, 100)
      joint(4 + SWING, 40)
      pause(200)
    legs(80, -7, 66, 134)
    a[ROLL] := -90              ' (it goes the short way: on round)
    pose(400)
    a[ROLL] := 0
    pose(400)
    pause(400)

    clear                       ' up with a stretch, and come back as another cat
    legs(62, 0, -8, 0)
    a[NECK_NOD] := 25
    a[TAIL_LIFT] := 50
    pose(600)
    pause(700)
    clear
    pose(500)
    pause(500)
    coat := (coat + 1) // 5
    buf[0] := "C"
    buf[1] := coat
    tx(2)
    pause(1500)

PRI gait(frames, pace, turn, kind) | t, leg, ph, sw, m, side, b, p
'' Walks or trots: 25 poses a second, the legs' angles from the tables. kind: WALK or TROT.
'' pace: how far through the stride a pose goes - 4 is a stride in 0.64 s. turn: -100..100, how sharply, and which way.
  movetime(40)                  ' each pose is reached just as the next is sent: one smooth motion
  buf[0] := $FF
  repeat p from 16 to 29        ' the joints the gait leaves alone, as they are
    buf[p + 1] := ang(a[p])
  t := cnt
  repeat frames
    p := 1
    repeat leg from 0 to 3
      ph := (phase + stride[kind + leg]) & 63                   ' where this leg is in its stride
      if leg == 0 or leg == 3
        side := turn
      else
        side := -turn
      if leg < 2
        sw := fswing[ph]
        m := sw - FMEAN
        buf[p + 2] := 128 + fknee[ph] / 6                       ' knee (the tables are in quarter degrees: 6 to a step of the byte)
      else
        sw := hswing[ph]
        m := sw - HMEAN
        buf[p + 2] := 128 + hknee[ph] / 6
      buf[p] := 128 + sw / 6                                    ' swing
      buf[p + 1] := 128 + m * side / 600                        ' spread: to the side as it goes back - the turn
      buf[p + 3] := 128 + wrist[ph] / 6                         ' wrist: the toes hang while the paw is in the air
      p += 4
    b := 32 * sine[(phase + 16) & 63] / 127                     ' the body sways with the stride (quarter degrees)
    buf[1 + SPINE_BEND] := 128 + (b - turn) / 6                 ' the spine bends with the legs, and into the turn
    buf[1 + NECK_TURN] := 128 - b / 12                          ' the head stays straight
    buf[1 + TAIL_SWING] := 128 - b / 3                          ' the tail sways the other way
    tx(31)
    phase := (phase + pace) & 63
    waitcnt(t += clkfreq / 25)

PRI meow
  movetime(200)
  joint(NECK_NOD, 20)
  joint(JAW, 35)
  pause(500)
  joint(JAW, 0)
  joint(NECK_NOD, 0)
  pause(400)

PRI legs(fs, fk, hs, hk) | i    ' both fore legs' swing and knee, both hind legs' swing and knee, into the pose
  repeat i from 0 to 1
    a[i * 4 + SWING] := fs
    a[i * 4 + KNEE] := fk
    a[8 + i * 4 + SWING] := hs
    a[8 + i * 4 + KNEE] := hk

PRI clear                       ' the pose: all joints 0
  longfill(@a, 0, 30)

PRI pose(ms) | i                ' sends the whole pose, to be reached in ms, and waits until it is
  buf[0] := "T"
  buf[1] := ms / 5
  buf[2] := $FF
  repeat i from 0 to 29
    buf[3 + i] := ang(a[i])
  tx(33)
  pause(ms)

PRI joint(n, deg)               ' turns one joint
  a[n] := deg
  buf[0] := $80 + n
  buf[1] := ang(deg)
  tx(2)

PRI movetime(ms)                ' how long a joint takes to reach a new angle, from now on
  buf[0] := "T"
  buf[1] := ms / 5
  tx(2)

PRI ang(deg)                    ' degrees to the byte on the wire
  return 128 + deg * 2 / 3

PRI tx(n)                       ' hands the first n bytes of buf to the PASM cog, and waits until they have gone
  txptr := @buf
  txcount := n
  repeat while txcount

PRI pause(ms)
  waitcnt(clkfreq / 1000 * ms + cnt)

DAT
stride        byte    0, 32, 48, 16         ' WALK: where each leg is in the stride - left fore, right fore, left hind, right hind
              byte    0, 32, 32, 0          ' TROT

' 64 steps of a stride. The leg angles are in quarter degrees; steps 0..39 the paw is on the ground, 40..63 in the air.
sine          long    0, 12, 25, 37, 49, 60, 71, 81, 90, 98, 106, 112, 117, 122, 125, 126
              long    127, 126, 125, 122, 117, 112, 106, 98, 90, 81, 71, 60, 49, 37, 25, 12
              long    0, -12, -25, -37, -49, -60, -71, -81, -90, -98, -106, -112, -117, -122, -125, -126
              long    -127, -126, -125, -122, -117, -112, -106, -98, -90, -81, -71, -60, -49, -37, -25, -12

fswing        long    146, 149, 148, 155, 152, 149, 152, 152, 150, 150, 148, 147, 145, 143, 140, 138
              long    135, 132, 129, 126, 122, 119, 115, 111, 107, 103, 99, 94, 90, 85, 80, 75
              long    70, 65, 59, 54, 48, 42, 36, 30, 24, 35, 48, 62, 76, 91, 107, 122
              long    138, 153, 168, 181, 192, 200, 206, 209, 209, 206, 201, 193, 185, 174, 163, 153
fknee         long    137, 150, 157, 178, 181, 183, 197, 204, 209, 216, 221, 226, 231, 235, 239, 242
              long    245, 248, 250, 252, 254, 255, 256, 257, 258, 258, 258, 257, 257, 256, 254, 253
              long    251, 249, 246, 243, 240, 237, 232, 228, 224, 248, 276, 302, 327, 348, 367, 381
              long    392, 399, 401, 399, 393, 383, 369, 351, 330, 307, 282, 256, 230, 200, 174, 152
hswing        long    119, 130, 131, 132, 132, 132, 131, 130, 129, 127, 127, 124, 121, 119, 116, 114
              long    111, 108, 104, 101, 98, 93, 89, 85, 81, 77, 72, 68, 63, 58, 53, 48
              long    42, 37, 31, 26, 20, 14, 8, 1, -5, 4, 19, 34, 48, 63, 79, 95
              long    110, 126, 141, 154, 165, 175, 181, 184, 185, 183, 177, 172, 163, 154, 143, 134
hknee         long    80, 111, 121, 130, 138, 146, 152, 159, 164, 170, 178, 179, 183, 186, 190, 192
              long    195, 197, 199, 201, 204, 203, 204, 204, 204, 204, 203, 203, 201, 200, 198, 196
              long    194, 191, 188, 185, 181, 177, 172, 167, 162, 183, 216, 244, 269, 291, 310, 326
              long    338, 345, 348, 347, 342, 333, 319, 303, 283, 261, 234, 211, 185, 158, 133, 112
wrist         long    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0
              long    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0
              long    0, 0, 0, 0, 0, 0, 0, 0, 0, -28, -56, -81, -103, -122, -137, -147
              long    -152, -151, -145, -134, -119, -99, -76, -50, -23, 5, 28, 46, 55, 54, 43, 24

              org     0
' The sender: bytes at 10 Mbaud, 8-N-1. A bit is 8 clocks = two instructions, ten times over for a byte.
entry         or      outa, txmask            ' the line idles high
              or      dira, txmask
              mov     countat, par
              add     countat, #4
              mov     tick, cnt
              add     tick, poll
wait          waitcnt tick, poll              ' sleep, and look 4000 times a second: a cog that sleeps costs no power -
              rdlong  left, countat  wz       '  and lets the Virtual P1 skip ahead, so the cat moves in real time
        if_z  jmp     #wait                   ' bytes to send?
              rdlong  src, par

each          rdbyte  frame, src              ' the line stays high (the stop bit, and a little more) while the next is fetched
              add     src, #1
              or      frame, #$100            ' bit 0: the start bit (0); bits 1..8: the byte; bit 9: the stop bit (1)
              shl     frame, #1

              shr     frame, #1  wc           ' the start bit
              muxc    outa, txmask
              shr     frame, #1  wc           ' bit 0
              muxc    outa, txmask
              shr     frame, #1  wc           ' bit 1
              muxc    outa, txmask
              shr     frame, #1  wc           ' bit 2
              muxc    outa, txmask
              shr     frame, #1  wc           ' bit 3
              muxc    outa, txmask
              shr     frame, #1  wc           ' bit 4
              muxc    outa, txmask
              shr     frame, #1  wc           ' bit 5
              muxc    outa, txmask
              shr     frame, #1  wc           ' bit 6
              muxc    outa, txmask
              shr     frame, #1  wc           ' bit 7
              muxc    outa, txmask
              shr     frame, #1  wc           ' the stop bit
              muxc    outa, txmask
              djnz    left, #each

              wrlong  zero, countat           ' all gone: the next lot may come
              mov     tick, cnt
              add     tick, poll
              jmp     #wait

txmask        long    0
zero          long    0
poll          long    80_000_000 / 4000       ' clocks between looks at the mailbox
countat       res     1
tick          res     1
left          res     1
src           res     1
frame         res     1
