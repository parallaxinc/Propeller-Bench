'' Map_Pulse.spin - the bottom level: a pulse on a pin.

VAR
  long  sent

PUB out(pin, us)
  dira[pin] := 1
  outa[pin] := 1
  hold(us)
  outa[pin] := 0
  sent++

PRI hold(us)
  waitcnt(clkfreq / 1_000_000 * us + cnt)
