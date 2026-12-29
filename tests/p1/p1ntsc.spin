'' NTSC colour bars for the Virtual P1's monitor: 262 lines, not interlaced, from one PASM cog (tests/p1-monitor-checks.js).
'' Pins as the Demo Board wires them: P12..P14 through 1.1 k, 560 and 270 ohm to the TV jack (a 3-bit DAC).
'' PLLA is 16 x the colour subcarrier (57.27 MHz); a "pixel" here is 8 of its clocks, half a subcarrier cycle: a line is
'' 455 of them (63.56 us). Colour bytes: hue in bits 7..4, bit 3 = colour on, level in bits 2..0 (0 sync, 2 black, 7 white).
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
frame   mov     y, #3                       ' vertical sync: 3 lines low but for the last 34 pixels
vsync   mov     vscl, vs_low
        waitvid csync, #0
        mov     vscl, vs_sync
        waitvid cblank, #0
        djnz    y, #vsync
        mov     y, #16                      ' blank lines
        call    #blank
        mov     y, #240                     ' the picture
line    call    #hsync
        movd    wv, #bars                   ' (an instruction before the one it changes: the next is already fetched)
        mov     vscl, vs_bar
        mov     bar, #8
wv      waitvid 0-0, #0
        add     wv, d1
        djnz    bar, #wv
        mov     vscl, vs_fp
        waitvid cblank, #0
        djnz    y, #line
        mov     y, #3
        call    #blank
        jmp     #frame
blank   call    #hsync
        mov     vscl, vs_rest
        waitvid cblank, #0
        djnz    y, #blank
blank_ret ret
hsync   mov     vscl, vs_sync               ' sync 34 pixels (4.75 us)
        waitvid csync, #0
        mov     vscl, vs_burst              ' breezeway 4, burst 18 (9 cycles), back porch 11
        waitvid cburst, burstpx
hsync_ret ret
vpins   long    $0000_7000                  ' P12..P14
pll     long    %00001 << 26 | %110 << 23   ' PLL internal, tap / 2
vfrq    long    384_350_767                 ' NCO 7.159 MHz: PLL 114.5 MHz, / 2 = 57.27 MHz = 16 x 3.579545 MHz
config  long    %11 << 29 | 1 << 26 | 1 << 9 | %0111_0000   ' composite, baseband on the group's upper pins with colour, two colours, group 1
vs_sync long    8 << 12 | (34 * 8)
vs_low  long    8 << 12 | (421 * 8)
vs_burst long    8 << 12 | (33 * 8)
vs_bar  long    8 << 12 | (47 * 8)
vs_fp   long    8 << 12 | (12 * 8)
vs_rest long    8 << 12 | (388 * 8)
d1      long    1 << 9
burstpx long    $003F_FFF0
csync   long    $00_00_00_00
cblank  long    $02_02_02_02
cburst  long    $02_02_8A_02                ' colour 1: the burst - hue 8, colour on, level 2
bars    long    $07                         ' white
        long    $8E                         ' yellow   (hue 8: the burst's own)
        long    $DD                         ' cyan
        long    $BC                         ' green
        long    $3C                         ' magenta
        long    $5B                         ' red
        long    $0B                         ' blue
        long    $02                         ' black
y       res     1
bar     res     1
        fit     496
