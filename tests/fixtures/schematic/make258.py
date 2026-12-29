# makes v258-pre1's fixtures (tests/fixtures/schematic) and the demo made of them (demos/circuits): laid out on a character
# grid, as make.py's are. python3 tests/fixtures/schematic/make258.py   (--demos also writes the demo: Chip's once he redraws it)
import os, sys
H,V='─','│'; TL,TR,BL,BR='┌','┐','└','┘'; DD,DU,DR,DL,DX='┳','┻','┣','┫','╋'; TLt,TRt='┤','├'
c=lambda n: chr(0xF000+n)
RH=c(189)+c(190); RV=c(188); SUP=c(23); GND=c(24); INL=c(169); OUTR=c(187); OUTL=c(186)
TOGU=c(2)+c(27); TOGD=c(3)+c(27); DIOV=c(156)+c(157)+c(158); LEDV=c(156)+c(157)+c(159); LDR=c(164)+c(188); PHO=c(29)+c(30); CV=c(172)+c(173)+c(174)
def grid(w,h): return [[' ']*w for _ in range(h)]
def put(g,r,cx,s):
    for i,ch in enumerate(s): g[r][cx+i]=ch
    return cx+len(s)-1
def text(g): return '\n'.join(('  '+''.join(r)).rstrip() for r in g)
here=os.path.dirname(os.path.abspath(__file__)); demos=os.path.join(here,'..','..','..','demos','circuits')
def save(name,t,demo=None,head=''):
    open(os.path.join(here,name),'w',encoding='utf-8',newline='\n').write(t); print(name,len(t))
    if demo and '--demos' in sys.argv: open(os.path.join(demos,demo),'w',encoding='utf-8',newline='\n').write(head+t); print(' ',demo)

H1 = '{\n  THE NEW DRAWN PARTS, AND THE CONTROLS (v258).\n\n  SW1 is a TOGGLE SWITCH (a wire, its arm, then 27): its common comes in from the left, one\n  throw from above (3.3 V), one from below (ground). CLICK IT while it runs: its arm turns over\n  and P0 follows. SW2 is a toggle with one throw wired (the lower): drawn up, it is off.\n\n  LED1 is the UPRIGHT LED (anode on top). Q1, the phototransistor beside it, takes its light from\n  LED1 - the word LED1 to its right says so - so P1 blinking the LED pulls P2 down: an opto-coupler.\n\n  LDR1 is the light-dependent resistor (the light falling into the resistor from its left); the 40%\n  beside it is where its light starts. Q2 is a phototransistor with no LED named beside it: its light\n  is set with the mouse. CLICK the right half of either to brighten it a step, the left half to darken\n  it, or drag. D1 is the upright diode.\n\n  Press Run P2 and watch the schematic.\n}\n'
H2 = "{\n  A SIGNAL GENERATOR IS A BOX, AND A CONTROL (v258).\n\n  The box says gen, its designator GEN1, its pin out, and its settings as the breadboard's line has\n  them: sine 1.65V +-1V 1kHz. It drives R7 into C1 - and C1's value is the NAME of a part of the\n  block's own, ELKO100 (the block's line: part ELKO100 c 100u esr=0.1 v0=0), as in SPICE.\n\n  Press Run P2. While it runs, DRAG a figure up or down: the centre, the amplitude, or the frequency\n  (by octaves). CLICK the waveform's name to step it: sine, square, triangle, saw. A changed figure is\n  shown bright over the typed one; nothing of the text changes. Put the Scope on sig to see it.\n}\n"
# --- THE CONTROLS AND THE NEW PARTS, IN ONE NAMED SCHEMATIC
#   SW1  a toggle with two throws: P0 gets 3.3 V (up) or ground (down)
#   SW2  a toggle with one throw (the lower is left open): P6 pulled down by R5, joined to 3.3 V while its arm is up
#   LED1 on P1 through R1 (upright LED), its light into Q1 (named beside it): Q1 pulls P2 down against R2
#   LDR1 over R3: P3 is the divider's middle; 40% beside it is where its light starts
#   Q2   a phototransistor with no LED: its light is set with the mouse; it pulls P4 down against R4
#   D1   an upright diode from P5 to ground through R6
#   GEN1 a generator's box into R7, and C1 a capacitor named by its part line (ELKO100)
g=grid(100,16)
# SW1 (cols 2..14): supply over the up throw, ground under the down throw
put(g,0,11,'3.3V'); put(g,1,12,SUP); put(g,2,12,V)
put(g,3,2,'P0 '+INL+H*5+TOGU); put(g,3,14,'SW1')
put(g,4,12,V); put(g,5,12,GND)
# SW2 (cols 2..14, lower): one throw - the upper is left open; its arm drawn up, so P6 starts pulled down by R5 (off)
put(g,10,2,'3V3 '+H*5+TOGU); put(g,10,14,'SW2')
put(g,11,12,V); put(g,12,2,'P6 '+INL+H*6+DL)
put(g,13,12,RV); put(g,13,8,'R5'); put(g,13,14,'10k'); put(g,14,12,GND)
# LED1 / Q1 (cols 20..44)
put(g,0,24,'P1'); put(g,1,25,c(160)); put(g,2,25,V); put(g,3,25,RV); put(g,3,21,'R1'); put(g,3,27,'220')
put(g,4,25,V); put(g,5,24,LEDV); put(g,5,19,'LED1'); put(g,5,28,'red'); put(g,6,25,V); put(g,7,25,GND)
put(g,0,37,'3.3V'); put(g,1,38,SUP); put(g,2,38,V); put(g,3,38,RV); put(g,3,34,'R2'); put(g,3,40,'10k')
put(g,4,38,DR+H*2+OUTR+' P2'); put(g,5,37,PHO); put(g,5,34,'Q1'); put(g,5,40,'LED1'); put(g,6,38,V); put(g,7,38,GND)
# LDR1 / R3 (cols 50..62)
put(g,0,53,'3.3V'); put(g,1,54,SUP); put(g,2,54,V); put(g,3,53,LDR); put(g,3,48,'LDR1'); put(g,3,56,'40%')
put(g,4,54,DR+H*2+OUTR+' P3'); put(g,5,54,RV); put(g,5,50,'R3'); put(g,5,56,'10k'); put(g,6,54,V); put(g,7,54,GND)
# Q2 / R4 (cols 66..78)
put(g,0,69,'3.3V'); put(g,1,70,SUP); put(g,2,70,V); put(g,3,70,RV); put(g,3,66,'R4'); put(g,3,72,'10k')
put(g,4,70,DR+H*2+OUTR+' P4'); put(g,5,69,PHO); put(g,5,72,'Q2'); put(g,6,70,V); put(g,7,70,GND)
# D1 (cols 84..)
put(g,0,85,'P5'); put(g,1,86,c(160)); put(g,2,86,V); put(g,3,85,DIOV); put(g,3,82,'D1'); put(g,4,86,V)
put(g,5,86,RV); put(g,5,82,'R6'); put(g,5,88,'1k'); put(g,6,86,V); put(g,7,86,GND)
CTRL=text(g)
# GEN1's box into R7 and C1 (ELKO100)
g=grid(60,8)
put(g,0,2,TL+H*21+TR)
put(g,1,2,V+' GEN1 gen        out '+TRt+H*2+RH+H*3+DD+H*2+OUTR+' sig')
put(g,0,27,'R7'); put(g,2,2,V+' sine 1.65V \u00B11V 1kHz '+V); put(g,2,27,'1k'); put(g,2,32,V)
put(g,3,2,BL+H*21+BR); put(g,3,28,'C1'); put(g,3,31,CV); put(g,3,35,'ELKO100')
put(g,4,32,V); put(g,5,32,GND)
GEN=text(g)
BODY="""{{ schematic controls

"""+CTRL+"""

}}

{{ schematic genbox

"""+GEN+"""

}}

{ breadboard from controls
}

CON _clkfreq = 10_000_000

PUB go()
  repeat
    pintoggle(1)
    pintoggle(5)
    waitms(300)
"""
save('Controls_Schematic.spin2', BODY, 'Controls_Demo.spin2', H1)
GENBODY="""{{ schematic genbox

"""+GEN+"""

}}

{ breadboard from genbox
  part ELKO100 c 100u esr=0.1 v0=0
}

CON _clkfreq = 10_000_000

PUB go()
  repeat
"""
save('Gen_Box_Schematic.spin2', GENBODY, 'Gen_Box_Demo.spin2', H2)

# --- (v258-pre2) THE OP-AMP, THE COMPARATOR AND THE REGULATOR, AS BOXES
#   GEN2 dc 9V into U3, an LM7805: V5 for U2's vcc (drawn at its top)
#   GEN1 sine 0.8V +-0.5V 2Hz: sig - into U1 (a comparator, against POT1's wiper, ref) and U2 (an op-amp, gain 2: R2 / R3)
#   U1's out lights LED1 and is P0; U2's out is amp (P1 reads it)
def box(g,r,cx,rows,lp,rp,gnd=False,top=False):
    put(g,r,cx,TL+(H*6+'┴'.replace('┴','┬')+H*6 if top else H*13)+TR)
    for i,t in enumerate(rows): put(g,r+1+i,cx,(TLt if i+1 in lp else V)+t+(TRt if i+1 in rp else V))
    put(g,r+1+len(rows),cx,BL+(H*6+'┬'+H*6 if gnd else H*13)+BR)
g=grid(96,26)
put(g,0,2,TL+H*21+TR); put(g,1,2,V+' GEN2 gen        out '+TRt+H*15); put(g,2,2,V+' dc 9V'.ljust(21)+V); put(g,3,2,BL+H*21+BR)
box(g,0,40,[' in      out ',' vreg  LM7805','     gnd     '],[1],[1],gnd=True); put(g,1,55,H*3+OUTR+' V5'); put(g,5,47,V); put(g,6,47,GND)
# GEN1 into U1's in+, and down to U2's in+
put(g,9,2,TL+H*21+TR); put(g,10,2,V+' GEN1 gen        out '+TRt+H*6+DD+H*8); put(g,11,2,V+' sine 0.8V \u00B10.5V 2Hz'.ljust(21)+V); put(g,12,2,BL+H*21+BR)
for r in range(11,19): put(g,r,31,V)
put(g,19,31,BL+H*8)
# POT1: ref, U1's threshold
put(g,14,6,'3.3V'); put(g,15,7,SUP); put(g,16,7,V); put(g,17,7,RV+OUTL+H*3+' ref'); put(g,17,1,'POT1'); put(g,18,2,'10k'); put(g,16,2,'30%'); put(g,18,7,V); put(g,19,7,GND)
# U1, the comparator: LED1 on its output
box(g,9,40,[' in+     out ',' in-  MCP6541',' comp     U1 '],[1,2],[1]); put(g,11,33,'ref'+H*4)
put(g,10,55,H*3+DD+H*3+OUTR+' P0'); put(g,11,58,V); put(g,12,58,RV); put(g,12,60,'R1'); put(g,13,60,'220'); put(g,13,58,V); put(g,14,57,LEDV); put(g,14,61,'LED1 red'); put(g,15,58,V); put(g,16,58,GND)
# U2, the op-amp: vcc V5 at its top; gain 2 (R2 out to in-, R3 in- to ground)
put(g,14,46,'V5'); put(g,15,47,c(160)); put(g,16,47,V); box(g,17,40,['     vcc     ',' in+     out ',' in-  MCP6002',' opamp    U2 '],[2,3],[2],top=True)
put(g,20,30,'fb '+H*2+DD+H*4); put(g,21,35,V); put(g,22,35,RV); put(g,22,31,'R3'); put(g,22,37,'10k'); put(g,23,35,V); put(g,24,35,GND)
put(g,19,55,H*3+DD+H*3+OUTR+' P1'); put(g,20,58,V); put(g,21,58,RV); put(g,21,60,'R2'); put(g,22,60,'10k'); put(g,22,58,V); put(g,23,58,c(162)); put(g,24,57,'fb')
AMPS=text(g)
H3 = "{\n  AN OP-AMP, A COMPARATOR AND A REGULATOR (v258), each a box: its kind and part number in it, its pins\n  wires into its walls.\n\n  U3, an LM7805, makes V5 from GEN2's 9 V; U2's vcc is V5 (drawn at its top - left out, it would be 3.3 V).\n  GEN1 is a slow sine. U1, a comparator (MCP6541), lights LED1 while the sine is above POT1's wiper (ref):\n  drag POT1 while it runs. U2, an op-amp (MCP6002), amplifies the sine by 2 (R2 over R3, plus one): put the Scope\n  on P1 to see it.\n\n  Press Run P2 and watch the schematic.\n}\n"
AMPBODY="""{{ schematic amps

"""+AMPS+"""

}}

{ breadboard from amps
}

CON _clkfreq = 10_000_000

PUB go()
  repeat
"""
save('Op_Amp_Schematic.spin2', AMPBODY, 'Op_Amp_Demo.spin2', H3)
