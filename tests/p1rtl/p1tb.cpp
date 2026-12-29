// Runs the P8X32A's RTL (tests/p1rtl/rtl, unchanged) under Verilator from power-on: cog 0 loads the booter from the ROM,
// which boots from the EEPROM (board.h) - as the chip does with nothing on its RX pin - and the interpreter runs the
// program. Prints what tests/p1rtl/compare.js compares with src/p1sim.js:
//   P <clock>[.5] <out> <dir>    each change of the pins (OUTA | counters | video, and DIR) after a cog clock edge,
//                                or (.5) after clk_pll's edge half way through the cycle
//   S <clock> <state digest>     every <every> clocks: hub RAM, cfg, the hub's registers, each cog's state and RAM
// usage: p1tb <rom.bin $8000..$FFFF> <eeprom.bin> <clocks> [every=10000] [rx=0] [busyClocks=60000] [ext=0] [launch=0]
//   rx: a level (0 / 1), or a file of "clock level" lines - the RX line's waveform (tests/p1rtl/hostwave.js)
//   launch 1: no booter - before edge 2 hub RAM gets the image and cog 0's pointer the interpreter's ($0004 / $F004),
//   and cfg the image's clock mode, as the booter's launch leaves them (src/p1sim.js P1.launch does the same)
#include "Vp1tb.h"
#include "Vp1tb___024root.h"
#include "Vp1tb_cog.h"
#include "Vp1tb__Syms.h"
#include "verilated.h"
#include "board.h"
#include <cstdio>
#include <cstdlib>
#include <vector>

static uint32_t fnv(uint32_t h, uint32_t v) { for (int k = 0; k < 4; k++) { h ^= v & 255; h *= 16777619u; v >>= 8; } return h; }

int main(int argc, char** argv) {
  if (argc < 4) { fprintf(stderr, "usage: p1tb rom.bin eeprom.bin clocks [every] [rx] [busyClocks] [ext]\n"); return 2; }
  Verilated::commandArgs(1, argv);
  std::vector<uint8_t> rom(32768), ee(32768);
  FILE* f = fopen(argv[1], "rb"); if (!f || fread(rom.data(), 1, 32768, f) != 32768) { fprintf(stderr, "rom\n"); return 2; } fclose(f);
  f = fopen(argv[2], "rb"); if (!f) { fprintf(stderr, "eeprom\n"); return 2; } size_t n = fread(ee.data(), 1, 32768, f); fclose(f); (void)n;
  uint64_t clocks = strtoull(argv[3], 0, 0), every = argc > 4 ? strtoull(argv[4], 0, 0) : 10000;
  int rx = 0; std::vector<std::pair<uint64_t,int>> rxw; size_t rxi = 0;
  if (argc > 5) { FILE* w = fopen(argv[5], "r"); if (w) { unsigned long long c; int v; while (fscanf(w, "%llu %d", &c, &v) == 2) rxw.push_back({c, v}); fclose(w); } else rx = atoi(argv[5]); } uint32_t ext = argc > 7 ? strtoul(argv[7], 0, 0) : 0; int launch = argc > 8 ? atoi(argv[8]) : 0;
  Eeprom eep; memcpy(eep.mem, ee.data(), 32768); if (argc > 6) eep.busyClocks = strtoull(argv[6], 0, 0);

  Vp1tb* t = new Vp1tb;
  auto* R = t->rootp;
  auto* sym = R->vlSymsp;
  Vp1tb_cog* cog[8] = { &sym->TOP__p1tb__DOT__dig___DOT__coggen__BRA__0__KET____DOT__cog_, &sym->TOP__p1tb__DOT__dig___DOT__coggen__BRA__1__KET____DOT__cog_,
    &sym->TOP__p1tb__DOT__dig___DOT__coggen__BRA__2__KET____DOT__cog_, &sym->TOP__p1tb__DOT__dig___DOT__coggen__BRA__3__KET____DOT__cog_,
    &sym->TOP__p1tb__DOT__dig___DOT__coggen__BRA__4__KET____DOT__cog_, &sym->TOP__p1tb__DOT__dig___DOT__coggen__BRA__5__KET____DOT__cog_,
    &sym->TOP__p1tb__DOT__dig___DOT__coggen__BRA__6__KET____DOT__cog_, &sym->TOP__p1tb__DOT__dig___DOT__coggen__BRA__7__KET____DOT__cog_ };
  for (int k = 0; k < 4096; k++) {
    uint32_t lo = 0, hi = 0;
    for (int b = 0; b < 4; b++) { lo |= (uint32_t)rom[k * 4 + b] << (8 * b); hi |= (uint32_t)rom[16384 + k * 4 + b] << (8 * b); }
    R->p1tb__DOT__dig___DOT__hub___DOT__hub_mem___DOT__rom_low[k] = lo;
    R->p1tb__DOT__dig___DOT__hub___DOT__hub_mem___DOT__rom_high[k] = hi;
  }
  // power-on: every register 0 (--x-initial 0), reset held for two cog clocks, then released
  t->nres = 0; t->clk_cog = 0; t->clk_pll = 0; t->pin_in = 0; t->eval();
  uint32_t lastOut = 0xFFFFFFFF, lastDir = 0xFFFFFFFF;
  auto pins = [&]() {
    uint32_t out = t->pin_out, dir = t->pin_dir, in = 0;
    for (int p = 0; p < 32; p++) {
      int v;
      if (dir >> p & 1) v = out >> p & 1;
      else if (p == 28) v = 1;
      else if (p == 29) v = !eep.low;
      else if (p == 31) v = rx;
      else v = ext >> p & 1;
      in |= (uint32_t)v << p;
    }
    return in;
  };
  for (uint64_t clk = 0; clk < clocks; clk++) {
    // the EEPROM sees the bus as it is now, then the pins are what the next edge samples
    { uint32_t out = t->pin_out, dir = t->pin_dir;
      int scl = (dir >> 28 & 1) ? (out >> 28 & 1) : 1;
      int sda = ((dir >> 29 & 1) ? (out >> 29 & 1) : 1) && !eep.low;
      eep.step(clk, scl, sda); }
    while (rxi < rxw.size() && rxw[rxi].first <= clk) rx = rxw[rxi++].second;
    t->pin_in = pins();
    if (launch && clk == 2) {
      for (int k = 0; k < 8192; k++) {
        R->p1tb__DOT__dig___DOT__hub___DOT__hub_mem___DOT__ram0[k] = ee[k * 4]; R->p1tb__DOT__dig___DOT__hub___DOT__hub_mem___DOT__ram1[k] = ee[k * 4 + 1];
        R->p1tb__DOT__dig___DOT__hub___DOT__hub_mem___DOT__ram2[k] = ee[k * 4 + 2]; R->p1tb__DOT__dig___DOT__hub___DOT__hub_mem___DOT__ram3[k] = ee[k * 4 + 3];
      }
      cog[0]->ptr = 0x7C01; R->p1tb__DOT__dig___DOT__hub___DOT__cfg = ee[4]; t->eval();
    }
    uint8_t cfgOld = t->cfg;
    t->clk_cog = 1; t->clk_pll = 1; t->eval();      // the edge: both clocks rise together
    // nres: the top's flip-flop (top.tdf), RESn (released after edge 0) and not CLKSET's bit 7, taken at this edge
    { int n = clk >= 1 && !(cfgOld & 0x80); if (n != t->nres) { t->nres = n; t->eval(); } }
    if (t->pin_out != lastOut || t->pin_dir != lastDir) { printf("P %llu %08X %08X\n", (unsigned long long)clk, t->pin_out, t->pin_dir); lastOut = t->pin_out; lastDir = t->pin_dir; }
    t->clk_pll = 0; t->eval();
    t->clk_cog = 0; t->clk_pll = 1; t->eval();      // clk_pll's second rising edge, half way
    if (t->pin_out != lastOut || t->pin_dir != lastDir) { printf("P %llu.5 %08X %08X\n", (unsigned long long)clk, t->pin_out, t->pin_dir); lastOut = t->pin_out; lastDir = t->pin_dir; }
    t->clk_pll = 0; t->eval();
    if (every && (clk + 1) % every == 0) {
      uint32_t h = 2166136261u;
      for (int k = 0; k < 8192; k++) h = fnv(h, R->p1tb__DOT__dig___DOT__hub___DOT__hub_mem___DOT__ram0[k] | R->p1tb__DOT__dig___DOT__hub___DOT__hub_mem___DOT__ram1[k] << 8 | R->p1tb__DOT__dig___DOT__hub___DOT__hub_mem___DOT__ram2[k] << 16 | (uint32_t)R->p1tb__DOT__dig___DOT__hub___DOT__hub_mem___DOT__ram3[k] << 24);
      printf("S %llu hub %08X cnt %08X cfg %02X ena %02X locks %02X/%02X busq %08X", (unsigned long long)(clk + 1), h, R->p1tb__DOT__dig___DOT__cnt,
        R->p1tb__DOT__dig___DOT__hub___DOT__cfg, R->p1tb__DOT__dig___DOT__hub___DOT__cog_ena, R->p1tb__DOT__dig___DOT__hub___DOT__lock_e, R->p1tb__DOT__dig___DOT__hub___DOT__lock_state, R->p1tb__DOT__dig___DOT__hub___DOT__bus_q);
      for (int c = 0; c < 8; c++) {
        Vp1tb_cog* g = cog[c];
        uint32_t r = 2166136261u;
        for (int k = 0; k < 512; k++) r = fnv(r, g->cog_ram___DOT__r[k]);
        printf(" | %d m%02X p%03X r%d c%d z%d ix%08X s%08X d%08X o%08X i%08X ram%08X ca%08X/%08X/%08X/%08X cb%08X/%08X/%08X/%08X v%08X/%08X/%08X/%08X",
          c, g->m, g->p, g->run, g->c, g->z, g->ix, g->s, g->d, g->outa, g->dira, r,
          g->cog_ctra__DOT__ctr, g->cog_ctra__DOT__frq, (uint32_t)g->cog_ctra__DOT__phs, (uint32_t)(g->cog_ctra__DOT__pll_fake >> 4),
          g->cog_ctrb__DOT__ctr, g->cog_ctrb__DOT__frq, (uint32_t)g->cog_ctrb__DOT__phs, (uint32_t)(g->cog_ctrb__DOT__pll_fake >> 4),
          g->cog_vid___DOT__vid, g->cog_vid___DOT__scl, g->cog_vid___DOT__pixels, g->cog_vid___DOT__colors);
      }
      printf("\n");
    }
  }
  delete t;
  return 0;
}
