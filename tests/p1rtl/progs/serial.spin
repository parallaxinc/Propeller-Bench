' tests/p1rtl: loaded by the booter from a host on RX (check.js 'serial': hostwave.js makes the host's waveform) -
' the handshake, the 258 answers, the image, the checksum's answer - then run: it marks $7FFC, and blinks P16.
CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
PUB main
  long[$7FFC] := $C0DE_0001
  dira[16]~~
  repeat
    !outa[16]
    waitcnt(4000 + cnt)
