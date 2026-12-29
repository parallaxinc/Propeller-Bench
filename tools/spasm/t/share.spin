OBJ
  o[3] : "shobj"
  p    : "shobj"
PUB main | i, q
  repeat i from 0 to 2
    o[i].set(i * 7 + 1)
  p.set(500)
  repeat i from 0 to 2
    long[$7000][i] := o[i].get
  long[$700C] := p.get
  long[$7010] := o[1].plus(5)
  long[$7014] := p.plus(9)
  long[$7018] := o[0].get + o[2].get
  q := p.ptr
  long[q] := 77
  long[$701C] := p.get
  long[$7020] := o[2].fill($04030201)
  long[$7024] := o[1].get
  repeat i from 0 to 2
    long[$7028][i] := o[2 - i].plus(i)
  long[$7034] := o[0].all + p.all
  long[$7FF0] := $600D
