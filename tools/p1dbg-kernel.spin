' The debug kernel of tools/p1dbg-wrapper.spin: assembled by tools/gen-p1dbg.js (twice: with and without the PASM parts)
' into src/p1dbg-image.js. It is NOT part of the program's image: the app parks it, after its parameters, in the stack's
' space of the download (P1Debug.finish); dbg_main starts it from there and it clears the place.
CON
  DBG_MAT  = $1E5
'#if pasm
  DBG_KPN  = 12
  DBG_CAP  = 33                                                 ' the samples of a FAST capture (under 44 clocks apart), which are kept in this cog: what it has room for (tools/gen-p1dbg.js says how many are to spare)
'#else
  DBG_KPN  = 10
  DBG_CAP  = 137
'#end
PUB dbg_none
DAT           org     0
' THE DEBUG KERNEL: a cog that answers the app over the Prop Plug's pins (P31 in, P30 out, 8N1). It holds P30.
'
' (v230) EVERYTHING ON THE WIRE IS RAW BYTES, AND A REQUEST CARRIES AS MANY THINGS TO DO AS THE APP HAS AT THAT MOMENT (Chip, 1 Dec 2026: "all serial comms on
' the P1 debugger need to use massed requests in raw binary, with massed responses in raw binary ... 115k baud serial and 16ms turnaround is our biggest
' bottleneck"). A turn of the line costs some 16 ms through a USB adapter - as much as 180 bytes - so the app sends ONE request with all it wants and the
' answers come back in one run. This cog cannot listen while it sends: the whole request is taken in first, then done piece by piece, each piece's answer
' going out as it is made.
' (v230-pre3, Chip, 1 Dec 2026: "Can we maintain these sample rates if we allocate a hub RAM buffer?" ... "If we can make it sizeable for each download,
' let's do that, with 200 samples being the default.") THE REQUEST'S BYTES AND A CAPTURE'S SAMPLES LIE IN HUB MEMORY NOW - two buffers of the wrapper's
' (VAR: they cost the download nothing): 256 bytes for a request (dbg_reqp), and as many longs as the person chose for the samples (dbg_capp; the app knows
' how many and never asks for more). That gave this cog its registers back - for the pieces 12 and the fast capture below.
'   A REQUEST:  STX ($02), a mark (any byte but the last request's: see below), how many bytes follow (1..255), those bytes, a check byte (the count, the
'               bytes and the check add up to 0 in their low 8 bits: a request that does not is dropped unanswered - the app sends it again).
'   THE ANSWER: STX, the request's mark, the pieces' answers one after another - nothing between them, no counts: the app knows what it asked for - then LF.
'   The request's bytes are PIECES, each a byte that says what, then what that needs (a number of several bytes: the HIGH byte first; in an answer the LOW
'   byte first), the last piece 0:
'     $80+hh ll nn      nn bytes of hub memory from $hhll (RAM: under $8000)                        ->  those bytes
'     1 hh ll nn dd ..  write those nn bytes from $hhll                                             ->  nothing
'     2 hh ll d3 d2 d1 d0  write one long, whole                                                    ->  nothing
'     3                 where each cog is stopped                                                   ->  THE LIST: two bytes of bits - bit c: Spin cog c is stopped; bit 7 + c:
'                       PASM cog c is in its monitor - then for each stopped Spin cog, lowest first, five words: pcurr, dcurr, dbase, vbase, pbase; then for each PASM
'                       cog in its monitor a word: $200 + the address after the breakpoint that took it in ($200 alone: it has just started). (Cogs 0..6: cog 7 is this kernel.)
'     4 c pp pp bb      cog c, stopped at pppp, goes on with the bytecode bb                        ->  a byte: 0 it went, 1 it was not stopped there
'     5                 the pins and the clock                                                      ->  INA, CNT (four bytes each)
'     6 cc              a key for the program                                                       ->  nothing
'     7 iiiiiiii cccc mmmmmmmm [vvvvvvvv]  sample INA c times, i clocks apart (24 at least); m 0: now; else v follows and it starts when (INA & m) comes to be v,
'                       from not being it (a byte sent meanwhile ends the wait)                     ->  c longs. 44 CLOCKS APART AND MORE: into the hub buffer (the sample is
'                       taken on the clock, then written - a hub write takes up to 23 clocks - so c is whatever the buffer holds). UNDER 44 CLOCKS: into this cog's
'                       own registers, as ever - DBG_CAP samples at most
'     12 nn [hh ll bb] x nn  single bytes written here and there (a breakpoint on every statement: three bytes a place)  ->  nothing
'#if pasm
'     8 hh ll nn        wait - nn times some 12 ms at most - until the long at $hhll is 0: a command left for a watched cog, taken  ->  a byte: how many of the nn waits were still to come when it was (nn: within the first), 0: it is not.
'                       Once such a wait has run out, the waits that follow in the same request do not wait (the cog is not coming by: one wait is enough to know)
'     9 c iiiiiiii f [dddddddd]  the PASM cog c, in its monitor: the box is given d (f 1: there is a d; f 0: none), it runs the instruction i  ->  a byte (0 it took
'                       it, 1 it did not), then the box after
'     10 c iiiiiiii     the same, and it is no longer stopped (i is a jump into its program)        ->  a byte: 0 / 1
'     11 c ww ww        registers of it: a word - the 9-bit address, then the 7-bit count (Chip: "a 9-bit address and a 7-bit length, formed into a word")
'                                                                                                   ->  that many longs (what the box holds, from where it stops answering), then a byte: 0 all, 1 not
'#end
'   A REQUEST WITH THE LAST REQUEST'S MARK IS THAT REQUEST AGAIN (its answer was lost, or late): what it READS is read again and answered, but nothing in it is
'   DONE again - no cog sent on (4), no key (6), no instruction run (9, 10) - and the answer ends with CR, not LF: the app then knows the bytes of 9 and 4 are
'   not the first answer's. (Writes - 1, 2 - are written again: the same bytes to the same place.)
' Unasked, when a cog stops or goes on:  STX, "!", THE LIST, LF. What the program prints (through the rings of dbg_io) goes out as it is, between answers.
dbg_kern      jmp     #dbg_start              ' (the start-up is at the end of the cog: once done, its registers are the first of the pins' samples)
' idle: look for a start bit; between looks, one cog's slot, and what the program printed
dbg_idle      test    dbg_rxm, ina  wc
        if_nc jmp     #dbg_first
'#if pasm
              test    dbg_bit, #$7F  wz       ' one cog's slot a look: cogs 0..6 for Spin (bits 0..6 of dbg_now), then cogs 0..6 for PASM (bits 7..13).
                                              '   COG 7 IS THIS KERNEL: it has no slot of either kind (Chip, 28 Nov 2026: "We'd just scan 0..6")
        if_z  jmp     #dbg_plook
              rdlong  dbg_val, dbg_sp  wz     ' is it stopped?
              add     dbg_sp, #32
dbg_lk        muxnz   dbg_now, dbg_bit
              shl     dbg_bit, #1
              test    dbg_bit, dbg_b14  wz
        if_z  jmp     #dbg_hd
              mov     dbg_pp, dbg_pslotp
              add     dbg_pp, #12
'#else
              rdlong  dbg_val, dbg_sp  wz     ' one cog's slot a look (cogs 0..6: cog 7 is this kernel and has none): is it stopped?
              muxnz   dbg_now, dbg_bit
              add     dbg_sp, #32
              shl     dbg_bit, #1
              test    dbg_bit, #$80  wz
        if_z  jmp     #dbg_hd
'#end
              mov     dbg_bit, #1             ' all seen: any change since the app was told?
              mov     dbg_sp, dbg_slotp
              cmp     dbg_now, dbg_said  wz
        if_nz jmp     #dbg_event
dbg_hd        cmp     dbg_hold, #0  wz        ' NO TEXT FOR A WHILE AFTER AN ANSWER OR STOP NEWS - 25 ms. Not for the kernel's sake (THE KNOCK, below, has every request
        if_nz sub     dbg_hold, #1            '   heard) but for the USB adapter's: it passes on what it has when its line has been still for its latency time (16 ms),
        if_nz jmp     #dbg_idle               '   or when 4 KB have come - so text that follows an answer without a gap holds the answer back until 4 KB of text have
              call    #dbg_text               '   gone with it: 0.6 s at 115,200 (on the QuickStart, 2 Dec 2026: every request answered at once, each answer 660 ms late).
        if_z  jmp     #dbg_idle               ' the program's text: what there is of it (dbg_text). Z: it has all gone and nothing came in meanwhile. NZ: THE KNOCK
dbg_listen    call    #dbg_raw                ' the next byte, whatever it is (none for a good while - dbg_raw's wait - and it is back to dbg_idle: an edge that was no knock)
              jmp     #dbg_fc
'#if pasm
dbg_plook     rdlong  dbg_val, dbg_pp  wz     ' where its monitor was entered, once that has been seen
        if_nz jmp     #dbg_pl2
              sub     dbg_pp, #12
              rdlong  dbg_val, dbg_pp  wz     ' the box: a monitor just entered has said where
              add     dbg_pp, #12
        if_nz wrlong  dbg_val, dbg_pp
dbg_pl2       add     dbg_pp, #16
              jmp     #dbg_lk
'#end
dbg_event     mov     dbg_said, dbg_now
              mov     dbg_tag, #"!"
              call    #dbg_open
              call    #dbg_slist
              jmp     #dbg_shut
dbg_first     call    #dbg_rxb                ' a byte outside a request: only STX begins one - any other is the app's knock (or what is left of it), and the
dbg_fc        cmp     dbg_ch, #2  wz          '   line is listened to until the STX comes
        if_nz jmp     #dbg_listen
              call    #dbg_raw
              mov     dbg_tag, dbg_ch         ' the request's mark: the answer carries it
              call    #dbg_raw
              mov     dbg_cnt, dbg_ch  wz     ' how many bytes
        if_z  jmp     #dbg_idle
              mov     dbg_sum, dbg_ch
              mov     dbg_ptr, dbg_reqp       ' into the request's place in hub memory (256 bytes: a count is a byte)
dbg_fl        call    #dbg_raw
              wrbyte  dbg_ch, dbg_ptr
              add     dbg_ptr, #1
              add     dbg_sum, dbg_ch
              djnz    dbg_cnt, #dbg_fl
              call    #dbg_raw                ' the check byte
              add     dbg_sum, dbg_ch
              test    dbg_sum, #$FF  wz
        if_nz jmp     #dbg_idle
              cmp     dbg_tag, dbg_last  wz   ' the last request again? Then nothing in it is done again (dbg_rep 3: and its answer ends with CR)
              mov     dbg_rep, #0
        if_z  mov     dbg_rep, #3
              mov     dbg_last, dbg_tag
              mov     dbg_ptr, dbg_reqp
              mov     dbg_zf, #0
              call    #dbg_open
dbg_next      call    #dbg_get                ' the next piece
              test    dbg_ch, #$80  wz
        if_nz jmp     #dbg_dor
              add     dbg_ch, #dbg_tab
              jmp     dbg_ch                  ' (by way of the list's own jump)
dbg_tab       jmp     #dbg_shut               ' 0
              jmp     #dbg_dow                ' 1
              jmp     #dbg_dol                ' 2
              jmp     #dbg_dos                ' 3
              jmp     #dbg_dog                ' 4
              jmp     #dbg_doi                ' 5
              jmp     #dbg_dok                ' 6
              jmp     #dbg_doc                ' 7
'#if pasm
              jmp     #dbg_doz                ' 8
              jmp     #dbg_dox                ' 9
              jmp     #dbg_doj                ' 10
              jmp     #dbg_dod                ' 11
'#else
              jmp     #dbg_shut               ' (8..11: the PASM build's)
              jmp     #dbg_shut
              jmp     #dbg_shut
              jmp     #dbg_shut
'#end
              jmp     #dbg_dop                ' 12
dbg_dor       mov     dbg_val, dbg_ch         ' $80 + the address's high byte, its low byte, how many bytes: those bytes, as they are
              and     dbg_val, #$7F
              mov     dbg_n, #2
              jmpret  dbg_getn_ret, #dbg_gl
              call    #dbg_split
        if_z  jmp     #dbg_next
dbg_rl        rdbyte  dbg_ch, dbg_val
              add     dbg_val, #1
              call    #dbg_tx
              djnz    dbg_iv, #dbg_rl
              jmp     #dbg_next
dbg_dow       mov     dbg_n, #3               ' bytes written from an address
              call    #dbg_getn
              call    #dbg_split
        if_z  jmp     #dbg_next
dbg_wl        call    #dbg_get
              wrbyte  dbg_ch, dbg_val
              add     dbg_val, #1
              djnz    dbg_iv, #dbg_wl
              jmp     #dbg_next
dbg_dop       call    #dbg_get                ' single bytes here and there: how many, then an address and its byte for each
              mov     dbg_cnt, dbg_ch
dbg_pk        mov     dbg_n, #3
              call    #dbg_getn
              call    #dbg_split
              wrbyte  dbg_iv, dbg_val
              djnz    dbg_cnt, #dbg_pk
              jmp     #dbg_next
dbg_dos       call    #dbg_slist
              jmp     #dbg_next
dbg_dol       mov     dbg_n, #2               ' one long, written whole
              call    #dbg_getn
              mov     dbg_addr, dbg_val
              jmpret  dbg_getn_ret, #dbg_get4
              wrlong  dbg_val, dbg_addr
              jmp     #dbg_next
dbg_dok       call    #dbg_get                ' a key, into the program's ring (not a second time)
              tjnz    dbg_rep, #dbg_next
              mov     dbg_addr, dbg_iop
              add     dbg_addr, #8
              rdlong  dbg_t, dbg_addr
              mov     dbg_t2, dbg_t
              add     dbg_t2, dbg_iop
              add     dbg_t2, #144
              wrbyte  dbg_ch, dbg_t2
              add     dbg_t, #1
              and     dbg_t, #63
              wrlong  dbg_t, dbg_addr
              jmp     #dbg_next
dbg_dog       call    #dbg_get                ' a cog goes on
              max     dbg_ch, #6              ' cogs 0..6 have slots (past cog 6's slot is not a slot. The app never names cog 7)
              mov     dbg_iv, #1
              shl     dbg_iv, dbg_ch          ' its bit
              shl     dbg_ch, #5
              mov     dbg_addr, dbg_ch
              add     dbg_addr, dbg_slotp
              mov     dbg_n, #3
              call    #dbg_getn               ' where the app thinks it is stopped, and the bytecode there
              tjnz    dbg_rep, #dbg_say0      ' (this request again: it went the first time)
              mov     dbg_cnt, dbg_val
              shr     dbg_cnt, #8
              and     dbg_val, #$FF
              rdlong  dbg_t, dbg_addr  wz
        if_z  jmp     #dbg_say1               ' it is not stopped
              xor     dbg_t, dbg_cnt
              shl     dbg_t, #16  wz
        if_nz jmp     #dbg_say1               ' not there: an old request
              or      dbg_val, #$100
              add     dbg_addr, #20
              wrlong  dbg_val, dbg_addr
              sub     dbg_addr, #20
              mov     dbg_cnt, dbg_holdr      ' until it has gone on (it clears its slot), so the next stop is news
dbg_gw        rdlong  dbg_t, dbg_addr  wz
        if_nz djnz    dbg_cnt, #dbg_gw
              andn    dbg_said, dbg_iv
              andn    dbg_now, dbg_iv
dbg_say0      mov     dbg_ch, #0
dbg_say       call    #dbg_tx
              jmp     #dbg_next
dbg_say1      mov     dbg_ch, #1
              jmp     #dbg_say
dbg_slist     mov     dbg_val, dbg_now        ' THE LIST: who is stopped (bits 0..6 the Spin cogs, 7..13 the PASM cogs in their monitors) ...
              mov     dbg_iv, dbg_now
              mov     dbg_n, #2
              call    #dbg_put
              mov     dbg_t2, dbg_slotp       ' ... each stopped Spin cog's pcurr, dcurr, dbase, vbase, pbase ...
              mov     dbg_cnt, #7
dbg_sl2       shr     dbg_iv, #1  wc
        if_nc jmp     #dbg_sl5
              mov     dbg_addr, dbg_t2
              mov     dbg_cmd, #5
dbg_sl3       rdlong  dbg_val, dbg_addr
              add     dbg_addr, #4
              mov     dbg_n, #2
              call    #dbg_put
              djnz    dbg_cmd, #dbg_sl3
dbg_sl5       add     dbg_t2, #32
              djnz    dbg_cnt, #dbg_sl2
'#if pasm
              mov     dbg_addr, dbg_pslotp    ' ... and where each PASM cog's monitor was entered
              add     dbg_addr, #12
              mov     dbg_cnt, #7
dbg_sl4       shr     dbg_iv, #1  wc
        if_nc jmp     #dbg_sl6
              rdlong  dbg_val, dbg_addr
              mov     dbg_n, #2
              call    #dbg_put
dbg_sl6       add     dbg_addr, #16
              djnz    dbg_cnt, #dbg_sl4
'#end
dbg_slist_ret ret
dbg_doi       mov     dbg_t2, cnt             ' the pins and the clock
              mov     dbg_val, ina
              jmpret  dbg_put_ret, #dbg_put4
              mov     dbg_val, dbg_t2
              jmpret  dbg_put_ret, #dbg_put4
              jmp     #dbg_next
'#if pasm
dbg_doz       mov     dbg_n, #3               ' until a long is 0 (a watched cog has taken the command left for it), or so many whiles have passed
              call    #dbg_getn
              call    #dbg_split
              tjnz    dbg_zf, #dbg_say0       ' (a wait has run out in this request: the cog is not coming by, and is not waited for again)
dbg_zo        mov     dbg_cnt, dbg_holdr
dbg_zw        rdlong  dbg_t, dbg_val  wz
        if_nz djnz    dbg_cnt, #dbg_zw
        if_nz djnz    dbg_iv, #dbg_zo
        if_nz mov     dbg_zf, #1
              mov     dbg_ch, dbg_iv          ' how many of the waits were still to come when it was 0 (all nn: within the first) - none: it is not
              jmp     #dbg_say
dbg_dox       call    #dbg_pcog               ' a PASM cog's monitor runs an instruction
              call    #dbg_get                ' is there something for the box?
              tjz     dbg_ch, #dbg_dox2
              jmpret  dbg_getn_ret, #dbg_get4
              cmp     dbg_rep, #0  wz
        if_z  wrlong  dbg_val, dbg_addr       ' the box
dbg_dox2      mov     dbg_ch, #0
              tjnz    dbg_rep, #dbg_dox3      ' (this request again: it is not run again)
              call    #dbg_pcmd
        if_nz mov     dbg_ch, #1
dbg_dox3      call    #dbg_tx                 ' (this byte gives the instruction all the time it needs)
              rdlong  dbg_val, dbg_addr
              jmpret  dbg_put_ret, #dbg_put4
              jmp     #dbg_next
dbg_doj       call    #dbg_pcog               ' ... a jump into its program: it is no longer stopped
              tjnz    dbg_rep, #dbg_say0
              wrlong  dbg_zero, dbg_addr      ' nothing in the box, not stopped: its next stop is news
              add     dbg_addr, #12
              wrlong  dbg_zero, dbg_addr
              sub     dbg_addr, #12
              call    #dbg_pcmd
              andn    dbg_said, dbg_pb
              andn    dbg_now, dbg_pb
        if_nz jmp     #dbg_say1
              jmp     #dbg_say0
dbg_dod       call    #dbg_get                ' registers of a PASM cog in its monitor: the cog, then the address and how many
              call    #dbg_pslot
              mov     dbg_n, #2
              call    #dbg_getn               ' the word: the address (9 bits), how many (7 bits)
              mov     dbg_t2, dbg_val
              and     dbg_t2, #$7F
              shr     dbg_val, #7
              mov     dbg_iv, dbg_val
              shl     dbg_iv, #9
              or      dbg_iv, dbg_rdi         ' wrlong that register, dbg_mbp
              mov     dbg_cmd, #0             ' 0: it has answered so far
dbg_dl        tjnz    dbg_cmd, #dbg_dl2       ' (once it has not answered it is not asked again: what the box holds, for the rest - the app is told)
              call    #dbg_pcmd
        if_nz mov     dbg_cmd, #1
dbg_dl2       rdlong  dbg_val, dbg_addr       ' (twice: the monitor writes the box 16 clocks after it takes the command)
              rdlong  dbg_val, dbg_addr
              jmpret  dbg_put_ret, #dbg_put4
              add     dbg_iv, dbg_d1
              djnz    dbg_t2, #dbg_dl
              mov     dbg_ch, dbg_cmd
              jmp     #dbg_say
' a cog's number, then an instruction -> dbg_addr its slot, dbg_pb its bit, dbg_iv the instruction
dbg_pcog      call    #dbg_get
              call    #dbg_pslot
              jmpret  dbg_getn_ret, #dbg_get4
              mov     dbg_iv, dbg_val
dbg_pcog_ret  ret
dbg_pslot     max     dbg_ch, #6              ' cogs 0..6 (as in dbg_dog)
              mov     dbg_pb, #$80            ' its PASM bit: 7 + the cog
              shl     dbg_pb, dbg_ch
              shl     dbg_ch, #4
              mov     dbg_addr, dbg_pslotp
              add     dbg_addr, dbg_ch
dbg_pslot_ret ret
' the command dbg_iv to the monitor of dbg_addr's slot -> Z: it took it; NZ: it did not (and it is withdrawn)
dbg_pcmd      add     dbg_addr, #4
              wrlong  dbg_iv, dbg_addr
              mov     dbg_cnt, dbg_holdr
dbg_pw        rdlong  dbg_t, dbg_addr  wz
        if_nz djnz    dbg_cnt, #dbg_pw
        if_nz wrlong  dbg_zero, dbg_addr
              sub     dbg_addr, #4
dbg_pcmd_ret  ret
'#end
dbg_doc       jmpret  dbg_getn_ret, #dbg_get4 ' the logic analyser: the interval, the trigger's pins
              mov     dbg_iv, dbg_val
              min     dbg_iv, #24
              mov     dbg_n, #2
              call    #dbg_getn
              mov     dbg_k, dbg_val          ' how many samples (one at least: the app's care, as every count here is)
              jmpret  dbg_getn_ret, #dbg_get4
              tjz     dbg_val, #dbg_cgo
              mov     dbg_cnt, dbg_val        ' the trigger: the pins of the mask as the 32-bit value that follows it says
              mov     dbg_cmd, dbg_val
              or      dbg_cmd, dbg_rxm
              jmpret  dbg_getn_ret, #dbg_get4
              mov     dbg_addr, dbg_val       ' (the whole request has come: the line in is quiet, and a byte on it now ends the wait)
dbg_cv        test    dbg_rxm, ina  wc        ' first until they are NOT so (or a byte comes), so that it starts where the pattern
        if_nc jmp     #dbg_cgo                '   comes about, not somewhere within it
              mov     dbg_t2, ina
              and     dbg_t2, dbg_cnt
              cmp     dbg_t2, dbg_addr  wz
        if_z  jmp     #dbg_cv
dbg_cw        mov     dbg_t2, ina
              and     dbg_t2, dbg_cnt         ' (not dbg_bits: receiving a byte counts in that)
              cmp     dbg_t2, dbg_addr  wz
        if_z  jmp     #dbg_cgo                ' they are so: go
              or      dbg_t2, dbg_rxm
              waitpne dbg_t2, dbg_cmd         ' until one of them changes (the edge that makes the pattern wakes this to the clock) - or a byte
              test    dbg_rxm, ina  wc        '   comes from the app, which sends one when it has waited long
        if_c  jmp     #dbg_cw
dbg_cgo       cmp     dbg_iv, #44  wc         ' under 44 clocks apart: into this cog's registers (a hub write would not always be done in time)
        if_c  jmp     #dbg_cf
              mov     dbg_addr, dbg_capp      ' INTO THE HUB BUFFER: the sample is taken on the clock, and written before the next is due
              mov     dbg_cnt, dbg_k
              mov     dbg_t, cnt
              add     dbg_t, #20
dbg_hl        waitcnt dbg_t, dbg_iv           ' (the first sample a fixed 60 clocks or so after the edge, the rest dbg_iv apart to the clock)
              mov     dbg_val, ina
              wrlong  dbg_val, dbg_addr
              add     dbg_addr, #4
              djnz    dbg_cnt, #dbg_hl
              test    dbg_rxm, ina  wc        ' (the app's byte, if that is what ended the wait: let it pass)
        if_nc call    #dbg_settle
              mov     dbg_addr, dbg_capp
dbg_ho        rdlong  dbg_val, dbg_addr
              add     dbg_addr, #4
              jmpret  dbg_put_ret, #dbg_put4
              djnz    dbg_k, #dbg_ho
              jmp     #dbg_next
dbg_cf        max     dbg_k, #DBG_CAP         ' THE FAST ONE, in the cog: no more than there is room for
              movd    dbg_cs, #dbg_start
              mov     dbg_cnt, dbg_k
              mov     dbg_t, cnt
              add     dbg_t, #20
dbg_cl        waitcnt dbg_t, dbg_iv
dbg_cs        mov     dbg_start, ina
              add     dbg_cs, dbg_d1
              djnz    dbg_cnt, #dbg_cl
              movs    dbg_co, #dbg_start
              test    dbg_rxm, ina  wc
        if_nc call    #dbg_settle
dbg_co        mov     dbg_val, dbg_start
              add     dbg_co, #1
              jmpret  dbg_put_ret, #dbg_put4
              djnz    dbg_k, #dbg_co
              jmp     #dbg_next
dbg_shut      mov     dbg_ch, #10             ' the answer's end: LF (CR: nothing in the request was done - it was the last one again)
              add     dbg_ch, dbg_rep
              cmp     dbg_zero, phsa  wz      ' did anything come in while this answer, or the stop news, went out? Looked at BEFORE its last byte goes (dbg_tx
              call    #dbg_tx                 '   leaves Z alone): what comes during that byte is the app's NEXT request, sent the moment it had the answer - its
              mov     dbg_rep, #0             '   knock, which dbg_idle hears. (Asked after the byte, a knock in the stop bit had the whole request let pass: on the
              mov     dbg_hold, dbg_holdr     '   simulated chip, where the app's answer costs no time, steps went wrong and held cogs missed their WAITCNT.)
        if_nz call    #dbg_settle             ' Something did - several bytes ago, so it may be half over: the line is let come to rest. The app sends a request
              jmp     #dbg_idle               '   again when stop news comes while one is out, with the same mark, so nothing is done twice. No text for 25 ms.
' (v255-pre3) THE PROGRAM'S TEXT GOES OUT AHEAD OF EVERY ANSWER, TOO. The hold above lets text out only once the line has been still
' for 25 ms after an answer: an app that asks again the moment it is answered (an add-on's window writing a variable back to back -
' Chip's RZR_Drive on the DOCO controller, 17 Dec 2026) kept the hold from ever running out, the 127-byte ring filled, and the
' program's cog stood in its serial object's tx for as long as the asking went on. Chip: "The kernel should interleave the program's
' printed text with add-on requests, so that no rate of Bench.write / Bench.read can hold the program's output back." So: whatever
' text waits when an answer (or stop news) is about to go is sent FIRST - what the ring held at that moment, 127 bytes at most
' (11 ms) - then the answer, which still ends the sending, so the USB adapter still passes it on at once. No rate of asking can
' starve the text now. (dbg_text clears PHSA as it begins - this routine's own clearing, before: should a knock come while that text
' goes, dbg_text ends early and the answer follows, as it would have.)
dbg_open      call    #dbg_text
              mov     dbg_ch, #2
              call    #dbg_tx
              mov     dbg_ch, dbg_tag
              call    #dbg_tx
dbg_open_ret  ret
' THE PROGRAM'S TEXT, AS MUCH AS ITS RING HOLDS AT THIS MOMENT (the head is read once: 127 bytes at most, so a program that prints
' without end cannot keep this cog here) -> Z: it has all gone (or there was none) and nothing came in; NZ: something came in.
' THE KNOCK (v230-pre5; Chip, 2 Dec 2026: "the host could send one of these bytes for easy detection with a CTR, before it sends
' important data"). This cog cannot listen while it sends - but counter A counts the clocks the line in is low, sending or not, and
' the app puts $FF bytes in front of each request: one low bit each, the line at rest for nine. The count is cleared here, and a
' count that is not 0 after a byte says the app has knocked: no more text - from dbg_idle the line is then listened to (dbg_listen)
' until the request's STX has come. The $FF bytes still arriving are bytes that are not STX: passed over. (A start bit that began
' before the clearing is still low after it: counted.)
dbg_text      mov     phsa, #0
              rdlong  dbg_t2, dbg_iop         ' (dbg_t2: dbg_tx counts its bits' times in dbg_t)
dbg_txl       cmp     dbg_t2, dbg_txt  wz
        if_z  jmp     #dbg_text_ret
              mov     dbg_addr, dbg_iop
              add     dbg_addr, #16
              add     dbg_addr, dbg_txt
              rdbyte  dbg_ch, dbg_addr
              call    #dbg_tx
              add     dbg_txt, #1
              and     dbg_txt, #127
              mov     dbg_addr, dbg_iop
              add     dbg_addr, #4
              wrlong  dbg_txt, dbg_addr
              cmp     dbg_zero, phsa  wz      ' (PHSA read as a source: as a destination it is the register's shadow)
        if_z  jmp     #dbg_txl
dbg_text_ret  ret
dbg_settle    mov     dbg_bits, #12           ' until the line in has been idle for a byte and more
dbg_sl        mov     dbg_t, cnt
              add     dbg_t, dbg_kbit
              waitcnt dbg_t, #0
              test    dbg_rxm, ina  wc
        if_nc jmp     #dbg_settle
              djnz    dbg_bits, #dbg_sl
dbg_settle_ret ret
dbg_put4      mov     dbg_n, #4               ' (four of them: entered by a JMPRET that sets the same way back)
dbg_put       mov     dbg_ch, dbg_val         ' dbg_n bytes of dbg_val go out, the low one first
              call    #dbg_tx
              shr     dbg_val, #8
              djnz    dbg_n, #dbg_put
dbg_put_ret   ret
dbg_get4      mov     dbg_n, #4
dbg_getn      mov     dbg_val, #0             ' dbg_n bytes of the request -> dbg_val, the high one first
dbg_gl        call    #dbg_get
              shl     dbg_val, #8
              or      dbg_val, dbg_ch
              djnz    dbg_n, #dbg_gl
dbg_getn_ret  ret
dbg_get       rdbyte  dbg_ch, dbg_ptr         ' the next byte of the request, from where it was kept
              add     dbg_ptr, #1
dbg_get_ret   ret
dbg_split     mov     dbg_iv, dbg_val         ' an address and a count in one -> dbg_val the address, dbg_iv the count (Z: none)
              shr     dbg_val, #8
              and     dbg_iv, #$FF  wz
dbg_split_ret ret
dbg_raw       mov     dbg_t2, dbg_holda       ' the next byte of a request, whatever it is: its start bit, or the request stopped short
dbg_rxw       test    dbg_rxm, ina  wc
        if_c  djnz    dbg_t2, #dbg_rxw
        if_c  jmp     #dbg_idle
              call    #dbg_rxb
dbg_raw_ret   ret
dbg_rxb       mov     dbg_t, cnt              ' a byte whose start bit has just begun
              add     dbg_t, dbg_kbit15
              mov     dbg_bits, #8
dbg_rb        waitcnt dbg_t, dbg_kbit
              test    dbg_rxm, ina  wc
              rcr     dbg_ch, #1
              djnz    dbg_bits, #dbg_rb
              waitcnt dbg_t, #0               ' into its stop bit
              shr     dbg_ch, #24
dbg_rxb_ret   ret
dbg_tx        or      dbg_ch, #$100
              shl     dbg_ch, #1
              mov     dbg_bits, #10
              mov     dbg_t, cnt
              add     dbg_t, dbg_kbit
dbg_tb        shr     dbg_ch, #1  wc
              muxc    outa, dbg_txm
              waitcnt dbg_t, dbg_kbit         ' (what comes in meanwhile is not heard - but counter A has counted its low bits: THE KNOCK, at dbg_hd)
              djnz    dbg_bits, #dbg_tb
dbg_tx_ret    ret
dbg_rxm       long    1 << 31
dbg_txm       long    1 << 30
dbg_d1        long    1 << 9
dbg_bit       long    1
' the parameters, in the order they are parked: how many longs to clear (the app's), then dbg_main's
dbg_zlen      long    0
dbg_iop       long    0
dbg_slotp     long    0
dbg_sp        long    0
dbg_kbit      long    0
dbg_kbit15    long    0
dbg_holdr     long    0
dbg_holda     long    0
dbg_reqp      long    0                       ' the request's 256 bytes in hub memory
dbg_capp      long    0                       ' the samples' longs in hub memory
'#if pasm
dbg_pslotp    long    0
dbg_pp        long    0
'#end
dbg_hold      long    0
dbg_txt       long    0
dbg_now       long    0
dbg_said      long    0
dbg_zero      long    0
dbg_last      long    0
dbg_rep       long    0
'#if pasm
dbg_b14       long    1 << 14                 ' past the last PASM slot's bit
dbg_rdi       wrlong  0, DBG_MAT + 9          ' (dbg_mbp)
'#end
' (working registers: longs, not RES, so that the start-up can lie after them - the image is parked, its size costs nothing)
dbg_ch        long     0
dbg_tag       long     0
dbg_cmd       long     0
dbg_val       long     0
dbg_addr      long     0
dbg_cnt       long     0
dbg_n         long     0
dbg_t         long     0
dbg_t2        long     0
dbg_bits      long     0
dbg_iv        long     0
dbg_sum       long     0
dbg_ptr       long     0
dbg_k         long     0
dbg_zf        long     0
'#if pasm
dbg_pb        long     0
'#end
' THE START-UP, and from then on the samples: DBG_CAP registers from here must fit the cog (tools/gen-p1dbg.js checks)
dbg_start     mov     dbg_t, par              ' its parameters, from where the app parked them and this image: in the stack's space, which is then cleared
              mov     dbg_cnt, #DBG_KPN
dbg_k1        rdlong  dbg_zlen, dbg_t
              add     dbg_k1, dbg_d1
              add     dbg_t, #4
              djnz    dbg_cnt, #dbg_k1
              mov     dbg_t, par
              mov     dbg_val, #0
dbg_k2        wrlong  dbg_val, dbg_t
              add     dbg_t, #4
              djnz    dbg_zlen, #dbg_k2
              or      outa, dbg_txm           ' P30 is held high whenever nothing is being sent (let go, it sinks low on some boards)
              or      dira, dbg_txm
              movi    ctra, #%01100_000       ' counter A: the clocks P31 is low (THE KNOCK: not 0 = something has come)
              movs    ctra, #31
              mov     frqa, #1
              tjnz    dbg_kbit, #dbg_idle
              waitpeq dbg_rxm, dbg_rxm        ' an RC clock: the app sends "U"s; two low bits of one, measured
              waitpne dbg_rxm, dbg_rxm
              mov     dbg_t, cnt
              waitpeq dbg_rxm, dbg_rxm
              mov     dbg_kbit, cnt
              sub     dbg_kbit, dbg_t
              waitpne dbg_rxm, dbg_rxm
              mov     dbg_t, cnt
              waitpeq dbg_rxm, dbg_rxm
              add     dbg_kbit, cnt
              sub     dbg_kbit, dbg_t
              shr     dbg_kbit, #1
              mov     dbg_kbit15, dbg_kbit
              shr     dbg_kbit15, #2
              add     dbg_kbit15, dbg_kbit
              call    #dbg_settle
              jmp     #dbg_idle
