{{
  A push button toggles an LED.

  THE DRAWING IS THE CIRCUIT. Breadboard > From drawing... reads it - the parts, the wires, the names at the
  wires' ends, each part's label and value - and writes the breadboard block the Virtual P1 runs with.

           3.3V
            
            │
        R2   10k
            │
    P9 ────┫
            │
      BTN1 
            │
            
              R1        LED1
    P8 ───────────────────┐
             220Ω      green   │
                               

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
