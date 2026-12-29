' (the preprocessor where the P2 compiler's rules, which this compiler follows, and OpenSpin's give the same: the test is
'  run against OpenSpin's bytecode. Where they part is in tools/spasm/pp-test.js.)
#define FAST
#define COUNT 5
#define SHIFTED COUNT << 2
#define PIN 9
CON
#ifdef FAST
  RATE = 100
#else
  RATE = 1
#endif
#ifdef SLOW
  WHICH = 1
#elseifdef COUNT
  WHICH = 2
#else
  WHICH = 3
#endif
#ifndef NOTHERE
#ifdef FAST
  DEEP = 7
#else
  DEEP = 8
#endif
#endif
#include "ppinc.spin"
OBJ
  kid : "ppkid"
  two : "ppkid"
VAR
  long tab[COUNT]
PUB main | i, s
  s := RATE + WHICH * 1000 + DEEP * 100_000
  repeat i from 0 to COUNT - 1
    tab[i] := SHIFTED + i
    s += tab[i] * FROMINC
  long[$7000] := s
  long[$7004] := byte[string("COUNT")] + COUNTED + kid.get + two.twice(3)
#ifdef LATER
  long[$7008] := 111
#else
  long[$7008] := 222
#endif
#define LATER
#ifdef LATER
  long[$700C] := 333 + incm(4)
#endif
{ a comment over lines
#define NEVER
}
#ifdef NEVER
  long[$7010] := 1
#elseifndef ALSONEVER
  long[$7010] := PIN + 1
#endif
#undef COUNT
#ifdef COUNT
  long[$7014] := 5
#else
  long[$7014] := 6
#endif
  long[$7FF0] := $600D
  repeat
DAT
COUNTED long 9
