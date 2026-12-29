'' Map_Joint.spin - one joint: an angle becomes a pulse.

OBJ
  pulse : "Map_Pulse"

VAR
  long  pin, now

PUB setup(p)
  pin := p

PUB bend(a) | w
  w := limit(a) * 400 + 20_000
  pulse.out(pin, w)
  now := a

PRI limit(a)
  return 0 #> a <# 90
