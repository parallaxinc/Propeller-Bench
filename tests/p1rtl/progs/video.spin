' tests/p1rtl: the video generator. Cog 1 runs CTRA as the PLL (internal mode, every PLLDIV from 4 up) for the
' video clock and CTRB as a PLL for the broadcast carrier, then for each of 8 setups - VGA 2- and 4-colour,
' composite baseband with and without chroma, broadcast with and without chroma, aural from cog 2's PLLA, pin groups
' 0..3 - sets VCFG / VSCL and does 24 WAITVIDs with changing colours and pixels. Cog 2 runs a PLL for the aural.
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
PUB main
  cognew(@aural, 0)
  cognew(@video, 0)
  repeat

DAT
              org     0
aural         mov     frqa, afrq
              mov     ctra, actr
:loop         jmp     #:loop
afrq          long    $0310_0000
actr          long    %00001 << 26 | 6 << 23

              org     0
video         mov     si, #0
setup         movs    :getv, #vcfgs
              add     :getv, si
              movs    :gets, #vscls
              add     :gets, si
              movs    :getf, #frqs
              add     :getf, si
              mov     t, si
              and     t, #3
              add     t, #4
              shl     t, #23
              or      t, pllint
              mov     ctra, t                 ' PLLDIV 4..7
              mov     ctrb, carr
              mov     frqb, cfrq
:getf         mov     frqa, 0-0
:getv         mov     vcfg, 0-0
:gets         mov     vscl, 0-0
              ' DIR for the pin group VCFG names
              mov     t, vcfg
              shr     t, #9
              and     t, #3
              shl     t, #3
              mov     dira, #$FF
              shl     dira, t
              mov     n, #24
:frame        waitvid colors, pixels
              rol     colors, #5
              xor     colors, n
              ror     pixels, #3
              add     pixels, n
              djnz    n, #:frame
              add     si, #1
              cmp     si, #8          wz
        if_nz jmp     #setup
              mov     vcfg, #0
              mov     dira, #0
              wrlong  colors, h7FFC
              cogid   t
              cogstop t

'                   mode   4c chB chC aural  group  pins
vcfgs         long    %0_01_0_0_0_000 << 23 | 0 << 9 | $FF
              long    %0_01_1_0_0_000 << 23 | 1 << 9 | $FF
              long    %0_10_0_0_0_000 << 23 | 2 << 9 | $F7
              long    %0_10_1_0_1_000 << 23 | 3 << 9 | $FF
              long    %0_11_0_0_0_010 << 23 | 0 << 9 | $FF
              long    %0_11_1_1_0_010 << 23 | 1 << 9 | $FF
              long    %0_11_0_1_1_111 << 23 | 2 << 9 | $7F
              long    %0_10_1_1_1_010 << 23 | 3 << 9 | $FF
vscls         long    1 << 12 | 32, 4 << 12 | 64, 2 << 12 | 16, 3 << 12 | 48, 1 << 12 | 16, 5 << 12 | 160, 16 << 12 | 160, 8 << 12 | 255
frqs          long    $0400_0000, $0200_0000, $0800_0000, $0100_0000, $0400_0000, $0080_0000, $0600_0000, $0300_0000
pllint        long    %00001 << 26
carr          long    %00001 << 26 | 7 << 23
cfrq          long    $0F00_0000
colors        long    $0207_0D5C
pixels        long    $E4E4_1B1B
h7FFC         long    $7FFC
si            res     1
t             res     1
n             res     1
