pub go | x
  x~~
  dira[7..0]~~
  repeat
    outa[7..0] := x?
    waitcnt(cnt + clkfreq / 10)