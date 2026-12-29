'' PAL colour bars for the Virtual P1's monitor: 312 lines, not interlaced, from one PASM cog (tests/p1-monitor-checks.js).
'' Pins as the Demo Board wires them: P12..P14. PLLA is 16 x the colour subcarrier (70.94 MHz); a line is 4540 of its
'' clocks (64 us). PAL: the burst swings 45 degrees either side of -U from line to line (hue 6, then hue 10) and V is
'' turned over on every other line - a hue h becomes 16 - h there.
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
PUB main
  cognew(@tv, 0)
  repeat
    waitcnt(clkfreq + cnt)
DAT
        org     0
tv      mov     dira, vpins
        mov     frqa, vfrq
        mov     ctra, pll
        mov     vcfg, config
frame   mov     y, #3                       ' vertical sync: 3 lines low but for their last 332 clocks
vsync   mov     vscl, vs_low                ' (a frame is 4095 clocks at most: the 4208 in two halves)
        waitvid csync, #0
        waitvid csync, #0
        mov     vscl, vs_sync
        waitvid cblank, #0
        djnz    y, #vsync
        mov     flip, #0
        mov     y, #20                      ' blank lines
        call    #blank
        mov     y, #280                     ' the picture
line    call    #hsync
        mov     vscl, vs_bar
        mov     bar, #8
wv      waitvid 0-0, #0
        add     wv, d1
        djnz    bar, #wv
        mov     vscl, vs_fp
        waitvid cblank, #0
        djnz    y, #line
        mov     y, #9
        call    #blank
        jmp     #frame
blank   call    #hsync
        mov     vscl, vs_rest
        waitvid cblank, #0
        djnz    y, #blank
blank_ret ret
hsync   xor     flip, #1        wz          ' this line's burst and bars: V up (z) or V turned over
        mov     cb, cburst_a
  if_z  mov     cb, cburst_b
        movd    wv, #bars_a
  if_z  movd    wv, #bars_b
        mov     vscl, vs_sync               ' sync 332 clocks (4.68 us)
        waitvid csync, #0
        mov     vscl, vs_burst              ' breezeway 4, burst 10 cycles, back porch 12 (of 16 clocks each)
        waitvid cb, burstpx
hsync_ret ret
vpins   long    $0000_7000                  ' P12..P14
pll     long    %00001 << 26 | %111 << 23   ' PLL internal, tap / 1
vfrq    long    238_028_094                 ' NCO 4.43362 MHz: PLL 70.94 MHz = 16 x 4.43361875 MHz
config  long    %11 << 29 | 1 << 26 | 1 << 9 | %0111_0000   ' composite, baseband on the group's upper pins with colour, two colours, group 1
vs_sync long    4 << 12 | 332
vs_low  long    8 << 12 | 2104
vs_burst long   16 << 12 | 416
vs_bar  long    4 << 12 | 460
vs_fp   long    4 << 12 | 112
vs_rest long    4 << 12 | 3792
d1      long    1 << 9
burstpx long    $0000_3FF0
csync   long    $00_00_00_00
cblank  long    $02_02_02_02
cburst_a long   $02_02_6A_02                ' the burst at 135 degrees: hue 6
cburst_b long   $02_02_AA_02                ' and at 225: hue 10
bars_a  long    $07                         ' white
        long    $8E                         ' yellow
        long    $DD                         ' cyan
        long    $BC                         ' green
        long    $3C                         ' magenta
        long    $5B                         ' red
        long    $0B                         ' blue
        long    $02                         ' black
bars_b  long    $07
        long    $8E                         ' 16 - 8
        long    $3D                         ' 16 - 13
        long    $5C
        long    $DC
        long    $BB
        long    $0B
        long    $02
y       res     1
bar     res     1
flip    res     1
cb      res     1
        fit     496
