{ addon motor M1
  IN_A=P0 IN_B=P1 IN_C=P2 EN=P12
  SCL=P13 SDA=P14
  offset=211
}
{ addon motor M2
  IN_A=P3 IN_B=P4 IN_C=P5 EN=P12
  SCL=P13 SDA=P15
  offset=48
}
{ addon motor M3
  IN_A=P6 IN_B=P7 IN_C=P8 EN=P12
  SCL=P13 SDA=P16
  offset=300
}
{ addon motor M4
  IN_A=P9 IN_B=P10 IN_C=P11 EN=P12
  SCL=P13 SDA=P17
  offset=127
}
' Four motors on a P1 (four motor add-ons: the blocks above) - wired as Chip's board: four DRV8313s, IN A/B/C on P0..P11 (motor k
' on P3k..P3k+2), every EN on P12; four AS5600s with one SCL on P13 and each its own SDA on P14..P17. Each 2804's
' magnet sits at an unknown angle on its shaft, so each motor is first driven at electrical 0 to line it up, and its
' sensor's count there taken as its zero; after that the field goes 90 degrees ahead of (or behind) the rotor, from the
' sensor's reading. Motors 1 and 3 turn one way, 2 and 4 the other. The PWMs: six cogs, two counters each in NCO mode,
' 10 kHz (PHS set to -duty every period). The four sensors are read at once: the same bits to all four, four bits back
' on each clock.
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
  PER = 8_000                                   ' 80 MHz / 8000 = 10 kHz
  EN = 12
  SCL = 13
  SDA0 = 14                                     ' SDA0..SDA0+3
  PP = 7
VAR
  long duty[12], raw[4], zero[4], loops, stack[6 * 16]
PUB main | k, j, e
  repeat k from 0 to 5
    cognew(pwm2(k * 2), @stack[k * 16])
  outa[EN]~~
  dira[EN]~~
  ' line each motor up at electrical 0, then take its sensor's count there as its zero
  repeat k from 0 to 3
    set_field(k, 0, PER / 6)
  waitcnt(cnt + clkfreq / 2)
  read_all
  longmove(@zero, @raw, 4)
  ' then drive each 90 electrical degrees off its rotor, from the sensor
  repeat
    read_all
    repeat k from 0 to 3
      e := (raw[k] - zero[k]) * PP * 2 + lookupz(k: 2048, -2048, 2048, -2048)
      set_field(k, e, PER / 8)
    loops++

' motor k's voltage vector at electrical angle e (8192 a turn), its peak a fraction of the frame
PRI set_field(k, e, amp) | j
  repeat j from 0 to 2
    duty[k * 3 + j] := PER / 2 + (sine(e - j * 2731 + 2048) * amp) ~> 16

PRI pwm2(ch) | t
  ctra := %00100 << 26 | ch
  ctrb := %00100 << 26 | (ch + 1)
  frqa := 1
  frqb := 1
  dira[ch]~~
  dira[ch + 1]~~
  t := cnt
  repeat
    phsa := -duty[ch]
    phsb := -duty[ch + 1]
    waitcnt(t += PER)

PRI sine(a) : s | q
  a &= 8191
  q := a >> 11
  a &= $7FF
  if q & 1
    a := $800 - a
  s := word[$E000][a]
  if q & 2
    -s

' ── four AS5600s at once: one SCL, four SDAs ──
PRI read_all | v, k, i
  i2c_start
  i2c_wr($6C)
  i2c_wr($0C)
  i2c_start
  i2c_wr($6D)
  longfill(@raw, 0, 4)
  repeat i from 0 to 15
    dira[SCL]~
    v := ina[SDA0 + 3..SDA0]
    dira[SCL]~~
    repeat k from 0 to 3
      raw[k] := raw[k] << 1 | (v >> k) & 1
    if i == 7 or i == 15
      dira[SDA0 + 3..SDA0] := lookupz(i / 8: %1111, 0)       ' ACK the first byte, NAK the second
      dira[SCL]~
      dira[SCL]~~
      dira[SDA0 + 3..SDA0]~
  i2c_stop
  repeat k from 0 to 3
    raw[k] &= 4095

PRI i2c_start
  dira[SDA0 + 3..SDA0]~
  dira[SCL]~
  dira[SDA0 + 3..SDA0]~~
  dira[SCL]~~

PRI i2c_stop
  dira[SDA0 + 3..SDA0]~~
  dira[SCL]~
  dira[SDA0 + 3..SDA0]~

PRI i2c_wr(b) | i
  repeat i from 7 to 0
    if (b >> i) & 1
      dira[SDA0 + 3..SDA0]~
    else
      dira[SDA0 + 3..SDA0]~~
    dira[SCL]~
    dira[SCL]~~
  dira[SDA0 + 3..SDA0]~
  dira[SCL]~
  dira[SCL]~~
