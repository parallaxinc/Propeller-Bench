CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
OBJ
  ser : "fullduplexserial"
PUB main | i
  ser.start(31, 30, 0, 115200)
  ser.str(string("Hello, PASM! "))
  repeat i from 1 to 5
    ser.dec(i * 1234 - 3000)
    ser.tx(" ")
    ser.hex(i * $1357, 4)
    ser.tx(13)
  ser.bin(%1011, 6)
  repeat
