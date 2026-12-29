VAR
  long  flips
PUB toggle(pin)
  !outa[pin]
  flips++
