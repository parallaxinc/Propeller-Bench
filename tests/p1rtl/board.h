// The board around the P1 for the RTL testbench - the same model as src/p1sim.js's P1Board (keep them in step):
//   a pin reads what the P1 drives when its DIR is set, else the outside: P28 (SCL) and P29 (SDA) pulled up, SDA low
//   while the EEPROM pulls it, P31 (RX) at rx (the serial line's idle), every other pin at ext's bit.
//   The 24LC256 EEPROM (32 KB, I2C at $A0) steps once a cog clock, before the edge, on the levels the bus has then:
//   START / STOP with SCL high, bits taken on SCL rising, its SDA changed on SCL falling; random and sequential reads;
//   page writes (64-byte pages, wrapping) committed at STOP, then busy (no ACK) for busyClocks.
#include <cstdint>
#include <cstring>
struct Eeprom {
  uint8_t mem[32768];
  int scl = 1, sda = 1, low = 0;            // the bus as last seen; low: the EEPROM pulls SDA low
  int mode = 0;                              // 0 idle, 1 device address, 2 word high, 3 word low, 4 write data, 5 read
  int bits = 0, sr = 0, addr = 0, rbit = 0, rbyte = 0, ack = 0;
  uint64_t busyUntil = 0, busyClocks = 60000;
  int nw = 0; uint16_t wa[64]; uint8_t wd[64];
  void step(uint64_t clk, int s, int d) {   // s, d: SCL and SDA as the line is now (the EEPROM's own pull included)
    if (s && scl && sda && !d) { mode = clk < busyUntil ? 0 : 1; bits = 0; sr = 0; low = 0; nw = 0; }          // START
    else if (s && scl && !sda && d) {                                                                         // STOP
      if (mode == 4 && nw) { for (int k = 0; k < nw; k++) mem[wa[k]] = wd[k]; busyUntil = clk + busyClocks; }
      mode = 0; low = 0; nw = 0;
    } else if (s && !scl) {                                                                                    // SCL rising
      if (mode >= 1 && mode <= 4 && bits < 8) { sr = (sr << 1 | d) & 255; bits++; }
      else if (mode == 5 && rbit == 8) ack = !d;
    } else if (!s && scl) {                                                                                    // SCL falling
      if (mode >= 1 && mode <= 4) {
        if (bits == 8) {
          int ok = 1;
          if (mode == 1) ok = (sr & 0xFE) == 0xA0;
          else if (mode == 2) addr = (sr & 0x7F) << 8 | (addr & 255);
          else if (mode == 3) addr = (addr & 0x7F00) | sr;
          else if (mode == 4) { if (nw < 64) { wa[nw] = addr; wd[nw] = sr; nw++; } addr = (addr & 0x7FC0) | ((addr + 1) & 63); }
          if (!ok) { mode = 0; low = 0; return; }
          low = 1; bits = 9;
        } else if (bits == 9) {
          low = 0; bits = 0;
          if (mode == 1) { if (sr & 1) { mode = 5; rbyte = mem[addr]; rbit = 0; low = !(rbyte >> 7 & 1); } else mode = 2; }
          else if (mode == 2) mode = 3; else if (mode == 3) mode = 4;
        }
      } else if (mode == 5) {
        rbit++;
        if (rbit < 8) low = !(rbyte >> (7 - rbit) & 1);
        else if (rbit == 8) low = 0;
        else if (ack) { addr = (addr + 1) & 0x7FFF; rbyte = mem[addr]; rbit = 0; low = !(rbyte >> 7 & 1); }
        else { mode = 0; low = 0; }
      }
    }
    scl = s; sda = d;
  }
};
