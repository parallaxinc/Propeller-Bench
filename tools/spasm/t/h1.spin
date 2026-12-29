PUB main | i, x
  x := 0
  repeat i from 1 to 10
    x += sq(i)
  long[$7000] := x
  long[$7FF0] := $600D
PRI sq(a)
  if a > 5
    return a * a
  return a
PRI sq2(a)
  return a
