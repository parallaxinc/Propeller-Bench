VAR
  long g[4]
PUB main | a, b[3], c, i
  a := 5
  c := 9
  repeat i from 0 to 2
    b[i] := i * 11 + a
  longmove(@g, @b, 3)
  long[$7000] := g[0] + g[1] * 100 + g[2] * 10000
  long[$7004] := sum3(1, 2, 3)
  long[$7008] := peek(@a) + peek(@c) * 100
  fill(@b[1], 77)
  long[$700C] := b[0] + b[1] + b[2]
  long[$7010] := swap(3, 4)
  long[$7FF0] := $600D
PRI sum3(x, y, z) | k
  repeat k from 0 to 2
    result += x[k]
PRI peek(p)
  return long[p]
PRI fill(p, v)
  long[p] := v
  long[p + 4] := v + 1
PRI swap(x, y) : r | t
  t := x
  x := y
  y := t
  r := x * 10 + y
  longfill(@x, 0, 2)
  r += x + y
