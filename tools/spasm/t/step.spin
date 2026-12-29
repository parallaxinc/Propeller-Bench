VAR
  long la[16], lb[16]
  word wa[16]
  byte ba[40]
PUB main | i, j, k, n, lim, off
  repeat i from 0 to 15
    la[i] := i * 37 + 5
    wa[i] := i * 1001
    lb[15 - i] := la[i] ^ $55
  repeat i from 0 to 39
    ba[i] := i * 7
  n := 0
  ' down, a constant end
  repeat i from 15 to 1
    la[i] += la[i - 1]
    wa[i - 1] ^= wa[i]
  ' the way known only when it runs, with offsets both sides
  lim := 3
  repeat k from 0 to 1
    repeat i from 8 to lim
      n += la[i] + lb[i + 2] - wa[i - 1] + ba[2 + i]
      ba[i + 20] := ba[i] + k
    lim := 13
  ' an offset that is a local the loop does not set, NEXT and QUIT inside
  off := 3
  repeat i from 0 to 30
    if ba[i + off] & 1
      next
    if i > 25
      quit
    n += ba[i + off] + ba[i]
    ba[i]++
  long[$7000] := n
  ' nested: the outer one's pointers stay through the inner loop
  repeat i from 0 to 5
    repeat j from 0 to 5
      lb[i] += la[j] + wa[i + 1]
      la[j + 1] ^= lb[i]
    n += bump(i)
  ' the address taken, a method called with it
  repeat i from 2 to 6
    n += peek(@la[i], @wa[i - 2])
    dtab[i] += dtab[i - 1] + dbyt[i]
  long[$7004] := n
  ' a loop that does not run its body more than once, and one going down below zero
  repeat i from 5 to 5
    la[i] := -1
  repeat i from 0 to -3
    n += lb[i + 3] + i
  long[$7008] := n + dtab[6]
  repeat i from 0 to 15
    long[$7010][i] := la[i] + lb[i] + wa[i] + ba[i] + ba[i + 20]
  long[$7FF0] := $600D
  repeat
PRI bump(x)
  la[x] += x
  return wa[x] & 15
PRI peek(p, q)
  return long[p] + word[q]
DAT
dtab    long 1, 2, 3, 4, 5, 6, 7, 8
dbyt    byte 10, 20, 30, 40, 50, 60, 70, 80
