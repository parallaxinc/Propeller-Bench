' Fly_Parser.spin - for watching the debugger move on the P1: a small expression parser.
' (The P1's own copy of Fly_Parser.spin2.) Step (F7) from the yellow line. A step to a line out of view in this file GLIDES there: the text
' draws back, travels, and comes in again. go calls a method just below it, one a few screens
' down (the tokenizer), and one far down the file (the evaluator), which call each other in turn.
' A step into another object FLIES: report uses Fly_Ring.spin, which uses Fly_Math.spin -
' two levels of objects below this one.

CON _clkmode = xtal1 + pll16x
    _xinfreq = 5_000_000

    TOK_END    = 0                      ' token kinds
    TOK_NUM    = 1
    TOK_NAME   = 2
    TOK_OP     = 3
    TOK_OPEN   = 4
    TOK_CLOSE  = 5

    MAX_TOKENS = 32
    MAX_NAMES  = 8
    STACK_SIZE = 16

OBJ store : "Fly_Ring"                  ' the last results (it uses Fly_Math)

VAR long kinds[MAX_TOKENS]              ' what each token is
    long values[MAX_TOKENS]             ' its number, its operator or its name's index
    long count                          ' tokens found
    long cursor                         ' the token the evaluator is at
    long stack[STACK_SIZE]              ' the evaluator's numbers
    long depth
    long names[MAX_NAMES]               ' a hash of each name seen
    long nameVal[MAX_NAMES]             ' and its value
    long nameCount
    long checksum
    long x

PUB go | i
  dira[23..16]~~                                        ' the eight pins the result goes to
  i := 0
  repeat
    x := tidy(i)                                        ' a method just below
    x += tokenize(@source)                              ' one a few screens down
    x += evaluate                                     ' one far down the file
    x := report(x)                                      ' one that goes down into two more objects
    outa[23..16] := x
    i++
    waitcnt(clkfreq / 1000 + cnt)

PRI tidy(v) : r
  r := (v & $FF) + 1

DAT

source      byte    "rate * (base + 12) - offset / 4", 0

opChars     byte    "+-*/&|^", 0

precedence  byte    1, 1, 2, 2, 0, 0, 0                 ' one for each of opChars

hexDigits   byte    "0123456789ABCDEF"

crcTable    long    $0000_0000, $1DB7_1064, $3B6E_20C8, $26D9_30AC
            long    $76DC_4190, $6B6B_51F4, $4DB2_6158, $5005_713C
            long    $EDB8_8320, $F00F_9344, $D6D6_A3E8, $CB61_B38C
            long    $9B64_C2B0, $86D3_D2D4, $A00A_E278, $BDBD_F21C

PRI isDigit(c) : yes
  yes := c => "0" and c =< "9"

PRI isLetter(c) : yes
  if c => "a" and c =< "z"
    return true
  if c => "A" and c =< "Z"
    return true
  yes := c == "_"

PRI isSpace(c) : yes
  yes := c == " " or c == 9

PRI opIndex(c) : index | p
  ' which of opChars c is, or -1
  p := @opChars
  repeat while byte[p]
    if byte[p] == c
      return index
    index++
    p++
  index := -1

PRI hashName(p, n) : h | i
  ' a short hash of n characters at p (FNV-1a)
  h := $811C_9DC5
  repeat i from 0 to n - 1
    h ^= byte[p + i]
    h *= $0100_0193

PRI findName(h) : index
  ' the place of the name with hash h; it is given a place, and a value to start with, when new
  if nameCount > 0
    repeat index from 0 to nameCount - 1
      if names[index] == h
        return index
  if nameCount < MAX_NAMES
    index := nameCount++
    names[index] := h
    nameVal[index] := 3 + index * 5
  else
    index := 0

PRI addToken(kind, value)
  if count < MAX_TOKENS
    kinds[count] := kind
    values[count] := value
    count++

PRI tokenize(p) : n | c, v, start, k
  ' the text at p into kinds[] and values[]; gives the number of tokens
  count := 0
  repeat
    c := byte[p]
    if c == 0
      quit
    if isSpace(c)
      p++
      next
    if isDigit(c)
      v := 0
      repeat while isDigit(byte[p])
        v := v * 10 + byte[p] - "0"
        p++
      addToken(TOK_NUM, v)
      next
    if isLetter(c)
      start := p
      repeat while isLetter(byte[p]) or isDigit(byte[p])
        p++
      addToken(TOK_NAME, findName(hashName(start, p - start)))
      next
    k := opIndex(c)
    if k => 0
      addToken(TOK_OP, k)
    elseif c == "("
      addToken(TOK_OPEN, 0)
    elseif c == ")"
      addToken(TOK_CLOSE, 0)
    p++
  addToken(TOK_END, 0)
  n := count

PRI crcStep(crc, b) : r
  ' one byte into a CRC-32, a nibble at a time
  r := crc ^ b
  r := crcTable[r & 15] ^ (r >> 4)
  r := crcTable[r & 15] ^ (r >> 4)

PRI crcOf(p, n) : crc | i
  crc := $FFFF_FFFF
  repeat i from 0 to n - 1
    crc := crcStep(crc, byte[p + i])
  crc := !crc

PRI hexOut(pin, value, digits) | i
  ' value as hex digits on eight pins, the top digit first
  repeat i from digits - 1 to 0
    outa[pin + 7..pin] := hexDigits[(value >> (i * 4)) & 15]

PRI decOut(pin, value) | div, started, d
  ' value in decimal on eight pins, no leading zeros
  if value < 0
    outa[pin + 7..pin] := "-"
    value := -value
  div := 1_000_000_000
  started := false
  repeat while div
    d := value / div
    if d or started or div == 1
      outa[pin + 7..pin] := "0" + d
      started := true
    value //= div
    div /= 10

PRI clampTo(v, lo, hi) : r
  r := lo #> v <# hi

PRI average(p, n) : r | i
  if n < 1
    return 0
  repeat i from 0 to n - 1
    r += long[p][i]
  r /= n

' ---------------------------------------------------------------------------------------------
'  Text helpers
' ---------------------------------------------------------------------------------------------

PRI textLength(p) : n
  repeat while byte[p + n]
    n++

PRI textCopy(dst, src) : n
  ' copies the text at src, its zero too, and gives its length
  repeat
    byte[dst + n] := byte[src + n]
    if byte[src + n] == 0
      quit
    n++

PRI textCompare(a, b) : diff
  ' 0 when the two texts are the same, else which way the first difference goes
  repeat
    diff := byte[a] - byte[b]
    if diff or byte[a] == 0
      quit
    a++
    b++

PRI upperCase(c) : r
  if c => "a" and c =< "z"
    r := c - 32
  else
    r := c

PRI lowerCase(c) : r
  if c => "A" and c =< "Z"
    r := c + 32
  else
    r := c

PRI textUpper(p) | c
  repeat while (c := byte[p])
    byte[p++] := upperCase(c)

PRI textReverse(p) | n, i, t
  n := textLength(p)
  repeat i from 0 to n / 2 - 1
    t := byte[p + i]
    byte[p + i] := byte[p + n - 1 - i]
    byte[p + n - 1 - i] := t

PRI textFind(p, c) : at
  ' where the character c first is in the text at p, or -1
  repeat while byte[p + at]
    if byte[p + at] == c
      return at
    at++
  at := -1

PRI skipSpaces(p) : q
  q := p
  repeat while isSpace(byte[q])
    q++

' ---------------------------------------------------------------------------------------------
'  Numbers to and from text
' ---------------------------------------------------------------------------------------------

DAT

scratch     byte    0[24]

powers      long    1, 10, 100, 1_000, 10_000, 100_000, 1_000_000, 10_000_000, 100_000_000, 1_000_000_000

PRI digitCount(v) : n
  n := 1
  repeat while n < 10 and v => powers[n]
    n++

PRI decToText(v, p) : n | d, started, i
  ' v in decimal at p, with its zero; gives the number of characters
  started := false
  if v < 0
    byte[p + n++] := "-"
    v := -v
  repeat i from 9 to 0
    d := v / powers[i]
    if d or started or i == 0
      byte[p + n++] := "0" + d
      started := true
    v //= powers[i]
  byte[p + n] := 0

PRI hexToText(v, digits, p) | i
  repeat i from 0 to digits - 1
    byte[p + i] := hexDigits[(v >> ((digits - 1 - i) * 4)) & 15]
  byte[p + digits] := 0

PRI binToText(v, digits, p) | i
  repeat i from 0 to digits - 1
    byte[p + i] := "0" + ((v >> (digits - 1 - i)) & 1)
  byte[p + digits] := 0

PRI textToDec(p) : v | minus
  p := skipSpaces(p)
  minus := false
  if byte[p] == "-"
    minus := true
    p++
  repeat while isDigit(byte[p])
    v := v * 10 + byte[p++] - "0"
  if minus
    v := -v

PRI hexValue(c) : v
  ' the value of one hex digit, or -1
  c := upperCase(c)
  if isDigit(c)
    v := c - "0"
  elseif c => "A" and c =< "F"
    v := c - "A" + 10
  else
    v := -1

PRI textToHex(p) : v | d
  repeat
    d := hexValue(byte[p++])
    if d < 0
      quit
    v := (v << 4) | d

' ---------------------------------------------------------------------------------------------
'  A ring of the last results
' ---------------------------------------------------------------------------------------------

CON RING_SIZE = 16

VAR long ring[RING_SIZE]
    long ringHead
    long ringCount

PRI ringClear
  ringHead := 0
  ringCount := 0

PRI ringPut(v)
  ring[ringHead] := v
  ringHead := (ringHead + 1) // RING_SIZE
  if ringCount < RING_SIZE
    ringCount++

PRI ringGet(back) : v
  ' the value put in `back` puts ago (0 the latest), or 0 if there is none
  if back < ringCount
    v := ring[(ringHead - 1 - back + RING_SIZE) // RING_SIZE]

PRI ringSum : total | i
  repeat i from 0 to ringCount - 1
    total += ringGet(i)

PRI ringMin : m | i, v
  m := posx
  repeat i from 0 to ringCount - 1
    v := ringGet(i)
    if v < m
      m := v

PRI ringMax : m | i, v
  m := negx
  repeat i from 0 to ringCount - 1
    v := ringGet(i)
    if v > m
      m := v

' ---------------------------------------------------------------------------------------------
'  Sorting and searching a list of longs
' ---------------------------------------------------------------------------------------------

PRI swapLongs(p, i, j) | t
  t := long[p][i]
  long[p][i] := long[p][j]
  long[p][j] := t

PRI sortLongs(p, n) | i, j, least
  ' a selection sort: the least of what is left goes to the front
  repeat i from 0 to n - 2
    least := i
    repeat j from i + 1 to n - 1
      if long[p][j] < long[p][least]
        least := j
    if least <> i
      swapLongs(p, i, least)

PRI searchLongs(p, n, v) : at | lo, hi, mid
  ' a binary search of a sorted list: the place of v, or -1
  lo := 0
  hi := n - 1
  repeat while lo =< hi
    mid := (lo + hi) / 2
    if long[p][mid] == v
      return mid
    if long[p][mid] < v
      lo := mid + 1
    else
      hi := mid - 1
  at := -1

PRI medianOf(p, n) : m
  sortLongs(p, n)
  m := long[p][n / 2]

' ---------------------------------------------------------------------------------------------
'  Bits
' ---------------------------------------------------------------------------------------------

PRI bitCount(v) : n
  repeat while v
    n += v & 1
    v >>= 1

PRI bitReverse(v, bits) : r | i
  repeat i from 0 to bits - 1
    r := (r << 1) | (v & 1)
    v >>= 1

PRI parityOf(v) : odd
  odd := bitCount(v) & 1

PRI topBit(v) : n
  ' the place of the highest bit set, or -1 for zero
  n := -1
  repeat while v
    n++
    v >>= 1

PRI rotateLeft(v, by) : r
  r := (v << by) | (v >> (32 - by))

PRI grayCode(v) : g
  g := v ^ (v >> 1)

PRI grayToBinary(g) : v
  v := g
  repeat while (g >>= 1)
    v ^= g

' ---------------------------------------------------------------------------------------------
'  Fixed-point arithmetic, 16.16
' ---------------------------------------------------------------------------------------------

CON FIX_ONE  = 1 << 16
    FIX_HALF = 1 << 15

PRI fixFromInt(i) : f
  f := i << 16

PRI fixToInt(f) : i
  i := (f + FIX_HALF) ~> 16

PRI fixMultiply(a, b) : r
  r := (a ** b) << 16 + (a * b) >> 16

PRI fixDivide(a, b) : r
  if b == 0
    return posx
  r := (a << 8) / (b ~> 8)

PRI fixLerp(a, b, t) : r
  ' from a to b by t (0..FIX_ONE)
  r := a + fixMultiply(b - a, t)

PRI fixSquareRoot(f) : r
  r := ^^f << 8

PRI filterStep(state, sample, shift) : r
  ' one step of a first-order low-pass: state moves a 1 / 2^shift part of the way to sample
  r := state + ((sample - state) ~> shift)

' ---------------------------------------------------------------------------------------------
'  Time
' ---------------------------------------------------------------------------------------------

VAR long startTicks

PRI timerStart
  startTicks := cnt

PRI timerMicros : us
  us := (cnt - startTicks) / (clkfreq / 1_000_000)

PRI timerMillis : ms
  ms := timerMicros / 1_000

PRI hasElapsed(ms) : yes
  yes := timerMillis => ms

' ---------------------------------------------------------------------------------------------
'  A report of the run so far
' ---------------------------------------------------------------------------------------------

PRI report(v) : r | n
  ' the latest value goes into the ring kept by the object below (Fly_Ring, which uses Fly_Math);
  ' gives a figure made of what that ring holds and of this file's own ring
  store.put(v)                                          ' down one level
  r := store.figure                                   ' down one level, and from there down another
  ringPut(v)
  n := decToText(ringSum, @scratch)
  textReverse(@scratch)
  r := clampTo(r + n + bitCount(ringMax - ringMin), 0, 255)
  r ^= tidy(grayCode(r))

' ---------------------------------------------------------------------------------------------
'  The evaluator
' ---------------------------------------------------------------------------------------------

PRI pushNum(v)
  if depth < STACK_SIZE
    stack[depth++] := v

PRI popNum : v
  if depth > 0
    v := stack[--depth]

PRI apply(op, a, b) : r
  ' a (op) b, op an index into opChars
  case op
    0: r := a + b
    1: r := a - b
    2: r := a * b
    3:
      if b
        r := a / b
      else
        r := 0
    4: r := a & b
    5: r := a | b
    6: r := a ^ b

PRI primary : v
  ' a number, a name, or an expression in brackets
  case kinds[cursor]
    TOK_NUM:
      v := values[cursor++]
    TOK_NAME:
      v := nameVal[values[cursor++]]
    TOK_OPEN:
      cursor++
      v := expression(0)
      if kinds[cursor] == TOK_CLOSE
        cursor++
    other:
      v := 0

PRI expression(minPrec) : v | op, prec, right
  ' precedence climbing: operators at or above minPrec
  v := primary
  repeat
    if kinds[cursor] <> TOK_OP
      quit
    op := values[cursor]
    prec := precedence[op]
    if prec < minPrec
      quit
    cursor++
    right := expression(prec + 1)
    v := apply(op, v, right)

PRI evaluate : v
  ' the value of the tokens, and a checksum of the text they came from
  cursor := 0
  depth := 0
  v := expression(0)
  pushNum(v)
  checksum := crcOf(@source, strsize(@source))
  v := clampTo(popNum + (checksum & 15), 0, 255)
  v := tidy(v)                                          ' and all the way back up to the top
