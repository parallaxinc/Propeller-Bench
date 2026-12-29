{MULTIPLEENCODERS JEFF MARTIN TWO DATA WORKING}


CON
  _clkmode = xtal1 + pll16x                                               'Standard clock mode * crystal frequency = 80 MHz
  _xinfreq = 5_000_000

  CONSTANT_NAME = 0
    startpin = 0
    NumnEnc= 2
   Delta = 2
VAR
  long  pos[6]
  long deltadata
    long position
     long DeltaPos
OBJ
  encoder      : "quadrature_encoder"
   screen: "fullduplexserial"

PUB begin
      dira[2]:=1
     ' outa[2]:= 1
     screen.start(31,30,0,115200)
     waitcnt(clkfreq+cnt)

       repeat 4

          screen.str(string("test",13))
          waitcnt(clkfreq+cnt)
     screen.tx(16)
          init
     main
PUB Main
  '  blinktestA

   ' blinktestB

  '  blinktestC

   ' blinktestD

   'blinktestE

  ' blinktestF

      ' blinktestG

       callsplitA
pub blinktestA
repeat

 ' screen.dec( Pos[1]) 'Read encoder's absolute position


  'screen.dec(Encoder.ReadDelta(1)/10) 'Read encoder's delta position (+/-) since last reading
  'screen.tx(13)
  screen.tx(9)
  screen.dec( Pos[0]) 'Read encoder's absolute position
        screen.dec( Pos[0]) 'Read encoder's absolute position
  ' screen.dec(Encoder.ReadDelta(0)/10) 'Read encoder's delta position (+/-) since last reading
     if  Pos[0] >201

       repeat 50
          !outa[2]
          waitcnt(clkfreq/10+cnt)

  ' screen.tx(13)
   screen.tx(1)
   WAITCNT(CLKFREQ/4+CNT)



pub blinktestB
repeat

 ' screen.dec( Pos[1]) 'Read encoder's absolute position


  'screen.dec(Encoder.ReadDelta(1)/10) 'Read encoder's delta position (+/-) since last reading
  'screen.tx(13)
  screen.tx(9)
  screen.dec( Pos[0]) 'Read encoder's absolute position

  ' screen.dec(Encoder.ReadDelta(0)/10) 'Read encoder's delta position (+/-) since last reading
     'if  Pos[0] >201
        if Pos[0] > 11
             quit
       repeat 50

          !outa[2]

          waitcnt(clkfreq/10+cnt)

  ' screen.tx(13)
   screen.tx(1)
   WAITCNT(CLKFREQ/4+CNT)


pub blinktestC
repeat

 ' screen.dec( Pos[1]) 'Read encoder's absolute position


  'screen.dec(Encoder.ReadDelta(1)/10) 'Read encoder's delta position (+/-) since last reading
  'screen.tx(13)
  screen.tx(9)
  screen.dec( Pos[0]) 'Read encoder's absolute position

  ' screen.dec(Encoder.ReadDelta(0)/10) 'Read encoder's delta position (+/-) since last reading
     'if  Pos[0] >201
       ' if Pos[0] > 11
        '     quit
      repeat  while pos[0] > 51
        repeat 50

          !outa[2]

          waitcnt(clkfreq/10+cnt)

  ' screen.tx(13)
   screen.tx(1)
   WAITCNT(CLKFREQ/4+CNT)



pub blinktestD
repeat

 ' screen.dec( Pos[1]) 'Read encoder's absolute position


  'screen.dec(Encoder.ReadDelta(1)/10) 'Read encoder's delta position (+/-) since last reading
  'screen.tx(13)
  screen.tx(9)
  'screen.dec( Pos[0]) 'Read encoder's absolute position

  ' screen.dec(Encoder.ReadDelta(0)/10) 'Read encoder's delta position (+/-) since last reading
     'if  Pos[0] >201
       ' if Pos[0] > 11
        '     quit
      repeat  until pos[0] > 61
        'repeat 50
          screen.dec( Pos[0]) 'Read encoder's absolute position
          screen.tx(1)
          !outa[2]

          waitcnt(clkfreq/10+cnt)

  ' screen.tx(13)
   screen.tx(1)
   WAITCNT(CLKFREQ/4+CNT)



pub blinktestE
repeat

 ' screen.dec( Pos[1]) 'Read encoder's absolute position


  'screen.dec(Encoder.ReadDelta(1)/10) 'Read encoder's delta position (+/-) since last reading
  'screen.tx(13)
  screen.tx(9)
  'screen.dec( Pos[0]) 'Read encoder's absolute position

  ' screen.dec(Encoder.ReadDelta(0)/10) 'Read encoder's delta position (+/-) since last reading
     'if  Pos[0] >201
       ' if Pos[0] > 11
        '     quit
      repeat  until pos[0] > 61
        'repeat 50
          screen.dec( Pos[0]) 'Read encoder's absolute position
          screen.tx(1)
          !outa[2]

          waitcnt(clkfreq/10+cnt)

    repeat  until pos[0]< 51
        'repeat 50
          screen.dec( Pos[0]) 'Read encoder's absolute position
          screen.tx(1)
          !outa[2]

          waitcnt(clkfreq/30+cnt)

  ' screen.tx(13)
   screen.tx(1)
   WAITCNT(CLKFREQ/4+CNT)



pub blinktestF
repeat

 ' screen.dec( Pos[1]) 'Read encoder's absolute position


  'screen.dec(Encoder.ReadDelta(1)/10) 'Read encoder's delta position (+/-) since last reading
  'screen.tx(13)
  screen.tx(9)
  'screen.dec( Pos[0]) 'Read encoder's absolute position

  ' screen.dec(Encoder.ReadDelta(0)/10) 'Read encoder's delta position (+/-) since last reading
     'if  Pos[0] >201
       ' if Pos[0] > 11
        '     quit
      repeat  until pos[0] > 61
        'repeat 50
          screen.dec( Pos[0]) 'Read encoder's absolute position
          screen.tx(1)
            if pos[0] <41
               outa[2] := 0
               quit
          !outa[2]

          waitcnt(clkfreq/10+cnt)
 'screen.tx(16)
    repeat  until pos[0]< 51
        'repeat 50
          screen.dec( Pos[0]) 'Read encoder's absolute position
          screen.tx(1)
          !outa[2]
            if pos[0] < 11
              quit
          waitcnt(clkfreq/30+cnt)

 screen.tx(16)
   screen.tx(1)


   WAITCNT(CLKFREQ/4+CNT)



pub blinktestG
repeat
      screen.str(string("start", 13))
      screen.tx(16)
 ' screen.dec( Pos[1]) 'Read encoder's absolute position


  'screen.dec(Encoder.ReadDelta(1)/10) 'Read encoder's delta position (+/-) since last reading
  'screen.tx(13)
  screen.tx(9)
  'screen.dec( Pos[0]) 'Read encoder's absolute position

  ' screen.dec(Encoder.ReadDelta(0)/10) 'Read encoder's delta position (+/-) since last reading
     'if  Pos[0] >201
       ' if Pos[0] > 11
        '     quit
      repeat  until pos[0]>= 61
        'repeat 50
          screen.dec( Pos[0]) 'Read encoder's absolute position
          screen.tx(1)
           ' if pos[0] >61
           '   outa[2] := 0
           '    quit
          !outa[2]

          waitcnt(clkfreq/10+cnt)
 'screen.tx(16)
    repeat  until pos[0]<11
        'repeat 50
          screen.dec( Pos[0]) 'Read encoder's absolute position
          screen.tx(1)
          !outa[2]
            if pos[0] < 09
              quit
          waitcnt(clkfreq/30+cnt)

 screen.tx(16)
   screen.tx(1)

   waitcnt(clkfreq*2+cnt)

     screen.str(string("done", 13))
   WAITCNT(CLKFREQ/4+CNT)


pub callsplitA

    repeat
       screen.str(string("start  H", 13))
       waitcnt(clkfreq*2+cnt)
        screen.tx(16)
     screen.tx(1)
      splitblinkH
       screen.str(string("start  I", 13))
      waitcnt(clkfreq*2+cnt)
      screen.tx(16)
      screen.tx(1)

      splitblinkI
pub splitblinkH

'repeat
      screen.str(string("start", 13))
      screen.tx(16)
 ' screen.dec( Pos[1]) 'Read encoder's absolute position


  'screen.dec(Encoder.ReadDelta(1)/10) 'Read encoder's delta position (+/-) since last reading
  'screen.tx(13)
  screen.tx(9)
  'screen.dec( Pos[0]) 'Read encoder's absolute position

  ' screen.dec(Encoder.ReadDelta(0)/10) 'Read encoder's delta position (+/-) since last reading
     'if  Pos[0] >201
       ' if Pos[0] > 11
        '     quit
      repeat  until pos[0]>= 61
        'repeat 50
          screen.dec( Pos[0]) 'Read encoder's absolute position
          screen.tx(1)
           ' if pos[0] >61
           '   outa[2] := 0
           '    quit
          !outa[2]

          waitcnt(clkfreq/10+cnt)
    outa[2]:= 0


 'screen.tx(16)
 {   repeat  until pos[0]<11
        'repeat 50
          screen.dec( Pos[0]) 'Read encoder's absolute position
          screen.tx(1)
          !outa[2]
            if pos[0] < 09
              quit
          waitcnt(clkfreq/30+cnt)    }

 screen.tx(16)
   screen.tx(1)

   waitcnt(clkfreq*2+cnt)

     screen.str(string("done", 13))
   WAITCNT(CLKFREQ/4+CNT)


pub splitblinkI
'repeat
      screen.str(string("start", 13))
      screen.tx(16)
 ' screen.dec( Pos[1]) 'Read encoder's absolute position


  'screen.dec(Encoder.ReadDelta(1)/10) 'Read encoder's delta position (+/-) since last reading
  'screen.tx(13)
  screen.tx(9)
  'screen.dec( Pos[0]) 'Read encoder's absolute position

  ' screen.dec(Encoder.ReadDelta(0)/10) 'Read encoder's delta position (+/-) since last reading
     'if  Pos[0] >201
       ' if Pos[0] > 11
        '     quit



 {     repeat  until pos[0]>= 61
        'repeat 50
          screen.dec( Pos[0]) 'Read encoder's absolute position
          screen.tx(1)
           ' if pos[0] >61
           '   outa[2] := 0
           '    quit
          !outa[2]

          waitcnt(clkfreq/10+cnt)    }
 'screen.tx(16)
    repeat  until pos[0]<11
        'repeat 50
          screen.dec( Pos[0]) 'Read encoder's absolute position
          screen.tx(1)
          !outa[2]
            if pos[0] < 09
              quit
          waitcnt(clkfreq/30+cnt)

 outa[2]:= 0
  screen.str(string("done", 13))
' screen.tx(16)
 '  screen.tx(1)

   waitcnt(clkfreq*2+cnt)

  screen.str(string("done", 13))
   WAITCNT(CLKFREQ+CNT)

pub init

  encoder.start(0,2,2,@pos)
PRI private_method_name


DAT
name    byte  "string_data",0