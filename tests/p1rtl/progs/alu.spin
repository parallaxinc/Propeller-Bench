' tests/p1rtl: every ALU instruction (opcodes %001000..%111000 but JMPRET) on 8 x 8 values, as register and as
' immediate source, in all four flag states, with WZ WC WR and with none; then the 16 conditions in the four flag
' states. Each result and its flags go into a running hash, written round a 4 KB ring at $6000.
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
  NV = 8
PUB main
  cognew(@entry, 0)
  repeat

DAT
              org     0
entry         mov     hubp, h6000
              mov     pass, #0
passloop      mov     opc, #8
oploop        cmp     opc, #%010111   wz
        if_z  jmp     #nextop
              cmp     opc, #%111001   wc
        if_nc jmp     #nextop
              mov     di, #0
dloop         mov     si, #0
sloop         mov     fl, #0
floop         mov     ins, opc
              shl     ins, #26
              or      ins, condall
              or      ins, dfield
              test    pass, #2        wz
        if_z  or      ins, zcrbits
              movs    getd, #vals
              add     getd, di
              movs    gets, #vals
              add     gets, si
              nop
getd          mov     dreg, 0-0
gets          mov     sreg, 0-0
              test    pass, #1        wz
        if_z  movs    ins, #sreg
        if_nz or      ins, ibit
        if_nz mov     t, sreg
        if_nz and     t, h1ff
        if_nz or      ins, t
              test    fl, #2          wz
              test    fl, #1          wc
ins           long    0
              call    #record
              add     fl, #1
              cmp     fl, #4          wz
        if_nz jmp     #floop
              add     si, #1
              cmp     si, #NV         wz
        if_nz jmp     #sloop
              add     di, #1
              cmp     di, #NV         wz
        if_nz jmp     #dloop
nextop        add     opc, #1
              cmp     opc, #64        wz
        if_nz jmp     #oploop
              add     pass, #1
              cmp     pass, #4        wz
        if_nz jmp     #passloop
' the conditions
              mov     cnd, #0
condloop      mov     fl, #0
cfloop        mov     ins2, movone
              mov     t, cnd
              shl     t, #18
              or      ins2, t
              mov     dreg, #0
              test    fl, #2          wz
              test    fl, #1          wc
ins2          long    0
              call    #record
              add     fl, #1
              cmp     fl, #4          wz
        if_nz jmp     #cfloop
              add     cnd, #1
              cmp     cnd, #16        wz
        if_nz jmp     #condloop
              wrlong  hash, h7FFC
              cogid   t
              cogstop t

record        muxc    flags, #1
              muxz    flags, #2
              rol     hash, #3
              xor     hash, dreg
              xor     hash, flags
              wrlong  hash, hubp
              add     hubp, #4
              and     hubp, h0fff
              or      hubp, h6000
record_ret    ret

vals          long    0, 1, 31, 32, $7FFF_FFFF, $8000_0000, $FFFF_FFFF, $A5C3_1E7B
ibit          long    1 << 22
zcrbits       long    %111 << 23
condall       long    %1111 << 18
dfield        long    dreg << 9
movone        long    %101000_0011_0000_000000000_000000001 | (dreg << 9)
h1ff          long    $1FF
h0fff         long    $0FFF
h6000         long    $6000
h7FFC         long    $7FFC
hash          long    0
flags         long    0
hubp          res     1
pass          res     1
opc           res     1
di            res     1
si            res     1
fl            res     1
t             res     1
cnd           res     1
dreg          res     1
sreg          res     1
