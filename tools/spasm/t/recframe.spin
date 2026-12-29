VAR
  long stk[120], res2, fin
PUB main | top
  top := 5
  ' the address of a local handed down into the recursion: it still reads the call it came from
  long[$7000] := rec(3, @top)
  long[$7004] := chain(4, 0)
  long[$7008] := ping(5, @top)
  ' an array in every call, filled before and read after the deeper calls
  long[$700C] := tower(5)
  ' an ABORT out of the bottom, trapped half way up: the frames below the trap are given up, the one at it is whole
  long[$7010] := climb(6, @top)
  long[$7014] := tower(3) + rec(2, @top)
  ' the same in a cog that was started
  cognew(side(4), @stk)
  repeat until fin
  long[$7018] := res2
  long[$7FF0] := $600D
  repeat
PRI rec(n, p) | v
  v := n * 10
  if n == 0
    return long[p]
  return rec(n - 1, @v) + long[p]
PRI chain(n, p) | cell[2]
  ' a list through the calls' own locals: each cell points at the one before
  cell[0] := n * n
  cell[1] := p
  if n == 0
    return walk(@cell)
  return chain(n - 1, @cell) + cell[0]
PRI walk(p) : s
  repeat while p
    s := s * 3 + long[p]
    p := long[p][1]
PRI ping(n, p) | a
  a := n + 100
  if n == 0
    return long[p]
  return pong(n - 1, @a) + long[p]
PRI pong(n, p) | b[2]
  b[0] := n * 2
  b[1] := long[p]
  if n == 0
    return b[1]
  return ping(n - 1, @b[1]) + b[0]
PRI tower(n) | t[4], i, s
  s := 0
  repeat i from 0 to 3
    t[i] := n * (i + 1)
  if n
    s := tower(n - 1)
  repeat i from 0 to 3
    s += t[i]
  return s
PRI climb(n, p) | mine[2], r
  mine[0] := n * 100
  mine[1] := long[p]
  if n == 0
    abort 7
  if n == 3
    r := \climb(n - 1, @mine)
    return r + mine[0] + mine[1] + long[p]
  return climb(n - 1, @mine) + mine[0]
PRI side(n) | x
  x := 9
  res2 := rec(n, @x) + chain(3, 0) + tower(4) + \climb(4, @x)
  fin := 1
