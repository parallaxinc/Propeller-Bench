' Solve_Demo_P1 - press Step (F7) to start, then Solve (Ctrl+F7) again and again
'
' Each press runs the chip to just before the next operation of the line. A second line opens under it, where each
' part that is worked out stands as its value, a bracket up to the text it came from; the operation to come is boxed.
' A variable that the line changes on the way (i++) is told of behind it: <- i is now 3
' Step & Solve (Ctrl+Shift+F7) goes into a method called, too; Over goes on to the next line. Solve_Demo.spin2 is the same for the Virtual P2.

CON

  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000

VAR

  long x, buf[8]
  byte tiny

PUB go | a, b, c, p, i

  a := 7
  b := 3
  c := 20
  buf[2] := 1234
  p := @buf[2]

  x := (a + b * 4) << 2 - ((c - a) / b + long[p]) // 100       ' a pointer at the end; which operation goes first?

  if a * 2 > b++ and buf[i + 2] <> c * 2                       ' b++ gives 3 here, and b is 4 after it
    x := mix(a + 1, -b) + buf[i | 2] * (2 + 3)                 ' Solve: a method called is one operation; Step & Solve: into it

  repeat i from a - 6 to c - 18
    x += lookup(i : a * 10, b * 10) + 5                        ' LOOKUP works out what it needs, and no more

  x := ||(a - c) #> 10 <# 12                                   ' absolute value, then a limit below and one above

  i := 2                                                       ' VARIABLES CHANGED IN THE MIDDLE OF A LINE: what each is now
  buf[3] := 9                                                  '   stands behind the working line, read from the chip
  tiny := 255
  x := i++                                                     ' x gets 2, and i is 3 after it
  x := i++ * 10 + ++i                                          ' i++ gives 3 and leaves 4; ++i makes it 5 and gives that
  x := buf[i - 2]++ + buf[2]-- - i~                            ' two elements stepped, one up, one down; then i is cleared
  x := (a := b * 5) + (c -= 3)                                 ' a and c are set on the way
  x := tiny++ + tiny                                           ' a byte that holds 255 goes round to 0

  waitcnt(clkfreq / 10 + cnt)

  repeat

PRI mix(q, r) : z

  z := q * r + 1
