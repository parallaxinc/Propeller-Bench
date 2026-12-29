PUB main | i, k
  repeat i from 8 to 11
    spr[i] := i * $1111
  k := 4
  spr[k] := $F0F0
  spr[k + 2] |= $FF
  spr[k]++
  repeat i from 0 to 15
    if i <> 0 and i <> 1 and i <> 2 and i <> 3 and i<>12 and i<>13
      long[$7000][i] := spr[i]
  long[$7040] := spr[k]~
  long[$7044] := outa
  long[$7FF0] := $600D
  repeat
