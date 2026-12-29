' tests/p1rtl: hub reads and writes of every size at every alignment, in RAM and in both ROM halves, with their
' flags; COGID, COGINIT (new until none are free, then by number), COGSTOP, LOCKNEW until none are free, LOCKSET /
' LOCKCLR with C, LOCKRET, CLKSET (no reset); with workers in the other cogs all hammering the hub at once.
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
PUB main
  wpar := ($5800 >> 2) << 18 | (@worker >> 2) << 4 | %1000      ' (PASM has no COGNEW: COGINIT with the "new" bit)
  cognew(@entry, 0)
  repeat

DAT
              org     0
entry         mov     hubp, h6000
' reads: every size, offsets 0..7, from a RAM block and three ROM places
              mov     bi, #0
bloop         movs    getb, #bases
              add     getb, bi
              nop
getb          mov     base, 0-0
              mov     off, #0
oloop         mov     a, base
              add     a, off
              rdbyte  v, a            wz, wc
              call    #rec
              rdword  v, a            wz, wc
              call    #rec
              rdlong  v, a            wz, wc
              call    #rec
              add     off, #1
              cmp     off, #8         wz
        if_nz jmp     #oloop
              add     bi, #1
              cmp     bi, #5          wz
        if_nz jmp     #bloop
' writes of every size at offsets 0..7, each block read back as longs
              mov     off, #0
wloop         mov     a, h5000
              add     a, off
              wrbyte  pat, a          wz, wc
              call    #rec
              add     a, #16
              wrword  pat, a          wz, wc
              call    #rec
              add     a, #16
              wrlong  pat, a          wz, wc
              call    #rec
              rol     pat, #7
              add     off, #1
              cmp     off, #8         wz
        if_nz jmp     #wloop
              mov     a, h5000
              mov     n, #16
rbloop        rdlong  v, a
              call    #rec
              add     a, #4
              djnz    n, #rbloop
' system: COGID, LOCKNEW until refused, LOCKSET / LOCKCLR with C, LOCKRET
              cogid   v               wz, wc
              call    #rec
              mov     n, #9
lnloop        locknew v               wz, wc
              call    #rec
              djnz    n, #lnloop
              mov     n, #0
lsloop        mov     v, n
              lockset v               wc
              call    #rec
              mov     v, n
              lockset v               wc
              call    #rec
              mov     v, n
              lockclr v               wc
              call    #rec
              add     n, #1
              cmp     n, #10          wz
        if_nz jmp     #lsloop
              mov     n, #0
lrloop        mov     v, n
              lockret v               wz, wc
              call    #rec
              add     n, #2
              cmp     n, #8           wz
        if_nz jmp     #lrloop
              locknew v               wz, wc
              call    #rec
' COGINIT: new workers until none are free (each hammers the hub), then COGSTOP them and start one by number
              mov     n, #8
cnloop        mov     v, wpar
              coginit v               wz, wc
              call    #rec
              djnz    n, #cnloop
              mov     t, cnt
              add     t, h4000
              waitcnt t, #0
              mov     n, #6                   ' cogs 7..2 (0 runs Spin, 1 is this one)
csloop        mov     v, n
              add     v, #1
              cogstop v               wz, wc
              call    #rec
              djnz    n, #csloop
              mov     v, wpar
              andn    v, #%1000
              or      v, #5
              coginit v               wz, wc
              call    #rec
              mov     t, cnt
              add     t, #200
              waitcnt t, #0
              mov     v, #5
              cogstop v
' CLKSET to another mode and back (no reset bit)
              mov     v, #$68
              clkset  v
              mov     v, #$6F
              clkset  v               wz, wc
              call    #rec
              wrlong  hash, h7FFC
              cogid   t
              cogstop t

rec           muxc    flags, #1
              muxz    flags, #2
              rol     hash, #3
              xor     hash, v
              xor     hash, flags
              wrlong  hash, hubp
              add     hubp, #4
              and     hubp, h0fff
              or      hubp, h6000
rec_ret       ret

bases         long    $4FF0, $8000, $BFF8, $E7F8, $FFF8
wpar          long    0
pat           long    $8142_A5F7
h0fff         long    $0FFF
h4000         long    $4000
h5000         long    $5000
h6000         long    $6000
h7FFC         long    $7FFC
hash          long    0
flags         long    0
hubp          res     1
bi            res     1
base          res     1
off           res     1
a             res     1
v             res     1
n             res     1
t             res     1

' a worker: reads and writes its own long and a shared one, round and round
              org     0
worker        mov     wa, par
              cogid   wid
              shl     wid, #2
              add     wa, wid
:loop         rdlong  wv, wa
              add     wv, #1
              wrlong  wv, wa
              rdbyte  wv, wshared
              wrword  wid, wshared
              jmp     #:loop
wshared       long    $5900
wa            res     1
wid           res     1
wv            res     1
