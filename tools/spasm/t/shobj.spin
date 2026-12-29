' an object that is used several times (a denser form shares its methods among them)
VAR
  long a, b
  word w
  byte c[5]
OBJ
  k : "shkid"
DAT
total   long    0
PUB set(x)
  a := x
  b := x * 3
  w := x + 1000
  k.put(x * 2)
  total += x
PUB get
  return a + b + w + k.get
PUB plus(x) | i
  repeat i from 0 to 4
    c[i] := x + i
  a += x
  return both(x) + c[3]
PRI both(x)
  return a * 2 + k.get - x
PUB ptr
  return @b
PUB fill(x) | i, t[2]
  t[0] := x
  t[1] := x + 1
  bytemove(@c, @t, 5)
  i := c[4] + c[0]
  return i + long[@a][1]
PUB all
  return total
