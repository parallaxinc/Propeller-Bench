VAR
  long total, last
PUB plus(x) : r
  total += x
  last := x
  return total
PUB get
  return total * 100 + last
