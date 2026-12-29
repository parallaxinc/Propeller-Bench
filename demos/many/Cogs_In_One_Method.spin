{{ Cogs_In_One_Method.spin

  Seven cogs in the same method, each with its own local w (100, 200 .. 700).
  Debug it on the real P1 (or Run it on the Virtual P1), pause, switch Values on:
  the box over w has one value a cog. Right-click or double-click a value in
  that box: the menu and the field are for the cog whose value you pointed at.

  Seven, not eight: on a real P1 the debugger keeps cog 7 for itself.
  (For eight on the Virtual P1, change "0 to 5" to "0 to 6".)
}}
CON _clkmode = xtal1 + pll16x
    _xinfreq = 5_000_000

VAR long stk[7 * 48]

PUB go | i
  repeat i from 0 to 5
    cognew(work(i + 2), @stk[i * 48])
  waitcnt(clkfreq / 100 + cnt)
  work(1)

PRI work(a) | w
  w := a * 100
  repeat
    w += 0
