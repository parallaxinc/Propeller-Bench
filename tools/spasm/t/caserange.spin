' CASE ranges whose bounds are worked out, in either order (FloatString: -1..digits - 13)
VAR
  long d
PUB main | i, n
  n := 0
  repeat i from -8 to 8
    d := 7
    long[$7000][n++] := pick(i)
    d := 12
    long[$7000][n++] := pick(i)
    long[$7000][n++] := two(i, i + 3, i - 3)
  long[$7FF0] := $600D
PRI pick(e)
  case e
    11..0: return 1
    -1..d - 13: return 2
    d - 20..-7: return 3
    other: return 4
PRI two(e, a, b)
  case e
    a..b: return 10
    b..a, 100: return 20
  return 30
