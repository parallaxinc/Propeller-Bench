'' p1mem - the host's hands on a P1 board's EEPROM (Propeller Bench, v183).
'' Loaded into RAM by the ROM's booter (nothing is installed), it takes commands on P31 and answers on P30, 8N1,
'' at 115,200 baud until told another. All numbers are little-endian. The EEPROM is on P28 (SCL) / P29 (SDA).
''
''   "V"                          -> "PM1", version (1 byte), the clock frequency (4 bytes)
''   "B" clocks-per-bit (4)       -> "b" at the old rate, then both sides use the new one (the host then asks "V")
''   "R" address (4) count (4)    -> count bytes, then (4) their sum + the address + the count (so a command that
''                                   arrived wrong does not pass). The address's bits 18..16 choose the device
''                                   ($A0 + 2 x them); a read runs on through the chip, so the host splits at 64 KB.
''   "W" address (4) 64 bytes sum(1) -> "K" written, "E" the sum did not match (nothing written), "N" the EEPROM did
''                                   not answer. One 64-byte page (the address a multiple of 64). The sum is the
''                                   low byte of the 64 bytes' and the address's four bytes' total.
''                                   With the address's bit 31 set nothing is written: "K" or "E" only (the
''                                   host proves a baud rate with it).
''   "X"                          -> "x", then the chip resets
''
'' One cog of PASM, no Spin left running: the receiver waits for the start bit's edge (WAITPNE) and samples by
'' WAITCNT, a page is received into cog registers (the hub is too slow between two bytes at 2 Mbaud).
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
  VERSION = 2

PUB main
  coginit(0, @entry, 0)

DAT
              org     0
entry         mov     outa, txm               ' TX idle high, SCL high; SDA's output bit stays 0 (it is driven low or let go)
              or      outa, sclm
              mov     dira, txm
              or      dira, sclm
              rdlong  frq, #0                 ' the clock frequency
              mov     t1, frq                 ' clocks per bit at 115,200: frq / 115200 by taking away
              mov     bitt, #0
:div          cmpsub  t1, baud0       wc
        if_c  add     bitt, #1
        if_c  jmp     #:div
              call    #setbit

cmd           call    #rx
              shr     rxd, #24
              cmp     rxd, #"R"       wz      ' (the two followed by more bytes first: at 2 Mbaud the next
        if_z  jmp     #c_read                 '  start bit is 40 clocks after this byte's stop bit begins)
              cmp     rxd, #"W"       wz
        if_z  jmp     #c_write
              cmp     rxd, #"B"       wz
        if_z  jmp     #c_baud
              cmp     rxd, #"V"       wz
        if_z  jmp     #c_ver
              cmp     rxd, #"X"       wz
        if_z  jmp     #c_exit
              jmp     #cmd                    ' anything else: not for us

c_ver         mov     txd, #"P"
              call    #tx
              mov     txd, #"M"
              call    #tx
              mov     txd, #"1"
              call    #tx
              mov     txd, #VERSION
              call    #tx
              mov     acc, frq
              call    #txlong
              jmp     #cmd

c_baud        call    #rxlong
              mov     txd, #"b"
              call    #tx
              mov     bitt, acc
              call    #setbit
              jmp     #cmd

c_exit        mov     txd, #"x"
              call    #tx
              shr     frq, #4                 ' (a 16th of a second for the byte to leave - the reset is at once)
              mov     t1, cnt
              add     t1, frq
              waitcnt t1, #0
              clkset  rst_

' ---- read: address, count -> the bytes, their sum
c_read        call    #rxlong
              mov     adr, acc
              call    #rxlong
              mov     cnt_, acc       wz
              mov     sum, adr                ' (the sum begins with the address and the count: a command
              add     sum, cnt_               '  that arrived wrong is not answered as if it were right)
        if_z  jmp     #:done
              call    #ee_addr                ' start, device (write), address
              call    #i2c_start              ' again, to read
              mov     i2d, devi
              or      i2d, #1
              call    #i2c_wr
:byte         cmp     cnt_, #1        wz      ' the last one is not acknowledged
              muxz    last, #1
              call    #i2c_rd
              add     sum, i2d
              mov     txd, i2d
              call    #tx
              djnz    cnt_, #:byte
              call    #i2c_stop
:done         mov     acc, sum
              call    #txlong
              jmp     #cmd

' ---- write a page: address, 64 bytes, their sum's low byte
c_write       call    #rxlong
              mov     adr, acc
              movd    :store, #buf
              mov     n1, #16
:long         mov     k, #4
:byte         call    #rx                     ' (the byte arrives in the top of rxd)
              shr     acc, #8
              or      acc, rxd
              djnz    k, #:byte
:store        mov     0-0, acc
              add     :store, d0
              djnz    n1, #:long
              call    #rx
              shr     rxd, #24
              ' the sum of what arrived
              movs    :get, #buf
              mov     n1, #16
              mov     sum, #0
:get          mov     acc, 0-0
              add     :get, #1
              mov     k, #4
:add          mov     t1, acc
              and     t1, #$FF
              add     sum, t1
              shr     acc, #8
              djnz    k, #:add
              djnz    n1, #:get
              mov     acc, adr                ' and the address's four bytes
              mov     k, #4
:adda         mov     t1, acc
              and     t1, #$FF
              add     sum, t1
              shr     acc, #8
              djnz    k, #:adda
              and     sum, #$FF
              cmp     sum, rxd        wz
              mov     txd, #"E"
        if_nz jmp     #:answer
              test    adr, dry        wz      ' the address's top bit: only a rehearsal ("K": it all arrived)
              mov     txd, #"K"
        if_nz jmp     #:answer
              ' the page
              call    #ee_addr
              mov     txd, #"N"
        if_c  jmp     #:stop
              movs    :get2, #buf
              mov     n1, #16
:get2         mov     acc, 0-0
              add     :get2, #1
              mov     k, #4
:out          mov     i2d, acc
              call    #i2c_wr
              shr     acc, #8
              djnz    k, #:out
              djnz    n1, #:get2
              call    #i2c_stop
              ' the EEPROM writes (5 ms at most): it does not answer its address until it is done
              mov     n1, #400
:poll         call    #i2c_start
              mov     i2d, devi
              call    #i2c_wr
        if_nc jmp     #:wrote
              call    #i2c_stop
              mov     t1, cnt
              add     t1, ms1_
              waitcnt t1, #0
              djnz    n1, #:poll
              mov     txd, #"N"
              jmp     #:answer
:wrote        mov     txd, #"K"
:stop         call    #i2c_stop
:answer       call    #tx
              jmp     #cmd

' ---- the EEPROM: start, the device's address for writing, the 16-bit address. C = it did not answer.
ee_addr       mov     devi, adr
              shr     devi, #15                ' bits 18..16 -> bits 3..1
              and     devi, #%1110
              or      devi, #$A0
              call    #i2c_start
              mov     i2d, devi
              call    #i2c_wr
        if_c  jmp     #ee_addr_ret
              mov     i2d, adr
              shr     i2d, #8
              call    #i2c_wr
              mov     i2d, adr
              call    #i2c_wr
ee_addr_ret   ret

i2c_start     andn    dira, sdam              ' SDA high, SCL high
              call    #idl
              or      outa, sclm
              call    #idl
              or      dira, sdam              ' SDA low while SCL is high
              call    #idl
              andn    outa, sclm
i2c_start_ret ret

i2c_stop      or      dira, sdam              ' SDA low
              call    #idl
              or      outa, sclm
              call    #idl
              andn    dira, sdam              ' SDA high while SCL is high
              call    #idl
i2c_stop_ret  ret

i2c_wr        shl     i2d, #24                ' the low 8 bits of i2d, MSB first; C = not acknowledged
              mov     n2, #8
:bit          shl     i2d, #1         wc
              muxnc   dira, sdam              ' a 0: driven low
              call    #idl
              or      outa, sclm
              call    #idl
              andn    outa, sclm
              djnz    n2, #:bit
              andn    dira, sdam
              call    #idl
              or      outa, sclm
              call    #idl
              test    sdam, ina       wc
              andn    outa, sclm
i2c_wr_ret    ret

i2c_rd        andn    dira, sdam              ' a byte into i2d; acknowledged unless last
              mov     i2d, #0
              mov     n2, #8
:bit          call    #idl
              or      outa, sclm
              call    #idl
              test    sdam, ina       wc
              rcl     i2d, #1
              andn    outa, sclm
              djnz    n2, #:bit
              test    last, #1        wz
              muxz    dira, sdam              ' not the last: SDA low = acknowledged
              call    #idl
              or      outa, sclm
              call    #idl
              andn    outa, sclm
              andn    dira, sdam
i2c_rd_ret    ret

idl           mov     td, cnt                 ' a little over a microsecond at 80 MHz: about 350 kHz
              add     td, idlt
              waitcnt td, #0
idl_ret       ret

' ---- serial
setbit        mov     bit15, bitt             ' the first sample: 1.5 bits after the edge, less what the code takes
              shr     bit15, #1
              add     bit15, bitt
              sub     bit15, #6
setbit_ret    ret

rx            waitpne rxm, rxm                ' the start bit's edge
              mov     t, cnt
              add     t, bit15
              mov     n, #8
:bit          waitcnt t, bitt
              test    rxm, ina        wc
              rcr     rxd, #1
              djnz    n, #:bit
              waitpeq rxm, rxm                ' the stop bit (at once if the last bit was a 1)
rx_ret        ret

rxlong        mov     k, #4                   ' four bytes into acc
:byte         call    #rx
              shr     acc, #8
              or      acc, rxd
              djnz    k, #:byte
rxlong_ret    ret

tx            or      txd, #$100              ' the stop bit
              shl     txd, #1                 ' the start bit
              mov     n, #10
              mov     t, cnt
              add     t, #24
:bit          shr     txd, #1         wc
              waitcnt t, bitt
              muxc    outa, txm
              djnz    n, #:bit
              waitcnt t, bitt                 ' the stop bit's time
tx_ret        ret

txlong        mov     k, #4                   ' acc, low byte first
:byte         mov     txd, acc
              and     txd, #$FF
              call    #tx
              shr     acc, #8
              djnz    k, #:byte
txlong_ret    ret

txm           long    1 << 30
rxm           long    1 << 31
sclm          long    1 << 28
sdam          long    1 << 29
baud0         long    115_200
idlt          long    80
ms1_          long    80_000
d0            long    1 << 9
rst_          long    $80
last          long    0
dry           long    $8000_0000
frq           res     1
bitt          res     1
bit15         res     1
t             res     1
td            res     1
t1            res     1
n             res     1
n1            res     1
n2            res     1
k             res     1
rxd           res     1
txd           res     1
acc           res     1
adr           res     1
cnt_          res     1
sum           res     1
devi           res     1
i2d           res     1
buf           res     16
              fit     496
