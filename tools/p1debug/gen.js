// Builds the debug wrapper for a P1 program: the ROM's interpreter (unscrambled) with a trap for bytecode $3C and its
// string operations moved out to hub code run by a 4-long LMM loop, the ROM's "run a method in a new cog" routine
// copied with the debug interpreter's address in it, and the first two methods that put cog 0 onto it.
const fs = require('fs'), vm = require('vm');
const ctx = {}; vm.createContext(ctx); vm.runInContext(fs.readFileSync(''+__dirname+'/../../src/p1rom.js', 'utf8'), ctx);
const rom = Buffer.from(ctx.P1_ROM_B64, 'base64'); const { unscramble } = require(''+__dirname+'/../../src/p1sim.js');
function image() {
  const W = []; for (let i = 0; i < 496; i++) W.push(unscramble(rom.readUInt32LE(0xF004 - 0x8000 + i * 4)) >>> 0);
  const chk = (i, v) => { if (W[i] !== v) throw new Error('interpreter not as expected at $' + i.toString(16)); };
  chk(0x01D, 0xD6CFC4B4); chk(0x067, 0x5CD7BDDA); chk(0x072, 0xE4FC006A); chk(0x065, (W[0x065] & ~0x1FF | 0x138) >>> 0);
  const PC = 0x06C, HB = 0x06D, RUN = 0x072, OP = 0x005;
  W[0x01D] = 0x6ECFC4B4;                                       // ops $3C..$3F come to $06E
  W[0x067] = (0xA0BC0000 | PC << 9 | HB) >>> 0;                // mov pc, hbase        (strsize / strcomp arrive here with C; a break with NC)
  W[0x068] = (0x08BC0000 | 0x06A << 9 | PC) >>> 0;             // rdlong ins, pc       the LMM loop
  W[0x069] = (0x80FC0000 | PC << 9 | 4) >>> 0;                 // add pc, #4
  W[0x06A] = 0;                                                // ins
  W[0x06B] = 0x5C7C0068;                                       // jmp #lmm
  W[0x06C] = 0; W[0x06D] = 0;                                  // pc, hbase (set by the wrapper)
  W[0x06E] = (0x867C0000 | OP << 9 | 0x3C) >>> 0;              // cmp op, #$3C wz
  W[0x06F] = 0x5C680067;                                       // if_z jmp #$067       the trap
  W[0x070] = (0x627C0000 | OP << 9 | 1) >>> 0;                 // test op, #1 wz       (Z as the dispatch left it)
  W[0x071] = 0x5C7C00D6;                                       // jmp #$0D6            the register operations
  W[0x072] = 0;                                                // the run routine's address (set by the wrapper)
  W[0x065] = (W[0x065] & ~0x1FF | RUN) >>> 0;                  // op $15: pcurr := our copy of the ROM's run routine
  return W;
}
const RUN0 = 0xFF70, RUNLEN = 0xFFFC - 0xFF70;
function wrapper({ user, first, cons = '', args = '' }) {
  const W = image(), run = [...rom.subarray(RUN0 - 0x8000, RUN0 - 0x8000 + RUNLEN)];
  if (run[0x72] !== 0x39 || run[0x73] !== 0xF0 || run[0x74] !== 0x04 || run[0x2D] !== 0x3B || run[0x2E] !== 0xFF || run[0x2F] !== 0xF9) throw new Error('the ROM run routine is not as expected');
  const longs = []; for (let i = 0; i < 496; i += 8) longs.push('        long    ' + W.slice(i, i + 8).map(w => '$' + w.toString(16).toUpperCase().padStart(8, '0')).join(', '));
  const bytes = []; for (let i = 0; i < run.length; i += 16) bytes.push('        byte    ' + run.slice(i, i + 16).map(b => '$' + b.toString(16).toUpperCase().padStart(2, '0')).join(', '));
  return `' Made by Propeller Bench: ${user} run under the debug interpreter (do not edit)
CON
${cons}
  DBG_HB   = $06D
  DBG_RA   = $072

OBJ
  u : "${user}"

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
  u.${first}${args}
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
${bytes.join('\n')}

DAT
dbg_interp
${longs.join('\n')}
`;
}
module.exports = { wrapper, image };
if (require.main === module) fs.writeFileSync(process.argv[3] || 'wrap.spin', wrapper({ user: process.argv[2] || 'user', first: 'main', cons: '  _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000' }));
