VAR
  byte buf[64], b2[64]
  long la[12], lb[12]
  word wa[12]
PUB main | i, n, p
  n := 0
  repeat i from 1 to 30
    bytefill(@buf, "a" + i // 26, 40)
    buf[40] := 0
    bytemove(@buf + 3, @buf, 20)
    buf[i // 40] := "!"
    n += strsize(@buf) + strcomp(@buf, @buf + 3) + buf[i // 7]
    bytemove(@b2, @buf, 41)
    n += strcomp(@buf, @b2) & 7
    longfill(@la, i * 1000, 12)
    longmove(@lb, @la + 4, 10)
    longmove(@la + 8, @la, 9)
    wordfill(@wa, i, i // 13)
    wordmove(@wa + 2, @wa, 8)
    n += la[3] + lb[9] + wa[5] + strsize(string("hello there")) + strsize(@buf + 40)
    bytefill(@b2, 0, 0)
  long[$7000] := n
  repeat i from 0 to 11
    long[$7010][i] := la[i] + lb[i] + wa[i]
  p := @buf
  long[$7004] := strsize(p) + strcomp(p, string("x"))
  long[$7FF0] := $600D
  repeat
