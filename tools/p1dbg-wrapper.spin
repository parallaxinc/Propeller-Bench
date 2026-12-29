' Made by Propeller Bench: ${user} run under the debug interpreter (do not edit)
CON
${cons}
'#if pasm
  DBG_LN   = 32                                                   ' the PASM loader's registers (0..31)
'#end

OBJ
  u : "${user}"

VAR
  long  dbg_capb[${samples}]                                      ' (v230) a capture's samples: as many as the person chose for this download (VAR: nothing of it is downloaded)
  byte  dbg_reqb[256]                                             ' a request's bytes, as the kernel takes them in

PUB dbg_main | p
  dbg_ihb := @dbg_code                                            ' (into the debug interpreter's own longs, which its loader copies in)
  dbg_ira := @dbg_run
  dbg_iptr := @dbg_iblk
  dbg_sdp := @dbg_idesc
  dbg_stab := @dbg_itab
  dbg_kfail := @dbg_fail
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
  p := dbg_kpar                                                   ' the kernel's parameters, then its image: parked by the app in the stack's space (the kernel clears it all)
  long[p][1] := @dbg_io
  long[p][2] := @dbg_slots
  long[p][3] := @dbg_slots
  if (byte[4] & 7) => 2                                           ' a crystal: the bit time is known (an RC clock: the kernel measures it)
    long[p][4] := clkfreq / ${baud}
    long[p][5] := long[p][4] + long[p][4] / 4
  long[p][6] := clkfreq / 1920                                    ' looks of the idle loop (48 clocks each): 25 ms
  long[p][7] := clkfreq / 192                                     '   and 250 ms
  long[p][8] := @dbg_reqb
  long[p][9] := @dbg_capb
'#if pasm
  dbg_ktab := @dbg_ptab
  dbg_kload := @dbg_pload
  dbg_kslots := @dbg_pslots
  dbg_lslots := @dbg_pslots
  dbg_ltpl := @dbg_mfill
  long[p][10] := @dbg_pslots
  long[p][11] := @dbg_pslots + 12
  coginit(7, p + 48, p)                                 ' the kernel: always cog 7, so the program's own cogs get the numbers they get without the debugger
'#else
  coginit(7, p + 40, p)
'#end
  coginit(0, @dbg_interp, @dbg_launch)

PUB dbg_second
  repeat until dbg_begin                                          ' the app says when: its breakpoints are in by then
  u.${first}${args}
  cogstop(cogid)

DAT
dbg_io        long    0, 0, 0, 0              ' the program's text through the kernel: tx head (the program's), tx tail, rx head, rx tail (the program's)
              byte    0[128 + 64]             '   then the 128 bytes out, the 64 bytes in
dbg_launch    long    0, 0, 0
dbg_begin     long    0
dbg_kpar      long    0                       ' where the kernel's parameters are parked (the app's)
dbg_fail      long    0                       ' (v232) not 0: a COGNEW found no cog free (the trap's dbg_cifail writes it; the app reads and clears it)

'#if pasm
dbg_pslots    long    0[28]                   ' per cog 0..6 (cog 7 is the kernel: no slot - Chip, 28 Nov 2026: "We'd just scan 0..6"), for a PASM program under the monitor: the box (where it stopped, then data), a command (an instruction to run), its image, where it stopped
dbg_ptab      word    0[16]                   ' the PASM programs to put under the monitor (hub addresses; the app writes them; 0 ends the list)
dbg_wpool     long    0[64]                   ' (v232) the watches' hub longs: nine for each of seven cogs (a watch's registers, as its cog passes) - they were the free end of dbg_ptab, six longs or so: ONE cog's watch took them all
'#end
dbg_slots     long    0[56]                   ' (ITS SIZE IS IN dbg_brk's "+ 224" BELOW: the trap finds its slot by counting back from its own code) per cog 0..6 (cog 7 is the kernel: no slot): stopped at (pcurr), dcurr, dbase, vbase, pbase, go (or, above $1FF, an instruction for the stopped cog to run: v231-pre3), that instruction's value in and out, one long free

DAT           org     0
' run by the interpreter's LMM loop: pc ($06C) holds the hub address of the next long
dbg_code      if_c    add     $06C, #(dbg_str - dbg_brk) * 4
dbg_brk       cmp     $005, #$3C  wz          ' (a COGINIT comes here as a break does, NC and Z: the bytecode tells them apart - (v232) in the plain build too)
'#if pasm
        if_nz add     $06C, #(dbg_ci - dbg_brk1) * 4
'#else
        if_nz add     $06C, #(dbg_ciplain - dbg_brk1) * 4
'#end
dbg_brk1      mov     $003, $06C
              sub     $003, #(dbg_brk1 + 1) * 4 + 224      ' back to dbg_slots, which ends where this code begins: 224 = its 56 longs (7 cogs x 32 bytes)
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
              cmp     $004, #$1FF  wc, wz     ' (v231-pre3) ... OR HANDS THIS COG AN INSTRUCTION TO RUN (anything above $1FF): the cog's own registers - OUTA, DIRA,
        if_be add     $06C, #(dbg_on - dbg_do) * 4      ' the counters', the video's - are read and written so, by "mov $005, reg" and "mov reg, $005", when the
dbg_do        mov     $005, $06C              '   Values mode or a hover asks (Chip, 2 Dec: "it only needs to do that when Values is active, right?" - "Yes, do
              add     $005, #16               '   that, please"). The instruction is put into this code at dbg_x, four longs on (the app hands out one at a time
              wrlong  $004, $005              '   and waits: only the cog it was handed to comes here); $005 is the slot's long at +24 before it and is written
              add     $003, #4                '   back there after it; then the slot's "go" is cleared, which tells the app it is done, and the wait goes on.
              rdlong  $005, $003
dbg_x         nop
              wrlong  $005, $003
              sub     $003, #4
dbg_on        mov     $005, #0
              wrlong  $005, $003
              cmp     $004, #$1FF  wc, wz
        if_a  sub     $06C, #(dbg_go - dbg_wait) * 4
dbg_go        sub     $003, #20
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
'#if pasm
' COGINIT ($000: parameter << 16 | address << 2 | cog, 8 = a new one). A PASM program of the list is started from a
' copy that has the monitor over its top 11 registers and a jump to it as register 0; anything else as it is.
dbg_ci        mov     $001, $000
              shr     $001, #2
              and     $001, $138              ' the program's hub address
              rdlong  $002, $06C              ' (the long after this one: read here, and then it runs - as a NOP)
dbg_ktab      long    0
dbg_ci1       rdword  $003, $002  wz
        if_z  add     $06C, #(dbg_ciplain - dbg_ci2) * 4
dbg_ci2       add     $002, #2
              cmp     $003, $001  wz
        if_nz sub     $06C, #(dbg_ci3 - dbg_ci1) * 4
dbg_ci3       rdlong  $003, $06C              ' it is: the loader's address for the program's
dbg_kload     long    0
              shl     $003, #2
              mov     $004, $138
              shl     $004, #2
              andn    $000, $004
              or      $000, $003
              test    $000, #8  wz            ' a new cog: which one is known once it has started (it loads for 8,000 clocks, and only then reads its
        if_nz coginit $000  wc, wr            '   slot); a named one: its slot first, since it may be this cog
  if_nz_and_c add     $06C, #(dbg_cifail - dbg_ci8) * 4
dbg_ci8       mov     $003, $000
              and     $003, #7
              shl     $003, #4
              rdlong  $004, $06C
dbg_kslots    long    0
              add     $004, $003              ' the cog's slot: nothing in the box, no command, the program's address, not stopped
              mov     $003, #0
              wrlong  $003, $004
              add     $004, #4
              wrlong  $003, $004
              add     $004, #4
              wrlong  $001, $004
              add     $004, #4
              wrlong  $003, $004
        if_z  coginit $000  wc, wr
              jmp     #$0B2
'#end
' (v232) A COGINIT THAT FINDS NO COG FREE IS SAID (Chip, 2 Dec: "The runtime solution would be more robust"): the debugger's kernel has cog 7, so
' a program that needs all eight gets -1 from its last COGNEW - under the debugger only, and nothing told of it. The cog that asked writes its
' pc (never 0) into dbg_fail; the app looks there and says so.
dbg_ciplain   coginit $000  wc, wr
dbg_cifail    rdlong  $004, $06C              ' (the long after this one: read here, and then it runs - as a NOP; no flag is touched)
dbg_kfail     long    0
        if_c  wrlong  $06C, $004
        if_c  neg     $000, #1
              jmp     #$0B2
'#if pasm

DAT           org     0
' THE PASM LOADER. A PASM program to be debugged is started from HERE, with its own PAR, not from its image (the 496
' longs from here on are whatever they are). It finds its slot by its cog number and the program's address there,
' reads the program's registers DBG_LN..$1E0 straight from the image, then the 15 longs below into $1E1..$1EF, makes
' the monitor's two pointers this cog's, and goes to dbg_mfill - which reads the program's first DBG_LN registers
' over this loader and falls into the monitor. No copy of the image is made.
dbg_pload     cogid   dbg_lt
              shl     dbg_lt, #4
              add     dbg_lt, dbg_lslots
              mov     dbg_lp, dbg_lt
              add     dbg_lp, #8
              rdlong  dbg_limg, dbg_lp
              mov     dbg_lp, dbg_limg
              add     dbg_lp, #DBG_LN * 4
              mov     dbg_lc, #$1E1 - DBG_LN
dbg_l1        rdlong  DBG_LN, dbg_lp
              add     dbg_l1, dbg_ld1
              add     dbg_lp, #4
              djnz    dbg_lc, #dbg_l1
              mov     dbg_lp, dbg_ltpl        ' (and once more round: the monitor)
              mov     dbg_lc, #15
              djnz    dbg_lpass, #dbg_l1
              add     dbg_mbp, dbg_lt
              add     dbg_mcp, dbg_lt
              mov     dbg_mx, dbg_limg
              mov     dbg_mrb, #DBG_LN
              jmp     #dbg_mfill
dbg_lslots    long    0
dbg_ltpl      long    0
dbg_ld1       long    $200
dbg_lpass     long    2
dbg_lt        res     1
dbg_lp        res     1
dbg_limg      res     1
dbg_lc        res     1
              fit     DBG_LN

DAT           org     $1E1
' THE PASM MONITOR, as it lies in a cog's registers $1E1..$1EF (dbg_mon is $1E5). A breakpoint is
' "jmpret dbg_mra, #dbg_mon" over an instruction. The monitor says where (the box), then runs the instructions it is
' handed one at a time (the command): "wrlong r, dbg_mbp" reads a register, "rdlong r, dbg_mbp" writes one, the program's
' own instruction steps it, "jmp #a" sends it on. It leaves the flags alone. A jump run as a command with its target
' made dbg_mon tells whether it was taken: the box is written (not 0).
dbg_mfill     rdlong  0, dbg_mx               ' (once, as the cog starts: the program's first registers over the loader. dbg_mx is where from,
              add     dbg_mfill, dbg_mra      '   dbg_mrb how many, dbg_mra the step from register to register)
              add     dbg_mx, #4
              djnz    dbg_mrb, #dbg_mfill
dbg_mon       wrlong  dbg_mra, dbg_mbp
dbg_mloop     rdlong  dbg_mx, dbg_mcp
              tjz     dbg_mx, #dbg_mloop
              wrlong  dbg_mzero, dbg_mcp
dbg_mx        long    0
              jmp     #dbg_mloop
dbg_mra       long    $200                    ' (where: a breakpoint's JMPRET writes the 9 bits; none of them set: the cog has just started)
dbg_mrb       long    0
dbg_mzero     long    0
dbg_mbp       long    0                       ' (the loader adds the cog's slot to these two)
dbg_mcp       long    4
'#end

DAT
dbg_run
${bytes}

DAT           org     0
' THE DEBUG INTERPRETER'S LOADER. A Spin cog is started from HERE (the 496 longs from here on are whatever they are:
' only these few matter). The interpreter itself is in the ROM, and all but 16 of its longs are the ROM's own - but
' the ROM's copy is scrambled (the chip unscrambles it only for a cog loading from it), so this reads each long of
' it, puts its bits in order (33 rotations from dbg_itab: each brings the next bit wanted to bit 0), and stores it;
' the longs that differ come from here in hub memory. dbg_idesc says what goes where: a long for each stretch -
' how many (bits 8..0), the first register (17..9), bit 18 for "from the ROM" - a stretch not from the ROM being
' followed by its longs; 0 ends it. The last stretch is the 8 longs for registers $1E8..$1EF (which the interpreter
' does not need set): a loop that copies the interpreter's first 42 longs from dbg_iblk over this loader, and jumps to 0.
' About 6 ms at 80 MHz.
dbg_interp    rdlong  dbg_sdesc, dbg_sdp  wz
              add     dbg_sdp, #4
        if_z  jmp     #$1EB
              mov     dbg_scnt, dbg_sdesc
              and     dbg_scnt, #$1FF
              mov     dbg_sw, dbg_sdesc
              shr     dbg_sw, #9
              movd    dbg_sput, dbg_sw
              mov     dbg_ssrc, dbg_sw
              and     dbg_ssrc, #$1FF
              shl     dbg_ssrc, #2
              add     dbg_ssrc, dbg_srom
              shr     dbg_sw, #9  wz          ' Z: not from the ROM
dbg_slong
        if_z  rdlong  dbg_sy, dbg_sdp
        if_z  add     dbg_sdp, #4
        if_z  jmp     #dbg_sput
              rdlong  dbg_sx, dbg_ssrc
              add     dbg_ssrc, #4
              mov     dbg_stp, dbg_stab
              mov     dbg_sn, #33
dbg_sbit      rdbyte  dbg_sr, dbg_stp
              add     dbg_stp, #1
              ror     dbg_sx, dbg_sr  wc      ' (C: bit 0 as it was)
              rcl     dbg_sy, #1
              djnz    dbg_sn, #dbg_sbit
dbg_sput      mov     0, dbg_sy
              add     dbg_sput, dbg_sd1
              djnz    dbg_scnt, #dbg_slong
              jmp     #dbg_interp
dbg_sdp       long    0
dbg_stab      long    0
dbg_srom      long    $F004
dbg_sd1       long    $200
dbg_sdesc     res     1
dbg_scnt      res     1
dbg_sw        res     1
dbg_ssrc      res     1
dbg_sx        res     1
dbg_sy        res     1
dbg_stp       res     1
dbg_sn        res     1
dbg_sr        res     1
              fit     42

DAT
${loader}
