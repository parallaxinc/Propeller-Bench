VAR
  long stk[40], a, b, done
PUB main | i
  cognew(worker(7, 3), @stk)
  repeat until done
  long[$7000] := a
  long[$7004] := b
  long[$7008] := 1000 / 7 * 3
  long[$7FF0] := $600D
PRI worker(x, y) | k
  repeat k from 1 to 20
    a += k * x / y
    b := a // (k + y)
  done := 1
