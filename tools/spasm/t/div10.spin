VAR
  long tab[8]
  byte str[16]
PUB main | i, x, s, n
  tab[0] := 0
  tab[1] := 9
  tab[2] := 10
  tab[3] := -1
  tab[4] := $7FFF_FFFF
  tab[5] := $8000_0000
  tab[6] := -123456789
  tab[7] := 999_999_999
  s := 0
  repeat i from 0 to 7
    x := tab[i]
    long[$7000][i] := x / 10
    long[$7020][i] := x // 10
    long[$7040][i] := x / 100
    long[$7060][i] := x // 100
    long[$7080][i] := x / 1000
    long[$70A0][i] := x // 1000
    s += (x / 10) // 10 + x // 1000 / 100 + (x + i) / 10 * 10
  long[$70C0] := s
  ' with a divide by a variable beside it, and a number turned into text
  x := 1
  n := 7
  repeat i from 1 to 200
    x := x * 1103 + i
    s += x / 10 + x // 10 - x / n + (x >> 7) // 100 + (x / 1000) // n
  long[$70C4] := s
  long[$70C8] := dec(-2_147_483_647) + dec(1_000_000) * 100 + dec(7) * 10000 + str[0]
  long[$7FF0] := $600D
  repeat
PRI dec(v) | p, q
  p := 0
  if v < 0
    str[p++] := "-"
    v := -v
  q := 1
  repeat while v / q => 10
    q *= 10
  repeat while q
    str[p++] := v / q // 10 + "0"
    q /= 10
  str[p] := 0
  return strsize(@str)
