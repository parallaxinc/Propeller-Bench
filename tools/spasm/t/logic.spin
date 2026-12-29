VAR
  byte a, b
  long x, y
PUB main | i
  a := 0
  b := 1
  if (++a) and (++b) and (chipver == 1)
    long[$7000] := 1
  else
    long[$7000] := 2
  x := 4
  y := 3
  long[$7004] := x and y
  long[$7008] := x or y
  long[$700C] := (x and 0) or y
  long[$7010] := not x
  long[$7014] := 1 and 2
  long[$7018] := x and y and 8
  long[$701C] := (x or 0) and (0 or y)
  if x and y
    long[$7020] := 5
  if x or y
    long[$7024] := 6
  if not (x and y)
    long[$7028] := 7
  repeat i from 1 to 3
    if i and (i - 2)
      long[$7030][i] := i
    if (i & 1) and (i & 2)
      long[$7040][i] := i
    if (i & 1) or (i & 2)
      long[$7050][i] := i
  long[$702C] := chipver
  x := 3
  x := lookup(x: 11, 22, x)
  long[$7060] := x
  y := 2
  y := lookupz(y: y + 5, 22, y * 7)
  long[$7064] := y
  a := 2
  b := 9
  long[$7068] := lookupz(1: 256, 16, a[b & 1]) & (1000 // a[b & 1])
  long[$706C] := lookdown(9: 3, a[b & 1], 9) + a[b & 1]
  long[$7FF0] := $600D
