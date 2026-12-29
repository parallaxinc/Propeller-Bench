' tests/p1rtl: the counters and the waits. Cog 1 makes a pattern on P0..P3 (a count, 40..100 clocks a step); cog 2 runs
' CTRA and CTRB through all 32 modes in turn - the PLL modes with every PLLDIV - with A / B pins on the pattern for
' the logic modes and on P8..P15 for the outputs, reading PHSx and writing it; cog 3 does WAITPEQ / WAITPNE on the
' pattern and WAITCNT (with its flags and written result), noting CNT each time. (A WAITCNT first compares about 14 clocks
' after the MOV that read CNT: a target sooner than that waits a whole wrap.)
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
PUB main
  cognew(@pattern, 0)
  cognew(@ctrs, 0)
  cognew(@waits, 0)
  repeat

DAT
' ── cog 1: P0..P3 count up, each step 40..100 clocks apart ──
              org     0
pattern       mov     dira, #$F
              mov     pt, cnt
              add     pt, #100
:loop         add     pv, #1
              and     pv, #$F
              mov     outa, pv
              mov     pd, pv
              shl     pd, #2
              add     pd, #40
              waitcnt pt, pd
              jmp     #:loop
pv            long    0
pt            res     1
pd            res     1

' ── cog 2: every counter mode ──
              org     0
ctrs          mov     dira, hff00
              mov     mode, #0
mloop         mov     div, #0
dvloop        mov     c, mode
              shl     c, #26
              mov     t, div
              shl     t, #23
              or      c, t
              ' APIN / BPIN: the pattern's pins for the input modes, P8.. / P12.. for the outputs
              mov     t, mode
              and     t, #3
              cmp     mode, #8        wc
        if_c  add     t, #8
              or      c, t
              mov     t, mode
              shr     t, #2
              and     t, #3
        if_c  add     t, #12
              shl     t, #9
              or      c, t
              mov     frqa, frqs
              mov     frqb, frqs+1
              mov     phsa, mode
              mov     phsb, #0
              mov     ctra, c
              xor     c, hab00
              mov     ctrb, c
              mov     n, #6
:watch        mov     t, cnt
              add     t, #37
              waitcnt t, #0
              mov     v, phsa
              call    #rec
              mov     v, phsb
              call    #rec
              add     phsa, #3
              djnz    n, #:watch
              ror     frqs, #3
              ror     frqs+1, #5
              ' the PLL modes (1..3) with every divider; the others once
              add     div, #1
              cmp     mode, #4        wc
        if_c  cmp     div, #8         wz
        if_c_and_nz jmp #dvloop
              add     mode, #1
              cmp     mode, #32       wz
        if_nz jmp     #mloop
              mov     ctra, #0
              mov     ctrb, #0
              wrlong  hash, h7FF8
              cogid   t
              cogstop t
rec           rol     hash, #7
              xor     hash, v
rec_ret       ret
frqs          long    $1234_5678, $0800_0000
hff00         long    $FF00
hab00         long    $AB00
h7FF8         long    $7FF8
hash          long    0
mode          res     1
div           res     1
c             res     1
t             res     1
n             res     1
v             res     1

' ── cog 3: the waits ──
              org     0
waits         mov     wn, #40
:peq          mov     wd, wn
              and     wd, #$F
              waitpeq wd, #$F                 ' until P0..P3 show it
              mov     wv, cnt
              call    #wrec
              waitpne wd, #$F         wz, wc  ' until they don't
              mov     wv, cnt
              call    #wrec
              mov     wd, wn
              and     wd, #3
              waitpeq wd, #3          wr      ' (WR: writes the pins & mask - the ALU's result)
              mov     wv, wd
              call    #wrec
              djnz    wn, #:peq
              ' WAITCNT: its sum written back, its carry; 21..40 clocks ahead
              mov     wn, #20
:cnt          mov     wd, cnt
              add     wd, wn
              add     wd, #20
              waitcnt wd, wn          wz, wc
              mov     wv, cnt
              call    #wrec
              mov     wv, wd
              call    #wrec
              djnz    wn, #:cnt
              mov     wd, cnt
              add     wd, #50
              waitcnt wd, hFFFF       wc      ' 50 clocks, then the sum (+ $FFFF_FF00) carries
              muxc    wv, #1
              call    #wrec
              wrlong  whash, h7FFC
              cogid   wv
              cogstop wv
wrec          rol     whash, #11
              xor     whash, wv
wrec_ret      ret
hFFFF         long    $FFFF_FF00
h7FFC         long    $7FFC
whash         long    0
wn            res     1
wd            res     1
wv            res     1
