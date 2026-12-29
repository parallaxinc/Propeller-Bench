VAR
  long n
PUB main | i, r
  repeat i from 0 to 5
    r := \risky(i)
    long[$7000][i] := r
  long[$7020] := \deep(3)
  long[$7024] := \deep(40)
  long[$7028] := n
  long[$702C] := \outer(1) + 1000
  long[$7FF0] := $600D
  abort 5
  long[$7030] := 99
PRI risky(x)
  n++
  if x & 1
    abort x * 100
  return x + 1
PRI deep(x)
  return mid(x) + 1
PRI mid(x)
  if x > 10
    abort -x
  n += 10
  return x * 2
PRI outer(x) | q
  q := \mid(50)
  n += 100
  if q < 0
    abort q - 1
  return 7
