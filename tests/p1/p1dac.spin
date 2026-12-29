'' P1 NTSC bitmap on a 4-bit DAC: 160 x 96 pixels in 16 colours, each line shown twice
'' P0..P3 through 2.2k, 1.1k, 560 and 270 ohm to the video input. 80 MHz (5 MHz crystal, PLL x16).
'' The PLL runs undivided at 32 x the colour subcarrier; a sample is 8 of its clocks, four samples to a colour cycle.
'' Two cogs. A pixel is one colour cycle and the cogs swap every 16 pixels: while one sends 16 WAITVIDs the other
'' looks up the pixels of the NEXT row. Level 0 is sync, 4 black, 14 white.
''
'' THE PICTURE: 96 rows of 20 longs (7,680 bytes). A pixel is 4 bits - a colour 0..15 - and pixel x of row y is
''   bits 4*(x & 7) .. +3 of long (y * 20 + x / 8): the leftmost pixel of each eight is in the low bits.
'' THE COLOURS: 16 longs in each cog, a colour's four samples in its four bytes, the first in the low byte.
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
PUB main | tt
  tt := cnt + 800_000                                   ' both cogs start their PLLs and video on this clock
  pm[0] := tt
  pm[1] := @bitmap
  cognew(@slave, @pm)
  cognew(@master, @pm)
  repeat
DAT
pm            long    0, 0
bitmap
              long    $11111511, $11111111, $11111111, $11111111, $11111111, $11111111, $11111111, $11111111, $11111111, $11111111
              long    $11111111, $11111111, $11111111, $11111111, $11111111, $11111111, $11111111, $11111111, $11111111, $11111111
              long    $00006001, $11111100, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $00070001, $11111100, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $00800001, $11111100, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $09000001, $11111100, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $A0000001, $11111100, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $00000001, $1111110B, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $00000001, $11111150, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $00000001, $11111600, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $00000001, $11117100, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $00000001, $11181100, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $00000001, $11911100, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $00000A01, $11111100, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $0000B001, $11111100, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $00050001, $11111100, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $00600001, $11111100, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $07000001, $11111100, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $80000001, $11111100, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $00000001, $11111109, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $00000001, $111111A0, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $00000001, $11111B00, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $00000001, $11115100, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $00000001, $11161100, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $00000001, $11711100, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $00000801, $11111100, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $00009001, $11111100, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $000A0001, $11111100, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $00B00001, $11111100, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $05000001, $11111100, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $60000001, $11111100, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $00000001, $11111107, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $00000001, $11111180, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $00000001, $11111900, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $00000001, $1111A100, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $00000001, $111B1100, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $00000001, $11511100, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $00000601, $11111100, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $00007001, $11111100, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $00080001, $11111100, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $00900001, $11111100, $22221111, $33222222, $33333333, $44444444, $55555544, $66665555, $77666666, $77777777
              long    $88888888, $99999988, $AAAA9999, $BBAAAAAA, $BBBBBBBB, $CCCCCCCC, $DDDDDDCC, $EEEEDDDD, $FFEEEEEE, $1FFFFFFF
              long    $3A333381, $EEEEEEEE, $33333333, $EEEEEEEE, $33133333, $EEEEEEEE, $33A33333, $EEEEEEEE, $33333333, $EEEEE1EE
              long    $33333333, $EEEEEEEE, $33333333, $1EEEEAEE, $33333333, $EEEEEEEE, $33333333, $EEEEEEEE, $33313333, $1EEEEEEE
              long    $B3838131, $3EEEEEEE, $E3333333, $3EEEEEEE, $13333333, $3EEEEEEE, $E3333A33, $3EEEEEEE, $E3333333, $3EE1EEEE
              long    $E3333333, $3EEEEEEE, $A3333333, $3EEEEEEE, $E3333313, $3EEEEEEE, $E3333333, $3EEEEEEE, $E1333333, $1EEAEEEE
              long    $8E313331, $33EEEEE5, $EE333333, $33EEEEEE, $EE333333, $A3EEEE1E, $EE333333, $33EEEEEE, $EE333333, $31EEEEEE
              long    $EE333333, $33EEEEEE, $EE3A3333, $33EEEEEE, $EE331333, $33EEEEEE, $EE333333, $33EEEEEE, $EE333333, $13EEEEA1
              long    $E1E33331, $333E8E6E, $EEE33333, $333EEEEE, $EEE33333, $333A1EEE, $EEE33333, $333EEEEE, $EEE33333, $333EEEEE
              long    $EEE33331, $333EEEEE, $EEE333A3, $333EEEEE, $EE133333, $333EEEEE, $EEE33333, $333EEEEE, $EAE33333, $133EE1EE
              long    $EEEE3331, $3383E7E1, $EEEE3333, $3333EEEE, $EEEE3333, $3313EEAE, $EEEE3333, $3333EEEE, $EEEE3333, $3333EEEE
              long    $EEEE3133, $3A33EEEE, $EEEE3333, $3333EEEE, $1EEE3333, $3333EEEE, $EEEE3333, $3333EEEE, $EEEEA333, $1331EEEE
              long    $EEEEE331, $833381EE, $EEEEE383, $33333EEE, $EAEEE333, $13333EEE, $EEEEE333, $33333EEE, $EEEEE333, $33333EEE
              long    $EEE1E333, $3333AEEE, $EEEEE333, $33333EEE, $EEEEE333, $33333E1E, $EEEEE333, $33333EEE, $EEEEE33A, $11333EEE
              long    $EEEEEE31, $333933EE, $EEEE8E33, $333333EE, $EEEEAE33, $333333EE, $EEEEEE13, $333333EE, $EEEEEE33, $333333EE
              long    $E1EEEE33, $333333EA, $EEEEEE33, $333333EE, $EEEEEE33, $333313EE, $EEEEEE33, $33A333EE, $EEEEEE33, $133333EE
              long    $EEEEEEE1, $31A3333E, $8E8EEEE3, $3333333E, $EEEEEEEA, $3333333E, $EEEE1EE3, $3333333E, $EEEEEEE3, $3333333E
              long    $EEAEEEE3, $33333331, $EEEEEEE3, $3333333E, $EEEEEEE3, $3313333E, $EEEEEEE3, $33333A3E, $EEEEEEE3, $1333333E
              long    $EEEEEBE1, $33333333, $EEEEEEE1, $33A33383, $EEEEEEEE, $33333333, $EE1EEEEE, $33333333, $EEEEEEEE, $33333333
              long    $EEEEEAEE, $33333133, $EEEEEEEE, $33333333, $EEEEEEEE, $13333333, $AEEEEEEE, $33333333, $EEEEEEEE, $13333333
              long    $3EEE5EE1, $E3333333, $3EEEE1EE, $E3838A33, $3EEEEEEE, $E3333333, $1EEEEEEE, $E3333333, $3EEEEEEE, $A3333333
              long    $3EEEEEEE, $E3313333, $3EEEEEEE, $E3333333, $3EEEEEEE, $E3333333, $3EEAEE1E, $E3333333, $3EEEEEEE, $13333333
              long    $33E6EEE1, $EE333333, $A3E1EEEE, $8E333333, $33EEEEEE, $EE333333, $33EEEEEE, $EE333313, $33EEEEEE, $EE3A3333
              long    $33EEEEEE, $E1333333, $33EEEEEE, $EE333333, $33EEEEEE, $EE333333, $33EE1EAE, $EE333333, $33EEEEEE, $1E333333
              long    $337EEEE1, $EEE33333, $313AEEEE, $EEE33333, $333EEE8E, $EEE33333, $333EEEEE, $EEE31333, $333EEEEE, $EEE333A3
              long    $333EEEEE, $EEE33333, $333EEEE1, $EEE33333, $333EEEEE, $EAE33333, $331EEEEE, $EEE33333, $333EEEEE, $1EE33333
              long    $3833EEE1, $EEEE3333, $3333EEAE, $EEEE3331, $33838EEE, $EEEE3333, $3333EEEE, $EE1E3333, $3A33EEEE, $EEEE3333
              long    $3333EEEE, $EEEE3333, $3333E1EE, $EEEE3333, $3333EEEE, $EEEEA333, $1333EEEE, $EEEE3333, $3333EEEE, $1EEE3333
              long    $93333EE1, $EAEEE333, $33333EEE, $EEEEE133, $83333EEE, $EEEEE333, $33333EEE, $1EEEE333, $3333AEEE, $EEEEE333
              long    $33333EEE, $EEEEE333, $33313EEE, $EEEEE333, $33333EEE, $EEEEE33A, $33333EEE, $EEEEE313, $33333EEE, $1EEEE333
              long    $333333E1, $EEEEAE3A, $333333EE, $EEE1EE33, $333333EE, $EEEE8E83, $333333EE, $EEEEEE33, $3333331A, $EEEEEE33
              long    $333333EE, $EEEEEE33, $313333EE, $EEEEEE33, $33A333EE, $EEEEEE33, $333333EE, $EEEE1E33, $333333EE, $1EEEEE33
              long    $33333331, $EEEEEEBA, $3333333E, $E1EEEEE3, $3333333E, $EE8EEEE3, $3333333E, $EEAEEEE3, $3333133E, $EEEEEEE3
              long    $3333333E, $EEEEEEE3, $3333333E, $EEEEEEE1, $33333A3E, $EEEEEEE3, $3333333E, $EE1EEEE3, $3333333E, $1EEEEEE3
              long    $33A33331, $EEEEE5EE, $33333333, $EEEEEEEE, $33333331, $8EEEEEEE, $33333383, $EEEEEAEE, $33133333, $EEEEEEEE
              long    $33333333, $EEEEEEEE, $33333333, $AEEEE1EE, $33333333, $EEEEEEEE, $33333333, $1EEEEEEE, $33333333, $1EEEEEEE
              long    $E3333A31, $3EEE6EEE, $E3333333, $3EEEEEEE, $E3333133, $3EEEEEEE, $A3338333, $3EEEEEEE, $13333333, $3EEEEEEE
              long    $E3333333, $3EEEEEEE, $E3333333, $3EEAEEEE, $E3333333, $3EEEEEEE, $E3333333, $3EEEEEEE, $E3333313, $1EEEEEEE
              long    $EE333331, $33E7EEEE, $EE333333, $33EEEEEE, $EE313333, $33EEEEEE, $8E8A3333, $33EEEEEE, $EE333333, $33EEEE1E
              long    $EE333333, $33EEEEEE, $EE333333, $31EEEEAE, $EE333333, $33EEEEEE, $EE333333, $33EEEEEE, $EE331333, $1AEEEEEE
              long    $EEE33311, $338EEEEE, $EEE33333, $333EEEEE, $E1E33333, $333EEEEE, $EEE333A3, $333EEE8E, $EEE33333, $333E1EEE
              long    $EEE33333, $333EEEEE, $EAE33333, $333EEEEE, $EEE33331, $333EEEEE, $EEE33333, $333EEEEE, $EE133333, $133EAEEE
              long    $EEEE1931, $3333EEEE, $EEEE3333, $3333EEEE, $EEEE3333, $3A33EEE1, $EEEE3333, $33838EEE, $EEEE3333, $3313EEEE
              long    $EEEE3333, $3333EEEE, $EEEEA333, $3333EEEE, $EEEE3133, $3333EEEE, $EEEE3333, $3333EEEE, $1EEE3333, $1333EEEA
              long    $EE1EA331, $33333EEE, $EEEEE333, $33333EEE, $EEEEE333, $3333A1EE, $EEEEE333, $83333EEE, $EEEEE333, $13333EEE
              long    $EEEEE333, $33333EEE, $EEEEE33A, $33333EEE, $EEE1E333, $33333EEE, $EEEEE333, $33333EEE, $EEAEE333, $13333E1E
              long    $1EEBEE31, $333333EE, $EEEEEE33, $333333EE, $EEEEEE33, $333133EA, $EEEEEE33, $333333EE, $EEEEEE83, $333333EE
              long    $EEEEEE13, $33A333EE, $EEEEEE33, $333333EE, $E1EEEE33, $333333EE, $EEEEEE33, $333333EE, $EEEEEA33, $133313EE
              long    $EE5EEEE1, $3333331E, $EEEEEEE3, $3333333E, $EEAEEEE3, $3133333E, $EEEEEEE3, $3333333E, $EE8E8EE3, $3333333E
              long    $EEEE1EE3, $33333A3E, $EEEEEEE3, $3333333E, $EEEEEEE3, $33333331, $EEEEEEE3, $A333333E, $EEEEEEE3, $1313333E
              long    $E6EEEEE1, $33331333, $EEEEEEEE, $33333333, $EEEEEAEE, $33333333, $EEEEEEE1, $33333333, $8EEEEEEE, $33333333
              long    $AE1EEEEE, $33333333, $EEEEEEEE, $33333333, $EEEEEEEE, $33333133, $EEEEEEEE, $333A3333, $EEEEEEEE, $13333333
              long    $7EEEEEE1, $E3133333, $3EEEEEEE, $A3333333, $3EEEEEEE, $E3333333, $3EEEE1EE, $E3333333, $3EEEEEEE, $E3338383
              long    $1EEAEEEE, $E3333333, $3EEEEEEE, $E3333333, $3EEEEEEE, $E3313333, $3EEEEEEE, $E33333A3, $3EEEEEEE, $13333333
              long    $33EEEEE1, $1E333338, $33EEEEEE, $EE3A3333, $33EEEEEE, $EE333333, $33E1EEEE, $EE333333, $33EEEEEE, $EE833333
              long    $33EEEEAE, $EE333313, $33EEEEEE, $EE333333, $33EEEEEE, $E1333333, $3AEEEEEE, $EE333333, $33EEEEEE, $1E333333
              long    $333EEEE1, $EEE33393, $333EEE1E, $EEE333A3, $333EEEEE, $EEE33333, $313EEEEE, $EEE33333, $333EEEEE, $8AE33333
              long    $333EEE8E, $EEE31333, $333EEEEE, $EEE33333, $333EEEEE, $EEE33333, $333EAEE1, $EEE33333, $333EEEEE, $1EE33333
              long    $3333EEE1, $EEEE3A33, $3A331EEE, $EEEE3333, $3333EEEE, $EEEE3333, $3333EEEE, $EEEE3331, $3333EEEE, $EEEEA333
              long    $33338EEE, $EE1E3333, $3333EEEE, $EEEE3333, $3333EEEE, $EEEE3333, $3333E1EA, $EEEE3333, $3333EEEE, $1EEE3333
              long    $33333EE1, $EEEEB333, $3313AEEE, $EEEEE333, $33333EEE, $EEEEE333, $33333EEE, $EEEEE133, $33333EEE, $EEEEE33A
              long    $83833EEE, $1EEEE333, $33333EEE, $EEEEE333, $33333EEE, $EEAEE333, $33313EEE, $EEEEE333, $33333EEE, $1EEEE333
              long    $333333E1, $EEE5EE33, $133333EA, $EEEEEE33, $333333EE, $EEEEEE33, $333333EE, $EEE1EE33, $33A333EE, $EEEEEE33
              long    $333333EE, $EEEEEE83, $3333331E, $EEEEEE33, $333333EE, $EEEEEA33, $313333EE, $EEEEEE33, $333333EE, $1EEEEE33
              long    $33333331, $EE6EEEE3, $3333333E, $EEEEEE13, $3333333E, $EEEEEEE3, $3333333E, $E1EEEEE3, $33333A3E, $EEEEEEE3
              long    $3333333E, $EE8E8EE3, $3333133E, $EEEEEEE3, $A333333E, $EEEEEEE3, $3333333E, $EEEEEEE1, $3333333E, $1EEEEEE3
              long    $33333731, $EEEEEAEE, $33333333, $EEEE1EEE, $33333333, $EEEEEEEE, $33333333, $AEEEEEEE, $33333331, $EEEEEEEE
              long    $33333333, $8EEEEEEE, $33133333, $EEEEEEEE, $333A3333, $EEEEEEEE, $33333333, $EEEEE1EE, $33333333, $1EEEEEEE
              long    $A3338331, $3EEEEEEE, $E3333333, $3E1EEEEE, $E3333333, $3EEEEEEE, $E3333333, $3EEAEEEE, $E3333133, $3EEEEEEE
              long    $E3333333, $3EEEEEEE, $13333383, $3EEEEEEE, $E33333A3, $3EEEEEEE, $E3333333, $3EE1EEEE, $E3333333, $1EEEEEEE
              long    $EE393331, $33EEEEEE, $EE333333, $13EEEEEE, $EE333333, $33EEEEEE, $EE333333, $33EEEEAE, $EE313333, $33EEEEEE
              long    $EE333333, $33EEEEEE, $EE838333, $3AEEEE1E, $EE333333, $33EEEEEE, $EE333333, $31EEEEEE, $EE333333, $13EEEEEE
              long    $EEA333A1, $333EEEEE, $EEE33333, $333EEEEE, $EEE33313, $333EEEEE, $EAE33333, $333EEEEE, $E1E33333, $333EEEEE
              long    $EEE33333, $333EEEEE, $8EE33333, $333EAEEE, $EEE33333, $333EEEEE, $EEE33333, $333EEEEE, $EEE33331, $133EEEEE
              long    $EBEE3331, $3333EEEE, $EEEE3333, $3333EEEE, $EEEE1333, $3333EEEE, $EEEEA333, $3333EEEE, $EEEE3333, $3333EEE1
              long    $EEEE3333, $3333EEEE, $EEEE3333, $33138E8A, $EEEE3333, $3333EEEE, $EEEE3333, $3333EEEE, $EEEE3133, $13A3EEEE
              long    $5EEEE331, $33333EEE, $EEEEE333, $33333EEE, $EE1EE333, $33333EEE, $EEEEE33A, $33333EEE, $EEEEE333, $333331EE
              long    $EEEEE333, $33333EEE, $EEAEE333, $13833EEE, $EEEEE333, $33333EEE, $EEEEE333, $33333EEE, $EEE1E333, $13333AEE
              long    $EEEEE131, $333333E6, $EEEEEE33, $333333EE, $1EEEEE33, $33A333EE, $EEEEEE33, $333333EE, $EEEEEE33, $333133EE
              long    $EEEEEE33, $333333EE, $EEEEEA33, $833333EE, $EEEEEE83, $333333EE, $EEEEEE33, $333333EE, $A1EEEE33, $133333EE
              long    $EEE1EEE1, $3333337E, $EEEEEEE3, $3333333E, $EEEEEEE3, $33333A1E, $EEEEEEE3, $3333333E, $EEEEEEE3, $3133333E
              long    $EEEEEEE3, $A333333E, $EEEEEEE3, $3333333E, $EEEE8EE3, $3333333E, $EEEEEEE3, $3333333E, $EEEAEEE3, $13333331
              long    $E1EEEEE1, $33333833, $EEEEEEEE, $33333333, $AEEEEEEE, $33331333, $EEEEEEEE, $33333333, $EEEEEEEE, $33333333
              long    $EEEEEEE1, $333A3333, $EEEEEEEE, $33333333, $8E8EEEEE, $33333333, $EEEEEEEE, $33333333, $EEEEEEAE, $13333133
              long    $3EEEEEE1, $E3339331, $3EEEEEEE, $E3333333, $3EEAEEEE, $E3133333, $3EEEEEEE, $E3333333, $3EEEEEEE, $E3333333
              long    $3EEEE1EE, $E33333A3, $3EEEEEEE, $E3333333, $1EEEEEEE, $E3333383, $3EEEEEEE, $EA333333, $3EEEEEEE, $13313333
              long    $33EEEEE1, $EE3A3133, $33EEEEEE, $EE333333, $33EEEEAE, $1E333333, $33EEEEEE, $EE333333, $33EEEEEE, $EE333333
              long    $3AE1EEEE, $EE333333, $33EEEEEE, $EE333333, $33EEEEEE, $EE838313, $33EEEEEE, $EE33A333, $33EEEEEE, $11333333
              long    $333EEEE1, $EEB13333, $333EEEEE, $EAE33333, $333EEEEE, $EEE33333, $333EEE1E, $EEE33333, $333EEEEE, $EEE33333
              long    $313EAEEE, $EEE33333, $333EEEEE, $EEE33333, $333EEEEE, $8EE31333, $333EEEEE, $EEE3333A, $333EEEEE, $1EE33333
              long    $3333E5E1, $E1EE3333, $3333EEEE, $EEEEA333, $3333EEEE, $EEEE3333, $33331EEE, $EEEE3333, $3333EEEE, $EEEE3333
              long    $3333EEEA, $EEEE3331, $3333EEEE, $EEEE3333, $3333EEEE, $EE1E3333, $33A3EE8E, $EEEE3333, $3333EEEE, $1EEE3333
              long    $33336EE1, $EEEEE333, $33333EE1, $EEEEE33A, $33333EEE, $EEEEE333, $33133EEE, $EEEEE333, $33333EEE, $EEAEE333
              long    $33333EEE, $EEEEE133, $33333EEE, $EEEEE333, $33333EEE, $1EEEE333, $33838AEE, $EEEEE333, $33333EEE, $1EEEE333
              long    $333733E1, $EEEEEE33, $33A331EE, $EEEEEE33, $333333EE, $EEEEEE33, $133333EE, $EEEEEE33, $333333EE, $EEEEEA33
              long    $333333EE, $EEE1EE33, $333333EE, $EEEEEE33, $333333EE, $AEEEEE33, $8333331E, $EEEEEE33, $333333EE, $1EEEEE33
              long    $33833331, $EEEEEEE3, $33313A3E, $EEEEEEE3, $3333333E, $EEEEEEE3, $3333333E, $EEEEEE13, $A333333E, $EEEEEEE3
              long    $3333333E, $E1EEEEE3, $3333333E, $EEEEEEE3, $3333333E, $EEEAEEE3, $3333133E, $EEEE8E83, $3333333E, $1EEEEEE3
              long    $39333331, $AEEEEEEE, $31333333, $EEEEEEEE, $33333333, $EEEEEEEE, $33333333, $EEEE1EEE, $333A3333, $EEEEEEEE
              long    $33333333, $EEEEEEEE, $33333331, $EEEEEEEE, $33333333, $EEEEEEAE, $33133333, $EE8EEEEE, $33333333, $1EEEEEEE
              long    $A3333331, $3EEAEEEE, $E3333333, $3EEEEEE1, $E3333333, $3EEEEEEE, $E3333333, $3E1EEEEE, $E33333A3, $3EEEEEEE
              long    $E3333333, $3EEEEEEE, $E3333133, $3EEEEEEE, $EA333333, $3EEEEEEE, $13333333, $8EEEEEEE, $E3333383, $1EEEEEEE
              long    $EE333331, $33EEEEAB, $EE333333, $33EEE1EE, $EE333333, $33EEEEEE, $EE333333, $1AEEEEEE, $EE333333, $33EEEEEE
              long    $EE333333, $33EEEEEE, $EE313333, $33EEEEEE, $EE33A333, $33EEEEEE, $EE333333, $33EEEE1E, $EE338333, $13EEEEEE
              long    $EAE33331, $333EEE5E, $EEE33333, $3331EEEE, $EEE33333, $333EEEEE, $EEE33333, $333EAEEE, $EEE33313, $333EEEEE
              long    $EEE33333, $333EEEEE, $E1E33333, $333EEEEE, $EEE3333A, $333EEEEE, $EEE33333, $333E1EEE, $8E833333, $133EEEEE
              long    $EEEEA331, $3333E6EE, $EEEE3333, $3133EEEE, $EEEE3333, $3333EEEE, $EEEE3333, $3333EEEA, $EEEE1333, $3333EEEE
              long    $EEEE3333, $3333EEEE, $EEEE3333, $33A3EEE1, $EEEE3333, $3333EEEE, $EEEE3333, $3313EEEE, $EEEE3333, $1333EE8E
              long    $EEEEE331, $33337EEE, $EEEEE333, $33333EEE, $EEEEE331, $33333EEE, $EEAEE333, $33333EEE, $EE1EE333, $33333EEE
              long    $EEEEE333, $33333EEE, $EEEEE333, $33333AEE, $EEEEE333, $33333EEE, $EEEEE333, $13333EEE, $EEEEE333, $13838EEE
              long    $EEEEEE31, $333833EE, $EEEEEE33, $333333EE, $EEEEE133, $333333EE, $EEEEEA33, $333333EE, $1EEEEE33, $333333EE
              long    $EEEEEE33, $333333EE, $AEEEEE33, $333133EE, $EEEEEE33, $333333EE, $EEEEEE33, $333333EE, $EEEEEE13, $833A33EE
              long    $11111111, $11911111, $11111111, $11111111, $11111111, $11111111, $11111111, $11111111, $11111111, $11111111
              long    $11111111, $11111111, $11111111, $11111111, $11111111, $11111111, $11111111, $11111111, $11111111, $11111111
DAT           org     0
master        rdlong  t0, par
              mov     bm, par
              add     bm, #4
              rdlong  bm, bm      ' the picture
' Bring both cogs' video circuits up in step - the way the 1600 x 1200 VGA tile driver does it:
              mov     dira, #$F
              mov     vcfg, k_vcfg
              mov     frqa, k_frqa      ' the rate is set, the counter still off
              mov     vscl, #1      ' the shifter reloads on every pixel clock: no frame to be out of step with
              waitcnt t0, k_3ms      ' both cogs come out of this on the same clock
              mov     ctra, k_ctra      ' the NCOs start together, so the PLLs lock to the same thing
              waitcnt t0, #0      ' 3 ms for the PLLs to settle
              mov     vscl, gap      ' set on the same clock in both: WAITVIDs are in step from here
              waitvid zero, #0
frame         movd    pd, #setA      ' row 0 goes into list A during the blank lines
              mov     ptr, bm
              mov     nxt, bm
              add     nxt, #80
              mov     todo, #20
              mov     n, #3      ' vertical sync: three lines upside down
vs            mov     vscl, hs
              waitvid c_vs, p_hs
              mov     vscl, f3344
              waitvid zero, #0
              waitvid zero, #0
              djnz    n, #vs
              mov     n, #32
              call    #blanks
              movs    sel, #setA
              mov     cur, #0
              movd    pd, #setB      ' and row 1 into list B while A is on show
              mov     ptr, nxt
              add     nxt, #80
              mov     todo, #20
              mov     rows, #96
row           mov     rep, #2      ' each row is shown on two lines
line          mov     vscl, hs
              waitvid c_hs, p_hs      ' sync and breezeway
              mov     vscl, burst
              call    #gather
              call    #gather
              waitvid c_burst, ramp
              waitvid c_burst, ramp
              mov     vscl, f672
              waitvid c_blank, #0
              mov     vscl, act
              call    #gather
              call    #gather
sel           jmp     #setA      ' list A or list B
after         mov     vscl, gap
              waitvid zero, #0      ' block 9 is the other cog's
              mov     vscl, f640
              call    #gather
              waitvid c_blank, #0
              call    #gather
              call    #gather
              djnz    rep, #line
              xor     cur, #1 wz      ' the next row: show the list just filled, fill the one just shown
        if_nz movs    sel, #setB
        if_z  movs    sel, #setA
        if_nz movd    pd, #setA
        if_z  movd    pd, #setB
              mov     ptr, nxt
              add     nxt, #80
              mov     todo, #20
              djnz    rows, #row
              mov     n, #35
              call    #blanks
              jmp     #frame
' A blank line: sync, burst, black
blanks        mov     vscl, hs
              waitvid c_hs, p_hs
              mov     vscl, burst
              call    #gather
              waitvid c_burst, ramp
              waitvid c_burst, ramp
              mov     vscl, f3216
              waitvid c_blank, #0
              waitvid c_blank, #0
              djnz    n, #blanks
blanks_ret    ret     
' Take 4 pixels of the picture and point 4 WAITVIDs of the list being filled at their colours.
gather        tjz     todo, #gather_ret
              test    todo, #1 wz      ' every other time, a new long: 8 pixels
        if_z  rdlong  pix, ptr
        if_z  add     ptr, #4
              mov     k, #4
g             mov     t, pix
              and     t, #15
              add     t, #pal
pd            movd    0-0, t      ' this instruction's own D field says which WAITVID
              add     pd, d1
              shr     pix, #4
              djnz    k, #g
              sub     todo, #1
              test    todo, #3 wz      ' after 16 pixels, a block:
        if_z  add     pd, d4      ' over the four instructions between blocks
        if_z  add     ptr, #8      ' and over the other cog's two longs
gather_ret    ret     
' WAITVID list A: five blocks of 16 pixels, the other cog's blocks between them
setA          waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              mov     vscl, gap
              waitvid zero, #0
              mov     vscl, act
              call    #gather
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              mov     vscl, gap
              waitvid zero, #0
              mov     vscl, act
              call    #gather
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              mov     vscl, gap
              waitvid zero, #0
              mov     vscl, act
              call    #gather
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              mov     vscl, gap
              waitvid zero, #0
              mov     vscl, act
              call    #gather
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              jmp     #after
' WAITVID list B: five blocks of 16 pixels, the other cog's blocks between them
setB          waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              mov     vscl, gap
              waitvid zero, #0
              mov     vscl, act
              call    #gather
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              mov     vscl, gap
              waitvid zero, #0
              mov     vscl, act
              call    #gather
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              mov     vscl, gap
              waitvid zero, #0
              mov     vscl, act
              call    #gather
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              mov     vscl, gap
              waitvid zero, #0
              mov     vscl, act
              call    #gather
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              waitvid pal, ramp
              jmp     #after
pal           long    $04040404, $0E0E0E0E, $0C0C0C0C, $08080808, $0B0E0A07, $05080E0A, $050B0C06, $0B050309, $0B070205, $04020608, $0D0C0707, $0D0A080A, $08080606, $08080B0B, $05080806, $08060609      ' the 16 colours in use: each one's four samples
k_frqa        long    384350767
k_ctra        long    %00001_111 << 23
k_vcfg        long    %0_01_1_0_0_000 << 23 | %0000_1111
act           long    8 << 12 + 32
gap           long    8 << 12 + 512
zero          long    0
ramp          long    %%3210_3210_3210_3210
d1            long    1 << 9
d4            long    4 << 9
k_3ms         long    240_000
hs            long    38 << 12 + 608
burst         long    8 << 12 + 128
c_hs          long    $0000_0400
c_vs          long    $0000_0004
c_burst       long    $04060402
c_bx          long    $00000000
c_blank       long    $04_04_04_04
p_hs          long    %%1100_0000_0000_0000
f640          long    8 << 12 + 640
f672          long    8 << 12 + 672
f3216         long    8 << 12 + 3216
f3344         long    8 << 12 + 3344
t0            res     1
bm            res     1
ptr           res     1
nxt           res     1
todo          res     1
pix           res     1
k             res     1
t             res     1
cur           res     1
rows          res     1
rep           res     1
n             res     1
              fit     496
DAT           org     0
slave         rdlong  s_t0, par
              mov     s_bm, par
              add     s_bm, #4
              rdlong  s_bm, s_bm      ' the picture
              add     s_bm, #8      ' this cog shows blocks 1, 3, 5, 7, 9: the third and fourth long of every four
' Bring both cogs' video circuits up in step - the way the 1600 x 1200 VGA tile driver does it:
              mov     dira, #$F
              mov     vcfg, s_k_vcfg
              mov     frqa, s_k_frqa      ' the rate is set, the counter still off
              mov     vscl, #1      ' the shifter reloads on every pixel clock: no frame to be out of step with
              waitcnt s_t0, s_k_3ms      ' both cogs come out of this on the same clock
              mov     ctra, s_k_ctra      ' the NCOs start together, so the PLLs lock to the same thing
              waitcnt s_t0, #0      ' 3 ms for the PLLs to settle
              mov     vscl, s_gap      ' set on the same clock in both: WAITVIDs are in step from here
              waitvid s_zero, #0
s_frame       movd    s_pd, #s_setA      ' row 0 goes into list A during the blank lines
              mov     s_ptr, s_bm
              mov     s_nxt, s_bm
              add     s_nxt, #80
              mov     s_todo, #20
              mov     s_n, #35
              call    #s_zeros
              movs    s_sel, #s_setA
              mov     s_cur, #0
              movd    s_pd, #s_setB      ' and row 1 into list B while A is on show
              mov     s_ptr, s_nxt
              add     s_nxt, #80
              mov     s_todo, #20
              mov     s_rows, #96
s_row         mov     s_rep, #2      ' each row is shown on two lines
s_line        mov     vscl, s_f2048
              waitvid s_zero, #0      ' zeros through sync, burst, the border and block 0
              mov     vscl, s_act
              call    #s_gather
              call    #s_gather
              call    #s_gather
              call    #s_gather
              call    #s_gather
              call    #s_gather
              call    #s_gather
s_sel         jmp     #s_setA      ' list A or list B
s_after       mov     vscl, s_f640
              waitvid s_zero, #0
              call    #s_gather
              call    #s_gather
              djnz    s_rep, #s_line
              xor     s_cur, #1 wz      ' the next row: show the list just filled, fill the one just shown
        if_nz movs    s_sel, #s_setB
        if_z  movs    s_sel, #s_setA
        if_nz movd    s_pd, #s_setA
        if_z  movd    s_pd, #s_setB
              mov     s_ptr, s_nxt
              add     s_nxt, #80
              mov     s_todo, #20
              djnz    s_rows, #s_row
              mov     s_n, #35
              call    #s_zeros
              jmp     #s_frame
' A line of zeros, while the other cog makes sync and black
s_zeros       mov     vscl, s_f3648
              waitvid s_zero, #0
              call    #s_gather
              mov     vscl, s_f3648
              waitvid s_zero, #0
              djnz    s_n, #s_zeros
s_zeros_ret   ret     
' Take 4 pixels of the picture and point 4 WAITVIDs of the list being filled at their colours.
s_gather      tjz     s_todo, #s_gather_ret
              test    s_todo, #1 wz      ' every other time, a new long: 8 pixels
        if_z  rdlong  s_pix, s_ptr
        if_z  add     s_ptr, #4
              mov     s_k, #4
s_g           mov     s_t, s_pix
              and     s_t, #15
              add     s_t, #s_pal
s_pd          movd    0-0, s_t      ' this instruction's own D field says which WAITVID
              add     s_pd, s_d1
              shr     s_pix, #4
              djnz    s_k, #s_g
              sub     s_todo, #1
              test    s_todo, #3 wz      ' after 16 pixels, a block:
        if_z  add     s_pd, s_d4      ' over the four instructions between blocks
        if_z  add     s_ptr, #8      ' and over the other cog's two longs
s_gather_ret  ret     
' WAITVID list A: five blocks of 16 pixels, the other cog's blocks between them
s_setA        waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              mov     vscl, s_gap
              waitvid s_zero, #0
              mov     vscl, s_act
              call    #s_gather
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              mov     vscl, s_gap
              waitvid s_zero, #0
              mov     vscl, s_act
              call    #s_gather
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              mov     vscl, s_gap
              waitvid s_zero, #0
              mov     vscl, s_act
              call    #s_gather
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              mov     vscl, s_gap
              waitvid s_zero, #0
              mov     vscl, s_act
              call    #s_gather
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              jmp     #s_after
' WAITVID list B: five blocks of 16 pixels, the other cog's blocks between them
s_setB        waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              mov     vscl, s_gap
              waitvid s_zero, #0
              mov     vscl, s_act
              call    #s_gather
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              mov     vscl, s_gap
              waitvid s_zero, #0
              mov     vscl, s_act
              call    #s_gather
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              mov     vscl, s_gap
              waitvid s_zero, #0
              mov     vscl, s_act
              call    #s_gather
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              mov     vscl, s_gap
              waitvid s_zero, #0
              mov     vscl, s_act
              call    #s_gather
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              waitvid s_pal, s_ramp
              jmp     #s_after
s_pal         long    $04040404, $0E0E0E0E, $0C0C0C0C, $08080808, $0B0E0A07, $05080E0A, $050B0C06, $0B050309, $0B070205, $04020608, $0D0C0707, $0D0A080A, $08080606, $08080B0B, $05080806, $08060609      ' the 16 colours in use: each one's four samples
s_k_frqa      long    384350767
s_k_ctra      long    %00001_111 << 23
s_k_vcfg      long    %0_01_1_0_0_000 << 23 | %0000_1111
s_act         long    8 << 12 + 32
s_gap         long    8 << 12 + 512
s_zero        long    0
s_ramp        long    %%3210_3210_3210_3210
s_d1          long    1 << 9
s_d4          long    4 << 9
s_k_3ms       long    240_000
s_f640        long    8 << 12 + 640
s_f2048       long    8 << 12 + 2048
s_f3648       long    8 << 12 + 3648
s_t0          res     1
s_bm          res     1
s_ptr         res     1
s_nxt         res     1
s_todo        res     1
s_pix         res     1
s_k           res     1
s_t           res     1
s_cur         res     1
s_rows        res     1
s_rep         res     1
s_n           res     1
              fit     496
