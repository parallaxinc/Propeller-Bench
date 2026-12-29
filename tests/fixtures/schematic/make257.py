# makes v257's fixtures (tests/fixtures/schematic) and the demos made of them (demos/circuits): laid out on a character
# grid, as make.py's are. python3 tests/fixtures/schematic/make257.py
# (the demos are written ONLY when --demos is given: Chip redraws his copies, and they are then his)
import os, sys
H,V='─','│'; TL,TR,BL,BR='┌','┐','└','┘'; DD,DU,DR,DL,DX='┳','┻','┣','┫','╋'; TLt,TRt='┤','├'
c=lambda n: chr(0xF000+n)
RH=c(189)+c(190); RV=c(188); LED=c(166)+c(168); SUP=c(23); GND=c(24); INL=c(169); OUTR=c(187); OUTL=c(186)
POTR=RV+OUTL; POTL=OUTR+RV
def grid(w,h): return [[' ']*w for _ in range(h)]
def put(g,r,cx,s):
    for i,ch in enumerate(s): g[r][cx+i]=ch
    return cx+len(s)-1          # (the column of its last character)
def text(g): return '\n'.join(('  '+''.join(r)).rstrip() for r in g)
here=os.path.dirname(os.path.abspath(__file__)); demos=os.path.join(here,'..','..','..','demos','circuits')
def save(name,t,demo=None,head=''):
    open(os.path.join(here,name),'w',encoding='utf-8',newline='\n').write(t); print(name,len(t))
    if demo and '--demos' in sys.argv: open(os.path.join(demos,demo),'w',encoding='utf-8',newline='\n').write(head+t); print(' ',demo)

# --- 1. A SUB-CIRCUIT DRAWN ONCE, USED TWICE WITH DIFFERENT VALUES
g=grid(40,5)
put(g,0,9,'R1      LED1')
e=put(g,1,2,'in '+H*4+RH+H*6+LED+H*5+TR)
put(g,2,10,'r       red'); put(g,2,e,V)
put(g,3,e,GND)
CELL=text(g)
g=grid(44,11)
put(g,0,16,TL+H*12+TR)
put(g,1,2,'P0 '+INL+H*3+DD+H*6+TLt+' in         '+V)
put(g,2,9,V); put(g,2,16,V+'  LED_DRV   '+V)
put(g,3,9,V); put(g,3,16,V+'  r=220     '+V)
put(g,4,9,V); put(g,4,16,BL+H*12+BR)
put(g,5,9,V)
put(g,6,9,V); put(g,6,16,TL+H*12+TR)
put(g,7,9,BL+H*6+TLt+' in         '+V)
put(g,8,16,V+'  LED_DRV   '+V)
put(g,9,16,V+'  r=2k2     '+V)
put(g,10,16,BL+H*12+BR)
TWO=text(g)
BODY="""{{ schematic led_cell

"""+CELL+"""

}}

{{ schematic two_leds

"""+TWO+"""

}}

{ breadboard from two_leds
  sub LED_DRV in r=1k from led_cell
}

CON _clkfreq = 10_000_000

PUB go()
  repeat
    pintoggle(0)
    waitms(500)
"""
save('Sub_Values.spin2', BODY, 'Sub_Circuit_Values_Demo.spin2', """{
  ONE DRAWING, TWO USES, EACH WITH ITS OWN VALUE.

  The first schematic, led_cell, is the INSIDE of a sub-circuit: a resistor and an LED to ground.
  Its resistor's value is not a number but a NAME, r. The breadboard block says what r is unless
  a use says otherwise:   sub LED_DRV in r=1k from led_cell

  The second schematic, two_leds, uses it twice. Each box gives its own r under the name:
  r=220 in the first box, r=2k2 in the second. So the first LED is bright and the second dim.

  Press Run P2. The cell's drawing shows the inside of the use whose box glows, with the value
  that use was given written after the r. CLICK THE OTHER BOX to look inside that one.
  View, Live currents shows each part's current: about 6 mA in one use, under 1 mA in the other.
}
""")

# --- 3. A POT IN A DRAWING: the upright resistor with an output arrow into its side (the wiper)
g=grid(60,12)
put(g,0,9,'3.3V')
put(g,1,10,SUP)
put(g,2,10,V); put(g,2,23,'R1      LED1')
put(g,3,3,'POT1'); e=put(g,3,10,POTR+H*5+DD+H*5+RH+H*6+LED+H*5+TR)
put(g,4,5,'10k'); put(g,4,10,V); put(g,4,17,V); put(g,4,23,'220     red'); put(g,4,e,V)
put(g,5,10,GND); put(g,5,17,BL+H*3+OUTR+' P0'); put(g,5,e,GND)
put(g,7,11,'R2      LED2')
e=put(g,8,2,'P8 '+INL+H*6+RH+H*6+LED+H*5+TR)
put(g,9,11,'220     green'); put(g,9,e,V)
put(g,10,e,GND)
POT=text(g)
save('Pot_Schematic.spin2', """{{ schematic knob

"""+POT+"""

}}

{ breadboard from knob
}

CON _clkfreq = 10_000_000

PUB go()
  repeat
    pinwrite(8, pinread(0))             ' LED2 is lit while the wiper is above half of 3.3 V
""", 'Pot_Schematic_Demo.spin2', """{
  A POTENTIOMETER IN A DRAWING, TURNED WHILE THE PROGRAM RUNS.

  POT1 is the upright resistor with an arrow into its side: the arrow is the wiper. It stands
  between 3.3 V and ground, and its wiper feeds LED1 through R1, and pin P0.

  Press Run P2. The pot throbs: it is worked with the mouse. CLICK ITS RIGHT HALF to turn it up
  a step, ITS LEFT HALF to turn it down, or DRAG across it. Its position is written under it.
  LED1 gets brighter as it goes up. The program copies P0 to P8, so LED2 comes on when the wiper
  passes half of 3.3 V.

  View, Live currents shows each part's current. The mouse over any wire says its node and volts.
}
""")

# --- 6. A BOX NAMED FOR A KIND OF PART IS THAT PART: a signal generator and a light-dependent resistor
g=grid(64,15)
put(g,0,4,TL+H*19+TR); put(g,0,29,'R1      LED1')
e=put(g,1,4,V+' gen           out '+TRt+H*4+RH+H*6+LED+H*5+TR)
put(g,2,4,V+' square 1.65 1.65  '+V); put(g,2,29,'220     blue'); put(g,2,e,V)
put(g,3,4,V+' 2                 '+V); put(g,3,e,GND)
put(g,4,4,BL+H*19+BR)
put(g,6,9,'3.3V')
put(g,7,10,SUP)
put(g,8,7,TL+H*2+DU+H*2+TR)
put(g,9,7,V+' ldr '+V)
put(g,10,7,BL+H*2+DD+H*2+BR)
put(g,11,10,DR+H*3+OUTR+' P1')
put(g,12,5,'R2'); put(g,12,10,RV); put(g,12,12,'10k')
put(g,13,10,V); put(g,14,10,GND)
KIND=text(g)
save('Kind_Boxes.spin2', """{{ schematic named_parts

"""+KIND+"""

}}

{ breadboard from named_parts
}

CON _clkfreq = 10_000_000

PUB go()
  repeat
    waitms(100)
""")
