' tests/p1rtl: JMPRET (JMP / CALL / RET), DJNZ, TJNZ, TJZ - taken or not - for D values 0, 1, 2, $8000_0000 and
' $FFFF_FFFF, with WZ WC WR and with none, immediate and register targets, every condition in every flag state.
' What happened (the jump, D, the flags) goes into a running hash.
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
PUB main
  cognew(@entry, 0)
  repeat

DAT
              org     0
entry         mov     hubp, h6000
              mov     oi, #0
oploop        movs    getop, #ops
              add     getop, oi
              mov     pass, #0
passloop      mov     di, #0
dloop         mov     cnd, #0
condloop      mov     fl, #0
floop         nop
getop         mov     ins, 0-0
              mov     t, cnd
              shl     t, #18
              or      ins, t
              test    pass, #2        wz
        if_z  or      ins, zcrbits
              test    pass, #1        wz
        if_z  or      ins, #taken
        if_z  or      ins, ibit
        if_nz movs    ins, #treg
              movs    getd, #vals
              add     getd, di
              nop
getd          mov     dreg, 0-0
              mov     jumped, #0
              test    fl, #2          wz
              test    fl, #1          wc
ins           long    0
              jmp     #after
taken         mov     jumped, #1
after         muxc    flags, #1
              muxz    flags, #2
              rol     hash, #5
              xor     hash, dreg
              xor     hash, flags
              xor     hash, jumped
              wrlong  hash, hubp
              add     hubp, #4
              and     hubp, h0fff
              or      hubp, h6000
              add     fl, #1
              cmp     fl, #4          wz
        if_nz jmp     #floop
              add     cnd, #1
              cmp     cnd, #16        wz
        if_nz jmp     #condloop
              add     di, #1
              cmp     di, #5          wz
        if_nz jmp     #dloop
              add     pass, #1
              cmp     pass, #4        wz
        if_nz jmp     #passloop
              add     oi, #1
              cmp     oi, #4          wz
        if_nz jmp     #oploop
' CALL / RET as the assembler makes them, and a DJNZ loop's timing (CNT before and after)
              mov     t0, cnt
              call    #subr
              mov     n, #37
:loop         djnz    n, #:loop
              mov     t1, cnt
              sub     t1, t0
              xor     hash, t1
              wrlong  hash, h7FFC
              cogid   t
              cogstop t
subr          add     hash, #7
subr_ret      ret

ops           long    %010111_0000_0000_000000000_000000000 | (dreg << 9)
              long    %111001_0000_0000_000000000_000000000 | (dreg << 9)
              long    %111010_0000_0000_000000000_000000000 | (dreg << 9)
              long    %111011_0000_0000_000000000_000000000 | (dreg << 9)
vals          long    0, 1, 2, $8000_0000, $FFFF_FFFF
treg          long    taken
ibit          long    1 << 22
zcrbits       long    %111 << 23
h0fff         long    $0FFF
h6000         long    $6000
h7FFC         long    $7FFC
hash          long    0
flags         long    0
jumped        long    0
hubp          res     1
oi            res     1
pass          res     1
di            res     1
cnd           res     1
fl            res     1
t             res     1
t0            res     1
t1            res     1
n             res     1
dreg          res     1
