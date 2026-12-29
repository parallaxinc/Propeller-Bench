VAR
  long sum, n
PUB main | a, b, i, x, s
  s := 0
  i := 0
  ' every pair of ends from a small set, both ways round, the width from 1 to 32, ends above 31
  repeat a from 0 to 35 step 5
    repeat b from 0 to 33 step 3
      outa := $5A5A_C3C3 ^ (a << 9) ^ b
      x := outa[a..b]
      s += x
      outa[b..a] := x + $1234_5679 * (a + 1)
      s ^= outa
      outa[a..b]~~
      s += outa
      outa[b..a]~
      s ^= outa
      !outa[a..b]
      s += outa
      outa[a..b] += 3
      s ^= outa
      outa[b..a]++
      s += outa + outa[a..b]--
      s ^= outa
      dira[a..b] := s
      s += dira + dira[b..a]
      outa[a..b] := $A5
      s ^= outa + (outa[a..b] := 7)
      i++
  long[$7000] := s
  long[$7004] := i
  ' one end a constant, the other a variable; a field in an expression and in a condition
  outa := $0F0F_1234
  repeat a from 0 to 31
    s += outa[a..0] + outa[31..a] * 3 + outa[a..a + 3]
    if outa[a + 2..a]
      s ^= a
    outa[7..a & 7] := a
    outa[a | 24..24] ^= $55
  ' ends that change something: worked out once, also when the field is read and then written
  a := 2
  b := 9
  outa := $1234_5678
  s += outa[a++..b--]
  outa[a++..--b] := $3F
  s ^= outa
  outa[b++..a] += 5
  s += outa + a * 100 + b
  outa[a--..b]++
  s ^= outa + a * 100 + b
  s += outa[bump(1)..bump(2)]~~
  s ^= outa + n
  outa[a++]++
  !outa[b--..a++]
  s += outa[bump(3)]--
  s ^= outa + a * 100 + b + n
  outa[a..b++] ^= bump(4) + a
  s += outa + (outa[--a..b] -= 2) + n
  long[$7008] := s
  long[$700C] := outa
  long[$7010] := dira
  long[$7FF0] := $600D
  repeat
PRI bump(x)
  n += x
  return n & 15
