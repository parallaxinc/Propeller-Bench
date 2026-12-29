#!/bin/sh
# Builds the RTL testbench (tests/p1rtl/obj2/Vp1tb) with Verilator 5 (apt-get install verilator).
cd "$(dirname "$0")" && verilator --cc -sv --top-module p1tb -Irtl -Wno-fatal -Wno-lint -Wno-style --public-flat-rw -O2 \
  --x-assign 0 --x-initial 0 -Mdir obj2 --exe p1tb.cpp --build -j 8 -CFLAGS "-O2" p1tb.sv rtl/dig.v
