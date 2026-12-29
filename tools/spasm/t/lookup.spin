VAR
  long n, hits
PUB main | i, k, s, a, b, v
  s := 0
  ' huge ranges, both ways, with values around them
  repeat i from -2 to 12
    s += lookup(i: 7, $100..$10000000, 9)
    s ^= lookupz(i: $7FFF_FFF0..$7FFF_FFFF, -5..-9, 77)
    s += lookup(i + $1000: 1, $100..$10000000, 2)
    s ^= lookupz(i * 1000: 5..3, 100_000..1, 42)
  long[$7000] := s
  repeat k from 0 to 9
    v := lookup(k + 1: $FF, $100, $101, $1000, $FFFFF, $10000000, $10000001, -7, -8, 0)
    s += lookdown(v: 7, $100..$10000000, 9) * 3
    s ^= lookdownz(v: 9..0, $10000000..$100, -1..-100)
    s += lookdown(v: -100..100, $FF..$100)
  long[$7004] := s
  ' ends that are worked out as it runs, and a list that goes on after such a range
  a := 10
  b := 4
  repeat i from 0 to 20
    s += lookup(i: a..b, 500, b..a + i, 600)
    s ^= lookupz(i: 1, a * 1000..a * 1000 + i, 2, i..0, 3)
    s += lookdown(i: a..b, 3, 0..2)
    s ^= lookdownz(i * 3: 50, b + i..a - i, 70, a..60)
    a += i & 1
    b -= i & 2
  long[$7008] := s
  ' values that change something: the ones before the one that fits are worked out, the ones after are not
  n := 0
  hits := 0
  repeat i from 0 to 5
    s += lookup(i: n++, bump(10), n += 5, 100..200, bump(1000))
    s ^= lookdown(i * 10: bump(1), n++, 15..25, bump(7), n)
  long[$700C] := s
  long[$7010] := n
  long[$7014] := hits
  ' small tables as before, and a lookdown over constants
  repeat i from 0 to 9
    s += lookup(i: 1, 2, 3, 10..14, 20) + lookupz(i: "a".."f", 0)
    s ^= lookdown(i + "0": "0".."9") * 16 + lookdownz(i: 9, 8, 7, 0..3)
  long[$7018] := s
  long[$7FF0] := $600D
  repeat
PRI bump(x)
  hits += x
  return hits
