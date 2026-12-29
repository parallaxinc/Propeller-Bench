VAR
  long stk1[80], stk2[80], stk3[80]
  long out[6], done
PUB main | i
  ' the same method in two cogs at once: each must have its own array and its own address-taken local
  cognew(work(3, 0), @stk1)
  cognew(work(11, 1), @stk2)
  cognew(deep(5, 2), @stk3)
  repeat until done == 3
  repeat i from 0 to 5
    long[$7000][i] := out[i]
  ' and again, one after the other, in the cogs that are free now
  done := 0
  cognew(work(7, 3), @stk1)
  repeat until done == 1
  cognew(work(5, 4), @stk1)
  cognew(work(9, 5), @stk2)
  repeat until done == 3
  repeat i from 0 to 5
    long[$7020][i] := out[i]
  long[$7FF0] := $600D
  repeat
PRI work(seed, slot) | buf[6], i, acc, x
  repeat i from 0 to 5
    buf[i] := seed * (i + 1)
    waitcnt(3_000 + seed * 200 + cnt)
  x := seed
  twist(@x, @buf)
  acc := 0
  repeat i from 0 to 5
    acc += buf[i] * (i + 3)
    waitcnt(2_500 + cnt)
  out[slot] := acc + x + inner(seed)
  done++
PRI twist(p, q) | t[2]
  t[0] := long[p] * 3
  t[1] := long[q][2]
  waitcnt(4_000 + cnt)
  long[p] := t[0] + t[1]
  long[q][5] += t[0]
PRI inner(v) | a[3], k
  repeat k from 0 to 2
    a[k] := v + k
    waitcnt(3_000 + cnt)
  return a[0] * a[1] + leaf(@a[2])
PRI leaf(p) | z
  z := long[p]
  bumpz(@z)
  return z
PRI bumpz(p)
  long[p] += 100
PRI deep(n, slot) | tab[4], r
  tab[0] := n
  tab[1] := n + 40
  tab[2] := 9
  tab[3] := n * 2
  r := fold(n, @tab)
  out[slot] := r + tab[0] + tab[3]
  done++
PRI fold(n, p) | loc[2]
  loc[0] := n * 7
  loc[1] := long[p][1]
  if n == 0
    return 1
  waitcnt(2_000 + cnt)
  return fold(n - 1, @loc) + loc[0] + loc[1]
