'' A VGA test picture for the Virtual P1's monitor: 640 x 480 at 60 Hz from one PASM cog (tests/p1-monitor-checks.js).
'' Pins as the Demo Board wires them: P16 V sync, P17 H sync, P18..P19 blue, P20..P21 green, P22..P23 red.
'' Eight bars of 80 pixels - white, yellow, cyan, green, magenta, red, blue, and one of single pixels black / white.
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
PUB main
  cognew(@vga, 0)
  repeat
    waitcnt(clkfreq + cnt)
DAT
        org     0
vga     mov     dira, vpins
        mov     frqa, vfrq
        mov     ctra, pll
        mov     vcfg, config
frame   mov     y, #480
vis     mov     vscl, vs_pix                ' 640 visible pixels: 8 bars of 5 WAITVIDs, 16 pixels each
        mov     bar, #8
        movd    wv, #bars
nextbar mov     n, #5
        mov     px, #0
        cmp     bar, #1         wz          ' the last bar: single pixels, colour 0 / colour 1
  if_z  mov     px, dots
wv      waitvid 0-0, px
        djnz    n, #wv
        add     wv, d1
        djnz    bar, #nextbar
        call    #hsync
        djnz    y, #vis
        mov     y, #10                      ' vertical front porch
        call    #blank
        xor     sync, vbit                  ' vertical sync: V low for 2 lines
        mov     y, #2
        call    #blank
        xor     sync, vbit
        mov     y, #33                      ' vertical back porch
        call    #blank
        jmp     #frame
blank   mov     vscl, vs_line               ' a line with nothing in it
        waitvid sync, #0
        call    #hsync
        djnz    y, #blank
blank_ret ret
hsync   mov     vscl, vs_fp                 ' front porch 16, sync 96 (H low), back porch 48
        waitvid sync, #0
        mov     vscl, vs_hs
        waitvid sync, allon
        mov     vscl, vs_bp
        waitvid sync, #0
hsync_ret ret
vpins   long    $00FF_0000                  ' P16..P23
pll     long    %00001 << 26 | %101 << 23   ' PLL internal, tap / 4
vfrq    long    $1420_0000                  ' NCO 6.29 MHz: PLL 100.6 MHz, / 4 = 25.16 MHz
config  long    %01 << 29 | 1 << 28 | 2 << 9 | $FF   ' VGA, four colours, group 2, all eight pins
vs_pix  long    1 << 12 | 16
vs_line long    1 << 12 | 640
vs_fp   long    1 << 12 | 16
vs_hs   long    1 << 12 | 96
vs_bp   long    1 << 12 | 48
d1      long    1 << 9
vbit    long    $01_01_01_01
allon    long    $5555_5555                  ' every pixel colour 1
dots    long    $4444_4444                  ' colour 0, colour 1, colour 0, ... (two bits a pixel, the first lowest)
sync    long    $03_03_01_03                ' colour 0: no sync (H and V high); colour 1: H low
bars    long    $FF_FF_FF_FF                ' white        (RRGGBBHV, sync bits high)
        long    $F3_F3_F3_F3                ' yellow
        long    $3F_3F_3F_3F                ' cyan
        long    $33_33_33_33                ' green
        long    $CF_CF_CF_CF                ' magenta
        long    $C3_C3_C3_C3                ' red
        long    $0F_0F_0F_0F                ' blue
        long    $03_03_FF_03                ' black / white
y       res     1
bar     res     1
n       res     1
px      res     1
        fit     496
