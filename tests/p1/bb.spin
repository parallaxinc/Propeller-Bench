' tests: the Virtual P1's breadboard. Cog 1 copies P0 (a button with a pull-down) to P16 (a red LED through 220
' ohms), and P1 (a pot's wiper) to P17; cog 2 times an RC on P2: drives it high for 2 ms, lets go, and counts the
' clocks until it reads low (10k + 100 nF: 0.69 RC = ~0.7 ms = ~55,000 clocks), writing the count to $7000.
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
PUB main
  cognew(@copy, 0)
  cognew(@rctime, 0)

DAT
              org     0
copy          mov     dira, h30000
:loop         mov     t, ina
              and     t, #3
              shl     t, #16
              mov     outa, t
              jmp     #:loop
h30000        long    $3_0000
t             res     1

              org     0
rctime        or      outa, #4
              or      dira, #4
              mov     t2, cnt
              add     t2, ms2
              waitcnt t2, #0
              andn    dira, #4                ' let go: the cap discharges through 10k
              mov     t1, cnt
              waitpne four, #4                ' until P2 reads low
              mov     t2, cnt
              sub     t2, t1
              wrlong  t2, h7000
              jmp     #rctime
four          long    4
ms2           long    160_000
h7000         long    $7000
t1            res     1
t2            res     1

{ breadboard
  BTN1: button P0 3V3
  R1:   r P0 GND 10k
  R2:   r P16 A 220
  LED1: led A GND red
  POT1: pot 3V3 P1 GND 10k 30%
  R3:   r P2 GND 10k
  C1:   c P2 GND 100n
}
