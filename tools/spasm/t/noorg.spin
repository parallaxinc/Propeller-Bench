VAR
  long a[20]
  long cog
PUB main
  a[0] := 5
  cog := cognew(@entry, @a)
  repeat until a[1] == 99
  long[$7000] := a[0]
  long[$7004] := a[2]
  long[$7FF0] := $600D
DAT
entry         mov     p, par
              rdlong  x, p
              add     x, #1
              jmp     #skip
              add     x, #100
skip          wrlong  x, p
              add     p, #8
              wrlong  k123, p
              sub     p, #4
              wrlong  k99, p
done          jmp     #done
k123          long    123
k99           long    99
p             res     1
x             res     1
