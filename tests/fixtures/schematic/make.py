# makes the programs of tests/schematic-checks.js whose header drawing IS their circuit (v255-pre1): laid out on a
# character grid here, as tools/kb-diagram/make.py lays out the guide's. python3 tests/fixtures/schematic/make.py
import os
H,V='─','│'; TL,TR,BL,BR='┌','┐','└','┘'; DD,DU,DR,DL,DX='┳','┻','┣','┫','╋'
c=lambda n: chr(0xF000+n)
RH=c(189)+c(190); RV=c(188); CH=c(171); CVs=c(172)+c(173)+c(174); LH=c(183)+c(184); SW=c(18)+c(27)      # (v258: a push button - the tee switch is a switch, whatever it is called; Chip: "SW1 ... It's just a name.")
DIO=c(166)+c(167); LED=c(166)+c(168); NF=c(25)+c(27); PF=c(26)+c(27); NPN=c(28)+c(30)
SUP=c(23); GND=c(24); INL=c(169); OUTR=c(187)
def grid(w,h): return [[' ']*w for _ in range(h)]
def put(g,r,cx,s):
    for i,ch in enumerate(s): g[r][cx+i]=ch
def text(g): return '\n'.join(('  '+''.join(r)).rstrip() for r in g)
here=os.path.dirname(os.path.abspath(__file__))
def save(name,t): open(os.path.join(here,name),'w',encoding='utf-8',newline='\n').write(t); print(name,len(t))

# --- a push button with its pull-up, and an LED with its resistor (a P2 program)
g=grid(60,15)
put(g,0,9,'3.3V'); put(g,1,10,SUP); put(g,2,10,V)
put(g,3,6,'R2'); put(g,3,10,RV); put(g,3,12,'10k')
put(g,4,10,V)
put(g,5,2,'P9'); put(g,5,5,INL+H*4+DL)
put(g,6,10,V)
put(g,7,4,'BTN1'); put(g,7,9,SW)
put(g,8,10,V); put(g,9,10,GND)
put(g,10,12,'R1'); put(g,10,22,'LED1')
put(g,11,2,'P8'); put(g,11,5,INL+H*6+RH+H*8+LED+H*5+TR)
put(g,12,11,'220Ω'); put(g,12,21,'green'); put(g,12,29,V)
put(g,13,29,GND)
BTN=text(g)
save('Button_LED_Schematic.spin2', """{{
  A push button toggles an LED.

  THE DRAWING IS THE CIRCUIT. Breadboard > From drawing... reads it - the parts, the wires, the names at the
  wires' ends, each part's label and value - and writes the breadboard block the Virtual P2 runs with.
  Change the drawing (Edit > Diagram...) and do it again.

"""+BTN+"""
}}
CON _clkfreq = 200_000_000
    BTN = 9, LED = 8

PUB go()
  repeat
    repeat while pinread(BTN)           ' R2 holds the pin high until the button is pressed
    pintoggle(LED)
    waitms(20)                          ' (let a real button's contacts settle)
    repeat until pinread(BTN)           ' and wait for it to be let go
    waitms(20)
""")

# --- the same for a P1 (its pins read through INA; no block yet either)
save('Button_LED_Schematic.spin', """{{
  A push button toggles an LED.

  THE DRAWING IS THE CIRCUIT. Breadboard > From drawing... reads it - the parts, the wires, the names at the
  wires' ends, each part's label and value - and writes the breadboard block the Virtual P1 runs with.

"""+BTN+"""
}}
CON _clkmode = xtal1 + pll16x
    _xinfreq = 5_000_000
    BTN = 9, LED = 8

PUB go
  dira[LED]~~
  repeat
    repeat while ina[BTN]               ' R2 holds the pin high until the button is pressed
    !outa[LED]
    waitcnt(clkfreq / 50 + cnt)
    repeat until ina[BTN]
    waitcnt(clkfreq / 50 + cnt)
""")

# --- a named box that is a sub-circuit of the block's own: two half bridges on a 12 V supply
g=grid(70,12)
put(g,0,9,TL+H*14+TR)
put(g,1,2,'P8'); put(g,1,5,INL+H*3+'┤'+' in       out '+'├'+H*4+OUTR+' m1')
put(g,2,9,V+'  HALFBRIDGE  '+V)
put(g,3,9,V+'      vm      '+V)
put(g,4,9,BL+H*6+'┬'+H*7+BR)
put(g,5,16,V)
put(g,6,2,'12V'); put(g,6,6,INL+H*9+DU+H*14+TR)
put(g,7,28,'RL'); put(g,7,31,RV); put(g,7,33,'100')
put(g,8,31,V); put(g,9,2,'m1'); put(g,9,5,INL+H*25+BR)
BOX=text(g)
save('Box_Sub_Schematic.spin2', """{{
  A box with a name in it is a part the font has no symbol for: here a use of the block's sub-circuit HALFBRIDGE.
  Each wire that meets the box's wall is a pin, named by the word just inside the wall there.

"""+BOX+"""
}}
{ breadboard
  sub HALFBRIDGE in out vm          ' kept when the block is made again from the drawing
    r    in g 100
    nmos out g GND AO3400A
    pmos out g vm AO3401A
  end
  r P0 GND 1k                       ' (a part the drawing does not have: replaced)
}
CON _clkfreq = 200_000_000
PUB go()
  repeat
    pintoggle(8)
    waitms(1)
""")
