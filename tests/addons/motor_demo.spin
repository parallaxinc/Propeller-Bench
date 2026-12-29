{ addon motor M
  IN_A=P0 IN_B=P1 IN_C=P2
  SCL=P28 SDA=P29
}
' The motor add-on on the Virtual P1 (Tools, Add-ons...: motor.addon.txt): open-loop sine commutation - three cogs each making a 10 kHz PWM with a
' counter in NCO mode (PHSA set to -duty every period: high for duty clocks) on P0..P2 - and the AS5600 read over I2C
' on P28 / P29, the EEPROM's bus (the sensor answers at $36, the EEPROM at $50).
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
  PER = 8_000                                   ' 80 MHz / 8000 = 10 kHz
VAR
  long duty[3], raw, reads, stack[3 * 24]
PUB main | e, k, t
  repeat k from 0 to 2
    duty[k] := PER / 2
    cognew(pwm(k), @stack[k * 24])
  e := 0
  t := cnt
  repeat
    repeat k from 0 to 2
      duty[k] := PER / 2 + (sine(e + k * 2731) * (PER / 4)) ~> 16      ' 2731 = 120 degrees of 8192; a quarter of VM, peak
    e := (e + 341) & 8191                                               ' 15 electrical degrees every 5 ms
    raw := angle
    reads++
    waitcnt(t += clkfreq / 200)

PRI pwm(k) | t
  ctra := %00100 << 26 | k                      ' NCO single-ended on Pk
  frqa := 1
  dira[k]~~
  t := cnt
  repeat
    phsa := -duty[k]
    waitcnt(t += PER)

PRI sine(a) : s | q
  ' the ROM's sine table: a in 0..8191 for a full turn, s in -65535..65535
  q := a >> 11
  a &= $7FF
  if q & 1
    a := $800 - a
  s := word[$E000][a]
  if q & 2
    -s

PRI angle : v
  i2c_start
  i2c_wr($6C)
  i2c_wr($0C)
  i2c_start
  i2c_wr($6D)
  v := i2c_rd(true) << 8
  v |= i2c_rd(false)
  i2c_stop

PRI i2c_start
  dira[29]~
  dira[28]~
  dira[29]~~
  outa[29]~
  dira[28]~~
  outa[28]~

PRI i2c_stop
  dira[29]~~
  dira[28]~
  dira[29]~

PRI i2c_wr(b) | i
  repeat i from 7 to 0
    dira[29] := !(b >> i) & 1
    dira[28]~
    dira[28]~~
  dira[29]~
  dira[28]~
  result := !ina[29]
  dira[28]~~

PRI i2c_rd(more) : b
  dira[29]~
  repeat 8
    dira[28]~
    b := (b << 1) | ina[29]
    dira[28]~~
  dira[29] := more
  dira[28]~
  dira[28]~~
  dira[29]~
