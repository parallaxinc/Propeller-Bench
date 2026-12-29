VAR
  long t, flags[70], arr[40]
  byte str[32]
PUB main | i, j, k, n, a, b, c
  ' 1: sieve of 2240 bits
  t := cnt
  n := 0
  longfill(@flags, -1, 70)
  repeat i from 2 to 2239
    if flags[i >> 5] & |< (i & 31)
      n++
      k := i + i
      repeat while k < 2240
        flags[k >> 5] &= !(|< (k & 31))
        k += i
  long[$7000] := n
  long[$7100] := cnt - t
  ' 2: fibonacci by loop, 30 times 40 steps
  t := cnt
  repeat j from 1 to 30
    a := 0
    b := 1
    repeat 40
      c := a + b
      a := b
      b := c
  long[$7004] := b
  long[$7104] := cnt - t
  ' 3: bubble sort of 40 longs
  t := cnt
  repeat i from 0 to 39
    arr[i] := (i * 7919) // 101
  repeat i from 0 to 38
    repeat j from 0 to 38 - i
      if arr[j] > arr[j + 1]
        k := arr[j]
        arr[j] := arr[j + 1]
        arr[j + 1] := k
  long[$7008] := arr[0] + arr[20] * 1000 + arr[39] * 1000000
  long[$7108] := cnt - t
  ' 4: multiply and divide
  t := cnt
  a := 1
  repeat i from 1 to 300
    a := (a * 1103 + i) // 100003 + i / 7
  long[$700C] := a
  long[$710C] := cnt - t
  ' 5: a string: number to decimal text, 50 times, and its length
  t := cnt
  n := 0
  repeat i from 1 to 50
    n += dec(i * 98765)
  long[$7010] := n + str[0]
  long[$7110] := cnt - t
  ' 6: calls
  t := cnt
  n := 0
  repeat i from 1 to 400
    n += mix(i, n)
  long[$7014] := n
  long[$7114] := cnt - t
  long[$7FF0] := $600D
PRI dec(v) | d, p
  p := 0
  d := 1_000_000_000
  repeat 10
    if v => d
      str[p++] := v / d + "0"
      v //= d
    elseif p or d == 1
      str[p++] := "0"
    d /= 10
  str[p] := 0
  return strsize(@str)
PRI mix(x, y)
  return (x ^ y >> 3) + (x & 15)
