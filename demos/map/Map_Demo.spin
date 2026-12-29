'' Map_Demo.spin - four cogs at work through three levels of objects.
'' Made to try the app map (View > App map) and the call path above the code.
''
''   cog 0   go         works the LEFT arm:   go > left.reach > joint.bend > pulse.out > hold
''   cog 1   sweep      works the RIGHT arm:  sweep > reach > joint.bend > pulse.out > hold
''   cog 2   watch      adds up and logs:     watch > log.note > tally
''   cog 3   blink      PASM, in this file
''
'' Try: a breakpoint on the waitcnt line of Map_Pulse.spin, then Debug. Both arms come
'' through that line, each by its own path. Click a cog's number in the map to see its path.
'' On a QuickStart board the LEDs on P16..P20 show the work.

CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000

OBJ
  left  : "Map_Arm"             ' the same file twice: two arms,
  right : "Map_Arm"             ' each with its own joints and variables
  log   : "Map_Log"

VAR
  long  stack[48]
  long  beats

PUB go | n
  left.setup(17)                ' LEDs P17, P18
  right.start(19)               ' cog 1: the right arm works by itself, LEDs P19, P20
  cognew(watch, @stack)         ' cog 2
  cognew(@blink, 0)             ' cog 3
  repeat                        ' cog 0: the left arm, worked from here
    left.reach(n)
    n := (n + 15) // 90
    rest

PRI rest
  waitcnt(clkfreq / 50 + cnt)

PRI watch
  repeat
    beats++
    log.note(left.angle + right.angle)

DAT
              org
blink         or      dira, pinmask
:loop         xor     outa, pinmask
              mov     t, cnt
              add     t, period
              waitcnt t, #0
              jmp     #:loop

pinmask       long    1 << 16
period        long    20_000_000
t             res     1
