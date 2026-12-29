' tests: the Virtual P1's terminal - a PASM UART on P31 (RX) / P30 (TX) at 115200 that answers each byte with the
' next one (a -> b), so what comes back has been through the P1. Prints "ready" first.
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
PUB main
  cognew(@entry, 0)

DAT
              org     0
entry         or      outa, txmask
              or      dira, txmask
              mov     b, #"r"
              call    #tx
              mov     b, #"e"
              call    #tx
              mov     b, #"a"
              call    #tx
              mov     b, #"d"
              call    #tx
              mov     b, #"y"
              call    #tx
              mov     b, #13
              call    #tx
loop          waitpne rxmask, rxmask          ' a start bit
              mov     t, cnt
              add     t, half
              add     t, bitt
              mov     n, #8
              mov     b, #0
:bits         waitcnt t, bitt
              test    rxmask, ina     wc
              rcr     b, #1
              djnz    n, #:bits
              shr     b, #24
              waitcnt t, bitt                 ' the stop bit
              add     b, #1
              call    #tx
              jmp     #loop
tx            or      b, #$100
              shl     b, #1
              mov     n, #10
              mov     t, cnt
              add     t, bitt
:tx           shr     b, #1           wc
              muxc    outa, txmask
              waitcnt t, bitt
              djnz    n, #:tx
tx_ret        ret
txmask        long    1 << 30
rxmask        long    1 << 31
bitt          long    80_000_000 / 115_200
half          long    80_000_000 / 115_200 / 2
b             res     1
n             res     1
t             res     1
