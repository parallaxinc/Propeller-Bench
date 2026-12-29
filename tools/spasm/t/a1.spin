VAR
  long g, arr[8]
  byte bb[4]
  word ww
PUB main | i, x, y
  x := 5
  y := x * 7 + 3
  long[$7000] := y
  repeat i from 0 to 7
    arr[i] := i * i - 3
  x := 0
  repeat i from 0 to 7
    x += arr[i]
  long[$7004] := x
  g := -17
  long[$7008] := g / 4
  long[$700C] := g // 4
  long[$7010] := add3(1, 2, 3) + add3(x, y, g)
  bb[2] := 300
  ww := $12345
  long[$7014] := bb[2] + ww
  if x > 100 and y < 50
    long[$7018] := 1
  else
    long[$7018] := 2
  i := 0
  repeat while i < 10
    i += 3
  long[$701C] := i
  repeat 5
    i--
  long[$7020] := i
  case i
    1..5: long[$7024] := 11
    7, 8: long[$7024] := 22
    other: long[$7024] := 33
  long[$7028] := lookupz(i & 3: 10, 20, 30, 40)
  long[$702C] := i << 3 | $F0 ^ x
  long[$7FF0] := $600D
PRI add3(a, b, c)
  return a + b + c
