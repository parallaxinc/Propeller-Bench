' counted repeat-from loops (the passes counted beforehand), test-first loops, multiplies by constants
VAR
  long arr[12], g
PUB main | i, j, n, s, k
  k := 0
  repeat n from -3 to 4
    s := 0
    repeat i from 0 to n - 1
      s += i + 1
    out(s * 100 + i, k++)
    repeat i from n to 2
      s += i * 3
      if i == 1
        next
      s += 1000
    out(s + i, k++)
    repeat i from 5 to n + n
      s -= i
      if s < -40
        quit
    out(s ^ i, k++)
    j := n
    repeat while j > -2
      j -= 2
      s += j * -7
    out(s, k++)
    repeat until j => n
      j += 3
      if j == 1
        next
      s += j * 10
    out(s + j, k++)
    repeat i from 3 to 0
      arr[i] := s * -5 + i * 100 - n * -12
    out(arr[0] + arr[3], k++)
    repeat i from 2 to n step 1
      g += i
    repeat i from n to n
      g += 1000
    out(g + i, k++)
  repeat i from 0 to 9
    s += i * 320 + i * -100 + i * 7
  out(s + i, k++)
  long[$7FF0] := $600D
PRI out(v, at)
  long[$7000][at] := v
