VAR
  long n, buf[8]
PUB main | i, k
  long[$7000] := fact(10)
  long[$7004] := fib(15)
  long[$7008] := ack(2, 3)
  long[$700C] := even(10) + odd(7) * 2
  n := 0
  hanoi(6, 1, 2, 3)
  long[$7010] := n
  long[$7014] := sum(@buf, 5)
  repeat i from 0 to 5
    long[$7018][i] := buf[i]
  long[$7040] := depthsum(7, 3)
  long[$7FF0] := $600D
  repeat
PRI fact(x)
  if x < 2
    return 1
  return x * fact(x - 1)
PRI fib(x) | a
  if x < 2
    return x
  a := fib(x - 1)
  return a + fib(x - 2)
PRI ack(m, q)
  if m == 0
    return q + 1
  if q == 0
    return ack(m - 1, 1)
  return ack(m - 1, ack(m, q - 1))
PRI even(x)
  if x == 0
    return true
  return odd(x - 1)
PRI odd(x)
  if x == 0
    return false
  return even(x - 1)
PRI hanoi(d, a, b, c)
  if d == 0
    return
  hanoi(d - 1, a, c, b)
  n += a * 3 + b
  hanoi(d - 1, c, b, a)
PRI sum(p, x) | t[2]
  t[0] := x * 3
  t[1] := @x
  long[p][x] := t[0] + long[t[1]]
  if x == 0
    return 0
  return t[0] + sum(p, x - 1) + t[0]
PRI depthsum(x, y) : r | i
  repeat i from 1 to y
    if x > 0
      r += depthsum(x - 1, i) + i
    else
      r += i
