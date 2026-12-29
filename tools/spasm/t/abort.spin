VAR
  long n, depth
PUB main | i, s
  ' an ABORT from the bottom of a recursion, trapped outside it, many times: the stack must not creep
  s := 0
  repeat i from 1 to 400
    s += \dive(9, i)
  long[$7000] := s
  long[$7004] := fib(12)
  ' the trap inside the recursion: every level keeps its own locals
  long[$7008] := walk(8)
  ' trapped, thrown on, trapped again further up
  long[$700C] := \relay(6)
  ' two methods that call each other, the trap in one of them
  n := 0
  long[$7010] := ping(7) + n
  ' a trapped call that does not abort, inside a recursion
  long[$7014] := calm(6)
  long[$7018] := fib(10) + \dive(3, 5)
  long[$7FF0] := $600D
  repeat
PRI dive(d, v) | a
  a := d + v
  if d == 0
    abort v & 15
  return dive(d - 1, v) + a
PRI fib(x) | a
  if x < 2
    return x
  a := fib(x - 1)
  return a + fib(x - 2)
PRI walk(d) | a, r
  a := d * 3 + 1
  if d == 0
    abort 7
  r := \walk(d - 1)
  return r + a
PRI relay(d) | a, r
  a := d * 5
  if d == 0
    abort 100
  r := \relay(d - 1)
  if d & 1
    abort r + a
  return r - a
PRI ping(d) | a, r
  a := d + 1000
  if d == 0
    abort 3
  r := \pong(d - 1)
  n += a
  return r + 1
PRI pong(d) | b
  b := d * 2
  if d == 0
    abort 5
  return ping(d - 1) + b
PRI calm(d) | a, r
  a := d * 11
  if d == 0
    return 1
  r := \calm(d - 1)
  return r + a
