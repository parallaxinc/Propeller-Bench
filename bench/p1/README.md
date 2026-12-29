# P1 benches

Run on Chip's P1 (COM6) by `start-p1-watcher.bat` (tools/p1run.py --watch p1jobs --port COM6): each
`C:\Chip\P2Bench\p1jobs\NAME.binary` is loaded into RAM and what it prints on P30 at 115200 lands in `NAME.txt`.
Compile a bench with OpenSpin: `node -e "..."` as in HANDOFF.md, or open it in Propeller Bench and Save .bin.
Results are copied into `results/`.

- p1bench1 (22 Nov): the loader works; clkfreq 80 MHz, clkmode $6F (5 MHz crystal, PLL16X), version 1; P28..P31 read
  high with everything an input. The ROM's font, log, antilog and sine tables are the repository's byte for byte
  (tools/p1rom.js prints the same sums); the code region $F002..$FFFF is not.
- p1bench2 (22 Nov): $F000..$FFFF dumped. The silicon differs from hub_rom_high.hex in 930 bytes: the word at $F002
  ($CA02 on the chip, $BC00 in the file) and two stretches the file has as zeros - $F7A4..$F7FF (after the interpreter)
  and $FB94..$FF6F (after the booter, around the copyright text, which matches) - where the chip holds code-like
  bytes. The interpreter ($F004..) and the booter ($F800..) themselves match. The simulator should take the chip's
  bytes for $F000..$FFFF (results/p1bench2.txt holds them).
- The RTL (tests/p1rtl, Verilator) and src/p1sim.js, booting p1bench1 from the EEPROM model with the chip's ROM,
  print exactly what the chip printed - "waitcnt 80000 took 80176" included - except INA bit 31 (RX): low in the
  testbench, pulled high on the board (the Prop Plug's idle line).
