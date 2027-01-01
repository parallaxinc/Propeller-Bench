// ─────────────────────────────────────────────────────────────────────────────
//  The P1 (P8X32A), clock by clock, written from its Verilog (github.com/parallaxinc/Propeller_1_Design: dig.v,
//  cog.v, cog_alu.v, cog_ctr.v, cog_vid.v, cog_ram.v, hub.v, hub_mem.v; the copy in tests/p1rtl/rtl). Every register
//  of the RTL is a field here, and step() is one rising edge of the cog clock: every register's next value is worked
//  out from the present ones, then all are changed together, as the Verilog's non-blocking assignments do.
//  tests/p1rtl runs the RTL itself under Verilator and holds this file to it, pins every clock and the whole state.
//
//  Clocks, as tim.tdf makes them: clk_pll (the counters' PLL simulator) runs at twice clk_cog, one of its rising
//  edges with each of clk_cog's (t0) and one half way (t2). The video generator runs on its cog's PLLA (vclk), a
//  clock made from both: its edges are found after each half step and its registers then see the values just set.
//  The PLL is the RTL's "pll simulator" (an accumulator at twice the cog clock): the FPGA's, not the silicon's
//  analog PLL.
//
//  WHERE THE CHIP IS NOT ITS PUBLISHED VERILOG (p.silicon, on unless a test compares with the RTL: with it off every
//  register is the RTL's, bit for bit). Measured on a P8X32A at 80 MHz, 23 Nov 2026 (VIRTUAL-P1-FIXES.md):
//  1. The counters' PLL is a real oscillator at 16 x the NCO, up to about 227 MHz (PLL_MAX), divided by the tap. The
//     RTL's accumulator, read at half clocks, cannot show more than one edge a half clock: above 80 MHz at tap /1 it
//     aliases (128 MHz asked gave 32). Here the accumulator stands for the oscillator's phase: the video generator
//     takes as many vclk edges as that phase passed in the half clock (2.8 a clock at 226 MHz), the frequency is
//     held to the ceiling. A PIN driven from the PLL (modes %00010 / %00011) is reported edge for edge, each at its
//     own time inside the clock, once its output changes twice or more a clock (v189: _subEdges; v192: the video generator's pins too, at each PLLA edge).
//     (v219) The PLL takes its time to lock, as the chip's does: switched on, or its FRQ changed, the oscillator is
//     pulled to 16 x the NCO by a loop fitted to the chip's own record (_pllLoop) - it slews, overshoots and rings
//     for 15 - 24 us before it is in step again. Locked, it is exactly 16 x the NCO as before.
//  2. Every write to the CLK register stops the clock for about 75 us, also when the value is unchanged: cfgW
//     keeps [clock, value] of each write for whoever turns clocks into seconds (the worker adds the gap).
//  3. Z after WRBYTE / WRWORD / WRLONG with WZ is from what was just written (the RAM returns the new data); the
//     FPGA's RAM returns the old contents.
//
//  Written from Parallax's Propeller 1 Design. Parallax, Inc. holds the copyright of the Propeller 1 Design (published under GPL v3) and releases this file under the MIT licence: see LICENSE.
//  The board (P1Board): what a pin reads when no cog drives it - P28 / P29 pulled up for the EEPROM, the 24LC256 on
//  them, P31 the serial line's idle level, any other pin `ext`. tests/p1rtl/board.h is the same model in C++.
// ─────────────────────────────────────────────────────────────────────────────
'use strict';

// the ROM's load path unscrambles each long as the hub hands it to a loading cog (hub.v ramq): bit k of the result
// is bit UNSCRAMBLE[k] of the stored long. Only then: rd is high for a hub read at $8000 and up that a loading cog
// makes (hub.v: rd <= !rc && ac[15]), so a running program never comes through here
const UNSCRAMBLE = [10, 26, 24, 29, 27, 13, 22, 28, 2, 25, 18, 9, 5, 16, 31, 23, 1, 30, 14, 0, 11, 8, 15, 20, 17, 4, 19, 6, 12, 21, 7, 3];
// (v247: worked out once for each byte of the stored long - four tables of 256, where it was a loop of 32 steps. The
// hub's rd is high in the slot of every cog that is not running, so this is on the path of most clocks: it was a
// fifth of the simulator's time. The result is the same, bit for bit.)
const UNSCR = [0, 1, 2, 3].map(b => { const t = new Int32Array(256); for (let v = 0; v < 256; v++) { let r = 0; for (let k = 0; k < 32; k++) { const from = UNSCRAMBLE[k]; if ((from >> 3) === b && (v >> (from & 7) & 1)) r |= 1 << k; } t[v] = r; } return t; });
const UNSCR0 = UNSCR[0], UNSCR1 = UNSCR[1], UNSCR2 = UNSCR[2], UNSCR3 = UNSCR[3];
function unscramble(q) {
  return (UNSCR0[q & 255] | UNSCR1[q >>> 8 & 255] | UNSCR2[q >>> 16 & 255] | UNSCR3[q >>> 24]) >>> 0;
}
const rev32 = v => { v = ((v >>> 1) & 0x55555555) | ((v & 0x55555555) << 1); v = ((v >>> 2) & 0x33333333) | ((v & 0x33333333) << 2);
  v = ((v >>> 4) & 0x0F0F0F0F) | ((v & 0x0F0F0F0F) << 4); v = ((v >>> 8) & 0x00FF00FF) | ((v & 0x00FF00FF) << 8); return ((v >>> 16) | (v << 16)) >>> 0; };
const parity = v => { v ^= v >>> 16; v ^= v >>> 8; v ^= v >>> 4; v ^= v >>> 2; v ^= v >>> 1; return v & 1; };
const TWO36 = 2 ** 36, TWO28 = 2 ** 28;
const PLL_MAX = 227e6;               // the counters' PLL: its oscillator's ceiling on the chip, Hz (asked 256 MHz: 226.8, 512: 231.0)
// The PLL's lock (v219; Chip, 24 Nov 2026: "leave it to a fitted response"). The record is VIRTUAL-P1-FIXES.md item 4,
// one P8X32A at 80 MHz: the clocks each 64-cycle video frame took after CTRA switched the PLL on at 128 MHz (40 when
// locked) - 101 69 57 51 46 43 38 36 35 37 38 42 43 44 42 40 38 37 38 39 41 42 42 41 40 39. A charge-pump loop gives
// it to within a clock a frame: a phase detector whose output is the phase error in reference (NCO) cycles, slipping
// a whole cycle when the error leaves PLL_SAT +- 0.5 (so while the oscillator is far off its mean is PLL_SAT, and
// the oscillator slews), into an integrator and a proportional path - second order, natural frequency PLL_FN,
// damping PLL_ZETA. Switched on, the oscillator starts at PLL_F0. Inside 0.1 of a cycle after about 24 us.
const PLL_FN = 216e3, PLL_ZETA = 0.07, PLL_SAT = 0.66, PLL_F0 = 38e6, PLL_E0 = 0.25, TWO33 = 2 ** 33;
// cog_vid's broadcast levels, level[{carrier, composite}]
const LEVEL = [0, 0, 1, 1, 2, 2, 3, 3, 7, 6, 6, 5, 5, 4, 4, 3];

// cog_alu.v: the ALU for instruction i (6 bits) -> sets this.r, this.wr, this.co, this.zo on the object passed
function alu(o, i, s, d, p, run, ci, zi, busq, busc) {
  const i5 = i >> 5 & 1, i4 = i >> 4 & 1, i3 = i >> 3 & 1, i2 = i >> 2 & 1, i1 = i >> 1 & 1, i0 = i & 1;
  // rotations
  const dr = rev32(d);
  const k = i & 7;
  const riv = k === 0 ? (d & 0x7FFFFFFF) : k === 1 ? (dr & 0x7FFFFFFF) : k === 2 || k === 3 || k === 7 ? 0 : k === 4 || k === 5 ? (ci ? 0x7FFFFFFF : 0) : ((d >>> 31) ? 0x7FFFFFFF : 0);
  const lowv = i0 ? dr : d, sh = s & 31;
  // rot = {riv(31), lowv(32)} >> sh ; rot[31:0]
  const rot = sh === 0 ? lowv : ((lowv >>> sh) | (riv << (32 - sh))) >>> 0;
  const revSel = !(i2 && i1) && i0;
  const rot_r = revSel ? rev32(rot) : rot;
  const rot_c = revSel ? (d >>> 31) : (d & 1);
  // logic / moves
  let log_r;
  if (i3) {
    const ls = i2 ? (((i1 ? zi : ci) ^ i0) << 1) : ((i1 << 1) | (1 ^ (i1 ^ i0)));
    log_r = ls === 0 ? (d & ~s) >>> 0 : ls === 1 ? (d & s) >>> 0 : ls === 2 ? (d | s) >>> 0 : (d ^ s) >>> 0;
  } else if (i2) {
    const m = i & 3;
    log_r = m === 0 ? ((d & 0xFFFFFE00) | (s & 0x1FF)) >>> 0
      : m === 1 ? ((d & 0xFFFC01FF) | ((s & 0x1FF) << 9)) >>> 0
      : m === 2 ? (((s & 0x1FF) << 23) | (d & 0x7FFFFF)) >>> 0
      : ((d & 0xFFFFFE00) | p) >>> 0;
  } else log_r = s;
  const log_c = parity(log_r);
  // add / sub
  const ads = (i >> 1 & 3) === 0 ? 0 : (i >> 1 & 3) === 1 ? (s >>> 31) : (i >> 1 & 3) === 2 ? ci : zi;
  const add_sub = (i >> 4) === 2 ? (ads ^ i0) : (i === 0b110010 || i === 0b110100 || i === 0b110110 || (i >> 2) === 0b1111) ? 0 : 1;
  const add_ci = (((i >> 3) === 0b110 && ((i & 7) === 1 || i1)) && ci) || (((i >> 3 & 3) === 3) && (i & 3) === 1) ? 1 : 0;
  const add_d = (i >> 3 & 3) === 1 ? 0 : d;
  const add_s = ((i & 31) === 0b11001 || (i >> 1 & 15) === 0b1101) ? 0xFFFFFFFF : add_sub ? (~s >>> 0) : s;
  const low = (add_d & 0x7FFFFFFF) + (add_s & 0x7FFFFFFF) + (add_ci ^ add_sub);
  const c30 = low >= 0x80000000 ? 1 : 0;
  const top = (add_d >>> 31) + (add_s >>> 31) + c30;
  const add_r = (((top & 1) << 31) | (low & 0x7FFFFFFF)) >>> 0;
  const add_co = top >> 1, add_cm = c30;
  const add_cs = add_co ^ (add_d >>> 31) ^ (add_s >>> 31);
  const add_c = i === 0b111000 ? add_co : (i >> 3) === 0b101 ? (s >>> 31) : (i5 && (i >> 2 & 3) === 1) ? (add_co ^ add_cm)
    : (i >> 1 & 15) === 0b1000 ? add_cs : (add_co ^ add_sub);
  o.wr = (i >> 2) === 0b0100 ? (i0 ^ (i1 ? (add_co ^ 1) : add_cs)) : i === 0b111000 ? add_co : 1;
  const r = i5 ? add_r : i4 ? log_r : i3 ? rot_r : (run || (p >> 4) !== 31) ? busq : 0;
  o.r = r;
  o.co = (i >> 3) === 0 ? busc : (i >> 3) === 1 ? rot_c : (i >> 3) === 3 ? log_c : add_c;
  o.zo = (r === 0 && (zi || !((i >> 3) === 0b110 && ((i & 7) === 1 || i1)))) ? 1 : 0;
}

const aoWired = C => Object.assign(Object.fromEntries(Object.entries(C.pins || {}).map(([k, p]) => [k, 'P' + p])), C.nodes || {}, C.lnodes || {});
// (v242-pre8) the add-on library, for an add-on's status and its log (src/addons.js)
let aoLib_ = null; const aoLib = () => aoLib_ || (aoLib_ = typeof VAddons !== 'undefined' ? VAddons : typeof require === 'function' ? require('./addons.js') : null);
// (v242) a logic pin on a breadboard node (src/p2sim.js has the account): what it drives and where it reads 1 and 0
const AO_VIO = 3.3, AO_ROUT = 25, AO_RUP = 10000, AO_VH = 1.85, AO_VL = 1.45;      // (v239-pre21: what make() is told of its pins, as P2.aoWired)
class P1Ctr {
  constructor() { this.ctr = 0; this.frq = 0; this.dly = 0; this.phs = 0; this.phs32 = 0; this.pll = 0; this.rises = 0;      // (rises: the tap's rising edges in the last half clock, silicon)
    this.lk = 0; this.lf = -1; this.lc = -9; this.le = 0; this.lz = 0; this.lr = 0; this.lhz = 0; }      // (silicon, the PLL's lock: locked, its target, the clock it last ran, phase error, integrator, the reference's phase, the clock rate)
  pllOut() { return Math.floor(this.pll / TWO28) >> (7 - (this.ctr >>> 23 & 7)) & 1; }
}

class P1Cog {
  constructor(id) {
    this.id = id;
    this.ptr = 0x3E00; this.m = 0; this.run = 0; this.p = 0; this.c = 0; this.z = 0; this.opAt = 0; this.opPrev = 0;
    this.ram = new Uint32Array(512); this.ramq = 0; this.ww = null;      // (ww, v263: a byte a register, 1 = its writes are told - onRam)
    this.outa = 0; this.dira = 0; this.ix = 0; this.sy = 0; this.s = 0; this.d = 0; this.cancel = 0; this.match = 0;
    this.a = new P1Ctr(); this.b = new P1Ctr();
    this.vid = 0; this.scl = 0; this.cnts = 0; this.cnt = 0; this.set = 0; this.pixels = 0; this.colors = 0;
    this.cap = 0; this.snc = 0; this.snc1 = 0; this.discrete = 0; this.phase = 0; this.baseband = 0; this.composite = 0; this.vclk = 0;
    this.pinOut = 0;
    this.profK = -9; this.profT = 0; this.profOp = -1;      // (the profiler's: the key the cog's clocks go to since profT; -9: none yet. profOp: the bytecode an interpreter cog is in)
  }
}

// the 24LC256 and the pins around the P1 (tests/p1rtl/board.h is the same in C++)
class P1Eeprom {
  constructor() {
    this.mem = new Uint8Array(32768); this.scl = 1; this.sda = 1; this.low = 0; this.mode = 0; this.bits = 0; this.sr = 0;
    this.addr = 0; this.rbit = 0; this.rbyte = 0; this.ack = 0; this.busyUntil = 0; this.busyClocks = 60000; this.wa = []; this.wd = [];
    this.log = []; this.rAt = 0; this.rN = 0; this.xfers = 0;      // (v269-pre3: the last transfers, for the EEPROM window - note())
  }
  // (v269-pre3; the audit's 21: "An EEPROM window on the Flash window's pattern") what was read and written, newest last: { clk, kind: 'read' | 'write',
  // addr, n, k }. A transfer that goes on where the one before it of its kind ended is the same row (a driver that reads a byte at a time; a program
  // written page by page): n grows, k counts the transfers. The last twelve rows are kept.
  note(clk, kind, addr, n) {
    if (!(n > 0)) return; this.xfers++; const L = this.log, p = L[L.length - 1];
    if (p && p.kind === kind && ((p.addr + p.n) & 0x7FFF) === addr && p.n + n <= 32768) { p.n += n; p.k++; p.clk = clk; return; }
    L.push({ clk, kind, addr, n, k: 1 }); if (L.length > 12) L.shift();
  }
  step(clk, s, d) {
    if (s && this.scl && this.sda && !d) { if (this.mode === 5 && this.rN) { this.note(clk, 'read', this.rAt, this.rN); this.rN = 0; } this.mode = clk < this.busyUntil ? 0 : 1; this.bits = 0; this.sr = 0; this.low = 0; this.wa = []; this.wd = []; }
    else if (s && this.scl && !this.sda && d) {
      if (this.mode === 4 && this.wa.length) { for (let k = 0; k < this.wa.length; k++) this.mem[this.wa[k]] = this.wd[k]; this.busyUntil = clk + this.busyClocks; this.note(clk, 'write', this.wa[0], this.wa.length); }
      else if (this.mode === 5 && this.rN) { this.note(clk, 'read', this.rAt, this.rN); this.rN = 0; }
      this.mode = 0; this.low = 0; this.wa = []; this.wd = [];
    } else if (s && !this.scl) {
      if (this.mode >= 1 && this.mode <= 4 && this.bits < 8) { this.sr = ((this.sr << 1) | d) & 255; this.bits++; }
      else if (this.mode === 5 && this.rbit === 8) this.ack = d ? 0 : 1;
    } else if (!s && this.scl) {
      if (this.mode >= 1 && this.mode <= 4) {
        if (this.bits === 8) {
          let ok = 1;
          if (this.mode === 1) ok = (this.sr & 0xFE) === 0xA0 ? 1 : 0;
          else if (this.mode === 2) this.addr = ((this.sr & 0x7F) << 8) | (this.addr & 255);
          else if (this.mode === 3) this.addr = (this.addr & 0x7F00) | this.sr;
          else if (this.mode === 4) { if (this.wa.length < 64) { this.wa.push(this.addr); this.wd.push(this.sr); } this.addr = (this.addr & 0x7FC0) | ((this.addr + 1) & 63); }
          if (!ok) { this.mode = 0; this.low = 0; this.scl = s; this.sda = d; return; }
          this.low = 1; this.bits = 9;
        } else if (this.bits === 9) {
          this.low = 0; this.bits = 0;
          if (this.mode === 1) { if (this.sr & 1) { this.mode = 5; this.rAt = this.addr; this.rN = 0; this.rbyte = this.mem[this.addr]; this.rbit = 0; this.low = (this.rbyte >> 7 & 1) ? 0 : 1; } else this.mode = 2; }
          else if (this.mode === 2) this.mode = 3; else if (this.mode === 3) this.mode = 4;
        }
      } else if (this.mode === 5) {
        this.rbit++;
        if (this.rbit < 8) this.low = (this.rbyte >> (7 - this.rbit) & 1) ? 0 : 1;
        else if (this.rbit === 8) { this.low = 0; this.rN++; }      // (a byte is counted when its eight bits are out: the booter acknowledges its last byte too, and the one after it is never clocked)
        else if (this.ack) { this.addr = (this.addr + 1) & 0x7FFF; this.rbyte = this.mem[this.addr]; this.rbit = 0; this.low = (this.rbyte >> 7 & 1) ? 0 : 1; }
        else { this.note(clk, 'read', this.rAt, this.rN); this.rN = 0; this.mode = 0; this.low = 0; }
      }
    }
    this.scl = s; this.sda = d;
  }
}

// (v255-pre4; RossH's debugger add-on) THE MODEL REACHES THE CHIP'S MEMORY: an add-on that declares  memory: { anywhere: true }  is given io.hub in edge /
// advance / act -  io.hub.read(addr, size, count)  (size 1, 2 or 4, little-endian; a long signed, as Spin has it; no count: one number, else a list) and
// io.hub.write(addr, size, value | [values])  - the memory as it is at the chip's clock now, between two of its instructions. No address is fenced off
// (the person is shown what the add-on reaches: "reads and writes any memory"); one outside the memory throws, which stops the add-on with the reason.
function aoHubIo(memOf, len) {
  const at = (what, addr, size, n) => { if (size !== 1 && size !== 2 && size !== 4) throw new Error('hub.' + what + ': size is 1, 2 or 4'); if (!(n >= 1 && n * size <= 65536)) throw new Error('hub.' + what + ': 1 to 65,536 bytes at a time');
    if (!(addr >= 0 && addr + n * size <= len) || addr !== Math.floor(addr)) throw new Error('hub.' + what + ': $' + (+addr).toString(16).toUpperCase() + (n * size > 1 ? '..+' + (n * size - 1) : '') + ' is outside the memory ($0..$' + (len - 1).toString(16).toUpperCase() + ')'); };
  return {
    length: len,
    read(addr, size, count) { size = size === undefined ? 1 : size; const n = count === undefined ? 1 : count; at('read', addr, size, n); const out = [], mem = memOf();
      for (let i = 0; i < n; i++) { let x = 0; for (let j = size - 1; j >= 0; j--) x = x * 256 + mem[addr + i * size + j]; out.push(size === 4 ? x | 0 : x); } return count === undefined ? out[0] : out; },
    write(addr, size, values) { const V = Array.isArray(values) ? values : [values], mem = memOf(); at('write', addr, size, V.length);
      V.forEach((v, i) => { v = Math.trunc(+v) || 0; for (let j = 0; j < size; j++) mem[addr + i * size + j] = (v >>> (8 * j)) & 255; }); return V.length; },
  };
}

class P1 {
  constructor() {
    this.clk = 0;                 // cog clock edges so far
    this.inpResn = 1;             // the RESn pin (held low by reset())
    this.nres = 0; this.cnt = 0; this.enaBus = 0; this.busSel = 0;
    // hub.v
    this.rc = 0; this.ec = 0; this.wc = 0; this.sc = 0; this.ac = 0; this.dc = 0;
    this.rd = 0; this.ed = 0; this.sd = 0; this.ad = 0; this.busq = 0; this.sysq = 0; this.sysc = 0;
    this.cogE = 1; this.lockE = 0; this.cogEna = 0; this.cfg = 0; this.lockState = 0; this.cfgClk = 0;
    this._rstOk = 0; this._idle = 0;      // (v247) the stopped cogs known to be in their reset state, and those step() has cleared the match of (step)
    // hub_mem.v
    this.ram = new Uint8Array(32768);
    this.rom = new Uint32Array(8192);       // $8000..$FFFF as longs (rom_low, then rom_high)
    this.ramq = 0; this.romLoq = 0; this.romHiq = 0; this.mem = 0;
    this.cogs = []; for (let k = 0; k < 8; k++) this.cogs.push(new P1Cog(k));
    // the board
    this.eeprom = new P1Eeprom(); this.rx = 0; this.ext = 0; this.aos = null; this.aoLo = 0;
    this.rxWave = null; this.rxWaveI = 0;
    this.wMask = 0; this.wBits = 0;            // (v242-pre10: pins on a BOARD's wires to other chips - what they read while this chip does not drive them: src/vboard.js)
    this.inMask = 0; this.inBits = 0;          // (pins on a breadboard - src/p1circuit.js: what they read, from their node)     // RX (P31) as [[clock, level], ...] (tests/p1rtl/hostwave.js)
    this.pinOut = 0; this.pinDir = 0;        // what the cogs drive (after the last half step)
    this.pinIn = 0;
    this.onPins = null;                      // (clk, out, dir) after an edge that changed them
    // (v250-pre17) FOR A TOOL THAT WATCHES WHAT EACH COG DOES (the P1 compiler lane's tools/spasm/judge.js, which had patched this file's
    // text to get them; Chip, 14 Dec 2026: "The hooks are ignored unless set, right? If that's the case, add them now."). Each is null
    // unless a tool sets it, and is asked for only where its event happens - a hub write, a write to a special register, a COGINIT - so a
    // run with none set does what it did. kc / kp: the cog whose hub access is in the hub's write stage now, and the one before it.
    this.onHub = null;                       // (cog, address, data, size bits) where a cog's write reaches the hub
    this.onRam = null;                       // (v263: (cog, register 0..$1FF, its value before, the value written) at an instruction's write to a cog register that is marked - g.ww)
    this.onReg = null;                       // (cog, register $1F0 + n, value) at a write to a special register
    this.onStart = null;                     // (the cog that asked, the cog started, the COGINIT's D) at a COGINIT
    this.kc = 0; this.kp = 0;
    this._lastOut = -1; this._lastDir = -1; this.sysqN = -1; this._launch = null; this.halfPins = false; this._sub = []; this._vq = []; this._vg = [];
    // (step(): the counters in a PLL mode; any pin driven by a counter or video; any video on; something changed)
    this._pllList = []; this._dyn = false; this._vidAny = false; this._outDirty = true; this._dynDirty = true;
    this._quietFor = 0; this.skipped = 0; this.instr = 0; this.watch = null; this.watchPasm = null; this.watchCogs = 0xFF; this.prof = null; this.profKey = null; this.profHit = 0; this.hit = 0; this.halt = 0; this.haltCfg = undefined;     // (run(): clocks in a row all waiting; clocks jumped over)
    this._alu = { r: 0, wr: 0, co: 0, zo: 0 };
    // the chip where it is not the RTL (see the top of this file); clkHz: the system clock now, for the PLL's ceiling
    this.silicon = true; this.clkHz = 80e6; this.cfgW = [];
  }
  // a counter's PLL a half clock on by frq (the RTL's accumulator; silicon: the oscillator's phase - held to the
  // ceiling, and the tap's rising edges passed are counted for the video generator)
  _pllAdv(t, frq) {
    if (!this.silicon) { t.pll = (t.pll + frq) % TWO36; return; }
    // (v226) SWITCHED ON, THE OSCILLATOR AND ITS DIVIDERS START FROM THE NCO'S PHASE - not from wherever this counter's
    // PLL was left by the cog that had it before. Measured on a P8X32A (a QuickStart, 28 Nov 2026, tests/p1/pllsync.spin
    // and pllsync2.spin): two cogs that start their PLLAs on the same clock are in step every time - 60 of 60 starts,
    // at 114.5 and 141.9 MHz, undivided and divided by 2, 4 and 8, each after the cogs had been stopped at different
    // moments - their pins differing for 0.5 ns an edge, where one VCO clock is 8.7. Here the second start of that
    // test came up 0.27 VCO clocks apart: the phase left over from the first.
    if (this.silicon && this.clk - t.lc > 1) t.pll = (2 * t.phs) % TWO36;
    const max = PLL_MAX / this.clkHz * TWO28, f = frq > max ? max : frq, h = TWO28 * (1 << (7 - (t.ctr >>> 23 & 7))), p = t.pll;
    // in lock, with the same target, having run in the last clock: the oscillator is 16 x the NCO exactly. Otherwise
    // the loop moves it this half clock (v), and when it is in step again puts its phase on the reference's (snap)
    let v = f, snap = -1;
    if (t.lk !== 1 || f !== t.lf || this.clk - t.lc > 1 || this.clkHz !== t.lhz) { v = this._pllLoop(t, f, max); if (t.lk === 1) snap = t.lr; }
    t.lc = this.clk;
    t.hp = p; t.hf = v;      // (for _vidRec: this half clock's advance)
    t.rises = Math.floor((p + v + h) / (2 * h)) - Math.floor((p + h) / (2 * h));
    t.pll = snap >= 0 ? snap : (p + v) % TWO36;
    // (for _subEdges: where the phase was before this clock's first advance, and each advance's size)
    if (this.onPins) { if (!t.qn) { t.q0 = p; t.qf1 = v; t.qf2 = 0; this._sub.push(t); } else t.qf2 = v; t.qn = (t.qn | 0) + 1; }
  }
  // The PLL out of lock (v219: see PLL_FN above): one half clock of the loop. Returns the oscillator's advance.
  // le: the phase error, reference less oscillator, in accumulator units (a reference cycle is 2^33 of them);
  // lz: the integrator, as an advance a half clock; lr: the reference's own phase, kept exactly, for the moment the
  // loop is in step again - then the oscillator's phase is put on it (a whole number of reference cycles off at most,
  // as a real divider may be) and everything is exact integers as before.
  _pllLoop(t, f, max) {
    const hz = this.clkHz, w = Math.PI * PLL_FN / hz;                    // (2 pi fn, a half clock)
    if (this.clk - t.lc > 1) { t.lz = PLL_F0 / hz * TWO28; if (t.lz > max) t.lz = max; t.le = PLL_E0 * TWO33; t.lr = t.pll; }      // switched on: the oscillator from its own low rate
    else if (t.lk === 1) { t.lz = t.lf; t.le = 0; t.lr = t.pll; }       // was in lock: a new target (or a new clock rate)
    t.lk = 0; t.lf = f; t.lhz = hz;
    let v = t.lz + 2 * PLL_ZETA * w * t.le; if (v < 0) v = 0; else if (v > max) v = max;
    t.le += f - v; t.lr = (t.lr + f) % TWO36;
    const E = t.le / TWO33; if (E > PLL_SAT + 0.5) t.le -= TWO33; else if (E < -(PLL_SAT + 0.5)) t.le += TWO33;
    t.lz += w * w * t.le;
    if (Math.abs(t.le) < 2e-3 * TWO33 && Math.abs(t.lz - f) < 2e-5 * f + 1) {      // in step: the last of the error is given up
      const wm = (t.pll + f) % TWO36, k = Math.round((t.lr - wm) / TWO33), q = t.lr - k * TWO33;      // (the reference's phase, the whole cycles slipped taken off: next to where the oscillator is)
      t.lk = 1; t.lr = q < 0 ? q + TWO36 : q >= TWO36 ? q - TWO36 : q;
      return f + (q - wm);
    }
    return v;
  }
  // A PIN DRIVEN FROM A COUNTER'S PLL (CTR modes %00010 / %00011), silicon: the pins are otherwise reported once a
  // clock, which shows a PLL output above the clock's own rate as something slower (two of its edges in a clock:
  // none seen). So where the tap's output changed twice or more in this clock, each change is reported at its own
  // time inside the clock (the phase crosses a multiple of the tap's half period: linear in each half clock), the
  // other pins as they stand. Called before the clock's own report, which then finds the last of them already told.
  _subEdges() {
    const S = this._sub; let ev = null;
    for (let i = 0; i < S.length; i++) {
      const t = S[i], n = t.qn; t.qn = 0;
      const pick = t.ctr >>> 26 & 15; if ((pick !== 2 && pick !== 3) || (t.ctr >>> 30 & 1)) continue;
      const h = TWO28 * (1 << (7 - (t.ctr >>> 23 & 7))), p0 = t.q0, a = p0 + t.qf1, b = a + t.qf2, k0 = Math.floor(p0 / h), k2 = Math.floor(b / h);
      if (k2 - k0 < 2) continue;
      for (let m = k0 + 1; m <= k2; m++) { const ph = m * h, fr = n < 2 ? 0.5 + (ph - p0) / t.qf1 * 0.5 : ph <= a ? (ph - p0) / t.qf1 * 0.5 : 0.5 + (ph - a) / t.qf2 * 0.5; (ev || (ev = [])).push([fr, t, ph]); }
    }
    S.length = 0;
    // THE VIDEO GENERATOR'S PINS the same way: its registers move on PLLA's rising edges (_vclk), any number of them
    // in a clock, and the pins showed only the clock's last. Each edge is reported at its own time (_vidRec noted
    // the times and what the output registers became); the registers are put back as the clock left them.
    const Q = this._vq, G = this._vg;
    if (Q.length) { ev = ev ? ev.concat(Q) : Q.slice(); Q.length = 0; }
    if (!ev) { G.length = 0; return; }
    ev.sort((x, y) => x[0] - y[0]);
    const who = [], end = [], vend = [];
    for (const e of ev) if (e.length === 3 && !who.includes(e[1])) { who.push(e[1]); end.push(e[1].pll); e[1].pll = e[1].q0 % TWO36; }
    for (const x of G) { const g = x[0]; vend.push(g.discrete, g.baseband, g.composite); g.discrete = x[1]; g.baseband = x[2]; g.composite = x[3]; }
    for (const e of ev) {
      if (e.length === 3) e[1].pll = e[2] % TWO36; else { const g = e[1]; g.discrete = e[2]; g.baseband = e[3]; g.composite = e[4]; }
      this.outputs(); this._report(this.clk - 2 + e[0]);
    }
    for (let i = 0; i < who.length; i++) who[i].pll = end[i];
    for (let i = 0; i < G.length; i++) { const g = G[i][0]; g.discrete = vend[i * 3]; g.baseband = vend[i * 3 + 1]; g.composite = vend[i * 3 + 2]; }
    G.length = 0;
  }
  // the times, as fractions of this clock, of the n video clock edges cog g is about to take in this half of it
  // (half 0: the advance at the clock's edge, half 1: the one half way), and the output registers as they stand
  // before the clock's first. PLLA's tap rises where its phase passes an odd multiple of the tap's half period.
  _vidRec(g, n, half) {
    const G = this._vg; let k = 0; while (k < G.length && G[k][0] !== g) k++;
    if (k === G.length) G.push([g, g.discrete, g.baseband, g.composite]);
    const t = g.a, h = TWO28 * (1 << (7 - (t.ctr >>> 23 & 7))), p = t.hp, f = t.hf, m0 = Math.floor((p + h) / (2 * h)), fr = [];
    const ok = f > 0 && Math.floor((p + f + h) / (2 * h)) - m0 === n;
    for (let i = 1; i <= n; i++) fr.push(half * 0.5 + (ok ? ((m0 + i) * 2 * h - h - p) / f * 0.5 : 0.5));
    return fr;
  }
  // the ROM from a 32 KB image of $8000..$FFFF (little-endian longs, as hub reads see them)
  setRom(bytes) { const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); for (let k = 0; k < 8192; k++) this.rom[k] = dv.getUint32(k * 4, true); }
  // start as the booter's launch leaves the chip, without running the booter: before edge 2 (the first with the
  // chip out of reset), hub RAM holds the image (a 32 KB EEPROM image, or a .binary - the rest zeros), cog 0's
  // pointer is the interpreter's (PAR $0004, code $F004) and the clock mode the image's. (tests/p1rtl: launch 1)
  launch(image) { this._launch = image; }
  _doLaunch() {
    const img = this._launch; this._launch = null;
    this.ram.fill(0); this.ram.set(img.subarray(0, 32768));
    this.cogs[0].ptr = 0x7C01; this.cfg = img[4]; this.cfgClk = this.clk;
    this._outDirty = true; this._dynDirty = true;
  }
  // ── ADD-ONS (v239-pre14; src/addons.js): the parts an AI writes on the person's request, on the P1's pins as the
  // Virtual P2 has them. Chip, 6 Dec 2026: "The P1 needs devices, just like the P2 does."; of the order: "Let's add the P1
  // logic layer, then the nodes." THE SAME ADD-ON TEXT RUNS ON BOTH CHIPS - its functions and their rules are the
  // recipe's (docs/ADDON-RECIPE.md): edge(state, t, pin, level, more) when one of its input pins changes (pins that
  // change at one clock one after the other, more true on all but the last), advance(state, t) at the time its wake()
  // gave and before it is looked at, act for a click in its window; what it answers is what it drives. An input sees
  // what the P1 drives (OUT and DIR, a counter's or the video generator's output with them), else its idle level. Here
  // the chip runs clock by clock, so an add-on is asked at the very clock a pin changes; a run of waiting cogs that
  // jumps clocks (run()) stops short of an add-on's wake. Its outputs reach INA with the other things on the board
  // (aoHi / aoLo / aoUp below). NOT YET (as on the P2): what another add-on or the breadboard drives; volts.
  setAddons(list, secOf) {
    this.aos = null; this.aoAll = []; this.aoBad = []; this.aoUp = 0; this.aoHi = 0; this.aoLo = 0; this.aoMask = 0; this.aoD = 0; this.aoDir = 0; this.aoWakeClk = Infinity;
    if (secOf) this.secOf = secOf; else if (!this.secOf) this.secOf = clk => clk / (this.clkHz || 80e6);
    const VA = typeof VAddons !== 'undefined' ? VAddons : typeof require === 'function' ? require('./addons.js') : null;
    for (const a of list || []) {
      if (!a) continue;
      let def = a.def;
      if (!def && a.text != null) { const c = VA ? VA.compile(a.text) : { error: 'this simulator cannot read add-ons' }; if (c.error) { this.aoBad.push({ name: a.name || a.type || 'add-on', type: a.type, error: c.error }); continue; } def = c.def; }
      if (!def || typeof def.make !== 'function') continue;
      const C = VA && VA.connect ? VA.connect(def, a) : { pins: a.pins || {}, nodes: {}, settings: a.settings || {}, errors: [] };      // (which keys are its pins, which its nodes, which settings)
      const sets = VA ? VA.settingsOf(def, C.settings) : { ...C.settings };
      let st; try { st = def.make({ ...sets }, aoWired(C)); if (!st || typeof st !== 'object') throw new Error('make(settings) did not answer a state'); }
      catch (e) { this.aoBad.push({ name: a.name || a.type || 'add-on', type: a.type, error: 'make(settings) threw: ' + (e && e.message || e) }); continue; }
      const d = { ao: def, st, name: a.name || (def.about && def.about.name) || 'add-on', type: a.type || (def.about && def.about.name) || '', sets, pinOf: {}, nameOf: {}, watch: [], wmask: 0, omask: 0, od: 0, idle: 0, lv: 0, hi: 0, lo: 0, calls: 0, err: null, warn: '', wake: Infinity, wakeClk: Infinity, doing: '', nodes: {}, nodeN: 0, ix: this.aoAll.length };
      const given = {}, W = C.errors.slice(); for (const k in C.pins) given[k.toLowerCase()] = C.pins[k];
      for (const q of def.pins || []) {
        if (q.node) { const net = C.nodes[q.name]; if (net) { d.nodes[q.name] = { net, g: 0, v: 0 }; d.nodeN++; } continue; }      // (v239-pre15: a pin that carries volts, on a breadboard node)
        { const net = C.lnodes && C.lnodes[q.name];     // (v242) a logic pin on a node: one of its nodes, with what it is as a logic pin
          if (net) { const up = !!((q.idle && q.dir !== 'out') || q.pull === 'up');
            d.nodes[q.name] = { net, g: up ? 1 / AO_RUP : 0, v: up ? AO_VIO : 0, logic: 1, in: q.dir !== 'out' ? 1 : 0, out: q.dir !== 'in' ? 1 : 0, od: q.drive === 'open-drain' ? 1 : 0, up: up ? 1 : 0, lev: q.idle ? 1 : 0 };
            d.nodeN++; if (q.dir !== 'out') d.lin = (d.lin || 0) + 1; continue; } }
        const pn = given[q.name.toLowerCase()]; if (pn === undefined) continue;
        if (!(pn >= 0 && pn < 32)) { W.push(q.name + '=P' + pn + ': a P1 has P0..P31'); continue; }
        const b = (1 << pn) >>> 0;
        // (v255-pre8; ctwardell: "{ addon probe F=P0 G=P0 }, only F gets edges, and there's no warning") two of its INPUTS may be on one chip pin:
        // each is told the pin's changes as its own kind of input sees them (d.share[pn]); anything else on a pin already taken is said
        if (d.nameOf[pn]) { const first = (def.pins || []).find(x => x.name === d.nameOf[pn]);
          if (q.dir !== 'in' || !first || first.dir !== 'in') { W.push(q.name + '=P' + pn + ': P' + pn + ' is ' + d.nameOf[pn] + '\'s already (only two inputs can share a chip pin)'); continue; }
          const kind = x => ({ name: x.name, flt: !!x.float, last: x.float ? null : x.idle ? 1 : 0 });
          const S = d.share || (d.share = {}); (S[pn] || (S[pn] = [kind(first)])).push(kind(q)); d.pinOf[q.name] = pn;
          if (q.float) d.fmask = ((d.fmask || 0) | b) >>> 0; if (q.idle) { d.idle = (d.idle | b) >>> 0; this.aoUp = (this.aoUp | b) >>> 0; }
          continue; }
        d.nameOf[pn] = q.name; d.pinOf[q.name] = pn;
        if (q.idle) d.idle = (d.idle | b) >>> 0;
        if (q.float && q.dir === 'in') d.fmask = ((d.fmask || 0) | b) >>> 0;      // (v254: an input that is told when the pin floats - null to its edge)
        if (q.dir !== 'out') { d.watch.push(pn); d.wmask = (d.wmask | b) >>> 0; }
        if (q.dir !== 'in') { d.omask = (d.omask | b) >>> 0; if (q.drive === 'open-drain') d.od = (d.od | b) >>> 0; }
        if ((q.idle && q.dir !== 'out') || q.pull === 'up') this.aoUp = (this.aoUp | b) >>> 0;      // (its pull-up: an input that idles high, an output it only pulls low)
      }
      d.lv = (d.idle & d.wmask) >>> 0; d.fl = (d.fmask || 0) >>> 0;      // (at the start nothing is driven: its float: true inputs float)
      { const un = (def.pins || []).filter(q => !q.node && !q.optional && d.pinOf[q.name] === undefined && !d.nodes[q.name]).map(q => q.name), nn = (def.pins || []).filter(q => q.node && !q.optional && !d.nodes[q.name]).map(q => q.name);
        if (un.length) W.push('not on any chip pin or node: ' + un.join(', '));
        if (nn.length) W.push('not on any node: ' + nn.join(', '));
        if (W.length) d.warn = W.join('; '); }
      { const AL = aoLib(); if (AL && AL.statusStart) AL.statusStart(d); }      // (v242-pre8: its status, from the start)
      this.aoAll.push(d); this.aoMask = (this.aoMask | d.wmask) >>> 0;
    }
    this.aoD = -1; this.aoDir = -1;                  // (the first clock looks at every add-on once)
    for (const d of this.aoAll) this._aoWake(d, this.secOf(this.clk));
    this.aos = this.aoAll.length ? this.aoAll : null;      // (the step's test: any add-on at all)
  }
  _aoFail(d, during, e) { d.err = { during, message: String(e && e.message || e), at: this.secOf(this.clk) }; d.hi = 0; d.lo = 0; d.wake = Infinity; d.wakeAt = Infinity; d.wakeClk = Infinity; for (const nm in d.nodes) this._aoNode(d, nm, null, 0); this._aoDrive(); }
  // (v239-pre15) ITS NODES - the pins that carry volts, on the breadboard's nodes (the solver is the thread's:
  // src/p1circuit.js; it gives aoNodeSet and aoNodeGet). What it answers for one - { pin, volts, ohms } - is that
  // voltage behind that resistance to ground from this clock on (volts null: it lets go); when it is called it is
  // given io.NAME = { volts, amps } as the circuit stands at this clock, read only if it looks.
  _aoNode(d, name, volts, ohms) {
    const N = d.nodes[name]; if (!N) return;
    const off = volts === null || volts === undefined || !(+volts === +volts), g = off ? 0 : 1 / Math.max(1e-3, +ohms || 0), v = off ? 0 : Math.max(-400, Math.min(400, +volts));
    if (N.g === g && N.v === v) return;
    N.g = g; N.v = v; if (this.aoNodeSet) this.aoNodeSet(d.ix, name, g, v);
  }
  _aoIo(d) {
    const hub = d.ao && d.ao.memory && d.ao.memory.anywhere === true ? (d.hubIo || (d.hubIo = aoHubIo(() => this.ram, 0x8000))) : null;      // (v255-pre4: the model reaches the RAM - the Virtual P2's aoHubIo, word for word)
    if (!d.nodeN) return hub ? { hub } : undefined;
    const io = {}, self = this; let got = null; if (hub) Object.defineProperty(io, 'hub', { value: hub });
    const read = () => { if (got) return got; got = {}; for (const nm in d.nodes) { const N = d.nodes[nm], volts = self.aoNodeGet ? self.aoNodeGet(d.ix, nm) : 0; got[nm] = { volts, amps: N.g * (N.v - volts) }; } return got; };
    for (const nm in d.nodes) Object.defineProperty(io, nm, { enumerable: true, get: () => read()[nm] });
    return io;
  }
  _aoDrive() { let hi = 0, lo = 0, w = Infinity; for (const d of this.aoAll) { hi |= d.hi; lo |= d.lo; if (d.wakeClk < w) w = d.wakeClk; } this.aoHi = hi >>> 0; this.aoLo = lo >>> 0; this.aoWakeClk = w; }
  // what a call answered: [{ pin, level: 0 | 1 | null }] - an open-drain pin only ever pulls low
  _aoApply(d, outs) {
    if (d.slog) aoLib().track(d, this.secOf(this.clk), outs);      // (v242-pre8: its status read, what changed and its notes logged with the time - src/addons.js)
    if (!outs || !outs.length) return;
    for (const o of outs) {
      if (d.nodeN && d.nodes[o.pin]) { const N = d.nodes[o.pin];
        if (!N.logic) this._aoNode(d, o.pin, o.volts, o.ohms);
        else if (N.out) { const lv = o.level === null || o.level === undefined ? -1 : o.level ? 1 : 0;      // (v242: a logic pin on a node)
          if (lv === 0) this._aoNode(d, o.pin, 0, AO_ROUT); else if (lv === 1 && !N.od) this._aoNode(d, o.pin, AO_VIO, AO_ROUT); else if (N.up) this._aoNode(d, o.pin, AO_VIO, AO_RUP); else this._aoNode(d, o.pin, null, 0); }
        continue; }
      const pn = d.pinOf[o.pin]; if (pn === undefined) continue; const b = (1 << pn) >>> 0; if (!(d.omask & b)) continue;
      const lv = o.level === null || o.level === undefined ? -1 : o.level ? 1 : 0;
      d.lo = lv === 0 ? (d.lo | b) >>> 0 : (d.lo & ~b) >>> 0;
      d.hi = lv === 1 && !(d.od & b) ? (d.hi | b) >>> 0 : (d.hi & ~b) >>> 0;
    }
  }
  // (v242-pre6) the bench writes a long of a cog's RAM (the Memory window). $1F0..$1FF: the RAM under the register is written as
  // the cog's own write does, and the register itself where that is only a value - OUTA, DIRA, FRQA / FRQB, PHSA / PHSB. The
  // others (the counters' modes, the video pair, the read-only four) are left: false.
  pokeCog(k, r, v) {
    this._rstOk = 0; this._idle = 0;
    const g = this.cogs[k]; if (!g || !(r >= 0 && r <= 0x1FF)) return false; v >>>= 0;
    if (r >= 0x1F0) { const ta = g.a, tb = g.b;
      switch (r & 15) {
        case 0x4: g.outa = v; g.outaN = v; break;
        case 0x6: g.dira = v; g.diraN = v; this._dynDirty = true; break;
        case 0xA: ta.frq = v; break;
        case 0xB: tb.frq = v; break;
        case 0xC: ta.phs = v; ta.phs32 = 0; break;
        case 0xD: tb.phs = v; tb.phs32 = 0; break;
        default: return false; }
      this._outDirty = true; }
    g.ram[r] = v; return true;
  }
  // (v242) THE LOGIC PINS ON NODES LOOK AT THE CIRCUIT (the thread calls this after each solve, with a way to read a
  // node's volts): a node above AO_VH is 1, below AO_VL is 0, between them what it was; a change is an edge, given to
  // the add-on at this clock. -> whether any add-on was called (what it answered may have moved the circuit: the
  // thread solves and looks again)
  aoLogicScan(volts) {
    if (!this.aoAll || this.aoScanning) return false;
    let any = false; this.aoScanning = true;
    try {
      for (const d of this.aoAll) {
        if (d.err || !d.lin) continue;
        const ch = []; for (const nm in d.nodes) { const N = d.nodes[nm]; if (!N.logic || !N.in) continue; const v = volts(d.ix, nm), lv = v > AO_VH ? 1 : v < AO_VL ? 0 : N.lev; if (lv !== N.lev) { N.lev = lv; ch.push([nm, lv]); } }
        if (!ch.length) continue;
        const t = this.secOf(this.clk); any = true;
        try { ch.forEach(([nm, lv], k) => { d.calls++; d.doing = 'edge'; this._aoApply(d, d.ao.edge(d.st, t, nm, lv, k + 1 < ch.length, this._aoIo(d))); }); this._aoWake(d, t); }
        catch (e) { this._aoFail(d, d.doing || 'edge', e); }
      }
    } finally { this.aoScanning = false; }
    if (any) this._aoDrive();
    return any;
  }
  // its next wake as a clock (the clock rate now; looked at again when it comes)
  // (v255-pre4; RossH, 17 Dec 2026: a wake() time already passed had advance called with the past times, all at one clock - "a byte that should
  // take ~87 us goes out in an instant") A SCHEDULE BEGUN IN THE PAST KEEPS ITS SPACING. born: this is the look after an act(), an edge() or a
  // catch-up advance at t - a wake-up that is new there and already behind t is served now, and what follows it in the add-on's own times is
  // served the same d.lag seconds on. advance is told the add-on's own time, as ever. The shift ends with the schedule (wake() null), or when a
  // wake-up is not behind the last one's real time any more. (The Virtual P2's aoRun1 does the same.)
  _aoWake(d, t, born) {
    let w = null; if (d.ao.wake && !d.err) { d.doing = 'wake'; w = d.ao.wake(d.st); }
    if (w === null || w === undefined || !(w === w)) { d.wake = Infinity; d.wakeAt = Infinity; d.wakeClk = Infinity; d.lag = 0; return; }
    const hz = 65536 / (this.secOf(this.clk + 65536) - this.secOf(this.clk));
    if (d.lag && w >= d.lagAt) d.lag = 0;
    if (born && w !== d.wake && w + (d.lag || 0) < t) { d.lag = t - w; d.lagAt = t; }
    const at = d.lag ? Math.max(w + d.lag, d.lagAt) : w;
    d.wake = w; d.wakeAt = at; d.wakeClk = at <= t ? this.clk + 1 : this.clk + Math.max(1, Math.ceil((at - t) * hz));
  }
  _addons(out, dir) {
    if (this.clk >= this.aoWakeClk) {                // (an add-on's own time has come)
      const t = this.secOf(this.clk);
      for (const d of this.aoAll) if (!d.err && d.wakeClk <= this.clk) {
        try { for (let g = 0; g < 1000 && d.wakeAt <= t; g++) { const w = d.wake; if (d.lag) d.lagAt = d.wakeAt; d.calls++; d.doing = 'advance'; this._aoApply(d, d.ao.advance ? d.ao.advance(d.st, w, this._aoIo(d)) : null); this._aoWake(d, t); if (d.wake === w) { d.wake = Infinity; d.wakeAt = Infinity; d.wakeClk = Infinity; break; } }
          if (d.wake !== Infinity && d.wakeClk <= this.clk) this._aoWake(d, t); }
        catch (e) { this._aoFail(d, d.doing || 'a call', e); }
      }
      this._aoDrive();
    }
    const D = (out & dir & this.aoMask) >>> 0, R = (dir & this.aoMask) >>> 0;
    if (D === this.aoD && R === this.aoDir) return;
    this.aoD = D; this.aoDir = R;
    let t = -1, any = false;
    for (const d of this.aoAll) {
      if (d.err || !d.wmask) continue;
      const seen = ((D | (~dir & d.idle)) & d.wmask) >>> 0, fl = (~dir & (d.fmask || 0)) >>> 0, ch = ((seen ^ d.lv) | (fl ^ (d.fl || 0))) >>> 0; if (!ch) continue;
      if (t < 0) t = this.secOf(this.clk);
      let last = -1; for (const pn of d.watch) if (ch >>> pn & 1) last = pn;
      try { for (const pn of d.watch) if (ch >>> pn & 1) {
          if (d.share && d.share[pn]) {      // (two inputs on this chip pin: each told what it sees, those that changed)
            const X = d.share[pn].map(x => [x, x.flt && (fl >>> pn & 1) ? null : seen >>> pn & 1]).filter(e => e[1] !== e[0].last);
            X.forEach((e, k) => { e[0].last = e[1]; d.calls++; d.doing = 'edge'; this._aoApply(d, d.ao.edge(d.st, t, e[0].name, e[1], pn !== last || k + 1 < X.length, this._aoIo(d))); }); continue; }
          d.calls++; d.doing = 'edge'; this._aoApply(d, d.ao.edge(d.st, t, d.nameOf[pn], (fl >>> pn & 1) ? null : seen >>> pn & 1, pn !== last, this._aoIo(d))); }
        d.lv = seen; d.fl = fl; this._aoWake(d, t, true); }
      catch (e) { d.lv = seen; d.fl = fl; this._aoFail(d, d.doing || 'edge', e); }
      any = true;
    }
    if (any) this._aoDrive();
  }
  // the add-ons as their windows and an AI see them (the Virtual P2's addonsNow, shape for shape)
  addonsNow() {
    const t = this.secOf(this.clk);
    const safe = (d, k) => { const A = d.ao; if (!A[k]) return k === 'signals' ? [] : null; try { const v = A[k](d.st); return k === 'signals' ? (Array.isArray(v) ? v : []) : v; } catch (e) { if (!d.err) d.err = { during: k, message: String(e && e.message || e), at: t }; return k === 'signals' ? [] : null; } };
    const L = (this.aoAll || []).map(d => { const A = d.ao;
      if (!d.err && A.advance) { try { d.doing = 'advance'; this._aoApply(d, A.advance(d.st, t - (d.lag || 0), this._aoIo(d))); this._aoWake(d, t, true); } catch (e) { this._aoFail(d, 'advance', e); } }
      const drives = {}; for (const n in d.pinOf) { const b = (1 << d.pinOf[n]) >>> 0; if (d.omask & b) drives[n] = (d.lo & b) ? 0 : (d.hi & b) ? 1 : null; }
      let nodes; if (d.nodeN) { nodes = {}; const io = this._aoIo(d); for (const nm in d.nodes) { const N = d.nodes[nm], x = io[nm]; nodes[nm] = { node: N.net, volts: x.volts, amps: x.amps, puts: N.g ? { volts: N.v, ohms: 1 / N.g } : null }; } }
      return { name: d.name, type: d.type, about: A.about || null, pins: { ...d.pinOf }, nodes, drives, settings: d.sets || {}, view: safe(d, 'view'), signals: safe(d, 'signals'), calls: d.calls,
        actions: (A.actions || []).map(a => ({ name: a.name, args: a.args, says: a.says })), window: !!A.window, warning: d.warn || undefined, error: d.err || undefined, ...(d.slog ? aoLib().statusFace(d) : {}) }; });
    if (this.aoAll && this.aoAll.length) this._aoDrive();
    return [...L, ...(this.aoBad || []).map(b => ({ name: b.name, type: b.type || '', pins: {}, view: null, signals: [], calls: 0, actions: [], error: { during: 'reading it', message: b.error } }))];
  }
  // (v242-pre8) an add-on's status and its log, for an AI's questions (the Virtual P2's addonStatus, shape for shape)
  addonStatus(name, q) {
    const L = this.aoAll || [], d = L.find(x => x.name === name) || L.find(x => x.name.toLowerCase() === String(name).toLowerCase());
    if (!d) return { error: 'no add-on on the board is called ' + name + (L.length ? ' (there: ' + L.map(x => x.name).join(', ') + ')' : '') };
    this.addonsNow(); const AL = aoLib(), now = this.secOf(this.clk); q = q || {};
    if (!d.slog) return { error: name + ' keeps no status' };
    const H = AL.history(d, q.from, q.to, q.max);
    return { name: d.name, addon: d.type || '', seconds: now, at: q.at === undefined || q.at === null ? now : q.at, status: AL.hasStatus(d.ao) ? AL.statusAt(d, q.at === undefined || q.at === null ? null : q.at) : null, declared: AL.statusDecl(d.ao),
      noStatus: AL.hasStatus(d.ao) ? undefined : 'this add-on declares no status (it was written before v242): only its view and its notes', history: H.entries, more: H.more, changes: H.changes, notes: H.notes, notKept: H.notKept,
      tooOld: H.keptFrom !== undefined && q.at !== undefined && q.at !== null && q.at < H.keptFrom ? 'the log no longer reaches back to ' + q.at + ' s (its ' + H.notKept + ' oldest entries are gone; it starts at ' + H.keptFrom + ' s): this status is as it was at ' + H.keptFrom + ' s' : undefined };
  }
  addonAct(name, action, args) {
    const L = this.aoAll || [], d = L.find(x => x.name === name) || L.find(x => x.name.toLowerCase() === String(name).toLowerCase());
    if (!d) return { error: 'no add-on on the board is called ' + name + (L.length ? ' (there: ' + L.map(x => x.name).join(', ') + ')' : '') };
    if (d.err) return { error: name + ' stopped: its ' + d.err.during + ' threw: ' + d.err.message };
    if (!d.ao.act) return { error: name + ' has no actions' };
    const t = this.secOf(this.clk); let r;
    try { if (d.ao.advance) { d.doing = 'advance'; this._aoApply(d, d.ao.advance(d.st, t - (d.lag || 0), this._aoIo(d))); } d.doing = 'act'; r = d.ao.act(d.st, action, args || {}, this._aoIo(d), t); this._aoApply(d, r && r.drive); this._aoWake(d, t, true); this._aoDrive(); }
    catch (e) { this._aoFail(d, 'act("' + action + '")', e); return { error: name + ': act threw: ' + d.err.message }; }
    if (r && typeof r === 'object' && 'drive' in r) { r = { ...r }; delete r.drive; }
    return r === undefined || r === null ? { done: action } : r;
  }
  setEeprom(bytes) { this.eeprom.mem.fill(0); this.eeprom.mem.set(bytes.subarray(0, 32768)); }

  // the pins as the next edge samples them
  board() {
    const out = this.pinOut, dir = this.pinDir, e = this.eeprom;
    if (this.rxWave) while (this.rxWaveI < this.rxWave.length && this.rxWave[this.rxWaveI][0] <= this.clk) this.rx = this.rxWave[this.rxWaveI++][1];
    const scl = (dir >>> 28 & 1) ? (out >>> 28 & 1) : 1;
    const sda = ((dir >>> 29 & 1) ? (out >>> 29 & 1) : 1) && !e.low && !(this.aoLo & 0x20000000) ? 1 : 0;      // (an add-on on the EEPROM's bus pulling SDA low: the EEPROM sees it, as it saw the built-in sensor)
    e.step(this.clk, scl, sda);
    if (this.aos) this._addons(out, dir);
    let ext = this.ext & 0x0FFFFFFF;
    ext |= 1 << 28; if (!e.low) ext |= 1 << 29; if (this.rx) ext |= 1 << 30 << 1;
    if (this.aos) ext = (ext | this.aoUp | this.aoHi) & ~this.aoLo;
    ext >>>= 0;
    this.pinIn = ((out & dir) | (ext & ~dir)) >>> 0;
    if (this.inMask) { const m = this.inMask & ~dir; this.pinIn = ((this.pinIn & ~m) | (this.inBits & m)) >>> 0; }
    if (this.wMask) { const m = this.wMask & ~dir; this.pinIn = ((this.pinIn & ~m) | (this.wBits & m)) >>> 0; }      // (v242-pre10: a board's wire - the other chips on it, or its pull)      // (a pin it drives reads what it drives)
  }

  // the outputs of every cog (cog.v pin_out) from the present registers
  outputs() {
    let out = 0, dir = 0;
    const plls = this._plls();
    for (const g of this.cogs) {
      if (!g.dira) { g.pinOut = 0; continue; }
      const o = ((g.outa | this._ctrOut(g.a) | this._ctrOut(g.b) | this._vidOut(g, plls)) & g.dira) >>> 0;
      g.pinOut = o; out |= o; dir |= g.dira;
    }
    this.pinOut = out >>> 0; this.pinDir = dir >>> 0;
  }
  // (v242-pre25, the Executor: Chip - "Let's add those things to the P1 executor") what the ALU makes of cog k's
  // instruction with the S and D it holds - the result, whether it is written to D, and C and Z where the instruction
  // sets them (null where not). Right once S and D are read (the wait and write clocks); a hub instruction's result
  // is the hub's answer, there only in its write clock. Nothing is changed.
  aluPeek(k) { const g = this.cogs[k], i = (g.run ? g.ix : ((0x221 << 18) | (g.p << 9))) >>> 0, A = { r: 0, wr: 0, co: 0, zo: 0 };
    alu(A, i >>> 26, g.s, g.d, g.p, g.run, g.c, g.z, this.busq, this.sysc);
    return { r: A.r >>> 0, wr: (i >>> 23 & 1) && A.wr ? 1 : 0, c: i >>> 24 & 1 ? A.co & 1 : null, z: i >>> 25 & 1 ? A.zo & 1 : null }; }
  _plls() { let v = 0; for (let k = 0; k < 8; k++) v |= this.cogs[k].a.pllOut() << k; return v; }
  _ctrOut(t) {
    const ctr = t.ctr;
    if (ctr >>> 30 & 1) return 0;
    const pick = ctr >>> 26 & 15, d0 = t.dly & 1;
    let ob = 0, oa = 0;
    switch (pick) {
      case 2: oa = t.pllOut(); break;
      case 3: oa = t.pllOut(); ob = oa ^ 1; break;
      case 4: oa = t.phs >>> 31; break;
      case 5: oa = t.phs >>> 31; ob = oa ^ 1; break;
      case 6: oa = t.phs32; break;
      case 7: oa = t.phs32; ob = oa ^ 1; break;
      case 9: case 11: case 13: case 15: ob = d0 ^ 1; break;
    }
    return ((ob << (ctr >>> 9 & 31)) | (oa << (ctr & 31))) >>> 0;
  }
  _vidOut(g, plls) {
    const vid = g.vid;
    if (!(vid >>> 29 & 3)) return 0;
    const carrier = g.b.pllOut();
    const broadcast = ((carrier ^ (plls >> (vid >>> 23 & 7) & 1)) << 3) | LEVEL[(carrier << 3) | g.composite];
    const outp = (vid >>> 30 & 1) ? ((vid >>> 29 & 1) ? ((g.baseband << 4) | broadcast) : ((broadcast << 4) | g.baseband)) : g.discrete;
    return ((outp & vid & 0xFF) << ((vid >>> 9 & 3) * 8)) >>> 0;
  }

  // one rising edge of the cog clock, and the half cycle after it: the reference form - every register of every cog
  // every clock, as the Verilog reads. step() below does the same work skipping what cannot change (tests/p1-sim-checks.js
  // runs the two in lockstep, the whole state compared every clock, and step() against the RTL's golden output)
  stepRef() {
    if (this._launch && this.clk === 2) this._doLaunch();
    this.board();
    const pinIn = this.pinIn, cnt = this.cnt, nres = this.nres, enaBus = this.enaBus, busSel = this.busSel;
    // ── the hub's combinational side (hub.v), from its present registers ──
    const memq = !(this.mem & 2) ? this.ramq : !(this.mem & 1) ? this.romLoq : this.romHiq;
    const ramq = this.rd ? unscramble(memq) : memq;
    const sys = this.ec && this.sc === 3;
    const ac = this.ac, dc = this.dc, a3 = ac & 7;
    const enc = (ac & 4) ? this.lockE : this.cogE;
    const all = enc === 0xFF;
    let newx = 7; for (let k = 0; k < 7; k++) if (!(enc >> k & 1)) { newx = k; break; }
    const num = (a3 === 2 && (dc >>> 3 & 1)) || a3 === 4 ? newx : dc & 7;
    const numDcd = 1 << num;
    const cogStart = sys && a3 === 2 && !((dc >>> 3 & 1) && all);
    const busAck = this.ed ? (((busSel >> 2) | (busSel << 6)) & 0xFF) : 0;
    const busc = this.sysc;
    // ── each cog ──
    let hubR = 0, hubE = 0, hubW = 0, hubS = 0, hubA = 0, hubD = 0;
    const A = this._alu;
    for (let k = 0; k < 8; k++) {
      const g = this.cogs[k];
      const ena = this.cogEna >> k & 1;
      const sel = busSel >> k & 1;
      const run = g.run, p = g.p, m = g.m, c = g.c, z = g.z;
      const i = run ? g.ix : ((0x221 << 18) | (p << 9)) >>> 0;
      if (sel) {                                     // its bus outputs, in its hub slot
        hubR = run; hubE = (i >>> 28) === 0 && (m & 16) ? 1 : 0; hubW = (i >>> 23 & 1) ^ 1; hubS = i >>> 26 & 3;
        hubA = run ? g.s & 0xFFFF : ((((g.ptr & 0x3FFF) + p) & 0x3FFF) << 2) | (g.s & 3); hubD = g.d;
      }
      if (!ena) {                                   // held in reset (cog.v's negedge ena); match follows m
        g.match = 0;
        continue;
      }
      const o = i >>> 26, cond = ((i >>> 18 & 15) >> ((c << 1) | z) & 1) && !g.cancel ? 1 : 0;
      const sf = i & 0x1FF;
      const sx = (i >>> 22 & 1) ? sf : sf === 0x1F0 ? ((g.ptr >>> 14) & 0x3FFF) << 2 : sf === 0x1F1 ? cnt : sf === 0x1F2 ? pinIn
        : sf === 0x1FC ? g.a.phs : sf === 0x1FD ? g.b.phs : g.sy;
      const d = g.d, dz = (d >>> 1) === 0;
      let jump = 0, jc = 0;
      if (o === 0b010111) jump = 1;
      else if (o === 0b111001) { jump = 1; jc = dz && (d & 1) ? 1 : 0; }
      else if (o === 0b111010) { jump = 1; jc = dz && !(d & 1) ? 1 : 0; }
      else if (o === 0b111011) { jump = 1; jc = !(dz && !(d & 1)) ? 1 : 0; }
      const px = cond && jump ? sx & 0x1FF : p;
      const vidack = g.snc & 1;
      const waitx = (o >> 2) === 0 ? !(busAck >> k & 1) : (o >> 1) === 0b11110 ? !g.match : o === 0b111110 ? !g.match : o === 0b111111 ? !vidack : 0;
      const waiti = cond && waitx ? 1 : 0;
      const m0 = m & 1, m1 = m >> 1 & 1, m2 = m >> 2 & 1, m3 = m >> 3 & 1, m4 = m >> 4 & 1;
      alu(A, o, g.s, d, p, run, c, z, this.busq, busc);
      const iwr = i >>> 23 & 1;
      const wio = m3 && cond && iwr && (i >>> 13 & 31) === 31;
      const reg = i >>> 9 & 15, r = A.r >>> 0;
      // next state
      const mN = ((m2 || m4) && waiti ? 16 : 0) | ((m2 || m4) && !waiti ? 8 : 0) | (m1 ? 4 : 0) | (m0 ? 2 : 0) | (!m4 && !m2 && !m1 && !m0 ? 1 : 0);
      const runN = m3 && px === 0x1FF ? 1 : run;
      const pN = m3 && !(cond && jc) ? (px + 1) & 0x1FF : p;
      const cN = m3 && cond && (i >>> 24 & 1) ? A.co : c;
      const zN = m3 && cond && (i >>> 25 & 1) ? A.zo : z;
      // cog_ram.v: a synchronous RAM, read before write
      const ramEna = m0 || m1 || m2 || (m3 && cond && iwr);
      if (ramEna) {
        const ra = m2 ? px : m0 ? sf : (i >>> 9 & 0x1FF);
        const q = g.ram[ra];
        if (m3 && A.wr) { g.ram[ra] = r; if (g.ww !== null && g.ww[ra] && this.onRam) this.onRam(k, ra, q, r >>> 0); }
        g.ramqN = q;
      } else g.ramqN = g.ramq;
      // the match for WAITPEQ / WAITPNE / WAITCNT
      g.matchN = m4 && ((((o & 3) === 1) ? 1 : 0) ^ ((((o & 2) ? cnt : (pinIn & g.s)) >>> 0) === d ? 1 : 0)) ? 1 : 0;
      // the counters (cog_ctr.v): their clk_cog side
      this._ctrEdge(g.a, wio && reg === 0x8, wio && reg === 0xA, wio && reg === 0xC, r, pinIn);
      this._ctrEdge(g.b, wio && reg === 0x9, wio && reg === 0xB, wio && reg === 0xD, r, pinIn);
      // cog_vid.v: its clk_cog side
      g.vidN = wio && reg === 0xE ? r : g.vid;
      g.sclN = wio && reg === 0xF ? r : g.scl;
      g.sncN = (g.vid >>> 29 & 3) ? (((g.snc << 1) | g.cap) & 3) : g.snc;
      g.outaN = wio && reg === 0x4 ? r : g.outa;
      g.diraN = wio && reg === 0x6 ? r : g.dira;
      g.ixN = m3 ? g.ramq : g.ix;
      g.syN = m1 ? g.ramq : g.sy;
      g.sN = m2 ? sx >>> 0 : g.s;
      g.dN = m2 ? g.ramq : g.d;
      g.cancelN = m3 ? ((cond && jc) || px === 0x1FF ? 1 : 0) : g.cancel;
      g.mN = mN; g.runN = runN; g.pN = pN; g.cN = cN; g.zN = zN;
    }
    // ── the hub's registers (all from the values before this edge) ──
    const sdO = this.sd, adO = this.ad, sysqO = this.sysq, cogEO = this.cogE, cfgO = this.cfg;
    if (enaBus) {
      // hub_mem.v, on the address latched last time (ac)
      const a = ac >>> 2;
      if (!(a & 0x2000)) {
        const base = (a & 0x1FFF) << 2, R = this.ram;
        this.ramqN = (R[base] | (R[base + 1] << 8) | (R[base + 2] << 16) | (R[base + 3] << 24)) >>> 0;
        if (this.ec && this.sc !== 3 && this.wc) {
          const sc = this.sc;
          if (sc & 2) { R[base] = dc; R[base + 1] = dc >>> 8; R[base + 2] = dc >>> 16; R[base + 3] = dc >>> 24; }
          else if (sc & 1) { const o = ac & 2; R[base + o] = dc; R[base + o + 1] = dc >>> 8; }
          else R[base + (ac & 3)] = dc;
          if (this.silicon) this.ramqN = (R[base] | (R[base + 1] << 8) | (R[base + 2] << 16) | (R[base + 3] << 24)) >>> 0;
        }
      } else this.ramqN = this.ramq;
      if ((a >> 12 & 3) === 2) this.romLoq = this.rom[a & 0xFFF];
      if ((a >> 12 & 3) === 3) this.romHiq = this.rom[0x1000 | (a & 0xFFF)];
      this.mem = a >> 12 & 3;
      this.ramq = this.ramqN;
      this.rd = !this.rc && (ac & 0x8000) ? 1 : 0;
      this.ed = this.ec; this.sd = this.sc; this.ad = ac & 3;
      if (sys) {
        this.sysqN = a3 === 1 ? (((busSel >> 7 | busSel >> 6 | busSel >> 5 | busSel) & 1) << 2 | ((busSel >> 7 | busSel >> 4 | busSel >> 3 | busSel) & 1) << 1 | ((busSel >> 6 | busSel >> 4 | busSel >> 2 | busSel) & 1)) : num;
        this.sysc = (ac & 6) === 6 ? (this.lockState >> (dc & 7) & 1) : (all ? 1 : 0);
        if (a3 === 0) { this.cfg = dc & 0xFF; this.cfgClk = this.clk; if (this.silicon) { if (this.cfgW.length > 126) this.cfgW.splice(0, 2); this.cfgW.push(this.clk, dc & 0xFF); } }
        if ((ac & 6) === 2) this.cogE = (cogEO & ~numDcd | ((ac & 1) ? 0 : numDcd)) & 0xFF;
        if ((ac & 6) === 4) this.lockE = (this.lockE & ~numDcd | ((ac & 1) ? 0 : numDcd)) & 0xFF;
        if ((ac & 6) === 6) this.lockState = (this.lockState & ~numDcd | ((ac & 1) ? 0 : numDcd)) & 0xFF;
      }
      this.rc = hubR; this.ec = hubE; this.wc = hubW; this.sc = hubS; this.ac = hubA; this.dc = hubD >>> 0;
    }
    // bus_q, every clock, from sd / ad / mem_q / sys_q as they were
    const busqN = (sdO & 2) ? ((sdO & 1) ? sysqO : ramq) : (sdO & 1) ? ((ramq >>> ((adO & 2) * 8)) & 0xFFFF) : ((ramq >>> (adO * 8)) & 0xFF);
    this.busq = busqN >>> 0;
    if (this.sysqN !== -1) { this.sysq = this.sysqN; this.sysqN = -1; }
    // cog_ena and the pointers, with the old cog_e
    const enaO = this.cogEna;
    if (enaBus) {
      const ptrW = cogStart ? numDcd : 0;
      for (let k = 0; k < 8; k++) if (ptrW >> k & 1) this.cogs[k].ptr = dc >>> 4;
      this.cogEna = (cogEO & ~(cogStart ? numDcd : 0)) & 0xFF;
    }
    // ── commit the cogs ──
    for (let k = 0; k < 8; k++) {
      const g = this.cogs[k];
      if (!(enaO >> k & 1)) continue;
      g.m = g.mN; g.run = g.runN; g.p = g.pN; g.c = g.cN; g.z = g.zN; g.ramq = g.ramqN >>> 0; g.match = g.matchN;
      g.vid = g.vidN >>> 0; g.scl = g.sclN >>> 0; g.snc = g.sncN; g.outa = g.outaN >>> 0; g.dira = g.diraN >>> 0;
      g.ix = g.ixN >>> 0; g.sy = g.syN >>> 0; g.s = g.sN >>> 0; g.d = g.dN >>> 0; g.cancel = g.cancelN;
      this._ctrCommit(g.a); this._ctrCommit(g.b);
    }
    // global
    if (nres) this.cnt = (cnt + 1) >>> 0;
    this.enaBus = nres ? enaBus ^ 1 : 0;
    if (enaBus && nres) this.busSel = ((busSel << 1) & 0xFE) | ((busSel & 0x7F) ? 0 : 1);
    // nres: the top's flip-flop (top.tdf) - RESn, released after edge 0, and not CLKSET's bit 7 - taken at this edge
    const nresN = this.clk >= 1 && this.inpResn && !(cfgO >> 7 & 1) ? 1 : 0;
    this.clk++;
    this.nres = nresN;
    if (!this.nres) this._resetHub();
    // async resets: a cog whose ena is low is held in reset (cog.v negedge ena)
    for (let k = 0; k < 8; k++) if (!(this.cogEna >> k & 1)) this._resetCog(this.cogs[k]);
    this._rstOk = ~this.cogEna & 0xFF; this._idle = 0;      // (v247: step()'s notes of the stopped cogs that are reset - here all of them are - and of those it need not read)
    // the PLL simulators' edge at t0 (with the old ctr / frq: they were read before this edge's commit)
    this._pllEdge(true);
    this._vclk(0);
    // (halfPins: the pins after this edge too, as well as after the half way one - tests/p1rtl)
    if (this.halfPins) { this.outputs(); this._report(this.clk - 1); }
    // t1: clk_pll falls; t2: clk_pll rises half way
    this._pllEdge(false);
    this._vclk(1);
    if (this._sub.length || this._vq.length) this._subEdges();
    this.outputs();
    this._report(this.halfPins ? this.clk - 0.5 : this.clk - 1);
  }
  // ── the fast edge: the same as stepRef(), doing only what can change ──
  // A cog does what its state (m: read S, read D, read the next instruction, write D, wait) does - the ALU only when it
  // writes; counters only while their CTR is set; the PLL simulator only for counters in a mode that runs it; the video
  // clock only for cogs whose VCFG is on (or whose vclk / snc tracking still has to settle); the pins' outputs only
  // when something that makes them changed, or every half step while a counter or video drives a pin; the EEPROM only
  // when SCL or SDA moved.
  step() {
    if (this._launch && this.clk === 2) this._doLaunch();
    // the board
    {
      const out = this.pinOut, dir = this.pinDir, e = this.eeprom;
      if (this.rxWave) while (this.rxWaveI < this.rxWave.length && this.rxWave[this.rxWaveI][0] <= this.clk) this.rx = this.rxWave[this.rxWaveI++][1];
      const scl = (dir >>> 28 & 1) ? (out >>> 28 & 1) : 1;
      const sda = ((dir >>> 29 & 1) ? (out >>> 29 & 1) : 1) && !e.low && !(this.aoLo & 0x20000000) ? 1 : 0;      // (an add-on on the EEPROM's bus pulling SDA low: the EEPROM sees it, as it saw the built-in sensor)
      if (scl !== e.scl || sda !== e.sda) e.step(this.clk, scl, sda);
      if (this.aos) this._addons(out, dir);
      let ext = (this.ext & 0x0FFFFFFF) | 0x10000000; if (!e.low) ext |= 0x20000000; if (this.rx) ext |= 0x80000000;
      if (this.aos) ext = (ext | this.aoUp | this.aoHi) & ~this.aoLo;      // (what the add-ons drive, and their pull-ups: v239-pre14)
      this.pinIn = ((out & dir) | (ext & ~dir)) >>> 0;
      if (this.inMask) { const m = this.inMask & ~dir; this.pinIn = ((this.pinIn & ~m) | (this.inBits & m)) >>> 0; }
    if (this.wMask) { const m = this.wMask & ~dir; this.pinIn = ((this.pinIn & ~m) | (this.wBits & m)) >>> 0; }      // (v242-pre10: a board's wire - the other chips on it, or its pull)      // (a pin it drives reads what it drives)   // (pins on a breadboard: their node against 1.65 V)
    }
    const pinIn = this.pinIn, cnt = this.cnt, nres = this.nres, enaBus = this.enaBus, busSel = this.busSel;
    // the hub's combinational side
    const memq = !(this.mem & 2) ? this.ramq : !(this.mem & 1) ? this.romLoq : this.romHiq;
    const ramq = this.rd ? unscramble(memq) : memq;
    const sys = this.ec && this.sc === 3;
    const ac = this.ac, dc = this.dc, a3 = ac & 7;
    let all = false, num = dc & 7, numDcd = 0, cogStart = false;
    if (sys) {
      const enc = (ac & 4) ? this.lockE : this.cogE;
      all = enc === 0xFF;
      let newx = 7; for (let k = 0; k < 7; k++) if (!(enc >> k & 1)) { newx = k; break; }
      if ((a3 === 2 && (dc >>> 3 & 1)) || a3 === 4) num = newx;
      numDcd = 1 << num;
      cogStart = a3 === 2 && !((dc >>> 3 & 1) && all);
    }
    const busAck = this.ed ? (((busSel >> 2) | (busSel << 6)) & 0xFF) : 0;
    const busc = this.sysc, busq = this.busq;
    // the PLL simulators run at t0 on the ctr / frq they had before this edge
    const pllOld = this._pllList;
    for (let j = 0; j < pllOld.length; j++) pllOld[j].pllFrq = pllOld[j].frq;
    let hubR = 0, hubE = 0, hubW = 0, hubS = 0, hubA = 0, hubD = 0, ctrChanged = false; let hubK = 0;
    const A = this._alu, enaO = this.cogEna;
    // (v247+) A STOPPED COG THAT HAS BEEN THROUGH HERE ONCE (its match cleared: _idle) is passed over without being read,
    // but in its own hub slot, where its bus outputs are wanted: with one cog running, seven of the eight were read
    // every clock for nothing.
    const idle = this._idle & ~enaO, todo = (enaO | busSel | ~idle) & 0xFF; this._idle = (idle | ~enaO) & 0xFF;
    for (let k = 0; k < 8; k++) {
      if (!(todo >> k & 1)) continue;
      const g = this.cogs[k];
      const ena = enaO >> k & 1;
      const run = g.run, p = g.p, m = g.m;
      if (busSel >> k & 1) {                       // its bus outputs, in its hub slot
        const i = run ? g.ix : ((0x221 << 18) | (p << 9)) >>> 0;
        hubR = run; hubE = (i >>> 28) === 0 && (m & 16) ? 1 : 0; hubW = (i >>> 23 & 1) ^ 1; hubS = i >>> 26 & 3;
        hubA = run ? g.s & 0xFFFF : ((((g.ptr & 0x3FFF) + p) & 0x3FFF) << 2) | (g.s & 3); hubD = g.d; hubK = k;
      }
      if (!ena) { g.match = 0; continue; }
      // the counters' clk_cog side, from their values before this edge (the setting by this edge's write comes after)
      const ta = g.a, tb = g.b;
      let phsaO = ta.phs, phsbO = tb.phs;
      if (ta.ctr !== 0) this._ctrTick(ta, pinIn);
      if (tb.ctr !== 0) this._ctrTick(tb, pinIn);
      const sncO = g.snc;                           // (WAITVID's ack is the snc from before this edge)
      if (g.vid >>> 29 & 3) g.snc = ((sncO << 1) | g.cap) & 3;
      if (m === 0) { g.m = 1; g.match = 0; continue; }
      const i = run ? g.ix : ((0x221 << 18) | (p << 9)) >>> 0;
      const c = g.c, z = g.z;
      const cond = ((i >>> 18 & 15) >> ((c << 1) | z) & 1) && !g.cancel ? 1 : 0;
      if (m === 1) { g.ramq = g.ram[i & 0x1FF]; g.m = 2; g.match = 0; continue; }                         // read S
      if (m === 2) { g.sy = g.ramq; g.ramq = g.ram[i >>> 9 & 0x1FF]; g.m = 4; g.match = 0; continue; }     // read D
      const o = i >>> 26;
      if (m === 16) {                                                                                     // wait
        const d = g.d;
        const waitx = (o >> 2) === 0 ? !(busAck >> k & 1) : (o >> 1) === 0b11110 ? !g.match : o === 0b111110 ? !g.match : o === 0b111111 ? !(sncO & 1) : 0;
        g.match = ((((o & 3) === 1) ? 1 : 0) ^ ((((o & 2) ? cnt : (pinIn & g.s)) >>> 0) === d ? 1 : 0));
        g.m = cond && waitx ? 16 : 8;
        continue;
      }
      // m2 (read the next instruction) and m3 (write D) need S, the jump and the next address
      const sf = i & 0x1FF;
      const sx = (i >>> 22 & 1) ? sf : sf === 0x1F0 ? ((g.ptr >>> 14) & 0x3FFF) << 2 : sf === 0x1F1 ? cnt : sf === 0x1F2 ? pinIn
        : sf === 0x1FC ? phsaO : sf === 0x1FD ? phsbO : g.sy;
      const jump = o === 0b010111 || o === 0b111001 || o === 0b111010 || o === 0b111011;
      const px = cond && jump ? sx & 0x1FF : p;
      if (m === 4) {                                                                                      // read the next instruction
        const waitx = (o >> 2) === 0 ? !(busAck >> k & 1) : (o >> 1) === 0b11110 ? !g.match : o === 0b111110 ? !g.match : o === 0b111111 ? !(sncO & 1) : 0;
        g.s = sx >>> 0; g.d = g.ramq; g.ramq = g.ram[px];
        g.m = cond && waitx ? 16 : 8; g.match = 0;
        continue;
      }
      // m === 8: write D
      this.instr++;
      const d = g.d, dz = (d >>> 1) === 0;
      const jc = o === 0b111001 ? (dz && (d & 1) ? 1 : 0) : o === 0b111010 ? (dz && !(d & 1) ? 1 : 0) : o === 0b111011 ? (!(dz && !(d & 1)) ? 1 : 0) : 0;
      const iwr = i >>> 23 & 1, ramq0 = g.ramq;
      g.match = 0;
      if (cond) {
        alu(A, o, g.s, d, p, run, c, z, busq, busc);
        const r = A.r >>> 0;
        if (iwr) {
          const ra = i >>> 9 & 0x1FF;
          g.ramq = g.ram[ra];
          if (A.wr) { g.ram[ra] = r; if (g.ww !== null && g.ww[ra] && this.onRam) this.onRam(k, ra, g.ramq, r); }
          if ((i >>> 13 & 31) === 31) {                                     // the special registers
            if (this.onReg) this.onReg(k, i >>> 9 & 15, r);
            switch (i >>> 9 & 15) {
              case 0x4: g.outa = r; this._outDirty = true; break;
              case 0x6: g.dira = r; this._outDirty = true; this._dynDirty = true; break;
              case 0x8: ta.ctr = r; ctrChanged = true; break;
              case 0x9: tb.ctr = r; ctrChanged = true; break;
              case 0xA: ta.frq = r; break;
              case 0xB: tb.frq = r; break;
              case 0xC: ta.phs = r; ta.phs32 = 0; this._outDirty = true; break;
              case 0xD: tb.phs = r; tb.phs32 = 0; this._outDirty = true; break;
              case 0xE: g.vid = r; this._outDirty = true; this._dynDirty = true; break;
              case 0xF: g.scl = r; break;
            }
          }
        }
        if (i >>> 24 & 1) g.c = A.co;
        if (i >>> 25 & 1) g.z = A.zo;
      }
      g.ix = ramq0;
      g.cancel = (cond && jc) || px === 0x1FF ? 1 : 0;
      if (px === 0x1FF) g.run = 1;
      if (!(cond && jc)) g.p = (px + 1) & 0x1FF;
      g.m = 1;
      // watched places (the worker's breakpoints and Spin steps): an instruction of this cog begins - in the ROM's Spin
      // interpreter (loaded from $F004) at its fetch loop ($008) with PCURR ($1EE) at a watched bytecode, or in a
      // PASM cog an instruction loaded from a watched hub long
      // (opAt: the bytecode an interpreter cog fetched last - the one it is in, or at $008 about to fetch; opPrev: the one before)
      if (!g.cancel && g.run) {
        const pc = (g.p - 1) & 0x1FF, from = g.ptr & 0x3FFF;
        if (from === 0x3C01) {
          if (pc === 8) { g.opPrev = g.opAt; g.opAt = g.ram[0x1EE] & 0xFFFF; if (this.watch !== null && (this.watchCogs >> k & 1) && (this.watch[g.opAt] >> k & 1)) this.hit |= 1 << k; }
        } else if (this.watchPasm !== null && (this.watchCogs >> k & 1) && (this.watchPasm[(from + pc) & 0x3FFF] >> k & 1)) this.hit |= 1 << k;
      }
      if (this.prof !== null) this._profAt(k, g);
    }
    // ── the hub's registers ──
    const sdO = this.sd, adO = this.ad, sysqO = this.sysq, cogEO = this.cogE, cfgO = this.cfg;
    if (enaBus) {
      const a = ac >>> 2;
      if (!(a & 0x2000)) {
        const base = (a & 0x1FFF) << 2, R = this.ram;
        this.ramq = (R[base] | (R[base + 1] << 8) | (R[base + 2] << 16) | (R[base + 3] << 24)) >>> 0;
        if (this.ec && this.sc !== 3 && this.wc) {
          const sc = this.sc; if (this.onHub) this.onHub(this.kc, ac, dc, sc);
          if (sc & 2) { R[base] = dc; R[base + 1] = dc >>> 8; R[base + 2] = dc >>> 16; R[base + 3] = dc >>> 24; }
          else if (sc & 1) { const o = ac & 2; R[base + o] = dc; R[base + o + 1] = dc >>> 8; }
          else R[base + (ac & 3)] = dc;
          if (this.silicon) this.ramq = (R[base] | (R[base + 1] << 8) | (R[base + 2] << 16) | (R[base + 3] << 24)) >>> 0;
        }
      } else if ((a >> 12 & 3) === 2) this.romLoq = this.rom[a & 0xFFF];
      else this.romHiq = this.rom[0x1000 | (a & 0xFFF)];
      this.mem = a >> 12 & 3;
      this.rd = !this.rc && (ac & 0x8000) ? 1 : 0;
      this.ed = this.ec; this.sd = this.sc; this.ad = ac & 3;
      if (sys) {
        this.sysqN = a3 === 1 ? (((busSel >> 7 | busSel >> 6 | busSel >> 5 | busSel) & 1) << 2 | ((busSel >> 7 | busSel >> 4 | busSel >> 3 | busSel) & 1) << 1 | ((busSel >> 6 | busSel >> 4 | busSel >> 2 | busSel) & 1)) : num;
        this.sysc = (ac & 6) === 6 ? (this.lockState >> (dc & 7) & 1) : (all ? 1 : 0);
        if (a3 === 0) { this.cfg = dc & 0xFF; this.cfgClk = this.clk; if (this.silicon) { if (this.cfgW.length > 126) this.cfgW.splice(0, 2); this.cfgW.push(this.clk, dc & 0xFF); } }
        if ((ac & 6) === 2) this.cogE = (cogEO & ~numDcd | ((ac & 1) ? 0 : numDcd)) & 0xFF;
        if ((ac & 6) === 4) this.lockE = (this.lockE & ~numDcd | ((ac & 1) ? 0 : numDcd)) & 0xFF;
        if ((ac & 6) === 6) this.lockState = (this.lockState & ~numDcd | ((ac & 1) ? 0 : numDcd)) & 0xFF;
      }
      this.rc = hubR; this.ec = hubE; this.wc = hubW; this.sc = hubS; this.ac = hubA; this.dc = hubD >>> 0; this.kp = this.kc; this.kc = hubK;
    }
    this.busq = ((sdO & 2) ? ((sdO & 1) ? sysqO : ramq) : (sdO & 1) ? ((ramq >>> ((adO & 2) * 8)) & 0xFFFF) : ((ramq >>> (adO * 8)) & 0xFF)) >>> 0;
    if (this.sysqN !== -1) { this.sysq = this.sysqN; this.sysqN = -1; }
    if (enaBus && cogStart) {
      for (let k = 0; k < 8; k++) if (numDcd >> k & 1) { this.cogs[k].ptr = dc >>> 4; if (this.onStart) this.onStart(this.kp, k, dc); }
    }
    if (enaBus) this.cogEna = (cogEO & ~(cogStart ? numDcd : 0)) & 0xFF;
    if (nres) this.cnt = (cnt + 1) >>> 0;
    this.enaBus = nres ? enaBus ^ 1 : 0;
    if (enaBus && nres) this.busSel = ((busSel << 1) & 0xFE) | ((busSel & 0x7F) ? 0 : 1);
    const nresN = this.clk >= 1 && this.inpResn && !(cfgO >> 7 & 1) ? 1 : 0;
    this.clk++;
    this.nres = nresN;
    if (!this.nres) this._resetHub();
    // (v247) A stopped cog is looked at ONCE, when it stops: _rstOk has the stopped cogs already known to be in their
    // reset state. Nothing in here touches a stopped cog, so they stay so until they are started (pokeCog, the one way
    // in from outside, clears the mask). It was ten fields of each stopped cog read every clock - a sixth of the time.
    const off = ~this.cogEna & 0xFF;
    if (off & ~this._rstOk) for (let k = 0; k < 8; k++) if ((off & ~this._rstOk) >> k & 1) {
      const g = this.cogs[k];
      if (g.m | g.run | g.p | g.c | g.z | g.dira | g.cancel | g.a.ctr | g.b.ctr | g.vid) {
        if (g.dira | g.a.ctr | g.b.ctr | g.vid) { this._outDirty = true; this._dynDirty = true; }
        if (g.a.ctr | g.b.ctr) ctrChanged = true;
        this._resetCog(g);
      }
    }
    this._rstOk = off;
    // t0: the PLL simulators (old ctr / frq), then the video clocks
    for (let j = 0; j < pllOld.length; j++) this._pllAdv(pllOld[j], pllOld[j].pllFrq);
    if (ctrChanged) { this._pllRebuild(); this._dynDirty = true; this._outDirty = true; }
    if (this._dynDirty) this._dynRebuild();
    const vidOn = this._vidAny;
    if (vidOn) this._vclkFast(0);
    const dyn = this._dyn;
    if (this.halfPins && (dyn || this._outDirty)) { this.outputs(); this._report(this.clk - 1); }
    // t2: clk_pll rises half way
    const pl = this._pllList;
    for (let j = 0; j < pl.length; j++) this._pllAdv(pl[j], pl[j].frq);
    if (vidOn) this._vclkFast(1);
    if (this._sub.length || this._vq.length) this._subEdges();
    if (dyn || this._outDirty) { this.outputs(); this._outDirty = false; this._report(this.halfPins ? this.clk - 0.5 : this.clk - 1); }
    // quiet: every running cog waiting in WAITCNT, no counter, no video, nothing driving a pin by itself, out of reset
    let quiet = this.nres && !dyn && !this._vidAny && this._pllList.length === 0 && !this._outDirty;
    if (quiet) for (let k = 0; k < 8; k++) if (this.cogEna >> k & 1) {
      const g = this.cogs[k];
      // (v230-pre5) a counter that counts the clocks a pin is LOW (NEG detector %01100: the real-P1 debugger's kernel watches P31 so - the knock) or
      // HIGH (POS detector %01000) adds nothing while the pin stands the other way - and no pin changes in a quiet stretch (the wave on P31 ends
      // it 40 clocks ahead): such a counter, its pin and its delayed copy both at rest, is quiet too. (Neither mode runs the counter's PLL.)
      if (g.m !== 16 || (g.ix >>> 26) !== 0b111110 || !g.run || (g.a.ctr && !this._ctrStill(g.a, pinIn)) || (g.b.ctr && !this._ctrStill(g.b, pinIn))) { quiet = false; break; }
    }
    this._quietFor = quiet ? this._quietFor + 1 : 0;
  }
  // a counter's clk_cog side (cog_ctr.v): the input delay, the trigger, PHS
  _ctrStill(t, pinIn) { const m = t.ctr >>> 26 & 31, pin = pinIn >>> (t.ctr & 31) & 1; return (m === 0b01100 && pin === 1 && (t.dly & 1) === 1) || (m === 0b01000 && pin === 0 && (t.dly & 1) === 0); }
  _ctrTick(t, pinIn) {
    const ctr = t.ctr, dly = t.dly;
    if (ctr >>> 29 & 3) t.dly = ((((ctr >>> 30 & 1) ? (pinIn >>> (ctr >>> 9 & 31) & 1) : (dly & 1)) << 1) | (pinIn >>> (ctr & 31) & 1));
    const pick = ctr >>> 26 & 15, d0 = dly & 1;
    const trig = (ctr >>> 30 & 1) ? (pick >> dly & 1) : pick === 0 ? 0 : pick <= 7 ? 1 : pick <= 9 ? d0 : pick <= 11 ? (dly === 1 ? 1 : 0) : pick <= 13 ? d0 ^ 1 : (dly === 2 ? 1 : 0);
    if (trig) {
      const v = t.phs + t.frq; t.phs = v >>> 0; t.phs32 = v >= 0x100000000 ? 1 : 0;
      if (this._dyn) this._outDirty = true;
    }
    if ((ctr >>> 30 & 1) === 0 && (pick & 9) === 9) this._outDirty = true;    // (a feedback mode's output follows dly)
  }
  _pllRebuild() {
    const L = [];
    for (const g of this.cogs) for (const t of [g.a, g.b]) if ((t.ctr >>> 28 & 7) !== 7 && (t.ctr >>> 26 & 3)) L.push(t); else t.rises = 0;
    this._pllList = L;
  }
  // which cogs drive a pin with something that moves by itself (a counter's output, video), and which have video on
  _dynRebuild() {
    this._dynDirty = false;
    let dyn = false, vid = false;
    for (const g of this.cogs) {
      const v = (g.vid >>> 29 & 3) !== 0;
      if (v || g.vclk || g.snc1 !== (g.snc >> 1 & 1)) vid = true;
      if (!g.dira) continue;
      if (v) dyn = true;
      for (const t of [g.a, g.b]) { const c = t.ctr; if (!(c >>> 30 & 1) && (c >>> 26 & 15) >= 2 && (c >>> 26 & 15) <= 15) dyn = true; }
    }
    this._dyn = dyn; this._vidAny = vid;
  }
  _vclkFast(half) {
    let still = false;
    for (const g of this.cogs) {
      const enable = (g.vid >>> 29 & 3) ? 1 : 0;
      if (!enable && !g.vclk && g.snc1 === (g.snc >> 1 & 1)) continue;
      still = true;
      const v = enable ? g.a.pllOut() : 0;
      const rose = v && !g.vclk;
      const sncRose = (g.snc >> 1 & 1) && !g.snc1;
      g.vclk = v; g.snc1 = g.snc >> 1 & 1;
      let n = rose ? 1 : 0; if (this.silicon) { const c = g.a.ctr; if (enable && g.a.rises > n && (c >>> 28 & 7) !== 7 && (c >>> 26 & 3)) n = g.a.rises; g.a.rises = 0; }
      if (sncRose && !n) g.cap = 0;
      if (!n) continue;
      this._outDirty = true;
     const rec = this.onPins && this.silicon ? this._vidRec(g, n, half) : null; let ri = 0;
     for (; n > 0; n--) {
      const scl = g.scl, newSet = g.set === 1, newCnt = g.cnt === 1, d3 = g.discrete >> 3 & 1;
      const colorphs = ((g.discrete >> 4) + g.phase) & 15, cp3 = colorphs >> 3 & 1;
      const colormod = ((g.discrete & 7) + ((d3 && cp3 ? 6 : 0) | d3)) & 7;
      const colorx = g.colors >>> ((((g.vid >>> 28 & 1) && (g.pixels >>> 1 & 1) ? 2 : 0) | (g.pixels & 1)) * 8);
      if (newSet) g.cnts = scl >>> 12 & 255;
      const cntN = newSet ? scl >>> 12 & 255 : newCnt ? g.cnts : (g.cnt - 1) & 255;
      const setN = newSet ? scl & 0xFFF : (g.set - 1) & 0xFFF;
      if (newSet) g.pixels = g.s;
      else if (newCnt) g.pixels = ((g.vid >>> 28 & 1) ? ((g.pixels & 0xC0000000) | (g.pixels >>> 2)) : ((g.pixels & 0x80000000) | (g.pixels >>> 1))) >>> 0;
      if (newSet) g.colors = g.d;
      g.cap = (g.snc >> 1 & 1) ? 0 : newSet ? 1 : g.cap;
      g.baseband = (d3 && cp3 ? 8 : 0) | ((g.vid >>> 26 & 1) ? colormod : (g.discrete & 7));
      g.composite = (g.vid >>> 27 & 1) ? colormod : (g.discrete & 7);
      g.discrete = colorx & 0xFF;
      g.phase = (g.phase + 1) & 15;
      g.cnt = cntN; g.set = setN;
      if (rec) this._vq.push([rec[ri++], g, g.discrete, g.baseband, g.composite]);
     }
    }
    if (!still) this._dynDirty = true;
  }
  _report(t) {
    if (this.onPins && (this.pinOut !== this._lastOut || this.pinDir !== this._lastDir)) { this._lastOut = this.pinOut; this._lastDir = this.pinDir; this.onPins(t, this.pinOut, this.pinDir); }
  }
  _resetHub() {
    this.enaBus = 0; this.busSel = 0; this.ec = 0; this.ed = 0; this.cfg = 0; this.cogE = 1; this.cogEna = 0; this.lockE = 0;
    for (const g of this.cogs) g.ptr = 0x3E00;
  }
  // profiling (v248; the Virtual P2's profStep, for a chip that goes clock by clock): prof is a Map key -> [clocks,
  // instructions, waiting clocks, hits], or null. An instruction of cog k begins: the clocks since its last one began
  // go to that one's key (all over 4 are waiting: the hub's slot, WAITCNT / WAITPEQ / WAITVID), and profKey(k, g) says
  // the key of this one (the worker's: a source line; -1 none) and sets profHit when the line is come to. An
  // instruction the jump before it cancelled belongs to that jump. A copy of the chip (clone) does not count.
  _profAt(k, g) {
    const t = this.clk;
    if (g.profK !== -9) { const d = t - g.profT, e = this.prof.get(g.profK); if (e) { e[0] += d; if (d > 4) e[2] += d - 4; } }
    else if (g.cancel) g.profK = -1;
    g.profT = t;
    if (g.cancel && this.prof.has(g.profK)) return;
    this.profHit = 0;
    const key = this.profKey !== null ? this.profKey(k, g) : -1;
    let e = this.prof.get(key); if (!e) this.prof.set(key, e = [0, 0, 0, 0]);
    e[1]++; e[3] += this.profHit; g.profK = key;
  }
  // the clocks of what each cog is in now, up to this clock (before the profile is read; a cog that stops)
  profFlush(g) {
    if (this.prof === null) return;
    for (const c of g ? [g] : this.cogs) { if (c.profK === -9) continue; const d = this.clk - c.profT, e = this.prof.get(c.profK); if (e) { e[0] += d; e[2] += d; } c.profT = this.clk; if (g) c.profK = -9; }
  }
  _resetCog(g) {
    if (g.profK !== -9) this.profFlush(g);
    g.profOp = -1;
    g.m = 0; g.run = 0; g.p = 0; g.c = 0; g.z = 0; g.dira = 0; g.cancel = 0; g.a.ctr = 0; g.b.ctr = 0; g.vid = 0;
  }
  _ctrEdge(t, setctr, setfrq, setphs, data, pinIn) {
    const ctr = t.ctr;
    t.ctrN = setctr ? data >>> 0 : ctr;
    t.frqN = setfrq ? data >>> 0 : t.frq;
    t.dlyN = (ctr >>> 29 & 3) ? ((((ctr >>> 30 & 1) ? (pinIn >>> (ctr >>> 9 & 31) & 1) : (t.dly & 1)) << 1) | (pinIn >>> (ctr & 31) & 1)) : t.dly;
    const pick = ctr >>> 26 & 15, dly = t.dly, d0 = dly & 1;
    let trig;
    if (ctr >>> 30 & 1) trig = pick >> dly & 1;
    else trig = pick === 0 ? 0 : pick <= 7 ? 1 : pick <= 9 ? d0 : pick <= 11 ? (dly === 1 ? 1 : 0) : pick <= 13 ? d0 ^ 1 : (dly === 2 ? 1 : 0);
    if (setphs) { t.phsN = data >>> 0; t.phs32N = 0; }
    else if (trig) { const v = t.phs + t.frq; t.phsN = v >>> 0; t.phs32N = v >= 0x100000000 ? 1 : 0; }
    else { t.phsN = t.phs; t.phs32N = t.phs32; }
    // the PLL simulator runs on clk_pll with the ctr / frq it sees before this edge
    t.pllOn = ((ctr >>> 28 & 7) !== 7 && (ctr >>> 26 & 3)) ? 1 : 0; t.pllFrq = t.frq;
  }
  _ctrCommit(t) { t.ctr = t.ctrN; t.frq = t.frqN; t.dly = t.dlyN; t.phs = t.phsN; t.phs32 = t.phs32N; t.pllT0 = 1; }
  _pllEdge(t0) {
    for (const g of this.cogs) for (const t of [g.a, g.b]) {
      if (t0) { if (t.pllT0) { if (t.pllOn) this._pllAdv(t, t.pllFrq); else t.rises = 0; t.pllT0 = 0; } else if (((t.ctr >>> 28 & 7) !== 7 && (t.ctr >>> 26 & 3))) this._pllAdv(t, t.frq); else t.rises = 0; }
      else if ((t.ctr >>> 28 & 7) !== 7 && (t.ctr >>> 26 & 3)) this._pllAdv(t, t.frq); else t.rises = 0;
    }
  }
  // cog_vid.v's vclk domain: a rising edge of (PLLA && enable) since the last look runs its registers on the values now
  _vclk(half) {
    const plls = this._plls();
    for (const g of this.cogs) {
      const enable = (g.vid >>> 29 & 3) ? 1 : 0;
      const v = g.a.pllOut() & enable;
      const rose = v && !g.vclk;
      const sncRose = (g.snc >> 1 & 1) && !g.snc1;
      g.vclk = v; g.snc1 = g.snc >> 1 & 1;
      let n = rose ? 1 : 0; if (this.silicon) { const c = g.a.ctr; if (enable && g.a.rises > n && (c >>> 28 & 7) !== 7 && (c >>> 26 & 3)) n = g.a.rises; g.a.rises = 0; }
      if (sncRose && !n) g.cap = 0;
      if (!n) continue;
     const rec = this.onPins && this.silicon ? this._vidRec(g, n, half) : null; let ri = 0;
     for (; n > 0; n--) {
      const scl = g.scl, newSet = g.set === 1, newCnt = g.cnt === 1, d3 = g.discrete >> 3 & 1;
      const colorphs = ((g.discrete >> 4) + g.phase) & 15, cp3 = colorphs >> 3 & 1;
      const colormod = ((g.discrete & 7) + ((d3 && cp3 ? 6 : 0) | d3)) & 7;
      const colorx = g.colors >>> ((((g.vid >>> 28 & 1) && (g.pixels >>> 1 & 1) ? 2 : 0) | (g.pixels & 1)) * 8);
      if (newSet) g.cnts = scl >>> 12 & 255;
      const cntN = newSet ? scl >>> 12 & 255 : newCnt ? g.cnts : (g.cnt - 1) & 255;
      const setN = newSet ? scl & 0xFFF : (g.set - 1) & 0xFFF;
      if (newSet) g.pixels = g.s;
      else if (newCnt) g.pixels = ((g.vid >>> 28 & 1) ? ((g.pixels & 0xC0000000) | (g.pixels >>> 2)) : ((g.pixels & 0x80000000) | (g.pixels >>> 1))) >>> 0;
      if (newSet) g.colors = g.d;
      g.cap = (g.snc >> 1 & 1) ? 0 : newSet ? 1 : g.cap;
      g.baseband = (d3 && cp3 ? 8 : 0) | ((g.vid >>> 26 & 1) ? colormod : (g.discrete & 7));
      g.composite = (g.vid >>> 27 & 1) ? colormod : (g.discrete & 7);
      g.discrete = colorx & 0xFF;
      g.phase = (g.phase + 1) & 15;
      g.cnt = cntN; g.set = setN;
      if (rec) this._vq.push([rec[ri++], g, g.discrete, g.baseband, g.composite]);
     }
    }
  }
  // A copy of the whole chip and its board as they stand (the windows' strips, a look ahead): everything is copied but the ROM
  // (never written) and the callbacks; the PLL list is rebuilt from the copied counters. It is built by the
  // constructors and then filled in, each object's properties in the order the original got them, so the copy has
  // the classes' own hidden shapes and V8 runs it as fast as the original (made by Object.create and assignments, a
  // copy ran about four times slower).
  clone() {
    const copy = v => v === null || typeof v !== 'object' ? v : ArrayBuffer.isView(v) ? v.slice() : Array.isArray(v) ? v.map(copy) : typeof v.cowClone === 'function' ? v.cowClone() : copyObj(v, Object);      // (cowClone: an add-on's log shares its entries with its copies)
    const copyObj = (o, C) => { const q = Object.create(C === Object ? Object.getPrototypeOf(o) : C.prototype); for (const k of Object.keys(o)) q[k] = copy(o[k]); return q; };
    const own = v => v !== null && typeof v === 'object' && !Array.isArray(v) && !ArrayBuffer.isView(v) && v.constructor !== Object;      // (one of this file's classes)
    const fill = (q, o) => {
      for (const k of Object.keys(o)) {
        const v = o[k], w = q[k];
        if (v === null || typeof v !== 'object') q[k] = v;
        else if (ArrayBuffer.isView(v)) { if (w && w.constructor === v.constructor && w.length === v.length) w.set(v); else q[k] = v.slice(); }
        else if (Array.isArray(v)) q[k] = v.map((x, i) => own(x) && Array.isArray(w) && own(w[i]) && w[i].constructor === x.constructor ? fill(w[i], x) : copy(x));
        else if (typeof v.cowClone === 'function') q[k] = v.cowClone();
        else if (own(v) && own(w) && w.constructor === v.constructor) fill(w, v);
        else q[k] = copy(v);
      }
      return q;
    };
    const q = new P1(), keep = { rom: this.rom, watch: this.watch, watchPasm: this.watchPasm, prof: null, profKey: null, onPins: null, _pllList: [], _alu: { r: 0, wr: 0, co: 0, zo: 0 }, _launch: this._launch ? this._launch.slice() : null };
    const rest = {}; for (const k of Object.keys(this)) if (!(k in keep)) rest[k] = this[k];
    // (in the original's own order, the kept ones in their places)
    for (const k of Object.keys(this)) { if (k in keep) q[k] = keep[k]; else fill(q, { [k]: rest[k] }); }
    q._pllRebuild();
    return q;
  }
  // run so many clocks. Where every running cog has sat in WAITCNT for 48 clocks or more and nothing else moves (no
  // counter on, no video, no pin driven by either, no RX edge due), nothing can change but CNT: the hub's pipeline then
  // repeats with the 16-clock rotation, so the run jumps a multiple of 16 clocks to 40 or more before the first WAITCNT
  // target, leaving every register as stepping would (tests/p1rtl/lockstep.js checks this).
  run(clocks) {
    const end = this.clk + clocks;
    while (this.clk < end) {
      if (this._quietFor >= 48 && !this._launch) {
        let n = this._quietLen();
        if (this.rxWave && this.rxWaveI < this.rxWave.length) n = Math.min(n, this.rxWave[this.rxWaveI][0] - this.clk - 40);
        if (this.aos && this.aoWakeClk !== Infinity) n = Math.min(n, this.aoWakeClk - this.clk - 1);      // (an add-on's own time: v239-pre14)
        n = Math.min(n, end - this.clk);
        n -= n % 16;
        if (n >= 16) { this.clk += n; this.cnt = (this.cnt + n) >>> 0; this.skipped += n; continue; }
      }
      this.step();
      if (this.hit) break;                          // (a watched place: the caller looks, clears hit, and goes on)
      // (v241-pre5) the caller asked to be given the run back: at a pin's change (halt, set in onPins), at a CLKSET (haltCfg: the clock mode it knows)
      if (this.halt || (this.haltCfg !== undefined && (this.cfgW.length || this.cfg !== this.haltCfg))) break;
    }
  }
  // the clocks until the first WAITCNT can end, less 40 (Infinity: no cog runs)
  _quietLen() {
    let n = Infinity;
    for (let k = 0; k < 8; k++) if (this.cogEna >> k & 1) {
      const g = this.cogs[k], left = (g.d - this.cnt) >>> 0;
      // (a target CNT has just passed - by under 256 clocks - is a cog waking now: its match is on its way through the
      // match flip-flop. A target passed long ago is a wait of up to 2^32 clocks, and may be jumped as any other)
      if (g.match || left > 0xFFFFFF00) return 0;
      n = Math.min(n, left - 40);
    }
    return n;
  }
  runRef(clocks) { for (let k = 0; k < clocks; k++) this.stepRef(); }
}

if (typeof module !== 'undefined' && module.exports) module.exports = { P1, P1Eeprom, unscramble, alu };
if (typeof self !== 'undefined') self.P1Sim = { P1, P1Eeprom, unscramble, alu };     // (the Virtual P1's worker)
