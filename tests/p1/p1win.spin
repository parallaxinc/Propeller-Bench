CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
VAR
  long stack[20]
  long ticks
PUB main | id
  dira[16..17]~~
  ctra := %00100 << 26 | 16                 ' NCO single-ended on P16
  frqa := 53_687                            ' 80 MHz * 53687 / 2^32 = 1.000 kHz
  ctrb := %01010 << 26 | 5                  ' POSEDGE detector on P5
  frqb := 1
  id := locknew
  lockset(id)
  cognew(blink(18), @stack)
  cognew(@vga, @ticks)
  repeat
    waitcnt(clkfreq / 1000 + cnt)
    ticks++
PRI blink(pin)
  dira[pin]~~
  ctra := %00010 << 26 | %101 << 23 | pin   ' PLL single-ended, tap / 4
  frqa := $1999_999A                        ' NCO 8 MHz: PLL 128 MHz, / 4 = 32 MHz
  ctrb := %00110 << 26 | 19                 ' DUTY on P19 - but DIRA[19] is left 0
  frqb := $4000_0000                        ' 25 %
  repeat
    waitpeq(|< 7, |< 7, 0)
DAT
        org     0
vga     mov     dira, vpins
        mov     ctra, pll
        mov     frqa, vfrq
        mov     vscl, scale
        mov     vcfg, config
:loop   waitvid colors, pixels
        jmp     #:loop
vpins   long    $00FC_0000                  ' P23..P18 of group 2 (P16..P23)
pll     long    %00001 << 26 | %101 << 23   ' PLL internal, tap / 4
vfrq    long    $1420_0000                  ' NCO 6.29 MHz: PLL 100.6 MHz, / 4 = 25.16 MHz
scale   long    1 << 12 | 32                ' 1 PLLA clock a pixel, 32 a frame
config  long    %01 << 29 | 1 << 28 | 2 << 9 | $FC   ' VGA, four colours, group 2, pins %1111_1100
colors  long    $FC_30_0C_C0                ' white, green, blue, red
pixels  long    %%3210_3210_3210_3210
        fit     496
