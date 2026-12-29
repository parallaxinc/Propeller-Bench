' Fly_Math.spin - the third level down: small sums for Fly_Ring.spin
' (Fly_Parser.spin -> Fly_Ring.spin -> Fly_Math.spin)

PUB limit(v, lo, hi) : r
  ' v kept between lo and hi
  r := lo #> v <# hi

PUB mean(total, n) : r
  ' total over n, rounded to the nearest; 0 when there is nothing to share it among
  if n < 1
    return 0
  r := (total + n / 2) / n

PUB spread(lo, hi) : r
  ' how far apart two values are
  r := ||(hi - lo)

PUB bits(v) : n
  ' how many bits of v are set
  repeat while v
    n += v & 1
    v >>= 1

PUB scale(v, percent) : r
  r := mean(v * percent, 100)
