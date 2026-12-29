OBJ
  c[3] : "cnt"
PUB main | i, k
  repeat i from 0 to 8
    k := c[i // 3].plus(i * 7 + 1)
    long[$7000][i] := k
  repeat i from 0 to 2
    long[$7040][i] := c[2 - i].get + c[i].plus(c[(i + 1) // 3].get)
  long[$7FF0] := $600D
  repeat
