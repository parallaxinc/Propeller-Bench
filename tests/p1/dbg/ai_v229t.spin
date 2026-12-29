' v229 on the QuickStart: a program that prints much while Values is on
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
OBJ
  ser : "FullDuplexSerial"
VAR
  long n
  long sum
  long gap
PUB main | i
  ser.start(31, 30, 0, 115200)
  gap := 0
  repeat
    n++
    sum += n
    i := n // 10
    ser.str(string("n="))
    ser.dec(n)
    ser.tx(13)
    if gap
      waitcnt(clkfreq / 1000 * gap + cnt)
