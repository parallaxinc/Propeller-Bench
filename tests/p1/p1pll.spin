'' The counter PLL's lock, as VIRTUAL-P1-FIXES.md item 4 measured it on a P8X32A (tests/p1-silicon-checks.js): CTRA
'' switches the PLL on at 128 MHz (off and on again, with the video generator's frames of 64 of its cycles already
'' going round), and the cog notes CNT at every WAITVID - 40 clocks a frame once the PLL is locked. Then FRQA is
'' halved (80 clocks a frame), doubled again, and raised by 1 %.
'' The times are left in the cog's own registers from "buf" (48 at switch-on, 24 after each change of FRQA).
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
PUB main
  cognew(@go, 0)
  repeat
    waitcnt(clkfreq + cnt)
DAT
        org     0
go      mov     vscl, scale
        mov     vcfg, config
        mov     frqa, f128
        mov     ctra, pll                   ' the PLL on, and the frames going round: 600 of them to settle in
        mov     n, #300
first   waitvid zero, #0
        waitvid zero, #0
        djnz    n, #first
        mov     ctra, #0                    ' off (a frame has just begun) ...
        mov     n, #48
        nop
        nop
        mov     ctra, pll                   ' ... and on again: the frames from here are noted
        call    #note
        mov     n, #24
        mov     frqa, f64                   ' an octave down
        call    #note
        mov     n, #24
        mov     frqa, f128                  ' and up again
        call    #note
        mov     n, #24
        mov     frqa, f129                  ' and 1 % more
        call    #note
done    jmp     #done
note    waitvid zero, #0
st      mov     buf, cnt
        add     st, d1
        djnz    n, #note
note_ret ret
pll     long    %00001 << 26 | %111 << 23   ' PLL internal, tap / 1
f128    long    $1999_999A                  ' NCO 8 MHz: PLL 128 MHz
f64     long    $0CCC_CCCD                  ' NCO 4 MHz: PLL 64 MHz
f129    long    $19DB_22D1                  ' 1 % more
scale   long    1 << 12 | 64                ' 64 PLLA clocks a frame
config  long    %01 << 29                   ' VGA mode, no pins
d1      long    1 << 9
zero    long    0
n       res     1
buf     res     120
        fit     496
