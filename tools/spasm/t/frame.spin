' locals of which only some live in the hub: the first one that is indexed or has its address taken, and all after it
VAR
  long n
PUB main | a, b, c, buf[4], d, e
  a := 3
  b := a * 5
  repeat c from 0 to 3
    buf[c] := b + c * a
  d := sum(@buf, 4)
  e := d - a
  long[$7000] := a
  long[$7004] := b
  long[$7008] := c
  long[$700C] := d
  long[$7010] := e
  long[$7014] := later(7, 9)
  long[$7018] := params(11, 22, 33)
  long[$701C] := resaddr(5)
  long[$7020] := mid(2, 3)
  long[$7024] := fact(6)
  long[$7028] := tail(4)
  long[$702C] := bytes
  long[$7030] := n
  long[$7FF0] := $600D
PRI sum(p, k) | i
  repeat i from 0 to k - 1
    result += long[p][i]
PRI later(x, y) | i, j, q
  ' only q is in the hub
  j := 0
  repeat i from 1 to x
    j += i * y
  q := j
  bump(@q)
  return q + i
PRI bump(p)
  long[p] += 1000
  n++
PRI params(x, y, z)
  ' the Graphics way: a pointer to the first parameter, the others read after it
  return sum(@x, 3) + z
PRI resaddr(x)
  ' the result's own address
  result := x
  bump(@result)
PRI mid(x, y) | i, w[2], k
  ' i a register; w and k in the hub (k comes after the array)
  i := x + y
  w[0] := i
  w[1] := i * 2
  k := 7
  return long[@w][2] + w[1] + i
PRI fact(x) | t
  ' a method that calls itself, with a local in the hub
  if x < 2
    return 1
  t := x
  bump(@t)
  return (t - 1000) * fact(x - 1)
PRI tail(x) | i, s, last
  s := 0
  repeat i from x to 1
    s += i
    last := i
  twice(@last)
  return s * 100 + last
PRI twice(p)
  long[p] *= 2
PRI bytes | i, c[3]
  bytefill(@c, 0, 12)
  repeat i from 0 to 11
    c.byte[i] := i * 3
  return c[1] + c.word[1]
