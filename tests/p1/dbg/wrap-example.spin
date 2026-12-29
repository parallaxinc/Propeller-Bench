' Made by Propeller Bench: user run under the debug interpreter (do not edit)
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
  DBG_HB   = $06D
  DBG_RA   = $072

OBJ
  u : "user"

PUB dbg_main | p
  long[@dbg_interp][DBG_HB] := @dbg_code
  long[@dbg_interp][DBG_RA] := @dbg_run
  p := @dbg_interp
  byte[@dbg_run][$73] := p >> 8
  byte[@dbg_run][$74] := p
  p := @dbg_run + $89
  byte[@dbg_run][$2E] := p >> 8
  byte[@dbg_run][$2F] := p
  word[@dbg_launch][1] := word[6]
  word[@dbg_launch][2] := word[8]
  word[@dbg_launch][3] := word[10]
  word[@dbg_launch][4] := word[6] + word[word[6] + 8]            ' the second method's code
  word[@dbg_launch][5] := word[10] + 4
  long[$7FFC] := @dbg_slots
  dbg_kbit := clkfreq / 115_200
  dbg_kbit15 := dbg_kbit + dbg_kbit / 2
  cognew(@dbg_kern, 0)
  coginit(0, @dbg_interp, @dbg_launch)

PUB dbg_second
  u.main
  cogstop(cogid)

DAT
dbg_launch    long    0, 0, 0

dbg_slots     long    0[64]                   ' per cog: stopped at (pcurr), dcurr, dbase, vbase, pbase, go, -, -

DAT           org     0
' run by the interpreter's LMM loop: pc ($06C) holds the hub address of the next long
dbg_code      if_c    add     $06C, #(dbg_str - dbg_brk) * 4
dbg_brk       mov     $003, $06C
              sub     $003, #(dbg_brk + 1) * 4 + 256
              mov     $004, $1E9
              shl     $004, #5
              add     $003, $004              ' this cog's slot
              add     $003, #4
              wrlong  $1EF, $003
              add     $003, #4
              wrlong  $1ED, $003
              add     $003, #4
              wrlong  $1EC, $003
              add     $003, #4
              wrlong  $1EB, $003
              sub     $003, #16
              wrlong  $1EE, $003              ' stopped, and where
              add     $003, #20
dbg_wait      rdlong  $004, $003  wz          ' until the debugger says go: $100 + the bytecode that belongs here
        if_z  sub     $06C, #8
              mov     $005, #0
              wrlong  $005, $003
              sub     $003, #20
              wrlong  $005, $003              ' running again
              mov     $005, $004
              and     $005, #$FF
              jmp     #$00B                   ' on with that bytecode
dbg_str if_nz add     $06C, #(dbg_cmp - dbg_siz) * 4
dbg_siz       mov     $002, $000              ' STRSIZE (the pointer was popped at $062)
              mov     $000, #0
dbg_sizl      rdbyte  $003, $002  wz
        if_nz add     $002, #1
        if_nz add     $000, #1
        if_nz sub     $06C, #16
              jmp     #$158
dbg_cmp       jmpret  $1DE, #$1DA             ' STRCOMP: pop the two pointers
dbg_cmpl      rdbyte  $003, $000
              add     $000, #1
              rdbyte  $004, $001
              add     $001, #1
              cmp     $003, $004  wz
        if_nz jmp     #$12C                   ' they differ: false
              cmp     $003, #0  wz
        if_z  jmp     #$12C                   ' both ended: true
              sub     $06C, #36

DAT           org     0
' THE DEBUG KERNEL: a cog that answers the app over the Prop Plug's pins (P31 in, P30 out, 115,200 baud, 8N1). It drives
' P30 only while it answers. A request is STX ($02), a letter, hex digits, CR; an answer is STX, text, LF:
'   R aaaa nn      read nn bytes of hub memory from aaaa        ->  2 hex digits a byte
'   W aaaa dd ..   write those bytes from aaaa                  ->  K
'   L aaaa dddddddd  write one long, whole                      ->  K
'   I              the pins and the clock                       ->  INA (8 digits), CNT (8 digits)
dbg_kern      call    #dbg_rx
              cmp     dbg_ch, #2  wz
        if_nz jmp     #dbg_kern
              call    #dbg_rx
              mov     dbg_cmd, dbg_ch
              cmp     dbg_cmd, #"I"  wz
        if_z  jmp     #dbg_doi
              mov     dbg_n, #4
              call    #dbg_hexin
              mov     dbg_addr, dbg_val
              cmp     dbg_cmd, #"R"  wz
        if_z  jmp     #dbg_dor
              cmp     dbg_cmd, #"L"  wz
        if_z  jmp     #dbg_dol
              cmp     dbg_cmd, #"W"  wz
        if_nz jmp     #dbg_kern
dbg_dow       mov     dbg_n, #2
              call    #dbg_hexin
        if_c  jmp     #dbg_wend               ' CR: the end of the bytes
              wrbyte  dbg_val, dbg_addr
              add     dbg_addr, #1
              jmp     #dbg_dow
dbg_dol       mov     dbg_n, #8               ' one long, written whole
              call    #dbg_hexin
              wrlong  dbg_val, dbg_addr
dbg_wend      call    #dbg_open
              mov     dbg_ch, #"K"
              call    #dbg_tx
              jmp     #dbg_shut
dbg_dor       mov     dbg_n, #2
              call    #dbg_hexin
              mov     dbg_cnt, dbg_val  wz
        if_z  jmp     #dbg_kern
              call    #dbg_open
dbg_rl        rdbyte  dbg_val, dbg_addr
              add     dbg_addr, #1
              shl     dbg_val, #24
              mov     dbg_n, #2
              call    #dbg_hexout
              djnz    dbg_cnt, #dbg_rl
              jmp     #dbg_shut
dbg_doi       mov     dbg_t2, cnt
              mov     dbg_val, ina
              call    #dbg_open
              mov     dbg_n, #8
              call    #dbg_hexout
              mov     dbg_val, dbg_t2
              mov     dbg_n, #8
              call    #dbg_hexout
dbg_shut      mov     dbg_ch, #10
              call    #dbg_tx
              andn    dira, dbg_txm           ' the line is the program's again
              jmp     #dbg_kern
dbg_open      or      outa, dbg_txm
              or      dira, dbg_txm
              mov     dbg_t, cnt
              add     dbg_t, dbg_kbit
              waitcnt dbg_t, #0               ' a bit's time of idle line first
              mov     dbg_ch, #2
              call    #dbg_tx
dbg_open_ret  ret
dbg_hexout    rol     dbg_val, #4             ' dbg_n digits from the top of dbg_val
              mov     dbg_ch, dbg_val
              and     dbg_ch, #15
              cmp     dbg_ch, #10  wc
              add     dbg_ch, #"0"
        if_nc add     dbg_ch, #7
              call    #dbg_tx
              djnz    dbg_n, #dbg_hexout
dbg_hexout_ret ret
dbg_hexin     mov     dbg_val, #0             ' dbg_n hex digits -> dbg_val; C if a CR came instead
dbg_hl        call    #dbg_rx
              cmp     dbg_ch, #13  wz
        if_z  test    dbg_one, #1  wc
        if_z  jmp     #dbg_hexin_ret
              cmp     dbg_ch, #" "  wz
        if_z  jmp     #dbg_hl
              sub     dbg_ch, #"0"
              cmp     dbg_ch, #10  wc
        if_nc sub     dbg_ch, #7
              and     dbg_ch, #15
              shl     dbg_val, #4
              or      dbg_val, dbg_ch
              djnz    dbg_n, #dbg_hl
              test    dbg_one, #0  wc         ' NC
dbg_hexin_ret ret
dbg_rx        waitpeq dbg_rxm, dbg_rxm        ' the line idle, then its start bit
              waitpne dbg_rxm, dbg_rxm
              mov     dbg_t, cnt
              add     dbg_t, dbg_kbit15
              mov     dbg_bits, #8
dbg_rb        waitcnt dbg_t, dbg_kbit
              test    dbg_rxm, ina  wc
              rcr     dbg_ch, #1
              djnz    dbg_bits, #dbg_rb
              shr     dbg_ch, #24
dbg_rx_ret    ret
dbg_tx        or      dbg_ch, #$100
              shl     dbg_ch, #1
              mov     dbg_bits, #10
              mov     dbg_t, cnt
              add     dbg_t, dbg_kbit
dbg_tb        shr     dbg_ch, #1  wc
              muxc    outa, dbg_txm
              waitcnt dbg_t, dbg_kbit
              djnz    dbg_bits, #dbg_tb
dbg_tx_ret    ret
dbg_rxm       long    1 << 31
dbg_txm       long    1 << 30
dbg_one       long    1
dbg_kbit      long    0
dbg_kbit15    long    0
dbg_ch        res     1
dbg_cmd       res     1
dbg_val       res     1
dbg_addr      res     1
dbg_cnt       res     1
dbg_n         res     1
dbg_t         res     1
dbg_t2        res     1
dbg_bits      res     1

DAT
dbg_run
        byte    $3F, $A5, $3F, $C6, $80, $38, $08, $E2, $38, $02, $E3, $3F, $A7, $3F, $86, $38
        byte    $FF, $E8, $D7, $00, $3F, $A6, $3F, $85, $38, $0C, $EC, $3F, $8F, $38, $04, $ED
        byte    $3F, $87, $ED, $3F, $87, $1C, $3F, $87, $14, $34, $3F, $85, $C1, $3B, $FF, $F9
        byte    $FF, $FF, $3F, $85, $36, $D1, $35, $3F, $85, $38, $02, $D1, $3F, $85, $38, $0C
        byte    $EC, $3F, $C7, $4C, $3F, $8B, $3F, $87, $36, $B1, $3F, $8C, $3F, $87, $38, $02
        byte    $B1, $3F, $85, $38, $08, $EC, $3F, $87, $38, $03, $B1, $3F, $86, $A0, $97, $00
        byte    $3F, $87, $38, $04, $B1, $3F, $86, $36, $B0, $3F, $87, $EC, $3F, $87, $38, $05
        byte    $B1, $34, $39, $F0, $04, $3F, $87, $3F, $88, $34, $3F, $A5, $37, $1E, $3F, $A6
        byte    $37, $16, $3F, $A7, $3F, $AE, $00, $00, $00, $3F, $89, $21

DAT
dbg_interp
        long    $A0FC0005, $A0BC03F0, $80FC0202, $04BFD601, $80FC0700, $80FC0700, $E4FC0002, $0CFFD201
        long    $A0FC0000, $00BC0BEE, $80FFDC01, $857C0A40, $5C4C00EE, $A0BC0605, $20FC0604, $80FC061A
        long    $50BC2603, $24FC0602, $2CFC0603, $A0BC081A, $28BC0803, $60FC08FF, $50BC3204, $627C0A01
        long    $617C0A02, $5C7C0000, $463E2B1E, $7373624A, $A1A19A91, $6ECFC4B4, $68BC0BEB, $043C0BEF
        long    $80FFDE02, $043FD9EF, $80FFDE02, $043FDBEF, $80FFDE02, $043FD5EF, $A0BFD5EF, $80FFDE02
        long    $5C7C0158, $80BFD600, $81BFD801, $5C48003F, $5CD3BDDC, $00BC03EE, $80FFDC01, $80900200
        long    $2CFC0202, $80BC03EB, $08BC0201, $A0BC0001, $28FC0210, $5E700029, $A0BFDBEA, $04BFD5EA
        long    $043FDDED, $80FFDA02, $80BFDE01, $A08FDDEB, $808FDC00, $5C7C0008, $5CFFBDDC, $5CFC33CD
        long    $84C40001, $857C0001, $80A7DC06, $72FC0A09, $5C680158, $5C540008, $5C48005F, $84D3DE0C
        long    $5C500158, $5EFC33CD, $5CCFBDDA, $A08C0401, $5CF3BDD8, $84FFDE08, $08BC07EF, $C13C0401
        long    $B0BC0800, $988C0803, $80B00803, $9C8C0801, $80B00801, $5CFFC9DF, $85280003, $80BC0602
        long    $84BC0601, $85080600, $A08C0604, $80F00601, $627C0A04, $082807EF, $80FFDE0C, $5CCBBDDA
        long    $5C68003B, $5C7C0042, $5CEBBDDC, $848BDE00, $A087D1EE, $A087DC72, $5C4C0008, $A0BCD86D
        long    $08BCD46C, $80FCD804, $00000000, $5C7C0068, $00000000, $00000000, $867C0A3C, $5C680067
        long    $627C0A01, $5C7C00D6, $00000000, $5CFFBDD8, $5C50008C, $EC7C0408, $637C0A04, $60FC0A03
        long    $A0A80601, $85140200, $A0900802, $84D00801, $2C900805, $80900204, $80900004, $B0FC0801
        long    $2CBC0805, $2CFC0A03, $58BD1005, $68FC0A01, $58BD0C05, $0000FFFF, $08940601, $80940204
        long    $083C0600, $80BC0004, $E4FC0486, $5C7C0008, $617C0401, $627C0A04, $F0280001, $F4140001
        long    $5C7C0008, $5CCBBDDA, $0C480000, $08480200, $00480004, $5CF7BDDC, $0C440003, $0C600005
        long    $F8D00000, $5C7C0008, $5CD3BDDA, $FC100001, $5C500008, $5CFFBDDC, $68FC0010, $637C0010
        long    $5C7C00DA, $5C7000AE, $5CEBBDD8, $60A80538, $2CE80410, $60A80338, $2CE80202, $68A80202
        long    $4CE80008, $68A80001, $0DE80002, $0DD40004, $A4F00001, $5C7C00B2, $5CFFBDDC, $0D680006
        long    $0D540007, $70BC01E5, $627C0A04, $5C7C0044, $08A801ED, $5CD7BDDC, $A0BFDFED, $84FFDE02
        long    $04BFDDEF, $84FFDE02, $04BFDBEF, $84FFDE02, $04BFD9EF, $84FFDE02, $04BFD7EF, $614FD602
        long    $5C4C00B6, $627FD601, $60BFD738, $5C7C0044, $A0BC0005, $84FC0035, $5C6C0158, $00BC03EE
        long    $80FFDC01, $24BC0001, $617C0220, $84F00001, $617C0240, $6CB001E5, $5C7C0158, $84FC0A37
        long    $00BC05EE, $80FFDC01, $2CFC0008, $68BC0002, $E4FC0AD0, $5C7C0158, $00BC01EE, $80FFDC01
        long    $A0BC0A00, $28FC0A05, $68FC01E0, $50BF8200, $54BF8600, $50BF9000, $5C500179, $5CCFBDDC
        long    $A08C0200, $5CF3BDDA, $60FC001F, $60FC021F, $A0BC0E00, $85BC0E01, $ACBC0E07, $84FC0E01
        long    $A08FD001, $A0B3D000, $74BF7FE7, $74BF97E7, $68FC0A0C, $5C7C0179, $857C0A80, $5C70015D
        long    $857C0AE0, $5C700162, $A2BC0405, $60FC041F, $20BEB802, $25BEB802, $5CCFBDDC, $5CF3BDDA
        long    $6CAC0001, $6CAC0200, $6CAC0001, $A0FC0600, $627C0410, $5C4C013B, $5C68012E, $617C0408
        long    $5C700127, $617C0404, $864C0000, $7C8C01E5, $864C0200, $7C8C03E5, $5C4C0135, $A0FC0820
        long    $A9BC0000, $70FC040C, $ABBC0201, $6CF00404, $617C0402, $5C50011A, $29FC0001, $81B00601
        long    $31FC0601, $31FC0001, $E4FC090F, $627C0404, $A4940603, $A6940000, $84D40601, $627C0401
        long    $A0940003, $5C7C0158, $2BFC0201, $30FC0601, $E4D4091A, $E1BC0003, $34FC0201, $28FC0601
        long    $E4FC091D, $617C0408, $B0BC0000, $617C0404, $627C0401, $B0A80001, $5C7C0158, $C33C0001
        long    $A0E80004, $A0D40002, $A0F00001, $66BC0002, $78BC01E5, $5C7C0158, $867C040F, $A4A80201
        long    $A0BC0602, $60FC060C, $80BC0403, $857C041A, $84CC0414, $2CFC0403, $80FC0441, $58BE7202
        long    $0000FFFC, $20BC0001, $5C7C0158, $617C0408, $5C540142, $627C0401, $A48C0001, $84C40001
        long    $A8B00001, $5C7C0158, $627C0402, $5C70014A, $A0E80020, $2DE80201, $E4C80145, $A0D40001
        long    $2C940001, $5C7C0158, $A0FC0000, $A0E80810, $2DE80201, $34E80601, $2DE80201, $34E80601
        long    $2CE80002, $68E80001, $E1A80600, $28E80002, $34E80001, $E4E8094C, $85140001, $749401E5
        long    $083C01EF, $80FFDE04, $617C0C40, $5C7C0008, $BF7AFE9F, $A0FC0202, $A0BC0E05, $60FC0E1C
        long    $627C0A20, $5C7C0172, $A0BC0205, $28FC0205, $60FC0203, $617C0A10, $5CF3BDDC, $2CB00001
        long    $617C0A08, $627C0A04, $84CBDE04, $08880FEF, $58F7A451, $5CF433CE, $617C0A08, $A0B40E06
        long    $80BC0E00, $80840FEB, $80A00FEC, $80900FED, $2CFC0203, $58BF7001, $68FC0201, $58BF8C01
        long    $60FC0A03, $5CFC3217, $5C4801C5, $5CC7BDDC, $5C4401B7, $A0900007, $60900085, $5C500158
        long    $5CFC33D3, $627C0C7E, $5CEBBDDC, $5C6801B4, $5CFEB7C5, $627C0C20, $A0B00406, $5CF2B6F3
        long    $84FFDE04, $5C7001B4, $617C0C10, $5C5401AB, $627C0C04, $5C7001A4, $617C0C08, $5C70019B
        long    $54FFBA03, $5CFFBDD8, $54FFBA00, $80EBDE04, $A0E80601, $5CFC33CD, $C13C0401, $90BC0003
        long    $5CFFC9DF, $808FDC06, $5C7C01B6, $48FC0001, $A0FC0220, $A0FC0417, $20D40401, $613C0002
        long    $30E80001, $34D40001, $E5FC039F, $5C7C01B3, $617C0C08, $2CC80018, $38C80018, $2CC40010
        long    $38C40010, $7CB001E5, $5C7C01B3, $90FC0001, $617C0C04, $627C0C02, $3C880007, $3C880007
        long    $60C400FF, $60A00085, $617C0C08, $080C01EF, $617C0C80, $80F3DE04, $50FEB608, $637C0A0C
        long    $08280007, $5C680008, $A4CC0401, $3C8C0407, $2C8C05E8, $6C8C05E5, $3C8C0007, $3C8C0007
        long    $2C8C01E8, $608C05FF, $688C0002, $A0BFFE00, $5C7C0008, $637C0A0C, $08A80007, $5C680158
        long    $A0BC01FF, $288C01E8, $3C8C0007, $3C8C0007, $5C7C0158, $58FFA471, $00BC0DEE, $80FFDC01
        long    $617C0C80, $2CFC0C19, $38FC0C19, $00B009EE, $80F3DC01, $2CF00C08, $68B00C04, $5C7C0018
        long    $84FFDE04, $08BC05EF, $84FFDE04, $08BC03EF, $84FFDE04, $08BC01EF, $5C7C0000, $6CB00401
        long    $6CB00202, $6CB00401, $C13C0001, $C10C0400, $5C7C0000, $FFFFFFFF, $80000000, $00800000
        long    $68FC0010, $80000000, $00B009EE, $080C01EF, $A0BC0605, $0D540007, $5C7C0158, $848BDE00
