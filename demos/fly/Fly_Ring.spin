' Fly_Ring.spin - the second level: a ring of the last sixteen results, and figures made from them
' (used by Fly_Parser.spin; it uses Fly_Math.spin for its sums)

CON SIZE = 16

OBJ math : "Fly_Math"

VAR long ring[SIZE]                     ' the values, the newest at head - 1
    long head
    long count

PUB clear
  head := 0
  count := 0

PUB put(v)
  ' a new value in, the oldest out once the ring is full
  ring[head] := math.limit(v, -9999, 9999)
  head := (head + 1) // SIZE
  if count < SIZE
    count++

PUB get(back) : v
  ' the value put in `back` puts ago (0 the latest), or 0 if there is none
  if back < count
    v := ring[(head - 1 - back + SIZE) // SIZE]

PUB sum : total | i
  repeat i from 0 to count - 1
    total += get(i)

PUB least : m | i, v
  m := posx
  repeat i from 0 to count - 1
    v := get(i)
    if v < m
      m := v

PUB most : m | i, v
  m := negx
  repeat i from 0 to count - 1
    v := get(i)
    if v > m
      m := v

PUB figure : r | average, range
  ' one figure for the pins from what the ring holds: its mean, and how wide it ranges
  average := math.mean(sum, count)
  range := math.spread(least, most)
  r := math.limit(average + math.bits(range), 0, 255)
  r := math.scale(r, 90)
