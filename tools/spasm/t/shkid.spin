VAR
  long v, n
  byte tag
PUB put(x)
  v := x
  n++
  tag := x & 7
PUB get
  return v + n * 100 + tag * 10000
