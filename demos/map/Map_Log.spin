'' Map_Log.spin - keeps a total.

VAR
  long  total, notes

PUB note(v)
  total += v
  tally

PRI tally
  notes++
  waitcnt(clkfreq / 20 + cnt)
