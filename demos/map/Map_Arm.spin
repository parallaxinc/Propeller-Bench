'' Map_Arm.spin - an arm of two joints. Map_Demo.spin has two of these.

OBJ
  joint[2] : "Map_Joint"

VAR
  long  stack[64]
  long  target, pos

PUB setup(pin)
  joint[0].setup(pin)
  joint[1].setup(pin + 1)

PUB start(pin)
  setup(pin)
  cognew(sweep, @stack)         ' this arm in a cog of its own

PUB reach(a)
  target := a
  joint[0].bend(a)
  joint[1].bend(a / 2)
  pos := a

PUB angle
  return pos

PRI sweep | a
  repeat
    repeat a from 0 to 80 step 20
      reach(a)
