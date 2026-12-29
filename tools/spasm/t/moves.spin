VAR
  byte buf[16]
  long lb[8]
  word wb[8]
PUB main | i
  repeat i from 0 to 15
    buf[i] := i + 1
  bytemove(@buf + 3, @buf, 9)
  repeat i from 0 to 15
    byte[$7000][i] := buf[i]
  repeat i from 0 to 15
    buf[i] := i + 1
  bytemove(@buf, @buf + 3, 9)
  repeat i from 0 to 15
    byte[$7010][i] := buf[i]
  repeat i from 0 to 7
    lb[i] := i * 3 + 1
    wb[i] := i * 5 + 2
  longmove(@lb + 4, @lb, 6)
  wordmove(@wb + 2, @wb, 6)
  repeat i from 0 to 7
    long[$7020][i] := lb[i]
    word[$7040][i] := wb[i]
  i := 2
  longmove(@lb[i], @lb[1], 5)
  repeat i from 0 to 7
    long[$7060][i] := lb[i]
  long[$7FF0] := $600D
