// ─────────────────────────────────────────────────────────────────────────────
//  P2 simulator: runs a P2 binary image (the same bytes a real P2 gets) on
//  eight simulated cogs, with hub RAM, the hub FIFO, XBYTE, the CORDIC, locks,
//  events and the 64 I/O pins.
//
//  Instruction encodings come from the P2 Knowledge Base (src/p2ops.js); behaviour follows the KB and was
//  audited against "Parallax Propeller 2 Documentation v35 - Rev B/C Silicon" (see docs/sim-audit-v35.md for
//  what was fixed and what is still missing). Known approximations (marked APPROX below): hub slot timing is
//  modelled, not exact; the hub's random generator is silicon's (xoroshiro128** a step a clock, bench58) and starts from random bits in the Virtual P2 a person runs (setRndBoot; from reset otherwise); the ADC is a fitted, noiseless modulator; the streamer's
//  HDMI mode is not encoded bit by bit (each streamer sample goes to hdmiSink as a pixel or raw TMDS symbols); the colour-space converter (matrix, 5-clock pipeline, carrier NCO and CORDIC) is a bit-for-bit port of cog_csc.sv / cog_csc_mod.sv, not benched on silicon. Checked on silicon or ported from the Verilog (docs/sim-audit-v35.md): events,
//  interrupts, the streamer (capture, pin output, DAC channels, LUMA8/RGBI8, DDS/Goertzel), the pin DACs, every smart-pin
//  mode (USB, sync / async serial, SMPS, SINC/ADC %11000/%11001, scope %11010 with SETSCP/GETSCP, measurement and
//  waveform modes), XORO32 / SEUSSF / SEUSSR and the CORDIC (a bit-exact port of hub_cor*.sv).
//  The streamer's pins-to-hub capture is simulated (default XFRQ $8000_0000, confirmed by Chip Gracey).
// ─────────────────────────────────────────────────────────────────────────────
(function (root) {
'use strict';
const OPS = (typeof P2_OPCODES !== 'undefined') ? P2_OPCODES : require('./p2ops.js');

const HUB_SIZE = 0x80000;                       // 512 KB
const sx = (v, bits) => (v << (32 - bits)) >> (32 - bits);
const parity = v => { v ^= v >>> 16; v ^= v >>> 8; v ^= v >>> 4; v ^= v >>> 2; v ^= v >>> 1; return v & 1; };
const popcnt = v => { v = v - ((v >>> 1) & 0x55555555); v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return (((v + (v >>> 4)) & 0x0F0F0F0F) * 0x01010101) >>> 24; };
const rotr = (v, n) => (n &= 31) ? ((v >>> n) | (v << (32 - n))) >>> 0 : v >>> 0;
const rotl = (v, n) => (n &= 31) ? ((v << n) | (v >>> (32 - n))) >>> 0 : v >>> 0;
const B32 = 4294967296;

// condition field: bit ((C<<1)|Z) of EEEE says whether the instruction runs (0000 = _RET_, always)
const condTrue = (e, c, z) => e === 0 || ((e >>> ((c << 1) | z)) & 1) === 1;

// ── decoder ─────────────────────────────────────────────────────────────────
const decodeCache = new Map();
function decode(w) {
  const k = w & 0x0FFFFFFF;
  if (w === 0) return NOP_ENTRY;
  let e = decodeCache.get(k);
  if (e) return e;
  for (const [name, mask, val, lb, ib] of OPS) {
    if (name === 'NOP') continue;
    if ((w & mask) >>> 0 === val >>> 0) { e = { name, lb, ib }; break; }
  }
  if (!e) e = { name: '???', lb: -1, ib: -1 };
  // TESTB/TESTBN share opcodes with BITx (told apart by WC/WZ), TESTP/TESTPN with DIRx
  const cz = (w >>> 19) & 3;
  if (/^(BIT|TESTB)/.test(e.name)) e = { ...e, name: (cz === 1 || cz === 2) ? 'TESTB*' : 'BIT*' };
  else if (/^(DIR|TESTP)/.test(e.name) && ((w & 0x1F8) === 0x40)) e = { ...e, name: (cz === 1 || cz === 2) ? 'TESTP*' : 'PINOP' };
  else if (/^(OUT|FLT|DRV)/.test(e.name) && (w & 0x1E0) === 0x40) e = { ...e, name: 'PINOP' };
  e.fn = HANDLERS[e.name] || HANDLERS['???'];
  decodeCache.set(k, e);
  return e;
}
const NOP_ENTRY = { name: 'NOP', lb: -1, ib: -1, fn: null };
// decode() for a cog / LUT address, remembered per address with the long it decoded (cog_dec: the same long decodes
// the same wherever it sits). Not enumerable, so a copy of the chip doesn't copy it (a copy starts empty)
function cogDecoder(c) {
  const dc = { w: new Uint32Array(1024), e: new Array(1024).fill(null) };
  Object.defineProperty(c, 'dc', { value: dc, writable: true, enumerable: false, configurable: true });
  return dc;
}
function decodeAt(c, pc, w) {
  const dc = c.dc || cogDecoder(c), e = dc.e[pc];
  if (e !== null && dc.w[pc] === w) return e;
  const d = decode(w); dc.w[pc] = w; dc.e[pc] = d; return d;
}

// ── one cog ─────────────────────────────────────────────────────────────────
const envN = (k, d) => (typeof process !== 'undefined' && process.env && process.env[k] !== undefined) ? +process.env[k] : d;
const FQ_FULL = 14, FQ_VIS = 6;                 // (cog_mem_fifo.sv: full at cogs + 6 longs, seen 6 clocks behind the reads)

// ── the hub's random generator (hub_rnd.sv: xoroshiro128** [24,16,37], a step every clock) ──────────────────────
// 64-bit values as [lo, hi] uint32 pairs. State r = { t, s: [s0lo, s0hi, s1lo, s1hi], seeds: [{ t, d, s }] }: s is
// the registers during clock t. x(t) (what the cogs and pins see at clock t) = 9 * rotl(5 * s0(t - 2), 7).
// Timing (bench58 on silicon): a GETRND at cog clock c.t reads x(c.t + RND_GET); a pin's noise bit at pin-log clock
// t is from x(t - RND_PIN); a HUBSET seed takes effect at its clock + RND_SEED.
const RND_GET = envN('P2_RND_GET', 0), RND_PIN = envN('P2_RND_PIN', 5), RND_SEED = 0;
const RND_COG = [[15,42,25,61,90,74,32,38,107,9,86,2,69,72,111,23,62,19,45,95,81,6,115,88,78,27,104,114,48,98,75,52],[53,60,12,29,33,92,123,54,110,49,30,44,103,21,56,68,67,121,63,35,119,20,77,105,36,82,80,37,58,71,0,65],[25,103,13,33,122,66,60,84,40,8,17,53,110,7,78,113,80,32,5,19,34,92,67,127,109,61,93,73,123,62,121,100],[94,43,105,74,18,65,37,12,88,56,54,68,35,86,44,6,11,106,90,115,50,87,15,64,21,95,119,116,102,91,47,112],[5,44,94,6,0,96,47,43,115,86,53,27,121,90,29,4,116,35,88,106,85,81,72,36,113,59,101,76,73,78,28,40],[3,33,127,120,119,16,74,125,95,41,13,98,19,102,62,15,114,7,103,54,45,66,1,20,46,23,112,25,75,124,122,82],[64,84,42,31,35,46,100,67,22,70,68,116,79,109,111,41,30,108,107,124,73,62,17,75,83,121,102,7,85,53,50,113],[72,58,127,1,48,24,61,2,69,33,27,120,12,98,101,39,80,77,10,123,118,28,90,93,82,51,55,104,89,14,23,96]];   // bit k of cog c's word: x[e & 63], inverted when e >= 64 (hub.sv rnd)
const RND_PIN_BYTE = [[64,1,66,67,4,5,70,7],[65,66,3,68,69,70,71,72],[2,67,68,5,6,7,8,73],[3,68,5,6,71,72,9,10],[68,69,6,7,72,9,74,11],[5,70,7,8,9,10,11,76],[6,71,72,9,10,75,76,13],[71,8,73,10,11,12,77,78],[72,9,74,11,12,13,14,79],[73,74,11,12,77,78,79,16],[74,11,12,13,14,79,16,17],[11,12,13,14,79,80,17,18],[12,77,14,79,80,81,18,83],[77,14,79,80,17,82,83,20],[14,79,16,17,18,19,20,21],[79,80,81,82,83,20,85,86],[80,81,82,83,84,85,22,23],[81,82,19,84,21,86,23,88],[18,19,20,21,22,23,24,89],[19,84,21,22,23,24,25,90],[84,21,86,23,88,25,90,91],[85,22,87,24,25,90,91,92],[22,87,24,25,90,27,92,93],[23,24,25,26,27,28,93,94],[24,89,90,91,92,29,30,95],[89,26,27,92,29,30,31,32],[26,91,92,93,94,95,32,97],[91,92,93,30,31,32,33,34],[92,93,94,95,96,97,34,35],[29,94,95,96,33,98,35,100],[30,31,32,97,98,99,100,37],[31,32,97,98,99,36,37,102],[96,33,98,99,36,101,102,103],[33,34,35,100,37,102,39,40],[34,99,100,101,102,39,40,41],[99,36,101,102,39,104,41,42],[36,37,102,39,40,41,42,43],[37,38,103,104,105,106,107,44],[38,103,104,41,42,107,108,45],[103,104,105,106,43,108,45,46],[104,105,106,107,44,45,46,47],[105,42,107,44,45,46,47,112],[42,107,108,45,46,111,112,49],[107,44,45,110,111,48,113,50],[44,45,46,111,48,49,114,115],[45,46,111,112,49,114,115,52],[46,47,112,113,50,51,116,117],[111,48,113,50,115,116,53,118],[112,113,50,51,116,53,54,55],[113,114,51,116,53,54,119,120],[114,115,116,117,118,119,120,121],[51,52,53,118,55,56,57,122],[116,53,118,55,56,121,58,123],[117,118,119,120,57,122,123,60],[118,119,120,57,58,123,60,125],[119,56,57,58,123,124,61,62],[56,121,58,59,124,125,62,127],[57,122,123,60,61,62,63,64],[58,59,124,61,62,127,0,1],[123,124,61,126,127,0,65,2],[124,61,62,127,0,1,2,3],[125,126,127,0,1,66,3,68],[126,127,64,65,66,3,68,69],[127,64,65,66,67,4,5,6]];   // bit k of pin p's 8 random bits (the smart DAC noise / dither modes): x[e & 63], inverted when e >= 64 (hub.sv pin_rnd)
const RND_PIN_INV0 = 0x1a33a793, RND_PIN_INV1 = 0xf8f78b89;    // pin p's noise bit is x[p], inverted where these are set (hub.sv pin_rnd[p * 8])
const rl64 = (lo, hi, k, o) => {                       // rotate [lo, hi] left by k into o
  if (k >= 32) { const t = lo; lo = hi; hi = t; k -= 32; }
  if (k) { const l = ((lo << k) | (hi >>> (32 - k))) >>> 0, h = ((hi << k) | (lo >>> (32 - k))) >>> 0; lo = l; hi = h; }
  o[0] = lo >>> 0; o[1] = hi >>> 0; return o;
};
const RT = [0, 0], RU = [0, 0];
function rndStep(s, seed) {                             // one clock forward (seed: HUBSET's D[30:0] on this clock, or -1)
  const xl = (s[0] ^ s[2]) >>> 0, xh = (s[1] ^ s[3]) >>> 0;
  rl64(s[0], s[1], 24, RT);
  const n0 = (RT[0] ^ xl ^ (xl << 16)) >>> 0, n1 = (RT[1] ^ xh ^ ((xh << 16) | (xl >>> 16))) >>> 0;
  rl64(xl, xh, 37, RU);
  s[0] = n0; s[1] = n1; s[2] = RU[0]; s[3] = seed >= 0 ? (0x80000000 | seed) >>> 0 : RU[1];
}
function rndBack(s) {                                   // one clock back (not across a seed)
  rl64(s[2], s[3], 27, RU); const xl = RU[0], xh = RU[1];
  const tl = (s[0] ^ xl ^ (xl << 16)) >>> 0, th = (s[1] ^ xh ^ ((xh << 16) | (xl >>> 16))) >>> 0;
  rl64(tl, th, 40, RT);
  s[0] = RT[0]; s[1] = RT[1]; s[2] = (xl ^ RT[0]) >>> 0; s[3] = (xh ^ RT[1]) >>> 0;
}
// jumps of 2^k clocks (k >= RJ0), as 128 x 128 bit matrices over GF(2): row i is where state bit i goes
const RJ0 = 10, RJ = [];
function rndJumpMat(k) {
  while (RJ.length <= k - RJ0) {
    const j = RJ.length, m = new Uint32Array(128 * 4);
    for (let i = 0; i < 128; i++) {
      let v;                                            // (2^k clocks = 2^(k-1) twice)
      if (!j) { v = [0, 0, 0, 0]; v[i >>> 5] = (1 << (i & 31)) >>> 0; for (let n = 0; n < (1 << RJ0); n++) rndStep(v, -1); }
      else { v = Array.from(RJ[j - 1].subarray(i * 4, i * 4 + 4)); rndApply(RJ[j - 1], v); }
      m.set(v, i * 4);
    }
    RJ.push(m);
  }
  return RJ[k - RJ0];
}
function rndApply(m, s) {
  let a = 0, b = 0, c = 0, d = 0;
  for (let w = 0; w < 4; w++) for (let v = s[w]; v; v &= v - 1) { const i = (w << 5) | (31 - Math.clz32(v & -v)), r = i * 4; a ^= m[r]; b ^= m[r + 1]; c ^= m[r + 2]; d ^= m[r + 3]; }
  s[0] = a >>> 0; s[1] = b >>> 0; s[2] = c >>> 0; s[3] = d >>> 0;
}
const rndNew = boot => ({ t: 0, s: boot ? [boot[0] >>> 0, boot[1] >>> 0, boot[2] >>> 0, boot[3] >>> 0] : [1, 0, 0, 0], s0: boot ? [boot[0] >>> 0, boot[1] >>> 0, boot[2] >>> 0, boot[3] >>> 0] : null, seeds: [], x: [0, 0], xt: -1 });   // (boot: where a real chip's noise left it, setRndBoot)
function rndSeed(r, t, d) {                             // HUBSET seed on clock t
  let i = r.seeds.length; while (i && r.seeds[i - 1].t >= t) i--;
  r.seeds.length = i;                                   // (a seed again at or before a later one: that one is replaced)
  rndGo(r, t); r.seeds.push({ t, d, s: r.s.slice() }); r.xt = -1;
}
function rndGo(r, t) {                                  // move the state to clock t
  if (t === r.t) return;
  const sd = r.seeds;
  if (t < r.t) {
    let k = sd.length - 1; while (k >= 0 && sd[k].t >= t) k--;   // (the last seed before t: never step back over a seed)
    const base = k >= 0 ? sd[k] : null, bt = base ? base.t : 0;
    if (r.t - t <= 4096 && !(k + 1 < sd.length && sd[k + 1].t < r.t)) { while (r.t > t) { rndBack(r.s); r.t--; } return; }
    if (base) { r.s = base.s.slice(); r.t = bt; } else { r.s = (r.s0 || [1, 0, 0, 0]).slice(); r.t = 0; }
  }
  for (;;) {                                            // forward, seed by seed
    let k = 0; while (k < sd.length && sd[k].t < r.t) k++;
    const nx = k < sd.length && sd[k].t < t ? sd[k] : null, end = nx ? nx.t : t;
    let g = end - r.t;
    while (g >= (1 << RJ0)) { const e = Math.min(52, Math.floor(Math.log2(g))); rndApply(rndJumpMat(e), r.s); g -= 2 ** e; r.t += 2 ** e; }
    while (r.t < end) { rndStep(r.s, -1); r.t++; }
    if (!nx) return;
    rndStep(r.s, nx.d); r.t++;
  }
}
const R5 = [0, 0];
function rndX(r, t) {                                   // x at clock t, [lo, hi]
  if (r.xt === t) return r.x;
  if (t < 2) { r.x[0] = 0; r.x[1] = 0; r.xt = t; return r.x; }
  rndGo(r, t - 2);
  const s0 = r.s[0], s1 = r.s[1];
  let l = s0 * 5, h = ((s1 * 5) + Math.floor(l / B32)) >>> 0; l >>>= 0;   // 5 * s0 (s1 * 5 < 2^35: exact)
  rl64(l, h, 7, R5);
  l = R5[0] * 9; h = ((R5[1] * 9) + Math.floor(l / B32)) >>> 0; l >>>= 0;
  r.x[0] = l; r.x[1] = h; r.xt = t; return r.x;
}
function rndCogWord(x, id) {
  const m = RND_COG[id & 7]; let v = 0;
  for (let k = 0; k < 32; k++) { const e = m[k], b = e & 63; v |= ((((b < 32 ? x[0] >>> b : x[1] >>> (b - 32)) & 1) ^ (e >>> 6)) << k); }
  return v >>> 0;
}
class Cog {
  constructor(p2, id) {
    this.p2 = p2; this.id = id;
    this.reg = new Uint32Array(512); this.lut = new Uint32Array(512);
    this.stack = new Uint32Array(8);
    this.running = false; this.t = Infinity;
    this.dacSer = -1; this.dacSerW = 0; this.cscMemo = null;   // (dacLevelInto's / cscRange's last results)
    // every property a cog may get later, declared now (undefined, as if absent) so that all cogs keep one shape and
    // the engine's property lookups in step() and the handlers stay monomorphic (8 cogs ran ~2.5x slower otherwise).
    // Named stores, not a loop: properties added by computed name put the object in the engine's slow dictionary mode
    this.hubStart = undefined; this.dbgIjmp = undefined; this.justBack = undefined; this.trapClr = undefined;
    this.trapHit = undefined; this.trapScan = undefined; this.se = undefined; this.pat = undefined;
    this.intSel = undefined; this.intStall = undefined; this.intStallT = undefined; this.intIdleT = undefined;
    this.intPendT = undefined; this.intTrig = undefined; this.intEntered = undefined; this.atnT = undefined; this.qmt = undefined; this.qmtT = undefined;
    this.lutEv = undefined; this.prevStart = undefined; this.altDUsed = undefined; this.brMid = undefined;
    this.lastSetq = undefined; this.dbgSaved = undefined; this.dbgRegs = undefined; this.dbgRegSrc = undefined;
    this.altNmask = undefined; this.stepArmed = undefined; this.ff = undefined; this.fbwList = undefined; this.fq = undefined;
    this.pix = undefined; this.brkCode = undefined; this.cy = undefined; this.cscRg = undefined; this.ci = undefined;
    // (v247: these thirteen had come since and were not here - a Spin2 program ran at 19 MHz where it now runs at 45.
    // tests/shape-checks.js fails when a field is missing from this list or from P2's.)
    this.intLeftT = undefined; this.xbRan = undefined; this.lastCyc0 = undefined; this.hxSet = undefined; this.lastBr = undefined;
    this.dbgWhy = undefined; this.dbgFrom = undefined; this.hxTo = undefined; this.intForce = undefined; this.xrlList = undefined;
    this.xacc = undefined; this.hxStale = undefined; this.piv = undefined; this.profPend = undefined; this.profA = undefined;      // (the last two: the profiler's)
    this.rdRec = { a: 0, size: 0, r: 0, w: 0, ts: 0.5, nw: false };      // (what pendRd points at while a hub read waits for its slot)
    this.cq = undefined; this.cqHist = undefined; this.cfrq = undefined; this.setdacs = undefined;
    this.hdmi = undefined; this.hdmiRev = undefined; this.cmod = undefined; this.cscT = undefined;
    this.cscPh = undefined; this.cscOnAt = undefined; this.cscStaleOut = undefined; this.cscPipe = undefined;
    this.intSelT = undefined; this.pendXfi = undefined; this.xmtT = undefined; this.xOut = undefined;
    this.xDac = undefined; this.scpSel = undefined; this.scpHist = undefined; this.xFin = undefined;
    this.clog = undefined; this.clog0 = undefined;
    this.intLog = null; this.int0 = null;            // (and INT1..3's states: [clock, j, state] flat, int0 the states when the log begins - intNote)
    this.evLog = null; this.evFrom = 0;             // the Events window's strip: the flags' set / clear clocks while watched (trapClear, sysWatch)
    this.ffLog = null; this.ffFrom = 0;              // the FIFO window's strip: its uses while watched (fifoUse)
    this.exLog = null; this.exFrom = 0;              // the Executor window's strip: its instructions while watched (P2.step)
    this.ffT = -1; this.ffA = 0; this.ffN = 0;       // the FIFO's last use: clock, hub address, bytes (the FIFO window)
    this.ffRdy = 0;                                  // a no-wait RDFAST's first long is in from this clock (rf)
    this.reset();
  }
  reset() {
    this.pc = 0; this.c = 0; this.z = 0; this.stack.fill(0);
    this.skip = 0; this.skipf = false; this.skipDepth = 0; this.skCancel = false; this.skAdv = 0; this.skSetK = 0; this.skSetD = 0; this.skAlt = 0; this.skAltOk = false;
    this.augS = -1; this.augD = -1;
    this.altD = -1; this.altS = -1; this.altR = -1; this.altW = -1; this.altHi = -1; this.altN = -1; this.nextS = null;
    this.q = 0; this.qFresh = false; this.q2 = false;
    this.rep = null; this.pendRd = null; this.intState = null; this.xq = null; this.xhist = []; this.xh0 = 0; this.xDueC = -Infinity; this.xmtList = [];   // (xh0: the first command in xhist not finished yet, xFlush)
    this.fifo = 0; this.fifoW = false; this.ffT = -1; this.ffA = 0; this.ffN = 0; this.ffRdy = 0;
    this.fq = { on: 0, nx: 0, nr: 0, np: 0, wi: 0, r: new Float64Array(32).fill(-1e15), cap: undefined, ra: undefined, qa: undefined, cache: undefined };   // (v247: one shape, as Cog)   // (the FIFO's own hub reads: P2.prototype.fqRun)
    this.xfrq = 0x80000000; this.stream = null; this.xFin = [];   // (xFin: captures to write once the other cogs catch up)
    // (the streamer's instructions, for the Streamer window's replay: P2.prototype.xLog; xrec: its FIFO data while watched)
    this.xlog = []; this.xlogLost = -1; this.xgen = (this.xgen || 0) + 1; this.xrec = this.xrec ? new Map() : null; this.xrecFrom = 0;
    // (the converter's instructions, for the Colour converter window's replay: P2.prototype.cLog; clog0: the settings
    // before the log's first entry, [SETCMOD's D, cy, ci, cq, cfrq], null = all zero)
    this.clog = []; this.clog0 = this.cy || this.ci || this.cq || this.cfrq ? [0, this.cy >>> 0, this.ci >>> 0, this.cq >>> 0, this.cfrq >>> 0] : null;
    // for the source-level debugger: where each register / LUT long was loaded from in hub (-1 = unknown),
    // and the address of the last bytecode XBYTE fetched
    if (!this.regSrc) { this.regSrc = new Int32Array(512); this.lutSrc = new Int32Array(512); }
    if (this.wwR === undefined) { this.wwR = null; this.wwL = null; } this.wwPc = 0; if (!this.hwA) { this.hwA = new Uint32Array(32); this.hwW = new Uint32Array(32); this.hwN = new Uint32Array(32); this.hwS = new Float64Array(32); } this.hwS.fill(0);      // (v263: this cog's watched registers and LUT longs - kept over a restart; the PC of the instruction under way; its last hub writes: 32 places by address - the long's address, its value before and after, the write's number)
    this.regSrc.fill(-1); this.lutSrc.fill(-1); this.bcAddr = -1; this.bcNew = false;      // streamer NCO (one sample per clock) and a capture in progress
    this.cordic = []; this.qx = 0; this.qy = 0; this.gotX = this.gotY = false;
    this.qf = -1; this.qinv = 0;   // (qf: the command the pair's result is of;cog.sv qinv: the commands this run of the cog started whose results are not out yet - startCog)
    // (the CORDIC window's strip, P2.prototype.sysSpan: every command [instruction clock, slot clock, out clock, f, x, y, row]
    // and every GETQX / GETQY [instruction clock, the clock it had its value, 0 X / 1 Y, 1 = QMT], flat; qcut: the
    // rings have dropped their oldest)
    this.qlog = []; this.qrd = []; this.qcut = false;
    this.ct =[0, 0, 0, 0]; if (!this.ctAt) this.ctAt = [0, 0, 0, 0];   // (cog.sv ctN_value: 0 at power-up and kept over a restart: true until the first ADDCT)
    if (this.bootSe === undefined) this.bootSe = false;                  // (cog 0 after a chip reset: SE1's flag as the boot ROM left it, set, until it is first cleared - kept over a restart, P2.load)
    this.atn = false; this.waitAtn = false;
    this.xb = 0; this.xbOne = -1; this.xbTake = -1; this.xbMode = null; this.luts = 0; this.lutIn = null; this.xlutQ = 0; this.xlutHit = null; this.lutClash = 0;      // (LUT sharing against the streamer: lutShared, xLut)
   
    this.pfA = -1; this.wtry = -1; this.wFrom = 0; this.wDead = Infinity; this.pfW = 0; this.pf2A = -1; this.pf2W = 0; this.hxOff = 0; this.hxArm = 0; this.hxEat = -1; this.hxEatN = 4; this.skFree = 0; this.noIntAt = -1;
    this.inDebug = false; this.debugPending = null; this.brkCond = 0; this.dbgShowPins = 0; this.dbgRet = 0; this.dbgStatus = 0;
    this.reg[0x1FA] = this.reg[0x1FB] = this.reg[0x1FC] = this.reg[0x1FD] = 0;
    this.instructions = 0;
    // SETSCP: the selection (D[6:2]) and its history [[clock it takes effect, sel, the bus held while off]] (scpSig)
    this.scpSel = 0; this.scpHist = [[-Infinity, 0, 0]];
  }
}

// ── the chip ────────────────────────────────────────────────────────────────
class P2 {
  constructor() {
    // (one shape from the start, as Cog)
    this.hubOld = undefined; this.dacNow = undefined; this.dacFs = undefined; this.dacLog = undefined; this.adcChgT = 0;
    this.dacLo = undefined; this.dacHi = undefined; this.dacR = undefined; this.dacSer = undefined; this.dacRc = null; this.dacDyn = null; this.dacAdcO0 = 0; this.dacAdcO1 = 0;
    this.pinsDrive = undefined; this.pinQ = undefined; this.paused = undefined; this.br = undefined; this.again = false; this.wRetry = false; this.selfStart = false; this.exKind = 0; this.popV = 0;
    this.dacTotal = undefined; this.cscStalePending = undefined; this.xFlushing = undefined; this.xLo = 0; this.xHi = 0;
    this.waveFlushed = undefined; this.logRewritten = undefined; this.logDropped = undefined; this.waveBusy = undefined;   // (flushWaves, recordPins: declared here, as everything else)
    // (v247: fourteen that had come since - see Cog; tests/shape-checks.js)
    this.blkRd = undefined; this.fqCaps = undefined; this.hubLock = undefined; this.hxAny = undefined; this.inRun = undefined;
    this.lastT = undefined; this.exAdv = undefined; this.brLate = undefined; this.lockAt = undefined; this.lockWc = undefined;
    this.wires = undefined; this.wireOf = undefined; this.padCatching = undefined; this.dacPend = undefined;
    // (what the thread and the set-up calls put on the chip: the debugger's watch, the profile, the sinks, the memories, the add-ons)
    this.wwAny = false; this.wwIn = false; this.wwStop = false; this.wwHub = null; this.onWW = null; this.wwLog = false; this.wwSeq = 0;      // (v263: the write-watch, at its end)
    this.watch = undefined; this.watchIsr = undefined; this.prof = undefined; this.profKey = undefined; this.hdmiSink = undefined; this.cscSink = undefined;
    this.cscSwitch = undefined; this.auSink = undefined; this.auH = undefined; this.auW = undefined; this.auDM = undefined; this.rndBoot = undefined; this.ps = undefined; this.hr = undefined; this.hf = undefined; this.hy = undefined; this.hyBoardBase = undefined;
    this.devs = undefined; this.devPins = undefined; this.fl = undefined; this.sd = undefined; this.sdn = undefined; this.pulls = undefined; this.keepLv = undefined; this.aos = undefined; this.aoFlt = undefined; this.uk = undefined;
    this.aoBad = undefined; this.aoBusy = undefined; this.bbUser = undefined; this.profHit = 0;
    this._ppF = -1; this._ppI = undefined; this._pp = 0;      // (padProp's memory)
    this.waveAt = new Float64Array(64);             // each pin's own output is in the pin log up to this clock, where later than waveFlushed (flushWaves)
    this.histRead = false;                          // a view is reading the past: waveform pins from the pin log (waveLogged)
    this.waveGaps = null;                           // stretches of smart pins' outputs the pin log doesn't have, flat [from, to, pin, ...] (flushWaves)
    this.xDue = -Infinity;                          // the cog clock of the streamers' next pending output (xFlush; run flushes before an instruction at or past it)
    this.circ = null;                               // a breadboard circuit on the pins (setCircuit)
    this.bbThinW = null; this.bbThinV = 0;          // display-only thinned histories of the circuit's nodes wanted ({ id: [seconds a bucket, buckets] }, bbThinWant)
    this.hub = new Uint8Array(HUB_SIZE);
    this.hub32 = new Uint32Array(this.hub.buffer);
    this.cogs = Array.from({ length: 8 }, (_, i) => new Cog(this, i));
    this.locks = new Int8Array(16).fill(-1);      // -1 free; else owner cog
    this.sysLog = []; this.sysEv = []; this.sysCut = false; this.lockSh = new Int8Array(16).fill(-1); this.allocSh = new Uint8Array(16);   // (the Hub window's strip: sysNote)
    this.lockAlloc = new Uint8Array(16); this.lockLast = new Uint8Array(16); this.lockEff = new Float64Array(16); this.lockPrev = new Uint8Array(16); this.lockHist = Array.from({ length: 16 }, () => [[-Infinity, 0]]);
    this.now = 0;
    this.freq = 20_000_000;                         // RCFAST until the program sets the clock
    this.xtal = 0; this.xtalHint = 0; this.xtalFrom = 'default'; this.clkRec = undefined;   // the crystal on XI (v252-pre3): see xtalFor; clkRec: the program's clock record as loaded (one shape: in the constructor)
    this.clkmode = 0;
    this.fcfg = [0b0000000, 0b0100101, 0b1010011, 0b1110110];   // the four input filters, hub.sv fcfg: %TT_BBBBB = samples (2 / 3 / 5 / 8), the CT bit that steps it
    this.hrng = rndNew();                           // the hub's random generator (rndX)
    this.oLoc0 = 0; this.oLoc1 = 0;                 // the pins' out_loc (recordPins)
    this.dacRecT = 0;                               // the clock dacRecord is logging (dacLevelInto)
    this.dacTrace = false;                          // keep the dynamic DAC pins' changes in the DAC log as they come (the worker: the trace)
    this.dacDynT = 0;                               // the DAC log holds the dynamic DAC pins' changes up to here (dacDynFlush)
    this.ext = [0, 0];                              // externally driven pin levels (A, B)
    this.pinsOut = [0, 0]; this.pinsDir = [0, 0]; this.pinsIn = [0, 0];
    this.smart = Array.from({ length: 64 }, (_, pin) => ({ pin, mode: 0, x: 0, y: 0, z: 0, flag: 0, adm: null, dd: null,
      // (v247: every field a smart pin gets in any mode, from the start - 64 pins had 19 shapes between them; tests/shape-checks.js)
      usb: undefined, fh: undefined, txPend: undefined, flt: undefined, tmc: undefined, modeWas: undefined, usbNco: undefined, out: undefined, rb: undefined, scp: undefined,
      sm: undefined, ss: undefined, wv: undefined, im: undefined, busyUntil: undefined, frames: undefined, txl: undefined, uart: undefined, loadAt: undefined, rxq: undefined,
      rxLast: undefined, zc: undefined, snc: undefined, usbPad: undefined, sncKeep: undefined })); this.usbPairs = new Set(); this.pinCfg = null;
    this.log = [];                                  // pin changes: { t, out0, out1, dir0, dir1 }
    this.logUns = false;                            // (an entry went in out of time order: logAt scans instead of a binary search)
    this.logLimit = 200_000;
    this.onLogFull = null;                          // () just before the pin log's oldest quarter is dropped (the worker takes what it hasn't yet)
    this.onSerial = null;                           // (pin, byte) from async serial smart pins
    this.txPendPins = new Set();                    // async transmit pins with a word waiting behind the one being sent (txCommit)
    this.capAny = false;                            // a streamer capture is running in some cog (capSync)
    this.halted = null;
    this.instructions = 0;
    this.secBase = 0; this.clkBase = 0;
    this.debugEnable = 0;                           // cogs with debug interrupts enabled (HUBSET $2xxx_xxNN)
    this.protect = 0; this.cur = null;              // top 16 KB write-protected; the cog executing now
    this.sources = null; this.analogLog = null;     // analog sources on pins (setSource), and when they were set
    this.adcIdeal = envN('P2_ADC_IDEAL', 0) > 0;    // ADC pins as ideal modulators (no feedback lag, no noise)
    // ideal pin timing (setIdeal): no analog delays - the pads' and jumpers' propagation, the receivers' (Schmitt,
    // comparator, feedback), the pins' and jumpers' own capacitance, DAC settling, the ADC's feedback lag, USB edges.
    // The register stages stay (they're the chip's logic), and so does the breadboard's circuit (the user's parts)
    this.ideal = envN('P2_IDEAL', 0) > 0;
    this.adcSpread = 'off'; this.adcSeed = 1; this.adcPar = null;   // per-pin ADC spread (setAdcSpread)
    this.pinPar = null;                             // per-pin input thresholds' shifts (setAdcSpread: PIN_PAR)
    // for the Smart pin window (PinRtl): each pin's commands [t, pin_cmd[33:32], D, ...] and the cogs' DIR / OUT
    // [t, dir0, dir1, out0, out1, ...] as they change; the replayed pins (rtls: every replay, one per watched pin, each
    // { pin, s, from, exact, ... }; rtl: rtls[0] or null, what the hot paths test)
    this.pinCmd = Array.from({ length: 64 }, () => []); this.pinCmdLost = new Float64Array(64).fill(-1);
    this.dirLog = []; this.dirLost = -1; this.rtl = null; this.rtls = []; this.xfrW = null; this.log0 = null;   // (log0: the pin log's first entry, while nothing has been trimmed from it)
    if (ADC_SPREAD0 !== 'off') this.setAdcSpread(ADC_SPREAD0, envN('P2_ADC_SEED', 1));
  }
  // simulated seconds at clock count t (the clock frequency can change during a run)
  seconds(t = this.now) { return this.secBase + (t - this.clkBase) / this.freq; }

  // load an image the way the ROM serial loader does: bytes at hub $00000, then COGINIT #0,#$00000
  load(image) {
    this.hub.fill(0); this.hub.set(P2.rom(), 0x7C000); this.hub.set(image.subarray(0, HUB_SIZE));
    this.clkRec = this.clkRecord();   // (v252-pre3: the program's clock record as loaded - a Spin2 program rewrites $44 as it switches)
    if (!this.clkRec.some(([, f]) => f)) this.clkRec = null;   // (none - a boot: taken at the first clock HUBSET instead, before any rewrite)
    for (const c of this.cogs) { c.running = false; c.t = Infinity; c.reset(); }
    this.waveAt.fill(0); this.waveFlushed = undefined; this.waveGaps = null; this.logRewritten = undefined; this.logDropped = undefined; this.xDue = -Infinity;
    this.hubOld = null; this.blkRd = null; this.fqCaps = false; this.now = 0; this.freq = 20_000_000; this.log = []; this.logUns = false; this.hrng = rndNew(this.rndBoot); this.halted = null; this.secBase = 0; this.clkBase = 0; this.instructions = 0;
    this.fcfg = [0b0000000, 0b0100101, 0b1010011, 0b1110110]; this.locks.fill(-1); this.lockAlloc.fill(0); this.sysLog = []; this.sysEv = []; this.sysCut = false; this.lockSh.fill(-1); this.allocSh.fill(0); this.lockLast.fill(0); this.lockEff.fill(0); this.debugEnable = 0; this.protect = 0; this.hubLock = 0; this.hxAny = false;
    this.pinsOut = [0, 0]; this.pinsDir = [0, 0];
    for (const s of this.smart) Object.assign(s, { mode: 0, x: 0, y: 0, z: 0, flag: 0, usb: null, fh: null, adm: null, txPend: null, flt: null, tmc: 0 }); this.txPendPins = new Set(); this.capAny = false; this.usbPairs = new Set(); this.pinCfg = null; this.adcChgT = 0;
    for (const a of this.pinCmd) a.length = 0; this.pinCmdLost.fill(-1); this.dirLog = []; this.dirLost = -1; this.xfrW = null; if (this.rtls.length) { const pins = this.rtls.map(w => w.pin); this.rtls = []; this.rtl = null; this.rtlWatchSet(pins); }
    this.startCog(0, false, 0, 0, 0);
    // (the ROM's serial loader writes the image with WRFAST #0,#0 / WFBYTE and leaves the FIFO there: the program's GETPTR
    // reads the bytes loaded - PNut's flash loader checksums that many (v154: until then GETPTR read 0 and it hung)
    this.cogs[0].fifo = image.length & 0xFFFFF;
    // (a chip reset: every cog's CT targets are 0 - the events true from the start, cog.sv - but cog 0 ran the boot
    // ROM, whose last ADDCT1 target is still ahead: on silicon CT1 comes 1.88 .. 2.00 M clocks after a DEBUG
    // program's own code starts (bench83; bench81's ct-fresh). In the simulator's clocks, where the boot is short)
    // The ROM's SE1 (its serial pin) is left flagged too: POLLSE1 reads 1 once, a WAITSE1 returns at once
    // (bench83 "fresh": SE1 1, SE2..4 / PAT / FBW / ATN / INT 0; bench81's wait-flags)
    for (const c of this.cogs) { c.ctAt = [0, 0, 0, 0]; c.bootSe = false; if (c.intState && c.trapHit) c.trapHit[4] = Infinity; }
    this.cogs[0].ctAt[1] = P2.BOOT_CT1; this.cogs[0].bootSe = true; if (this.cogs[0].intState) this.cogs[0].trapHit[4] = 0;
    this.recordPins(true); this.log0 = this.log[0] || null;
    if (this.circ && this.circ.pads.length) this.bbRebuild(false);
  }

  // ── hub memory ──
  // 512 KB at $00000-$7FFFF, mirrored at $FC000-$FFFFF (top 16 KB); $80000-$FBFFF is empty: reads 0, writes ignored
  // with HUBSET's write protect on, the top 16 KB is only at $FC000-$FFFFF (writable only inside debug ISRs)
  ha(a) { a &= 0xFFFFF; return a >= 0xFC000 ? a - 0x80000 : a < (this.protect ? 0x7C000 : HUB_SIZE) ? a : -1; }
  rdB(a) { const h = this.ha(a); return h < 0 ? 0 : this.hub[h]; }
  rdW(a) { return this.rdB(a) | (this.rdB(a + 1) << 8); }
  rdL(a) { const h = this.ha(a); if (h >= 0 && !(h & 3)) return this.hub32[h >>> 2]; return (this.rdB(a) | (this.rdB(a + 1) << 8) | (this.rdB(a + 2) << 16) | (this.rdB(a + 3) << 24)) >>> 0; }
  wrB(a, v) { if (this.wwAny && !this.wwIn) return this.wwHubW(a, v, 1); if (this.fqCaps && this.cur) this.fqSync(this.cur.t); if (this.hxAny) this.hxNote(a); const h = this.ha(a); if (h >= 0 && !(this.protect && h >= 0x7C000 && !(this.cur && this.cur.inDebug))) this.hub[h] = v; }
  wrW(a, v) { if (this.wwAny && !this.wwIn) return this.wwHubW(a, v, 2); this.wrB(a, v); this.wrB(a + 1, v >>> 8); }
  // Hub code comes through the FIFO, which has the next longs in it already: a write into the code just ahead of a
  // cog running in hub is not what it executes (bench102 hub-selfmod: a new instruction 1 .. 20 longs after the
  // WRLONG that wrote it did not run, 24 longs after it did). hxNote, before a hub write while any cog runs hub code:
  // the old long is kept for each such cog whose next HX_AHEAD longs hold the address; step runs the kept one.
  // A branch reloads the FIFO (hubBranch drops them).
  hxNote(a) {
    a &= 0xFFFFC;
    for (const c of this.cogs) {
      if (!c.running || c.pc < 0x400 || c.inDebug) continue;
      const d = (a - (c.pc + (c.hxOff | 0))) & 0xFFFFF;          // (c.pc: the instruction after the one running, or the next to run)
      if (d > (P2.HX_AHEAD - 1) * 4) continue;
      if (!c.hxStale) c.hxStale = new Map();
      if (!c.hxStale.has(a)) c.hxStale.set(a, this.rdL(a));
    }
  }
  // a cog's RDxxxx/WRxxxx reaches hub RAM at its hub slot, not when the instruction starts: a write records what the
  // long(s) held before it and when it lands (te); a read sampled at ts before te still sees the old value
  noteWrite(a, size, te) {
    if (!this.hubOld) this.hubOld = new Map();
    const id = this.cur ? this.cur.id : -1;
    for (let k = a & ~3; k < a + size; k += 4) {
      const e = this.hubOld.get(k);
      if (e && e.te > this.now) { e.te = Math.max(e.te, te); e.id = id; continue; }    // an earlier write still pending: keep its old value
      if (e) { e.te = te; e.old = this.rdL(k); e.id = id; }      // (v247+: the long's own note, used again - a new object and a new place in the Map for every write, before)
      else this.hubOld.set(k, { te, old: this.rdL(k), id });
    }
  }
  // another cog's write of this long that lands after clock te (its instruction ran first, its hub slot comes later): it
  // stays, and v is only what a read in between sees (hub_mem.sv; bench94 two-writers). true = v must not be stored
  wrLate(a, v, te) { const e = this.hubOld && this.hubOld.get(a); if (!e || e.te <= te || !this.cur || e.id === this.cur.id || e.id < 0) return false; e.old = v >>> 0; return true; }
  rdAt(a, size, ts) {
    const longAt = k => { const e = this.hubOld && this.hubOld.get(k); return e && ts < e.te ? e.old : this.rdL(k); };
    let v = 0;
    for (let i = 0; i < size; i++) { const b = a + i; v |= ((longAt(b & ~3) >>> ((b & 3) * 8)) & 255) << (i * 8); }
    return v >>> 0;
  }
  wrL(a, v) { if (this.wwAny && !this.wwIn) return this.wwHubW(a, v, 4); if (this.fqCaps && this.cur) this.fqSync(this.cur.t); if (this.hxAny) this.hxNote(a); const h = this.ha(a); if (h >= 0 && !(h & 3)) { if (!(this.protect && h >= 0x7C000 && !(this.cur && this.cur.inDebug))) this.hub32[h >>> 2] = v; return; } this.wrB(a, v); this.wrB(a + 1, v >>> 8); this.wrB(a + 2, v >>> 16); this.wrB(a + 3, v >>> 24); }

  // ── random numbers: the hub's xoroshiro128** [24,16,37] (hub_rnd.sv), stepped every clock from reset (s0 = 1,
  // s1 = 0); x(t) = 9 * rotl(5 * s0(t - 2), 7). Each cog's GETRND sees its own 32 of x's 64 bits (hub.sv rnd[cog],
  // RND_COG) and each pin's OTHER noise bit is x[pin] or !x[pin] (pin_rnd[pin * 8], RND_PIN_INV). The sequence is
  // a function of the clock (any cog may ask about any clock: the state steps either way, jumps for long gaps).
  // HUBSET with D[31] = 1 puts {1, D[30:0]} into s1's top half on its clock. (Silicon starts from wherever its
  // reset and boot left it, so the values differ from a real chip's; the generator, its taps and timing are its.)
  // (v243-pre15; Chip: "the P2 xoroshiro128** starts up in the same state every time. The boot ROM initializes it with
  // thermal noise from an ADC") setRndBoot([4 x uint32]): the generator's 128 bits at clock 0 of every load from now on -
  // the Virtual P2 the person runs gets fresh random ones each Run (vp2.js), as a chip's noise gives it; with none set
  // (a private run, the checks) it starts from s0 = 1 as before, so those repeat exactly. The modelled ADC has no noise
  // of its own, so the ROM's own seeding (a HUBSET with D[31], which replaces 31 of the 128 bits) adds none to this.
  setRndBoot(s) { this.rndBoot = s && (s[0] | s[1] | s[2] | s[3]) ? [s[0] >>> 0, s[1] >>> 0, s[2] >>> 0, s[3] >>> 0] : null; }
  rndAt(t) { return rndX(this.hrng, t); }
  rndCog(id, t) { return rndCogWord(rndX(this.hrng, t + RND_GET), id); }
  rnd() { const c = this.cur; return this.rndCog(c ? c.id : 0, c ? c.t : this.now); }
  // a pin's noise bit at pin-log clock t
  rndPinByte(p, t) {                                   // the pin's 8 random bits at pin-log clock t
    const x = rndX(this.hrng, t - RND_PIN - this.padProp()), m = RND_PIN_BYTE[p]; let v = 0;
    for (let k = 0; k < 8; k++) { const e = m[k], b = e & 63; v |= ((((b < 32 ? x[0] >>> b : x[1] >>> (b - 32)) & 1) ^ (e >>> 6)) << k); }
    return v;
  }
  rndPin(p, t) { const x = rndX(this.hrng, t - RND_PIN - this.padProp());   // (the pads' delay: a clock more at 200 MHz, as for OUT)
     return ((p < 32 ? x[0] >>> p : x[1] >>> (p - 32)) ^ (p < 32 ? RND_PIN_INV0 >>> p : RND_PIN_INV1 >>> (p - 32))) & 1; }

  // ── pins ──
  recordPins(force, tAt) {
    const lagT = this.now + this.pinLag();      // (v247+: worked out once - it was asked for up to five times a change)
    if (tAt === undefined && !this.xFlushing) this.xFlush(lagT);
    if (this.devs) this.devCatchUp(tAt ?? lagT);   // (PSRAMs / the flash: up to here with the pins as they were - v149)
    let d0 = 0, d1 = 0, o0 = 0, o1 = 0;
    const cogs = this.cogs;
    // (each cog's OUT, and its streamer's, counts only where that cog's own DIR is high: cog.sv pin_out = dir & (out | xfr_outp),
    // then ORed across the cogs (bench58: a cog toggling OUT on a pin another cog drives doesn't move it)
    for (let i = 0; i < cogs.length; i++) { const c = cogs[i]; if (!c.running) continue; const r = c.reg, a = r[0x1FA], b = r[0x1FB]; d0 |= a; d1 |= b; o0 |= a & (c.xOut ? r[0x1FC] | c.xOut[0] : r[0x1FC]); o1 |= b & (c.xOut ? r[0x1FD] | c.xOut[1] : r[0x1FD]); }
    d0 >>>= 0; d1 >>>= 0; o0 >>>= 0; o1 >>>= 0;
    { const L = this.dirLog, n = L.length;            // (the Smart pin window's DIR / OUT history, by cog-side clock)
      if (!n || L[n - 4] !== d0 || L[n - 3] !== d1 || L[n - 2] !== o0 || L[n - 1] !== o1) {
        if (n && L[n - 5] === this.now) L.length = n - 5;
        L.push(this.now, d0, d1, o0, o1); if (L.length > 5 * 16384) { if (this.rtl) this.rtlRun(this.now); this.dirLost = L[5 * 8192 - 5]; L.splice(0, 5 * 8192); } } }
    this.dacAdcO0 = o0; this.dacAdcO1 = o1;
    let cfg = this.pinCfg || this.buildPinCfg();
    if (((o0 & cfg.dacAdcCand[0]) >>> 0) !== cfg.dacAdc[0] || ((o1 & cfg.dacAdcCand[1]) >>> 0) !== cfg.dacAdc[1]) cfg = this.buildPinCfg();   // (a DAC pin's own ADC turned on / off by OUT)
    const act = cfg.active, smart = this.smart;
    // a smart pin in an output mode drives its own level
    for (let k = 0; k < act.length; k++) {
      const p = act[k], sp = smart[p];
      if (sp.rb && sp.rb.oh) { const bit = 1 << (p & 31), v = this.rbOut(sp, tAt ?? lagT); if (p < 32) o0 = v ? (o0 | bit) >>> 0 : (o0 & ~bit) >>> 0; else o1 = v ? (o1 | bit) >>> 0 : (o1 & ~bit) >>> 0; }   // (an output mode entered under DIR: the pin.sv port's out_f, smartSetup)
      else if (sp.wv && sp.wv.run && cfg.wave[p]) { const bit = 1 << (p & 31), v = this.waveLevel(sp, this.now); if (p < 32) o0 = v ? (o0 | bit) >>> 0 : (o0 & ~bit) >>> 0; else o1 = v ? (o1 | bit) >>> 0 : (o1 & ~bit) >>> 0; }
      else if (sp.mode && sp.out !== undefined) {
        const bit = 1 << (p & 31);
        if (p < 32) o0 = sp.out ? (o0 | bit) >>> 0 : (o0 & ~bit) >>> 0; else o1 = sp.out ? (o1 | bit) >>> 0 : (o1 & ~bit) >>> 0;
      }
    }
    const tlA = tAt ?? lagT;
    for (let k = 0, ol = cfg.othList; k < ol.length; k++) {   // OTHER: odd pins follow their neighbour's out_loc, even ones put out noise
      const p = ol[k], bit = 1 << (p & 31), q = p - 1;
      const v = cfg.oth[p] === 1 ? 1 ^ ((q < 32 ? o0 >>> q : o1 >>> (q - 32)) & 1) : this.othLevel(p, tlA);
      if (p < 32) o0 = v ? (o0 | bit) >>> 0 : (o0 & ~bit) >>> 0; else o1 = v ? (o1 | bit) >>> 0 : (o1 & ~bit) >>> 0;
    }
    this.oLoc0 = o0; this.oLoc1 = o1;                  // (out_loc, before the pads' inversion: BIT_DAC with OTHER reads it)
    if (cfg.oinv[0] | cfg.oinv[1]) { o0 = (o0 ^ cfg.oinv[0]) >>> 0; o1 = (o1 ^ cfg.oinv[1]) >>> 0; }   // (O: the pad inverts the output)
    // what actually drives each pin: DIR, except that a smart pin's output enable is its TT bit (M[6]), whatever DIR is.
    // (v204) Worked out BEFORE the DAC levels: a DAC pin puts its level out only while it is driven - with the smart
    // pin off, that is DIR ("with TT = 0 and DIR = 0, a DAC pin floats": Chip, 24 Nov 2026; the datasheet's pad
    // schematic: the DAC's output enable is DIR)
    const e0 = ((d0 | cfg.drvOn[0]) & ~cfg.drvOff[0]) >>> 0, e1 = ((d1 | cfg.drvOn[1]) & ~cfg.drvOff[1]) >>> 0;
    const dacMoved = this.dacRecord(tlA, o0, o1, e0, e1);
    if (cfg.adc.length) { this.adcTouch(cfg.adc, tlA); this.adcChgT = tlA; }   // (after the DAC levels: an ADC pin may be jumpered to one)
    // a driven DAC pin reads as its voltage against the input threshold (about half of 3.3 V)
    if (this.dacNow) for (let k = 0, ds = cfg.dacScan; k < ds.length; k++) {
      const p = ds[k], v = this.dacNow[p]; if (Number.isNaN(v) || v < 0) continue;
      const hi = this.dacFs[p] * v / 255 > PIN_VT, bit = 1 << (p & 31);
      if (p < 32) o0 = hi ? (o0 | bit) >>> 0 : (o0 & ~bit) >>> 0; else o1 = hi ? (o1 | bit) >>> 0 : (o1 & ~bit) >>> 0;
    }
    if (!force && !dacMoved && d0 === this.pinsDir[0] && d1 === this.pinsDir[1] && o0 === this.pinsOut[0] && o1 === this.pinsOut[1]) return;
    if (this.circ && this.circ.t > tlA) this.bbRewind(this.circ, tlA);   // (breadboard steps already taken past this change: again)
    const ch0 = (d0 ^ (this.pinsDir ? this.pinsDir[0] : 0)) >>> 0, ch1 = (d1 ^ (this.pinsDir ? this.pinsDir[1] : 0)) >>> 0;
    this.pinsDir = [d0, d1]; this.pinsOut = [o0, o1];
    if ((ch0 | ch1) && this.rtl) this.rtlRun(this.now);
    if (ch0 | ch1) for (let k = 0; k < act.length; k++) { const p = act[k]; if ((((p < 32 ? ch0 : ch1) >>> (p & 31)) & 1) && smart[p].mode) this.smartDir(p, ((p < 32 ? d0 : d1) >>> (p & 31)) & 1, this.now); }
    if (this.pulls) this.pullApply(e0, e1, o0, o1);
    this.pinsDrive = [e0, e1];
    this.pinsIn = [this.inLevels(0, e0, o0), this.inLevels(1, e1, o1)];
    // a cog's OUT/DIR write reaches the pins, and comes back in on INA, PIN_LAG clocks later (silicon: bench3)
    const tl = tAt ?? lagT;
    (this.pinQ || (this.pinQ = [])).push({ t: tl, v: this.pinsIn });      // (pinsIn is a new array at each change and is never written into: no copy)
    if (this.pinQ.length > 64) this.pinQ.splice(0, 32);
    // (v242-pre25, LISTEN: a pin's digital output as sound) a plain pin's change - driven high or not - goes to the
    // thread's sink as it is logged; the pins flushWaves answers for (auW: smart outputs) go from there, edge by edge
    if (this.auSink) { const H = this.auH || (this.auH = [0, 0]), Wm = this.auW || (this.auW = [0, 0]), h = [(o0 & e0 & ~cfg.dacMask[0]) >>> 0, (o1 & e1 & ~cfg.dacMask[1]) >>> 0];
      for (let w = 0; w < 2; w++) { let ch = ((h[w] ^ H[w]) & ~Wm[w] & ~cfg.dacMask[w]) >>> 0; if (ch) { const sec = this.seconds(tl); while (ch) { const q = 31 - Math.clz32(ch); ch = (ch & ~(1 << q)) >>> 0; this.auSink(w * 32 + q, sec, (h[w] >>> q) & 1 ? 3.3 : 0); } } H[w] = h[w]; } }      // (volts; a DAC pin's level comes from auDac)
    if (this.log.length >= this.logLimit) { if (this.onLogFull) this.onLogFull(); this.log.splice(0, this.logLimit >> 2); this.logDropped = (this.logDropped || 0) + (this.logLimit >> 2); }   // (readers keeping an index into the log subtract this)
    if (this.log.length && tl < this.log[this.log.length - 1].t) this.logUns = true;   // (out of time order: logAt scans)
    this.log.push({ t: tl, s: this.seconds(tl), o0, o1, d0: e0, d1: e1, l0: this.oLoc0, l1: this.oLoc1 });
    if (this.devs) this.devNote(tl, e0, e1, o0, o1);
  }
  // pin levels for one port: driven pins show what they drive; an undriven pin follows a pin wired to it (setWires)
  // if that one drives, else the outside level
  inLevels(w, e, o) {
    let v = ((e & o) | (~e & this.ext[w])) >>> 0;
    if (this.wires) for (const [a, b] of this.wires) {
      for (const [x, y] of [[a, b], [b, a]]) {
        if ((x >> 5) !== w) continue;
        const xb = 1 << (x & 31), ey = this.pinsDrive ? (this.pinsDrive[y >> 5] >>> (y & 31)) & 1 : 0;
        if (!(e & xb) && ey) { const lv = ((this.pinsOut[y >> 5] >>> (y & 31)) & 1); v = lv ? (v | xb) >>> 0 : (v & ~xb) >>> 0; }
      }
    }
    return (v & ~(this.pinCfg || this.buildPinCfg()).dacMask[w]) >>> 0;   // DAC pins read 0
  }
  // what recordPins needs from the smart pins' modes, kept until a mode changes (WRPIN, reset: pinCfg = null):
  // the pins with a mode (in order), which are waveform modes, the output enables the TT bit forces, the DAC-mode
  // pins, and the pins dacRecord looks at (a mode, or a DAC level still logged from one)
  buildPinCfg() {
    const active = [], dacScan = [], wave = new Uint8Array(64), drvOn = [0, 0], drvOff = [0, 0], dacMask = [0, 0], adc = [], oinv = [0, 0], dacAdcCand = [0, 0], dacAdc = [0, 0];
    const oth = new Uint8Array(64), othList = [], othDyn = [0, 0], dacDyn = [], dacDynM = new Uint8Array(64);   // (DAC pins whose level changes between pin writes)   // OTHER pins: 1 odd, following a written level; 2 even, noise; 3 odd, following noise or a smart output
    for (let p = 0; p < 64; p++) {
      const m = this.smart[p].mode >>> 0, w = p >> 5, bit = 1 << (p & 31);
      // (a pin leaving ADC mode drops its modulator; a DAC pin whose own ADC can run, smart pin off or a DAC dither mode with
      // TT < %10, runs one while OUT is high: dacAdcBit)
      const dCand = ((m >>> 18) & 7) === 5 && !(((m >>> 1) & 31) > 3 || (!((m >>> 1) & 31) && ((m >>> 6) & 3) >= 2));
      if (dCand) dacAdcCand[w] = (dacAdcCand[w] | bit) >>> 0;
      if (((m >>> 18) & 7) === 4 || (dCand && ((w ? this.dacAdcO1 : this.dacAdcO0) & bit))) { adc.push(p); if (dCand) dacAdc[w] = (dacAdc[w] | bit) >>> 0; } else this.smart[p].adm = null;
      if (m) { active.push(p); if (this.isWave(this.smart[p])) wave[p] = 1; }
      if (m && ((m >>> 1) & 31)) { if ((m >>> 6) & 1) drvOn[w] = (drvOn[w] | bit) >>> 0; else drvOff[w] = (drvOff[w] | bit) >>> 0; }
      if (((m >>> 18) & 7) === 5) dacMask[w] = (dacMask[w] | bit) >>> 0;
      if (padOI(m)) oinv[w] = (oinv[w] | bit) >>> 0;
      if (m || (this.dacNow && !Number.isNaN(this.dacNow[p]))) dacScan.push(p);
      if (m && othOn(m)) {
        const mq = p & 1 ? this.smart[p - 1].mode >>> 0 : 0;
        oth[p] = !(p & 1) ? 2 : othOn(mq) || (smDrive(mq) && smDyn(mq)) ? 3 : 1; othList.push(p);
        if (oth[p] > 1 && ((m >>> 18) & 7) !== 5) othDyn[w] = (othDyn[w] | bit) >>> 0;
      }
      if (((m >>> 18) & 7) === 5) {
        const sm = (m >>> 1) & 31, tt = (m >>> 6) & 3;
        if ((sm >= 1 && sm <= 3) || ((sm >= 4 || tt === 3) && this.locDyn(p))) { dacDyn.push(p); dacDynM[p] = 1; }
      }
    }
    return (this.pinCfg = { active, dacScan, wave, drvOn, drvOff, dacMask, adc, oinv, oth, othList, othDyn, dacDyn, dacDynM, dacAdcCand, dacAdc });
  }
  // jumpers between pins, as on the bench: [[0, 2], [1, 3]]
  setWires(list) { this.wires = (list || []).filter(w => w.length === 2); this.wireOf = new Map(); for (const [a, b] of this.wires) { this.wireOf.set(a, b); this.wireOf.set(b, a); } this.recordPins(true); }
  setInput(pin, level) {
    const w = pin >> 5, bit = 1 << (pin & 31);
    this.ext[w] = level ? (this.ext[w] | bit) >>> 0 : (this.ext[w] & ~bit) >>> 0;
    this.recordPins(true);
  }
  // Clocks from a cog's DRVH/DRVL/OUTx/DIRx to INA showing it: 9, and every pin read is a clock later at clock
  // rates where the pad delay (about 5 ns) reaches a whole clock: padProp() (1 at 200 MHz, 0 at 20 MHz; bench1-3)
  // Pad delays (bench6: streamer recordings at 20, 80, 120, 160 and 200 MHz): reading a pin's level (its own,
  // or another's through the A/B selector) takes about 5.6 ns, a whole extra clock above ~180 MHz; through a
  // jumper about 1.8 ns more (an extra clock from ~135 MHz). Clocks a delay adds at the current clock rate:
  padExtra(ns) { return this.ideal ? 0 : Math.floor(ns * 1e-9 * (this.freq || 0) + 1e-9); }
  // real (false) or ideal (true) pin timing: set before load (a run keeps the timing it started with)
  setIdeal(on) { this.ideal = !!on; }
  // (v247+: remembered for the clock rate and the timing it was worked out at - a pin write asks several times)
  padProp() { if (this._ppF === this.freq && this._ppI === this.ideal) return this._pp; this._ppF = this.freq; this._ppI = this.ideal; return this._pp = this.padExtra(PAD_NS); }
  wireExtra() { return this.padExtra(PAD_NS + WIRE_NS) - this.padExtra(PAD_NS); }
  pinLag() { return 8 + this.padProp(); }
  // the pin levels a read at clock t sees
  pinsInAt(w, t) {
    const q = this.pinQ;
    if (!q || !q.length) return this.pinsIn[w];
    let i = q.length - 1;
    while (i > 0 && q[i].t > t) i--;                   // (cogs run a little out of step, so keep a short history)
    return q[i].v[w];
  }
  inPort(w, tAt) {
    // (v127: not a cog's time when that is not a clock - a cog parked in WAITATN / stopped has t = Infinity, and a pin on
    // the pad solver (a weak drive: bench/hdmi-audio.spin2's 1k5 pins) then sent the solver off to integrate for ever:
    // the page's snapshot, asking with no time, hung the worker about once in seven starts)
    const t = tAt ?? (this.cur && Number.isFinite(this.cur.t) ? this.cur.t : this.now);
    this.xFlush(t);
    let v = this.pinsInAt(w, t);
    const cm = this.circ ? this.circ.inMask[w] : 0;   // (breadboard pins read their nodes)
    const othD = (this.pinCfg || this.buildPinCfg()).othDyn[w];   // (OTHER noise pins: per clock)
    for (let i = 0; i < 32; i++) {
      const sp = this.smart[w * 32 + i];
      if (!sp.mode) { if ((cm >>> i) & 1 || (this.wireOf && this.wireOf.has(w * 32 + i))) { const b = this.levelAt(w * 32 + i, t); v = b ? (v | (1 << i)) >>> 0 : (v & ~(1 << i)) >>> 0; } continue; }
      const pad = (sp.mode >>> 18) & 7;                // ADC and DAC pads read through levelAt (bitstream / 0)
      const b = ((sp.mode >>> 1) & 31) ? this.flagAt(sp, t) : (sp.mode >>> 28) || ((sp.mode >>> 21) & 7) ? this.inAt(w * 32 + i, t) : pad === 4 || pad === 5 || ((cm >>> i) & 1) || ((sp.mode >>> 15) & 0x3F) || ((othD >>> i) & 1) ? this.levelAt(w * 32 + i, t) : (v >>> i) & 1;
      v = b ? (v | (1 << i)) >>> 0 : (v & ~(1 << i)) >>> 0;
    }
    if (this.devs) v = this.devPort(w, t, v);        // (PSRAMs / the flash driving pins: v149)
    return v >>> 0;
  }

  // (v260-pre3; Chip, 22 Dec 2026, asked how a HUBSET-induced reset is handled - it ended the run, "stopped: reset" - and whether it should reboot as
  // silicon does: "Yes, that would be important.") HUBSET with D[31:28] = %0001: THE HARD RESET, taken as the chip takes it - what its reset pin does.
  // Every cog stops and is cleared (its events and CORDIC results too: this is the chip's reset, not a cog's restart), every pin floats and every
  // smart pin is off, the locks, the filter taps, the debug enables and the write protect are as at power-up, the clock is RCFAST, the ROM's 16 KB is
  // at the top of hub again, and cog 0 starts the booter as at power-up (coldBoot's own start): it boots from the flash or the SD card if one
  // answers, else waits on P63 for a serial load. THE REST OF HUB RAM IS LEFT AS IT WAS, AND SO ARE THE COGS' REGISTERS AND LUTs (Chip, 22 Dec 2026: "hub RAM survives reset. So does cog
  // register and LUT RAM." - c.reset() clears neither; cog 0's registers are then the booter's, loaded from the ROM). THE BOOTER STARTS 3 ms LATER (Chip, 22 Dec 2026: a 3 ms reset timer in the silicon starts when a reset releases, and the chip reboots when it finishes). TIME GOES ON: the clock count, the
  // logs, the trace and the devices on the pins carry on (a device is not told of the reset: its pins just float). `at`: the clock it takes hold.
  static RESET_CLOCKS = 60_000;      // 3 ms of RCFAST, taken as 20 MHz
  hardReset(at) {
    const t = at ?? this.now;
    if (this.circ) this.bbSync(this.circ, this.now);
    for (const c of this.cogs) if (c.running) this.stopCog(c.id, t);      // (said in the system log; the streamers, colour modulators and locks let go)
    for (const c of this.cogs) { c.running = false; c.t = Infinity; c.reset(); }
    this.secBase = this.seconds(t); this.clkBase = t; this.freq = 20_000_000; this.clkmode = 0; this.clkRec = null;
    this.hub.set(P2.rom(), 0x7C000); this.hubOld = null; this.blkRd = null;
    this.fcfg = [0b0000000, 0b0100101, 0b1010011, 0b1110110]; this.locks.fill(-1); this.lockAlloc.fill(0); this.lockSh.fill(-1); this.allocSh.fill(0); this.lockLast.fill(0); this.lockEff.fill(0); this.debugEnable = 0; this.protect = 0; this.hubLock = 0; this.hxAny = false;
    this.pinsOut = [0, 0]; this.pinsDir = [0, 0];
    for (const s of this.smart) Object.assign(s, { mode: 0, x: 0, y: 0, z: 0, flag: 0, usb: null, fh: null, adm: null, txPend: null, flt: null, tmc: 0 }); this.txPendPins = new Set(); this.capAny = false; this.usbPairs = new Set(); this.pinCfg = null;
    for (const a of this.pinCmd) a.length = 0; this.pinCmdLost.fill(-1); this.dirLog = []; this.dirLost = -1; this.xfrW = null; if (this.rtls.length) { const pins = this.rtls.map(w => w.pin); this.rtls = []; this.rtl = null; this.rtlWatchSet(pins); }
    for (const c of this.cogs) { c.ctAt = [0, 0, 0, 0]; c.bootSe = false; if (c.intState && c.trapHit) c.trapHit[4] = Infinity; }
    this.startCog(0, false, 0xFC000, 0, 0xFC000, t + P2.RESET_CLOCKS);      // (the chip's 3 ms reset timer, RCFAST: nothing runs and every pin floats till it ends)
    this.resets = (this.resets | 0) + 1; this.resetAt = this.seconds(t);
    this.recordPins(true, t);
    if (this.circ && this.circ.pads.length) this.bbRebuild(false);
  }
  // ── clock (HUBSET) ──
  hubset(v) {
    if ((v >>> 28) === 1) { this.hardReset(); return; }               // hard reset (H.HUBSET takes it itself, with the instruction's clock: this is for any other caller)
    if (v >>> 31) { rndSeed(this.hrng, (this.cur ? this.cur.t : this.now) + RND_SEED, v & 0x7FFFFFFF); return; }   // seed the generator
    // debug enables in bits 7:0; bit 16 write-protects the top 16 KB ($7C000-$7FFFF / $FC000-$FFFFF) from all but debug ISRs
    // (D[17] locks it: every later HUBSET %0010 does nothing, until reset - hub.sv mb_lock; bench103: protect + lock,
    // then HUBSET $2000_0000, and $FC010 was still write protected. Not modelled until v116)
    if ((v >>> 28) === 2) { if (this.hubLock) return; this.debugEnable = v & 0xFF; this.protect = (v >>> 16) & 1; this.hubLock = (v >>> 17) & 1; return; }
    if ((v >>> 28) === 4) { this.fcfg[(v >>> 7) & 3] = v & 0x7F; return; }   // HUBSET %0100: filter D[8:7] takes D[6:0] (hub.sv; bench91 custom)
    if ((v >>> 25) & 0x7F) return;                                     // other hub modes: ignored
    if (this.circ) this.bbSync(this.circ, this.now);   // (the breadboard's steps so far at the old clock rate)
    if (!this.clkRec) { const r = this.clkRecord(); if (r.some(([, f]) => f)) this.clkRec = r; }   // (a program the boot ROM loaded: its record as it first sets the clock - the ROM's own HUBSETs come before any)
    this.clkmode = v;
    this.secBase = this.seconds(); this.clkBase = this.now;
    const sel = v & 3;
    if (sel === 0) this.freq = 20_000_000;                             // RCFAST (about 20 MHz)
    else if (sel === 1) this.freq = 20_000;                            // RCSLOW (about 20 kHz)
    else if (sel === 2) this.freq = this.xtalFor(v);                  // XI: the crystal (v252-pre3: was always 20 MHz)
    else if (!((v >>> 24) & 1)) {
      // (v269-pre6; Chip's Stop program for the real P2, 31 Dec 2026: `hubset #3  'switch to PLL which is disabled (stops the clock)` - and of the list
      // for v269, "do 1 through 4": 3, the Virtual P2 modelling a stopped clock) %SS = 11 TAKES THE CLOCK FROM THE PLL, AND WITH THE PLL OFF (bit 24)
      // THERE IS NO CLOCK: the chip stands still - every cog, every smart pin, every pin as it was - until a reset. It was taken as "crystal x PLL"
      // whatever bit 24 said, so HUBSET #3 ran on at 10 MHz. A program that means to run from the PLL turns it on first (bit 24, with %SS = 00),
      // waits 10 ms, then sets %SS = 11 with the PLL still on: that way never comes here. The run ends and says why (halted: every run loop looks).
      this.halted = 'the clock is stopped: HUBSET chose the PLL as the clock (%SS = 11) while the PLL is off - nothing runs until a reset';
    }
    else {
      const div = ((v >>> 18) & 0x3F) + 1, mul = ((v >>> 8) & 0x3FF) + 1, ppp = (v >>> 4) & 15;
      const post = ppp === 15 ? 1 : (ppp + 1) * 2;
      this.freq = Math.round(this.xtalFor(v) / div * mul / post);
    }
  }
  // ── the crystal (v252-pre3; Christof Eb., the forum #572, 14 Dec 2026: his FlexProp P2XCForth, built for a 25 MHz crystal
  // at 200 MHz, ran at 160 MHz - every crystal was taken as 20 MHz - and a 921600 baud receiver set from its 200 MHz got
  // ~737 kbaud from the Terminal). In this order: the person's choice (Chips…: setXtal), the compiler's XINFREQ for a
  // program compiled here (setXtalHint), the program's own record of the mode it sets and the frequency it expects -
  // PNut's Spin2 keeps them at $40 / $44, FlexProp at $18 / $14: when that mode is this HUBSET's, the crystal follows from
  // the PLL (frequency x divider x post-divider / multiplier) - and else 20 MHz (the P2 Edge).
  setXtal(hz) { this.xtal = hz > 0 ? Math.round(hz) : 0; }
  setXtalHint(hz) { this.xtalHint = hz > 0 ? Math.round(hz) : 0; }
  xtalFor(v) {
    if (this.xtal) { this.xtalFrom = 'setting'; return this.xtal; }
    if (this.xtalHint) { this.xtalFrom = 'compiler'; return this.xtalHint; }
    const im = this.xtalImage(v); if (im) { this.xtalFrom = 'program'; return im; }
    this.xtalFrom = 'default'; return 20_000_000;
  }
  clkRecord() { const L = a => (this.hub[a] | this.hub[a + 1] << 8 | this.hub[a + 2] << 16 | this.hub[a + 3] << 24) >>> 0; return [[L(0x40), L(0x44)], [L(0x18), L(0x14)]]; }
  xtalImage(v) {
    // (the record as the program was loaded, or - a boot from the flash or the card - as it first set the clock)
    for (const [m, f] of this.clkRec || []) {
      if (!f || ((m ^ v) & ~3) || (m & 3) < 2 || (m >>> 25)) continue;
      let x = f;
      if ((m & 3) === 3) { const div = ((m >>> 18) & 0x3F) + 1, mul = ((m >>> 8) & 0x3FF) + 1, ppp = (m >>> 4) & 15; x = f * div * (ppp === 15 ? 1 : (ppp + 1) * 2) / mul; }
      if (x >= 4e6 && x <= 64e6) return Math.round(x / 1000) * 1000;
    }
    return 0;
  }

  // ── cogs ──
  // a cog that stops (or restarts) has its converter / HDMI settings cleared (cog_csc.sv, cog.sv: !ena); the
  // converter's pipeline keeps the word it last held
  cscOff(c) {
    if ((c.cmod || 0) >>> 5 & 3) { cscFreeze(c, Number.isFinite(c.t) ? c.t : this.now); if (this.cscSwitch) this.cscSwitch(this.now + this.pinLag(), c, false); }
    c.cmod = 0; c.cy = 0; c.ci = 0; c.cq = 0; c.cfrq = 0; c.hdmi = 0; c.hdmiRev = 0; c.cscRg = null;
    this.cLog(c, Number.isFinite(c.t) ? c.t : Math.floor(this.now), 0, 0);
  }
  // -- the Hub window's strip (P2.prototype.sysSpan): sysLog, every sys instruction [instruction clock, its sys slot's
  // clock, cog, op (0 HUBSET, 1 COGID, 2 COGINIT, 3 COGSTOP, 4 LOCKNEW, 5 LOCKRET, 6 LOCKTRY, 7 LOCKREL), argument,
  // result]; sysEv, what changed and when [clock, 0 a cog / 1 a lock, which, new, before, alloc new, alloc before] (a
  // cog: running 1 / 0; a lock: its owner, -1 free). Lock changes are found against a copy of the locks (lockSh,
  // allocSh) after each sys instruction and dated the clock after its slot, where hub.sv's lock registers have them --
  sysNote(c, op, arg, res) {
    const slot = c.t + ((P2.SYS_PHASE + c.id - c.t) & 7), L = this.sysLog, E = this.sysEv;
    L.push(c.t, slot, c.id, op, arg, res);
    for (let i = 0; i < 16; i++) {
      const o = this.locks[i], a = this.lockAlloc[i];
      if (o === this.lockSh[i] && a === this.allocSh[i]) continue;
      // (a LOCKTRY whose slot came first takes the lock back from the cog that ran sooner, H.LOCKTRY: that cog never had
      // it - its change comes out of the log and its LOCKTRY's result is 0)
      if (op === 6 && this.lockSh[i] >= 0 && o >= 0 && o !== this.lockSh[i]) {
        for (let k = E.length - 7; k >= 0; k -= 7) if (E[k + 1] === 1 && E[k + 2] === i) { if (E[k + 3] === this.lockSh[i]) { this.lockSh[i] = E[k + 4]; E.splice(k, 7); } break; }
        for (let k = L.length - 12; k >= 0; k -= 6) if (L[k + 3] === 6 && L[k + 4] === i && L[k + 5] === 1) { L[k + 5] = 0; break; }
      }
      E.push(slot + 1, 1, i, o, this.lockSh[i], a, this.allocSh[i]);
      this.lockSh[i] = o; this.allocSh[i] = a;
    }
    if (L.length > 6 * 512) { L.splice(0, 6 * 256); this.sysCut = true; }
    if (E.length > 7 * 512) { E.splice(0, 7 * 256); this.sysCut = true; }
  }
  startCog(id, hubexec, addr, ptra, ptrb, at) {
    const c = this.cogs[id];
    this.sysEv.push(at ?? this.now, 0, id, 1, c.running ? 1 : 0, 0, 0);
    this.releaseLocks(id);
    if (c.intLog && c.intState) for (let j = 1; j <= 3; j++) if (c.intState[j]) this.intNote(c, j, 0, at ?? this.now);   // (a restart: no interrupt pending or running)
    if (c.cmod || c.hdmi) { this.cscOff(c); this.recordPins(true); }
    // (a cog's SETSE settings are not reset by a restart, cog.sv: the new program's POLLSE1 saw the pin the old one
    // had set it on - bench98 restart)
    const keepSe = c.se && c.se.some(Boolean) ? c.se.map(e => e && { cfg: e.cfg, t: -Infinity, stale: 0, scan: undefined }) : null;
    // (v123, bench107 on silicon: the CORDIC's result pair and its "there" marks are reset by the chip's reset only
    // (cog.sv qx_czr / qx_got), and a result still in the pipeline at a restart - or out while the cog was stopped -
    // is taken into the pair all the same. Only the count of results due, qinv, starts at 0: a GETQX before the old
    // result is out returns the pair as it is, with QMT; after a new command it returns the OLD result when that is
    // out. The window's logs stay with them)
    const kq = [c.cordic, c.qx, c.qy, c.qf, c.gotX, c.gotY, c.qlog, c.qrd, c.qcut];
    c.reset();
    [c.cordic, c.qx, c.qy, c.qf, c.gotX, c.gotY, c.qlog, c.qrd, c.qcut] = kq;
    if (!hubexec) for (let i = 0; i < 504; i++) { c.reg[i] = this.rdL(addr + i * 4); c.regSrc[i] = (addr + i * 4) & 0xFFFFF; }   // $000-$1F7
    c.reg[0x1F8] = ptra >>> 0; c.reg[0x1F9] = ptrb >>> 0;
    c.pc = hubexec ? (addr & 0xFFFFF) : 0; c.hubStart = !!hubexec;
    c.running = true;
    // (v123, bench107 self-slot on silicon: a hub-exec start is the FIFO's start at that address - it waits for the
    // address's hub slot, so the first instruction's clock moves by 0 .. 7 with address bits 4:2. Until v123 a flat
    // 25, which bench101 fitted at every phase of the COGINIT - but with one address)
    // (a start between two longs costs what the long's own address does - bench111 unal, v129: a branch there has a clock more)
    if (hubexec) { c.t = (at ?? this.now) + P2.HUB_START; c.t += this.hubBranch(c, c.pc) - (c.pc & 3 ? 1 : 0); }
    else {                                               // warm-boot ROM (cog.sv booti): 3 MOVs, SETQ #$1F7, RDLONG 0,PTRB, JMP
      c.t = (at ?? this.now) + P2.BOOT_PRE;
      c.t += P2.BLK_RD + 504 + this.blkWait(c, ptrb) + 4;
    }
    c.inDebug = false; c.brkCond = 0; c.dbgShowPins = 0; c.dbgIjmp = 0x1F8;
    c.debugPending = (this.debugEnable >>> id) & 1 ? { status: (1 << 23) | (hubexec ? 1 : 0), why: 'coginit' } : null;
    if (keepSe) { this.evInit(c); c.se = keepSe; for (const e of keepSe) if (e) e.t = c.t - EV_VALID; }
  }

  // ── debug interrupt ──
  // Entry: the return state ({C,Z,PC} plus any skip/REP in progress) is held aside, and the cog jumps to $1F8,
  // where ROM saves registers $000-$00F to its hub buffer ($FFF80 - cog*$80), loads $000-$00F from the ISR
  // image 64 bytes above it, and jumps to $000. The ISR ends with JMP #$1FD: ROM restores $000-$00F, RETI0.
  debugEnter(c) {
    const p = c.debugPending; c.debugPending = null;
    c.dbgRet = this.retAddr(c);
    // (v234: the debug interrupt is an interrupt - isr_busy - so the pattern waits as the chip's register has it, unshifted
    // (skGo's skAlt; GETBRK WZ in the debugger reads that), and takes up at the trailing slot of the RETI0: debugExit)
    let go = false; if (c.skAltOk) { c.skip = c.skAlt >>> 0; c.skCancel = false; c.skAdv = 0; c.skAltOk = false; go = true; }
    c.dbgSaved = { skip: c.skip, skipf: c.skipf, skipDepth: c.skipDepth, skCancel: c.skCancel, skAdv: c.skAdv, rep: c.rep, go };
    c.dbgRegs = Int32Array.from(c.reg);                 // the program's registers as it left them (the debugger reuses them)
    c.skip = 0; c.skipDepth = 0; c.skCancel = false; c.skAdv = 0; c.rep = null;
    c.dbgStatus = p.status >>> 0; c.dbgWhy = p.why || ''; c.dbgFrom = p.from ?? -1;   // (why it was entered: the Virtual P2's DEBUG section)
    c.inDebug = true; c.dbgShowPins = 0;
    c.brkCond = 0;                                       // bits L..A clear on entry: a BRK must set the next conditions
    c.pc = c.dbgIjmp ?? 0x1F8; c.pfA = -1; c.pf2A = -1;
  }
  // a debug ISR ends with RETI0, or any CALLD D,INB WCZ: back to IRET0 with its C/Z
  debugExit(c, v) {
    c.c = v >>> 31; c.z = (v >>> 30) & 1; c.pc = v & 0xFFFFF; if (c.pc < 0x400) c.pc &= 0x3FF;
    const sv = c.dbgSaved; c.skip = sv.skip; c.skipf = sv.skipf; c.skipDepth = sv.skipDepth; c.skCancel = !!sv.skCancel; c.skAdv = sv.skAdv | 0; c.rep = sv.rep;
    if (sv.go) this.skGo(c, 0, 0, false, c.pc >= 0x400, false, c.skipDepth, false);
    c.inDebug = false; c.dbgShowPins = 0; c.pfA = -1; c.pf2A = -1; this.br = true;
    c.stepArmed = false; c.justBack = true;
    c.q = 0xF;                                         // (the ROM's way out is SETQ #$0F + RDLONG: Q is $F after any debug interrupt - bench98 restart)
  }
  debugRom(c, pc) {
    const buf = 0xFFF80 - c.id * 0x80;
    if (pc === 0x1F8) {
      for (let i = 0; i < 16; i++) this.wrL(buf + i * 4, c.reg[i]);
      for (let i = 0; i < 16; i++) c.reg[i] = this.rdL(buf + 0x40 + i * 4);
      c.dbgRegSrc = c.regSrc.slice(0, 16);              // (the debugger's own loads must not change where code came from)
      // the ROM (cog.sv, debugi): SETQ #$0F, WRLONG 0,PTRA, SETQ #$0F, RDLONG 0,PTRB, JMP #0, timed as those instructions
      c.t += 2; c.t += P2.BLK_WR + 16 + this.blkWait(c, buf, P2.BLKW_PH);
      c.t += 2; c.t += P2.BLK_RD + 16 + this.blkWait(c, buf + 0x40);
      c.pc = 0; c.pfA = -1; c.pf2A = -1; c.t += 4;
    } else {
      for (let i = 0; i < 16; i++) c.reg[i] = this.rdL(buf + i * 4);
      if (c.dbgRegSrc) c.regSrc.set(c.dbgRegSrc);
      this.debugExit(c, c.dbgRet);
      c.t += 2; c.t += P2.BLK_RD + 16 + this.blkWait(c, buf);   // SETQ #$0F, RDLONG 0,PTRA, then RETI0
      c.t += c.pc >= 0x400 && P2.DBG_HUBRET ? this.hubBranch(c, c.pc) : P2.DBG_EXIT;   // back into hub code: a hub fetch
    }
  }
  releaseLocks(id) { for (let i = 0; i < 16; i++) if (this.locks[i] === id) { this.locks[i] = -1; this.lockNote(i, 0, this.now); } }
  // (v234, tqx41 on silicon: a lock's event is 6 clocks behind the cog's hub slot in which the LOCKTRY / LOCKREL acted - as an
  // interrupt's source it came a whole instruction, or two, later than this had it: it was 2 clocks behind the instruction's start)
  lockNote(i, v, t) { const h = this.lockHist[i]; h.push([t + P2.LOCK_LAG, v]); if (h.length > 64) h.splice(1, 32); }
  // (its SETDACS word and the streamer's DAC / pin words clear with it: cog_xfr.sv, bench90 - a stopped cog's DAC pin read $FF until v111)
  stopCog(id, at) { const c = this.cogs[id]; if (c.running) this.sysEv.push(at ?? this.now, 0, id, 0, 1, 0, 0); c.running = false; c.t = Infinity; this.releaseLocks(id); if (c.cmod || c.hdmi) this.cscOff(c); c.setdacs = 0; c.xDac = null; c.xOut = null; c.stream = null; c.xq = null; this.recordPins(); }
  freeCog() { for (const c of this.cogs) if (!c.running) return c.id; return -1; }

  // run until the simulated clock reaches `until`, or `maxInstructions` have run
  run(until, maxInstructions = Infinity) {
    this.inRun = true;
    try { return this.run1(until, maxInstructions); } finally { this.inRun = false; }
  }
  run1(until, maxInstructions) {
    let n = 0;
    const cogs = this.cogs;
    this.paused = null;
    while (n < maxInstructions && !this.halted) {
      let best = null, bt = Infinity;
      for (let i = 0; i < cogs.length; i++) { const c = cogs[i]; if (c.running && c.t < bt) { best = c; bt = c.t; } }
      if (!best || best.t > until) break;
      this.now = best.t; this.lastT = best.t;
      if (this.watch && (!best.inDebug || this.watchIsr) && this.watch(best, this.instructions + n)) { this.paused = best.id; break; }   // the debugger stops before this instruction (inside the DEBUG interrupt only for a step into it, v142)
      // (the streamers' samples up to this instruction's clock go out first, with the cogs' registers, the hub, the LUT
      // and the pin modes as they were: left to the next flush, they took whatever this instruction and the ones after
      // it wrote, and a pin another cog toggled moved at the streamer's sample clocks - by where a run slice ended. v96)
      if (bt >= this.xDue && XPRE) this.xFlush(Infinity);     // (up to this clock's pin time: xFlush limits it; P2_XPRE=0: as before v96)
      if (this.capAny) this.capSync(bt);
      if (best.exLog) { this.exStep(best); n++; if (this.wwStop) { this.wwStop = false; this.paused = best.id; break; } continue; }   // (an Executor window watches this cog: its instructions go to the log)
      if (this.prof) { this.profStep(best); n++; if (this.wwStop) { this.wwStop = false; this.paused = best.id; break; } continue; }
      this.step(best);
      n++;
      if (this.wwStop) { this.wwStop = false; this.paused = best.id; break; }      // (v263: a watched write that stops - after the instruction that wrote)
    }
    if (this.txPendPins.size) this.txCommitDue();
    if (!this.halted && this.paused === null) this.now = Math.max(this.now, Math.min(until, this.nextTime()));
    this.xFlush(this.now + this.pinLag());          // streamer output so far, for the pin views
    this.instructions += n;
    return n;
  }
  // the Executor window's strip, while it watches the cog (c.exLog, sysWatch): every step [the clock it began, PC, the
  // long there, its clocks (-1: the cog stopped or sleeps in it), the PC after it]. A step is an instruction, or what
  // the cog did in its place: an interrupt's entry, the debugger's ROM
  exStep(c) {
    const t0 = c.t, pc = c.pc, w = (pc < 0x200 ? c.reg[pc] : pc < 0x400 ? c.lut[pc - 0x200] : this.rdL(pc)) >>> 0;
    this.exKind = 0; this.exAdv = 0;
    if (this.prof) this.profStep(c); else this.step(c);
    const L = c.exLog; if (!L) return;
    // (v124, the 6th: what the step was - 0 an instruction that ran, 1 one its condition cancelled, 2 one a SKIP /
    // SKIPF / EXECF / XBYTE pattern cancelled (2 clocks), 3 one SKIPF stepped over for nothing (0 clocks), 4 an
    // interrupt's entry in its place, 5 the debug interrupt's)
    L.push(t0, pc, w, Number.isFinite(c.t) && c.running ? c.t - t0 : -1, c.pc, this.exKind);
    // (v234: what SKIPF steps over behind this instruction - the fetch pointer runs ahead over them, skAdv - is logged at
    // the clock the instruction ends, where the next one begins: kind 3, no clocks)
    if (this.exAdv && this.exKind !== 4 && this.exKind !== 5 && Number.isFinite(c.t)) for (let i = 1; i <= this.exAdv; i++) { const a = (pc + i) & 0x3FF; L.push(c.t, a, (a < 0x200 ? c.reg[a] : c.lut[a - 0x200]) >>> 0, 0, (a + 1) & 0x3FF, 3); }
    if (L.length > 6 * 8192) { L.splice(0, 6 * 4096); c.exFrom = L[0]; }
  }
  // profiling: the clocks each instruction takes (its own cycles plus any waiting: hub slots, WAITxxx, the FIFO),
  // added up per key (profKey(cog): a source line, from the debugger's map) and per cog. A wait that parks the
  // cog is counted when it resumes. prof: Map key -> [clocks, instructions, waitClocks]
  // (v247) and its HITS, the fourth number: the times the line was come to. profKey says so by setting profHit - a
  // Spin2 line when its first bytecode is taken, an assembly line each time its instruction runs.
  profStep(c) {
    const add = (k, clocks, instrs, wait, hit) => { let e = this.prof.get(k); if (!e) this.prof.set(k, e = [0, 0, 0, 0]); e[0] += clocks; e[1] += instrs; e[2] += wait; e[3] += hit; };
    if (c.profPend) { add(c.profPend.k, c.t - c.profPend.t0, 0, c.t - c.profPend.t0, 0); c.profPend = null; }
    this.profHit = 0;
    const k = c.inDebug ? -2 : this.profKey ? this.profKey(c) : -1, t0 = c.t, hit = this.profHit;
    this.step(c);
    if (c.t === Infinity) { c.profPend = { k, t0: t0 + 2 }; add(k, 2, 1, 0, hit); }
    else { const d = c.t - t0; add(k, d, 1, Math.max(0, d - 2), hit); }
  }
  // what the cog's own program sees, even while the debug ISR is borrowing its registers
  userPc(c) { if (!c.inDebug) return c.pc; const pc = c.dbgRet & 0xFFFFF; return pc < 0x400 ? pc & 0x3FF : pc; }
  userRegs(c) { return c.inDebug && c.dbgRegs ? c.dbgRegs : c.reg; }
  srcOf(c) { const pc = this.userPc(c); return pc < 0x200 ? c.regSrc[pc] : pc < 0x400 ? c.lutSrc[pc - 0x200] : pc; }
  nextTime() { let t = Infinity; for (const c of this.cogs) if (c.running && c.t < t) t = c.t; return t; }

  // ── one instruction ──
  step(c) {
    this.cur = c;
    if (c.pendRd) this.finishRead(c);
    if (c.pendXfi) { c.pendXfi = false; this.xfiDone(c); }
    if (c.xFin.length) this.xFinDrain(c);
    // break conditions set by the debugger (BRK D inside the ISR, taking effect after RETI0):
    //   bit 0 MAIN: break after every instruction of the main program (not between AUGx/ALTx/SETQ and the
    //   instruction they modify, nor inside a REP block); bit 10: break before the instruction at D[31:12]
    // Instructions that SKIP/SKIPF/EXECF/XBYTE pass over are never executed, so a step never lands on one: the break
    // comes before the next instruction that will really run.
    if (!c.inDebug && !c.debugPending && c.brkCond && ((this.debugEnable >>> c.id) & 1)) {
      const willSkip = c.skCancel && !(c.intState && (c.intState[1] === 3 || c.intState[2] === 3 || c.intState[3] === 3));
      if ((c.brkCond & 1) && !willSkip) {
        if (c.stepArmed) {
          const shield = c.augS >= 0 || c.augD >= 0 || c.altD >= 0 || c.altS >= 0 || c.altW >= 0 || c.altHi >= 0 || c.altR >= 0 || c.altN >= 0 || c.qFresh || c.rep;
          if (!shield) { c.stepArmed = false; c.debugPending = { status: 0, why: 'main' }; }
        } else c.stepArmed = true;               // the first instruction after RETI0 runs, then the break
      }
      if ((c.brkCond & 0x400) && !willSkip && c.pc === ((c.brkCond >>> 12) & 0xFFFFF) && !c.justBack) c.debugPending = { status: 0, why: 'addr' };
    }
    c.justBack = false;
    if (!c.debugPending && !c.inDebug && this.evBefore(c)) { this.exKind = 4; return; }
    if (c.debugPending && !c.inDebug && !(c.augS >= 0 || c.augD >= 0 || c.altD >= 0 || c.altS >= 0 || c.altW >= 0 || c.altHi >= 0 || c.altR >= 0 || c.altN >= 0 || c.qFresh || c.rep || c.nextS !== null)) { this.debugEnter(c); c.t += 4 + P2.DBG_ENTRY; this.exKind = 5; return; }
    if (c.inDebug && (c.pc === 0x1F8 || c.pc === 0x1FD)) { this.debugRom(c, c.pc);
      // (v234, tqx39 on silicon: the way out of the debug interrupt is one step here, ending in RETI0. An interrupt that
      // waited comes at its END - INT0's state leaves 11 at RETI0's go, the flushed slot runs - never 2 clocks into the step)
      if (!c.inDebug) { c.stepArmed = false; c.justBack = true; c.brMid = -1; c.lastCyc0 = c.t - 2; c.prevStart = c.t - 4; c.lastBr = true; } return; }
    if (c.hxEat === c.pc) { c.hxEat = -1; c.pc = (c.pc + c.hxEatN) & 0xFFFFF; }   // (what an RFxxxx in hub code took out of the stream - a long, a word, a byte: the code goes on behind it, rf)
    const pc = c.pc, hubx = pc >= 0x400; c.wwPc = pc;
    const retry = c.wtry === pc; c.wtry = -1; this.wRetry = retry;      // (the instruction still waiting: its long is out of the FIFO already)
    if (hubx && c.fq.on && !retry) this.fqPop(c, c.t + P2.FQ_HX);   // (hub-exec: the pipeline takes the next long from the FIFO)
    // cog/LUT execution is pipelined: the next instruction is fetched before this one executes, so an
    // instruction that overwrites the register right after it doesn't change what runs next
    let w;
    // (TWO ahead on silicon: bench95 "selfmod" - a MOV into the next instruction and one into the instruction after
    // next both ran the old one; it was one ahead until v111. pf2: the instruction after next, as fetched now)
    if (hubx && !retry && c.hxArm && !--c.hxArm) c.hxOff = (c.hxTo - pc) & 0xFFFFF;   // (a RDFAST in hub code: see H.RDFAST)
    if (c.pfA === pc) w = c.pfW;
    else if (pc < 0x400) w = pc < 0x200 ? c.reg[pc] : c.lut[pc - 0x200];
    else { const fa = c.hxOff ? (pc + c.hxOff) & 0xFFFFF : pc, st = c.hxStale; if (st && st.size) { const o = st.get(fa); if (o !== undefined) { w = o; st.delete(fa); } else w = this.rdL(fa); } else w = this.rdL(fa); }
    if (!hubx) {
      const n = (pc + 1) & 0x3FF, n2 = (pc + 2) & 0x3FF;
      c.pfA = n; c.pfW = c.pf2A === n ? c.pf2W : n < 0x200 ? c.reg[n] : c.lut[n - 0x200];
      c.pf2A = n2; c.pf2W = n2 < 0x200 ? c.reg[n2] : c.lut[n2 - 0x200];
    } else { c.pfA = -1; c.pf2A = -1; }
    const isr = !!(c.intState && (c.intState[1] === 3 || c.intState[2] === 3 || c.intState[3] === 3));
    c.skAltOk = false; c.xbRan = false; const repAt = !!c.rep;
    // (v234) THE FETCH POINTER RUNS AHEAD OVER WHAT SKIPF STEPS OVER: cog.sv's p is the address after this instruction PLUS the
    // instructions the pattern steps over behind it (skAdv, worked out at the instruction before - skGo). So a CALL's return
    // address is past them, and a RELATIVE branch lands that many instructions further on (it is p + offset).
    let adv = 0; if (!hubx && !isr && c.skAdv) { adv = c.skAdv; c.skAdv = 0; } this.exAdv = adv;
    c.pc = hubx ? (pc + 4) & 0xFFFFF : (pc + 1 + adv) & 0x3FF;
    let cost, brAt = -1; c.lastCyc0 = c.prevStart;
    // INSTRUCTION SKIPPING (SKIP / SKIPF / EXECF / XBYTE), v234: AS cog.sv HAS IT (skipb, skipk, skip1, skip_cancel, skips), after
    // the tqx benches on silicon. The pattern is looked at when an instruction is done ("go"), by skGo below, and it says
    // two things: whether the NEXT instruction is cancelled (it goes through the pipeline and costs 2 clocks - skCancel),
    // and how many instructions BEHIND that next one are stepped over for nothing (SKIPF in cog RAM, up to 7 - skAdv).
    // Until v233 each bit waited for its own instruction: right for straight code and for the Spin2 interpreter's
    // patterns but for one (below), wrong where a set bit follows a branch's bit: after a JMP the run of ones was applied
    // to the target (silicon: it is used up on the instructions behind the JMP - the target runs), and the instructions
    // skipped behind a CALL were skipped when it RETURNED, the first of them for 2 clocks (silicon: the return address is
    // already past them). That one is the interpreter's read of a bit field - 2 clocks long, 8 an iteration in some phases.
    // The pattern waits while an interrupt service routine runs (isr_busy).
    if (c.skCancel && !isr) {
      c.skCancel = false; this.exKind = 2; c.lastBr = false;
      c.altD = c.altS = c.altR = c.altW = c.altHi = c.altN = -1; c.qFresh = false;   // (a cancelled instruction takes the ALTx / SETQ before it with it: bench90 skip-alt)
      const lp = this.afterRep(c, pc, hubx); c.t += lp ? this.repHub(c, 2) : 2;
      this.skGo(c, 0, 0, false, hubx, isr, c.skipDepth, false); return;
    }
    // ALTx: alter this instruction's fields
    let rAddr = -1;
    if (c.altW >= 0) { w = c.altW; c.altW = -1; }
    if (c.altHi >= 0) { w = ((w & 0x3FFFF) | c.altHi) >>> 0; c.altHi = -1; }
    c.altDUsed = c.altD >= 0;                         // (a SETQ block access after ALTD steps PTRx by one long only)
    if (c.altD >= 0) { w = ((w & ~(0x1FF << 9)) | (c.altD << 9)) >>> 0; c.altD = -1; }
    if (c.altS >= 0) { w = ((w & ~0x1FF) | c.altS) >>> 0; c.altS = -1; }
    if (c.altN >= 0) { const m = c.altNmask; w = ((w & ~(m << 19)) | ((c.altN & m) << 19)) >>> 0; c.altN = -1; }   // nibble 3 bits, byte 2, word 1
    if (c.altR >= 0) { rAddr = c.altR; c.altR = -1; }
    const qFresh = c.qFresh; c.qFresh = false;
    const e = w >>> 28;
    const retXb = e === 0 && (c.stack[0] & 0xFFFFF) === 0x1FF;   // (cog.sv xbytex: "xbyte likely" - _RET_ with $1FF on top of the stack)
    c.instructions++;
    if (!condTrue(e, c.c, c.z)) {
      // not executed: a pending AUGS / AUGD stays for the next EXECUTED instruction with #S / #D (cog.sv: augsw is
      // kept while !ims, and ims is gated by the condition; v104, from the Verilog - bench81 is not run yet)
      const dn = hubx ? decode(w) : decodeAt(c, pc, w);
      c.nextS = null; this.exKind = 1;
      // BRK triggers the debug interrupt whatever its condition; the condition only gates writing the code
      if (dn.name === 'BRK' && !c.inDebug && ((this.debugEnable >>> c.id) & 1) && (c.brkCond & 0x10)) c.debugPending = { status: ((c.brkCode || 0) << 24) >>> 0, why: 'brk' };
      c.t += this.afterRep(c, pc, hubx) ? this.repHub(c, 2) : 2; if (c.skip) this.skGo(c, 0, 0, false, hubx, isr, c.skipDepth, false); return;
    }
    const d = hubx ? decode(w) : decodeAt(c, pc, w); let skK0 = c.skipDepth;
    if (!d.fn) { cost = 2; this.br = false; }   // (v234: a NOP is no branch - this.br was left as the instruction before had it)
    else {
      this.br = false; this.again = false; this.brLate = false; c.hxSet = false; skK0 = c.skipDepth; c.skSetK = 0;
      const hadS = c.nextS !== null;
      cost = d.fn(this, c, w, d, rAddr < 0 ? (w >>> 9) & 0x1FF : rAddr, qFresh, hubx) || 2;
      if (hadS && c.nextS !== null && d.fn !== H.SCA && d.fn !== H.SCAS && d.fn !== H.XORO32 && d.fn !== H.GETXACC) c.nextS = null;   // (it was for this instruction only)
      if (qFresh && (d.name === 'AUGS' || d.name === 'AUGD' || d.name.startsWith('ALT'))) c.qFresh = true;   // SETQ passes through AUGx / ALTx
      if (e === 0 && !this.br) {
        if ((c.stack[0] & 0xFFFFF) === 0x1FF) { if (d.name === 'SETQ') c.xb = c.q; else if (d.name === 'SETQ2') c.xbOne = c.q; if (d.name === 'SETQ' || d.name === 'SETQ2') c.xbMode = c.q & 0x1FF; }
        // (v245; a user's report, 11 Dec 2026: Roger Loh's PSRAM driver ends its init with  _ret_ push #notify  and
        // stalled here) _RET_ ON A PUSH OR A POP MOVES THE STACK ONCE, NOT TWICE, and the return is to the top AS IT
        // WAS (cog.sv: the jump takes stk[0]; stkx = stk_push ? {stk[6:0], d} : {stk[7], stk[7:1]} - one write):
        //   _ret_ push #x   returns to the old top and leaves x above it (the next return goes to x);
        //   _ret_ pop  d    returns to the value it popped; one level is gone, not two.
        // Before, the push was popped again (a return to x at once) and a pop returned to the level below.
        const one = d.fn === H.PUSH ? c.stack[1] : d.fn === H.POP ? this.popV : -1;
        if (one >= 0 && (one & 0xFFFFF) !== 0x1FF && (c.stack[0] & 0xFFFFF) !== 0x1FF) { if (c.skipDepth) c.skipDepth--; this.jump(c, one); }
        else this.ret(c, false, false);
        cost += 2;
        c.qFresh = false;
      }
      if (this.again) { this.br = false; c.pc = pc; c.skAdv = adv; c.wtry = pc; c.t += 4;      /* (four clocks more at a time, so that cogs waiting on each other do not creep; at the wait's end the clock is set back to the event's own: wFrom) */ c.pfA = -1; c.pf2A = -1; c.lastBr = false; c.brMid = -1; return; }
      if (this.br && !this.selfStart) {               // a branch to hub restarts the FIFO there; to cog/LUT, 4
        c.rep = null; brAt = 2;
        // (hub code fetches through the FIFO: back in cog code it is a read FIFO standing two longs past the last hub
        // instruction - bench94 fifo-call: after a CALL into hub code RFLONG read the long after the one after its RET)
        // (not when the hub instruction before the branch was itself a RDFAST / WRFAST: then the FIFO is where that put it.
        // The Spin2 interpreter's hub routines go back to cog code that way.)
        if (P2.HX_FIFO && hubx && c.pc < 0x400 && !c.inDebug) { if (!c.hxArm && !c.hxSet) { c.fifo = (pc + (c.hxOff | 0) + 8) & 0xFFFFF; c.fifoW = false; c.ff = null; c.ffRdy = 0; } c.hxOff = 0; c.hxArm = 0; }
        if (c.pc < 0x400) { cost = Math.max(cost, 4); brAt = cost - 2; }
        else if ((e === 0 || this.brLate) && cost > 4 && P2.RET_LATE) {
          // (_RET_ on an instruction that takes its time - a hub read or write, a block - into hub code: the branch
          // starts as the instruction ends, bench79; the Spin2 interpreter's LONGFILL returns that way)
          const t0 = c.t, n = cost - 4; c.t += n; cost = n + this.hubBranch(c, c.pc); c.t = t0; brAt = n + 2;
        } else cost = Math.max(cost, this.hubBranch(c, c.pc));
      }
    }
    if (!this.br && this.afterRep(c, pc, hubx)) cost = this.repHub(c, cost);
    if (c.skip || c.skSetK) {
      const kind = c.skSetK | 0; c.skSetK = 0;
      this.skGo(c, kind, c.skSetD >>> 0, this.br, hubx, isr, skK0, e === 0);
      // (the instruction behind a branch is flushed, and has its "go" all the same: cog.sv "don't update on jump, but on trailing
      // instruction". Into hub code the same is done - cog.sv has no such slot there that I can see, but the pattern must line
      // up with the first hub instruction as it did until v233: the Spin2 interpreter's hub routines are entered under one)
      // (after a RETIx that trailing slot is out of the routine: isr_busy is off, and the pattern that waited takes up there)
      if (this.br && c.running) this.skGo(c, 0, 0, false, c.pc >= 0x400, !!(c.intState && (c.intState[1] === 3 || c.intState[2] === 3 || c.intState[3] === 3)), c.skipDepth, false);
    }
    // (v234, tqx10 on silicon: a taken branch is two cycles - the instruction, then the flushed slot behind it, which begins
    // brAt clocks in (2; later when the instruction itself took its time: _RET_ on a hub read) and lasts until the target is
    // there (2 clocks in cog RAM, the FIFO's wait into hub code). An interrupt's CALLD can take that slot's place - from
    // cog code whatever the target; until v233 only where the branch took 4 clocks. Not behind XBYTE: its cycles are not
    // open to interrupts (cog.sv: !xbytex); nor behind a branch out of a REP block (!repa: tq172 on silicon - the Spin2
    // interpreter's CORDIC routines end that way) - there the CALLD waits for the flushed slot to go by; nor behind a
    // branch that carries _RET_ while the stack's top is $1FF, taken or not ("xbyte likely": the interpreter's _RET_ TJNZ - tq155).)
    c.lastBr = this.br; c.lastCyc0 = this.br && brAt >= 0 ? c.t + brAt : c.prevStart;   // (prevStart: where this instruction began - a wait moves c.t)
    c.brMid = this.br && !c.xbRan && !repAt && !retXb && P2.INT_MID && brAt >= 0 && (!hubx && (P2.INT_BRANY || cost === 4) || hubx && P2.INT_HUBMID) ? c.t + brAt : -1;
    // (a cog that restarted itself has its new start clock in c.t already: no branch on top - bench107 self-hub /
    // self-cog on silicon, 16 and 4 clocks sooner than with one)
    // (v234) XBYTE'S TAKE: cog.sv makes XBYTE's get "go && xbyte" - on the returning instruction's LAST clock - and cog_mem.sv
    // acts on a get the clock after (rget is registered). So the long is taken one clock after the instruction that returns
    // into XBYTE is done, WHATEVER it waited for: a hub slot (RDxxxx / WRxxxx), the CORDIC (GETQX), a WAITX. The RFxxxx gets
    // are made on the instruction's first clock (FQ_RF 0). xbTake: that instruction's start; cost holds XBYTE's own 2.
    if (c.xbTake >= 0) { if (c.fq.on) this.fqPop(c, c.xbTake + cost - 2 + P2.FQ_XEK); c.xbTake = -1; }
    if (c.running && !this.selfStart) c.t += cost;
    this.selfStart = false;
  }
  // (v228-pre3) WHAT A HUB READ THAT IS NOT FINISHED YET WILL GIVE (Kaio, 30 Nov 2026: "On a RDXXX instruction the update of the
  // destination variable in the debug view is delayed by one instruction"). RDBYTE / RDWORD / RDLONG leave pendRd and the
  // register and flags are written when the cog's NEXT instruction starts (finishRead: the long is taken as it was at the
  // read's own clock, whatever other cogs wrote since) - so a look between the two instructions saw the register as it
  // was before the read. This says what finishRead will write, without writing (a write to OUTx / DIRx moves pins at the
  // moment it is made, so the read is not finished early): { r: the register or -1, v, w: the instruction, C, Z }, or
  // null when there is none - or when its clock is still ahead of a running cog, which could yet write that long.
  pendView(c) {
    const p = c.pendRd; if (!p || c.inDebug || p.ts > this.nextTime()) return null;
    const v = this.rdAt(p.a, p.size, p.ts);
    return { r: p.nw ? -1 : p.r, v, w: p.w, C: (v >>> (p.size * 8 - 1)) & 1, Z: v === 0 ? 1 : 0 };
  }
  finishRead(c) {
    const { a, size, r, w, ts, nw } = c.pendRd; c.pendRd = null;
    const v = this.rdAt(a, size, ts);
    if (!nw) this.wrReg(c, r, v);
    this.flags(c, w, (v >>> (size * 8 - 1)) & 1, v === 0);
  }
  // a branch into hub RAM: the FIFO restarts at the target and waits for its hub slot (bench13: hub DJNZ loops take
  // 16 clocks, and interrupt entry into a hub handler steps in 8s); one more clock if the target isn't long-aligned
  // (the FIFO restarts there: its first read at the target's slot, and the longs the pipeline has fetched by the
  // first instruction - FQ_PRE of them - are taken before it runs)
  hubBranch(c, a, ph = P2.HB_PHASE) {
    c.hxOff = 0; c.hxArm = 0; c.hxEat = -1; if (c.hxStale) c.hxStale.clear(); this.hxAny = true;
    const w = ((a >>> 2) - (c.t + c.id + ph)) & 7, cost = P2.HB_BASE + w + (a & 3 ? 1 : 0);
    this.fqInit(c, c.t + ph + w + P2.FQ_HB);
    if (c.fq.on) for (let i = P2.FQ_PRE; i > 0; i--) this.fqPop(c, c.t + cost - 1 + P2.FQ_PT - P2.FQ_PS * (i - 1));
    return cost;
  }
  // the pattern as the instructions AHEAD see it (the stepper's marks, the System window): bit 0 is the instruction at PC.
  // c.skip is the chip's register - a clock ahead of that: the instruction at PC is already settled (skCancel) and so are
  // the ones the fast skip steps over behind it (skAdv); c.skip's bit 0 is the one after those. Under a CALL the pattern
  // waits whole: bit 0 is the first instruction after the return.
  skipAhead(c) {
    if (c.skipDepth) return c.skip >>> 0;
    const n = c.skAdv | 0, lo = ((((1 << n) - 1) << 1) | (c.skCancel ? 1 : 0)) >>> 0;
    return (n + 1 >= 32 ? lo : ((c.skip << (n + 1)) | lo)) >>> 0;
  }
  // (v234) cog.sv's skip logic at an instruction's "go". kind: 0 an ordinary instruction (or a cancelled one), 1 SKIP, 2 SKIPF,
  // 3 EXECF / XBYTE (d: the pattern); jump: it branched; k: the call depth as it was before this instruction; retx: it has _RET_.
  // The 136 rows of tqx6 on silicon (JMP absolute and relative, CALL, a SKIPF and a SKIP start, runs past 7) are this.
  skGo(c, kind, d, jump, hubx, isr, k, retx) {
    const skipb = c.skip >>> 0, skipi = kind !== 0, execfx = kind === 3;
    if (!skipi && !skipb) { c.skCancel = false; return; }
    // (what the register holds instead if an INTERRUPT's CALLD takes the next slot - isr_busy at this go: nothing cancelled,
    // nothing stepped over, a new pattern captured whole, a running one not shifted. Whether one comes is known only
    // when the next step begins: intCheck puts this back - skAlt)
    if (!isr) { c.skAlt = skipi ? d >>> 0 : skipb; c.skAltOk = true; }
    const slow = skipi ? kind === 1 : !c.skipf;
    const skip1 = hubx || slow || (kind === 2 && retx) || execfx || (!skipi && k !== 0) || isr;       // only one at a time
    const cancel = (skipi ? !execfx && (d & 1) !== 0 : (skipb & 1) !== 0 && k === 0) && !isr;         // the next instruction is cancelled
    const bx = execfx ? d >>> 0 : skipi ? ((retx || isr) ? d >>> 0 : d >>> 1) : skipb >>> 1;
    let n = 0; if ((bx & 1) && !skip1) { n = 1; while (n < 7 && ((bx >>> n) & 1)) n++; }             // stepped over for nothing behind it
    const upd = skipi || (!jump && k === 0 && !isr);
    if (upd) c.skip = bx >>> n;
    if (skipi) { c.skipDepth = 0; c.skipf = kind !== 1; }
    c.skCancel = !jump && upd && cancel; c.skAdv = jump ? 0 : n;
  }
  // (true: the block loops back in hub-exec)
  // (REP counts the instructions that go through the pipeline - cog.sv repi - not addresses: the ones SKIPF steps
  // over for nothing are not counted, so a block whose end is stepped over ends an instruction later. bench110
  // rep-skipf: REP #4, #3 over SKIPF #%1100 and three ADDs, three more behind, ran them 3 3 0 0 3 1 times. It
  // compared the address with the block's end until v129)
  afterRep(c, pc, hubx) {
    const r = c.rep;
    if (!r) return false;
    if (r.fresh) { r.fresh = false; return false; }   // (the REP itself)
    if (--r.n <= 0) {
      r.n = r.len;
      if (r.count === 0 || --r.left > 0) { c.pc = r.start; return hubx && P2.REP_HUB; }
      else c.rep = null;
    }
    return false;
  }
  // REP in hub-exec: each pass back to the block's start is a branch - the FIFO restarts there (cog.sv: jump <=
  // branch || rept && hubx), where cog-exec loops for free. The block's last instruction then costs what a branch
  // to the start would. (v104, from the Verilog: free before. bench81 is not run on silicon yet.)
  repHub(c, cost) {
    if (cost <= 4) return Math.max(cost, this.hubBranch(c, c.pc));
    const t0 = c.t, n = cost - 4; c.t += n; cost = n + this.hubBranch(c, c.pc); c.t = t0; return cost;
  }

  // ── operands ──
  rdReg(c, a) {
    if (a >= 0x1FE) {
      if (c.inDebug && !c.dbgShowPins) return a === 0x1FF ? c.dbgRet >>> 0 : (c.dbgIjmp ?? 0x1F8) >>> 0;   // IRET0 / IJMP0
      return this.inPort(a - 0x1FE, (this.cur ? this.cur.t : this.now) - 1);   // a register read of INA/INB is a clock ahead of TESTP
    }
    return c.reg[a];
  }
  wrReg(c, a, v) {
    if (a >= 0x1FE && a <= 0x1FF && c.inDebug && !c.dbgShowPins) { if (a === 0x1FF) c.dbgRet = v >>> 0; else c.dbgIjmp = v >>> 0; return; }
    c.reg[a] = v >>> 0;
    if (c.wwR !== null) this.wwRegP(c, a);
    if (a >= 0x1FA && a <= 0x1FD) this.recordPins();
  }
  // ── THE WRITE-WATCH (v263; Chip, 26 Dec 2026, after rogloh's forum post #731: "stop/log on writes to a certain hub address, including knowing which COG
  // wrote it" - "both simulators will be able to stop on value-written-to-hub/cog/LUT(P2-only)") ──
  // wwSet(list): [{ id, space: 'hub' | 'reg' | 'lut', addr, len, unit, cog }] - hub: addr and len in bytes, unit 1 / 2 / 4 (the element a value is compared
  // at); reg / lut: the cog whose RAM it is, addr 0..$1FF, len in longs. Every write BY A COG'S INSTRUCTION IN A RUN that touches a watched place calls
  // onWW(w, cog, addr, was, now) - cog: the one that wrote (a LUT a pair shares: the writer, not the owner), addr: the element written, was / now: its
  // value before and after at the watch's unit. true from it = stop: the run ends after the instruction that wrote (run1). The page's own writes (a value
  // set in the panel, the Memory window) are not a cog's and are not told. A write that leaves the value as it was is a write.
  // wwLog: each cog also keeps its last hub writes - "Hub recently written" - in 32 places chosen by the long's address (c.hwA the address, hwW its value
  // before, hwN after, hwS the write's number, 0 = empty): no search and nothing made at a write, which is what a run can afford at every hub write.
  wwSet(list) {
    this.wwHub = null; for (const c of this.cogs) { c.wwR = null; c.wwL = null; }
    for (const w of list || []) {
      if (w.space === 'hub') { if (!this.wwHub) this.wwHub = new Map(); for (let q = w.addr >>> 2; q <= (w.addr + w.len - 1) >>> 2; q++) { const l = this.wwHub.get(q); if (l) l.push(w); else this.wwHub.set(q, [w]); } }
      else { const c = this.cogs[w.cog]; if (!c) continue; const k = w.space === 'lut' ? 'wwL' : 'wwR', src = w.space === 'lut' ? c.lut : c.reg; if (!c[k]) c[k] = new Map(); w.last = new Uint32Array(w.len);
        for (let i = 0; i < w.len; i++) { const a = (w.addr + i) & 0x1FF; w.last[i] = src[a]; const l = c[k].get(a); if (l) l.push(w); else c[k].set(a, [w]); } }
    }
    this.wwAny = !!this.wwHub || this.wwLog;
  }
  wwRaw(a, n) { let v = 0; for (let i = n - 1; i >= 0; i--) { const h = this.ha(a + i); v = (v << 8 | (h < 0 ? 0 : this.hub[h])) >>> 0; } return v; }
  wwHubW(a, v, n) {
    a &= 0xFFFFF; const c = this.cur;
    if (!c || this.inRun !== true) { this.wwIn = true; if (n === 4) this.wrL(a, v); else if (n === 2) this.wrW(a, v); else this.wrB(a, v); this.wwIn = false; return; }
    const la = a & 0xFFFFC, hl = this.ha(la), ol = hl >= 0 ? this.hub32[hl >>> 2] : 0;
    if (this.wwHub === null) {                                   // the log alone: the common case, kept short (it runs at every hub write of every run)
      this.wwIn = true; if (n === 4) this.wrL(a, v); else if (n === 2) this.wrW(a, v); else this.wrB(a, v); this.wwIn = false;
      const k = (la >>> 2) & 31; c.hwA[k] = la; c.hwW[k] = ol; c.hwN[k] = hl >= 0 ? this.hub32[hl >>> 2] : 0; c.hwS[k] = ++this.wwSeq; return;
    }
    let ws = null, olds = null, els = null;
    this.wwIn = true;
    try {
      for (let q = a >>> 2; q <= (a + n - 1) >>> 2; q++) { const l = this.wwHub.get(q); if (l) for (const w of l) if (w.addr < a + n && w.addr + w.len > a && !(ws && ws.includes(w))) {
        const el = w.addr + Math.floor((Math.max(a, w.addr) - w.addr) / w.unit) * w.unit; (ws || (ws = [])).push(w); (els || (els = [])).push(el); (olds || (olds = [])).push(this.wwRaw(el, w.unit)); } }
      if (n === 4) this.wrL(a, v); else if (n === 2) this.wrW(a, v); else this.wrB(a, v);
      if (ws) for (let i = 0; i < ws.length; i++) if (this.onWW && this.onWW(ws[i], c, els[i], olds[i], this.wwRaw(els[i], ws[i].unit))) this.wwStop = true;
      if (this.wwLog) { const k = (la >>> 2) & 31; c.hwA[k] = la; c.hwW[k] = ol; c.hwN[k] = hl >= 0 ? this.hub32[hl >>> 2] : 0; c.hwS[k] = ++this.wwSeq; }
    } finally { this.wwIn = false; }
  }
  wwRegP(c, a) { const l = c.wwR.get(a); if (!l) return; const now = c.reg[a] >>> 0, by = this.cur || c;
    for (const w of l) { const i = (a - w.addr) & 0x1FF, was = w.last[i]; w.last[i] = now; if (this.inRun === true && this.onWW && this.onWW(w, by, a, was, now)) this.wwStop = true; } }
  wwLutP(c, a, by) { const l = c.wwL.get(a); if (!l) return; const now = c.lut[a] >>> 0;
    for (const w of l) { const i = (a - w.addr) & 0x1FF, was = w.last[i]; w.last[i] = now; if (this.inRun === true && this.onWW && this.onWW(w, by, a, was, now)) this.wwStop = true; } }
  S(c, w) {
    if (c.nextS !== null) { const v = c.nextS; c.nextS = null; return v >>> 0; }
    if ((w >>> 18) & 1) {
      if (c.augS >= 0) { const v = ((c.augS << 9) | (w & 0x1FF)) >>> 0; c.augS = -1; return v; }
      return w & 0x1FF;
    }
    return this.rdReg(c, w & 0x1FF);
  }
  D(c, w) { return this.rdReg(c, (w >>> 9) & 0x1FF); }
  DL(c, w, lb) {         // D that may be immediate (#D) via the L bit
    if (lb >= 0 && ((w >>> lb) & 1)) {
      if (c.augD >= 0) { const v = ((c.augD << 9) | ((w >>> 9) & 0x1FF)) >>> 0; c.augD = -1; return v; }
      return (w >>> 9) & 0x1FF;
    }
    return this.rdReg(c, (w >>> 9) & 0x1FF);
  }
  flags(c, w, C, Z) { if ((w >>> 20) & 1) c.c = C ? 1 : 0; if ((w >>> 19) & 1) c.z = Z ? 1 : 0; }

  // ── branches ──
  jump(c, addr) { c.pc = addr & 0xFFFFF; if (c.pc < 0x400) c.pc &= 0x3FF; this.br = true; }
  retAddr(c) { return ((c.c << 31) | (c.z << 30) | c.pc) >>> 0; }
  // (W: the clock the RAM is written on - a WRLUT's own clock; a SETQ2 block's longs one a clock: rd)
  lutWrite(c, a, v, W) { a &= 0x1FF; c.lut[a] = v; if (c.wwL !== null) this.wwLutP(c, a, c); const o = this.cogs[c.id ^ 1]; if (o && o.luts && o.wwL !== null) { o.lut[a] = v; this.wwLutP(o, a, c); } if (o && o.luts) { if (o.xq || o.xhist.length) this.lutShared(o, a, W === undefined ? c.t : W); o.lut[a] = v; } if (a >= 0x1FC) this.lutNote(c, a, true); }
  // (v259-pre6; Chip, 21 Dec 2026: "What happens when LUT sharing is turned on and one cog is doing the SETQ2+RDLONG to fill the other
  // cog's LUT RAM, but the other cog's streamer is trying to access its LUT at the same time?") THE PAIRED COG'S WRITE WINS. cog.sv:
  // the lookup RAM's port 2 is the streamer's reads' (xfr_lut_e) and the paired cog's writes' (luti_wx); lut_ay = luti_wx ? luti_a : xfr_lut_a -
  // on a clock that has both the write is done, at any address, and the streamer takes what the port gives. hub.sv: luti_e is the
  // pair's luto_e itself, so the write is on the same clock as in the writer's own LUT (its registered copy is the events').
  // WHAT THE PORT GIVES on a clock it writes is not in the Verilog (the RAM is the foundry's; its write-through is off, WTEY 0): TAKEN AS
  // THE LONG IT READ LAST, held - a repeated pixel or sample. MEASURED SO on his P2 Edge, 21 Dec 2026 (bench/lut_clash.spin2).
  // The clocks: a WRLUT's write is at its clock c.t, a block's first at c.t + 7 + its hub wait (cog_mem.sv slow_c[5]) and one a clock on; the
  // streamer reads at its sample's clock + 1 (the replay's lut_e). lutIn: the last 1024 of these writes - when, where, and what was there.
  lutShared(o, a, W) {
    const L = o.lutIn || (o.lutIn = { t: new Float64Array(1024).fill(-Infinity), a: new Uint16Array(1024), v: new Uint32Array(1024), n: 0, max: -Infinity }), i = L.n++ & 1023;
    L.t[i] = W; L.a[i] = a; L.v[i] = o.lut[a]; if (W > L.max) L.max = W;
  }
  // cog c's streamer reads its LUT at a on clock X
  xLut(c, a, X) {
    let v = c.lut[a] >>> 0;
    if (c.luts || c.lutIn !== null) {
      const L = c.lutIn; let clash = false;
      if (L !== null && X <= L.max) { const n = Math.min(L.n, 1024); for (let k = 1; k <= n; k++) { const i = (L.n - k) & 1023, t = L.t[i]; if (t > X) { if (L.a[i] === a) v = L.v[i]; } else { if (t === X) clash = true; if (t < X - 600) break; } } }      // (a long not written yet on that clock is still the old one)
      // (the pair's WRLUT of this very clock has not run yet: it is looked at where it stands)
      if (!clash && c.luts) { const o = this.cogs[c.id ^ 1]; if (o && o.running && o.t === X && !o.inDebug && !o.skCancel && o.pc < 0x400) { const w = (o.pc < 0x200 ? o.reg[o.pc] : o.lut[o.pc - 0x200]) >>> 0; if (condTrue(w >>> 28, o.c, o.z) && decode(w).name === 'WRLUT') clash = true; } }
      if (clash) { c.lutClash++; const H = c.xlutHit || (c.xlutHit = new Map()); H.set(X, c.xlutQ); if (H.size > 4096) H.delete(H.keys().next().value); return c.xlutQ; }
    }
    return c.xlutQ = v;
  }
  lutNote(c, a, wr) {
    // (a write is at the instruction's last clock and its event a clock on: as an interrupt's source it lets one more
    // instruction run than a read's - tqx37 "lut-wr" on silicon; LUT_WLAG)
    const t = c.t + P2.LUT_LAG + (wr ? P2.LUT_WLAG : 0);
    if (!c.intState) this.evInit(c);
    c.lutEv.push({ t, a, wr, other: false }); if (c.lutEv.length > 32) c.lutEv.shift();
    const o = this.cogs[c.id ^ 1];
    if (o && o.running) { if (!o.intState) this.evInit(o); o.lutEv.push({ t, a, wr, other: true }); if (o.lutEv.length > 32) o.lutEv.shift(); }
  }
  push(c, v) { for (let i = 7; i > 0; i--) c.stack[i] = c.stack[i - 1]; c.stack[0] = v >>> 0; }
  pop(c) { const v = c.stack[0]; for (let i = 0; i < 7; i++) c.stack[i] = c.stack[i + 1]; return v; }
  // SKIP/SKIPF/EXECF/XBYTE patterns are suspended while the CALL depth since the pattern began is non-zero:
  // CALL counts up (to 15), RET counts down, and a new pattern starts again from 0
  callDepth(c) { if (c.skip && c.skipDepth < 15) c.skipDepth++; }
  call(c, addr) { this.push(c, this.retAddr(c)); this.callDepth(c); this.jump(c, addr); }
  ret(c, wc, wz) {
    if ((c.stack[0] & 0xFFFFF) === 0x1FF) { this.xbyte(c); return; }   // XBYTE: $1FF stays on the stack
    const v = this.pop(c);
    if (wc) c.c = v >>> 31;
    if (wz) c.z = (v >>> 30) & 1;
    if (c.skipDepth) c.skipDepth--;
    this.jump(c, v);
  }
  // relative/absolute branch target from S (9-bit #S relative, register S absolute, ##S 20-bit relative)
  brTarget(c, w, hubx) {
    if ((w >>> 18) & 1) {
      let off;
      if (c.augS >= 0) { off = sx(((c.augS << 9) | (w & 0x1FF)) & 0xFFFFF, 20); c.augS = -1; }
      else off = sx(w & 0x1FF, 9);
      return (c.pc + (hubx ? off * 4 : off)) & 0xFFFFF;
    }
    return this.rdReg(c, w & 0x1FF) & 0xFFFFF;
  }
  // #A in JMP/CALL/CALLA/CALLB/CALLD/LOC: R = relative
  // (relative: hub exec counts bytes; cog/LUT exec also encodes bytes, i.e. 4 per instruction)
  aTarget(c, w) {
    const a = w & 0xFFFFF;
    if (!((w >>> 20) & 1)) return a;
    const off = sx(a, 20);
    return (c.pc >= 0x400 ? c.pc + off : c.pc + (off >> 2)) & 0xFFFFF;
  }

  // ── XBYTE: fetch a bytecode through the FIFO and EXECF its LUT entry ──
  xbyte(c) { c.xbRan = true;
    let cfg = c.xb;
    if (c.xbOne >= 0) { cfg = c.xbOne; c.xbOne = -1; }
    c.bcAddr = c.fifo; c.bcNew = true;
    const b = this.rdB(c.fifo); if ((c.fifo & 3) === 3 && c.fq.on) { if (P2.FQ_XEND) c.xbTake = c.t; else this.fqPop(c, c.t + P2.FQ_XB); } c.fifo = (c.fifo + 1) & 0xFFFFF;
    c.reg[0x1F6] = b; if (c.wwR !== null) this.wwRegP(c, 0x1F6);      // PA = bytecode
    let base, idx;
    const m = (cfg >>> 2) & 3, alt = (cfg >>> 1) & 1;
    if (m === 0) {                                      // 256 entries, optionally compressed at %BBBB
      base = ((cfg >>> 8) & 1) << 8;
      const th = (cfg >>> 4) & 15;
      idx = (th && (b >>> 4) >= th) ? (th << 4) + ((b >>> 4) - th) : b;
    } else if (m === 1) {
      if (((cfg >>> 4) & 1) === 0) { base = ((cfg >>> 7) & 3) << 7; idx = alt ? b >>> 1 : b & 127; }
      else { base = ((cfg >>> 6) & 7) << 6; idx = alt ? b >>> 2 : b & 63; }
    } else if (m === 2) { base = ((cfg >>> 5) & 15) << 5; idx = alt ? b >>> 3 : b & 31; }
    else { base = ((cfg >>> 4) & 31) << 4; idx = alt ? b >>> 4 : b & 15; }
    const entry = c.lut[(base + idx) & 0x1FF];
    c.reg[0x1F7] = c.fifo; if (c.wwR !== null) this.wwRegP(c, 0x1F7);      // PB = FIFO pointer
    if (cfg & 1) { c.c = (idx >>> 1) & 1; c.z = idx & 1; }
    c.skSetK = 3; c.skSetD = entry >>> 10;      // (XBYTE's last step is an EXECF)
    c.qFresh = false;                                   // the _RET_ SETQ/SETQ2 that got here only set the XBYTE mode
    c.pc = entry & 0x3FF; this.br = true;
    c.t += 4;                                           // 6-clock XBYTE overhead (2 counted by the _RET_)
  }

  // ── hub address operand: #addr, register, or a PTRA/PTRB expression scaled by the access size ──
  // block: a SETQ/SETQ2 block move of `count` longs, where a PTRx index is overridden by the long count (its sign
  // from the encoded index), and a plain PTRx[index] by zero. A ##index20 (AUGS) PTR index is not scaled.
  hubAddr(c, w, size, count = 1, block = false) {
    if (c.nextS !== null) { const v = c.nextS; c.nextS = null; return v & 0xFFFFF; }   // (after SCA / XORO32 / GETXACC: the value is this instruction's S - bench90 sca-next)
    if (!((w >>> 18) & 1)) return this.rdReg(c, w & 0x1FF) & 0xFFFFF;
    let s = w & 0x1FF, aug = -1;
    if (c.augS >= 0) { aug = c.augS; c.augS = -1; }
    if (aug >= 0) {
      const v = ((aug << 9) | s) >>> 0;
      if ((v >>> 23) !== 1) return v & 0xFFFFF;                                  // ##address
      const reg = (v >>> 22) & 1 ? 0x1F9 : 0x1F8, upd = (v >>> 21) & 1, post = (v >>> 20) & 1, n = sx(v & 0xFFFFF, 20);
      const ptr = c.reg[reg];
      if (!upd) return (ptr + (block ? 0 : n)) & 0xFFFFF;
      const delta = block ? (n < 0 ? -1 : 1) * count * size : n;
      c.reg[reg] = ((ptr & 0xFFF00000) | ((ptr + delta) & 0xFFFFF)) >>> 0; if (c.wwR !== null) this.wwRegP(c, reg);
      return (post ? ptr : c.reg[reg]) & 0xFFFFF;
    }
    if (!(s & 0x100)) return s & 0xFF;
    const reg = (s & 0x80) ? 0x1F9 : 0x1F8, upd = (s >>> 6) & 1, post = (s >>> 5) & 1;
    const ptr = c.reg[reg];
    if (!upd) return (ptr + (block ? 0 : sx(s & 0x3F, 6) * size)) & 0xFFFFF;
    let n = sx(s & 0x1F, 5); if (n === 0) n = 16;
    const delta = block ? (n < 0 ? -1 : 1) * count * size : n * size;
    // (the update wraps in 20 bits and leaves PTRx[31:20] alone: bench95 ptr-top, $123F_FFFC ++ = $1230_0000; it carried into them until v111)
    c.reg[reg] = ((ptr & 0xFFF00000) | ((ptr + delta) & 0xFFFFF)) >>> 0; if (c.wwR !== null) this.wwRegP(c, reg);
    return (post ? ptr : c.reg[reg]) & 0xFFFFF;
  }
  hubWait(c, a) { return ((a >>> 2) - (c.t + c.id)) & 7; }
  // ── the FIFO's own hub reads (cog_mem.sv, cog_mem_fifo.sv; bench79 on silicon) ──
  // In read mode (RDFAST, and hub-exec, which fetches through it) the FIFO reads the next long whenever that long's
  // hub slot comes round and it is not full (fast_rd = fast_slot && (rposx || !fifo_full)); the slot of the long
  // after is the next clock, so it reads on consecutive clocks. "Full" is 14 longs counted 6 clocks behind the reads
  // (a read is pushed 5 clocks later): cleared by RDFAST or a branch into hub it takes 19 longs on 19 clocks; later,
  // each time what the program has taken brings the count under 14, a run of about 6. Those reads have priority: a
  // RDxxxx / WRxxxx whose own slot falls on one waits 8 clocks for the slot to come again (slow_rd = !fast_rw && ...).
  // c.fq: nx the clock of the next long's slot, nr longs read, np longs taken, r the last 32 read clocks. Clocks are
  // those of hubWait: an access at c.t with wait w has its slot at c.t + w. Reads are worked out lazily, in order.
  // (f.cap: RDFAST with no block wrap keeps each long as it was when the FIFO read it - f.ra the next long's address,
  // f.qa the longs in it, f.cache their values. A hub write first brings every such FIFO up to its clock, fqSync:
  // bench94 fifo-ahead, the 19 longs after RDFAST read old after being rewritten. Hub was read at the RFxxxx until v111)
  // (watched: the reads the old FIFO still made up to here go to the log first - nothing else would ask for them)
  fqInit(c, ts, ra = -1) { const f = c.fq; if (c.ffLog) { if (f.on && !c.fifoW) this.fqRun(c, c.t - 1); this.ffNote(c, c.t, 7, 0, 0); } f.on = P2.FQ; f.nx = ts; f.nr = 0; f.np = 0; f.wi = 0; f.r.fill(-1e15); f.cap = ra >= 0 && !!f.on; if (f.cap) { this.fqCaps = true; f.ra = ra & 0xFFFFC; f.qa = []; f.cache = new Map(); } }
  fqGot(f) { const a = f.ra; f.cache.set(a, this.rdL(a)); f.qa.push(a); f.ra = (a + 4) & 0xFFFFF; }
  fqSync(t) { let any = false; for (const c of this.cogs) if (c.running && c.fq.cap && c.fq.on) { any = true; this.fqRun(c, t); } this.fqCaps = any; }
  ffB(c, a) { const f = c.fq; if (f.cap) { const e = f.cache.get(a & 0xFFFFC); if (e !== undefined) return (e >>> ((a & 3) * 8)) & 255; } return this.rdB(a); }
  fqRun(c, T) {
    const f = c.fq, r = f.r;
    while (f.nx <= T) {
      const u = f.nx; let young = 0;
      for (let i = 1; i <= 6; i++) if (r[(f.wi - i) & 31] > u - FQ_VIS) young++;
      if (f.nr - young - f.np >= FQ_FULL) return;
      r[f.wi] = u; f.wi = (f.wi + 1) & 31; f.nr++; f.nx = u + 1; if (f.cap) this.fqGot(f);
      if (c.ffLog) this.ffNote(c, u, 2, 0, 0);
    }
  }
  // the FIFO window's strip, while it watches the cog (c.ffLog, sysWatch): [clock, kind, a, n] - 0 RDFAST (a: the
  // address, n: blocks), 1 WRFAST, 2 the FIFO reads a long from the hub, 3 the program takes a long out of it, 4 an
  // RFxxxx / WFxxxx / streamer use (a: the address, n: bytes), 5 FBLOCK, 6 the level where the log begins (a: longs
  // read less longs taken, -1 not known), 7 the FIFO starts afresh (RDFAST, a branch in hub code). Not in clock order: the FIFO's reads are worked out when something asks
  ffNote(c, t, kind, a, n) {
    const L = c.ffLog; L.push(t, kind, a, n);
    if (L.length > 4 * 8192) {
      let lvl = null;
      for (let i = 0; i < 4 * 4096; i += 4) { const k = L[i + 1]; if (k === 0 || k === 7) lvl = 0; else if (k === 1) lvl = null; else if (k === 6) lvl = L[i + 2] < 0 ? null : L[i + 2]; else if (lvl !== null && k === 2) lvl++; else if (lvl !== null && k === 3) lvl--; }
      L.splice(0, 4 * 4096); c.ffFrom = L[0]; L.unshift(L[0], 6, lvl === null ? -1 : lvl, 0);
    }
  }
  // the program takes a long out of the FIFO at clock tp (a hub-exec fetch, RFxxxx or XBYTE crossing into a new long)
  fqPop(c, tp) {
    const f = c.fq;
    if (f.nx < tp) { this.fqRun(c, tp - 1); if (f.nx < tp) f.nx += ((tp - f.nx + 7) >> 3) << 3; }   // (full till now: the slot's next turn)
    if (f.nx === tp) { f.r[f.wi] = tp; f.wi = (f.wi + 1) & 31; f.nr++; f.nx = tp + 1; if (f.cap) this.fqGot(f); if (c.ffLog) this.ffNote(c, tp, 2, 0, 0); }                // (rposx: it reads on the pop's own clock)
    f.np++; if (c.ffLog) this.ffNote(c, tp, 3, 0, 0);
    if (f.cap) { const a = f.qa.shift(); if (a !== undefined && f.qa.indexOf(a) < 0) f.cache.delete(a); }
  }
  fqBusy(c, u) { const f = c.fq, r = f.r; if (f.nx <= u) this.fqRun(c, u); for (let i = 0; i < 32; i++) if (r[i] === u) return true; return false; }
  // a random access with slot wait w: the wait with the FIFO's reads in its way
  fqWait(c, w) { if (!c.fq.on) return w; while (this.fqBusy(c, c.t + w)) w += 8; return w; }
  // (v234) THE SECOND HALF OF A SPANNING ACCESS: a long (or word) across two hub longs is two accesses, the second in the slot
  // of the clock after the first (cog_mem.sv: s + 4 after the first slow_rw, and every slow_rw wants !fast_rw). A FIFO read in
  // THAT slot holds the second half for 8 clocks, as it would the first - only the first slot was asked about, and a Spin2 loop
  // storing to LONG[@x+3] ran 8 clocks an iteration fast against silicon where its bytecodes' refill fell on that clock
  // (a user's HubTimingProbe: 129,168 here, 131,208 on a P2, 255 x 8 less). w: the first half's wait -> the clocks more
  fqSpan(c, w) { if (!c.fq.on) return 0; let x = 0; while (this.fqBusy(c, c.t + w + 1 + x)) x += 8; return x; }
  // a SETQ block of n longs from slot wait w: the clocks lost to the FIFO (each long it takes a slot from waits 8)
  fqBlk(c, w, n) {
    if (!c.fq.on) return 0; let u = c.t + w, extra = 0;
    for (let i = 0; i < n; i++, u++) while (this.fqBusy(c, u)) { u += 8; extra += 8; }
    return extra;
  }
  // SETQ block transfers: like the single access plus a clock per extra long, RDLONG 8 + n + wait, WRLONG 2 + n + wait
  // (bench34 on silicon: 1, 2, 16 and 488 longs at every phase); the phase knobs stay for experiments
  blkWait(c, a, ph = P2.BLK_PH) { return ((a >>> 2) - (c.t + c.id) + ph) & 7; }

  // ── CORDIC ──
  // results are read in order with GETQX/GETQY; a new command retires results already (partly) read
  // A command waits for the cog's hub slot (QMUL .. QEXP take 2 .. 9 clocks) and its result is there 58 clocks after
  // that: QDIV + GETQX back to back take 60 .. 67 by the hub phase (bench79 on silicon; a flat 57 before v95).
  // Returns the clocks the command waited.
  // v105, from cog.sv (qx_czr / qx_got / qinv; not benched): the cog has ONE result pair. Each result that arrives
  // overwrites it and marks X and Y "there"; a new command or the GETQX / GETQY that reads it clears the mark. c.cordic
  // holds the commands still in the pipeline.
  cordic(c, x, y, f = -1) {
    // (v234) THE COG'S NUMBER COUNTS THE OTHER WAY: a CORDIC command goes to the hub as COGINIT and the locks do (hub.sv: cor_ena =
    // sys_e && sys_d[99]) - cog N's turn is when sys reads N, so cog N's turn comes N clocks AFTER cog 0's (sysWait has + c.id).
    // This had - c.id: right in cog 0, where every bench ran; in cog 1 a QMUL / QDIV waited up to 6 clocks wrong. A user's JSON
    // workers (cogs 1 and 2: 2,304 and 512 clocks out in 25 million) and the tq benches run in cogs 1, 2, 3 and 5.
    const w = P2.Q_SLOT ? (P2.Q_PH + c.id - c.t) & 7 : 0;
    this.qSettle(c, c.t + w); c.gotX = c.gotY = false; c.qinv++;
    // (row: the lowest strip row no command still in the pipeline has - a command keeps its row as the strip moves)
    const Q = c.cordic, at = c.t + w + (P2.Q_SLOT ? 58 : 55); let row = 0; for (let i = 0; i < Q.length; i++) if (Q[i].row === row) { row++; i = -1; }
    Q.push({ x: x >>> 0, y: y >>> 0, at, f, row });   // (f: which command, 0 QMUL .. 7 QEXP - for the CORDIC window)
    const L = c.qlog; L.push(c.t, c.t + w, at, f, x >>> 0, y >>> 0, row);
    if (L.length > 7 * 512) { L.splice(0, 7 * 256); c.qcut = true; }
    return w;
  }
  qSettle(c, t) {
    while (c.cordic.length && c.cordic[0].at <= t) { const r = c.cordic.shift(); c.qx = r.x; c.qy = r.y; c.qf = r.f; c.gotX = c.gotY = true; if (c.qinv) c.qinv--; }
  }

  // ── events ──
}

// ── instruction handlers: (p2, cog, word, decoded, resultAddress, qFresh, hubExec) → clocks ──
const H = {};
const WC = w => (w >>> 20) & 1, WZ = w => (w >>> 19) & 1;
// fl: which of C/Z the instruction can write ('cz', 'z', or ''): some opcodes use bits 20/19 as part of
// the opcode itself (SETR/SETD/SETS, BMASK, MUXNIBS, MUXQ, MOVBYTS, MULS's C bit, the pixel ops), not WC/WZ
// (v247+) THE RESULT OF AN ALU FUNCTION IS ONE OBJECT, USED AGAIN: each function below hands back AR(v, c, z[, w]),
// which fills ALU_R and returns it, where it made a new { v, c, z } for every instruction run (the simulator made
// over 100 bytes of garbage an instruction; this was a good part of it). The wrapper reads it at once, before any
// other function can fill it. v is kept as a number of the engine's unboxed kind (the 0.5): a result of $8000_0000
// and up is then stored without a box of its own.
const ALU_R = { v: 0.5, c: undefined, z: undefined, w: undefined };
const AR = (v, c, z, w) => { ALU_R.v = v; ALU_R.c = c; ALU_R.z = z; ALU_R.w = w; return ALU_R; };
function alu(fn, fl = 'cz', clocks = 2) {
  return (p, c, w, d, r) => {
    const D = p.D(c, w), S = p.S(c, w);
    const o = fn(D >>> 0, S >>> 0, c);
    if (o.w !== false) p.wrReg(c, r, o.v);
    if (fl === 'cz') p.flags(c, w, o.c, o.z);
    else if (fl === 'z' && ((w >>> 19) & 1)) c.z = o.z ? 1 : 0;
    return clocks;
  };
}
// shifts and rotates
H.ROR = alu((d, s) => { const n = s & 31; return AR(rotr(d, n), n ? (d >>> (n - 1)) & 1 : d & 1, rotr(d, n) === 0); });
H.ROL = alu((d, s) => { const n = s & 31; return AR(rotl(d, n), n ? (d >>> (32 - n)) & 1 : d >>> 31, rotl(d, n) === 0); });
H.SHR = alu((d, s) => { const n = s & 31, v = d >>> n; return AR(v, n ? (d >>> (n - 1)) & 1 : d & 1, v === 0); });
H.SHL = alu((d, s) => { const n = s & 31, v = (d << n) >>> 0; return AR(v, n ? (d >>> (32 - n)) & 1 : d >>> 31, v === 0); });
H.RCR = alu((d, s, c) => { const n = s & 31; let v = d >>> n; if (n && c.c) v = (v | (~0 << (32 - n))) >>> 0; return AR(v >>> 0, n ? (d >>> (n - 1)) & 1 : d & 1, (v >>> 0) === 0); });
H.RCL = alu((d, s, c) => { const n = s & 31; let v = (d << n) >>> 0; if (n && c.c) v = (v | ((1 << n) - 1)) >>> 0; return AR(v, n ? (d >>> (32 - n)) & 1 : d >>> 31, v === 0); });
H.SAR = alu((d, s) => { const n = s & 31, v = (d | 0) >> n; return AR(v >>> 0, n ? (d >>> (n - 1)) & 1 : d & 1, v === 0); });
H.SAL = alu((d, s) => { const n = s & 31; let v = (d << n) >>> 0; if (n && (d & 1)) v = (v | ((1 << n) - 1)) >>> 0; return AR(v, n ? (d >>> (32 - n)) & 1 : d >>> 31, v === 0); });
// add / subtract / compare
const tsAdd = (a, b) => ((a | 0) + (b | 0)) < 0;
H.ADD = alu((d, s) => { const t = d + s; return AR(t >>> 0, t >= B32, (t >>> 0) === 0); });
H.ADDX = alu((d, s, c) => { const t = d + s + c.c; return AR(t >>> 0, t >= B32, c.z && (t >>> 0) === 0); });
H.ADDS = alu((d, s) => { const t = (d | 0) + (s | 0); return AR(t >>> 0, t < 0, (t >>> 0) === 0); });
H.ADDSX = alu((d, s, c) => { const t = (d | 0) + (s | 0) + c.c; return AR(t >>> 0, t < 0, c.z && (t >>> 0) === 0); });
H.SUB = alu((d, s) => { const t = d - s; return AR(t >>> 0, t < 0, (t >>> 0) === 0); });
H.SUBX = alu((d, s, c) => { const t = d - s - c.c; return AR(t >>> 0, t < 0, c.z && (t >>> 0) === 0); });
H.SUBS = alu((d, s) => { const t = (d | 0) - (s | 0); return AR(t >>> 0, t < 0, (t >>> 0) === 0); });
H.SUBSX = alu((d, s, c) => { const t = (d | 0) - (s | 0) - c.c; return AR(t >>> 0, t < 0, c.z && (t >>> 0) === 0); });
H.CMP = alu((d, s) => (AR(0, d < s, d === s, false)));
H.CMPX = alu((d, s, c) => { const t = d - s - c.c; return AR(0, t < 0, c.z && (t >>> 0) === 0, false); });
H.CMPS = alu((d, s) => (AR(0, (d | 0) < (s | 0), d === s, false)));
H.CMPSX = alu((d, s, c) => { const t = (d | 0) - (s | 0) - c.c; return AR(0, t < 0, c.z && (t >>> 0) === 0, false); });
H.CMPR = alu((d, s) => (AR(0, s < d, d === s, false)));
H.CMPM = alu((d, s) => (AR(0, ((d - s) >>> 0) >>> 31, d === s, false)));
H.SUBR = alu((d, s) => { const t = s - d; return AR(t >>> 0, t < 0, (t >>> 0) === 0); });
H.CMPSUB = alu((d, s) => d >= s ? AR((d - s) >>> 0, 1, d === s) : AR(d, 0, d === 0));
H.FGE = alu((d, s) => d < s ? AR(s, 1, s === 0) : AR(d, 0, d === 0));
H.FLE = alu((d, s) => d > s ? AR(s, 1, s === 0) : AR(d, 0, d === 0));
H.FGES = alu((d, s) => (d | 0) < (s | 0) ? AR(s, 1, s === 0) : AR(d, 0, d === 0));
H.FLES = alu((d, s) => (d | 0) > (s | 0) ? AR(s, 1, s === 0) : AR(d, 0, d === 0));
const sum = (neg) => alu((d, s) => { const t = neg ? (d | 0) - (s | 0) : (d | 0) + (s | 0); return AR(t >>> 0, t < 0, (t >>> 0) === 0); });
H.SUMC = (p, c, w, d, r) => sum(c.c)(p, c, w, d, r);
H.SUMNC = (p, c, w, d, r) => sum(!c.c)(p, c, w, d, r);
H.SUMZ = (p, c, w, d, r) => sum(c.z)(p, c, w, d, r);
H.SUMNZ = (p, c, w, d, r) => sum(!c.z)(p, c, w, d, r);
// bit operations (BITx, and TESTB/TESTBN with WC or WZ)
H['BIT*'] = (p, c, w, d, r, qf) => {
  const D = p.D(c, w), S = p.S(c, w), op = (w >>> 21) & 7, b = S & 31;
  const span = qf ? c.q & 31 : (S >>> 5) & 31;
  const orig = (D >>> b) & 1;
  let v = D;
  for (let i = 0; i <= span; i++) {
    const k = (b + i) & 31, m = (1 << k) >>> 0;
    let bit;
    switch (op) {
      case 0: bit = 0; break; case 1: bit = 1; break; case 2: bit = c.c; break; case 3: bit = !c.c; break;
      case 4: bit = c.z; break; case 5: bit = !c.z; break; case 6: bit = (p.rndCog(c.id, c.t) >>> k) & 1; break; default: bit = !((v >>> k) & 1);
    }
    v = bit ? (v | m) >>> 0 : (v & ~m) >>> 0;
  }
  p.wrReg(c, r, v);
  if (WC(w) && WZ(w)) { c.c = orig; c.z = orig; }
  return 2;
};
H['TESTB*'] = (p, c, w, d) => {
  const D = p.D(c, w), S = p.S(c, w), op = (w >>> 21) & 7, bit = (D >>> (S & 31)) & 1, v = (op & 1) ? bit ^ 1 : bit;
  const f = old => [v, old & v, old | v, old ^ v][op >>> 1];
  if (WC(w)) c.c = f(c.c); else c.z = f(c.z);
  return 2;
};
// logic
const logic = f => alu((d, s, c) => { const v = f(d, s, c) >>> 0; return AR(v, parity(v), v === 0); });
H.AND = logic((d, s) => d & s); H.ANDN = logic((d, s) => d & ~s); H.OR = logic((d, s) => d | s); H.XOR = logic((d, s) => d ^ s);
H.MUXC = logic((d, s, c) => c.c ? d | s : d & ~s); H.MUXNC = logic((d, s, c) => !c.c ? d | s : d & ~s);
H.MUXZ = logic((d, s, c) => c.z ? d | s : d & ~s); H.MUXNZ = logic((d, s, c) => !c.z ? d | s : d & ~s);
H.MOV = alu((d, s) => (AR(s, s >>> 31, s === 0)));
H.NOT = alu((d, s) => { const v = (~s) >>> 0; return AR(v, v >>> 31, v === 0); });
H.ABS = alu((d, s) => { const v = Math.abs(s | 0) >>> 0; return AR(v, s >>> 31, v === 0); });
H.NEG = alu((d, s) => { const v = (-(s | 0)) >>> 0; return AR(v, v >>> 31, v === 0); });
const negIf = f => alu((d, s, c) => { const v = (f(c) ? -(s | 0) : s) >>> 0; return AR(v, v >>> 31, v === 0); });
H.NEGC = negIf(c => c.c); H.NEGNC = negIf(c => !c.c); H.NEGZ = negIf(c => c.z); H.NEGNZ = negIf(c => !c.z);
H.INCMOD = alu((d, s) => d === s ? AR(0, 1, 1) : AR((d + 1) >>> 0, 0, ((d + 1) >>> 0) === 0));
H.DECMOD = alu((d, s) => d === 0 ? AR(s, 1, s === 0) : AR((d - 1) >>> 0, 0, d === 1));
H.ZEROX = alu((d, s) => { const n = s & 31, v = n === 31 ? d : (d & ((2 << n) - 1)) >>> 0; return AR(v, v >>> 31, v === 0); });
H.SIGNX = alu((d, s) => { const n = s & 31, v = n === 31 ? d : (sx(d, n + 1) >>> 0); return AR(v, v >>> 31, v === 0); });
H.ENCOD = alu((d, s) => { const v = s ? 31 - Math.clz32(s) : 0; return AR(v, s !== 0, v === 0); });
H.ONES = alu((d, s) => { const v = popcnt(s); return AR(v, v & 1, v === 0); });
H.TEST = alu((d, s) => { const v = (d & s) >>> 0; return AR(0, parity(v), v === 0, false); });
H.TESTN = alu((d, s) => { const v = (d & ~s) >>> 0; return AR(0, parity(v), v === 0, false); });
// nibbles, bytes, words
const NIB = w => (w >>> 19) & 7, BYT = w => (w >>> 19) & 3, WRD = w => (w >>> 19) & 1;
H.SETNIB = (p, c, w, d, r) => { const D = p.D(c, w), S = p.S(c, w), n = NIB(w) * 4; p.wrReg(c, r, ((D & ~(15 << n)) | ((S & 15) << n)) >>> 0); return 2; };
H.GETNIB = (p, c, w, d, r) => { const S = p.S(c, w); p.wrReg(c, r, (S >>> (NIB(w) * 4)) & 15); return 2; };
H.ROLNIB = (p, c, w, d, r) => { const D = p.D(c, w), S = p.S(c, w); p.wrReg(c, r, ((D << 4) | ((S >>> (NIB(w) * 4)) & 15)) >>> 0); return 2; };
H.SETBYTE = (p, c, w, d, r) => { const D = p.D(c, w), S = p.S(c, w), n = BYT(w) * 8; p.wrReg(c, r, ((D & ~(255 << n)) | ((S & 255) << n)) >>> 0); return 2; };
H.GETBYTE = (p, c, w, d, r) => { const S = p.S(c, w); p.wrReg(c, r, (S >>> (BYT(w) * 8)) & 255); return 2; };
H.ROLBYTE = (p, c, w, d, r) => { const D = p.D(c, w), S = p.S(c, w); p.wrReg(c, r, ((D << 8) | ((S >>> (BYT(w) * 8)) & 255)) >>> 0); return 2; };
H.SETWORD = (p, c, w, d, r) => { const D = p.D(c, w), S = p.S(c, w), n = WRD(w) * 16; p.wrReg(c, r, ((D & ~(0xFFFF << n)) | ((S & 0xFFFF) << n)) >>> 0); return 2; };
H.GETWORD = (p, c, w, d, r) => { const S = p.S(c, w); p.wrReg(c, r, (S >>> (WRD(w) * 16)) & 0xFFFF); return 2; };
H.ROLWORD = (p, c, w, d, r) => { const D = p.D(c, w), S = p.S(c, w); p.wrReg(c, r, ((D << 16) | ((S >>> (WRD(w) * 16)) & 0xFFFF)) >>> 0); return 2; };
// ALTx: alter the next instruction
function altIndex(p, c, w, shift, fieldBits) {
  // returns the altered 9-bit address; updates D by the signed index in S[17:9] (syntax 1)
  const Draw = p.D(c, w);
  const syntax2 = ((w >>> 18) & 1) && (w & 0x1FF) === 0 && c.augS < 0;
  // (an AUGS before ALTx D,#S gives the ALTx its 32-bit S - the index step is its bits 17:9 - AND stays for the next
  // instruction's #S: bench105 aug-alt, AUGS #$1234_5600 / ALTS ix,#$10 / MOV x,#5 left x = $1234_5613 and ix + $2B.
  // The ALTx used it up until v117)
  const augKeep = c.augS;
  const S = syntax2 ? 0 : p.S(c, w);
  c.augS = augKeep;
  const addr = syntax2 ? (Draw >>> shift) & 0x1FF : ((S & 0x1FF) + ((Draw >>> shift) & 0x1FF)) & 0x1FF;
  const inc = sx((S >>> 9) & 0x1FF, 9);
  if (inc) p.wrReg(c, (w >>> 9) & 0x1FF, (Draw + inc) >>> 0);
  return { addr, sub: fieldBits ? Draw & ((1 << fieldBits) - 1) : 0 };
}
H.ALTSN = (p, c, w, d) => { const a = altIndex(p, c, w, 3, 3); c.altD = a.addr; c.altN = a.sub; c.altNmask = 7; return 2; };
H.ALTGN = (p, c, w, d) => { const a = altIndex(p, c, w, 3, 3); c.altS = a.addr; c.altN = a.sub; c.altNmask = 7; return 2; };
H.ALTSB = (p, c, w, d) => { const a = altIndex(p, c, w, 2, 2); c.altD = a.addr; c.altN = a.sub; c.altNmask = 3; return 2; };
H.ALTGB = (p, c, w, d) => { const a = altIndex(p, c, w, 2, 2); c.altS = a.addr; c.altN = a.sub; c.altNmask = 3; return 2; };
H.ALTSW = (p, c, w, d) => { const a = altIndex(p, c, w, 1, 1); c.altD = a.addr; c.altN = a.sub; c.altNmask = 1; return 2; };
H.ALTGW = (p, c, w, d) => { const a = altIndex(p, c, w, 1, 1); c.altS = a.addr; c.altN = a.sub; c.altNmask = 1; return 2; };
H.ALTR = (p, c, w, d) => { c.altR = altIndex(p, c, w, 0, 0).addr; return 2; };
H.ALTD = (p, c, w, d) => { c.altD = altIndex(p, c, w, 0, 0).addr; return 2; };
H.ALTS = (p, c, w, d) => { c.altS = altIndex(p, c, w, 0, 0).addr; return 2; };
H.ALTB = (p, c, w, d) => { c.altD = altIndex(p, c, w, 5, 0).addr; return 2; };
// ALTI D,S: S = %rrr_ddd_sss_RRR_DDD_SSS. %rrr/%ddd/%sss: how many LSBs the increment/decrement wraps in
// (000 = all 9 ... 111 = 2). %RRR: 000 nothing, 001 cancel the next instruction's result write, 010/011 decrement/
// increment D[27:19], 100 D[27:19] = next result register, 101 D[31:18] replaces the next instruction's [31:18]
// (execute D), 110/111 result register and decrement/increment. %DDD/%SSS: 1xx substitute D[17:9]/D[8:0] into the
// next instruction's D/S field; x10 decrement, x11 increment, x0x leave it.
H.ALTI = (p, c, w, d) => {
  const Dreg = (w >>> 9) & 0x1FF, D = p.D(c, w), S = p.S(c, w);
  const R = (S >>> 6) & 7, DD = (S >>> 3) & 7, SS = S & 7;
  let nd = D;
  const step = (shift, dir, maskSel) => {
    const m = (1 << (9 - maskSel)) - 1, cur = (nd >>> shift) & 0x1FF;
    const nv = (cur & ~m) | ((cur + dir) & m);
    nd = ((nd & ~(0x1FF << shift)) | ((nv & 0x1FF) << shift)) >>> 0;
  };
  if (R === 1) c.altR = 0x7FFF;                            // (a register that doesn't exist: the write goes nowhere)
  else if (R === 5) c.altHi = (D & 0xFFFC0000) >>> 0;
  else if (R >= 4) c.altR = (D >>> 19) & 0x1FF;
  if (R === 2 || R === 3 || R === 6 || R === 7) step(19, (R & 1) ? 1 : -1, (S >>> 15) & 7);
  if (DD & 4) c.altD = (D >>> 9) & 0x1FF;
  if (SS & 4) c.altS = D & 0x1FF;
  if (DD & 2) step(9, (DD & 1) ? 1 : -1, (S >>> 12) & 7);
  if (SS & 2) step(0, (SS & 1) ? 1 : -1, (S >>> 9) & 7);
  if (nd !== D) p.wrReg(c, Dreg, nd);
  return 2;
};
H.SETR = alu((d, s) => (AR(((d & ~(0x1FF << 19)) | ((s & 0x1FF) << 19)) >>> 0)), '');
H.SETD = alu((d, s) => (AR(((d & ~(0x1FF << 9)) | ((s & 0x1FF) << 9)) >>> 0)), '');
H.SETS = alu((d, s) => (AR(((d & ~0x1FF) | (s & 0x1FF)) >>> 0)), '');
H.DECOD = alu((d, s) => (AR((1 << (s & 31)) >>> 0)));
H.BMASK = alu((d, s) => (AR((s & 31) === 31 ? 0xFFFFFFFF : ((2 << (s & 31)) - 1) >>> 0)), '');
H.CRCBIT = (p, c, w, d, r) => { let D = p.D(c, w); const S = p.S(c, w); D = ((c.c ^ (D & 1)) ? ((D >>> 1) ^ S) : (D >>> 1)) >>> 0; p.wrReg(c, r, D); return 2; };
H.CRCNIB = (p, c, w, d, r) => { let D = p.D(c, w); const S = p.S(c, w); for (let i = 0; i < 4; i++) { const b = c.q >>> 31; c.q = (c.q << 1) >>> 0; D = ((b ^ (D & 1)) ? ((D >>> 1) ^ S) : (D >>> 1)) >>> 0; } p.wrReg(c, r, D); c.noIntAt = c.t + 2; return 2; };
H.MUXNITS = alu((d, s) => { let v = d; for (let i = 0; i < 32; i += 2) { const b = (s >>> i) & 3; if (b) v = ((v & ~(3 << i)) | (b << i)) >>> 0; } return AR(v); });
H.MUXNIBS = alu((d, s) => { let v = d; for (let i = 0; i < 32; i += 4) { const b = (s >>> i) & 15; if (b) v = ((v & ~(15 << i)) | (b << i)) >>> 0; } return AR(v); }, '');
H.MUXQ = alu((d, s, c) => (AR(((d & ~c.q) | (s & c.q)) >>> 0)), '');
H.MOVBYTS = alu((d, s) => { const b = i => (d >>> (((s >>> (i * 2)) & 3) * 8)) & 255; return AR((b(0) | (b(1) << 8) | (b(2) << 16) | (b(3) << 24)) >>> 0); }, '');
H.MUL = alu((d, s) => { const v = ((d & 0xFFFF) * (s & 0xFFFF)) >>> 0; return AR(v, undefined, (d & 0xFFFF) === 0 || (s & 0xFFFF) === 0); });
H.MULS = alu((d, s) => { const v = (sx(d & 0xFFFF, 16) * sx(s & 0xFFFF, 16)) >>> 0; return AR(v, undefined, (d & 0xFFFF) === 0 || (s & 0xFFFF) === 0); }, 'z');
H.SCA = (p, c, w, d) => { const D = p.D(c, w), S = p.S(c, w), prod = (D & 0xFFFF) * (S & 0xFFFF); c.nextS = Math.floor(prod / 65536) >>> 0; if (WZ(w)) c.z = !(D & 0xFFFF) || !(S & 0xFFFF) ? 1 : 0; return 2; };   // (Z: either 16-bit input is zero, cog_alu_mul.sv)
H.SCAS = (p, c, w, d) => { const D = p.D(c, w), S = p.S(c, w), prod = sx(D & 0xFFFF, 16) * sx(S & 0xFFFF, 16); c.nextS = Math.floor(prod / 16384) >>> 0; if (WZ(w)) c.z = !(D & 0xFFFF) || !(S & 0xFFFF) ? 1 : 0; return 2; };
// pixel ops: per byte, D = ((D*DMIX + S*SMIX + $FF) >> 8) max $FF, 7 clocks, no flags. DMIX/SMIX: ADDPIX $FF/$FF,
// MULPIX S/$00, BLNPIX !V/V, MIXPIX by the SETPIX mode M[5:3]/M[2:0]: $00 $FF V !V S !S D !D
const perByte = mix => alu((d, s, c) => {
  let v = 0;
  for (let i = 0; i < 32; i += 8) {
    const a = (d >>> i) & 255, b = (s >>> i) & 255, [dm, sm] = mix(a, b, c);
    v |= Math.min(255, (a * dm + b * sm + 255) >> 8) << i;
  }
  return { v: v >>> 0 };
}, '', 7);
const pixTerm = (m, a, b, c) => [0, 255, c.piv || 0, 255 - (c.piv || 0), b, 255 - b, a, 255 - a][m & 7];
H.ADDPIX = perByte(() => [255, 255]);
H.MULPIX = perByte((a, b) => [b, 0]);
H.BLNPIX = perByte((a, b, c) => [255 - (c.piv || 0), c.piv || 0]);
H.MIXPIX = perByte((a, b, c) => [pixTerm((c.pix || 0) >>> 3, a, b, c), pixTerm(c.pix || 0, a, b, c)]);
H.SETPIV = (p, c, w, d) => { c.piv = p.DL(c, w, d.lb) & 255; return 2; };
H.SETPIX = (p, c, w, d) => { c.pix = p.DL(c, w, d.lb) & 63; return 2; };
// single-D operations (D-only group)
const d1 = f => (p, c, w, d, r) => { const D = p.D(c, w); const o = f(D >>> 0, c, p); if (o.v !== undefined) p.wrReg(c, r, o.v >>> 0); if (o.c !== undefined || o.z !== undefined) p.flags(c, w, o.c, o.z); return 2; };
const bitsel = (v, order) => { let r = 0; order.forEach((src, dst) => { r |= ((v >>> src) & 1) << dst; }); return r >>> 0; };
const SPLITB = []; for (let dst = 0; dst < 32; dst++) SPLITB[dst] = (dst & 7) * 4 + (dst >> 3);
const MERGEB = []; for (let dst = 0; dst < 32; dst++) MERGEB[dst] = (dst & 3) * 8 + (dst >> 2);
const SPLITW = []; for (let dst = 0; dst < 32; dst++) SPLITW[dst] = (dst & 15) * 2 + (dst >> 4);
const MERGEW = []; for (let dst = 0; dst < 32; dst++) MERGEW[dst] = (dst & 1) * 16 + (dst >> 1);
H.SPLITB = d1(D => ({ v: bitsel(D, SPLITB) })); H.MERGEB = d1(D => ({ v: bitsel(D, MERGEB) }));
H.SPLITW = d1(D => ({ v: bitsel(D, SPLITW) })); H.MERGEW = d1(D => ({ v: bitsel(D, MERGEW) }));
// SEUSSF / SEUSSR: fixed bit scrambles from cog_alu_log.sv (result bit i = source bit MAP[i], inverted where INV is set)
const SEUSSF_MAP = [24, 21, 19, 12, 29, 1, 30, 14, 13, 22, 27, 0, 17, 16, 28, 20, 18, 26, 2, 5, 6, 10, 31, 15, 3, 11, 9, 4, 8, 25, 7, 23];
const SEUSSR_MAP = [11, 5, 18, 24, 27, 19, 20, 30, 28, 26, 21, 25, 3, 8, 7, 23, 13, 12, 16, 2, 15, 1, 9, 31, 0, 29, 17, 10, 14, 4, 6, 22];
const seuss = (D, map, inv) => { let v = 0; for (let i = 0; i < 32; i++) v |= ((D >>> map[i]) & 1) << i; return (v ^ inv) >>> 0; };
H.SEUSSF = d1(D => ({ v: seuss(D, SEUSSF_MAP, 0x354DAE51) }));
H.SEUSSR = d1(D => ({ v: seuss(D, SEUSSR_MAP, 0xEB55032D) }));
H.RGBSQZ = d1(D => ({ v: (((D >>> 27) & 31) << 11) | (((D >>> 18) & 63) << 5) | ((D >>> 11) & 31) }));
H.RGBEXP = d1(D => { const r5 = (D >>> 11) & 31, g6 = (D >>> 5) & 63, b5 = D & 31; const r = (r5 << 3) | (r5 >>> 2), g = (g6 << 2) | (g6 >>> 4), b = (b5 << 3) | (b5 >>> 2); return { v: ((r << 24) | (g << 16) | (b << 8)) >>> 0 }; });
H.XORO32 = (p, c, w, d, r) => {
  // xoroshiro32++ [13,5,10,9], two iterations (cog_alu_log.sv): D gets the state after both; the next instruction's
  // S gets the two 16-bit results, the first iteration's in the low word
  let st = p.D(c, w) >>> 0; const res = [];
  for (let k = 0; k < 2; k++) {
    const s0 = st & 0xFFFF, s1 = st >>> 16, sum = (s0 + s1) & 0xFFFF;
    res.push((((sum << 9) | (sum >>> 7)) + s0) & 0xFFFF);
    const xx = s1 ^ s0;
    const hi = ((xx << 10) | (xx >>> 6)) & 0xFFFF, lo = (((s0 << 13) | (s0 >>> 3)) ^ (xx << 5) ^ xx) & 0xFFFF;
    st = ((hi << 16) | lo) >>> 0;
  }
  p.wrReg(c, (w >>> 9) & 0x1FF, st); c.nextS = ((res[1] << 16) | res[0]) >>> 0; c.q = c.nextS; return 2;   // (Q is the register that carries it, cog.sv q)
};
H.REV = d1(D => { let v = 0; for (let i = 0; i < 32; i++) v |= ((D >>> i) & 1) << (31 - i); return { v: v >>> 0 }; });
H.RCZR = d1((D, c) => ({ v: ((c.c << 31) | (c.z << 30) | (D >>> 2)) >>> 0, c: (D >>> 1) & 1, z: D & 1 }));
H.RCZL = d1((D, c) => ({ v: ((D << 2) | (c.c << 1) | c.z) >>> 0, c: D >>> 31, z: (D >>> 30) & 1 }));
H.WRC = (p, c, w, d, r) => { p.wrReg(c, r, c.c); return 2; };
H.WRNC = (p, c, w, d, r) => { p.wrReg(c, r, c.c ^ 1); return 2; };
H.WRZ = (p, c, w, d, r) => { p.wrReg(c, r, c.z); return 2; };
H.WRNZ = (p, c, w, d, r) => { p.wrReg(c, r, c.z ^ 1); return 2; };
H.MODCZ = (p, c, w, d) => { const cc = (w >>> 13) & 15, zz = (w >>> 9) & 15, i = (c.c << 1) | c.z; const C = (cc >>> i) & 1, Z = (zz >>> i) & 1; p.flags(c, w, C, Z); return 2; };
H.MODC = H.MODCZ; H.MODZ = H.MODCZ;
H.AUGS = (p, c, w, d) => { c.augS = w & 0x7FFFFF; return 2; };
H.AUGD = (p, c, w, d) => { c.augD = w & 0x7FFFFF; return 2; };
H.SETQ = (p, c, w, d, r, qf) => { c.q = p.DL(c, w, d.lb); c.qFresh = true; c.q2 = false; c.lastSetq = 1; return 2; };
H.SETQ2 = (p, c, w, d) => { c.q = p.DL(c, w, d.lb); c.qFresh = true; c.q2 = true; c.lastSetq = 2; return 2; };
// ── hub RAM ──
function rd(size) {
  return (p, c, w, d, r, qf) => {
    if (qf && size === 4) {                         // SETQ/SETQ2 block read into cog/LUT RAM
      // (the count is Q[17:0] + 1, cog.sv mem_nx: v105, from the Verilog)
      const n = (c.q & 0x3FFFF) + 1, a = p.hubAddr(c, w, 4, c.altDUsed ? 1 : n, true);   // the interpreter's ORG loader relies on ALTD's 4-byte step
      let dst = (w >>> 9) & 0x1FF;
      const track = !c.inDebug;
      const W0 = c.q2 ? c.t + 7 + p.blkWait(c, a) + (a & 3 ? P2.BLK_SPAN : 0) : 0;      // (the clock its first long is written into the LUT)
      if (c.q2) for (let i = 0; i < n; i++) { p.lutWrite(c, dst + i, p.rdL(a + i * 4), W0 + i); if (track) c.lutSrc[(dst + i) & 0x1FF] = (a + i * 4) & 0xFFFFF; }
      else { for (let i = 0; i < n; i++) { c.reg[(dst + i) & 0x1FF] = p.rdL(a + i * 4); if (c.wwR !== null) p.wwRegP(c, (dst + i) & 0x1FF); if (track) c.regSrc[(dst + i) & 0x1FF] = (a + i * 4) & 0xFFFFF; } if (dst + n > 0x1F9) p.recordPins(); }
      // (the longs are sampled one a clock: a write by another cog that lands before a long's turn is the value read -
      // bench98 block-read, long 150 of 200 took a write made up to 150 clocks into the block. p.blkRd: the block reads
      // still under way, patched by wr; only while another cog runs)
      if (n > 1 && n <= 4096 && !(a & 3) && p.cogs.some(o => o.running && o !== c)) { (p.blkRd || (p.blkRd = [])).push({ c, a, n, dst, lut: !!c.q2, t0: c.t + p.blkWait(c, a) + P2.RD_SAMPLE }); if (p.blkRd.length > 8) p.blkRd.shift(); }
      const last = p.rdL(a + (n - 1) * 4);                // WC/WZ reflect the last long read
      p.flags(c, w, last >>> 31, last === 0);
      // (from an address that is not long-aligned every long spans two hub longs: one read more, cog_mem.sv slow_spread;
      // the Spin2 interpreter loads inline PASM that way, bench78)
      const bw = p.blkWait(c, a), sp = a & 3 ? P2.BLK_SPAN : 0;
      return P2.BLK_RD + n + sp + bw + p.fqBlk(c, bw, n + sp);
    }
    const a = p.hubAddr(c, w, size), wait = p.fqWait(c, p.hubWait(c, a)), span = size > 1 && (a & 3) + size > 4 ? P2.SPAN_RD + p.fqSpan(c, wait) : 0;
    // the long is sampled at the hub slot; the result is written before the cog's next instruction
    { const q = c.rdRec; q.a = a; q.size = size; q.r = r; q.w = w; q.ts = c.t + wait + span + P2.RD_SAMPLE; q.nw = qf && c.q2 && size < 4; c.pendRd = q; }      // (v247+: the cog's one record, filled again - finishRead has taken the last one before any instruction runs)   // (nw: SETQ2 + RDBYTE / RDWORD leaves D alone - cog.sv, bench95 setq-rdbyte)
    return 9 + wait + span;
  };
}
function wr(size, mask) {
  return (p, c, w, d, r, qf) => {
    const lb = d.lb;
    if (qf && size === 4) {                         // SETQ/SETQ2 block write from cog/LUT RAM, or fill with #D
      const n = (c.q & 0x3FFFF) + 1, imm = lb >= 0 ? (w >>> lb) & 1 : 0, a = p.hubAddr(c, w, 4, c.altDUsed ? 1 : n, true);
      const src = (w >>> 9) & 0x1FF, fill = imm ? (c.augD >= 0 ? ((c.augD << 9) | src) >>> 0 : src) : 0;
      if (imm) c.augD = -1;
      const bw0 = p.blkWait(c, a, P2.BLKW_PH), land = c.t + bw0 + P2.WR_LAND; let multi = false; if (n <= 4096) for (const o of p.cogs) if (o.running && o !== c) multi = true;
      for (let i = 0; i < n; i++) {
        if (!imm && c.q2 && ((src + i) & 0x1FF) >= 0x1FC) p.lutNote(c, (src + i) & 0x1FF, false);   // (the block reads the LUT: its read events - bench102 lut-ev)
        const v = imm ? fill : c.q2 ? c.lut[(src + i) & 0x1FF] : p.rdReg(c, (src + i) & 0x1FF);
        // (a block's longs land one a clock: another cog reading meanwhile still finds the old ones - bench94 block-seen.
        // Only noted while another cog runs, and for blocks a program might be caught reading: up to 4096 longs)
        if (multi && !(a & 3)) p.noteWrite(a + i * 4, 4, land + i);
        if (mask) { for (let b = 0; b < 4; b++) if ((v >>> (b * 8)) & 255) p.wrB(a + i * 4 + b, v >>> (b * 8)); }
        else p.wrL(a + i * 4, v);
      }
      // (to an address that is not long-aligned every long spans two hub longs: one write more, as the block read -
      // v105, from cog_mem.sv, not benched)
      const bw = p.blkWait(c, a, P2.BLKW_PH), sp = a & 3 ? P2.BLKW_SPAN : 0;
      return P2.BLK_WR + n + sp + bw + p.fqBlk(c, bw, n + sp);
    }
    const v = p.DL(c, w, lb);
    const a = p.hubAddr(c, w, size), wwt = p.fqWait(c, p.hubWait(c, a));
    if (p.blkRd && p.blkRd.length && size === 4 && !mask && !(a & 3)) {
      const te = c.t + wwt + P2.WR_LAND;
      for (let i = p.blkRd.length - 1; i >= 0; i--) {
        const e = p.blkRd[i]; if (e.t0 + e.n < c.t) { p.blkRd.splice(i, 1); continue; }
        const k = (a - e.a) / 4; if (e.c === c || k < 0 || k >= e.n || te > e.t0 + k) continue;
        if (e.lut) { const q = (e.dst + k) & 0x1FF, o = p.cogs[e.c.id ^ 1]; e.c.lut[q] = v >>> 0; if (o && o.luts) o.lut[q] = v >>> 0; } else      // (the same write as the block's, with the later value)
          e.c.reg[(e.dst + k) & 0x1FF] = v >>> 0;
      }
    }
    if (size === 4 && !mask && !(a & 3) && p.wrLate(a, v, c.t + wwt + P2.WR_LAND)) return P2.WR_BASE + wwt;
    p.noteWrite(a, size, c.t + wwt + P2.WR_LAND);
    if (mask) { for (let b = 0; b < 4; b++) if ((v >>> (b * 8)) & 255) p.wrB(a + b, v >>> (b * 8)); }
    else if (size === 1) p.wrB(a, v); else if (size === 2) p.wrW(a, v); else p.wrL(a, v);
    return P2.WR_BASE + wwt + (size > 1 && (a & 3) + size > 4 ? P2.SPAN_WR + p.fqSpan(c, wwt) : 0);
  };
}
H.RDBYTE = rd(1); H.RDWORD = rd(2); H.RDLONG = rd(4); H.POPA = H.RDLONG; H.POPB = H.RDLONG;
H.WRBYTE = wr(1); H.WRWORD = wr(2); H.WRLONG = wr(4); H.WMLONG = wr(4, true); H.PUSHA = H.WRLONG; H.PUSHB = H.WRLONG;
H.RDLUT = (p, c, w, d, r) => { const a = (w >>> 18) & 1 ? p.hubAddr(c, w, 1) : p.rdReg(c, w & 0x1FF); const v = c.lut[a & 0x1FF]; if ((a & 0x1FF) >= 0x1FC) p.lutNote(c, a & 0x1FF, false); p.wrReg(c, r, v); c.q = v >>> 0; p.flags(c, w, v >>> 31, v === 0); return 3; };
H.WRLUT = (p, c, w, d) => { const v = p.DL(c, w, d.lb); const a = (w >>> 18) & 1 ? p.hubAddr(c, w, 1) : p.rdReg(c, w & 0x1FF); p.lutWrite(c, a, v); return 2; };
// LUT sharing: SETLUTS #1 lets the paired cog (cog number XOR 1) write into this cog's LUT too
H.SETLUTS = (p, c, w, d) => { c.luts = p.DL(c, w, d.lb) & 1; return 2; };
// FIFO
// Block wrap (cog_mem.sv): RDFAST/WRFAST D = number of 64-byte blocks (0: no wrap). After that many blocks the
// FIFO goes back to the start, or to where the last FBLOCK D,S pointed (S, D blocks). For reads the hub side runs
// up to 19 longs ahead of the program, so the wrap (and the FBW event) happens that much earlier; for writes it
// happens as the region's last long is written (bench11 on silicon: RDFAST #1 shows FBW after the first byte,
// RDFAST #2 after 52 bytes; WRFAST #1 after the 64th byte).
const FIFO_AHEAD = 19, FBW_FILL = envN('P2_FBW_FILL', 2), FBW_LAG = envN('P2_FBW_LAG', 1);
P2.prototype.fifoInit = function (c, start, blocks, write) {
  const len = (blocks & 0x3FFF) * 64;
  // (a start that is not long-aligned: the first pass ends at the aligned block's end and the wrap goes to the
  // aligned base - RDFAST #1,$1001 reads $1001 .. $103F, then $1000 ..: cog_mem.sv, bench87)
  const off = len ? start & 3 : 0;
  c.ff = { write, len, regs: [{ start, len: len - off }], base: { start: start - off, len }, next: null, used: 0, longs: 0, ahead: 0, bound: (len - off) / 4, t0: c.t, start0: start, total: 0 };
  c.fbwList = c.fbwList || [];
  if (!write && len) this.fifoAhead(c);
};
// the hub side has fetched up to (longs used + 19): note each region end it passes (the FBW event)
P2.prototype.fifoAhead = function (c) {
  const f = c.ff; if (!f || !f.len || f.write) return;
  const reach = Math.floor(f.used / 4) + FIFO_AHEAD + f.longs;
  while (f.bound <= reach) {
    const t = Math.max(f.t0 + FBW_FILL + f.bound - f.longs, c.t + FBW_LAG);
    c.fbwList.push(t); if (c.fbwList.length > 16) c.fbwList.shift();
    const r = f.next || f.base;
    f.regs.push({ start: r.start, len: r.len, at: t }); f.bound += r.len / 4;
  }
};
// the program has used n more bytes: follow the wrap
P2.prototype.fifoUse = function (c, n) {
  const f = c.ff;
  c.ffT = c.t; c.ffA = c.fifo; c.ffN = n;
  if (c.ffLog) this.ffNote(c, c.t, 4, c.fifo, n);
  for (let i = 0; i < n; i++) {
    c.fifo = (c.fifo + 1) & 0xFFFFF;
    if (!f || !f.len) continue;
    f.used++; f.total++;
    if (f.used >= f.regs[0].len) {
      f.longs += f.regs[0].len / 4; f.used = 0;
      if (f.write) {                                      // writes: the wrap comes as the region's last long goes out
        c.fbwList.push(c.t + FBW_LAG); if (c.fbwList.length > 16) c.fbwList.shift();
        const r = f.next || f.base; f.next = null; f.base = r; f.regs = [{ start: r.start, len: r.len }];
      } else { f.regs.shift(); if (!f.regs.length) f.regs.push({ start: f.base.start, len: f.base.len }); }
      c.fifo = f.regs[0].start;
    }
  }
  if (f && f.len && !f.write) this.fifoAhead(c);
};
// the FIFO's contents for its window (v148): the longs in it, the head first (the long being read out, its used
// bytes), each with the clock the FIFO read it and whether it is still on its way (pushed 5 clocks after the read).
// The reads fqRun would have made by T are worked out on copies: nothing of the simulation changes. Values: as the
// FIFO read them where it keeps them (RDFAST with no block wrap, f.cap), else as hub RAM holds them now. Write mode:
// the long being gathered (its hub writes are not followed)
P2.prototype.fifoQ = function (c, T) {
  const fq = c.fq, f = c.ff, hubx = c.pc >= 0x400 && !c.inDebug;
  if (c.fifoW) { const a = c.fifo & 0xFFFFC; return { write: true, depth: FIFO_AHEAD, a, n: c.fifo & 3, v: this.rdL(a) >>> 0 }; }
  if (!fq || !fq.on || (!f && !hubx)) return null;
  let nx = fq.nx, nr = fq.nr, wi = fq.wi; const r = fq.r.slice();
  while (nx <= T) {
    const u = nx; let young = 0;
    for (let i = 1; i <= 6; i++) if (r[(wi - i) & 31] > u - FQ_VIS) young++;
    if (nr - young - fq.np >= FQ_FULL) break;
    r[wi] = u; wi = (wi + 1) & 31; nr++; nx = u + 1;
  }
  const n = Math.max(0, Math.min(FIFO_AHEAD, nr - fq.np));
  const val = a => (fq.cap && fq.cache && fq.cache.has(a) ? fq.cache.get(a) : this.rdL(a)) >>> 0;
  const ptr = hubx ? (c.pc + (c.hxOff | 0) + 8) & 0xFFFFF : c.fifo >>> 0, used = hubx ? 0 : ptr & 3;
  let a = ptr & 0xFFFFC, ri = 0, rem = f && f.len && !hubx ? f.regs[0].len - f.used + used : Infinity;
  const longs = [];
  for (let i = 0; i < n; i++) {
    if (rem <= 0) { ri++; const R = f.regs[ri] || f.base; a = R.start & 0xFFFFC; rem = R.len; }
    const tr = r[(wi - n + i) & 31];
    longs.push({ k: fq.np + i, a, v: val(a), t: tr, arriving: tr > T - 5 });
    a = (a + 4) & 0xFFFFF; rem -= 4;
  }
  return { write: false, hubx, depth: FIFO_AHEAD, full: FQ_FULL, used, ptr, longs, read: nr, taken: fq.np };
};
// RDFAST waits for its first long: 10 clocks + the wait for the start address's hub slot, 10 .. 17 (bench79; a flat 10
// before v95), the same for an address that is not long-aligned; with D[31] set it doesn't wait (cog_mem.sv done)
// (in hub code the FIFO is the instruction stream: the instruction after RDFAST still runs, then the code comes from
// RDFAST's address while PC counts on - bench94 hub-rdfast. c.hxOff = where the fetches are, less PC)
H.RDFAST = (p, c, w, d, r, qf, hubx) => { const D = p.DL(c, w, d.lb); c.fifo = p.S(c, w) & 0xFFFFF; if (hubx) { c.hxArm = 2; c.hxTo = c.fifo; c.hxSet = true; } c.fifoW = false; if (!c.intState) p.evInit(c); p.trapClear(c, 9, c.t); p.fifoInit(c, c.fifo, D, false);
  if (c.ffLog) p.ffNote(c, c.t, 0, c.fifo, D & 0x3FFF);
  const wt = P2.FQ_RDF ? ((c.fifo >>> 2) - (c.t + 1 + c.id)) & 7 : 0; p.fqInit(c, c.t + 1 + wt, (D & 0x3FFF) || hubx ? -1 : c.fifo);
  // (D[31]: it does not wait for the first long, and until that is in an RFxxxx reads 0 and takes nothing - bench88)
  c.ffRdy = (D >>> 31) && P2.FQ_RDF ? c.t + 10 + wt : 0;
  return (D >>> 31) && P2.FQ_RDF ? 2 : 10 + wt; };
H.WRFAST = (p, c, w, d, r, qf, hubx) => { if (hubx) c.hxSet = true; if (c.ffLog && c.fq.on && !c.fifoW) p.fqRun(c, c.t - 1); const D = p.DL(c, w, d.lb); c.fifo = p.S(c, w) & 0xFFFFF; c.fifoW = true; if (!c.intState) p.evInit(c); p.trapClear(c, 9, c.t); p.fifoInit(c, c.fifo, D, true); c.fq.cap = false; c.fq.on = 0; c.ffRdy = 0; if (c.ffLog) p.ffNote(c, c.t, 1, c.fifo, D & 0x3FFF); return D >>> 31 ? 2 : 3; };   // (D[31]: no wait, 2 clocks - bench88)
// FBLOCK sets where the next wrap goes: for reads, the first wrap the hub side hasn't reached yet
H.FBLOCK = (p, c, w, d) => {
  const D = p.DL(c, w, d.lb), S = p.S(c, w) & 0xFFFFF, f = c.ff;
  if (!c.intState) p.evInit(c); p.trapClear(c, 9, c.t);
  if (c.ffLog) p.ffNote(c, c.t, 5, S, D & 0x3FFF);
  if (!f) return 2;
  const r = { start: S, len: (D & 0x3FFF) * 64 || 0x100000 };   // (0 blocks = 16384: cog_mem.sv fast_bk - v105)
  f.next = r; if (!f.write) f.base = r;
  if (!f.write) {
    const i = f.regs.findIndex((g, k) => k > 0 && g.at > c.t);
    if (i > 0) for (let k = i; k < f.regs.length; k++) { f.bound += (r.len - f.regs[k].len) / 4; f.regs[k] = { start: r.start, len: r.len, at: f.regs[k].at }; }
  }
  return 2;
};
// (v105, from cog_mem.sv get_ok / put_ok, not benched: RFxxxx after a WRFAST reads 0 with Z = 1 and uses nothing up;
// WFxxxx after a RDFAST - or with no WRFAST at all - writes nothing)
const rf = (size, signed) => (p, c, w, d, r, qf, hubx) => {
  // (in hub code the FIFO is the instruction stream: RFLONG gets the long after the next instruction, and that long
  // is not executed - bench102 hub-rf: RFLONG, OR #1, OR #2, OR #4 read the OR #2 and ran the others. RFBYTE and
  // RFWORD take a byte / a word there and the code goes on right behind it, between two longs - bench110
  // hub-rfbyte / hub-rfword, v129. RFVAR / RFVARS in hub code go the same way here, not benched)
  if (hubx) {
    const a = (c.pc + (c.hxOff | 0) + 4) & 0xFFFFF; let v = 0, n = size;
    if (size) for (let i = 0; i < size; i++) v |= p.rdB((a + i) & 0xFFFFF) << (8 * i);
    else {
      // (RFVAR / RFVARS: cog_mem.sv works the length and the sign out (rsiz, rsgn) a clock before it takes the value,
      // and in hub code the FIFO moves on a long in between - the length and sign are the NEXT INSTRUCTION's first
      // bytes', the value the data's. bench112 hub-rfvar: behind an OR r,#1 (low byte $01: one byte, sign 0) the
      // data $85 $01 read $5 and $C0 $7F read $40, and the code went on one byte in. v129 took the data's own length)
      const s0 = (c.pc + (c.hxOff | 0)) & 0xFFFFF, q = i => p.rdB((s0 + i) & 0xFFFFF), d = i => p.rdB((a + i) & 0xFFFFF);
      let sg;
      if (!(q(0) & 128)) { n = 1; sg = (q(0) >>> 6) & 1; } else if (!(q(1) & 128)) { n = 2; sg = (q(1) >>> 6) & 1; } else if (!(q(2) & 128)) { n = 3; sg = (q(2) >>> 6) & 1; } else { n = 4; sg = q(3) >>> 7; }
      v = d(0) & 127; if (n > 1) v |= (d(1) & 127) << 7; if (n > 2) v |= (d(2) & 127) << 14; if (n > 3) v |= d(3) << 21;
      if (signed && sg) v |= -1 << (n === 4 ? 29 : 7 * n);
    }
    v >>>= 0; c.hxEat = (c.pc + 4) & 0xFFFFF; c.hxEatN = n;
    p.wrReg(c, r, v); p.flags(c, w, size === 0 ? (signed ? v >>> 31 : 0) : (v >>> (size * 8 - 1)) & 1, v === 0); return 2;
  }
  if (c.fifoW || c.t < c.ffRdy) { p.wrReg(c, r, 0); p.flags(c, w, 0, 1); return 2; }
  let v; const f0 = c.fifo;
  if (size === 0) {                                   // RFVAR / RFVARS
    v = 0; let n = 0;
    for (; n < 4; n++) {
      const b = p.ffB(c, c.fifo); p.fifoUse(c, 1);
      if (n === 3) { v |= b << 21; n++; break; }
      v |= (b & 127) << (7 * n);
      if (!(b & 128)) { n++; break; }
    }
    v >>>= 0;
    if (signed) v = sx(v, n === 4 ? 29 : 7 * n) >>> 0;
  } else {
    v = 0; for (let i = 0; i < size; i++) v |= p.ffB(c, (c.fifo + i) & 0xFFFFF) << (8 * i); v >>>= 0;
    p.fifoUse(c, size);
  }
  if (c.fq.on && !c.fifoW) { const n = size || (((c.fifo - f0) & 0xFFFFF) || 1); if ((f0 & 3) + n >= 4) p.fqPop(c, c.t + P2.FQ_RF); }   // (into a new long: the FIFO gives one up)
  p.wrReg(c, r, v);
  const C = size === 0 ? (signed ? v >>> 31 : 0) : (v >>> (size * 8 - 1)) & 1;
  p.flags(c, w, C, v === 0);
  return 2;
};
H.RFBYTE = rf(1); H.RFWORD = rf(2); H.RFLONG = rf(4); H.RFVAR = rf(0, false); H.RFVARS = rf(0, true);
const wf = size => (p, c, w, d) => { const v = p.DL(c, w, d.lb); if (!c.fifoW) return 2; for (let i = 0; i < size; i++) { p.wrB(c.fifo, v >>> (8 * i)); p.fifoUse(c, 1); } return 2; };
H.WFBYTE = wf(1); H.WFWORD = wf(2); H.WFLONG = wf(4);
// (with a block wrap GETPTR is the start + the bytes used, not the wrapped address: cog_mem.sv, bench87 - 100 after 100 bytes into one 64-byte block)
// (in hub code: the address after GETPTR's own - bench94 fifo-hubptr)
H.GETPTR = (p, c, w, d, r, qf, hubx) => { const f = c.ff; p.wrReg(c, r, hubx ? (c.pc + (c.hxOff | 0)) & 0xFFFFF : f && f.len ? (f.start0 + f.total) & 0xFFFFF : c.fifo); return 2; };
// ── branches ──
H.JMP = (p, c, w, d) => {
  if (((w >>> 21) & 0x7F) === 0x6C) { p.jump(c, p.aTarget(c, w)); return 4; }   // JMP #A
  const D = p.D(c, w); if (WC(w)) c.c = D >>> 31; if (WZ(w)) c.z = (D >>> 30) & 1; p.jump(c, D); return 4;
};
H.CALL = (p, c, w, d) => {
  if (((w >>> 21) & 0x7F) === 0x6D) { p.call(c, p.aTarget(c, w)); return 4; }   // CALL #A
  const D = p.D(c, w); const ra = p.retAddr(c); p.push(c, ra); p.callDepth(c);
  if (WC(w)) c.c = D >>> 31; if (WZ(w)) c.z = (D >>> 30) & 1; p.jump(c, D); return 4;
};
H.CALLPA = (p, c, w, d, r) => { const D = p.DL(c, w, d.lb); const t = p.brTarget(c, w, c.pc >= 0x400); p.wrReg(c, altrOn(w, r) ? r : 0x1F6, D); p.call(c, t); return 4; };
H.CALLPB = (p, c, w, d) => { const D = p.DL(c, w, d.lb); const t = p.brTarget(c, w, c.pc >= 0x400); c.reg[0x1F7] = D; if (c.wwR !== null) p.wwRegP(c, 0x1F7); p.call(c, t); return 4; };
// CALLA / CALLB are a WRLONG of {C, Z, return address} at PTRx++ and RETA / RETB a RDLONG at --PTRx, each followed
// by the branch: they wait for the address's hub slot like the plain access (cog.sv: stalls[6] = memop || callab ||
// retab) - 5..12 and 11..18 clocks to cog code; into hub code the branch starts as the access ends. (v104, from the
// Verilog: flat 5 / 11 before. bench81 is not run on silicon yet.)
const callAB = (reg, op) => (p, c, w, d) => {
  const imm = ((w >>> 21) & 0x7F) === op, t = imm ? p.aTarget(c, w) : p.D(c, w);
  const a = c.reg[reg] & 0xFFFFF, wwt = p.fqWait(c, p.hubWait(c, a));
  p.noteWrite(a, 4, c.t + wwt + P2.WR_LAND);
  p.wrL(a, p.retAddr(c)); c.reg[reg] = (c.reg[reg] + 4) >>> 0; if (c.wwR !== null) p.wwRegP(c, reg);
  if (!imm) { if (WC(w)) c.c = t >>> 31; if (WZ(w)) c.z = (t >>> 30) & 1; }
  const spx = a & 3 ? P2.SPAN_WR + p.fqSpan(c, wwt) : 0; p.jump(c, t); p.brLate = true; return P2.WR_BASE + 2 + wwt + spx;
};
H.CALLA = callAB(0x1F8, 0x6E); H.CALLB = callAB(0x1F9, 0x6F);
const retAB = reg => (p, c, w, d) => {
  c.reg[reg] = (c.reg[reg] - 4) >>> 0; if (c.wwR !== null) p.wwRegP(c, reg);
  const a = c.reg[reg] & 0xFFFFF, wait = p.fqWait(c, p.hubWait(c, a)), span = a & 3 ? P2.SPAN_RD + p.fqSpan(c, wait) : 0;
  const v = p.rdL(a);
  if (WC(w)) c.c = v >>> 31; if (WZ(w)) c.z = (v >>> 30) & 1;
  p.jump(c, v); p.brLate = true; return 11 + wait + span;
};
H.CALLD = (p, c, w, d, r) => {
  if (((w >>> 23) & 0x1F) === 0x1C) {                  // CALLD PA/PB/PTRA/PTRB,#A
    const reg = altrOn(w, r) ? r : 0x1F6 + ((w >>> 21) & 3), t = p.aTarget(c, w);
    p.wrReg(c, reg, p.retAddr(c)); p.jump(c, t); return 4;
  }
  if (c.inDebug && !((w >>> 18) & 1) && (w & 0x1FF) === 0x1FF && WC(w) && WZ(w)) {   // CALLD D,INB WCZ: end of the debug ISR
    const v = c.dbgRet; p.wrReg(c, (w >>> 9) & 0x1FF, p.retAddr(c)); p.debugExit(c, v); return 4;
  }
  const S = (w >>> 18) & 1 ? p.brTarget(c, w, c.pc >= 0x400) : p.rdReg(c, w & 0x1FF);
  p.wrReg(c, r, p.retAddr(c));
  if (WC(w)) c.c = S >>> 31; if (WZ(w)) c.z = (S >>> 30) & 1;
  p.jump(c, S);
  // (whatever D is: CALLD x,IRET1 WCZ is a return from INT1's routine as RETI1 is - cog.sv; bench102 reti-any. Only
  // RETI1's own encoding was, until v116, and INT1 stayed busy for good after the other)
  if (!((w >>> 18) & 1) && WC(w) && WZ(w) && c.intState) { const i = [0x1F5, 0x1F3, 0x1F1].indexOf(w & 0x1FF) + 1; if (i > 0 && c.intState[i] === 3) { if (c.intState[i] === 3 || !P2.INT_NIXB) { p.intNote(c, i, 0, c.t + P2.INT_RETI); c.intState[i] = 0; c.intIdleT[i] = c.t + P2.INT_RETI - P2.INT_EDGE; c.intLeftT[i] = c.t + 2; } } }
  return 4;
};
for (let i = 0; i < 4; i++) {
  H['RETI' + i] = (p, c) => { if (i === 0 && c.inDebug) { p.debugExit(c, c.dbgRet); return 4; } const v = c.reg[[0x1FF, 0x1F5, 0x1F3, 0x1F1][i]] || 0; c.c = v >>> 31; c.z = (v >>> 30) & 1; p.jump(c, v); if (i && c.intState) { if (c.intState[i] === 3 || !P2.INT_NIXB) { p.intNote(c, i, 0, c.t + P2.INT_RETI); c.intState[i] = 0; c.intIdleT[i] = c.t + P2.INT_RETI - P2.INT_EDGE; c.intLeftT[i] = c.t + 2; } } return 4; };
  // RESIx: CALLD IJMPx,IRETx WCZ: the next interrupt resumes after this instruction
  H['RESI' + i] = (p, c) => { const [ret, jmp] = [[0x1FF, 0x1FE], [0x1F5, 0x1F4], [0x1F3, 0x1F2], [0x1F1, 0x1F0]][i]; const v = c.reg[ret] || 0;
    c.reg[jmp] = ((c.c << 31) | (c.z << 30) | p.retAddr(c)) >>> 0; if (c.wwR !== null) p.wwRegP(c, jmp); c.c = v >>> 31; c.z = (v >>> 30) & 1; p.jump(c, v); if (i && c.intState) { if (c.intState[i] === 3 || !P2.INT_NIXB) { p.intNote(c, i, 0, c.t + P2.INT_RETI); c.intState[i] = 0; c.intIdleT[i] = c.t + P2.INT_RETI - P2.INT_EDGE; c.intLeftT[i] = c.t + 2; } } return 4; };
}
H.RET = (p, c, w, d) => { p.ret(c, WC(w), WZ(w)); return 4; };
H.RETA = retAB(0x1F8); H.RETB = retAB(0x1F9);
H.JMPREL = (p, c, w, d) => { const D = p.DL(c, w, d.lb); p.jump(c, c.pc >= 0x400 ? c.pc + ((D & 0x3FFFF) << 2) : c.pc + D); return 4; };
// (r differs from the D field only after an ALTR: then the result goes there - cog.sv, bench90 on silicon; LOC, CALLD #A,
// CALLPA / CALLPB and XORO32 wrote their own register whatever ALTR said until v111)
const altrOn = (w, r) => r !== ((w >>> 9) & 0x1FF);
H.LOC = (p, c, w, d, r) => { const reg = altrOn(w, r) ? r : 0x1F6 + ((w >>> 21) & 3); let a = w & 0xFFFFF; if ((w >>> 20) & 1) a = (c.pc + sx(a, 20)) & 0xFFFFF; p.wrReg(c, reg, a); return 2; };
const djmp = (f) => (p, c, w, d, r) => {
  const hubx = c.pc >= 0x400;
  const v = f(p, c, w, r);
  const t = p.brTarget(c, w, hubx);
  if (v) { p.jump(c, t); return 4; }
  return 2;
};
const dec = (p, c, w, r) => { const v = (p.D(c, w) - 1) >>> 0; p.wrReg(c, r, v); return v; };
const inc = (p, c, w, r) => { const v = (p.D(c, w) + 1) >>> 0; p.wrReg(c, r, v); return v; };
H.DJZ = djmp((p, c, w, r) => dec(p, c, w, r) === 0); H.DJNZ = djmp((p, c, w, r) => dec(p, c, w, r) !== 0);
H.DJF = djmp((p, c, w, r) => dec(p, c, w, r) === 0xFFFFFFFF); H.DJNF = djmp((p, c, w, r) => dec(p, c, w, r) !== 0xFFFFFFFF);
H.IJZ = djmp((p, c, w, r) => inc(p, c, w, r) === 0); H.IJNZ = djmp((p, c, w, r) => inc(p, c, w, r) !== 0);
H.TJZ = djmp((p, c, w, d) => p.D(c, w) === 0); H.TJNZ = djmp((p, c, w, d) => p.D(c, w) !== 0);
H.TJF = djmp((p, c, w, d) => p.D(c, w) === 0xFFFFFFFF); H.TJNF = djmp((p, c, w, d) => p.D(c, w) !== 0xFFFFFFFF);
H.TJS = djmp((p, c, w, d) => (p.D(c, w) >>> 31) === 1); H.TJNS = djmp((p, c, w, d) => (p.D(c, w) >>> 31) === 0);
H.TJV = djmp((p, c, w, d) => (p.D(c, w) >>> 31) !== c.c);
// ── events and interrupts (cog.sv: "event trap", "INTERRUPTS") ──────────────────────────────────────────────
// Event codes (also SETINTx sources): 0 INT, 1-3 CT1-3, 4-7 SE1-4, 8 PAT, 9 FBW, 10 XMT, 11 XFI, 12 XRO, 13 XRL,
// 14 ATN, 15 QMT. Each event has a source signal (one clock wide for edges, held for levels such as CT-passed or
// a pin-high mode) and a trap bit that the signal sets and that JEV/JNEV/POLLEV/WAITEV clear. A level source
// sets its trap again on the next clock. Sources are worked out lazily: fire(c, code, a, b) gives the first clock
// in (a, b] with the signal high (Infinity if none). Not modelled: FBW, XMT, XRO, XRL (never fire).
const EV = { INT: 0, CT1: 1, CT2: 2, CT3: 3, SE1: 4, SE2: 5, SE3: 6, SE4: 7, PAT: 8, FBW: 9, XMT: 10, XFI: 11, XRO: 12, XRL: 13, ATN: 14, QMT: 15 };
// Timings fitted to bench10 on silicon (20 and 200 MHz):
//   EV_CT: clocks after CT reaches the ADDCT target that the CT event is seen; SE_LAG: clocks between INA showing
//   a pin's new level and the SE edge reaching the trap; EV_VALID: SETSE/SETPAT need 2 clocks before reporting
const EV_CT = envN('P2_EV_CT', 2), SE_LAG = envN('P2_SE_LAG', 3), PAT_LAG = envN('P2_PAT_LAG', 2), EV_VALID = 2;
const INT_LEAD = envN('P2_INT_LEAD', 1), WAIT_TO = envN('P2_WAIT_TO', 1), INT_SETUP = envN('P2_INT_SETUP', 3);
P2.prototype.evInit = function (c) {
  c.trapClr = new Float64Array(16).fill(-Infinity);   // last clear of each trap bit
  c.trapHit = new Float64Array(16).fill(Infinity);    // first source signal after that clear (cached)
  c.trapScan = new Float64Array(16).fill(-Infinity);  // fire() has been looked at up to here
  c.se = [null, null, null, null];                    // SETSEx: { cfg, t }
  c.pat = null; c.intSel = [0, 0, 0, 0]; c.intStall = false; c.intStallT = -Infinity;
  c.intState = [0, 0, 0, 0];                          // 0 idle, 2 pending, 3 in its ISR (int 0 = debug, kept elsewhere)
  c.intIdleT = [0, -Infinity, -Infinity, -Infinity]; c.intPendT = [0, Infinity, Infinity, Infinity]; c.intLeftT = [0, -Infinity, -Infinity, -Infinity];
  c.intTrig = [Infinity, Infinity, Infinity, Infinity]; c.intEntered = [];
  c.atnT = []; c.lutEv = []; c.prevStart = -Infinity;
  c.qmt = false; c.qmtT = -Infinity;                   // (a QMT of the cog's last run is not there after a restart: cog.sv trap, !exec - bench107)
  if (c.bootSe) c.trapHit[4] = 0;                       // (cog 0: the boot ROM's SE1 is still flagged, bench83)
};
// level of the cog's view of a pin at clock x (INA/INB)
P2.prototype.evPin = function (pin, x) { return (this.inPort(pin >> 5, x) >>> (pin & 31)) & 1; };
// candidate clocks in (a, b] where a pin's level might change: every clock for smart/USB/wired pins, otherwise
// only where the pins were rewritten
// (a pin whose mode is only pad settings isn't busy: its changes are the pin log's (a clock later when clocked) or its
// pad's flips)
const padQuiet = m => !((m >>> 0) & 0xF000003E) && (((m >>> 0) >>> 19) & 3) !== 2;
P2.prototype.pinChanges = function (pins, a, b, cap) {
  const oD = (this.pinCfg || this.buildPinCfg()).othDyn;
  const busy = pins.some(p => (this.smart[p].mode && !padQuiet(this.smart[p].mode)) || ((oD[p >> 5] >>> (p & 31)) & 1) || (this.wireOf && this.wireOf.has(p)) || this.usbTouches(p) || (this.devPins && this.devPins[p]) || (this.sources && this.sources[p] && !(this.circ && this.circ.pinNode[p] !== -3)));
  if (pins.length === 1 && !((this.smart[pins[0]].mode >>> 1) & 31) && ((this.smart[pins[0]].mode >>> 23) & 1)) {   // (a filtered plain pin: its filter's steps)
    const { P, ph } = this.filtOf((this.smart[pins[0]].mode >>> 21) & 3), o = P === 1 ? P2.FILT_OUT0 : P2.FILT_OUT, out = [];
    let x = Math.floor(a) + 1; x += (((ph + P2.FILT_PH + o - x) % P) + P) % P;
    for (; x <= b && out.length < cap; x += P) out.push(x);
    return out;
  }
  if (busy) { const out = []; for (let x = Math.floor(a) + 1; x <= b && out.length < cap; x++) out.push(x); return out; }
  const q = this.pinQ || [], out = [];
  const clk = pins.some(p => (this.smart[p].mode >>> 16) & 1);
  for (const e of q) { if (e.t > a && e.t <= b) out.push(e.t); if (clk && e.t + 1 > a && e.t + 1 <= b) out.push(e.t + 1); }
  if (clk) out.sort((x, y) => x - y);
  if (this.circ) {                                   // (breadboard pins: where their voltage crosses VIO/2; for one pin's event the first two do; pads: their flips)
    let any = 0; for (const p of pins) if (this.circ.padOf[p] >= 0) any += 1 + this.padCross(p, a, b, out); else if (this.circ.pinNode[p] >= 0) any += 1 + this.bbCross(p, a, b, pins.length === 1 ? 2 : Infinity, out);
    if (any) { out.sort((x, y) => x - y); return out.filter((x, i) => x > a && x <= b && x !== out[i - 1]); }
  }
  return out;
};
P2.prototype.fire = function (c, code, a, b) {
  if (b <= a) return Infinity;
  switch (code) {
    case 1: case 2: case 3: {                          // CT passed: high from the target until the next ADDCT
      const at = c.ctAt[code] + EV_CT;
      return at <= b ? Math.max(at, Math.floor(a) + 1) : Infinity;
    }
    case 4: case 5: case 6: case 7: return this.fireSE(c, code - 4, a, b);
    case 8: return this.firePat(c, a, b);
    case 9: { for (const t of c.fbwList || []) if (t > a && t <= b) return t; return Infinity; }
    case 10: case 11: case 12: return this.fireX(c, code, a, b);
    case 13: { this.xFlush(b + this.pinLag()); for (const t of c.xrlList || []) if (t > a && t <= b) return t; return Infinity; }
    case 14: { for (const t of c.atnT) if (t > a && t <= b) return t; return Infinity; }
    case 15: return c.qmt && c.qmtT > a && c.qmtT <= b ? c.qmtT : Infinity;
    case 0: { for (const t of c.intEntered) if (t > a && t <= b) return t; return Infinity; }
  }
  return Infinity;
};
P2.prototype.fireSE = function (c, j, a, b) {
  const se = c.se[j]; if (!se) return Infinity;
  const cfg = se.cfg, from = Math.max(a, se.t + EV_VALID - 1);
  if (b <= from) return se.stale && se.stale > a && se.stale <= b ? se.stale : Infinity;
  const stale = se.stale && se.stale > a && se.stale <= b ? se.stale : Infinity;
  let hit = Infinity;
  if (!(cfg >>> 4)) {                                  // LUT read/write of $1FC-$1FF: this cog's own, or the companion's
    const other = (cfg >>> 3) & 1, wr = (cfg >>> 2) & 1, ad = 0x1FC | (cfg & 3);
    for (const e of c.lutEv) if (e.t > from && e.t <= b && e.other === !!other && e.wr === !!wr && e.a === ad) { hit = e.t; break; }
  } else if (!(cfg >>> 6)) {                           // hub lock owned / freed / changed
    const k = (cfg >>> 4) & 3, L = cfg & 15, h = this.lockHist[L];
    for (let i = 1; i < h.length; i++) { const [t, v] = h[i], pv = h[i - 1][1]; if (t > from && t <= b && v !== pv && (k === 3 || (k === 1 ? v : !v))) { hit = t; break; } }
  } else {                                             // pins: sampled at x, seen in the trap at x + SE_LAG
    const m = cfg >>> 6, pin = cfg & 63;
    const xa = Math.max(Math.floor(a) - SE_LAG, se.t + EV_VALID - 1), xb = b - SE_LAG;
    if (xb > xa) {
      // (v154: a wait polled again from the same start resumes where the last look found nothing - the past doesn't
      // change. Each look went over the whole wait again: a smart pin's every clock is a candidate, so the boot ROM's
      // 100 ms serial window, polled by JCT1, took hours)
      const sc = se.scan && se.scan.a === xa && se.scan.b > xa && se.scan.b <= xb ? se.scan.b : xa;
      if (m >= 4) {                                    // level: high (%11x) or low (%10x)
        const want = (m >>> 1) & 1 ? 1 : 0;
        if (sc === xa && this.evPin(pin, xa + 1) === want) hit = xa + 1 + SE_LAG;
        // (a list that came back full is not the whole window: go on from its end. A smart pin's IN more than 200000
        // clocks into one wait was never found until v112 - bench93's PWM frame of 65336 steps)
        else for (let xs = sc === xa ? xa + 1 : sc, more = true; more && hit === Infinity;) {
          const ch = this.pinChanges([pin], xs, xb, 200000); more = ch.length >= 200000 && xs - xa < 2000000;   // (a window may have no end: 2 M clocks a call)
          for (const x of ch) { xs = x; if (this.evPin(pin, x) === want) { hit = x + SE_LAG; break; } }
        }
      } else {                                         // %001 rise, %010 fall, %011 either
        let prev = this.evPin(pin, sc);
        for (let xs = sc, more = true; more && hit === Infinity;) {
          const ch = this.pinChanges([pin], xs, xb, 200000); more = ch.length >= 200000 && xs - xa < 2000000;
          for (const x of ch) {
            xs = x;
            const v = this.evPin(pin, x);
            if (v !== prev && (m === 3 || (m === 1 ? v : !v))) { hit = x + SE_LAG; break; }
            prev = v;
          }
        }
      }
      if (hit === Infinity) se.scan = { a: xa, b: xb };
    }
  }
  return Math.min(hit, stale);
};
P2.prototype.firePat = function (c, a, b) {
  const pt = c.pat; if (!pt) return Infinity;
  const from = Math.max(a - PAT_LAG, pt.t + EV_VALID - 1), w = pt.port;  b -= PAT_LAG;
  const match = x => (((this.inPort(w, x) & pt.mask) >>> 0) === pt.match) === pt.eq;
  let prev = match(Math.floor(from));
  const pins = []; for (let i = 0; i < 32; i++) if ((pt.mask >>> i) & 1) pins.push(w * 32 + i);
  for (const x of this.pinChanges(pins, from, b, 200000)) { const v = match(x); if (v && !prev) return x + PAT_LAG; prev = v; }
  return Infinity;
};
// is trap bit `code` set at clock t? (scanning the source from the last clear)
P2.prototype.trapAt = function (c, code, t) {
  if (c.trapHit[code] === Infinity && c.trapScan[code] < t) {
    const from = Math.max(c.trapClr[code], c.trapScan[code]);
    c.trapHit[code] = this.fire(c, code, from, t);
    c.trapScan[code] = t;
  }
  return c.trapHit[code] <= t;
};
// the streamer's capture is written out once it's done (XFI)
P2.prototype.xfiDone = function (c) { this.xAdv(c, c.t); if (c.stream && c.t >= c.stream.end) this.streamFinish(c, c.t); };
// (v124: INT1..3's states for the Events strip, while an Events window watches the cog - [clock, j, state: 0 idle,
// 2 pending, 3 in its routine]. "Pending" is found when the cog next looks, and dated by its signal's clock: the
// log is not in clock order (sysSpan sorts). The oldest entries go into int0 when the log is cut)
P2.prototype.intNote = function (c, j, s, t) {
  const L = c.intLog; if (!L) return;
  L.push(t, j, s);
  if (L.length > 3 * 2048) { for (let i = 0; i < 3 * 1024; i += 3) c.int0[L[i + 1]] = L[i + 2]; L.splice(0, 3 * 1024); c.evFrom = Math.max(c.evFrom, L[0]); }
};
// (evLog, while an Events window watches the cog - sysWatch: a flag that was set when it is cleared goes to the log
// as [code, the clock it was set, the clock it is cleared]; a clear nothing looked at first is scanned for here)
P2.prototype.trapClear = function (c, code, t) {
  if (c.evLog && c.trapHit) {
    let h = c.trapHit[code];
    if (h === Infinity && c.trapScan[code] < t) { try { h = this.fire(c, code, Math.max(c.trapClr[code], c.trapScan[code]), t); } catch (e) { h = Infinity; } }
    if (code === 4 && c.bootSe) h = Math.min(h, c.evFrom);
    if (h <= t) { const L = c.evLog; L.push(code, h, t); if (L.length > 3 * 2048) { L.splice(0, 3 * 1024); c.evFrom = Math.max(c.evFrom, L[2]); } }
  }
  if (code === 4) c.bootSe = false; c.trapClr[code] = t; c.trapHit[code] = Infinity; c.trapScan[code] = t; };
// an event's source changed (SETSEx, SETPAT, ADDCTx): forget what was scanned past this point
P2.prototype.trapReset = function (c, code, t) { if (c.trapHit[code] > t) c.trapHit[code] = Infinity; c.trapScan[code] = Math.min(c.trapScan[code], t); };

// interrupts: INT1-3 take their SETINTx source (or TRGINTx); a pending interrupt is entered (CALLD IRETx,IJMPx WCZ)
// before the instruction after the one that was executing when it became pending (silicon, bench10: the
// instruction after TRGINT1 or ALLOWI still runs; WAITX holds it off until done), INT1 before INT2 before INT3,
// never inside AUGx/ALTx/SETQ/REP sequences, under STALLI, or while the debug ISR runs
const IREG = [null, [0x1F5, 0x1F4], [0x1F3, 0x1F2], [0x1F1, 0x1F0]];
P2.prototype.intPending = function (c, j, t) {
  if (c.intState[j] !== 0) return c.intState[j] === 2 ? c.intPendT[j] : Infinity;
  let at = c.intTrig[j] > c.intIdleT[j] ? c.intTrig[j] : Infinity;
  const src = c.intSel[j];
  // the interrupt takes the event's source signal, a clock before it reaches the trap
  if (src) at = Math.min(at, this.fire(c, src, Math.max(c.intIdleT[j], c.intSelT[j] || -Infinity) + INT_LEAD, t + INT_LEAD) - INT_LEAD);
  return at;
};
P2.prototype.intCheck = function (c) {
  if (!c.intState || c.inDebug) return false;
  // (nothing can be pending: no interrupt is pending, none has a source and TRGINT hasn't fired: see intPending)
  if (c.intForce) { const j = c.intForce; c.intForce = 0; this.intEnter(c, j, c.t, false); return true; }
  const S = c.intState, sel = c.intSel, tr = c.intTrig, idle = c.intIdleT;
  if (S[1] !== 2 && (S[1] !== 0 || (!sel[1] && (tr[1] > idle[1] ? tr[1] : Infinity) === Infinity)) &&
      S[2] !== 2 && (S[2] !== 0 || (!sel[2] && (tr[2] > idle[2] ? tr[2] : Infinity) === Infinity)) &&
      S[3] !== 2 && (S[3] !== 0 || (!sel[3] && (tr[3] > idle[3] ? tr[3] : Infinity) === Infinity))) return false;
  if (c.augS >= 0 || c.augD >= 0 || c.altD >= 0 || c.altS >= 0 || c.altW >= 0 || c.altHi >= 0 || c.altR >= 0 || c.altN >= 0 || c.qFresh || c.rep || c.nextS !== null) return false;
  if (c.noIntAt === c.t) return false;   // (right behind CRCNIB / GETCT WC: cog.sv int0_inh, bench95 int-hold - one more instruction runs)
  // (v234, tqx11 on silicon - two interrupts: PRIORITY IS BY CYCLE TOO. A higher interrupt holds a lower one off while it is
  // in its routine, or pending WITH ITS SIGNAL IN before the last cycle began (int_state 10: cog.sv int_pend) - one whose
  // signal came during that cycle does not, the lower one's CALLD goes ahead, and the higher one takes the slot behind
  // that CALLD. And the slot behind a RETIx is not open to a lower one: the state leaves 11 at RETIx's own go
  // (c.intLeftT), so the flushed slot runs first.)
  // (tqx35, three at once: the slot behind a branch comes first IN TIME - a lower interrupt whose signal was in before the
  // branch takes it, though a higher one became ready during the branch; that one then takes the slot behind the
  // lower one's CALLD. So: first the slot behind the branch, by priority; then the instruction boundary, by priority.)
  let free = -Infinity; const okMid = [false, false, false, false], okEnd = [false, false, false, false];
  for (let j = 1; j <= 3; j++) {
    if (c.intState[j] === 3) continue;
    const freeJ = free; if (c.intLeftT && c.intLeftT[j] > free) free = c.intLeftT[j];
    const pt = this.intPending(c, j, c.t);
    if (pt === Infinity) continue;
    if (c.intState[j] === 0) { this.intNote(c, j, 2, pt); c.intState[j] = 2; c.intPendT[j] = pt; }
    // the CALLD can take the place of the next instruction, or of a taken branch's refetch, at least INT_SETUP
    // clocks after the interrupt's signal (bench10: TRGINT1 and ALLOWI let one more instruction run first)
    const ready = Math.max(pt + (c.pc >= 0x400 ? P2.INT_SETUP_HUB : INT_SETUP), c.intStallT);
    // (v234, tqx9 on silicon and cog.sv's int_state: the signal is taken up at an instruction cycle's END ("go": 00 -> 10), the
    // NEXT cycle runs whole, whatever its length, and the CALLD follows it. So what counts is where the LAST cycle began,
    // not the clock now: an interrupt that comes during a WAITX or a long hub instruction is entered one instruction
    // after it. A taken branch is two cycles - the instruction and the flushed slot behind it (lastBr).)
    if (P2.INT_XB && c.xbRan) continue;
    const lastCyc = c.lastCyc0 + 2;
    // (the slot behind a branch: the signal must be in before the BRANCH began - tq175 on silicon, _RET_ on a block write)
    okMid[j] = c.brMid > c.prevStart && (P2.INT_CYC ? c.prevStart + 2 : c.brMid) >= ready && (!P2.INT_PRI || c.prevStart >= freeJ);
    okEnd[j] = (P2.INT_CYC ? lastCyc : c.t) >= ready && (!P2.INT_PRI || c.lastCyc0 >= freeJ);
  }
  if (c.intStall) return false;
  for (const mid of [true, false]) for (let j = 1; j <= 3; j++) {
    if (c.intState[j] === 3) break;                    // in its routine: nothing lower comes
    if (c.intState[j] !== 2) continue;
    if (!P2.INT_PRI) { if (!mid && (okMid[j] || okEnd[j])) { this.intEnter(c, j, okMid[j] ? c.brMid : c.t, true); return true; } break; }
    if (mid ? !okMid[j] : !(okMid[j] || okEnd[j])) continue;   // not in yet: it holds nothing off
    const slot = mid ? c.brMid : c.t;
    this.intEnter(c, j, slot, true);
    return true;
  }
  return false;
};
// the CALLD of an interrupt, at clock slot. busy: the state goes to 11 ("in its routine") - not when a NIXINT ran in the very
// cycle the CALLD was fetched in (c.intForce: tqx13 on silicon - the routine runs all the same, with the state 00: nothing
// is held off, the pattern of a SKIP goes on, and a source still up enters it again from inside)
P2.prototype.intEnter = function (c, j, slot, busy) {
  const [ret, jmp] = IREG[j];
  if (c.skAltOk) { c.skip = c.skAlt >>> 0; c.skCancel = false; c.skAdv = 0; c.skAltOk = false; }   // (v234: the pattern waits unshifted - skGo)
  c.wtry = -1; c.t = slot; c.prevStart = slot; c.lastBr = true; c.lastCyc0 = slot + 2; c.brMid = P2.INT_PRI ? slot + 2 : -1;   // (the slot behind the CALLD itself: a higher interrupt can have it)
  c.reg[ret] = ((c.c << 31) | (c.z << 30) | this.retAddr(c)) >>> 0; if (c.wwR !== null) this.wwRegP(c, ret);
  if (busy) { this.intNote(c, j, 3, c.t); c.intState[j] = 3; }
  c.intEntered.push(c.t); if (c.intEntered.length > 32) c.intEntered.shift();
  // the entry is CALLD IRETx,IJMPx WCZ: C and Z come from IJMPx[31:30] (what RESIx saved for the ISR)
  const to = c.reg[jmp] >>> 0; c.c = to >>> 31; c.z = (to >>> 30) & 1;
  this.jump(c, to & 0xFFFFF); c.pfA = -1; c.pf2A = -1;
  c.t += c.pc >= 0x400 ? this.hubBranch(c, c.pc, P2.HB_IPHASE) : 4;
};
// an instruction is about to start: interrupts first (debug interrupts are handled by step itself)
P2.prototype.evBefore = function (c) {
  if (!c.intState) this.evInit(c);
  if (c.waitInt) { c.waitInt = false; c.prevStart = c.t; return false; }   // (a WAITINT still waiting: nothing is taken before it)
  if (this.intCheck(c)) return true;
  c.prevStart = c.t;
  return false;
};

function evClearCode(name) { return name in EV ? EV[name] : -1; }
// (POLLxxx / Jxxx / JNxxx clear the trap up to the clock after them; XMT and XRO only up to their own clock: one
// arriving the clock after stays - bench74 (POLLXRO), bench75 (POLLXMT / JXMT: the simulator lost it, and a
// loop keeping the streamer's buffer full waited forever))
const evClr = code => code === 10 || code === 12 ? XEV_CLR : 1;
for (const [k, code] of Object.entries(EV)) {
  H['J' + k] = (p, c, w, d) => { const t = p.brTarget(c, w, c.pc >= 0x400), v = p.trapAt(c, code, c.t); p.trapClear(c, code, c.t + evClr(code)); if (v) { p.jump(c, t); return 4; } return 2; };
  H['JN' + k] = (p, c, w, d) => { const t = p.brTarget(c, w, c.pc >= 0x400), v = p.trapAt(c, code, c.t); p.trapClear(c, code, c.t + evClr(code)); if (!v) { p.jump(c, t); return 4; } return 2; };
  H['POLL' + k] = (p, c, w, d) => { const v = p.trapAt(c, code, c.t); if (code === 11 && v) p.xfiDone(c); p.trapClear(c, code, c.t + evClr(code)); p.flags(c, w, v, v); return 2; };
  H['WAIT' + k] = (p, c, w, d, r, qf) => {
    if (code === 14 && !qf) {                          // WAITATN with no timeout sleeps until COGATN wakes it
      if (p.trapAt(c, code, c.t)) { p.trapClear(c, code, c.t + 1); return 2; }
      c.pc = (c.pc >= 0x400 ? c.pc - 4 : c.pc - 1) & 0xFFFFF; c.waitAtn = true; c.t = Infinity; p.br = p.again = true; return 0;
    }
    if (!p.wRetry) { c.wFrom = c.t; c.wDead = qf ? c.t + ((c.q - ((c.t + P2.CT_OFF) >>> 0)) >>> 0) : Infinity; }
    const deadline = c.wDead;      // (worked out once, as the wait begins: a try that had gone past it would find it 2^32 clocks on)
    // look ahead no further than the other cogs have run (what they do later can still raise the event)
    let horizon = Infinity; for (const o of p.cogs) if (o !== c && o.running) horizon = Math.min(horizon, o.t);
    const selfTimed = code >= 1 && code <= 3 || code >= 10 && code <= 12;
    const upto = Math.min(deadline, selfTimed ? Infinity : (horizon === Infinity ? c.t + 1e6 : Math.max(horizon, c.t + 1)));
    if (!p.trapAt(c, code, Math.min(upto, 9e15))) {
      if (deadline <= upto) { c.t = Math.max(c.wFrom, deadline + WAIT_TO); if (WC(w)) c.c = 1; if (WZ(w)) c.z = 1; return 2; }
      if (upto >= 9e15) { c.t = Infinity; p.br = p.again = true; c.pc = (c.pc >= 0x400 ? c.pc - 4 : c.pc - 1) & 0xFFFFF; return 0; }
      c.pc = (c.pc >= 0x400 ? c.pc - 4 : c.pc - 1) & 0xFFFFF; p.br = p.again = true;   // not yet: try again from there (again: the same instruction still waiting - no branch, no clocks of its own, a REP goes on. v259-pre6: it cost 4 a try, and an event inside them woke the cog up to 3 clocks late: SETQ + WAITATN on his P2 Edge, bench/lut_clash.spin2)
      c.t = upto; if (qf) c.qFresh = true; return 0;
    }
    const at = c.trapHit[code];
    c.t = Math.max(c.wFrom, at);
    if (code === 11) c.pendXfi = true;                 // (the capture is written when the cog runs on, once the others have caught up)
    p.trapClear(c, code, c.t + 1);
    if (WC(w)) c.c = 0; if (WZ(w)) c.z = 0;                // (cog.sv aw_cz: both flags are the timeout)
    return 2;
  };
}
// WAITINT is done when INT1..3 is pending or in service (cog.sv waitevent_done: |int_state[3:1]), not on the
// "an interrupt occurred" trap: under STALLI it returns when one becomes pending, and without STALLI the interrupt
// is taken after WAITINT, not before it. (v104, from the Verilog. bench81 is not run on silicon yet.)
H.WAITINT = (p, c, w, d, r, qf) => {
  if (!c.intState) p.evInit(c);
  if (!p.wRetry) { c.wFrom = c.t; c.wDead = qf ? c.t + ((c.q - ((c.t + P2.CT_OFF) >>> 0)) >>> 0) : Infinity; }
    const deadline = c.wDead;      // (worked out once, as the wait begins: a try that had gone past it would find it 2^32 clocks on)
  let horizon = Infinity; for (const o of p.cogs) if (o !== c && o.running) horizon = Math.min(horizon, o.t);
  const upto = Math.min(deadline, horizon === Infinity ? c.t + 1e6 : Math.max(horizon, c.t + 1));
  let at = Infinity; for (let j = 1; j <= 3; j++) at = Math.min(at, c.intState[j] ? c.wFrom : p.intPending(c, j, upto));
  // (the instruction after WAITINT still runs before the interrupt is entered: bench81 on silicon, v109)
  if (at <= upto) { c.t = Math.max(c.wFrom, at + 1); p.trapClear(c, 0, c.t + 1); c.intStallT = Math.max(c.intStallT, c.t + 3); if (WC(w)) c.c = 0; if (WZ(w)) c.z = 0; return 2; }
  if (deadline <= upto) { c.t = Math.max(c.wFrom, deadline + WAIT_TO); if (WC(w)) c.c = 1; if (WZ(w)) c.z = 1; return 2; }
  c.pc = (c.pc >= 0x400 ? c.pc - 4 : c.pc - 1) & 0xFFFFF; p.br = p.again = true; c.t = upto; if (qf) c.qFresh = true; c.waitInt = true; return 0;
};
// The boot ROM (verilog/Prop2_ROM, 16300 bytes of its 16 KB; the rest is 0). Cog 0's cold boot copies it to $FC000 and runs
// it there (cog.sv, hub.sv), and the loader that takes a program in leaves it: a program built without DEBUG finds
// the whole image at $FC000 .. $FFFFF (and at $7C000, the same RAM) - bench97 on silicon: its rolling sum is the
// file's. A DEBUG program's own start-up puts the debugger over it. Zeros until v112.
const ROM_B64 = 'AAiA/z8ADPwyyAb2HwTc/EB+dP0ByqbwH8om9ADKYv36yW77PwAM/CjEZP3gBwD/LAEG+ylSZf3hBwD/uCAE+yh+ZP3/////AP5v/DGCTPswwkz7CsgG9i9gTPsrfEz8L35M/Ch+ZP0AAAf77XZM+8wHkM3rekz7DACQzel4TPtgxY/NeAOQ/Vl6ZP1YeGT9Ae5n9ll0ZP3oBEz75xBM++YgTPtQdGT948xc++IyXfsCAID/H7hn/d8IXPveClz7mAOw/QHILvQ8AJBdAMgu9Oj/n10g7Af22AZc+wrKxvkAAIz8dAOw/RXIYv39y277AAB8/AAF3PwSzGL9ZssC8VLLCvIAjob0xnhMW2DFj03sApD9GsgG9vYBiPxkBdj8FZRg/QGUBPEAAAQCAI4O9FB6ZF1QeGRdKP5lrQAABKtZdmT9A3ZM+2QGkD0cBJD9WOxj/R88ZP1Q7GP9Hyxl/UDscw0I7Af2WXpk/RjuJ/BYemT9Ae438Fp2ZP1ZeGT9WHhk/fvtbwsICNz8WXhk/Vh4ZP1AdHT9Acim8C0AZP0A0o76AdSO+j3TkvI91ZIyPtMy+gDUkjI/1TL6ANKSMvX/O8v16Tv7AAIM/EDTAvoH0sb4P9IW/D7SFvz16Tv7QX5k/QCMBvwgfmf99ek7+wDUjvo/1p76GNZG8D7WDvJs1zJcD9gGV/X/O1tA1QL6B9TG+D/UFvw+1Bb89f87++RYAAAFLwAAKFwAAJIkAADAxi0AWAIAAHw4AAAiAABgJgAA/yYAAHcAAAAAcG9yUGtoQ19rbENfeGVIX3R4VF8NClByb3BfVmVyIEcNCgAALgAAAFByb3AAAAAAAAD/A34AAAB+AAAAAAAAAAAAAAAAAAAAAAAAAAAmAAABAAAgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/Qn9SUAZP0A2Ab2ANoG9kB+ZP0/fAz8PvgM/EF8ZP0BiAb8AIoG/AACHPwAACz8IABn/R3pB/YlCGT9A/RH9RrIYv1ByWL6AMwG9tQBsP0byA7yKNCPrQTIDvKIyo+tZssa+WTNAvlIywry3P+fXUzNCvJcAJCtS80K8rAAkK1KzQryGACQrUnNCvK8/59d7ACw/U3HBvbAAbD9oP+f/dwAsP0cAbD9lP+fPS6iBvakAbD9GMhG92TLAvYDyib1AMpi/SQBgP8f4Gf9AMhi/Sz/n/2oALD9AMYG9kQBsP1byZ75ZAEo9PD/n12AyW75AMri+AfKLvQGzGagZc1CpQbGBqEIxvaiZskChmPJQoAVyGKNAMj+iWjJAoVkzwKBCNAmgLT/n60P2ib3IACQ/UwAsP2MALD9FchizQDI/sloyQLFZM8CwQjQJsDk/5/NtACw/X7IDvIcAJCtP8gO8tz+n11Sz2r1LqIGpiGiBlbkALD9ss+e+xABsP0AAOz8AY4m9P7HBvY4ALD9sP6fPWTNCvY+hgZcAMaW+f7NAvUgALD9mP6fPWTNCvKQ/p9dAMb+9ND/nz0Azgb2/9AG9gAAjAxAALD9JACw/RgAkD1kywL2FACw/WTLgsj0/5/NZckC9m/gdf0P2iYHNACw/VPJnvlkARD0LQBkPQbILvQJyAZRD8gGBRgAsP1byZ75ZAEo9PD/n10tAGT9Gshi/UHJYvoEAsz7bdkK8vT/n61tyaL6D9oGBwCODvQBjhb09oVu20QAsP109Z+tAchi/QACZP0DyGL9UccG9gHGtvlpywL2DspG8P/Lbvtjy2r5AMzi+ADMngs+zCb8HwJk/T7Mnvr4/5/N4P+f/SUAZP0D9Cf1HfZH9wEADPwAAAz8PwAM/D4ADAwAmgf2UACw/ZACsK14A7Ct7ASw/QABgP0gALD9rAKwrQCaB/ZgA7Ct1ASw/S0AZP0IALD9lAKwrej/n/0Bmgf2WHhk/R88ZP1QeGT9Hyxl/UB4dP1AApA9AL4H9ll4ZP1YemT9WXZk/cAE3PwfxGT9T3pk/R/EZP0almP9SQIA/+CXB/EKlAf2QIAH9gCCB/aVhAf2uAOw/eHkAD+AlwcxDACQPR/EZP33lW/76AGQ/UiAB/aqgwf2h4QH9pADsP0cAJDtBwAA//+LB/Wqiw/yAAAg/wCGB/a8AZBdDACQ/QWMD/KwAZBdAIYH9neAB/YAggf2UAOw/ZwBkO1pgAf2w4MD9kgDsP3g/58diAGQzQCGD/IJnAemHACQrXqAB/YAggf2KAOw/WwBkN0eii/0CZwHpgCcB1ZQgAf2AQAA/wCCB/YIA7D97P+fHUgBkN3frQP21rUD9kmAB/agArD9NAGQXUqAB/aUArD9KAGQXQCuB/ZkArD9MZpj/dgBsP3WtQP2vrUH8dqLw/p/ig/1BAGQXQS0B/Hai8P6DIoP8guKD1LwAJBdPLQH8dqL4/pVAAD/VZgH9syLC/LYAJBd1rUD9r61B/EItAfx2qED+wS0B/HaqwP70K8D9vwBsP0xmmP9cAGw/da1A/YLtAfx2ovj+gEAAP8Aig/ymACQXQK0B/Han8P6z5+D9wG0B/HapeP60KUD8QK0B/Hai8P6AooP8nAAkF0UtAfx2qcD+wGmZ/DSpwPxDLQH8dqj4/rQowPxzrUH8dqL4/rMiwvyRACQXdGvA/aAAbD91rUD9tqLA/upsCD/UooP8uS1B/HaiwP7uaAwr3KKD6IatAfx2ovj+syLC6IMAJBd0q8D9kgBsP1vHmwNb+B9DaGnJ/9fuAf2LygZ/1S7B/YkLAD/Qr0H9hQAsP0tAGStpCwA/0K9B/YEALD9LQBk/f9/AP//vQf1068D9s+xw/n8ALD9ELIH9ta1A/baiwv7BACQXW8AbA3ciwvyBLQH8dqLA/vdiwuiBLQH8dqLA/v/f2z//4sH9d6LC6IQAJCtGLQH8fGzb/sBrgfx7LFvCwy0B/HaqeP6EKhn8Aa0B/Hai+P6xalD9QKoh/HPqWPw06kD8QK0B/HasQMLfLUH9tqLA/u5Nzj/UIoP8kgAkK25Nyj/UIoP8i0AZF10tQf22qkD+3i1B/basQP71K8D9uADAP8AsCfz/7EH8QmwR/A8ALD9ArBn+ygAsP3+sW/7AZoP8i0AZK1IAbD974sHVn+KB6YoimP93wEA+wAAgF0gAID9Aa4H8QEAAP8ArAfx17cD9ta1A/YBAAD/AJAH9lGAB/bbgwP2zoNj8AwAsP0tAGT9EJAH9gCCB/YalmP94eQA/4CXB/EwALD9LQBkXWQAsP3+ig/yLQBkXZwAsP3ai0P8AbQH8fyRb/uMALD9iACw/Ul4ZP1vHmwNAYgH9gQAkP0AiAf2SHhk/WwAsP3AjwP2aACw/cGPA/ZUALD9wo8D9lgAsP0MALD9MYhj/Ul4ZP0tAGT9QACw/f+KD/IQAJBdGoxj/caXs/Lo/589b+B9DcWNA/ZIgA/yeoAPUgQAkF0IALD9AYzP9wGMlwIBjmf2IJIH9gwAkP0Bjmf2GI4n8AiSB/YAigf2AY438Eh6ZP1KdmT9HwRk/Ul6ZP0fBmT9QHR0/QGKp/D3k2/7SHpkDUl4ZP3A/7/9AAAe/wD2J/UtAHz9AAAAACUAZP0D9Cf1AQAM/AAADAzs/7/94AcA/wDeB/YNwAf2PsAn/PwAsP3UArD9+P+f/eAHAP8A3gf2AIIA/wfAB/YAAID/PvgM/D7AF/xBfGT9AACA/z98DPw/wBf8QX5k/Q3AB/Y+wCf8LQB8/QCFBv8AwAf2G8D/+eDLA/ZAfHT9+P+fPT7AJ/wIwE/w7P+fXeXBA/YtAHz9QH50/fj/nz0/wI/6GMBH8C0AfP0bwP/5QMIH9uDPA/bk0wP2EMLP9xvA/1nhyQP2B8gP9QjIB6YIygf25MuL8QLKZ1DlwSNQBMAn8ODRA/YPwAf1MMBH9TrAF/IHwAcxfP+//QjCz/cByNf3CACQvSDAB/Zo/7/96MED9vLJb/vpyQP258ED9i0AfP3oBwD/FMQH9uDPA/biwcv6AcQH8QgAkK04/7/97P+f/efBA/YtAHz9cMIH9uDVA/bh1wP24tkD9uLbA/bk3QP2EMLP9+LHA6bsxQP2AQAA///FH/JFwgcWQ8IH5hAAAO8gwAfm7P6/7eLBA/Yg/7/9EAAA/zrAB/bY/r/9AtbP90DCB1ZYwgemBMgH9ggDsP38/r/9IMAH9rj+v/37yW/7BMgH9uzFA/YTAAD/IMEH9qD+v/3gArD9AtbP9xvA/1kEwgf24MsD9v/AJ/X/ygf1IMoX8i7KB8Z/yhfyLsoHNuXBQ/UIwAfw9sNv+2T+v/3wyW/7BgUA/yfBB/ZU/r/94tkD9uPFE/I8/5/N7ceD8eLHA/Hj2wP26sED9uvDA/buyQP2LQB8/SrAB/a4wgf24M8D9gjCz/cEAJCtFP6//QTCz/fvxQOmAMgH9iT+v/0KwA/yCACQXQLCz/fs/59dCMAP8gDID6Lg/5+tTsgX8gjADzINwA8S0P+fHeLBQ/wQws/3IACQrQjAD/IQBACvCMAHprz9v/0NwA/yCsAHprD9v63iwcP6CMAP8gHEh6EByIehlP+frQHEB/EByAfxDcAP8oT/n10AwAf24sFD/OTFg/HnwQP2LQB8/Uj/v/3oAbD9DcoP8kQAkK0byg/ynAKQrUzKD/JSyg9SuACQrVHKD/ItAHytLcoP8kQAkK06yg/y8ACQrUfKD/J0AJCtBgUA/z/BB/Yo/b/9rP+f/evLA/bgywf1YMoP8uD/n13rwwP27MUD9u3HA/bc/b/9iP+f/eDZA/YA2gf2BMgX8hTYJzQU2ic0YAGw/QDID/IEAJCt4NtD9ezFA/btxwP2TMoP8nLCB6ZwwgdWnP2//Uj/n/0rymP94AcA/wDAD/I6AICvH2BmrQAAiK8AAGStLcBj/ST/n/3lwwP2jAGw/eC5A/aEAbD94LsD9i7KD/IBxAehdAGw/eC9A/ZSwg/yCACQXfT2v/0EAJD9BPe//QYFAK89wQemBgUAXyHBB1ZQ/L/91P6f/eDHA/YEyBfyH8YnNLQAsP0AyA/yvP6frR/GF/REAJDNCMgX8hgAkD2gALD9CMgX8ggAkD0Nyg/y7P+fXRvA//n/xx/yDACQ7ePBM/wBxgfxuP+f/QDGj/ngAQD2AcYH8aj/n/0DyBfy48FDzAHGB8GY/5/NBcgX8uPBU8wCxgfBiP+fzePBY/wExgfxfP+f/QEAAP//xR/y4sEDGwTEBxEtAHwd/8Uf8uLBoxoBxAcRLQB8HQDEl+kAwAPmAcQH4S0AfP0AwAf2AMgH9uLLw/ogyg/yAcQHofD/n63iy8P6X8oP8gHEB6Hw/5+tMMoX8kQAkM06yhfyGACQzSDKR/VhyhfyJACQzWfKF/IcAJA9B8qH8Q/KB/UEwGfw5cFD9QHEB/EByAfxsP+f/eLLw/pgyhfyIMonNQ3AF/IBxAdRLQB8/QTIB/YAwAf24svD+i7KD/INyg9S5cFDVSDAR6UIwAfwAcQHUeLLw1r3yW8LUDItTU9OSVRPUiBWMS4zDQoAAABM+r/90O/f/szv8P4IAAD/AATc/GEXBPvhF2T89gcA/0IB7PwLAAAAHCVhcXYzM2gg+K7+4AAG/HMACvi1AAL8aQAN+BD+hux7AWMAA/gg+H4AcgAE/A0BcwBa0CYBkdAB+ADRAfxb0GkAYwAQ/mbsYwAG6z8BFusQ/ugAYwBp+KHQEv6j0Az4W9AH+FvQsv7dAAP4mwAD+JMApNV8Ly1cIACGAN0AWtAI+FrQsv5E0QH4qde61SBvawDo0Ar4W9AN+FvQDtq3AAL8aQAu+FvQX/hb0Cf4W9Ag/lLsYwAg/kLsYwAg/jLsYwB+AFLrYwB+AIkAQutjAHcAwQB3AMEAzwCBAJkAjQBjAIEAxwCCAF7raQBlAGMAQQFH0QH4fgDiAGMAQQFT0QH4fgDmAGMAQQFf0QH4fgDqAGMA4QBjAGwBrgBTAWoBYwBsAQD4UwFjAOj7xQDo+8UAktEm+GjRAfhVAeXRJ/iH0TLSBPimAH4AzwAA+BD4ggBe62kAZQBjAAbrAviD0VL4agFTAX4AqgCXAFUB5dFQ+LPR6PvCAD0BABCl1Oj4MtKi0c8AYwBqASX4aNFVAWMAAfhXAWMAJPho0X4AdQB+AKoAlwDf0Rn46utjAIkAGfjy62MAaQF8+FMBMtJ+AM8AqgD40bcAAvwI+P7R+NGGAFUBYwA++AvSePhNAUBCDwBNAQAtMQFNASBOAABNARQAAABNAQAADwBNAQDwAABNAQDADwBNAeD/DwAB+GfSAvhn0gP4HPimAK7sYwAB+NgA//l+AJsAa9IB+GvSAvgW/uQAYwAK+IHSEPiB0hb+3QBjAIwA3gByAAj8Yfh6+H7XiPzg+HcA4gCV0pHQMPg5+H/XQfhG+H/XcwCu0gT8MPiFAEEBYwBzALTSA/w3+IUAxdJpAAD4YwB5ALUAYwAE/mbsIPgG0XMAVgB1AIkA3QB4/uQA3gAt+LUAA/wg+AzRjADeAHMAb/7kAAD4JPja0gL8itKMACP42tIC/IbSjAAl+NrSAvx+0owAJvja0gX8htKMAID4h/7kAHMAA/yCAIwAgQB+AK7SlwA266fdeP7dAHMArtJ3ALTSlwBo+NrSAvyK0owAYvja0gL8ftKMAH4AZPi1AAL8htKMADbrp93eAHMAMvy60hL8cwCO0okAQusC/GgA19KA/uEAjtLCAIYAgP7sAIj+RNGMAIPT3gA6+LUAdwDdAC74tQBzAAT8iP7dAIn+5ACE/uEAuQCTAJcACvyE/uEAgP7hAIYArACE/uwAgP5m7K3TaACI/t0AcwBhAID+4QCE/uEAhgAg+ADRjgB+AGMAcwBWAAL4tQB3AN0AXvi1AJMABvyMAN0AH/iTAAH4YwBzAFYAA/i1AHcA3QBzACL4tQB+ACf4tQCXAJMABPyMAN0AAfhjAID+Cvj4AI7SF/7kAODSF/7dAIHSJP7dACP4Jfh+1yP+3QAC+ELrkwAj/t4AhgDdAHMArtJ+ALTSlwCTAGMAcwCdAAf8PfkA1nMAnQB+AADWAdZzAAr4mwAD/D/5ANYB1j8BAPiGAAHWkta++Bj4pgCXAGMAcwBBAZ8AkwB+ABj4mwBjAH4A2tQn1cTUvvi1ADb8jAAB1sTUvvi1ADD8ktZ+AIUAoQCMAD8BgPyXAAHWktYf+LzUPwEA/AHWktYe+LzUcfgB1sTUH/i1ABj8DNV+AB/4vNTE1HMAHvi1AAX8aQCS1owAfgCj0B/4tQAI/JLWdwCFAKEAiQB+AIPSutUgU3RydWN0dXJlIG1pc21hdGNoISAAFuCR0FABAAB3AFYAjADyAGMAdwBWAHcAVgC1AA78cwBWAAoB2gADAd0AvAAD/GkAAPgoARYBuQBjAGgAAQAtAXMAVgB1AIwActYrAD8BpNUA1tPVLQHaAHIAAvxa0L3VctYqAWMAPwG61QDWFOFzAIjQcwAi+LwAAvz21dPVktYB+JMAtwAC/AD49tVpAAD4ktboAKL+XNEN1pLWctboAAL4ov7mAGP4ktaj0D7W9tWi/uAAAfiTAF4AOdY+1i/WPtZzAADWnQAA1jnWov7qADnWktae/ofaY/gA1ojWcwCi/uwALQBjAITdiQCV3U7Wj9TaAB/4kwCGAGMATtZzAGEAWNbgAGMAYtaP1IwAAfiVAGMABPiJAH4AdQB+AJUAYwCe/uAAYwCW/mXRov7gAGMAhN3eADbrkdCS1o7WiADoAIkAcwDdAIwAcwCLAJAAlv7qAI7WfgDyAI7WiNZA+IYASuthALrVICBEaWN0aW9uYXJ5IGZ1bGwhIAAX4HEAmNZQ+QDWAPgz1osAh9rk1gD4KdY+1pjWtAA/AQD4hgCO1ljWo9A+1pjWTfkA1ijWAPgz1j7WmNZM+RPXjtYG+JsAYwCY1oD4DdEC+DfXAfgq1wb4pgCO1t0AH/iTAJcAjtbkAGMAY/gA1oD4BtE51kD4DdEc/ofaHP5l0V7XtQBjAD8BYtcA1gHVY/gA1ibVOdZe14EAf9eMAHcAhQAqAYUALQFS67kAYwCCAHUAiQCCAHkAhgCJAIIA8QBjAOj7xQByAGEAPQEgTgAAwgDu6mMAPtLFAOX5hQDu6mMALNLCAGMAzNcK+KYAYwCyADD4hgBzADn4QusC/Af4hgBb0CT4W9Dm13MABPibANLX09fm13MAnwDs1+3X5tdzAJ0A+Nf40PnXiv7gAHIAAvwtAGMA3QBjAIz+4AByAAL8LQBjAOAAYwCO/uAAcgAC/C0AYwBl0S0Biv4G+PIAYwCQ/uAAkP5y7HIAAfwrAHXY4tgDARD4bv5+7GMAWNBu/kTRbv7dAAP4kwBeAFnQIPgKAVTYCgEDAQzY7Ndg2BYB/tgQ+BMBiv4I+PgAYwAg+AoBVNgKAQMBHNj412DYAvgTAYXYCgFU2AoBAwEs2ALYYNgE+BMBhdiA+MPYQPiBAAoB4tgDAXcA1thzABMBaQCL2AoBAwEM2OzQFgFjAOLQAwFzAJ0AcwAD/GkAAtj52NLX+Nc6+FrQWdB00PzQAwEQ+AoBAwEM2OzQFgH90O74Gdnq4z8BRtnoAD8BJtmQ/qPQCgEDAQf4kwC3AAn84tBY0FjQAwGfANLXAwHs1/jYAwHq6wLYYNgWAWMAhuC61Q0KUkVHUyAAAP4A+ZTYutUNCkNPREUgAIjWIPiFAED4lNi61Q0KV09SRFMAjtZA+HTY4tCW2ePQ4tC61Q1QOgBjAIzZPvgA+AsBAwEK+CDRitoWAYzZPvgA+AsBAwEK+M0AitoWAeLQutUNPToAPvgA+AsBAwFyAcj47uoDAXQByPju6gMBdgEB+JMArgADAXAByPju6gMBdAHI+O7qAwF2AQH4kwCXAKTVZH5jaCAAhgDdAFrQFgFjAHMAIPh++H/XDtq3AAL8aQAg+GMAZf7dAEv+hgBjAD/4kwAw+IYAcwA5+ELrB/iTAIYAcwBd+ELrYQAD+IYAYwAa+GX+5AAA+GX+QNEi2oPSDP7hAI7SXusM/uwAfgAs2lfaXtpzALcAhPxjAGkAItoM/mbsYwAM/uwAYwBzAL8AA/wt+FrQkABO2nDaetpzAIwAfgAM2HIAAvxa0J3aaQCL2CX4WtAg+A0BcwAf+JsAMPiGAFrQrgAmAZHQdgCXALcAYwDK2gL4Zv5S7JMAAvwg+FfaZ/7dAF7rggAs2lfaWtcE+Gb+UuzAAAT4Zv5C7B78fPhi1wT8BPhm/jLsYwB++GLXA/xm/kTRYwBc+GLXBPwC+Gb+MuxjAMraAfhm/lLskwBeACP4Ytcm/NPaJPhi1wP8EPhn/oPSXtcz+Dn4ftcH/F7XMPiFAA0B0tomAWMAKvhi1wX8dgCXAGEA0tph21v4YtcC/Bv4i9tA+GLXA/x3ALMAi9te11faFtpX2i0BcwBWAIsAAfiVAHUAKgFm/n7sCvhn/uQADP7hAH4ATtpzAFYAiQB1AGj+7ABWAA0BaP7hAN0A7tpo/ljRJgFpAHrando/AY7bANbT1Y7bIyMsIyMjLCMjIywjI34jAGMAjtsjIyNcIwBjAI7bLiMjAGMAjtsqfCMAYwCI1qL+7AAj/n7sJP5+7A34bf7kAOjQLfhP+HvQI/7aAIYAg9Im3CP+3gCMACf4zQB+AIPScwBhAHMAbf7kAH/4dwC1AAL8aQAI+HMAIPhK64D8Cvh3ALUAAfyn3Rf4dwC1AAT8aQA24uLQ19IY+HcAtQAC/GkAxdID+HcAtQAB/AAAEvh3ALUAA/xpALDkjt4W+HcAtQAC/OTh694E+HcAtQAD/GkAlurX0h/4dwC1AAP8aQBQ2dfSEfh3ALUABPxpAEDg4tDX0hP4dwC1AAP8aQDG6dfSAvh3ALUABvxpAAD4APmsAHTY19IL+HcAtQAD/GkAPN4AABv4dwC1AAP8aQAK3MXSCfh3ALUAAvxa0CD4HPh3ALUAA/xpAOLQIPgN+HcAtQAC/GkAxdII+HcAtQAP/CP+3QAJ/FrQWNAI+FrQI/5A0QD4JtzX0gf4WtCn3QH4ANEC/HMAWtBs/t0AdwC1AHcAIPi1AJcABPxpACP+3QBjAC7c19Ij/if4+AAU4T7cg/wk/mMAfv6G7HMAjta27HIAAvxlAGMAaQDX0sLgtwCD/BT4qNfC4LcAiPxjAP7rA/imAD8B0P6GAGMAEuq83Qj4+AAB+LzdA/iGAOIAvN3gAHIAifwtALzdcuzL3WLWpv6j0DAxJTM0NTY3bzkjQkNERUYkIHD+4AByAAL8LQD33q7+4AAI/OjQrv7gAPDbdNCu/lDRYwC61VRBUU9aAI7SPwHy3YYA3QBa0FnQPQFm9A8APQEAtAAAPwFKC/IAAP4A+fgAPwEAEHMAnv7sAJr+7AA/AULtHuM9AQC0AACW/uwAlNC61XgNCiAgQ29sZCBzdGFydAA/AVqlqv6j0B7qxulk0jL4qNcQ+GD5+ACq/uAAPwFapbwAAfw83pTQFP5y7HL+cuyu/nLsAfgg/ugA4tAe3OLQhtLk4fD43QAB+LwACfym/uAAcgAB/C0AAfgg/uQAIPhs/uQAHuoK3OLQgPgG0QTeiNai/uwAhN0E+CH+QuzdALcACvxt/t0AGPi8ADz8bf7dAA34vAAa/GTUtwBB/CT+iQCU3XIAPPxzAGTWfgDdAAb4mwAC+LUAQPgA0bcAkwAC/C0AU98A1kD4BtFt/t0ADfi1AHMACvxy/uAAcgAC/C0Ac9+61SAtLS0gAHMAgPgA0ZMAAfzi0ID4ANG3AJMAxvxj+ADWiNYtAHL+4AByAAL8LQD13q7+4AA269zQ9d4k/grUAvyO1FPfIf7dAAT4kwC3AAb8BPgh/uIAJP6W0iXffP7gAHIAAvwtAFPfgPgg/t0AkwAs/LrVCQkgIGVycm9yIGluIACO1toAH/iTANbhutUgIGF0IAAk/pzaWNAU4XMADfi8AAL8WtAH4GkArP5Q0brVICplcnJvciogBw0KCwAK+VrQqt3G6Xzj69661SA/Pz8gAP3e4tC61SBEQVRBIFNUQUNLICgALu1zAIDgYQAu7XMAAPgLAeLQAwGMAIradNCJAHMAigDuAHMAANh00IraFgGR0IraKfhb0EDg4tC61SBSRVRVUk4gKABA+BT46ut2AH4AhQCA4HTQfgB2ALwABvxzAO4AWNAA2IwAqeBoAGMAdP6H2nT+3QByAAb8dP7hAJ8AdP7sAAPhEv7gAAb8Ev7gAC0AcwBeAP3gbupzAAf8swBzALcAYQAA+YYAYwAU/obsYwAi/kTRcwAN+LUAYQAi/n7sYwDC4HIAg/yzAGMAbf7dAA34vABhAMLgDfi1AIT8Dfh0/ofawuBzAIjQKfi1AIb8YwBO1rcAYQBR4U7WYQAB+BThcwB7+LUAA/xpAIwAU+F9+LUAAfyJAHMAtwCP/JHQTtY+1nIAEfxzAN4AhgAD+IYAlv7sAN4AhgCMAOAAcwCe/uwAY/h+AKPQutUgbm90IGZvdW5kIABjABD4kQBjAHMArOF+AJ0AYwBzALMAfgCfALMAYwDS4TYB0uERAawArADB1AoBAwHdABbaWtAWAWMAutUgIFBhcmFsbGF4IFAyICAuOi46LS1UQVFPWi0tOi46LiAgVgA/AUzQ4QCO2yN+Iy4jLS0APwFU0AT41uEJ+HbQPwFQ0OEAjts2fC00fADj0OLQjtay/mbssv7gAEb4QusD/OLQsv5y7N4AEfy0/lDR3gAf+JMAjACy/uYAcwDaAB/4kwDW4VjQWNaLAD/iaQC0/uAAWNAD3KLqxwHHAaLqhQBjAH7icwCG0orautUgY3ljbGVzID0gAABzADLSSusR/GT4wgAD+JsAy+Iy0soAitr00Oj7MtIy0YrautVzZWMAYwBzACzSGtEL/CzSygCK2vTQ6PvPAIrautVtcyAAYwBzAOj7GtEJ/Oj7ygCK2vTQitq61XVzIABjAIrautVucyAAYwB+4qHiQu0AAELtAAA/ARTjZdFzAD8BEOPsAD8BFOOH2j8BFOPqAGMAPtauAD7WrgA+1hjjfgAs4xvXAfg94wL4PeME+D3jAfgg/oIAKuxjAOThFP5y7Kz+cuyI1pr+7AAB+K7+6AAA+FLj9uqy/ofaQQFS467+4ACu/nLs4tAC3LrVIGxpbmVzIGFuZCAAiNaa/uEAhQDc27rVIGJ5dGVzIGNvbXBpbGVkLCAgd2l0aCAArP7gAALcutUgZXJyb3JzIGluIAD26rL+4QCFADjSzwDc27rVbXMgAAL4B9E/Afjjh9o+5Ab49uM9ATw7Oj2q67gBpAFjAAT4t9AF+PbjAPiRAdXkS/j24wD4jwGPAQD4jwHV5J/49uMd5CLkANhY0BLkANj40AHYIPjw47IBuAEI5LcAg/xjAFL4OeTY+Dnkx/jw49XkAvjw47IBAPmbAdXkIuRzAIwAkwBhAETSSuQ/Aazk4QAE+OwAAPhE0kD4zNeCAH4ACgEDAXcAVOS20AD5hgAA+RMBkdAA+JEBAPiRAawAwdQD+PbjsgFjAFRBUU9E0ooA5uQ/Aazk4QC1AGEAPwEAEETSdQB+AD8BAPCCAKTkgwG4AWMApOQA+JEB1eSk5Jjk1eSk5JjkmOSqAJcA1eQ62Njk4OTm5E0BPTs6PE0BAAABADz4ButqAcj47upsAcj47uptAWkBYwBBAaQBYwAc5RzlHeU/ASBOdwAA+JEBvAAH/IkAcwC3AAL8ZQBjAC3laAD//2MAAPg3+FLlaQBzADX45AD65KrrHOWiAbABNPjdAKQBsOUA+Oj7DQGRAbMAcwD/+LwAIAFpAGMAAPgN+FLlauWsAMHUAPiRAZEBkQGRAWMA/vgo5Qj8EPgKAQD4kQEDAeQAFgEj5ZHQlfg0+OQAYwA1+HrsBfgNAbDlAPgA+FLlAfi1ACABYQAF+A0Bh/iy5ar5CPhS5QH4tQAgAWEAjOWq+bUAYQAA+D8B6AMA+AsBHviwACn4SuUJ/LgBPfgG68j4DQFpAWoBJgEZ5owAKAEWAWEAAPg6+FLlXgCM5XMAEPjsAGEAAPgK+FLltwAC/BT4mOUA+An4UuW3AGEAJPiZ5frkqusQ+KH4+AAA5QT4qwD4AFb4EPj/+PkABuUK/CLlFPgNAbjlNfjdAAn4tQAgAWkAEPhl0SLlGPhS5bcAC/wi5f74pAEA+psBAPgo5f/4KOWTAKPmAPhzADr47ADV5EL43QCXAGEAAOVW+OEAgOZpAEL4fuxjAAD6gwE++OwAAPiRAZEBAfjB1HMAVvjhALUAAvxpAAHlAPiq5nMAVvjsAADl9OYA5WMAfgAR+FLlcwC3AAv8aQBq5f74tQAC/MLmF+ck5YDlaAAA+BzlcwA2+OwARvjsANXkAPp81p4AgQB+ABL4UuUD/GgAAPhh52rl/vi1AAn8fgANAXMAwuZpAAD6hgAmAWHnaAAk5YDlaQC4AQD4HOW4AXMANvjsAAD4DPhS5bcAhfzV5AD6fNaeAAoBcwADAdTmAPryAAH4quYA+oYAFgGR0EL4euwa7Kf44QCGANTmhgBjAJjn4QBjAJTn7ABjAJjn3QBjAJTn5ABjAJjn4ABjADrYsue+56bn1fjhAMIA4ue/+OAAhgCGAGMAC/ll0W/4ZdHi5+Lmsfha+PIAv/jgANX44QDB+N0AwgDd+OEAiAAm6IYAhgAL+ewAAPjM5w/57AAB+MznE/nsAGMA3fjhAIUAvvjdAMIA4ueGAGMABuVhAGb43QBeAErmtwAB/BvgAPji5v75hgDgAD8BVaq1AGEAsfhq+PgAvvkA5YYAZ/hA+PIA5udm6Wb4euwU+Aj41thY0PT44QAC2FjQ+PgL+NbhvvjdAKEAitpr+FrQWNDR+OEAC/ibANzbTfhb0DLoAPho6eLQcOje56sAvvjdAKsACgEDAabnIvzi0AMBmOdzAAj41uFzAAj4hgBzAN0AIPi8AAX89NBzAAP41uHp6AT4dtBY0H4AROkA2HTQAwGY5wjpdNAU+IYA4QDc2yD4EwHj0HMAGPiGAOAAcwCeAD8BvAeGAPDbcwAF+JsAsgD62x/4kwD62xb4hgDgAHMAC/ibAPrbBfibAD/4kwD72xr4dQDgAH4AFPiGAOAA0OHd+OEAhQC++N0AwgDe54YAYwDe56v4Zuyn+IfaaOkS/uAAr/joAD8BgOmr0Kv44QCy53IAtwAI/K/44AByAAT8qtCv+HLs19Kr+F3RetYKAQMBdQCm5wMB7AAE+BMBaQBjAHrWCgEDAXUA4QADAaznr+kAIgT2AC4E9t9Wb//vQgQGARZg/ezz0P4MFpz7QXxk/T4aLPyg9ND+QX5k/T88nPolAGT9AEAE9gxAZPwgfmf99QcA/yLoB/YlCGT9sP+//TAmBPYgJAT2QCgEBgg6ZPA/PIz6GDxE8B46SPWNjQ3/GzsM8gAA7KwNDQ3/GjoM8hw8xKkAPGCtID4A9oA/BPEfPED88DxE/AcAAP9/QAT3DkBU/PX/O/sMGOT6IBgI8hgAkK0MGgD2gBsE8Q0UwPoHAAD/fxgE9wwYVPxCAYD9JQBk/YjKj/0JQgABFRYA9hYWgPFDAYD9A0Jg/WkAgP0iQuD8aACA/T9CYP1pAID9JBxw/QEUhMFCAYD9BkRk8CJCAPEgQmD9aACA/SQIcP0BFITBQgGA/R9CYP1pAID9GhZg/UMBgP0YFgD2QwGA/SEwAPZpAID9ITIA9mkAgP0YQiD8QDBw/fj/nz0YAgj8aQCA/WhUYP0qFgD2QwGA/QFClPsC8AfxaQCA/SJCUPIMAJD9IURQ8gQAkP0hRBDyIkSg8WkAgP0gFAT2IBQE8SEYAPYjGgD2IhwA9gBGBPYBGnTwARy08AFGpPAMRvDyAUS08AFCpPD5FWwLIRgA9iIaAPYjQgD2JEQA9gxGAPYNSAAGMACw/VgWYP0LBAD2JACw/VkWYP0LBgD2GACw/UAWYP0LCAD2DACw/VkWYP0LCgD2aQCA/SEWAPb/FgT1CEIEAABClPkAQgAGAEKM+SIAAPZoAID9ARZg/UMBgP0iQuD8aACA/WkAoP0LIAD2HyBgDSEWAPb/QwT1CRZE8EMBgP1pAKD9BBaU+yEWAPsiFkD1IRZg/GgAgP0hFgD7IhYg9SEWYPxoAID9IUIA+yFECPV4RQBWaQCA/QEUhPEhFGD8aQCA/QEUhPEhFFD8aQCA/QEUhPEhFED8aQCA/SEW6PoL8ANWaQCA/SFEMP0YRGD9aQCA/RxCYP1pAID9GxZg/UMBgP0AQmD9aQCA/SIe4PohHAD2IhoA9g4W6PpcAJCt4BYk9Q8WCPI8AJBdDyAA9h8gBPUBIIzxJACQrQIaBPECHATxDRjA+gEaBPEOFsD6ARwE8QwWCPIMAJBd+SFs+yFEAPZpAID9IRbA+h8WBPULQgDxA0IE8ZT/n/0ARAT2aQCA/RcWAPZDAYD99gcA/0JD5PxpAID91umv/dAAkP0AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAUAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA4b6t3uK+rd7jvq3e5L6t3gAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAACHwA/bwAJD97ACw/SsaYP0cAJD98AEAAMXpAAD/9wAA//sAAP/8AAAtFmD9YRfk+gtgEPLw/589C2IQ8jAAkD0LZBDy4P+fPQtmEPIUAJA9C2gQ8jAAkD0IFkT3CRYA8QQAkP0JFkT39AOw/bz/n/0BFsz3ARYk9RTwM6wBKAShC/AD9qT/n/0EQpz7gBbM938WBPUBFmTwC/Dj81gAsP2I/5/9LfBj/TQAkP0hAHj8AEIE9hAYYP0BGITxfhgU8gFCBMHs/5/NLQBk/SgAsP0MAJBdLQBk/RwAsP0tAGRdASiE8RTwowohRAD2CACQ/QQAsP0AALD9By6U+yEWCPYiQgD2I0QA9iRGAPYBLoTxASKE8RFIoAotAGT9/kOU+yEWAPY4A5D9IkIAAQAAsP0iFgD2KAOQ/SMWAPYgA5D9JBYA9hgDkP0iQgDxIhYA9iFEAPYLQgAGAACw/SMWAPYiRgD26P+f/SFCYPYhRBDxhP+f/QJChAEBQoQBBEIEAQJCBAEBQgQBH0JE8NpDlPtk/7/9IUJgBiFCwPkBQoTxIUQA9VD/n/0hRCD1SP+f/SFEQPVA/5/9IURg9Tj/n/0hREDwMP+f/RBCRAAJQkQACEJEAAJCRAABQkQAIUQA8BT/n/0hRMDwDP+f/SFEYPAE/5/9IUQg8Pz+n/0QQmQACUJkAAhCZAACQmQAAUJkAGlCYA0hQsAJIUKABw9CBAX/QgQF/0MEBcz+v/0LQoDxAkKU+wBCBAYBQpT7eEMABi0AZP0hRIjxeEUAVqj+n/0fQsQAIUIgBiFCQAYiQgD9GERg/ZD+n/0hRAD6iP6f/SJCAP0YRGD9GUJgDSFEEP0YQmD9GURgDfD/v/1o/p/9IUQQ/RhEYP1c/p/9IURg81T+n/0hREDzTP6f/SFEIPNE/p/9IUQA8zz+n/0hFgD2nAGw/QFEBPEhQsAKIRbA+owBkP0hQuAKIUIACyEWwPoLRADxIURA/Aj+n/0hFuD6C0QA8SFEUPz4/Z/9IRYA+wtEAPEhRGD86P2f/SFCoAohRDD83P2f/W/gdf0hCNj8IxjA+gFGhPMiGED8AUSE87z9n/0kAbD9I0SA/CIC2PwVQmD9qP2f/SIAePwhBNj8EhZg/QsUQPUKRAD2mP2f/SUWAPb4AJD9JxYA9vAAkP0lFsD66ACQ/SVCAAHI/b/9yP2//aQAsP0SUjD8ASQE8fhTAPaUAJD9eACw/cAAkP1U/b/9C0oA8QFKhPEBSgTxJUxY8inwAxYtAGQdVACw/QEkhPEgJBTyICQExhJSoPpAAJD9IUII9uT/n10BSpzxKfADVhD9n13U/5/99Etk+ynwAwYmSgD2AUqEARRCMPwBKATx8Pyf/QEohPEUFqD6TACQ/SUWAPYmSgD2J0wA9ihOAPYBJoTxE1CgChNQMPwBJgTxJ1AA9iZOAPYlTAD2IUoA9rD8n/1hFwT7EACQ/WEX5PoIAJD9ARSE8QoWAPYAFAT2EUgw/AEiBPEjSAD2IkYA9iFEAPYLQgD2AS4E8W8AdA0AAAAAABcE+9D/v/1M/J/9+BcA9sT/v/1A/J/9GEIA/FD8n/0YQhD8SPyf/RhCIPxA/J/9GBaI+qD/n/0YFoD6mP+f/RgCCAxAMHD9+P+fPS0AZP0iAHj8EBZg/RgWIPxAMHD9+P+fPRgCCPz6Q2z7/Puf/VkwYA1YMGANXzBgDUAwYA1AMHD9ARSEwUj/n/1ZQmD93Puf/VhCYP3U+5/9QEJg/cz7n/1AQnD9eEOABf////8hBAP2uPuf/SEaAPY+BAf2ghsg/B8AZP1ABHP9+P+fPZz7n/0+AAAAIgCI/ABEBPYICtz8TwRg/QEapPBPBGD9AAAAAEAIcP0BGqTwFRpg/fdDbPto+5/9IBDc/DECZP0IDNz8TwRg/QAAAABPBGD9AAAAAEAIcP0BQqTwLQBk/VgKYP1YBGD9IgB4/BAWYP0YFmTwCBoE9iQAsP37Q2z7GPuf/T9CBPVAQkT1GEJk8AgaBPZYCmD9WARg/QD7v/0NCtj8ARY08EoGYP1PBGD9AAAAAE8EYP0tAGT9IBoE9tD/n/0IQmTwGBoE9sT/n/0QQmTwEBoE9rj/n/1ZCmD9WQRgDUhEYP1YNmD9AUJ08ENEYP1PNmD9AjiU+xwWAPb/F2wLLQBk/UBEYP1ARHD9AUKk8Nz/n/0VLAD2GipgDQNEVVBzAARPVkVSdwAEU1dBUH4AA1JPVIIABC1ST1SBAAREUk9QaQADM1JEeQADNFRIewAFMkRST1BoAAUzRFJPUGcAA05JUGUABTJTV0FQkusEMkRVUHYABD9EVVByAANBTkSTAARBTkROlQACT1KXAANYT1KZAANST0yoAANST1KiAAI+PpsAAjw8pgADU0FSpAACMi+hAAIyKq4AAjQvoAACNCqtAAM4PDysAAQxNj4+nQADOD4+nwADOTw8qwADOT4+ngADUkVWrwACfDywAAI+fLEAAj5OsgACPkKzAAI+ObQABEJJVFORAANOT1TAAAE9tQACPD68AAIwPbcAAzA8PrkAAjA8vwABPErrAlU8UusBPkLrAlU+EtECPD0Y0QI9PhrRBldJVEhJTn7XBURVUENA3gACQ0DdAAJXQOAAAUDhAANDKyHiAAJDIeQABENAKyvaAANXKyHmAAJXIegAAish6gABIewABEJJVCEq7ANTRVQy7ANDTFJC7ARTRVQ/UuwCMSuMAAIxLYkAAjIriwACMi2IAAI0K4oAASuGAAEthQADVU0qxwABKsIAAlcqxQABLyDRAlUvzwADVS8vygACLy/NAAIqLzLRBFVNLy9e6wNDKytE0QNDLS1A0QNXKytQ0QNXLS1M0QIrK1zRAi0tWNEDUk5EKusGR0VUUk5EpuwEU1FSVJLsB1NFVERBQ1Oe7AF+ZuwCfn5i7AJXfnLsA1d+fm7sAkN+fuwDQ35+euwDTD5TGuwCPles4QNMPley4QNXPkK84QNXPkzQ4QNCPlfS4QNCPkzI4QRNSU5T0gAETUFYU9QAA01JTtYAA01BWNgAA0FCU8EABy1ORUdBVEWNAAc/TkVHQVRFjgAGTkVHQVRFkAACT05BAQRUUlVFQQECLTFBAQVGQUxTRQD4A09GRgD4hEdPVE8M1YJJRgDVhEVMU0UW1YRUSEVOJtWFQkVHSU641IVVTlRJTObUhUFHQUlO2tSFV0hJTEUA1YZSRVBFQVTU1AZTV0lUQ0ha1wVDQVNFQF7XBUNBU0U9YtcFQ0FTRT5414VCUkVBS3DXhENBU0Vo1wNBRE8KAQJETwsBBExPT1AWAQUrTE9PUBMBA0ZPUg0BBE5FWFQmAQU/TkVYVCABAUkDAQFKBQEFTEVBVkUoAQNJQ0AHAQJJKwkBBkJPVU5EU30AAUhpAQFMagEBVGsBAUZsAQFSbQEESElHSHABA0xPV3IBBUZMT0FUdAEEUElOQHYBBVdSUElOUwEFV1hQSU5VAQVXWVBJTlcBBVJEUElOWQEFUlFQSU5bAQVBS1BJTl0BB1dBSVRQSU5eAQVXUkFDSxbrA1BJTgbrBEBQSU7+6gJuc8TRAlBX2NEFUFVMU0Xi0QZQVUxTRVPk0QRISUxP6NEERFVUWY7RA05DT4TRAkhagtEDS0haftEDTUhaetEETVVURXLRBUJMSU5LqtEDUFdNsNEDU0FXwNEDQklU/tEEQkFVRArSA1RYRAbSA1JYRCbSBVRYREFUYQEFV0FJVFgO7AdXQUlUQ05UFuwGUkVCT09UXNIFUkVTRVQAAAUwRVhJVGEABEVYSVRjAANOT1BxAARDQUxMLQAESlVNUCsAAj5SKgECUj4tAQI+TDYBAkw+EQEDIVNQxukFREVQVEgu7QRDT0dA6usEQ09HIfLrBExVVEDuAARMVVQh7wAFQ09HSUT+6wdDT0dJTklUBuwHQ09HU1RPUK7qBk5FV0NPRzbtBkNPR0FUTr7qB1BPTExBVE7G6gZTRVRFREfS6gdQT0xMRURH4uoDS0VZwuAEV0tFWRThBEtFWSG+4ANDT06U0AROT05FptADQ09NmtAGQ09OS0VZ6OAHQ09ORU1JVHsBBlNFUk9VVHkBBEVNSVRa0AVFTUlUU3rQBENSTEbi0AJDUujQA0NMU67QBVNQQUNFWNAGU1BBQ0VTdtADUkFNitgFRFVNUDo62AREVU1QRNgFRFVNUFeU2AVEVU1QTKjYBURVTVBBwNgGRFVNUEFXvNgCUURy2AJRV5LYBURFQlVHUNkEbHNpb5bZA0NPRxbZA0xVVBLZAktCzNcCTULK1wFNxNcBLoraBVBSSU5UitoDLkFTntuELkFTItTbBS5ERUNM3NsFLkRFQzTw2wRIT0xEVtoCIz562gI8I07aASNe2gIjU3DaAzxEPoTaAlUultoELkRFQwLcBC5CSU6w2gIuSNLXAi5C6tcFLkJZVEXs1wIuV/bXBS5XT1JE+NcCLkwA2AUuTE9ORwLYBS5BRERS4tgGUFJJTlQknNoETEVOJFYAgSKy1YIuIszVBUNUWVBF1uEFP0VYSVReAAVEQVRBP/0ABUVSQVNF+AAERklMTPkABUNNT1ZF8gAGPENNT1ZFkNcBc6TXAm1zqNcCdXO41wRDTlRA9uoDTEFQxwEETEFQQKLqBC5MQVCK4gMubXMM4wNIRViK0gNERUOG0gNCSU5+0gIuU0DgBVdPUkRTNuIGQFdPUkRTjtYER0VUJITdBlNFQVJDSJTdAyQ+IwrUBUBEQVRBGOMESEVSRYjWBUBIRVJFnv4GQENPREVTov4FdWVtaXQQ/gR1a2V5Ev4EY2hhcvD4BWRlbGltbP4FbmFtZXOW/gRUQVNLvt0DUkVHnuoFQFdPUkQk/gRTUElOttCBfBLWgnx8ItaBLCbWg1tXXQDWg1siXdLVBU5VTEwkatUCJCFu1QIkPXjVA0FTTVQAhkZPUkdFVHLhh0NSRUFURSSY1oZDUkVBVEXk1oNWQVL01oNwdWIq14Nwcmk014NwcmUw14E6KteBO0zXgVtQ14FdLNeBJ27Wgjo9DNcDPT0h8NYFQUxJR0581oZEQVRDT04a1wVBTExPVDLWA29yZx7jhWJ5dGVzPOOFd29yZHM444Vsb25nczTjhGJ5dGVG44R3b3JkSuOEbG9uZ07jA3Jlcyzjg1tDXVbXhEdSQUI+1oRORkEnVNYDQ1BBWNYDQ0ZBZNaBXB7hgy0tLR7hgSg24YF7UOGBfXEAhklGTkRFRkzhhUlGREVGROEFVEFRT1pc4wRURVJNjt6EQVVUT+zdBVNQSVJEkQEGU1BJUkRMjwEFU1BJV0KkAQVTUElDRbgBBVNQSVdDogEFU1BJV1e1AQVTUElXTbIBBVNQSVdMsAEHU1BJUElOU6rrBVNQSVJYgwEGU1BJVFhFmQEFU1BJVFibAQRXQUlU7uoGQ0xLRElWbtIGUkNTTE9XetIGSFVCU0VUruwCV1Bk0gJXRWDSBUNMS0haMtIFRVJST1IW4AZTRlBJTlPq4wNTRj8I5ARTRldF8OMFU0ZJTlP24wRTRldEBOQFU0ZTSUQS5AVTRkpJRCLkBVNGRVI0NuQGU0ZFUjMyRuQGU0ZFUjY0SuQHU0ZFUkFTRU7kBlNGV1JQR1TkBkJBQ0tVUGDkB1JFU1RPUkWw5AVTRlJEU87kBVNGV1JTgOQEU0ZDQNjkBFNGV0Dg5ANTRkDm5AJTRvLkAy5TRijkBVNEQlVGAOUGc2RwaW5z+uQFTU9VTlQ86ANESVKi6AMhU0RK5gMhU1i45QNTRD8G5QNDTURS5QRBQ01ESuUDY2lkFPgEU0RXUoDmBVNEUkRTJOcFU0RXUlN25wVGTFVTSKrmBUZPUEVOaOkFRkxPQURw6QRGR0VUgOkFRlJFQUSg6QZGV1JJVEW26QZTRUNUT1LU5gRTRFJE9OYFU0RSRFMk5wVTREFEUpjnA1NEQKbnA1NEIaznBFNEQ0Cy5wRTREMhuOcEU0RXQL7nAlNExOcEQEZBVMznBUBCT09U4ucFQFJPT1Te5wNmYXSx+ANFTkR84w==';
let ROM_IMG = null;
P2.rom = function () { if (!ROM_IMG) { const t = atob(ROM_B64); ROM_IMG = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) ROM_IMG[i] = t.charCodeAt(i); } return ROM_IMG; };
// CT against the hub's slot rotation. The simulator's clock t is the one the hub slots are counted in (cog n's slot
// for long a is where (t + n) & 7 = a[4:2]: bench31's phases); what GETCT reads is t + CT_OFF. Only CT's low three
// bits against the slots can be told on silicon, by two cogs that wait for the same CT and write the same long:
// bench96 two-writers - the write whose slot comes later stays, and cog 1's began to win from T + 2 (it was T + 4
// with CT = t, until v112). The absolute value means nothing: a real chip's CT has run through its boot.
P2.CT_OFF = envN('P2_CT_OFF', 6); P2.WRPIN_ACK = envN('P2_WRPIN_ACK', 1); P2.HX_AHEAD = envN('P2_HX_AHEAD', 22); P2.HUB_START = envN('P2_HUB_START', 10); P2.HX_FIFO = envN('P2_HX_FIFO', 1);
for (let i = 1; i <= 3; i++) {
  H['ADDCT' + i] = (p, c, w, d, r) => {
    const D = p.D(c, w), S = p.S(c, w), v = (D + S) >>> 0;
    p.wrReg(c, r, v);
    const ahead = (v - ((c.t + 2 + P2.CT_OFF) >>> 0)) >>> 0;       // CT-passed is (CT - target)[31] == 0
    c.ctAt[i] = ahead >= 0x80000000 ? c.t + 2 : c.t + 2 + ahead;
    p.trapClear(c, i, c.t + 1);
    return 2;
  };
}
for (let j = 1; j <= 4; j++) H['SETSE' + j] = (p, c, w, d) => {
  if (!c.intState) p.evInit(c);
  const code = 3 + j, D = p.DL(c, w, d.lb) & 0x1FF;
  // the previous setting's last signal still reaches the trap a clock after it was replaced (bench10 se-early)
  const old = c.se[j - 1], wasHigh = old && p.fireSE(c, j - 1, c.t - 1, c.t) <= c.t;
  c.se[j - 1] = { cfg: D, t: c.t, stale: wasHigh ? c.t + 1 : 0, scan: undefined };
  p.trapClear(c, code, c.t);
  return 2;
};
H.SETPAT = (p, c, w, d) => {
  if (!c.intState) p.evInit(c);
  const D = p.DL(c, w, d.lb) >>> 0, S = p.S(c, w) >>> 0;
  c.pat = { mask: D, match: S, port: c.c, eq: !!c.z, t: c.t };    // C picks INA/INB, Z picks = (1) or != (0)
  p.trapClear(c, 8, c.t);
  return 2;
};
for (let j = 1; j <= 3; j++) {
  H['SETINT' + j] = (p, c, w, d) => { if (!c.intState) p.evInit(c);
    // (the select changes at SETINT's last clock: the old source still counts up to it - tqx10 "cog 179" on silicon)
    if (c.intState[j] === 0 && c.intSel[j]) { const pt = p.intPending(c, j, c.t + 1); if (pt !== Infinity) { p.intNote(c, j, 2, pt); c.intState[j] = 2; c.intPendT[j] = pt; } }
    c.intSel[j] = p.DL(c, w, d.lb) & 15; (c.intSelT || (c.intSelT = [])) [j] = c.t + P2.INT_SELT; return 2; };   // (the select is a register: a source already up is seen the clock after SETINT's last - tqx9)
  H['TRGINT' + j] = (p, c) => { if (!c.intState) p.evInit(c); if (c.intState[j] === 0) { p.intNote(c, j, 2, c.t + 1); c.intState[j] = 2; c.intPendT[j] = c.t + 1; } return 2; };
  H['NIXINT' + j] = (p, c) => { if (!c.intState) p.evInit(c); if (!P2.INT_NIXB) { if (c.intState[j] === 2) { p.intNote(c, j, 0, c.t + 2); c.intState[j] = 0; c.intIdleT[j] = c.t + 2; c.intLeftT[j] = c.t + 2; } return 2; }
    // (v234, tqx13 on silicon. The nix is at NIXINT's last clock (int_nix at go): whatever signal came up to then is dropped - one
    // still up comes again from the clock after. But if the interrupt was to be entered behind THIS instruction, its
    // CALLD is already fetched and runs: the routine is entered with the state 00 (intEnter, busy false).)
    if (c.intState[j] === 3) return 2;
    if (c.intState[j] === 0) { const pt = p.intPending(c, j, c.t + 1); if (pt !== Infinity) { p.intNote(c, j, 2, pt); c.intState[j] = 2; c.intPendT[j] = pt; } }
    if (c.intState[j] === 2) {
      // (a REP block holds the CALLD off, but not behind its LAST instruction: there the CALLD is fetched as anywhere
      // else - tqx22 on silicon: the NIXINT last in a REP block is the hazard, and the window is the REP and what
      // the block ran before it too)
      const r = c.rep, repHolds = !!r && !(!r.fresh && r.n === 1 && r.count !== 0 && r.left === 1);
      let hi = c.intStall || repHolds; for (let h = 1; h < j; h++) if (c.intState[h] === 3) hi = true;
      if (!hi && c.t + 2 >= Math.max(c.intPendT[j] + INT_SETUP, c.intStallT)) c.intForce = j;
      p.intNote(c, j, 0, c.t + 2); c.intState[j] = 0; c.intLeftT[j] = c.t + 2;
    }
    // (the first signal that counts again is the one on the clock AFTER that last clock - a pin's rise there is taken,
    // tqx15 on silicon; fire() looks behind its start, so the start is a clock back: INT_EDGE. The same behind SETINT and RETIx.)
    c.intIdleT[j] = c.t + 2 - P2.INT_EDGE; return 2; };
}
H.STALLI = (p, c) => { if (!c.intState) p.evInit(c); c.intStall = true; return 2; };
H.ALLOWI = (p, c) => { if (!c.intState) p.evInit(c); c.intStall = false; c.intStallT = c.t + 1 + INT_SETUP; return 2; };
// SETCMOD D[8]: the streamer's output goes through the HDMI encoder (cog_xfr_hdmi.sv); D[7] reverses its bit order
// SETCMOD D[8]: the streamer's output goes through the HDMI encoder (cog_xfr_hdmi.sv); D[7] reverses its bit order;
// D[6:0] sets the colour-space converter (cog_csc.sv), with SETCY / SETCI / SETCQ / SETCFRQ
H.SETCMOD = (p, c, w, d) => {
  const D = p.DL(c, w, d.lb) >>> 0; p.xFlush(p.now + p.pinLag());
  const was = (c.cmod || 0) >>> 5 & 3, oldM = c.cmod || 0;
  c.hdmi = (D >>> 8) & 1; c.hdmiRev = (D >>> 7) & 1; c.cmod = D & 0x7F; p.cLog(c, c.t, 1, D & 0x1FF);
  if (!was && ((c.cmod >>> 5) & 3)) { c.cscT = c.t + 1; c.cscPh = 0; }        // the chroma NCO is 0 on the converter's first clock on (cog_csc.sv: the registers take D after the instruction's 'get' clock; cog_csc_mod.sv holds the phase at 0 while off)
  // the converter's pipeline registers (cog_csc.sv p / dac_csc, cog_csc_mod.sv) only clock while it is on: turned off,
  // they keep what they last held (zero from reset) and the pins get dac_in at once; turned on again, the pins show
  // the held output register, then for CSC_DLY - 1 clocks outputs made from the held stages (with the new settings
  // and the NCO from 0) until the new input reaches them (cscFreeze / cscThaw, register by register)
  const nowOn = (c.cmod >>> 5) & 3, tl = p.now + p.pinLag();
  if (was && !nowOn) { const m = c.cmod; c.cmod = oldM; cscFreeze(c, c.t); c.cmod = m; if (p.cscSwitch) p.cscSwitch(tl, c, false); }
  if (!was && nowOn) { c.cscStaleOut = cscThaw(c, c.t + 1); p.cscStalePending = true; if (p.cscSwitch) p.cscSwitch(tl, c, true, c.cscStaleOut, dacIn(c)); }
  c.cscRg = null;
  p.recordPins(true); return 2;
};
H.SETCY = (p, c, w, d) => { c.cy = p.DL(c, w, d.lb) >>> 0; c.cscRg = null; p.cLog(c, c.t, 2, c.cy); return 2; };
H.SETCI = (p, c, w, d) => { c.ci = p.DL(c, w, d.lb) >>> 0; c.cscRg = null; p.cLog(c, c.t, 3, c.ci); return 2; };
// SETCQ: PAL drivers change it every line, so its history is kept for the composite decoder (which runs later)
H.SETCQ = (p, c, w, d) => { c.cq = p.DL(c, w, d.lb) >>> 0; const h = c.cqHist || (c.cqHist = []); h.push([c.t, c.cq]); if (h.length > 8192) h.splice(0, 4096); p.cLog(c, c.t, 4, c.cq); return 2; };
H.SETCFRQ = (p, c, w, d) => { const f = p.DL(c, w, d.lb) >>> 0; if (c.cmod >>> 5 & 3) { c.cscPh = cscPhase(c, c.t + 1); c.cscT = c.t + 1; } c.cfrq = f; p.cLog(c, c.t, 5, f); return 2; };   // (the new step from the clock after 'get')
for (const k of ['SETSCP']) {
  H[k] = (p, c, w, d) => { if (d.lb >= 0) p.DL(c, w, d.lb); if (d.ib >= 0 && ((w >>> d.ib) & 1)) p.S(c, w); return 2; };
}
H.SETXFRQ = (p, c, w, d) => { p.xSetFrq(c, c.t, p.DL(c, w, d.lb) >>> 0); p.xLog(c, c.t, 4, c.xfrq, 0, 0, 0, 0); return 2; };
for (const k of ['XINIT', 'XZERO', 'XCONT']) H[k] = (p, c, w, d, r, qf) => { const D = p.DL(c, w, d.lb), S = p.S(c, w); if (!c.intState) p.evInit(c); for (const e of [10, 11, 12]) p.trapClear(c, e, c.t); return p.xCmd(c, k, D >>> 0, qf, S >>> 0); };   // (not XRL: cog.sv trap[13], bench87)
H.XSTOP = (p, c) => { p.xDue = -Infinity; c.xDueC = -Infinity; p.xAdv(c, c.t); c.xq = null; for (const o of c.xhist || []) if (!o.done && o.cut === undefined) { o.cut = c.t + 1 + (o.kind === 'dds' ? XSTOP_DDS : 0); o.stopped = true; } p.streamFinish(c, c.t); return 2; };
H.GETXACC = (p, c, w, d, r) => { const a = p.xAcc(c, c.t); p.xLog(c, c.t, 6, 0, 0, 0, 0, 0); p.wrReg(c, r, a[0]); c.nextS = a[1]; c.q = a[1] >>> 0; return 2; };
// SETSCP D[6] on, D[5:2] a group of four pins: GETSCP reads the low byte of each pin's smart-pin result (as RDPIN
// would see it: a scope pin's sample), pin +0 in the low byte (hub.sv scp_sig)
// (hub.sv: scp_sigx is a register loaded from the four pins' pczr[7:0] while sel[4] is set, else it holds: SETSCP #0
// leaves GETSCP and the streamer reading the last bytes, bench73)
H.SETSCP = (p, c, w, d) => {
  const sel = (p.DL(c, w, d.lb) >>> 2) & 31, at = c.t + SCP_SEL, h = c.scpHist;
  const hold = sel & 16 ? 0 : p.scpSig(c, at - 1);
  while (h.length > 1 && h[h.length - 1][0] >= at) h.pop();
  h.push([at, sel, hold]); if (h.length > 16) h.splice(1, 8);
  c.scpSel = sel; return 2;
};
H.GETSCP = (p, c, w, d, r) => { p.wrReg(c, r, p.scpSig(c, c.t + SCP_GET)); return 2; };
// BRK: inside the debug ISR it sets the break condition for after RETI0 (bit 4 = BRK instructions break,
// bit 11 = INA/INB show the pins); outside, on a debug-enabled cog with BRK enabled, it raises a debug
// interrupt with the code D[7:0], which GETBRK WCZ returns in bits 31..24.
H.BRK = (p, c, w, d) => {
  const D = p.DL(c, w, d.lb);
  if (c.inDebug) { c.brkCond = D; c.dbgShowPins = (D >>> 11) & 1; return 2; }
  c.brkCode = D & 0xFF;
  if (((p.debugEnable >>> c.id) & 1) && (c.brkCond & 0x10)) c.debugPending = { status: ((D & 0xFF) << 24) >>> 0, why: 'brk' };
  return 2;
};
// GETBRK, per the silicon documentation (inside the debug ISR, SKIP state is that of the interrupted program):
//   WCZ: outside the ISR D = streamer[21], WRFAST[20], …, started in hubexec[0]; C = STALLI, Z = hubexec start.
//        Inside, D[31:24] = last BRK code and D[23] = debug interrupt came from COGINIT (C = the same).
//   WC:  D[31:28] CALL depth since SKIP, [27] SKIP (1) vs SKIPF/EXECF/XBYTE (0), [26] SETLUTS, [25] top of stack
//        is $1FF (XBYTE on next RET), [24:16] XBYTE mode from '_RET_ SETQ/SETQ2', [15:0] event flags
//        (QMT ATN XRL XRO XFI XMT FBW PAT SE4 SE3 SE2 SE1 CT1 CT2 CT3 INT, bit 15 down to 0); C = pattern LSB.
//   WZ:  D = the SKIP/SKIPF/EXECF/XBYTE pattern still queued; Z = no pattern.
P2.getbrk = (p, c, wc, wz) => {
  let v = 0, C = c.c, Z = c.z;
  const sv = c.inDebug && c.dbgSaved ? c.dbgSaved : c;
  const pattern = (sv.skip || 0) >>> 0;
  if (wc && wz) {
    // (bits 19:8 = the three SETINT sources, 7:2 = INT3..1's state - %10 waiting, %11 in its routine -, 1 = STALLI,
    // 22 = the colour converter on; C = STALLI. bench95: $9_0502 with STALLI, SETINT1 #5, SETINT3 #9. Bits 21, 20, 0 only until v111)
    const is = c.intState, se = c.intSel;
    v = ((c.stream && c.t < c.stream.end ? 1 << 21 : 0) | (c.fifoW ? 1 << 20 : 0) | (c.hubStart ? 1 : 0) | (((c.cmod >>> 5) & 3) ? 1 << 22 : 0)) >>> 0;
    if (is && se) v = (v | ((se[3] & 15) << 16) | ((se[2] & 15) << 12) | ((se[1] & 15) << 8) | ((is[3] & 3) << 6) | ((is[2] & 3) << 4) | ((is[1] & 3) << 2) | (c.intStall ? 2 : 0)) >>> 0;
    if (c.inDebug) v = (v | ((c.brkCode || 0) << 24) | (((c.dbgStatus >>> 23) & 1) << 23)) >>> 0;   // last BRK code, COGINIT
    C = c.inDebug ? (v >>> 23) & 1 : c.intStall ? 1 : 0;
    Z = c.hubStart ? 1 : 0;
  } else if (wz) {
    v = pattern; Z = pattern ? 0 : 1;
  } else if (wc) {
    const depth = sv.skipDepth || 0, skipMode = sv.skipf ? 0 : 1;
    const tos = (c.stack[0] & 0xFFFFF) === 0x1FF ? 1 : 0;
    let ev = 0;
    if (c.intState) for (let i = 0; i < 16; i++) if (p.trapAt(c, i, c.t)) ev |= 1 << i;   // bit n = event n (CT1 = bit 1, confirmed on silicon)
    else if (c.ctAt) for (let i = 1; i <= 3; i++) if (c.t >= c.ctAt[i]) ev |= 1 << i;
    v = (depth << 28) | (skipMode << 27) | ((c.luts ? 1 : 0) << 26) | (tos << 25) | (((c.xbMode ?? c.xb) & 0x1FF) << 16) | ev;
    C = pattern & 1;
  }
  return { v: v >>> 0, c: C, z: Z };
};
H.GETBRK = (p, c, w, d, r) => {
  const g = P2.getbrk(p, c, WC(w), WZ(w));
  if (WC(w)) c.c = g.c; if (WZ(w)) c.z = g.z;
  p.wrReg(c, r, g.v);
  return 2;
};
H.COGBRK = (p, c, w, d) => {
  const id = p.DL(c, w, d.lb) & 7, o = p.cogs[id];
  if (c.inDebug && o.running && ((p.debugEnable >>> id) & 1) && (o.brkCond & 0x100) && !o.inDebug) o.debugPending = { status: 0, why: 'async', from: c.id };
  return 2;
};
H.WAITX = (p, c, w, d) => { let D = p.DL(c, w, d.lb); if (WC(w) || WZ(w)) { D &= p.rndCog(c.id, c.t); p.flags(c, w, 0, 0); } return 2 + D; };
H.GETCT = (p, c, w, d, r) => {
  // (the high long steps 2 clocks before the low one rolls over, hub.sv: bench106 - GETCT WC read 1 at CT = $FFFF_FFFE)
  if (WC(w)) { p.wrReg(c, r, Math.floor((c.t + P2.CT_OFF + 2) / B32) >>> 0); c.noIntAt = c.t + 2; return 2; }
  // Fast-forward the polling idiom   GETCT w / CMPM w,x WC / if_c JMP #back-to-GETCT
  // (Spin2's WAITCT/WAITMS/WAITUS): the loop is pure, so skip whole 8-clock passes until CT reaches x.
  const at = (c.pc - 1) & 0x3FF;
  if (c.pc < 0x400 && c.pc > 0 && !c.skip) {
    const rd = a => a < 0x200 ? c.reg[a] : c.lut[a - 0x200];
    const w1 = rd(c.pc), w2 = rd((c.pc + 1) & 0x3FF), dreg = (w >>> 9) & 0x1FF;
    if ((w1 >>> 28) === 15 && ((w1 >>> 21) & 0x7F) === 0x15 && ((w1 >>> 20) & 1) && ((w1 >>> 9) & 0x1FF) === dreg
        && (w2 >>> 28) === 12 && ((w2 >>> 21) & 0x7F) === 0x6C) {
      const save = c.pc; c.pc = (c.pc + 2) & 0x3FF;
      const target = p.aTarget(c, w2); c.pc = save;
      if (target === at) {
        const x = (w1 >>> 18) & 1 ? w1 & 0x1FF : p.rdReg(c, w1 & 0x1FF);
        const ahead = (x - ((c.t + P2.CT_OFF) >>> 0)) >>> 0;
        // (v234: not past an interrupt - the routine's clocks move the loop's phase, and with it the clock it ends on (tq146 on
        // silicon: WAITUS with a CT1 interrupt running). The passes up to 8 clocks before its signal are skipped.)
        let lim = ahead;
        if (c.intState && !c.inDebug) for (let j = 1; j <= 3; j++) if (c.intState[j] !== 3 && (c.intSel[j] || c.intState[j] === 2 || c.intTrig[j] > c.intIdleT[j])) { const pt = p.intPending(c, j, c.t + ahead); if (pt !== Infinity) lim = Math.min(lim, pt - c.t - 8); }
        if (ahead < 0x80000000 && lim > 16) c.t += Math.floor((lim - 8) / 8) * 8;
      }
    }
  }
  p.wrReg(c, r, (c.t + P2.CT_OFF) >>> 0); return 2;
};
H.GETRND = (p, c, w, d, r) => { const v = p.rndCog(c.id, c.t); if (!((w >>> 18) & 1)) p.wrReg(c, r, v); p.flags(c, w, v >>> 31, (v >>> 30) & 1); return 2; };
H.PUSH = (p, c, w, d) => { p.push(c, p.DL(c, w, d.lb)); return 2; };
H.POP = (p, c, w, d, r) => { const v = p.pop(c); p.popV = v; p.wrReg(c, r, v); p.flags(c, w, v >>> 31, v === 0); return 2; };
H.SKIP = (p, c, w, d) => { c.skSetK = 1; c.skSetD = p.DL(c, w, d.lb); return 2; };      // (the pattern is taken at the instruction's end: step(), skGo)
H.SKIPF = (p, c, w, d) => { c.skSetK = 2; c.skSetD = p.DL(c, w, d.lb); return 2; };
H.EXECF = (p, c, w, d) => { const D = p.DL(c, w, d.lb); p.jump(c, D & 0x3FF); c.skSetK = 3; c.skSetD = D >>> 10; return 4; };
H.REP = (p, c, w, d, r, qf, hubx) => {
  const n = p.DL(c, w, d.lb) & 0x1FF, s = p.S(c, w);
  if (!n) return 2;
  c.rep = { start: c.pc, end: hubx ? (c.pc + n * 4) & 0xFFFFF : c.pc + n, count: s, left: s, len: n, n, fresh: true };
  return 2;
};
// ── cogs, locks, hub ──
// hub-control instructions (COGINIT, COGSTOP, COGID, LOCKNEW/RET/TRY/REL) wait for the cog's turn on the hub's sys
// counter like COGINIT: 2..9 clocks, +2 when they return a result (a register or C/Z) (bench33 on silicon, every
// phase; COGATN doesn't wait)
const sysWait = (p, c) => (P2.SYS_PHASE + c.id - c.t) & 7;   // hub.sv: sys counts up, cog N's turn when it reads N
H.COGINIT = (p, c, w, d, r, qf) => { if (!qf) c.q = 0;
  // D: %x_H_N_CCCC with N = start a free cog (and D[0] = 1 with N: a free even/odd pair, both started); D is
  // written with the cog started (the even one of a pair), or $F (and C = 1) when there was none free
  const D = p.DL(c, w, d.lb), S = p.S(c, w);
  const hubexec = (D >>> 5) & 1, newCog = (D >>> 4) & 1, pair = newCog && (D & 1);
  // v105, from hub.sv / cog.sv (not benched): which cog "new" picks is the hub's two encoders - the free cog of the
  // lowest half-used pair, else the even cog of the lowest empty pair (a pair: the lowest empty pair). C = "full" by
  // the same encoders, for an explicit cog too (D[0] then picks the pair encoder). D is written only with WC and D a
  // register: the cog picked ($F when none), or D[3:0] for an explicit cog. The 2 clocks for a result come with WC
  // only, and a "new" with none free still waits for its sys slot.
  const run = k => p.cogs[k].running;
  let freeP = -1, freeS = -1;
  for (let k = 6; k >= 0; k -= 2) { if (!run(k) && !run(k + 1)) freeP = k; if (run(k) !== run(k + 1)) freeS = run(k) ? k + 1 : k; }
  const useP = (D & 1) || freeS < 0, free = useP ? freeP : freeS;
  const id = newCog ? free : (D & 15) < 8 ? D & 15 : -1;
  const isReg = !((w >>> 19) & 1), sw = sysWait(p, c);
  if (WC(w)) { c.c = free < 0 ? 1 : 0; if (isReg) p.wrReg(c, (w >>> 9) & 0x1FF, newCog ? free & 15 : D & 15); }
  if (id < 0) { p.sysNote(c, 2, D, -1); return P2.COGINIT_COST + sw + (WC(w) ? 2 : 0); }
  const ptra = qf ? c.q : 0;
  const ids = pair ? [id, id + 1] : [id];
  let self = false;
  const t0 = c.t;
  // a sysop waits for the cog's turn on the hub's sys counter (hub.sv sys_s), goes out the next clock, and the hub
  // starts the cog(s) a fixed number of clocks later
  for (const k of ids) { p.startCog(k, hubexec, S, ptra, S, t0 + sw + P2.START_DELAY); if (k === c.id) self = true; }
  // (the note is dated by the instruction's clock: a cog that restarted itself has its new start clock in c.t)
  { const ct = c.t; c.t = t0; p.sysNote(c, 2, D, id); c.t = ct; }
  if (self) { p.br = true; p.selfStart = true; return 0; }
  return P2.COGINIT_COST + sw + (WC(w) ? 2 : 0);
};
H.COGSTOP = (p, c, w, d) => { const id = p.DL(c, w, d.lb) & 15, sw = sysWait(p, c); if (id > 7) { p.sysNote(c, 3, id, -1); return 2 + sw; } { const t0 = c.t; p.stopCog(id, t0 + sw + 2); c.t = t0; p.sysNote(c, 3, id, id); if (id === c.id) c.t = Infinity; } if (id === c.id) { p.br = true; return 0; } return 2 + sw; };
H.COGID = (p, c, w, d, r) => {
  const D = p.DL(c, w, d.lb), sw = sysWait(p, c);
  if (WC(w)) { c.c = (D & 15) < 8 && p.cogs[D & 15].running ? 1 : 0; p.sysNote(c, 1, D & 15, c.c); return 4 + sw; }   // (cogs 8..15 don't exist: C = 0, hub.sv cog_e)
  p.wrReg(c, r, c.id); p.sysNote(c, 1, -1, c.id); return 4 + sw;
};
H.COGATN = (p, c, w, d) => {
  const D = p.DL(c, w, d.lb);
  for (const o of p.cogs) if ((D >>> o.id) & 1 && o.running) {
    if (!o.intState) p.evInit(o);
    o.atnT.push(c.t + P2.ATN_LAG); if (o.atnT.length > 16) o.atnT.shift();
    if (o.waitAtn) { o.waitAtn = false; o.t = c.t + P2.ATN_LAG; }
  }
  return 2;
};
// (a sys instruction: it waits for the cog's sys slot, 2 .. 9 clocks - bench88 on silicon; flat 2 until v111)
H.HUBSET = (p, c, w, d) => { const sw = sysWait(p, c), D = p.DL(c, w, d.lb); p.sysNote(c, 0, D >>> 0, 0);
  if ((D >>> 28) === 1) { p.hardReset(c.t + sw + 2); p.br = true; p.selfStart = true; return 0; }      // (v260-pre3: the hard reset - this cog is gone, cog 0 has its new start clock, as after a COGINIT on itself)
  p.hubset(D); return 2 + sw; };
H.LOCKNEW = (p, c, w, d, r) => { const i = p.lockAlloc.indexOf(0); if (WC(w)) c.c = i < 0 ? 1 : 0; if (i >= 0) p.lockAlloc[i] = 1; p.wrReg(c, r, i & 15); p.sysNote(c, 4, -1, i); return 4 + sysWait(p, c); };   // (none free: D = 15, hub_enc.sv - v105)
H.LOCKRET = (p, c, w, d) => { const i = p.DL(c, w, d.lb) & 15; p.lockAlloc[i] = 0; p.locks[i] = -1; p.sysNote(c, 5, i, 0); return 2 + sysWait(p, c); };
// LOCKTRY / LOCKREL act in the hub on the cog's sys slot (sysWait clocks on), and the lock register shows the change
// a clock later (hub.sv: lock[i] is a register). A LOCKTRY therefore sees another cog's LOCKREL only if that one's
// slot came before its own (bench46: the release cog's slot phase moves where the waiting cog gets the lock).
// lockEff[i]: the clock the last release takes effect, lockPrev[i]: who held the lock until then
const lockSlot = (p, c) => c.t + sysWait(p, c);
H.LOCKTRY = (p, c, w, d) => { const i = p.DL(c, w, d.lb) & 15, at = lockSlot(p, c);
  let own = p.locks[i]; if (own < 0 && p.lockEff[i] > at && p.cogs[p.lockPrev[i]] && p.cogs[p.lockPrev[i]].running) own = p.lockPrev[i];   // (released, but not yet as this cog's slot sees it)
  let ok = !!p.lockAlloc[i] && (own < 0 || own === c.id);   // an unallocated lock can't be taken (bench104 on silicon: C = 0)
  // (two cogs' LOCKTRYs close together: the one whose sys slot comes FIRST gets the lock, not the one whose instruction
  // started first - hub.sv; bench104: cog 0 at T beat cog 1 at T - 2 and T - 1. The other cog's LOCKTRY ran here
  // already, since it started sooner: its lock and its C are taken back. lockAt: the slot the lock was taken at)
  if (!ok && p.lockAlloc[i] && p.locks[i] >= 0 && p.locks[i] !== c.id && p.lockAt && p.lockAt[i] > at) {
    const o = p.cogs[p.locks[i]]; if (p.lockWc[i]) o.c = 0;
    p.locks[i] = -1; ok = true;
  }
  if (ok) { (p.lockAt || (p.lockAt = new Float64Array(16)))[i] = at; (p.lockWc || (p.lockWc = new Uint8Array(16)))[i] = WC(w) ? 1 : 0; }
  if (ok) p.lockLast[i] = c.id; if (ok && p.locks[i] < 0) p.lockNote(i, 1, P2.LOCK_SLOT ? at : c.t); if (ok) { p.locks[i] = c.id; p.lockEff[i] = 0; } if (WC(w)) c.c = ok ? 1 : 0; p.sysNote(c, 6, i, ok ? 1 : 0); return (WC(w) ? 4 : 2) + sysWait(p, c); };
H.LOCKREL = (p, c, w, d) => {
  const i = p.DL(c, w, d.lb) & 15;
  // (C = the lock's state as this LOCKREL leaves it, hub.sv lockrel_c: 0 for the owner's own release - v105)
  if (WC(w)) { c.c = p.locks[i] >= 0 && p.locks[i] !== c.id ? 1 : 0; if (!((w >>> 18) & 1)) p.wrReg(c, (w >>> 9) & 0x1FF, p.locks[i] >= 0 ? p.locks[i] : p.lockLast[i]); }   // current or last owner
  if (p.locks[i] === c.id) { p.locks[i] = -1; p.lockEff[i] = lockSlot(p, c) + 1; p.lockPrev[i] = c.id; p.lockNote(i, 0, P2.LOCK_SLOT ? lockSlot(p, c) : c.t); }
  p.sysNote(c, 7, i, p.locks[i] >= 0 ? 1 : 0);
  return (WC(w) ? 4 : 2) + sysWait(p, c);
};
// ── CORDIC ── every command bit-exact: a port of hub_cor*.sv (checked on silicon, bench19)
const P2CORDIC = {};
// p2cordic.js - bit-exact model of the Propeller 2 hub CORDIC (ported from hub_cor.sv,
// hub_cor_sec.sv, hub_cor_adj.sv, hub_cor_mag.sv). Pipeline timing is not modelled.
//
// p2cordic(f, x, y, z) -> { x, y }   (unsigned 32-bit results, as read by GETQX / GETQY)
//   f: 0 QMUL, 1 QDIV, 2 QFRAC, 3 QSQRT, 4 QROTATE, 5 QVECTOR, 6 QLOG, 7 QEXP
//   x = instruction D, y = instruction S, z = SETQ value (0 if no SETQ preceded)
// (In silicon GETQX/GETQY also set C = result[31], Z = (result == 0).)

(function () {
  'use strict';
  // (plain numbers, not BigInt: every 40-bit value is exact in a double; checked equal to the BigInt port on
  // millions of operands of every command, tests/bench/cordic-check.js)
  const T40 = 1099511627776, T39 = 549755813888, T38 = 274877906944, T35 = 34359738368, T33 = 8589934592, T32 = 4294967296;
  const P2 = []; for (let i = 0; i <= 40; i++) P2.push(2 ** i);
  const ZH = [ // hyperbolic z deltas, index 0..31
    0x0000000000, 0x32B803473F, 0x179538DEA7, 0x0B9A2C912F, 0x05C73F7233, 0x02E2E683F7,
    0x01715C285F, 0x00B8AB3164, 0x005C553C5C, 0x002E2A92A3, 0x00171547E0, 0x000B8AA3C2,
    0x0005C551DB, 0x0002E2A8ED, 0x0001715476, 0x0000B8AA3B, 0x00005C551E, 0x00002E2A8F,
    0x0000171547, 0x00000B8AA4, 0x000005C552, 0x000002E2A9, 0x0000017154, 0x000000B8AA,
    0x0000005C55, 0x0000002E2B, 0x0000001715, 0x0000000B8B, 0x00000005C5, 0x00000002E3,
    0x0000000171, 0x00000000B9];
  const ZC = [ // circular z deltas, index 0..31
    0x2000000000, 0x12E4051D9E, 0x09FB385B5F, 0x051111D41E, 0x028B0D430E, 0x0145D7E159,
    0x00A2F61E5C, 0x00517C5512, 0x0028BE5347, 0x00145F2EBB, 0x000A2F9801, 0x000517CC15,
    0x00028BE60D, 0x000145F307, 0x0000A2F983, 0x0000517CC2, 0x000028BE61, 0x0000145F30,
    0x00000A2F98, 0x00000517CC, 0x0000028BE6, 0x00000145F3, 0x000000A2FA, 0x000000517D,
    0x00000028BE, 0x000000145F, 0x0000000A30, 0x0000000518, 0x000000028C, 0x0000000146,
    0x00000000A3, 0x0000000051];
  // 40-bit helpers on non-negative integer doubles
  const m40 = v => v < 0 ? v + T40 : v >= T40 ? v - T40 : v;              // a sum or difference of two 40-bit values, mod 2^40
  const sar40 = (v, n) => { const r = Math.floor((v >= T39 ? v - T40 : v) / P2[n]); return r < 0 ? r + T40 : r; };
  const bit39 = v => v >= T39 ? 1 : 0;
  const b38_7 = v => Math.floor(v / 128) % T32;                           // bits 38:7
  const b39_8 = v => Math.floor(v / 256);                                 // bits 39:8 (v < 2^40)
  const bitN = (v, n) => Math.floor(v / P2[n]) % 2;

  // one CORDIC section (hub_cor_sec)
  function sec(s, hyp, cir, i) {
    const fi = s.f, xi = s.x, yi = s.y, zi = s.z;
    const qmul = fi === 0, qdiv = fi === 1 || fi === 2, qsqrt = fi === 3;
    const qvector = fi === 5, qlog = fi === 6, qexp = fi === 7;
    const flin = qmul || qdiv || qsqrt;
    const fhyp = qlog || qexp;
    const bypass = fhyp ? !hyp : !cir;
    if (bypass) return;
    if (!flin) {
      const xd = sar40(yi, i), yd = sar40(xi, i);
      const zd = fhyp ? ZH[i] : ZC[i];
      const neg = (qvector || qlog) ? !bit39(yi) : !!bit39(zi);
      const subx = (!neg) !== fhyp, suby = neg, subz = !neg;
      s.x = m40(subx ? xi - xd : xi + xd);
      s.y = m40(suby ? yi - yd : yi + yd);
      s.z = m40(subz ? zi - zd : zi + zd);
    } else if (qmul) {
      const mulv = b39_8(zi) + (bitN(xi, 7) ? b38_7(yi) % T32 : 0);           // 33 bits
      s.z = Math.floor(mulv / 2) * 256;
      s.x = (mulv % 2) * T38 + (Math.floor(xi / 256) % 2147483648) * 128;
    } else if (qdiv) {
      const xb38 = bitN(xi, 38);
      const a = b38_7(yi) * 2 + xb38;
      let divv = (a - b39_8(zi)) % T33; if (divv < 0) divv += T33;
      const borrow = divv >= T32;
      const ny = borrow ? (Math.floor(yi / 128) % 2147483648) * 2 + xb38 : divv % T32;
      s.y = ny * 128;
      s.x = ((Math.floor(xi / 128) % 2147483648) * 2 + (borrow ? 0 : 1)) * 128;
    } else { // qsqrt: sqrb = {y[38:7], x[38:7]} as two 32-bit halves (bit 64 is 0)
      const hi = b38_7(yi), lo = b38_7(xi), p = (31 - i) * 2;
      const sq = p >= 32 ? Math.floor(hi / P2[p - 32]) % 4 : Math.floor(lo / P2[p]) % 4;   // sqrb[p+1:p]
      const top = i ? Math.floor(hi / P2[32 - i]) : 0;                                      // sqrb[64:64-i]
      const zf = Math.floor(zi / 64) % P2[i + 1];                                          // z[i+6:6]
      let sqrd = (zf * 4 + sq - (top * 4 + 1)) % P2[i + 4]; if (sqrd < 0) sqrd += P2[i + 4];
      const hb = Math.floor(sqrd / P2[i + 3]) % 2;
      const mid = (hi * 2 + (lo >>> 31)) % P2[32 - i];                                     // sqrb[62-i:31]
      const sqryx = top * P2[33 - i] + (hb ? 0 : P2[32 - i]) + mid;
      s.y = Math.floor(sqryx / 2) % T32 * 128;
      s.z = (hb ? (zf * 4 + sq) * 64 : (sqrd % P2[i + 3]) * 64) % T40;
    }
  }
  // k-factor adjust (hub_cor_adj)
  function adj(s, i) {
    if (s.f <= 3) return;
    const x = s.x, y = s.y;
    s.x = m40(x - sar40(x, i)); s.y = m40(y - sar40(y, i));
  }
  function mag(d) { let q = 0; while (d) { q++; d >>>= 1; } return q; }
  // stage list: hyp, cir, i for a section; -1, i for an adjust
  const STAGES = [
    [0, 1, 0], [1, 1, 1], [-1, 2], [1, 1, 2], [-1, 3], [1, 1, 3], [-1, 4],
    [1, 1, 4], [1, 0, 4], [1, 1, 5], [1, 1, 6], [-1, 7], [1, 1, 7], [-1, 8],
    [1, 1, 8], [1, 1, 9], [-1, 10], [1, 1, 10], [1, 1, 11], [-1, 12],
    [1, 1, 12], [1, 1, 13], [1, 0, 13], [-1, 14], [1, 1, 14], [1, 1, 15],
    [-1, 16], [1, 1, 16], [1, 1, 17], [1, 1, 18], [-1, 19], [1, 1, 19],
    [-1, 20], [1, 1, 20], [1, 1, 21], [-1, 22], [1, 1, 22], [-1, 23],
    [1, 1, 23], [-1, 24], [1, 1, 24], [-1, 25], [1, 1, 25], [1, 1, 26],
    [1, 1, 27], [1, 1, 28], [1, 1, 29], [-1, 30], [1, 1, 30], [1, 1, 31]];
  const ext7 = v => (v + (v >>> 31) * T32) * 128;                          // {v[31], v[31:0], 7'b0}

  function p2cordic(f, x, y, z) {
    f &= 7; x >>>= 0; y >>>= 0; z = (z || 0) >>> 0;
    // stage a - magnitude
    const neg31 = (v) => ((v >>> 31) ? (-(v & 0x7FFFFFFF)) : (v & 0x7FFFFFFF)) & 0x7FFFFFFF;
    const na = f === 4 ? (((y >>> 31) ^ (y >>> 30)) & 1) : f === 5 ? (x >>> 31) : 0;
    const xymask = neg31(x) | (f === 5 ? neg31(y) : 0) | (f === 4 ? neg31(z) : 0);
    const pmask = (f === 6 ? (x >>> 1) : ((xymask & 0x7FFFFFFE) | 1)) >>> 0;
    const pmag = mag(pmask);
    const ta = (f === 4 || f === 5 || f === 6) ? (~pmag & 31) : f === 7 ? (~(x >>> 27) & 31) : 0;
    // stage b - initial x, y, z
    const prep = v => ((na ? -v : v) << ta) >>> 0;
    const xbt = prep(x), ybt = prep(y), zbt = prep(z);
    let xn, yn, zn;
    switch (f) {
      case 0: xn = ext7(xbt); yn = ext7(ybt); zn = 0; break;
      case 1: xn = ext7(xbt); yn = ext7(zbt); zn = y * 256; break;
      case 2: xn = ext7(zbt); yn = ext7(xbt); zn = y * 256; break;
      case 3: xn = ext7(xbt); yn = ext7(ybt); zn = 0; break;
      case 4: xn = ext7(xbt); yn = ext7(zbt); zn = ((y >>> 30) & 1) * T39 + (y & 0x7FFFFFFF) * 256; break;
      case 5: xn = ext7(xbt); yn = ext7(ybt); zn = (x >>> 31) * T39 + 0x20; break;
      case 6: xn = T38 + (xbt & 0x7FFFFFFF) * 64; yn = (xbt & 0x7FFFFFFF) * 64; zn = 0; break;
      case 7: xn = 0x7F42E61C5A; yn = 0; zn = (x & 0x7FFFFFF) * 2048; break;
    }
    const s = { f, t: ta, x: xn, y: yn, z: zn };
    for (let k = 0; k < STAGES.length; k++) { const st = STAGES[k]; if (st[0] < 0) adj(s, st[1]); else sec(s, st[0], st[1], st[2]); }
    // post-iteration shift and round
    const round = (f === 4 || f === 5) ? 0x40 : f === 7 ? 0x20 : 0;
    const xq = m40(sar40(s.x, s.t) + round), yq = m40(sar40(s.y, s.t) + round), zq = s.z, tq = s.t;
    let xf, yf;
    if (f === 6) {
      const zs = Math.floor((zq >= T39 ? zq - T40 : zq) / 512);           // {{2{zq[39]}}, zq[39:9]}
      let z33 = zs % T33; if (z33 < 0) z33 += T33;
      const logx = ((~tq & 31) * T35 + 0x80 + z33 * 128) % T40;
      xf = (tq === 0 && !bit39(logx)) ? 0xFFFFFFFF : b39_8(logx);
    } else if (f === 7) xf = b38_7(m40(xq + yq));
    else if (f === 3) xf = b38_7(yq);
    else xf = b38_7(xq);
    if (f === 1 || f === 2 || f === 4) yf = b38_7(yq);
    else if (f === 0 || (f === 5 && b38_7(xq) !== 0)) yf = b39_8(zq);
    else yf = 0;
    return { x: xf, y: yf };
  }
  // results are remembered (the bit-exact model is slow, and programs such as drawing loops repeat the same
  // operands frame after frame)
  const memo = new Map();                 // f*2^32 + x -> Map(y -> result), with z = 0; else 'f,x,y,z' -> result
  let memoN = 0;
  // (v247+) QMUL IS THE 64-BIT PRODUCT, AND IS WORKED OUT AS ONE: the sections above give exactly x * y (X the low long,
  // Y the high one - tests/shape-checks.js holds the two against each other on a million pairs), so a multiply no
  // longer goes through them or through the memory of results. A Spin2 program's * is a QMUL: with operands that
  // keep changing, each one ran all the sections and left an entry behind (a Map for every new x, up to a million).
  const MUL = { x: 0.5, y: 0.5 };
  P2CORDIC.mul = (x, y) => { const a = x >>> 16, b = x & 0xFFFF, c = y >>> 16, d = y & 0xFFFF, ad = a * d, bc = b * c, mid = ((b * d) >>> 16) + (ad & 0xFFFF) + (bc & 0xFFFF);
    MUL.x = Math.imul(x, y) >>> 0; MUL.y = (a * c + (ad >>> 16) + (bc >>> 16) + (mid >>> 16)) >>> 0; return MUL; };
  P2CORDIC.f = (f, x, y, z) => {
    if (f === 0 && !z) return P2CORDIC.mul(x, y);
    let m, k;
    if (z) { m = memo; k = f + ',' + x + ',' + y + ',' + z; }
    else { k = y; const a = (f & 7) * 4294967296 + x; m = memo.get(a); if (!m) memo.set(a, m = new Map()); }
    let r = m.get(k);
    if (!r) { r = p2cordic(f, x, y, z); if (++memoN > 1 << 20) { memo.clear(); memoN = 0; if (!z) memo.set((f & 7) * 4294967296 + x, m = new Map()); } m.set(k, r); }
    return r;
  };
  P2CORDIC.exact = p2cordic;
})();

const qop = (f, p, c, x, y, z) => { const r = P2CORDIC.f(f, x >>> 0, y >>> 0, z >>> 0); return 2 + p.cordic(c, r.x, r.y, f); };
const qz = (c, qf) => { if (!qf) c.q = 0; return 0; };   // (QDIV / QFRAC / QROTATE without SETQ leave Q = 0, cog.sv q)
H.QMUL = (p, c, w, d) => qop(0, p, c, p.DL(c, w, d.lb), p.S(c, w), 0);
H.QDIV = (p, c, w, d, r, qf) => qz(c, qf) + qop(1, p, c, p.DL(c, w, d.lb), p.S(c, w), qf ? c.q : 0);
H.QFRAC = (p, c, w, d, r, qf) => qz(c, qf) + qop(2, p, c, p.DL(c, w, d.lb), p.S(c, w), qf ? c.q : 0);
H.QSQRT = (p, c, w, d) => qop(3, p, c, p.DL(c, w, d.lb), p.S(c, w), 0);
H.QROTATE = (p, c, w, d, r, qf) => qz(c, qf) + qop(4, p, c, p.DL(c, w, d.lb), p.S(c, w), qf ? c.q : 0);
H.QVECTOR = (p, c, w, d) => qop(5, p, c, p.DL(c, w, d.lb), p.S(c, w), 0);
H.QLOG = (p, c, w, d) => qop(6, p, c, p.DL(c, w, d.lb), 0, 0);
H.QEXP = (p, c, w, d) => qop(7, p, c, p.DL(c, w, d.lb), 0, 0);
// GETQX / GETQY: the result pair if it is there; else wait for the next result in the pipeline; with nothing in the
// pipeline, the old value at once and the QMT event
function takeQ(p, c, half) {
  const g = half === 'tx' ? 'gotX' : 'gotY', t0 = c.t;
  let mt = 0;
  p.qSettle(c, c.t);
  if (!c[g]) {
    if (c.qinv) { c.t = c.cordic[0].at; p.qSettle(c, c.t); }   // (qinv, not the pipeline: a result from before a restart is not waited for - bench107)
    else { c.qmt = true; c.qmtT = c.t + 1; mt = 1; }
  }
  c[g] = false;
  const R = c.qrd; R.push(t0, c.t, half === 'tx' ? 0 : 1, mt);
  if (R.length > 4 * 1024) { R.splice(0, 4 * 512); c.qcut = true; }
  return half === 'tx' ? c.qx : c.qy;
}
H.GETQX = (p, c, w, d, r) => { const v = takeQ(p, c, 'tx') >>> 0; p.wrReg(c, r, v); p.flags(c, w, v >>> 31, v === 0); return 2; };
H.GETQY = (p, c, w, d, r) => { const v = takeQ(p, c, 'ty') >>> 0; p.wrReg(c, r, v); p.flags(c, w, v >>> 31, v === 0); return 2; };
// ── pins ──
H.PINOP = (p, c, w, d, r, qf) => {
  const D = p.DL(c, w, d.lb), base = D & 63, cnt = qf ? c.q & 31 : (D >>> 6) & 31;   // a prior SETQ overrides D[10:6]
  const kind = (w >>> 3) & 3, val = w & 7;              // DIR / OUT / FLT / DRV, then L H C NC Z NZ RND NOT
  const port = base >> 5, dirReg = 0x1FA + port, outReg = 0x1FC + port;
  const origBit = ((kind === 0 ? c.reg[dirReg] : c.reg[outReg]) >>> (base & 31)) & 1;
  let dir = c.reg[dirReg], out = c.reg[outReg];
  for (let i = 0; i <= cnt; i++) {
    const b = (base + i) & 31, m = (1 << b) >>> 0;
    const cur = kind === 0 ? (dir >>> b) & 1 : (out >>> b) & 1;
    let v;
    switch (val) { case 0: v = 0; break; case 1: v = 1; break; case 2: v = c.c; break; case 3: v = c.c ^ 1; break; case 4: v = c.z; break; case 5: v = c.z ^ 1; break; case 6: v = (p.rndCog(c.id, c.t) >>> b) & 1; break; default: v = cur ^ 1; }
    if (kind === 0) dir = v ? (dir | m) >>> 0 : (dir & ~m) >>> 0;
    else {
      out = v ? (out | m) >>> 0 : (out & ~m) >>> 0;
      if (kind === 2) dir = (dir & ~m) >>> 0;
      if (kind === 3) dir = (dir | m) >>> 0;
    }
  }
  c.reg[dirReg] = dir; c.reg[outReg] = out; if (c.wwR !== null) { p.wwRegP(c, dirReg); p.wwRegP(c, outReg); }
  p.recordPins();
  if (WC(w) && WZ(w)) { c.c = origBit; c.z = origBit; }
  return 2;
};
H['TESTP*'] = (p, c, w, d) => {
  const D = p.DL(c, w, d.lb), pin = D & 63, op = w & 7;
  const bit = (p.inPort(pin >> 5) >>> (pin & 31)) & 1, v = (op & 1) ? bit ^ 1 : bit;
  const f = old => [v, old & v, old | v, old ^ v][op >>> 1];
  if (WC(w)) c.c = f(c.c); else c.z = f(c.z);
  return 2;
};
function eachPin(S, f) { const base = S & 63, cnt = (S >>> 6) & 31; for (let i = 0; i <= cnt; i++) f((base & 32) | ((base + i) & 31)); }
H.WRPIN = (p, c, w, d, r, qf) => { if (p.devs) p.devCatchUp(p.now + p.pinLag()); const D = p.DL(c, w, d.lb), S = p.S(c, w); let fl = false; eachPin(qf ? (S & 63) | ((c.q & 31) << 6) : S, pin => { if (D & 1) { p.cmdLog(pin, c.t, 1, 1); p.clearFlag(p.smart[pin], c.t); return; } p.cmdLog(pin, c.t, 1, D); if (p.circ && p.circ.pinNode[pin] !== -3) p.bbSync(p.circ, c.t); const sp = p.smart[pin]; if (sp.snc && isSnc(sp)) p.sncRun(sp, c.t); p.waveKeep(sp, c.t); if (P2.IM_FIND && (sp.mode >>> 0) !== (D >>> 0)) p.waveCatch(pin, c.t);   /* (v234: the counters and timers that read this pin look at it as it was, up to here, before it is another kind of pin - bench54-20) */ sp.modeWas = sp.mode >>> 0; const sameM = P2.WRPIN_ACK && ((sp.mode >>> 1) & 31) === ((D >>> 1) & 31) && ((D >>> 1) & 31) !== 0; sp.mode = D; p.pinCfg = null; if (sameM) p.clearFlag(sp, c.t); else p.setFlag(sp, 0, c.t); p.smartSetup(pin, c.t); p.padTouch(pin); if (p.aoFlt && ((p.aoFlt[pin >> 5] >>> (pin & 31)) & 1)) fl = true; }); if (p.dacNow || ((D >>> 18) & 7) === 5 || fl) p.recordPins();   /* (fl, v255-pre8: an add-on's float: true input is on the pin - its drive may be "float" now, or no longer) */ return 2; };
H.WXPIN = (p, c, w, d, r, qf) => { if (p.devs) p.devCatchUp(p.now + p.pinLag()); const D = p.DL(c, w, d.lb), S = p.S(c, w); eachPin(qf ? (S & 63) | ((c.q & 31) << 6) : S, pin => { p.cmdLog(pin, c.t, 2, D); if (p.circ && p.circ.pinNode[pin] !== -3) p.bbSync(p.circ, c.t); p.smartWriteX(pin, D); }); return 2; };
H.WYPIN = (p, c, w, d, r, qf) => { if (p.devs) p.devCatchUp(p.now + p.pinLag()); const D = p.DL(c, w, d.lb), S = p.S(c, w); eachPin(qf ? (S & 63) | ((c.q & 31) << 6) : S, pin => { p.cmdLog(pin, c.t, 3, D); if (p.circ && p.circ.pinNode[pin] !== -3) p.bbSync(p.circ, c.t); p.smartWriteY(pin, D, c); }); if (p.dacNow) p.recordPins(); return 2; };
H.AKPIN = (p, c, w, d, r, qf) => { const S = p.S(c, w); eachPin(qf ? (S & 63) | ((c.q & 31) << 6) : S, pin => { p.cmdLog(pin, c.t, 1, 1); p.clearFlag(p.smart[pin], c.t); }); return 2; };
// what RDPIN/RQPIN read in the waveform modes. NCO: Z. The others are provisional, from bench1 on silicon:
// PWM read back X[31:16] in both halves, pulse 0, transition the pin's level (bench2 reads Z clock by clock)
// What RDPIN/RQPIN read in the waveform modes. On silicon (bench2, Nov 2026) the result is a register the smart pin
// loads only when it raises IN, and it keeps its value through reset (not the running Z):
//   NCO: Z before the add that overflowed;  PWM: X[31:16] in both halves;  transition: the final level;  pulse: 0.
const waveZ = (p, sp, t) => {
  const wv = sp.wv; if (!wv || !p.isWave(sp) || !wv.run) return;
  const L = typeof WAVE_IN_LAG[wv.m] === 'function' ? WAVE_IN_LAG[wv.m](wv) : WAVE_IN_LAG[wv.m] || 0;
  const te = t - L;                                    // the waveform time whose event shows on IN at t
  if (wv.m === 0x06 || wv.m === 0x07) {
    if (!wv.y) return;
    // pin_mod.sv: the carry flag is registered from Z + Y every clock and the register loads Z at the next trigger
    // with it set. With B >= 2 Z holds still between adds, so that is the add that overflows (Z before it); with
    // B = 1 Z moves every clock, so it is the add after (Z after the one that overflowed, a clock later)
    // The first overflow after DIR rises loads a clock sooner than the rest keep to (bench32 on silicon, B = 1 and 6)
    const one = wv.B === 1 ? 1 : 0, Y = BigInt(wv.y);
    const wraps = tt => (BigInt(wv.zr) + BigInt(Math.max(wv.kr, wSteps(wv, tt)) - wv.kr) * Y) / B32n;
    let q = wraps(te - one);
    if (q === 0n && wv.fresh && P2.NCO_FIRST && wraps(te - one + P2.NCO_FIRST) === 1n) q = 1n;
    if (q === 0n) return;                              // no overflow since the last restart: keep what was loaded
    const j = BigInt(wv.kr) + (q * B32n - BigInt(wv.zr) + Y - 1n) / Y;   // the add that crossed into the q-th wrap
    sp.z = Number((BigInt(wv.zr) + (j - 1n + BigInt(one) - BigInt(wv.kr)) * Y) % B32n);
    return;
  }
  const first = p.waveEvent(sp, wv.t0 - 1);
  if (!(first <= te)) return;
  if (wv.m === 0x08 || wv.m === 0x09) sp.z = (((wv.x >>> 16) << 16) | (wv.x >>> 16)) >>> 0;
  else if (wv.m === 0x05) sp.z = 1;   // (Z as the last transition is counted off: 1, whatever the level - pin_mod.sv tra_last; "the final level" before v105, which bench2's odd counts could not tell apart)
  else sp.z = 0;
};
// RDPIN / RQPIN's C: busy for async TX; the state that was timed for %10000 (pin_mtr.sv: c = a[1]); 0 for the SINC
// family (pin_snc.sv); else the result's top bit
const rdC = (p, sp, pin, c) => p.smartBusy(pin, c) ? 1 : ((sp.mode >>> 1) & 31) === 0x1E ? 0 : sp.im && sp.im.m === 0x10 ? sp.im.st | 0 : sp.snc && isSnc(sp) ? 0 : sp.z >>> 31;
const rdpin1 = (p, c, w, d, r, S) => { const pin = S & 63, sp = p.smart[pin]; p.cmdLog(pin, c.t, 1, 1); if (sp.scp) { const u = p.scpResult(sp, c.t + 2); p.wrReg(c, r, u[1]); if (WC(w)) c.c = u[2]; p.clearFlag(sp, c.t); return 2; } if (sp.ss) { const u = p.ssResult(sp, c.t); p.wrReg(c, r, u.v); if (WC(w)) c.c = u.c; p.clearFlag(sp, c.t); return 2; } if (p.usbIn(pin)) { const u = p.usbResult(pin, c.t); p.wrReg(c, r, u.v); sp.z = u.v; if (WC(w)) c.c = u.c; p.clearFlag(sp, c.t); return 2; } waveZ(p, sp, c.t); if (sp.sm) p.smRun(sp, c.t); if (sp.snc) sp.z = p.sncResult(sp, c.t); if (sp.im) p.imRead(sp, c.t); if (((sp.mode >>> 1) & 31) === 0x0F && !(sp.im && sp.im.run) && !sp.rb) sp.z = p.imIdleZ(pin, c.t); if (sp.dd) sp.z = p.ddResult(sp, c.t); if (sp.rb) sp.z = p.rbAt(sp.rb, c.t - P2.RTL_RD, 1); else if (sp.rxq && ((sp.mode >>> 1) & 31) === 0x1F) p.rxTake(sp, c.t); else if (((sp.mode >>> 1) & 31) === 0x1E) sp.z = p.txZ(sp, c.t); p.wrReg(c, r, sp.z); if (WC(w)) c.c = rdC(p, sp, pin, c); p.clearFlag(sp, c.t); return 2; };
// (RDPIN's acknowledge goes to every pin of S[10:6]'s span, the value comes from the first: bench95 rdpin-span)
H.RDPIN = (p, c, w, d, r) => { const S = p.S(c, w), n = (S >>> 6) & 31, k = rdpin1(p, c, w, d, r, S); for (let i = 1; i <= n; i++) { const q = (S & 32) | ((S + i) & 31); p.cmdLog(q, c.t, 1, 1); p.clearFlag(p.smart[q], c.t); } return k; };
H.RQPIN = (p, c, w, d, r) => { const pin = p.S(c, w) & 63, sp = p.smart[pin]; if (sp.scp) { const u = p.scpResult(sp, c.t + 2); p.wrReg(c, r, u[1]); if (WC(w)) c.c = u[2]; return 2; } if (sp.ss) { const u = p.ssResult(sp, c.t); p.wrReg(c, r, u.v); if (WC(w)) c.c = u.c; return 2; } if (p.usbIn(pin)) { const u = p.usbResult(pin, c.t); p.wrReg(c, r, u.v); sp.z = u.v; if (WC(w)) c.c = u.c; return 2; } waveZ(p, sp, c.t); if (sp.sm) p.smRun(sp, c.t); if (sp.snc) sp.z = p.sncResult(sp, c.t); if (sp.im) p.imRead(sp, c.t); if (((sp.mode >>> 1) & 31) === 0x0F && !(sp.im && sp.im.run) && !sp.rb) sp.z = p.imIdleZ(pin, c.t); if (sp.dd) sp.z = p.ddResult(sp, c.t); if (sp.rb) sp.z = p.rbAt(sp.rb, c.t - P2.RTL_RD, 1); else if (sp.rxq && ((sp.mode >>> 1) & 31) === 0x1F) p.rxPeek(sp, c.t); else if (((sp.mode >>> 1) & 31) === 0x1E) sp.z = p.txZ(sp, c.t); p.wrReg(c, r, sp.z); if (WC(w)) c.c = rdC(p, sp, pin, c); return 2; };
H.NOP = () => 2;
H['???'] = () => 2;

// smart pins simulated: repository, the waveform outputs (%00100-%01001), the input modes (%01011-%10111), USB (%11011)
// async serial (%11110/%11111) and sync serial (%11100/%11101); the others hold X/Y/Z only
// a smart pin is held in reset while its DIR bit is low (configure it then; raising DIR starts it)
P2.prototype.inReset = function (pin) { return !((this.pinsDir[pin >> 5] >>> (pin & 31)) & 1); };
// %00001..%00011 are long repositories unless the DAC_MODE bits M[20:18] are %101
const isRepo = sp => { const m = (sp.mode >>> 1) & 31; return m >= 1 && m <= 3 && ((sp.mode >>> 18) & 7) !== 5; };
// DIR fell: the pin's state machine resets (IN low, TX buffer and shifter cleared, the output held high);
// DIR rose: it starts (an async TX pin is ready for a word, so IN goes high)
P2.prototype.smartDir = function (pin, high, t) {
  const sp = this.smart[pin], m = (sp.mode >>> 1) & 31;
  if (this.usbIn(pin)) { this.usbCmd(pin, t, 'dir', high ? 1 : 0); return; }
  if (!high && sp.rb && sp.rb.carry) { if (sp.rb.oh) this.flushWaves(t, pin); sp.rb = null; }   // (DIR resets the pin: the simulator's own model again)
  if (!m) return;
  // (a smart DAC pin stopped: RDPIN goes on reading the last whole period's count - bench80's first reads of the next run)
  if (!high && sp.dd && m <= 3 && ((sp.mode >>> 18) & 7) === 5) sp.z = this.ddResult(sp, Math.floor(t)) >>> 0;
  if (this.auDM) this.auDM[pin] = NaN;                // (Listen: the next dither mean is handed over anew)
  if (m <= 3 && ((sp.mode >>> 18) & 7) === 5) sp.dd = high ? { t0: Math.floor(t) + this.pinLag(), tq: Math.floor(t), y0: sp.y & 0xFFFF, yh: [], n: 0, ack: -Infinity, ah: null, zb: -1, zv: 0 } : null;   // (smart DAC modes: the period counter runs from DIR)
  if (sp.snc && isSnc(sp)) sp.snc.rh.push([Math.floor(t) + SNC_DIR, high ? 0 : 1]);
  if (sp.scp && isScp(sp)) sp.scp.rh.push([Math.floor(t) + SCP_DIR, high ? 0 : 1]);
  if (WAVE.has(m)) { this.waveRun(pin, !!high, t); return; }
  if (INMODE.has(m)) { if (high) this.imStart(pin, t); else { this.imAdvance(sp, t); this.imStop(pin); } return; }
  if (isSmps(sp)) { if (sp.sm) this.smRun(sp, t + 1 - this.padProp()); this.setFlag(sp, 0, t); this.smStart(pin, t); return; }
  // (v252-pre2, RossH's Catalina SD2 driver: DIR reaches the pin USB_CFG.DIR clocks after the instruction, behind a command
  // (USB_CFG.CMD), as for USB - at 0 a WYPIN in the reset just before DIRH landed after the reset and its word was lost)
  if (isSyncSer(sp)) { if (!sp.ss) this.ssStart(pin, t); else sp.ss.rh.push([Math.floor(t) + USB_CFG.DIR, high ? 0 : 1]); if (!high) this.setFlag(sp, 0, t); return; }
  if (!high) {
    this.setFlag(sp, 0, t);
    if (m === 0x1E) { this.waveKeep(sp, t); sp.frames = []; sp.busyUntil = 0; sp.loadAt = 0; sp.txl = null; }
    if (m === 0x1F) { sp.rxq = []; sp.rxLast = 0; }
  }   // (async TX leaving reset: IN stays low until a word loads; bench63 on silicon, pin_ser's signal)
};
P2.prototype.smartSetup = function (pin, t = this.now) {
  const sp = this.smart[pin], m = (sp.mode >>> 1) & 31;
  if (m && !isUsbMode(sp)) sp.usbNco = undefined;
  if (isUsbMode(sp) || this.usbIn(pin)) { this.usbSetup(pin, t); if (this.usbIn(pin)) { sp.wv = null; sp.im = null; this.recordPins(); return; } }
  sp.out = undefined;
  if (m === 0x1E) { sp.out = 1; if (this.inReset(pin)) this.setFlag(sp, 0, t); sp.busyUntil = 0; sp.frames = []; sp.txl = null; sp.uart = { st: -1, bits: 0, n: 0 }; }   // async TX idles high (IN: only a load raises it)
  if (m === 0x1F) { sp.rxq = []; sp.rxLast = 0; }                                     // async RX: bytes from the host
  // ... unless its A input is not the host's line - another pin, this pin's OUT, a jumpered pin: then it receives what
  // that pin's waveform holds, by pin_ser.sv itself (rbNew: the Smart pin window's port, stepped clock by clock)
  // (v155: and a pin with a serial line on it - lineSend, the terminal's keystrokes as a waveform - the same way)
  // (v255-pre4; RossH, 17 Dec 2026: "P_ASYNC_RX does not receive bytes driven by an add-on" - a UART add-on's bytes on the pin were a waveform this
  // receiver never looked at: it took the host's bytes only) ...and a pin a device or an add-on is on (devPins): what that puts on the pin is received
  // the same way. The host's bytes do not come to such a pin's receiver (serialIn's queue is not read while the port runs it) - the device has the line.
  // (v255-pre8) WHICH IT IS, IS ASKED OF THE ONE LIST OF WHO HAS A PIN (pinHeld, by heldLevel): it was four conditions written out here - a jumper,
  // a serial line, a device - and a source of another kind (a square wave put on the pin as an analog source) was not among them: never received.
  sp.rb = m === 0x1F && (((sp.mode >>> 28) & 7) !== 0 || this.pinHeld(pin)) ? this.rbNew(pin, t) : null;
  // A WRPIN to ANOTHER smart mode while DIR is high: nothing is reset (only DIR resets, pin.sv), so the new mode
  // works on with the registers the old one left, each family reading them its own way - bench99 "mode-change": a
  // running PWM pin made a rise counter read $4 after three pulses, IN low. No model of the simulator's own can
  // know that; the pin.sv port can: the pin is replayed by it (as a Smart pin window does, exact while the run's
  // logs reach back to clock 0) and IN / RDPIN come from the replay, until DIR falls. The counter / timer modes
  // since v119; since v130 the waveform outputs too (pulse, transition, NCO, PWM), and with them the pin's level:
  // the replay's out_f (w.oh) is what the pin puts out, in place of the simulator's own waveform (sp.wv stays
  // null) - bench112 chg: a sawtooth PWM made a transition pin stays HIGH, an NCO made a PWM goes high for good,
  // a sawtooth made a triangle runs on from the frame counter it had. Since v136 every mode change so made, into the
  // SMPS and async TX modes too, and the pin's level from the replay whatever the new mode (pin.sv's pad_po: out_f
  // while the mode drives, the cog's OUT when it doesn't) - bench114: a sawtooth made a rise counter or an SMPS pin
  // stays high for its first sample, a sawtooth made an async TX pin reads RDPIN $64_0003.
  { const om = sp.modeWas; sp.modeWas = undefined;
    if (om !== undefined && ((om >>> 1) & 31) && ((om >>> 1) & 31) !== m && (INMODE.has(m) || WAVE.has(m) || m === 0x0A || m === 0x1E) && !sp.rb && !this.inReset(pin) && !isUsbMode(sp) && !this.usbIn(pin)) {
      if (sp.wv) this.waveKeep(sp, t);                // (the old waveform's edges up to here go into the pin log first)
      const keep = sp.mode; sp.mode = om; const w = this.rtlNew(pin); sp.mode = keep;
      w.onStep = rbStep; w.ih = [w.from, 0]; w.rh = [w.from, 0]; w.lastIn = 0; w.lastR = 0; w.carry = true; sp.rb = w;
      { const v = rbPo(w.s); w.oh = [w.from, v]; w.lastOut = v; this.waveAt[pin] = Math.max(this.waveAt[pin], Math.floor(t)); }
    } }
  if (isScp(sp)) { this.setFlag(sp, 0, t); this.scpStart(pin, t); } else sp.scp = null;
  // (a WRPIN that keeps the SINC mode, changing only the pad (an ADC's gain or reference, say), doesn't restart it:
  // only DIR resets a smart pin, pin.sv; bench57 switched GIO -> VIO under a running raw-bitstream pin)
  if (isSnc(sp) && sp.snc && sp.snc.ext === (m === 0x19)) { sp.snc.A = this.inSrc(pin, 0); sp.snc.B = this.inSrc(pin, 1); }
  else if (isSnc(sp)) { this.setFlag(sp, 0, t); this.sncStart(pin, t); } else if (sp.snc) { sp.sncKeep = sp.snc; sp.snc = null; }
  if (isSmps(sp) && !(sp.rb && sp.rb.oh)) { sp.out = undefined; this.setFlag(sp, 0, t); this.smStart(pin, t); } else sp.sm = null;
  if (isSyncSer(sp)) { sp.out = undefined; this.setFlag(sp, 0, t); if (sp.ss) this.ssRun(sp, t); this.ssStart(pin, t); } else { if (sp.ss) { this.ssRun(sp, t); sp.ssKeep = sp.ss; } sp.ss = null; }
  if (sp.wv) this.waveCatch(pin, t);
  // (a WRPIN of the mode the pin is running in - another pad setting, another input selector - leaves it running:
  // only DIR resets a smart pin, pin.sv; bench93 wrpin-run: the PWM frame and the count carried on. Restarted until v111)
  if (WAVE.has(m) && sp.rb && sp.rb.oh) sp.wv = null;   // (run by the pin.sv port from the registers the mode before left: above)
  else if (WAVE.has(m)) { if (!(sp.wv && sp.wv.m === m && sp.wv.run && !this.inReset(pin))) this.waveStart(pin, t, true); } else sp.wv = null;
  // (the meter family keeps WYPIN's three option bits in the shared state register, not in Y: they stay over DIR and
  // a mode switched off, and any other family's mode clears them - pin_mtr.sv sd[4:2]; bench93 stale-y)
  if (m && !INMODE.has(m)) sp.tmc = 0;
  if (INMODE.has(m) && !this.inReset(pin) && sp.im && sp.im.run && sp.im.m === m) { this.imAdvance(sp, t); sp.im.A = this.inSrc(pin, 0); sp.im.B = this.inSrc(pin, 1); if (m === 0x0F) sp.im.A.d = sp.im.B.d = IM_CFG.HD || 0; }
  else if (INMODE.has(m)) { if (!this.inReset(pin)) this.imStart(pin, t); else { sp.im = null; sp.z = (m >= 0x10 && m <= 0x12) ? 1 : 0; } } else sp.im = null;
  this.recordPins();
};
P2.prototype.smartWriteX = function (pin, v) {
  const sp = this.smart[pin];
  if (this.usbIn(pin)) { sp.x = v >>> 0; this.usbCmd(pin, this.now, 'wx', v); return; }
  if (isRepo(sp)) { if (this.inReset(pin)) return; sp.x = v >>> 0; sp.z = sp.x; this.setFlag(sp, 1, this.now); return; }   // long repository: ignored in reset
  // (pin.sv: every WXPIN / WYPIN lowers IN, as RDPIN / AKPIN do - bench86 on silicon; SMPS, SINC and the counters' WYPIN left it up until v110)
  if (sp.sm) { sp.x = v >>> 0; this.clearFlag(sp, this.now); this.smCmd(sp, this.now, 'wx', v); return; }
  if (sp.snc) { sp.x = v >>> 0; this.clearFlag(sp, this.now); this.sncCmd(sp, this.now, 'wx', v); return; }
  if (sp.scp) { sp.x = v >>> 0; this.scpRun(sp, this.now); sp.scp.q.push({ t: Math.floor(this.now) + 1, v: v >>> 0 }); return; }
  if (sp.ss) { sp.x = v >>> 0; this.ssRun(sp, this.now); this.ssCmd(pin, this.now, 'wx', v); return; }
  // (async transmit, a word on its way: the bit under way keeps its length, the bits after it take the new one -
  // bench99 wx-async, 100 -> 40 clocks a bit mid-word. The word kept its rate until v113)
  if (((sp.mode >>> 1) & 31) === 0x1E && sp.frames && sp.frames.length && !this.inReset(pin)) {
    const fr = sp.frames[sp.frames.length - 1], t = this.now, pn = (v >>> 26) ? (v >>> 16) : Math.max(1, (v >>> 10) / 64);
    if (!fr.ch && t >= fr.start && t < fr.start + (fr.n + 2) * fr.period && pn !== fr.period) {
      const k = Math.floor((t - fr.start) / fr.period), tc = fr.start + (k + 1) * fr.period, d = (fr.n + 1 - k) * (pn - fr.period);
      fr.ch = { tc, k0: k + 1, p: pn };
      if ((sp.busyUntil || 0) > t) sp.busyUntil += d;
      if ((sp.loadAt || 0) > t) sp.loadAt += d;
    }
  }
  sp.x = v >>> 0; this.clearFlag(sp, this.now);
  if (this.isWave(sp)) { this.waveWriteX(pin, this.now); this.recordPins(true); }
};
// one bit leaving an async TX pin, decoded by the host's 8-N-1 receiver (the debugger's 18-bit frames
// %HHHHHHHH_01_LLLLLLLL are two bytes to it)
P2.prototype.uartBit = function (pin, sp, b, t) {
  const u = sp.uart;
  if (u.st < 0) { if (!b) { u.st = 0; u.v = 0; } return; }           // waiting for a start bit
  if (u.st < 8) { u.v |= b << u.st; u.st++; return; }
  if (b && this.onSerial) this.onSerial(pin, u.v, t);                 // stop bit good: a byte
  u.st = -1;
};
P2.prototype.smartWriteY = function (pin, v, c) {
  const sp = this.smart[pin]; sp.y = v >>> 0;
  if (INMODE.has((sp.mode >>> 1) & 31)) { if (sp.im && sp.im.run) this.imAdvance(sp, c.t); sp.tmc = v & 7; }
  if (this.usbIn(pin)) { this.usbCmd(pin, c.t, 'wy', v); return; }
  if (sp.dd) { const y0 = yhPush(sp.dd.yh, c.t + this.pinLag(), v & 0xFFFF); if (y0 >= 0) sp.dd.y0 = y0; sp.dd.n++; this.clearFlag(sp, c.t);
    // (v224-pre6) the random-dither mode's level moves when this Y is LATCHED - the first period start at or after the
    // write. That clock is noted, so the DAC log gets the change WHEN it happens: the log's clock-by-clock look at such a
    // pin covers only the last DAC_DYN_N clocks before each flush, and a latch outside it was logged at the next pin
    // event instead - a whole write late in a private run (flushed every 2,000,000 clocks). The chip was right; the
    // trace, Listen and the sound check saw it late (Chip, 28 Nov 2026: "That doesn't happen on the silicon.")
    if (((sp.mode >>> 1) & 31) === 2) { const d = sp.dd, w = c.t + this.pinLag(), per = (sp.x & 0xFFFF) || 65536, ps = w <= d.t0 ? d.t0 : d.t0 + Math.ceil((w - d.t0) / per) * per;
      const L = d.pend || (d.pend = []); if (L[L.length - 1] !== ps) { L.push(ps); if (L.length > 4096) L.shift(); } this.dacPend = true; }
  }
  const m = (sp.mode >>> 1) & 31;
  if (WAVE.has(m)) { this.waveWriteY(pin, c.t); if (P2.WAVE_WY_ACK) this.clearFlag(sp, c.t); this.recordPins(true); return; }   // (pin.sv: any command acks IN)
  if (sp.sm) { this.clearFlag(sp, c.t); this.smCmd(sp, c.t, 'wy', v); return; }
  if (sp.snc) { this.clearFlag(sp, c.t); this.sncCmd(sp, c.t, 'wy', v); return; }
  if (sp.ss) { this.ssRun(sp, c.t); this.ssCmd(pin, c.t, 'wy', v); this.setFlag(sp, 0, c.t + USB_CFG.CMD + 1 + USB_CFG.IN); return; }
  if (m === 0x1E) {                                     // async serial TX: X = bit period, X[4:0] = data bits - 1
    if (this.inReset(pin)) return;                      // held in reset: nothing is sent
    const bits = (sp.x & 31) + 1;
    const period = (sp.x >>> 26) ? (sp.x >>> 16) : Math.max(1, (sp.x >>> 10) / 64);
    // WYPIN fills the buffer (IN drops); when the shifter is free the word moves in and IN rises again. In
    // pin_ser.sv that load also starts the start bit (pos=3) and the busy flag (RDPIN C), which lasts exactly
    // start + data + stop bit periods; a word buffered meanwhile moves in as that stop bit ends (no gap).
    // IN falls 2 clocks after WYPIN and rises 6 later; on the pin (as another pin reads it) the start bit shows
    // 5 clocks after IN rises, the output and pad path. Busy counts from the load, not the pin: silicon's DEBUG
    // pacing (bench2's B6 NCO values, 20 and 200 MHz) showed each byte 5 clocks too slow when it counted from the pin.
    const fall = c.t + 2;
    // One word of buffer: a WYPIN while a word is still waiting for the shifter replaces it (bench86 on silicon:
    // three WYPINs in a row send the first and the third). The waiting word reaches the host's decoder only once
    // it has loaded (txCommit: the next WYPIN, or the end of the run slice)
    const pd = sp.txPend;
    if (pd && pd.load > fall) {
      pd.v = v >>> 0; const fr = sp.frames && sp.frames[sp.frames.length - 1], tw = sp.txl && sp.txl[sp.txl.length - 1];
      if (fr) fr.v = v >>> 0; if (tw) tw.v = v >>> 0;
      this.setFlag(sp, 0, fall); if ((sp.loadAt || 0) > fall) this.setFlag(sp, 1, sp.loadAt);
      return;
    }
    if (pd) this.txCommit(pin, sp);
    const busy = (sp.busyUntil || 0) > fall, load = busy ? sp.busyUntil : fall + 6, start = load + 5;
    // (the load as the cog sees it - IN rising, the shifter holding Y, busy ending - is TX_BUSY_LAG (-3) clocks from
    // load: bench63's sweeps, IN high 5 clocks after an idle WYPIN; pin_ser raises signal the clock after the load)
    const seen = load + P2.TX_BUSY_LAG;
    this.setFlag(sp, 0, fall); this.setFlag(sp, 1, seen); sp.loadAt = seen;
    const tl = sp.txl || (sp.txl = []); tl.push({ load, period, n: bits, v: v >>> 0 }); if (tl.length > 4) tl.shift();
    sp.busyUntil = load + Math.round(period * (bits + 2));
    (sp.frames || (sp.frames = [])).push({ start, period, n: bits, v: v >>> 0 });
    if (sp.frames.length > 32) {                   // drop the old frames, but keep any the pin trace hasn't logged yet
      const f = this.waveFlushed ?? Infinity, fr = sp.frames; let k = 0;
      while (k < fr.length - 16 && (fr[k].start + (fr[k].n + 2) * fr[k].period <= f || fr.length - k > 4096)) k++;
      if (k) fr.splice(0, k);
    }
    if (!sp.uart) sp.uart = { st: -1 };
    sp.txPend = { load, start, n: bits, v: v >>> 0 };
    if (busy) this.txPendPins.add(pin); else this.txCommit(pin, sp);   // (waiting behind a word being sent: it may yet be replaced)
  } else this.clearFlag(sp, c.t);                        // (the counters and timers too: their ack, v110)
};
// a transmit word that has loaded (or cannot be replaced any more) goes to the host's decoder: start, data, stop
P2.prototype.txCommit = function (pin, sp) {
  const pd = sp.txPend; if (!pd) return; sp.txPend = null; this.txPendPins.delete(pin);
  this.uartBit(pin, sp, 0, pd.start);
  for (let i = 0; i < pd.n; i++) this.uartBit(pin, sp, (pd.v >>> i) & 1, pd.start);
  this.uartBit(pin, sp, 1, pd.start);
};
P2.prototype.txCommitDue = function () { for (const pin of [...this.txPendPins]) { const sp = this.smart[pin]; if (!sp.txPend || sp.txPend.load <= this.now) this.txCommit(pin, sp); } };
// RDPIN/RQPIN on an async TX pin: C = busy sending
// The frame ends at busyUntil (a word buffered meanwhile loads then), but C clears TX_BUSY_LAG clocks from it: the
// cog sees busy end 3 clocks before the frame's last bit time runs out (bench26 on silicon: RDPIN WC polled clock by
// clock after WYPIN, bit periods 10, 13, 40 and 100, at 20 and 200 MHz: all 3 clocks earlier than busyUntil)
P2.TX_BUSY_LAG = envN('P2_TX_BUSY_LAG', -3); P2.ACK_LAG = envN('P2_ACK_LAG', 4);   /* (4 since v118: see SNC_DIR - a TESTP right after the command still reads 1 and one NOP later 0, bench89, with 3 or 4; bench57 needs the 4) */
P2.prototype.smartBusy = function (pin, c) { const sp = this.smart[pin]; return ((sp.mode >>> 1) & 31) === 0x1E && (sp.busyUntil || 0) + P2.TX_BUSY_LAG > c.t; };

// async serial receive (%11111): bytes the host sends arrive one frame-time apart (start + data + stop bits at
// the pin's X bit period). IN rises as each one lands; RDPIN takes the oldest one waiting, data in Z[31:24].
// Unlike silicon, a byte that lands before the last one is read waits instead of overwriting it.
P2.prototype.serialIn = function (pin, bytes) {
  const sp = this.smart[pin & 63];
  // (v155: a pin with a serial line on it - the terminal has typed into it - takes everything as that waveform, at the
  // pin's own bit period: its receiver is run by pin.sv from the line, and the byte queue below is not read)
  { const s = this.sources && this.sources[pin & 63];
    if (s && s.kind === 'line') { const per = (sp.x >>> 26) ? (sp.x >>> 16) : Math.max(1, (sp.x >>> 10) / 64); this.lineSend(pin, bytes, per > 0 ? this.freq / per : 2e6); return true; } }
  if (((sp.mode >>> 1) & 31) !== 0x1F) return false;
  if (this.inReset(pin & 63)) return false;
  const bits = (sp.x & 31) + 1, period = (sp.x >>> 26) ? (sp.x >>> 16) : Math.max(1, (sp.x >>> 10) / 64);
  let t = Math.max(this.now, sp.rxLast || 0);
  // each word is sampled mid-bit, so it lands about N+1.5 bit periods after its start edge; frames are N+2 long
  for (const b of bytes) { const land = t + Math.round(period * (bits + 1.5)); t += Math.round(period * (bits + 2)); sp.rxq.push({ t: land, b: b & ((2 ** bits) - 1) }); this.setFlag(sp, 1, land); }
  sp.rxLast = t;
  return true;
};
P2.prototype.rxWord = function (sp, b) { const bits = (sp.x & 31) + 1; return bits >= 32 ? b >>> 0 : (b * 2 ** (32 - bits)) >>> 0; };
// RQPIN: the word that has landed (without acknowledging it)
P2.prototype.rxPeek = function (sp, t) { const q = sp.rxq; if (q && q.length && q[0].t <= t) sp.z = this.rxWord(sp, q[0].b); };
P2.prototype.rxTake = function (sp, t) {
  const q = sp.rxq;
  if (q.length && q[0].t <= t) { const { b } = q.shift(); sp.z = this.rxWord(sp, b); }
  this.setFlag(sp, 0, t);
  if (q.length && q[0].t <= t) this.setFlag(sp, 1, t + 1);       // another one already waiting
};
// IN flag history, so a capture can look back at what IN was at an earlier clock
P2.prototype.setFlag = function (sp, v, t) {
  sp.flag = v;
  const h = sp.fh || (sp.fh = []);
  let i = h.length;
  while (i >= 2 && h[i - 2] > t) i -= 2;                    // keep it in time order
  h.splice(i, 0, t, v);
  if (h.length > 512) h.splice(0, 256);
};
// clearing IN on an async-TX pin: with its buffer empty it raises IN again two clocks later
P2.prototype.clearFlag = function (sp, t) {
  if (sp.pin !== undefined && this.usbIn(sp.pin)) { this.usbCmd(sp.pin, t, 'ack', 0); return; }
  if (sp.sm) this.smRun(sp, t - SM_IN + 1);
  if (sp.snc) this.sncRun(sp, t);
  if (sp.scp) this.scpRun(sp, t);
  // (long repository: the ack lands WAVE_ACK clocks on; bench63: a TESTP 2 clocks after the RDPIN still sees IN high)
  // (the ack reaches IN P2.ACK_LAG clocks on in every mode: a TESTP right after an RDPIN still reads 1, one NOP later 0 -
  // bench89 ack-late: count, SINC, SMPS, async; only the repository had it until v111)
  this.setFlag(sp, 0, t + P2.ACK_LAG);
  if (sp.im && this.isInMode(sp)) { this.imAdvance(sp, t - IM_CFG.INL); sp.im.ackP = sp.im.ack; sp.im.ack = t + WAVE_ACK; }
  if (sp.wv && this.isWave(sp)) { const wv = sp.wv, ah = wv.ah || (wv.ah = [-Infinity, wv.ack]); wv.ack = t + WAVE_ACK; ah.push(t, wv.ack); if (ah.length > 64) ah.splice(0, 32); }
  if (sp.dd) { const d = sp.dd, ah = d.ah || (d.ah = []); d.ack = Math.floor(t) + P2.DD_ACK; ah.push(d.ack); if (ah.length > 64) ah.splice(0, 32); }   // (a smart DAC mode: ddFlag)
  // async TX: IN (pin_ser's signal) rises only as a buffered word loads into the shifter; an ack doesn't raise it again
  // (bench63 on silicon: after an AKPIN / RDPIN, idle or mid-byte, IN stays low until the next WYPIN's word loads)
  if (((sp.mode >>> 1) & 31) === 0x1E && (sp.loadAt || 0) > t) this.setFlag(sp, 1, sp.loadAt);
};
// async TX: RDPIN / RQPIN read pin_ser's shifter zq. A load puts Y in it, then each bit period from the first data bit
// on shifts in the pin's own level from the top ({a[0], zq[31:1]}): the data bits, then the stop bit (bits + 1 shifts;
// a word buffered meanwhile loads over the last one). bench63: $A5 sent -> $D280_0000, mid byte $5000_000A.
P2.TX_Z_LAG = -3;
P2.prototype.txZ = function (sp, t) {
  const tl = sp.txl; let f = null;
  if (tl) for (let i = tl.length - 1; i >= 0; i--) if (tl[i].load + P2.TX_Z_LAG <= t) { f = tl[i]; break; }
  if (!f) return 0;
  const n = f.n, k = Math.max(0, Math.min(n + 1, Math.floor((t - P2.TX_Z_LAG - f.load) / f.period) - 1));
  let z = k >= 32 ? 0 : f.v >>> k;
  for (let j = 1; j <= k; j++) { const b = j <= n ? (f.v >>> (j - 1)) & 1 : 1, pos = 32 - k + j - 1; if (pos >= 0 && pos < 32) z |= b << pos; }
  return z >>> 0;
};
P2.prototype.flagAt = function (sp, t) {
  if (sp.rb) return this.rbAt(sp.rb, t + P2.RB_IN, 0);
  if (sp.pin !== undefined && this.usbIn(sp.pin)) this.usbRun(t - USB_CFG.IN);
  if (sp.ss) this.ssRun(sp, t - USB_CFG.IN);
  if (sp.sm) this.smRun(sp, t - SM_IN + 1);
  if (sp.snc) this.sncRun(sp, t);
  if (sp.scp) this.scpRun(sp, t);
  if (this.isInMode(sp)) {
    const im = sp.im; if (!im || !im.run) return 0;
    this.imAdvance(sp, t - IM_CFG.INL);
    // (an ack is in force from its own clock on: before it IN is as the ack before left it - bench89 ack-late)
    const ak = t >= im.ack ? im.ack : im.ackP;
    // (the timeout form with X = 0: Y is reloaded with 0 every clock, so every clock is a timeout - pin_mtr.sv
    // tmh_done = yz - and IN is back up right behind any acknowledge. bench112 tmo / tmo-ack; IN stayed low until v130)
    if (im.m === 0x12 && (sp.tmc & 4) && !(sp.x >>> 0)) return t > im.ws + IM_CFG.INL ? 1 : 0;
    return im.lastEv + IM_CFG.INL <= t && im.lastEv + IM_CFG.INL > ak ? 1 : 0;
  }
  if (sp.wv && this.isWave(sp)) {
    const wv = sp.wv, L = typeof WAVE_IN_LAG[wv.m] === 'function' ? WAVE_IN_LAG[wv.m](wv) : WAVE_IN_LAG[wv.m] || 0;
    // (the ack in force at t: a capture looking back before the last ack's instruction sees IN as it was then)
    let ack = wv.ack; const ah = wv.ah;
    if (ah) for (let i = ah.length - 2; i >= 0; i -= 2) { ack = ah[i + 1]; if (ah[i] + P2.WAVE_ACK_SEE <= t) break; }
    return wv.run && this.waveEvent(sp, ack - L) + L <= t ? 1 : 0;
  }
  if (sp.dd) return this.ddFlag(sp, t);
  const h = sp.fh;
  if (!h) return sp.flag;
  for (let i = h.length - 2; i >= 0; i -= 2) if (h[i] <= t) return h[i + 1];
  return 0;
};
// The smart DAC modes (%00001 .. %00011 on a DAC pad; pin_mod.sv): the sample period X[15:0] runs from DIR high, and at
// each period's end IN rises and the count of the clocks A was high in it goes to RDPIN (the pin's ADC, or whatever
// A is). Until v102 the simulator had the level only (padDacAt): IN never rose and RDPIN read 0, while the Smart pin
// window's replay showed both - found by bench/smart-pin-modes.spin2. Fitted against that replay (PinRtl), every
// INA sample and RDPIN of loops in the three modes with X = 5 .. 100, with and without WYPINs between (1800 of 1800
// each; a scratch sweep, the unique fit): as the cog sees it IN rises DD_IN clocks from sp.dd.t0's period ends (the
// level's periods, in pin time: 2 clocks after the DIRH + n X), an ack (RDPIN, AKPIN, WXPIN, WYPIN) lowers it from
// the instruction's clock + DD_ACK unless a period ends after it, and RDPIN reads A over the period's clocks DD_A on,
// the period being the last one ended by its clock - RTL_RD + DD_RD. Not benched on silicon yet.
P2.DD_IN = envN('P2_DD_IN', 5); P2.DD_RB = envN('P2_DD_RB', 2); P2.DD_ACK = envN('P2_DD_ACK', 3); P2.DD_A = envN('P2_DD_A', 2); P2.DD_RD = envN('P2_DD_RD', -1);
P2.prototype.ddFlag = function (sp, t) {
  const d = sp.dd, per = (sp.x & 0xFFFF) || 65536, b0 = d.tq + P2.DD_IN;
  if (t < b0 + per) return 0;                                  // (the first period has not ended)
  const b = b0 + Math.floor((t - b0) / per) * per;             // the last period end at or before t
  let ack = -Infinity; const ah = d.ah;                        // the last ack in force by t
  if (ah) for (let i = ah.length - 1; i >= 0; i--) if (ah[i] <= t) { ack = ah[i]; break; }
  return b > ack ? 1 : 0;
};
// what RDPIN reads at instruction clock t: the last whole period's count of A highs
P2.prototype.ddResult = function (sp, t) {
  const d = sp.dd, per = (sp.x & 0xFFFF) || 65536, b0 = d.tq + P2.DD_RB, tr = t - P2.RTL_RD + P2.DD_RD;
  if (tr < b0 + per) return sp.z >>> 0;
  const b = b0 + Math.floor((tr - b0) / per) * per;
  if (d.zb !== b) { const src = this.inSrc(sp.pin, 0); let n = 0; for (let u = b - per + P2.DD_A; u < b + P2.DD_A; u++) n += this.inLevel(src, u); d.zb = b; d.zv = n; }
  return d.zv;
};
// the level an async-TX smart pin drives at clock t
P2.prototype.txLevel = function (sp, t) {
  const f = sp.frames;
  if (f) for (let i = f.length - 1; i >= 0; i--) {
    const fr = f[i];
    if (t < fr.start) continue;
    const k = fr.ch && t >= fr.ch.tc ? fr.ch.k0 + Math.floor((t - fr.ch.tc) / fr.ch.p) : Math.floor((t - fr.start) / fr.period);   // (ch: a WXPIN came mid-word)
    if (k > fr.n + 1) break;
    return k === 0 ? 0 : k <= fr.n ? (fr.v >>> (k - 1)) & 1 : 1;
  }
  return 1;
};
// What IN shows for a pin at clock t: in a Schmitt / comparator / level / feedback mode its pad's receiver (padIn);
// in plain logic mode the pin's level (levelRaw), a clock later when clocked (C = M[8]) and inverted by I (M[7])
P2.prototype.levelAt = function (pin, t) {
  const m = this.smart[pin].mode >>> 0;
  // (v255-pre4: ...but a pad that is one for its drive's resistor only - plain logic in - with a device or an add-on driving the pin reads that: levelRaw)
  if (this.circ && this.circ.padOf[pin] >= 0 && !((m >>> 19) & 2) && !(!((m >>> 15) & 0x3F) && this.devPins && this.devPins[pin] && this.devPin(pin, t) >= 0)) return this.padIn(this.circ, this.circ.padOf[pin], t);   // (a pad on the solver)
  if (!((m >>> 15) & 0x3F) || ((m >>> 19) & 3) === 2) return this.levelRaw(pin, t);   // (plain, or ADC / DAC)
  // (a clocked pad, P_SYNC_IO: its registers take the analog round trip's place, so the clock a fast system clock
  // adds to a pin is not there - bench93 sync-io: 2 clocks more than unclocked at 20 MHz, 1 more at 200 MHz)
  if (!((m >>> 20) & 1) && !((m >>> 17) & 7)) return this.levelRaw(pin, t - ((m >>> 16) & 1 ? 1 - P2.SYNC_PAD * this.padProp() : 0)) ^ ((m >>> 15) & 1);
  const c = this.circ, j = c ? c.padOf[pin] : -1;
  return j >= 0 ? this.padIn(c, j, t) : this.levelRaw(pin, t);
};
// a pin's level at clock t (from the pin log, or the smart pin's own output)
P2.prototype.levelRaw = function (pin, t) {
  this.xFlush(t);
  if ((((this.smart[pin].mode >>> 0) >>> 18) & 7) === 5) return this.dacAdcBit(pin, t);   // DAC mode: 0, or its ADC's bitstream when OUT enables it
  if ((((this.smart[pin].mode >>> 0) >>> 18) & 7) === 4) return this.adcBit(pin, t);   // ADC mode: the modulator's bitstream
  if (this.usbTouches(pin)) { this.usbRun(t - USB_CFG.RD + 1); return this.usbNet(pin, t - USB_CFG.RD); }
  const sp = this.smart[pin], oi = padOI(sp.mode);
  if (sp.mode && ((sp.mode >>> 1) & 31) === 0x1E) return this.txLevel(sp, t) ^ oi;
  if (sp.ss && !sp.ss.rx && ((sp.mode >>> 6) & 1)) return this.ssLevel(sp, t) ^ oi;
  if (sp.sm && ((sp.mode >>> 6) & 1)) return this.smLevel(sp, t + 1 - this.padProp()) ^ oi;
  return this.heldLevel(pin, t, this.drivenLevel(pin, t));
};
// ── WHO HAS THE PIN (v255-pre8; Chip, 17-18 Dec 2026: "that pin-level chain work" - "Do the first two on the list") ─────────────
// ONE FUNCTION FOR WHAT A PLAIN PIN READS, EACH DRIVER ASKED IN A STATED ORDER OF STRENGTH. `own` is what the P2 itself drives there
// (drivenLevel: OUT with DIR, a smart pin's output; null: it does not drive). The first that answers has the pin:
//   1. the P2's own HARD drive on a breadboard pin (bbFast: fast / 1k5 against whatever the node is) ............... own
//   2. a device or an add-on on the chip pin that drives it now (devPin >= 0) - ahead of the circuit, which does
//      not know it: a pad whose mode has a resistor in it (P_HIGH_15K) read its own pull for ever (pre4) ........... the device's level
//   3. the breadboard node the pin is on (the solver's volts against the pin's threshold) ......................... the node
//   4. the P2's own drive (off the breadboard) .................................................................... own
//   5. a device or an add-on on a pin that is not on the breadboard (a PSRAM, the flash: v149) .................... the device's level
//   6. the pin it is jumpered to (wireOf): that pin's DAC through its RC, or its driven level, the wire's delay on . the other pin
//   7. a source put on the pin (an analog source against the threshold; a serial line) ........................... the source
//   8. nothing: what the pin is left at from outside (ext: a pull, the level last set) ............................ ext
// Before these come the pins that are not plain (levelRaw's head: a DAC / ADC pin's own bitstream, a USB pair, a smart pin's own
// transmit) and after them levelAt's pad (its receiver's kind, clocking, inversion). pinHeld(pin) is THE SAME LIST AS A QUESTION -
// "is anything but the host's serial line on this pin?" - for whoever must choose by it (the async receiver: smartSetup).
P2.prototype.heldLevel = function (pin, t, own) {
  // (v255-pre4) A DEVICE OR AN ADD-ON THAT DRIVES THE PIN HAS IT, where the P2 does not drive it hard itself: a pin whose pad mode has a resistor in it
  // (P_HIGH_15K - what a serial object gives its receive pin) is on the solver, and the solver does not know the add-on on the chip pin: the pin read
  // its pull, never the add-on's levels (a UART add-on into  P_ASYNC_RX | P_HIGH_15K  was received by nobody).
  if (this.circ && this.circ.pinNode[pin] !== -3 && this.devPins && this.devPins[pin] && !(own !== null && this.bbFast(pin, own))) { const v = this.devPin(pin, t); if (v >= 0) return v; }
  if (this.circ && this.circ.pinNode[pin] !== -3 && !(own !== null && this.bbFast(pin, own))) return this.circV(pin, t) > this.pinVt(pin) ? 1 : 0;   // (on the breadboard: its node's voltage)
  if (own !== null) return own;
  if (this.devPins && this.devPins[pin]) { const v = this.devPin(pin, t); if (v >= 0) return v; }   // (a PSRAM / the flash driving it: v149)
  const y = this.wireOf && this.wireOf.get(pin);
  if (y !== undefined) {
    const my = this.smart[y].mode >>> 0, dac = ((my >>> 18) & 7) === 5;
    if (dac && this.dacRc && this.dacRc[y] && !(this.pinCfg || this.buildPinCfg()).dacDynM[y]) {           // (a DAC's step through its output resistance into the pair's capacitance: bench60)
      const tq = t - this.wireExtra() - DAC_NS * 1e-9 * this.freq, v = this.dacNodeV(y, tq);
      if (v === v && this.drivenLevel(y, Math.floor(tq)) !== null) return v + this.dacXtalk(y, tq) > this.pinVt(pin) ? 1 : 0;
    }
    if (dac && (this.pinCfg || this.buildPinCfg()).dacDynM[y]) {        // (a DAC moving on its own: its levels clock by clock through the same RC, bench64)
      const tq = t - this.wireExtra() - DAC_DYN_CLK, d = this.drivenLevel(y, Math.floor(tq));
      if (d !== null) { const v = this.dacDynNodeV(y, tq); if (v === v) return v + this.dacXtalk(y, tq) > this.pinVt(pin) ? 1 : 0; }
    }
    const v = this.drivenLevel(y, t - this.wireExtra(), this.pinVt(pin)); if (v !== null) return v;
  }
  if (this.sources && this.sources[pin]) return this.srcValue(this.sources[pin], pin, t) > this.pinVt(pin) ? 1 : 0;   // (an analog source on it: against the threshold)
  return (this.ext[pin >> 5] >>> (pin & 31)) & 1;
};
// 2 / 5, 6 and 7 of heldLevel's list: something from outside the chip is on this pin - a device or an add-on (not on P62 / P63: the host's
// line is theirs), a jumper, a source of any kind. NOT YET 3, a breadboard node: a pin whose pad has a resistor in its mode has a node of
// its own in the solver, which cannot be told here from a node the person's parts are on - so a receiver on a breadboard node alone
// still takes the host's bytes only (to do: the circuit should say which pins the person's parts reach).
P2.prototype.pinHeld = function (pin) {
  return !!((this.devPins && this.devPins[pin] && pin < 62) || (this.wireOf && this.wireOf.has(pin)) || (this.sources && this.sources[pin]));
};
// the level a pin drives at clock t, or null when it isn't driving
// (a smart pin's own output goes through the pad's output inverter, O = M[6], in the logic modes; the pin log has it
// already; a clocked pad, C = M[8], shows it a clock later)
const padOI = m => m && !(((m >>> 0) >>> 20) & 1) ? (m >>> 14) & 1 : 0;
// ── the OTHER output (pin.sv pin_out_adj / out_loc, CORE.sv out_adj): with TT = %1x (except a DAC-mode pin with the
// smart pin off and TT = %10, which BIT_DACs OUT) a pin outputs OTHER instead of OUT, unless a smart mode drives it
// (md_drive: %00100..%01010, USB, sync / async transmit). An odd pin's OTHER is NOT its even neighbour's out_loc (that
// pin's OUT as the hub ORs it from the cogs that have its DIR high, its smart output or OTHER, before the pad's O
// inversion); an even pin's is its noise
// bit, x[pin] of the hub's generator (rndPin), a new one every clock. In DAC mode (TT = %11, smart pin off) OTHER
// picks the BIT_DAC level; the noise is taken as its mean there (a DAC's own RC and the ADC average it).
const smDrive = m => { const s = (m >>> 1) & 31; return (s >= 4 && s <= 10) || s === 27 || s === 28 || s === 30; };
const othOn = m => { m >>>= 0; const tt = (m >>> 6) & 3; return (tt & 2) && !(((m >>> 18) & 7) === 5 && !((m >>> 1) & 31) && !(tt & 1)) && !smDrive(m); };
const smDyn = m => { const s = (m >>> 1) & 31; return (s >= 4 && s <= 10) || s === 28 || s === 30; };   // (smart outputs that change between pin writes)
// (vt: the reading pin's logic threshold, for a DAC pin whose level moves on its own)
P2.prototype.drivenLevel = function (pin, t, vt = PIN_VT) {
  const sp = this.smart[pin], oi = padOI(sp.mode);
  // (v245; a user's report, 11 Dec 2026: Roger Loh's PSRAM driver, whose CLK is a P_SYNC_IO transition pin beside a
  // P_SYNC_IO data bus) A CLOCKED PAD REGISTERS A SMART PIN'S OUTPUT TOO: PAD_IO.sv  out = mode_clk ? por : PO  takes
  // whatever the pin logic puts out. Before, only a cog-driven pin had the clock (below), so the driver's clock
  // rose on the clock its data changed and every command was read a bit late. (bench93 sync-io agreed with the
  // old way by two errors of a clock each: this one, and a mode started by WRPIN under DIR - waveStart.)
  const ck = (sp.mode >>> 16) & 1 && (((sp.mode >>> 0) >>> 19) & 3) !== 2 ? 1 : 0;
  if (ck && sp.mode && ((sp.mode >>> 6) & 1) && ((((sp.mode >>> 1) & 31) === 0x1E) || (sp.ss && !sp.ss.rx) || (sp.rb && sp.rb.oh) || sp.sm || (sp.wv && this.isWave(sp)))) { const m0 = sp.mode; sp.mode = (m0 & ~0x10000) >>> 0; try { return this.drivenLevel(pin, t - 1, vt); } finally { sp.mode = m0; } }
  if (sp.mode && ((sp.mode >>> 1) & 31) === 0x1E && ((sp.mode >>> 6) & 1)) return this.txLevel(sp, t) ^ oi;
  if (sp.ss && !sp.ss.rx && ((sp.mode >>> 6) & 1)) return this.ssLevel(sp, t) ^ oi;
  if (sp.rb && sp.rb.oh && ((sp.mode >>> 6) & 1)) return this.rbOut(sp, t) ^ oi;
  if (sp.sm && ((sp.mode >>> 6) & 1)) return this.smLevel(sp, t + 1 - this.padProp()) ^ oi;
  // (the waveform timings were measured at 200 MHz, where the pins add a clock: at lower rates they show it sooner)
  if (sp.wv && this.isWave(sp) && ((sp.mode >>> 6) & 1)) { if (this.histRead) { const v = this.waveLogged(pin, t); if (v !== null) return v; } return this.waveLevel(sp, t + 1 - this.padProp()) ^ oi; }
  if ((sp.mode >>> 16) & 1 && (((sp.mode >>> 0) >>> 19) & 3) !== 2) t -= 1;
  const w = pin >> 5, b = pin & 31;
  const e = this.logAt(t);
  const d = e ? (w ? e.d1 : e.d0) : (this.pinsDrive || this.pinsDir)[w], o = e ? (w ? e.o1 : e.o0) : this.pinsOut[w];
  if (!((d >>> b) & 1)) return null;
  const cfg = this.pinCfg || this.buildPinCfg();
  if ((cfg.othDyn[w] >>> b) & 1) return this.othLevel(pin, t) ^ oi;   // (OTHER: noise, or following one)
  if (cfg.dacDynM[pin]) { const lv = this.padDacAt(pin, t), m = sp.mode >>> 0; if (!Number.isNaN(lv)) return DAC_FS[(m >>> 16) & 3] * lv / 255 > vt ? 1 : 0; }   // (a DAC whose level moves on its own)
  return (o >>> b) & 1;
};
// a pin's out_loc at pin-log clock t (what its pad is told to put out, before the pad's O inversion), whatever makes
// it: a smart output (waveform, serial, SMPS), OTHER (noise, or NOT the even neighbour's out_loc), else OUT as the hub
// ORs it from the cogs with the pin's DIR high (and the streamer's pin output), from the pin log
P2.prototype.outLocAt = function (p, t) {
  const sp = this.smart[p], m = sp.mode >>> 0;
  if (m && smDrive(m)) {
    const s = (m >>> 1) & 31;
    if (s === 0x1E) return this.txLevel(sp, t);
    if (sp.ss && !sp.ss.rx) return this.ssLevel(sp, t);
    if (sp.sm) return this.smLevel(sp, t + 1 - this.padProp());
    if (sp.rb && sp.rb.oh) return this.rbOut(sp, t);
    if (sp.wv && this.isWave(sp)) { if (this.histRead && ((m >>> 6) & 1)) { const v = this.waveLogged(p, t); if (v !== null) return v ^ padOI(m); } return this.waveLevel(sp, t + 1 - this.padProp()); }
  } else if (m && othOn(m)) return p & 1 ? 1 ^ this.outLocAt(p - 1, t) : this.rndPin(p, t);
  const e = this.logAt(t);
  const l = e && e.l0 !== undefined ? (p < 32 ? e.l0 : e.l1) : (p < 32 ? this.oLoc0 : this.oLoc1);
  return (l >>> (p & 31)) & 1;
};
P2.prototype.othLevel = function (p, t) { return this.outLocAt(p, t); };
// For the views that look back (pinRows, the scope; this.histRead set while they read): a waveform pin's level at log
// clock t from the pin log, where the log has it. The pin's description (waveLevel) is exact for the simulation, which
// reads the last few clocks, but it only reaches back to its last change - the trains before a re-arm aren't in it -
// while the log has every edge up to the last flush (flushWaves), except in the stretches it had to leave out
// (waveGaps). null: not logged there (after the last flush, a gap, before the log's start): the description's
P2.prototype.waveLogged = function (pin, t) {
  if (!(t <= Math.max(this.waveFlushed ?? 0, this.waveAt[pin])) || this.logUns) return null;
  const L = this.log; if (!L.length || L[0].t > t) return null;
  const G = this.waveGaps;
  if (G) for (let i = G.length - 3; i >= 0; i -= 3) {
    if (G[i + 2] === pin && G[i] < t && t <= G[i + 1]) return null;
    if (G[i + 1] < t && (i < 3 || G[i - 3] !== G[i])) break;          // (the flushes before ended before t)
  }
  const e = this.logAt(t), b = pin & 31;
  if (!(((pin < 32 ? e.d0 : e.d1) >>> b) & 1)) return null;
  return ((pin < 32 ? e.o0 : e.o1) >>> b) & 1;
};
// the pin-log entry in force at clock t: the last one with e.t <= t (null: before the log). A binary search while the
// log is in time order (a pin reader far behind the log's end, a streamer sampling pins, no longer scans thousands)
P2.prototype.logAt = function (t) {
  const L = this.log;
  if (this.logUns) { for (let i = L.length - 1; i >= 0; i--) if (L[i].t <= t) return L[i]; return null; }
  let lo = 0, hi = L.length;
  while (lo < hi) { const m = (lo + hi) >>> 1; if (L[m].t <= t) lo = m + 1; else hi = m; }
  return lo ? L[lo - 1] : null;
};
// where a pin's out_loc comes from: a smart pin making its own output (that pin), the generator's noise (-2), or OUT (-1)
P2.prototype.locSrc = function (p) {
  const m = this.smart[p].mode >>> 0;
  if (m && smDrive(m)) return p;
  if (m && othOn(m)) return p & 1 ? this.locSrc(p - 1) : -2;
  return -1;
};
// does a pin's out_loc change between pin writes (a smart output's waveform, OTHER noise, or following one)?
P2.prototype.locDyn = function (p) {
  const m = this.smart[p].mode >>> 0;
  if (m && smDrive(m)) return smDyn(m);
  if (m && othOn(m)) return !(p & 1) || this.locDyn(p - 1);
  return false;
};
// what a cog sees on IN for a pin at clock t: the smart pin's flag, or the level picked by the A input selector
// The input filters (FFF = %1ff: P_FILT0_AB .. P_FILT3_AB), pin.sv / hub.sv, fitted to bench91 on silicon: filter ff
// takes a sample of the input at each of its steps - every clock, or where CT's bit B - 1 rises, every 2^B clocks -
// and its output changes when the last 2 / 3 / 5 / 8 samples agree. The defaults: 2 at every clock, 3 at every 32,
// 5 at every 524288, 8 at every 4194304 clocks; HUBSET %0100 changes one. filtAt is the output at clock t, worked
// back from the steps before it (no state kept): raw(x) is the unfiltered input at clock x.
// (the fit, unique over bench91's 20 and 200 MHz lines: steps 3 clocks after CT's bit rises, the verdict on IN 2 clocks on)
P2.FILT_PH = envN('P2_FILT_PH', 3) - envN('P2_CT_OFF', 6);   /* (in the simulator's clock: CT is CT_OFF ahead of it) */ P2.FILT_OUT = envN('P2_FILT_OUT', 2); P2.FILT_OUT0 = envN('P2_FILT_OUT0', 2);
P2.prototype.filtOf = function (f) { const cfg = this.fcfg[f & 3], b = cfg & 31; return { taps: [2, 3, 5, 8][cfg >>> 5], P: b ? 2 ** b : 1, ph: b ? 2 ** (b - 1) : 0 }; };
P2.prototype.filtAt = function (raw, t, f) {
  const { taps, P, ph } = this.filtOf(f);
  let x = Math.floor(t) - (P === 1 ? P2.FILT_OUT0 : P2.FILT_OUT); x -= (((x - ph - P2.FILT_PH) % P) + P) % P;   // the last step whose verdict shows at t
  for (let j = 0; j < 12; j++, x -= P) {
    const v = raw(x); let same = true;
    for (let i = 1; i < taps && same; i++) if (raw(x - i * P) !== v) same = false;
    if (same) return v;
  }
  return 0;
};
// A slow filter (steps of 4096 clocks or more: filt2 and filt3 by default) looks further back than the pin log may
// reach, so it keeps its shift register (sp.flt) and brings it up to the clock asked for, a sample a step
P2.prototype.filtLong = function (sp, raw, t, f) {
  const { taps, P, ph } = this.filtOf(f), key = this.fcfg[f] * 64 + ((sp.mode >>> 28) & 15) * 4 + f, o = P2.FILT_OUT, m = (1 << taps) - 1;
  const stepLE = x => { x = Math.floor(x); return x - ((((x - ph - P2.FILT_PH) % P) + P) % P); };
  const last = stepLE(t - o);
  let st = sp.flt;
  if (!st || st.key !== key || last - st.s > P * 100000) st = sp.flt = { key, s: last - P * (taps + 1), sr: 0, out: 0, hist: [[-Infinity, 0]] };
  while (st.s < last) {
    st.s += P; st.sr = ((st.sr << 1) | raw(st.s)) & 255;
    const a = st.sr & m, v = a === m ? 1 : a === 0 ? 0 : st.out;
    if (v !== st.out) { st.out = v; st.hist.push([st.s + o, v]); if (st.hist.length > 16) st.hist.shift(); }
  }
  for (let i = st.hist.length - 1; i >= 0; i--) if (st.hist[i][0] <= t) return st.hist[i][1];
  return st.hist[0][1];
};
P2.prototype.inAt = function (pin, t) {
  const sp = this.smart[pin];
  if (sp.mode && ((sp.mode >>> 1) & 31)) return this.flagAt(sp, t);
  const a = (sp.mode >>> 28) & 15, f = (sp.mode >>> 21) & 7, log = f >= 1 && f <= 3;
  if (f >= 4) { const q = (a & 7) === 4 ? pin : (pin + SEL_OFF[a & 7]) & 63, inv = a >>> 3; const raw = x => this.levelAt(q, x) ^ inv; return this.filtOf(f).P >= 4096 ? this.filtLong(sp, raw, t, f & 3) : this.filtAt(raw, t, f & 3); }   // (IN is the filtered A)
  if (!a && !log) return this.levelAt(pin, t);
  // reading another pin through the selector is one hop: a clock more at 200 MHz (padProp)
  // (the source is over all 64 pins, CORE.sv pix: P31 +1 is P32 - v105)
  const sel = s => { const q = (s & 7) === 4 ? pin : (pin + SEL_OFF[s & 7]) & 63, v = this.levelAt(q, t); return s & 8 ? v ^ 1 : v; };
  const v = sel(a);
  if (!log) return v;
  // FFF = %001 / %010 / %011: A AND / OR / XOR B (pin.sv a_log; v105, from the Verilog). (%1xx: the filters, above.)
  const b = sel((sp.mode >>> 24) & 15);
  return f === 1 ? v & b : f === 2 ? v | b : v ^ b;
};
const SEL_OFF = [0, 1, 2, 3, 0, -3, -2, -1];
// ── smart-pin output modes driven by a base period: %00100 pulse/cycle, %00101 transition, %00110 NCO frequency,
// %00111 NCO duty, %01000 PWM triangle, %01001 PWM sawtooth (v35 documentation, smart pins chapter).
// Each pin keeps a small description of its waveform (sp.wv), from which its level and its IN events at any
// clock are worked out, so nothing has to run per clock. The base-period counter is free-running from the moment
// the pin leaves reset (DIR rises). X[15:0] = 0 is taken as 65536 clocks (to be checked on silicon).
const PAD_NS = 5.6, WIRE_NS = 1.8;
const WAVE = new Set([0x04, 0x05, 0x06, 0x07, 0x08, 0x09]);
// Clocks from DIRH to the start of the base-period count, as seen by another pin's TESTP (so they include the
// pin-to-pin latency). Measured on silicon with bench/bench1.spin2 (Nov 2026): NCO 5, the others 10.
// IN rises this many clocks after the waveform event as seen on the pin (IN is internal, so it leads the pin), and
// AKPIN/RDPIN take effect WAVE_ACK clocks after the instruction (an event in that window is cleared too).
// Fitted to bench1 + bench2 on silicon, 7 Nov 2026 (two identical runs): every pattern, IN timing and RDPIN result matches.
const WAVE_IN_LAG = (typeof globalThis !== 'undefined' && globalThis.WAVE_IN_LAG) || { 0x04: -5, 0x05: -5, 0x06: wv => Math.min(wv.B, 10) - 5, 0x07: wv => Math.min(wv.B, 10) - 5, 0x08: -5, 0x09: -5 };
const WAVE_ACK = typeof globalThis !== 'undefined' && globalThis.WAVE_ACK !== undefined ? globalThis.WAVE_ACK : 3;
const WAVE_LAG = { 0x04: 10, 0x05: 10, 0x06: 5, 0x07: 5, 0x08: 10, 0x09: 10 };
const B32n = 4294967296n;
P2.prototype.isWave = function (sp) { return !!sp.mode && WAVE.has((sp.mode >>> 1) & 31); };
P2.prototype.waveBase = function (sp) { return (sp.x & 0xFFFF) || 0x10000; };
// (re)start a pin's waveform at clock t, keeping what each mode keeps across writes
// (v245) byMode: the mode was set by WRPIN with DIR already high. The mode word is a clock sooner at the pin than
// DIR's release of reset (pin.sv: reset = !pin_dirq, a register of its own; a command acts as it arrives - the same
// clock PULSE_WY has against WAVE_LAG), so the base period begins a clock sooner than after a DIRH.
P2.prototype.waveStart = function (pin, t, byMode) {
  const sp = this.smart[pin], m = (sp.mode >>> 1) & 31, old = sp.wv;
  const B = this.waveBase(sp);
  // NCO: the first add lands 10 clocks after DIRH whatever the base period (bench6: B=4 and B=5 recordings)
  const lag = ((m === 0x06 || m === 0x07) && globalThis.NCO_FIX !== 0 ? 10 - Math.min(B, 10) : WAVE_LAG[m]) - (byMode && !this.inReset(pin) ? P2.WAVE_BY_MODE : 0);
  const run = !this.inReset(pin), wv = sp.wv = { m, t0: run ? t + lag : t, B, x: sp.x >>> 0, ack: t, run };
  if (m === 0x04) { wv.ys = 0; wv.cnt = 0; wv.ys0 = 0; wv.cnt0 = 0; wv.e0 = 0; }   // pulses: none until a WYPIN (ys0 / cnt0: the train before, e0: its IN)
  if (m === 0x05) { wv.ts = 0; wv.cnt = 0; wv.lvl0 = 0; wv.ys0 = 0; wv.cnt0 = 0; wv.e0 = 0; }   // transitions: none until a WYPIN
  if (m === 0x06 || m === 0x07) { wv.kr = 0; wv.zr = old && old.zr !== undefined ? old.zr : 0; wv.y = sp.y >>> 0; }
  if (m === 0x08 || m === 0x09) { wv.F = (sp.x >>> 16) & 0xFFFF; wv.yh = [t, sp.y & 0xFFFF]; }
};
// base periods completed by clock t (the first ends at t0 + B)
const wSteps = (wv, t) => t <= wv.t0 ? 0 : Math.floor((t - wv.t0) / wv.B);
P2.prototype.ncoZ = function (wv, k) { return Number((BigInt(wv.zr) + BigInt(k - wv.kr) * BigInt(wv.y)) % B32n); };
// the level the pin drives at clock t
P2.prototype.waveLevel = function (sp, t) {
  const wv = sp.wv;
  if (!wv || !wv.run) return 0;
  if (t < wv.t0 && !wv.B0) { const ro = wv.ro;   /* (B0: a pulse / transition train's part before a WXPIN - it has its own times) */ return ro && t >= ro.ts ? (ro.y >= ((ro.c0 + Math.floor((t - ro.ts) / wv.B)) & 0xFFFF) ? 1 : 0) : wv.lv0 | 0; }   // (ro: a sawtooth frame running out, waveWriteX; lv0: the level an NCO holds till its period ends)
  const B = wv.B;
  switch (wv.m) {
    case 0x04: {                                    // pulses: Y base periods from ys; the counter runs B..1 and the pin is high while it
      let ys = wv.ys, n = wv.cnt, Bq = B, xq = wv.x; // is > X[31:16]: high first (silicon agrees with the doc's text, not its 0-0-1 example)
      if (!n || t < ys) { ys = wv.ys0; n = wv.cnt0; if (wv.B0) { Bq = wv.B0; xq = wv.x0; } }   // (the train before: re-armed after its end, bench77; B0 / x0: its own period, before a WXPIN)
      if (!n || t < ys || t >= ys + n * Bq) return 0;
      return ((t - ys) % Bq) < Bq - ((xq >>> 16) & 0xFFFF) ? 1 : 0;
    }
    case 0x05: {                                    // transitions: toggles at ts, ts+B, … (cnt of them); lvl0: the level before ts
      if (wv.cnt && t >= wv.ts) return (wv.lvl0 ^ (Math.min(wv.cnt, Math.floor((t - wv.ts) / B) + 1) & 1)) & 1;
      if (!wv.cnt0) return wv.lvl0;                 // (the train before: its toggles still to come at t)
      const done = t < wv.ys0 ? 0 : Math.min(wv.cnt0, Math.floor((t - wv.ys0) / (wv.B0 || B)) + 1);
      return (wv.lvl0 ^ ((wv.cnt0 - done) & 1)) & 1;
    }
    case 0x06: { const k = wSteps(wv, t); return k === 0 ? wv.lv0 | 0 : this.ncoZ(wv, k) >>> 31; }   // the output is registered at each add: low until the first
    case 0x07: {                                    // high for the base period after an add that overflowed
      const k = wSteps(wv, t);
      if (k <= wv.kr) return wv.lv0 | 0;
      return BigInt(this.ncoZ(wv, k - 1)) + BigInt(wv.y) >= B32n ? 1 : 0;
    }
    case 0x08: case 0x09: {
      const F = wv.F || 0x10000, per = wv.m === 0x08 ? 2 * F : F, j = Math.floor((t - wv.t0) / B), n = Math.floor(j / per), i = j % per;
      const ctr = wv.m === 0x09 ? i + 1 : i < F ? F - i : i - F + 1;
      // (the sawtooth's counter is 16 bits: with a frame of 0 = 65536 steps it passes 0, where any Y is at or above it -
      // one step high a frame even at Y = 0: pin_mod.sv, bench93 pwm-edge)
      return this.pwmY(wv, wv.t0 + n * per * B) >= (wv.m === 0x09 ? ctr & 0xFFFF : ctr) ? 1 : 0;
    }
  }
  return 0;
};
// PWM: the Y[15:0] captured at a frame start (the last one written at or before it)
P2.prototype.pwmY = function (wv, t) { return yhAt(wv.yh, t, wv.y0 || 0); };
// a smart pin's Y history (a PWM's duty, a smart DAC's level): flat [t, y, t, y, ...] in time order, as far back as
// the trace, the scope and the windows look - YH_MAX writes. (It was the last 32 .. 64: a duty written every frame,
// as PWM audio does, was right in the trace only for the last few dozen frames, and a pin held at 100% showed low
// stretches by where the run's slices ended. v96.) Past YH_MAX the older half goes: yhPush returns the value in
// force before what is left (else -1), yhAt the last value written at or before t (y0 before the history's start)
const YH_MAX = 16384;
function yhPush(h, t, y) { h.push(t, y); if (h.length <= 2 * YH_MAX) return -1; const y0 = h[YH_MAX - 1]; h.splice(0, YH_MAX); return y0; }
function yhAt(h, t, y0) {
  let lo = 0, hi = (h.length >> 1) - 1;               // (the last at or before t, by halves)
  if (hi < 0 || h[0] > t) return y0;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (h[2 * m] <= t) lo = m; else hi = m - 1; }
  return h[2 * lo + 1];
}
// the first IN event of a waveform pin after clock `after` (Infinity if none is coming)
P2.prototype.waveEvent = function (sp, after) {
  const wv = sp.wv;
  if (!wv || !wv.run) return Infinity;
  const B = wv.B;
  switch (wv.m) {
    case 0x04: { if (wv.e0 > after) return wv.e0; const e = wv.ys + wv.cnt * B; return wv.cnt && e > after ? e : Infinity; }
    case 0x05: { if (wv.e0 > after) return wv.e0; const e = wv.ts + (wv.cnt - 1) * B; return wv.cnt && e > after ? e : Infinity; }
    case 0x06: case 0x07: {                          // an add that overflows Z
      if (!wv.y) return Infinity;
      const k0 = Math.max(wv.kr, wSteps(wv, after));
      const z0 = BigInt(wv.zr) + BigInt(k0 - wv.kr) * BigInt(wv.y), q = z0 / B32n;
      const k = wv.kr + Number(((q + 1n) * B32n - BigInt(wv.zr) + BigInt(wv.y) - 1n) / BigInt(wv.y));
      return wv.t0 + k * B;
    }
    case 0x08: case 0x09: {                          // each frame (triangle: two frame periods) ends
      const per = (wv.m === 0x08 ? 2 : 1) * (wv.F || 0x10000) * B;
      if (wv.ro && after < wv.t0) return wv.t0;                                    // (a frame running out ends where the next starts)
      return wv.t0 + Math.max(1, Math.floor((after - wv.t0) / per) + 1) * per;   // (the first ends one frame after the start)
    }
  }
  return Infinity;
};
// level changes of a waveform pin in (from, to], at most `max` of them (null if there would be more)
P2.prototype.waveEdges = function (sp, from, to, max) {
  const wv = sp.wv, out = [];
  if (!wv || !wv.run) return out;
  const B = wv.B;
  let prev = this.waveLevel(sp, from);
  // candidate change points: every clock inside a pulse period is too many, so step by what can change
  const cand = [];
  if (wv.m === 0x04) {
    for (const [ys, n, B, C] of [[wv.ys0, wv.cnt0, wv.B0 || wv.B, ((wv.B0 ? wv.x0 : wv.x) >>> 16) & 0xFFFF], [wv.ys, wv.cnt, wv.B, (wv.x >>> 16) & 0xFFFF]]) {     // (the train before, then this one; from the period `from` is in)
      if (!n) continue;
      for (let i = Math.max(0, Math.floor((from - ys) / B) - 1); i <= n; i++) { const s = ys + i * B; if (s > to) break; if (s + B < from) continue; cand.push(s, s + Math.max(0, B - C)); if (cand.length > 2 * max) return null; }
    }
  } else if (wv.m === 0x05) {
    for (const [ts, n, B] of [[wv.ys0, wv.cnt0, wv.B0 || wv.B], [wv.ts, wv.cnt, wv.B]]) {
      if (!n) continue;
      for (let i = Math.max(0, Math.floor((from - ts) / B)); i < n; i++) { const s = ts + i * B; if (s > to) break; if (s > from) cand.push(s); if (cand.length > 2 * max) return null; }
    }
  } else if (wv.m === 0x08 || wv.m === 0x09) {       // PWM: the level can only change at a frame's start and where the counter meets Y
    const F = wv.F || 0x10000, per = wv.m === 0x08 ? 2 * F : F, n0 = Math.max(0, Math.floor((from - wv.t0) / (per * B))), n1 = Math.floor((to - wv.t0) / (per * B));
    if (n1 - n0 > max) return null;
    if (wv.yLost !== undefined && from < wv.yLost) return null;   // (the duty that far back is no longer kept)
    for (let n = n0; n <= n1 + 1; n++) {
      const s = wv.t0 + n * per * B, Y = this.pwmY(wv, s);
      cand.push(s);
      if (wv.m === 0x09 && F === 0x10000) cand.push(s - B);
      if (wv.m === 0x09) cand.push(s + Math.min(Y, F) * B); else cand.push(s + Math.max(0, F - Y) * B, s + Math.min(per, F + Y) * B);
    }
    if (wv.ro && from < wv.t0) { const ro = wv.ro; cand.push(ro.ts, ro.ts + Math.max(0, ro.y + 1 - ro.c0) * B, ro.ts + (0x10000 - ro.c0) * B, ro.ts + (0x10001 - ro.c0) * B); }
    cand.sort((a, b) => a - b);
  } else if (wv.m === 0x06 && wv.y > 0 && wv.y < 0x80000000 && wSteps(wv, to) - wSteps(wv, from) > 8) {
    // NCO frequency: the output is Z[31] after each add. From one toggle straight to the next (Z + n * Y reaching
    // the other half), so a fast base period with a slow output is `max` edges, not `max` base periods (v96: with
    // X = 3 a flush window of 40000 clocks was "too fast" for its 400 edges, and only its tail was logged)
    let k = Math.max(wv.kr, wSteps(wv, from)) + 1; const k1 = wSteps(wv, to), y = wv.y;
    for (let z = this.ncoZ(wv, k); k <= k1;) {
      const v = z >= 0x80000000 ? 1 : 0;
      if (v !== prev) { out.push([wv.t0 + k * B, v]); prev = v; if (out.length > max) return null; }
      const n = Math.max(1, Math.ceil(((v ? 0x100000000 : 0x80000000) - z) / y));   // (adds until Z[31] changes)
      k += n; z = (z + n * y) % 0x100000000;
    }
    return out;
  } else {
    const k0 = Math.max(0, wSteps(wv, from)), k1 = wSteps(wv, to);
    if (k1 - k0 > max) return null;
    for (let k = k0; k <= k1 + 1; k++) cand.push(wv.t0 + k * B);
  }
  for (const t of cand) {
    if (t <= from || t > to) continue;
    const v = this.waveLevel(sp, t);
    if (v !== prev) { out.push([t, v]); prev = v; if (out.length > max) return null; }
  }
  return out;
};
// (v242-pre25; Chip: "Let's have the Listen be able to play digital output from the P2, also.") LISTEN. What a pin
// drives, as a share of the time high, goes to this.auSink(pin, seconds, level) - "from here on the pin is at this
// level", 0 or 1, or a share between them where the edges are too many to hand over one by one. The thread
// (src/p2sim-worker.js, LISTEN) adds it up in 1/48000 s boxes, as the P1's does. auFlush is flushWaves' part of it:
// a smart output's stretch from..upto, of which e (if any) holds the edges from `part` on (or from `from`, part < 0).
P2.prototype.auFlush = function (p, sp, k, from, upto, e, part, sh) {
  (this.auW || (this.auW = [0, 0]))[p >> 5] |= 1 << (p & 31);
  if (((sp.mode >>> 18) & 7) === 5) return;        // (a DAC pad: its voltage is the DAC's - auDac, dacDynFlush)
  const SV = this.auSink, S = (q, sec, l) => SV(q, sec, l * 3.3), inv = padOI(sp.mode) ? 1 : 0;
  let wsq = null, winv = inv;
  if (k === 'wave') wsq = sp; else if (k === 'oth') { const sq = p & 1 ? this.smart[p - 1] : null; if (sq && !othOn(sq.mode) && sq.wv && this.isWave(sq)) { wsq = sq; winv = inv ^ 1; } }
  if (e && part < 0) S(p, this.seconds(from), (k === 'rb' ? this.rbOut(sp, from) : k === 'wave' ? this.waveLevel(sp, from + sh) : k === 'tx' ? this.txLevel(sp, from) : k === 'ss' ? this.ssLevel(sp, from) : k === 'oth' ? this.othLevel(p, from) : this.smLevel(sp, from + 1 - this.padProp())) ^ inv);
  else { const end = e ? part : upto;              // (not in e: the waveform itself box by box; anything else is not known - half)
    if (wsq) this.auWave(p, wsq, from, end, winv, sh);
    else if (k === 'tx' || k === 'oth') this.auLooks(p, from, end, k === 'tx' ? t => (this.txLevel(sp, t) ^ inv) * 3.3 : t => (this.othLevel(p, t) ^ inv) * 3.3);      // (not a waveform, its edges too many: looked at, 16 times a box)
    else S(p, this.seconds(from), 0.5);          // (a pin.sv port's or a sync serial's edges too many to keep: half)
    if (e && !wsq) S(p, this.seconds(end), this.othLevel(p, end) ^ inv); }
  if (e) for (let i = 0; i < e.length; i++) S(p, this.seconds(e[i][0]), e[i][1] ^ inv);
};
// a waveform from a to b, a 1/48000 s at a time: its edges where they are few, its share of the time high where not
P2.prototype.auWave = function (p, sq, a, b, winv, sh) {
  const SV = this.auSink, S = (q, sec, l) => SV(q, sec, l * 3.3), step = Math.max(16, Math.round(this.freq / 48000));
  for (let t = a; t < b;) { const u = Math.min(b, t + step), r = this.waveEdges(sq, t + sh, u + sh, 64);
    if (r) { S(p, this.seconds(t), this.waveLevel(sq, t + sh) ^ winv); for (let i = 0; i < r.length; i++) S(p, this.seconds(r[i][0] - sh), r[i][1] ^ winv); }
    else { const d = this.waveDuty(sq, t + sh, u + sh); S(p, this.seconds(t), winv ? 1 - d : d); }
    t = u; }
};
// (v242, the one recorder) a stretch a..b of a pin whose changes are too many to hand over and whose mean is not known
// in closed form: its voltage looked at 16 times in each 1/48000 s, the mean of the looks handed over box by box
P2.prototype.auLooks = function (p, a, b, volts) {
  const S = this.auSink, step = Math.max(16, Math.round(this.freq / 48000));
  for (let t = a; t < b;) { const u = Math.min(b, t + step), n = Math.min(16, u - t); let m = 0;
    for (let i = 0; i < n; i++) m += volts(t + Math.floor((i + 0.5) * (u - t) / n));
    S(p, this.seconds(t), m / n); t = u; }
};
// a DAC pin's level as it goes into the DAC log (v: 0..255, fractional for a dithered DAC - its mean; -1 noise - the
// middle; NaN: no level - not driven, or no longer a DAC), in volts
// (v242) a dither-mode DAC (%00010 / %00011) is heard by its MEAN (Y / 256): its flips between two neighbouring levels are
// not sound. Handed over when the mean moves - from the two flushes that log such a pin (dacDynFlush, dacLatchFlush):
// they set dacNow themselves, so dacRecord never saw a change to hand over and the pin was silent in Listen (pre27..29).
P2.prototype.auDacMean = function (t, p, fs) {
  const m = this.padDacMean(p, t), M = this.auDM || (this.auDM = new Float32Array(64).fill(NaN));
  if (M[p] === m) return; M[p] = m; this.auSink(p, this.seconds(t), fs * m / 255);
};
P2.prototype.auDac = function (t, p, v, fs) { this.auSink(p, this.seconds(t), v !== v ? 0 : v < 0 ? fs / 2 : fs * v / 255); };
// the share of clocks a..b a waveform is high: an NCO in duty mode by its overflows (exact), a PWM by Y over its frame,
// anything else by 32 looks
P2.prototype.waveDuty = function (sp, a, b) {
  const wv = sp.wv; if (!wv || !wv.run || !(b > a)) return 0;
  if (wv.m === 0x07) { const k1 = wSteps(wv, a), k2 = wSteps(wv, b);
    if (k1 >= wv.kr && k2 > k1) return Number((BigInt(this.ncoZ(wv, k1)) + BigInt(k2 - k1) * BigInt(wv.y)) / B32n) / (k2 - k1); }
  else if ((wv.m === 0x08 || wv.m === 0x09) && a >= wv.t0) return Math.min(1, (this.pwmY(wv, a) & 0xFFFF) / (wv.F || 0x10000));
  let n = 0; for (let i = 0; i < 32; i++) n += this.waveLevel(sp, a + Math.floor((i + 0.5) * (b - a) / 32)); return n / 32;
};
// the pin trace: merge waveform edges since the last flush into the pin log
// (only: just this pin, and an odd neighbour following it through OTHER - its description is about to change, waveKeep.
// Each pin is flushed from its own clock, waveAt[pin], or the last flush of them all, waveFlushed, whichever is later:
// a pin re-armed every few hundred clocks gets all its trains in, without a fast neighbour's every edge going in with
// each of them and crowding the trace)
P2.prototype.flushWaves = function (upto = this.now, only = -1) {
  if (this.dacNow) this.dacDynFlush(upto + this.pinLag());   // (the DAC log: the dynamic DAC pins, up to what recordPins has logged)
  const F = this.waveFlushed ?? 0, WA = this.waveAt;
  if (only < 0) { if (upto <= F) return; this.waveFlushed = upto; }
  const pins = [], kindOf = {}, fr = {}, cfgO = this.pinCfg || this.buildPinCfg();
  for (let p = only < 0 ? 0 : only, pe = only < 0 ? 64 : Math.min(64, only + (only & 1 ? 1 : 2)); p < pe; p++) {
    const sp = this.smart[p], tt = (sp.mode >>> 6) & 1;
    const kd = tt && sp.rb && sp.rb.oh ? 'rb'                                             // an output mode entered under DIR: the pin.sv port's
      : this.isWave(sp) && sp.wv && sp.wv.run ? 'wave'
      : tt && sp.mode && ((sp.mode >>> 1) & 31) === 0x1E && p !== (this.debugTxPin ?? 62) ? 'tx'   // async serial out (not the DEBUG line)
      : tt && sp.ss && !sp.ss.rx ? 'ss'                                                  // sync serial out
      : tt && sp.sm && sp.sm.run ? 'sm'                                                  // SMPS
      : ((cfgO.othDyn[p >> 5] >>> (p & 31)) & 1) ? 'oth' : null;                         // OTHER: noise, or following a smart output
    if (this.auSink && only < 0) { const W = this.auW || (this.auW = [0, 0]), bit = 1 << (p & 31); W[p >> 5] = (kd ? W[p >> 5] | bit : W[p >> 5] & ~bit) >>> 0; }   // (Listen: the pins this answers for)
    if (!(upto > Math.max(F, WA[p]))) continue;
    fr[p] = Math.max(F, WA[p]); WA[p] = upto;
    if (kd) { pins.push(p); kindOf[p] = kd; }
  }
  if (!pins.length) return;
  let ev = [], from = 0;                               // (from: the pin's own, set as each is taken)
  const fromHist = (h, shift) => { const out = []; for (const [t, v] of h) { const tt = t + shift; if (tt > from && tt <= upto) out.push([tt, v]); } return out; };
  // The log's time is the pin as drivenLevel gives it: a waveform's level at log clock t is its description's at
  // t + 1 - padProp (the description's timings were measured at 200 MHz, where the pad adds a clock), through the
  // pad's O inversion. (Before v96 the log had the description's own clock and no inversion: below ~180 MHz the
  // trace's edges were a clock late, and a P_INVERT_OUTPUT pin showed upside down.)
  const sh = 1 - this.padProp();
  const wEdges = (sq, a, b) => { const r = this.waveEdges(sq, a + sh, b + sh, 4000); return r && sh ? r.map(([t, v]) => [t - sh, v]) : r; };
  // a stretch of a pin's output that is not in the log (too many edges to keep): the trace marks it
  const gap = (p, a, b) => { if (b > a) { const G = this.waveGaps || (this.waveGaps = []); G.push(a, b, p); if (G.length > 3 * 2048) G.splice(0, 3 * 1024); } };
  // a waveform too fast to log every edge since the last flush: log the last part of it (its level where that part
  // starts, then each edge), so the trace shows the latest clocks exactly, at a stop or a clock step too
  const TAIL = Math.max(2000, Math.floor(64000 / pins.length));
  const waveTail = (p, sq, inv) => {
    for (let span = Math.min(upto - from, TAIL); span >= 16; span >>= 1) {
      const lo = upto - span, r = wEdges(sq, lo, upto);
      if (r) { this.waveBusy = (this.waveBusy || 0) | 1; gap(p, from, lo); part = lo; const e = [[lo, this.waveLevel(sq, lo + sh)], ...r]; return inv ? e.map(([t, v]) => [t, v ^ 1]) : e; }
    }
    return null;
  };
  let part = -1;                                   // (where e begins, when it is only the last part of the stretch)
  for (const p of pins) {
    const sp = this.smart[p], k = kindOf[p];
    let e; from = fr[p]; part = -1;
    if (k === 'wave') e = wEdges(sp, from, upto) || waveTail(p, sp, 0);
    else if (k === 'rb') { const K = this.rbLag(); this.rbAt(sp.rb, upto - K, 2); const h = sp.rb.oh; e = []; for (let j = 0; j < h.length; j += 2) { const te = h[j] + K; if (te > from && te <= upto) e.push([te, h[j + 1]]); } if (e.length > 4000) e = null; }
    else if (k === 'tx') {                           // the frames' bit cells: start bit, data, stop bit
      e = []; let prev = this.txLevel(sp, from);
      for (const fr of sp.frames || []) {
        const end = fr.start + (fr.n + 2) * fr.period; if (end <= from || fr.start > upto) continue;
        for (let j = 0; j <= fr.n + 1; j++) { const t = fr.start + j * fr.period; if (t <= from || t > upto) continue;
          const v = j === 0 ? 0 : j <= fr.n ? (fr.v >>> (j - 1)) & 1 : 1; if (v !== prev) { e.push([t, v]); prev = v; } }
      }
      if (e.length > 4000) e = null;
    } else if (k === 'ss') { this.ssRun(sp, upto); e = fromHist(sp.ss.oh, 0); }
    else if (k === 'oth') {                         // (following a waveform: its edges inverted; noise, or other outputs: clock by clock)
      const sq = p & 1 ? this.smart[p - 1] : null;
      if (sq && !othOn(sq.mode) && sq.wv && this.isWave(sq)) { const we = wEdges(sq, from, upto); e = we ? we.map(([t, v]) => [t, v ^ 1]) : waveTail(p, sq, 1); }
      else {                                         // (noise: the last clocks of the window only, 16k clock-pins a flush)
        const nOth = pins.reduce((n, q) => n + (kindOf[q] === 'oth'), 0), lo = Math.max(from, upto - Math.floor(16000 / nOth));
        if (lo > from) { this.waveBusy = (this.waveBusy || 0) | 1; gap(p, from, lo); part = lo; }
        e = []; let prev = this.othLevel(p, lo); for (let t = lo + 1; t <= upto; t++) { const v = this.othLevel(p, t); if (v !== prev) { e.push([t, v]); prev = v; } }
      }
    }
    else { this.smRun(sp, upto + 1); e = fromHist(sp.sm.oh, this.padProp() - 1); }
    if (this.auSink) this.auFlush(p, sp, k, from, upto, e, part, sh);
    if (!e) { this.waveBusy = (this.waveBusy || 0) | 1; gap(p, from, upto); continue; }       // too fast to log every edge
    if (padOI(sp.mode)) e = e.map(([t, v]) => [t, v ^ 1]);              // (the pad's O inversion)
    for (const [t, v] of e) ev.push([t, p, v]);
  }
  if (!ev.length) return;
  ev.sort((a, b) => a[0] - b[0]);
  // rebuild the log after the earliest of the pins' clocks, putting each edge into a full-port entry (a pin's bit only
  // in the entries after its own clock: the ones before have it already)
  from = Infinity; for (const p of pins) if (fr[p] < from) from = fr[p];
  const log = this.log;
  let i = log.length;
  while (i > 0 && log[i - 1].t > from) i--;
  const tail = log.splice(i);
  this.logRewritten = Math.min(this.logRewritten ?? Infinity, i);     // (entries from here on were rebuilt: a reader past here must read them again)
  const dr = this.pinsDrive || this.pinsDir;
  let base = i > 0 ? log[i - 1] : { o0: this.pinsOut[0], o1: this.pinsOut[1], d0: dr[0], d1: dr[1] };
  const lv = {};
  for (const p of pins) { const sp = this.smart[p], k = kindOf[p], f = fr[p]; lv[p] = (k === 'rb' ? this.rbOut(sp, f) : k === 'wave' ? this.waveLevel(sp, f + sh) : k === 'tx' ? this.txLevel(sp, f) : k === 'ss' ? this.ssLevel(sp, f) : k === 'oth' ? this.othLevel(p, f) : this.smLevel(sp, f + 1 - this.padProp())) ^ padOI(sp.mode); }
  const apply = (e, t) => { let o0 = e.o0, o1 = e.o1; for (const p of pins) { if (!(t > fr[p])) continue; const bit = 1 << (p & 31); if (p < 32) o0 = lv[p] ? (o0 | bit) >>> 0 : (o0 & ~bit) >>> 0; else o1 = lv[p] ? (o1 | bit) >>> 0 : (o1 & ~bit) >>> 0; } return { o0, o1 }; };
  let a = 0, b = 0;
  while (a < tail.length || b < ev.length) {
    if (b >= ev.length || (a < tail.length && tail[a].t <= ev[b][0])) { base = tail[a++]; const o = apply(base, base.t); log.push({ ...base, ...o }); }
    else { const [t, p, v] = ev[b++]; lv[p] = v; const o = apply(base, t); log.push({ t, s: this.seconds(t), o0: o.o0, o1: o.o1, d0: base.d0, d1: base.d1, l0: base.l0, l1: base.l1 }); }
  }
  // (the log rebuilt from its first entry is still whole: log0 says so to the Smart pin window's replay. Before v96 it
  // kept the old entry, and a window opened after the first flush of a waveform pin was never replayed from clock 0)
  if (i === 0 && tail.length && tail[0] === this.log0) this.log0 = log[0];
};

// writes to a waveform pin
// A waveform's description is about to change (WXPIN, WYPIN, DIR, WRPIN): its edges up to now go into the pin log
// first. The description only reaches back to the train before / its last change, so left to the next flush, the
// trace of a pulse or transition pin re-armed again and again - an SPI clock - had just its last two trains each
// time, and the edges before a WXPIN, a DIRL or a mode change were lost or redrawn by the new setting (v96)
// (v208: an async transmit pin too. Its words are kept as frames until the trace takes their edges, and a WRPIN or a
// reset by DIR empties the frames - a program that sets its TX pin up again before every byte, as fast_serial.spin2
// does, lost each byte's edges from the trace and the Scope unless a flush happened to fall in between)
P2.prototype.waveKeep = function (sp, t) { if (((sp.wv && sp.wv.run) || (sp.frames && sp.frames.length && ((sp.mode >>> 1) & 31) === 0x1E)) && t > this.waveAt[sp.pin] && t > (this.waveFlushed ?? 0)) this.flushWaves(t, sp.pin); };
P2.prototype.waveWriteX = function (pin, t) {
  const sp = this.smart[pin], wv = sp.wv;
  if (!wv) return;
  this.waveKeep(sp, t);
  this.waveCatch(pin, t);
  waveZ(this, sp, t);
  const m = wv.m, B = this.waveBase(sp);
  if (m === 0x06 || m === 0x07) {                  // WXPIN sets Z = X[31:16] << 16, low half cleared (pin_mod.sv: zd on wx && nco)
    // (the base period under way ends where it was going to, and the new one counts from there: xq[31:16] reloads
    // from the new X[15:0] only at its end - bench93 wx-nco, 1400 clocks to the next IN for 1000 -> 400 written 250
    // in. The periods restarted at the WXPIN until v111.) The output holds its level until that end.
    if (wv.run && t >= wv.t0) { const lv = this.waveLevel(sp, t), te = wv.t0 + (wSteps(wv, t) + 1) * wv.B; wv.lv0 = lv; wv.t0 = te - B; }
    else wv.t0 = t;
    wv.zr = ((sp.x >>> 16) << 16) >>> 0; wv.kr = 0; wv.B = B; wv.fresh = false;
  } else if (m === 0x09 && wv.run && t >= wv.t0 && B === wv.B) {
    // sawtooth PWM: the frame counter runs on and ends the frame where it EQUALS the frame length (pin_mod.sv
    // pwm_top). A new length above the count: this frame ends there. Below it: the counter goes on through 65535
    // and 0 up to it first (bench93 wx-pwm: 1000 -> 500 steps written at step 700 gave one frame of 65336 steps)
    const Fo = wv.F || 0x10000, Fn = ((sp.x >>> 16) & 0xFFFF) || 0x10000, j = Math.floor((t - wv.t0) / B), ctr = j % Fo + 1, ts = wv.t0 + j * B, fs0 = ts - (ctr - 1) * B;
    if (ctr <= Fn) { wv.t0 = fs0; wv.ro = null; }
    else { wv.ro = { ts, c0: ctr, y: this.pwmY(wv, fs0) }; wv.t0 = ts + (0x10000 - ctr + Fn + 1) * B; }
    wv.F = (sp.x >>> 16) & 0xFFFF;
  } else if (m === 0x08 || m === 0x09) { wv.F = (sp.x >>> 16) & 0xFFFF; if (B !== wv.B) { wv.t0 = t; wv.B = B; wv.ro = null; } }
  else if (B !== wv.B && wv.run && t >= wv.t0 && (m === 0x04 || m === 0x05)) {
    // pulses / transitions: the base period under way ends where it was going to; what is left of the train goes by
    // the new period from there (bench99 wx-pulse / wx-trans: 100 -> 40 gave 100, then 40s. Restarted at the WXPIN
    // until v113). The part before keeps its own period (B0, x0).
    const Bo = wv.B, te = wv.t0 + (wSteps(wv, t) + 1) * Bo, pls = m === 0x04, st = pls ? wv.ys : wv.ts, en = st + wv.cnt * Bo;
    if (wv.cnt && te > st) {
      const done = Math.min(wv.cnt, Math.round((te - st) / Bo));
      wv.ys0 = st; wv.cnt0 = done; wv.B0 = Bo; wv.x0 = wv.x; wv.e0 = done === wv.cnt ? (pls ? en : en - Bo) : 0;
      if (!pls) wv.lvl0 = (wv.lvl0 ^ (done & 1)) & 1;   // (lvl0: the level before the new part = after the old part's toggles)
      if (pls) wv.ys = te; else wv.ts = te;
      wv.cnt -= done;
    } else if (wv.cnt) { const st2 = te + (st - te) / Bo * B; if (pls) wv.ys = st2; else wv.ts = st2; }
    wv.t0 = te - B; wv.B = B;
  }
  else if (B !== wv.B) { wv.t0 = t; wv.B = B; }
  wv.x = sp.x >>> 0;
};
// A waveform pin's description (sp.wv) holds only from its last change, and the input smart pins reading it
// (counters, timers, SINC) catch up lazily (at RDPIN, DIR, ...) from the description as it is then: bring them up
// to clock t before it changes, or the edges before the change are lost (bench63: a pulse pin re-armed by WYPIN
// mid-train counted only its last train)
P2.prototype.waveCatch = function (pin, t) {
  const w = this.wireOf, src = s => s.q === pin || (w && w.get(s.q) === pin);
  for (const sp of this.smart) {
    if (sp.im && sp.im.run && (src(sp.im.A) || src(sp.im.B))) this.imAdvance(sp, t);
    if (sp.snc && (src(sp.snc.A) || src(sp.snc.B))) this.sncRun(sp, t);
  }
};
// pulses and transitions (pin_mod.sv tra): WYPIN only loads the count (zq), and the base period runs on. In the
// waveform's own time (as the pins show it) the new count is there from the first base period starting after clock
// t + PULSE_WY: the periods before it go by the old count. If the train is still running there, or would end right
// there, it goes on seamlessly with the new count; if it ended a period or more before, the new train starts there
// after a gap. bench77 on silicon (20 / 80 / 200 MHz: WYPIN swept across the base period for B = 3 .. 12, and a
// second WYPIN swept from inside a train to past its end, both modes): 9. (Before v92 a train's start used t + 2 and a
// re-arm t + 0, fitted to bench63's counts alone: a train with a short period started up to 2 periods early, bench16
// @ 20 MHz, and a WYPIN after a train's last period restarted it without the gap.)
P2.PULSE_WY = envN('P2_PULSE_WY', 9); P2.WAVE_BY_MODE = envN('P2_WAVE_BY_MODE', 1);
P2.WAVE_WY_ACK = envN('P2_WAVE_WY_ACK', 1); P2.WAVE_ACK_SEE = envN('P2_WAVE_ACK_SEE', 4);
P2.prototype.waveWriteY = function (pin, t) {
  const sp = this.smart[pin], wv = sp.wv, y = sp.y >>> 0;
  if (!wv) return;
  if (wv.m !== 0x08 && wv.m !== 0x09) this.waveKeep(sp, t);   // (a PWM keeps its duties: yh)
  this.waveCatch(pin, t);
  waveZ(this, sp, t);
  // pulses (pin_mod.sv): WYPIN only reloads the count (zq); the base period runs on, so a pulse under way finishes
  // its period and the new count follows seamlessly (bench63: re-armed mid-train, silicon's pulses never break)
  if (wv.m === 0x04 || wv.m === 0x05) {
    const pls = wv.m === 0x04, B = wv.B, s = pls ? wv.ys : wv.ts, e = s + wv.cnt * B;
    const nx = wv.t0 + (wSteps(wv, t + P2.PULSE_WY) + 1) * B;      // the first base period the new count is there for
    if (!wv.run) { if (pls) wv.cnt = 0; }
    else if (wv.cnt && nx <= e) {                                   // in the train, or where it would end: it goes on
      const k = Math.max(0, Math.round((nx - s) / B));              // (its periods / transitions before nx stay)
      if (!pls && k >= wv.cnt) wv.e0 = e - B;                       // (transitions: IN came with the old count's last one)
      if (!k) { if (pls) wv.ys = nx; else wv.ts = nx; }
      wv.cnt = k + y;
    } else {                                                        // none there: a new train from nx
      if (wv.cnt) { wv.ys0 = s; wv.cnt0 = wv.cnt; wv.B0 = 0; wv.e0 = pls ? e : e - B; if (!pls) wv.lvl0 = (wv.lvl0 ^ (wv.cnt & 1)) & 1; }
      if (pls) wv.ys = nx; else wv.ts = nx;
      wv.cnt = y;
    }
  }
  else if (wv.m === 0x06 || wv.m === 0x07) { const k = Math.max(wv.kr, wSteps(wv, t)); if (wv.run) wv.zr = this.ncoZ(wv, k); wv.kr = k; wv.y = y; wv.fresh = false; }
  else { const y0 = yhPush(wv.yh, t, y & 0xFFFF); if (y0 >= 0) { wv.y0 = y0; wv.yLost = wv.yh[0]; } }
};
P2.prototype.waveRun = function (pin, on, t) {
  const sp = this.smart[pin];
  if (!sp.wv) this.waveStart(pin, t);
  else { this.waveKeep(sp, t); this.waveCatch(pin, t); }
  const wv = sp.wv;
  if (on) { const keep = { zr: wv.zr }; this.waveStart(pin, t); if (sp.wv.m === 0x06 || sp.wv.m === 0x07) sp.wv.zr = keep.zr; sp.wv.run = true; sp.wv.fresh = true; }
  else {                                            // reset: output and IN low; pulses/transitions cancelled
    waveZ(this, sp, t + P2.WAVE_RST_LAG);          // (an event on the reset's own clock still loads the result register)
    wv.run = false; wv.cnt = 0;
    // (NCO frequency and NCO duty: Z[15:0] cleared, Z[31:16] kept - pin_mod.sv zl / zh, nco = %x011x. The duty mode
    // lost all of Z until v109: bench80's A source ran on in phase over DIRL / DIRH on silicon)
    if (wv.m === 0x06 || wv.m === 0x07) wv.zr = (wv.zr & 0xFFFF0000) >>> 0;
    if (wv.m === 0x08 || wv.m === 0x09) { wv.yh = [t, sp.y & 0xFFFF]; wv.y0 = 0; wv.yLost = undefined; }
  }
};

// ── smart-pin input modes %01011..%10111: quadrature, counting, timing and period measurement ──────────────
// A lazy clock-by-clock model: the pin's A and B inputs are followed edge to edge (whole quiet stretches at
// once) whenever the cog looks at IN, Z or the pin. Timings fitted to silicon (bench3, Nov 2026; 20 and 200 MHz).
const INMODE = new Set([0x0B, 0x0C, 0x0D, 0x0E, 0x0F, 0x10, 0x11, 0x12, 0x13, 0x14, 0x15, 0x16, 0x17]);
// Fitted to bench3 on silicon (two identical runs, 20 and 200 MHz): S input delay; START clocks from DIRH to the first
// sampled clock; INL from an event to IN/Z showing it; ZL one more for live edge counts; HD %01111 samples a clock
// later; WSTART/WQ where the first X-clock window starts (quadrature apart); ZLEAD quadrature's periodic Z shows
// that much before its IN; TO the timeout fires a clock after X.
const IM_CFG = (typeof globalThis !== "undefined" && globalThis.IM_CFG) || { S: 0, START: 4, INL: 1, ZL: 1, WSTART: 4, WQ: 4, ZLEAD: 4, HD: 1, TO: 1 };
const ZMAX = 0x80000000;
P2.prototype.isInMode = function (sp) { return !!sp.mode && INMODE.has((sp.mode >>> 1) & 31); };
// the source pin and inversion of the A (sel 0) or B (sel 1) input
P2.prototype.inSrc = function (pin, sel) {
  const sp = this.smart[pin], a = (sp.mode >>> (sel ? 24 : 28)) & 15;
  const off = [0, 1, 2, 3, 0, -3, -2, -1][a & 7];
  const q = (pin + off) & 63, f = (sp.mode >>> 21) & 7;
  // (f: the input filter, FFF = %1ff - a smart mode's A and B go through it as a plain pin's IN does, pin.sv;
  // bench93 filt-smart: a counter behind filt1 missed 40-clock pulses and timed a 110-clock one as 96. Raw until v111)
  // (lg: FFF = %001 / %010 / %011 - the A a smart mode gets is A AND / OR / XOR B, pin.sv a_log; bench99 logic-smart:
  // a rise counter on A AND B counted nothing with B low. B itself stays B. Raw A until v113)
  const src = { q, inv: (a >>> 3) & 1, hop: 0, f: f >= 4 ? f & 3 : -1, mode: sp.mode >>> 0 };
  if (!sel && f >= 1 && f <= 3) { src.lg = f; const b = (sp.mode >>> 24) & 15; src.b = { q: (pin + [0, 1, 2, 3, 0, -3, -2, -1][b & 7]) & 63, inv: (b >>> 3) & 1, hop: 0, f: -1, mode: sp.mode >>> 0 }; }
  return src;
};
P2.FILT_SM = envN('P2_FILT_SM', 0); P2.SYNC_PAD = envN('P2_SYNC_PAD', 1);
P2.prototype.inLevel = function (src, t) {
  if (src.f >= 0) {
    const raw = x => this.levelAt(src.q, x - IM_CFG.S - (src.d || 0) - src.hop * this.padProp()) ^ src.inv, tt = t + P2.FILT_SM;
    return this.filtOf(src.f).P >= 4096 ? this.filtLong(src, raw, tt, src.f) : this.filtAt(raw, tt, src.f);
  }
  const av = this.levelAt(src.q, t - IM_CFG.S - (src.d || 0) - src.hop * this.padProp()) ^ src.inv;
  if (!src.lg) return av;
  const bv = this.levelAt(src.b.q, t - IM_CFG.S - (src.d || 0)) ^ src.b.inv;
  return src.lg === 1 ? av & bv : src.lg === 2 ? av | bv : av ^ bv;
};
// the first clock in (from, to] at which src's level differs from its level at from (or null)
P2.prototype.inNext = function (src, from, to) {
  if (to <= from) return null;
  if (src.lg) {                                        // (A op B: where either changes)
    const ra = src.rawA || (src.rawA = Object.assign({}, src, { lg: 0, b: null, rawA: null })); src.b.d = src.d;
    const v0 = this.inLevel(src, from);
    for (let cur = from, g = 0; cur < to && g < 100000; g++) {
      const na = this.inNext(ra, cur, to), nb = this.inNext(src.b, cur, to), c = Math.min(na === null ? Infinity : na, nb === null ? Infinity : nb);
      if (c === Infinity) return null;
      if (this.inLevel(src, c) !== v0) return c;
      cur = c;
    }
    return null;
  }
  if (src.f >= 0) {                                    // (filtered: its output only changes at the filter's steps, within a few of them of a raw change)
    const rs = src.rawSrc || (src.rawSrc = Object.assign({}, src, { f: -1, rawSrc: null })), { taps, P, ph } = this.filtOf(src.f);
    const o = (P === 1 ? P2.FILT_OUT0 : P2.FILT_OUT) - P2.FILT_SM, v0 = this.inLevel(src, from), span = (taps + 2) * P + 8;
    for (let cur = Math.floor(from), g = 0; cur < to && g < 1e6; g++) {
      const lim = Math.min(to, cur + span);
      let x = cur + 1; x += (((ph + P2.FILT_PH + o - x) % P) + P) % P;
      for (; x <= lim; x += P) if (this.inLevel(src, x) !== v0) return x;
      if (lim >= to) return null;
      const nr = this.inNext(rs, lim - span, to);
      if (nr === null) return null;
      cur = Math.max(lim, nr - 4);
    }
    return null;
  }
  const q = src.q, S = IM_CFG.S + (src.d || 0), v0 = this.inLevel(src, from), cand = [];
  if (this.sources && this.sources[q] && !(this.circ && this.circ.pinNode[q] !== -3) && !this.smart[q].mode) {   // (a plain pin with an analog source: clock by clock)
    for (let c = Math.floor(from) + 1; c <= to; c++) if (this.inLevel(src, c) !== v0) return c;
    return null;
  }
  {                                                    // (the pin, or the one wired to it, moving on its own between pin writes: OTHER noise, a dithering or waveform-driven DAC: clock by clock)
    const cfg = this.pinCfg || this.buildPinCfg(), dyn = p => p !== undefined && p !== null && (((cfg.othDyn[p >> 5] >>> (p & 31)) & 1) || cfg.dacDynM[p]);
    if ((dyn(q) || dyn(this.wireOf && this.wireOf.get(q))) && !(this.circ && this.circ.padOf[q] >= 0)) {
      const y = this.wireOf && this.wireOf.get(q), dp = dyn(q) ? q : y;
      const cd = cfg.dacDynM[dp] ? this.dacCand(dp, from - S - 4, to - S + 4) : null;   // (a PWM dither: its change points only)
      if (cd) { let last = -Infinity; for (const x of cd) for (let k = -2; k <= 4; k++) { const c = x - 1 + S + k; if (c > last && c > from && c <= to) { last = c; if (this.inLevel(src, c) !== v0) return c; } } return null; }
      for (let c = Math.floor(from) + 1; c <= to; c++) if (this.inLevel(src, c) !== v0) return c;
      return null;
    }
  }
  if (this.circ && this.circ.padOf[q] >= 0) {          // (a pad pin's IN: its flips, a few distinct clocks at a time, until one changes it)
    for (let cur = from - S - 3; cur < to - S + 3;) {
      const xs = []; if (!this.padCross(q, cur, to - S + 3, xs, 16)) return null;
      for (const x of xs) for (let k = -1; k <= 3; k++) { const c = Math.ceil(x + S + k); if (c > from && c <= to && this.inLevel(src, c) !== v0) return c; }
      cur = xs[xs.length - 1];
    }
    return null;
  }
  const waveOf = p => { const s = this.smart[p]; return s.wv && s.wv.run && this.isWave(s) && ((s.mode >>> 6) & 1) ? s : null; };
  for (const p of [q, this.wireOf && this.wireOf.get(q)]) {
    if (p === undefined || p === null) continue;
    const ws = waveOf(p);
    if (ws) {                                          // waveform edges (in its own time: engine time ≈ wave time - 1 + S + hops)
      let a = from - S - 2, end = to - S + 3;
      while (a < end) {
        const b = Math.min(end, a + 512 * ws.wv.B), e = this.waveEdges(ws, a, b, 4096);
        const cw = [];
        if (e === null) { for (let c = Math.floor(a) + 1; c <= b; c++) cw.push(c - 1 + S); }
        else for (const [te] of e) for (let k = -2; k <= 4; k++) cw.push(te - 1 + S + k);
        // (stop at the first stretch with a change in it - not at one whose only edges are the one `from` stands on:
        // that ended the search, and a counter saw one pulse of a train with long gaps. bench93 pwm-edge, v112)
        if (cw.some(c0 => { const c = Math.ceil(c0); return c > from && c <= to && this.inLevel(src, c) !== v0; })) { for (const c0 of cw) cand.push(c0); break; }
        a = b;
      }
    }
  }
  if (this.circ) for (const p of [q, this.wireOf && this.wireOf.get(q)]) if (p !== undefined && p !== null && this.circ.pinNode[p] >= 0) {
    const xs = []; if (this.circ.padOf[p] >= 0) this.padCross(p, from - S - 3, to - S + 3, xs, 4); else this.bbCross(p, from - S - 3, to - S + 3, 1, xs);
    for (const x of xs) for (let k = -1; k <= 3; k++) cand.push(x + S + k);
  }
  // cog-driven / outside changes from the pin log
  const L = this.log, lo = from + S, hi = to + S;
  let i = L.length;
  if (this.logUns) while (i > 0 && L[i - 1].t > lo) i--;
  else { let a = 0; while (a < i) { const m = (a + i) >>> 1; if (L[m].t <= lo) a = m + 1; else i = m; } }   // (the first entry after lo: a binary search, as logAt)
  for (; i < L.length && L[i].t <= hi; i++) for (let k = -1; k <= 3; k++) cand.push(L[i].t - S + k);
  cand.sort((x, y) => x - y);
  for (const c0 of cand) { const c = Math.ceil(c0); if (c > from && c <= to && this.inLevel(src, c) !== v0) return c; }
  return null;
};
P2.prototype.imStart = function (pin, t) {
  const sp = this.smart[pin], m = (sp.mode >>> 1) & 31;
  // (level-counting, %01111, counts from a clock sooner: bench78's pin held high reads 1 two clocks after DIRH, 100
  // after a WAITX #100; bench3's started low, so it couldn't tell)
  const A = this.inSrc(pin, 0), B = this.inSrc(pin, 1), t0 = t + IM_CFG.START - (m === 0x0F ? P2.IM_HS : 0);
  if (m === 0x0F) A.d = B.d = IM_CFG.HD || 0;          // level-counting samples a clock later
  const ws = t + (m === 0x0B && IM_CFG.WQ !== undefined ? IM_CFG.WQ : (IM_CFG.WSTART ?? IM_CFG.START));
  const im = sp.im = { m, pin, A, B, tp: t0, a: 0, b: 0, run: true, acc: 0, cnt: 1, tcnt: 0, ecnt: 0, ws, lastEv: -Infinity, ack: -Infinity, ackP: -Infinity,
    inPer: false, nper: 0, pacc: 0, td: ws + (sp.x >>> 0), z: 0, zh: [], px: sp.x >>> 0 };
  im.a = this.inLevel(A, t0); im.b = this.inLevel(B, t0);
  // (%01111, counting A's high clocks: held in reset the accumulator is 0 + this clock's step - 1 with A high - and the
  // count goes on from that. bench78 "dirh 7": RDPIN two clocks after DIRH reads 1, with A high, while 100 clocks on
  // it reads 100 - not a count that started a clock sooner, which IM_HS = 1 made of it until v119. imIdleZ: in reset)
  if (m === 0x0F) im.acc = (im.a ? 1 : 0) - ((sp.tmc & 1) && im.b ? 1 : 0);
  if (m >= 0x10 && m <= 0x12) sp.z = 1; else if (m === 0x0F) sp.z = im.acc >>> 0; else sp.z = 0;
  if (m === 0x12 && (sp.tmc & 4)) im.z = 1;
  im.zh.push({ c: -Infinity, z: sp.z, r: 0 });
};
// Z as it stood at clock c (RDPIN/RQPIN see it a little late)
P2.prototype.imZ = function (sp, c) {
  const h = sp.im.zh;
  for (let i = h.length - 1; i >= 0; i--) if (h[i].c <= c) return (h[i].r ? h[i].z + h[i].r * (c - h[i].c) : h[i].z) >>> 0;
  return h.length ? h[0].z : sp.z;
};
P2.prototype.imRead = function (sp, t) {
  if (!sp.im) return;
  if (!sp.im.run) return;
  this.imAdvance(sp, t - IM_CFG.INL);
  const live = sp.im.m <= 0x0E && !(sp.x >>> 0);        // live edge counts are read a clock late (%01111 samples a clock later instead)
  const lead = (sp.im.m === 0x0B || IM_CFG.ZLALL) && sp.im.m <= 0x0F && (sp.x >>> 0) ? (IM_CFG.ZLEAD || 0) : 0;
  if (lead) this.imAdvance(sp, t - IM_CFG.INL + lead);
  sp.z = this.imZ(sp, t - IM_CFG.INL - (live ? (IM_CFG.ZL || 0) : 0) + lead);
};
const imHist = (im, e) => { const h = im.zh; const l = h[h.length - 1]; if (l && l.c === e.c) h[h.length - 1] = e; else h.push(e); if (h.length > 96) h.splice(0, 32); };
P2.prototype.imIdleZ = function (pin, t) { const sp = this.smart[pin], a = this.inLevel(this.inSrc(pin, 0), t - 2), b = this.inLevel(this.inSrc(pin, 1), t - 2); return ((a ? 1 : 0) - ((sp.tmc & 1) && b ? 1 : 0)) >>> 0; };
P2.prototype.imStop = function (pin) {
  const sp = this.smart[pin]; if (!sp.im) return;
  const m = sp.im.m;
  sp.im.run = false;
  sp.z = (m >= 0x10 && m <= 0x12) ? 1 : 0;
};
// one clock of a mode with the new input levels na, nb
P2.prototype.imClock = function (sp, im, c, na, nb) {
  // (the counters' period is the one in force since the last reload: a WXPIN on a running pin takes effect at the
  // next one - pin_mtr.sv, bench89 wx-running)
  const m = im.m, X = m <= 0x0F ? im.px : sp.x >>> 0, Y = sp.tmc | 0;
  const aRise = !im.a && na, bRise = !im.b && nb, aEdge = im.a !== na, bEdge = im.b !== nb;
  const ev = () => { im.lastEv = c; };
  if (m >= 0x0B && m <= 0x0F) {
    let add = 0;
    if (m === 0x0B) { if (aEdge && !bEdge) add = (na !== im.b) ? 1 : -1; else if (bEdge && !aEdge) add = (nb === im.a) ? 1 : -1; }
    // (B at A's rise is B a clock earlier: pin_mtr.sv; bench89 - A and B on one pin never count up, %01101 counts down)
    else if (m === 0x0C) add = aRise && im.b ? 1 : 0;
    else if (m === 0x0D) add = aRise ? (im.b ? 1 : -1) : 0;
    else if (m === 0x0E) add = (aRise ? 1 : 0) - ((Y & 1) && bRise ? 1 : 0);
    else add = (na ? 1 : 0) - ((Y & 1) && nb ? 1 : 0);
    if (X && c - im.ws >= X) { if (IM_CFG.BINC) { sp.z = (im.acc + add) >>> 0; im.acc = 0; } else { sp.z = im.acc >>> 0; im.acc = add; } im.ws = c; im.px = sp.x >>> 0; ev(); }
    else im.acc += add;
    if (!X) sp.z = im.acc >>> 0;
  } else if (m === 0x10) {
    if (aEdge) { sp.z = Math.min(im.cnt, ZMAX) >>> 0; im.st = im.a ? 1 : 0; im.cnt = 1; ev(); } else im.cnt++;
  } else if (m === 0x11) {
    if (aRise) im.cnt = 1; else if (im.a && na) im.cnt++;
    if (im.a && !na) { sp.z = Math.min(im.cnt, ZMAX) >>> 0; ev(); }
  } else if (m === 0x12) {
    const s = Y & 3, hit = s === 0 ? na : s === 1 ? aRise : aEdge;
    if (Y & 4) {                                       // timeout on X clocks without an A high/rise/edge
      // a timeout due on the same clock as an input event still fires (bench6, 20 MHz)
      // (with A still, the timeouts repeat X + 1 clocks apart: pin_mtr.sv, bench89 - 61 for X = 60; X apart until v111)
      if (X && c >= im.td + (IM_CFG.TO || 0)) { ev(); im.td = c + X + 1 - (IM_CFG.TO || 0); }
      if (hit) { im.z = 1; im.td = c + X; } else im.z = Math.min(im.z + 1, ZMAX);
      sp.z = im.z >>> 0;
    } else {
      im.tcnt++;
      if (hit && ++im.ecnt >= (X || 4294967296)) { sp.z = Math.min(im.tcnt, ZMAX) >>> 0; im.tcnt = 0; im.ecnt = 0; ev(); }
    }
  } else {                                             // period modes: A rise/edge starts a period, B rise/edge ends it
    const aHit = (Y & 2) ? aEdge : aRise, bHit = (Y & 1) ? bEdge : bRise;
    if (im.inPer && bHit) {
      im.inPer = false; im.nper++;
      if (m <= 0x14) { if (im.nper >= (X || 4294967296)) { sp.z = Math.min(im.pacc, ZMAX) >>> 0; im.pacc = 0; im.nper = 0; ev(); } }
      else if (c - im.ws >= (X || 4294967296)) { sp.z = Math.min(m === 0x17 ? im.nper : im.pacc, ZMAX) >>> 0; im.pacc = 0; im.nper = 0; im.ws = c; ev(); }
    }
    if (!im.inPer && aHit) { im.inPer = true; im.tmd = na; }
    if (im.inPer) im.pacc += (m === 0x14 || m === 0x16) ? (na === im.tmd ? 1 : 0) : (m === 0x17 ? 0 : 1);
  }
  im.a = na; im.b = nb;
};
// clocks with steady inputs, all at once
P2.prototype.imQuiet = function (sp, im, n) {
  if (n <= 0) return;
  const m = im.m, Y = sp.tmc | 0, a = im.a, b = im.b;
  if (m === 0x0F) {
    const r = (a ? 1 : 0) - ((Y & 1) && b ? 1 : 0);
    if (!(sp.x >>> 0) && r) imHist(im, { c: im.tp + 1, z: (im.acc + r) >>> 0, r });
    im.acc += n * r; if (!(sp.x >>> 0)) sp.z = im.acc >>> 0;
  }
  else if (m === 0x10) im.cnt += n;
  else if (m === 0x11) { if (a) im.cnt += n; }
  else if (m === 0x12) {
    if (Y & 4) { const s = Y & 3; if (s === 0 && a) { im.z = 1; im.td = im.tp + n + (sp.x >>> 0); } else { imHist(im, { c: im.tp + 1, z: (im.z + 1) >>> 0, r: 1 }); im.z = Math.min(im.z + n, ZMAX); } sp.z = im.z >>> 0; }
    else { im.tcnt += n; if ((Y & 3) === 0 && a) { /* highs count every clock: handled clock by clock */ } }
  } else if (m >= 0x13 && im.inPer) im.pacc += (m === 0x14 || m === 0x16) ? (a === im.tmd ? n : 0) : (m === 0x17 ? 0 : n);
  im.tp += n;
};
// (v234, bench54-20 "logic keeper": inNext names the clocks at which a source's level changes from what its description holds NOW -
// a source pin whose mode was changed since the counter last looked (a pad set floating, then made a keeper) has no
// such clock in it, though its level is another. The change was then met only at the span's LAST clock - a rise
// counted 4,000 clocks late, behind the RDPIN that should have had it. So where inNext finds nothing and the level
// at the span's end is not the one held, the change is looked for: the first clock with the other level.)
P2.prototype.imFind = function (src, held, from, to) {
  if (!src || to <= from || !!this.inLevel(src, to) === !!held) return null;
  if (!!this.inLevel(src, from + 1) !== !!held) return from + 1;
  let lo = from + 1, hi = to;                          // (lo: still the held level; hi: the other)
  while (hi - lo > 1) { const m = Math.floor((lo + hi) / 2); if (!!this.inLevel(src, m) === !!held) lo = m; else hi = m; }
  return hi;
};
// bring a pin's mode up to clock t
P2.prototype.imAdvance = function (sp, t) {
  const im = sp.im;
  if (!im || !im.run) return;
  t = Math.floor(t);
  const X = sp.x >>> 0, Y = sp.tmc | 0, m = im.m;
  let guard = 0;
  while (im.tp < t && guard++ < 1e7) {
    // the next clock that needs looking at: an input change or a timer
    let nx = t;
    let na = this.inNext(im.A, im.tp, nx); if (na === null && P2.IM_FIND) na = this.imFind(im.A, im.a, im.tp, nx); if (na !== null) nx = Math.min(nx, na);
    let nb = this.inNext(im.B, im.tp, nx); if (nb === null && P2.IM_FIND) nb = this.imFind(im.B, im.b, im.tp, nx); if (nb !== null) nx = Math.min(nx, nb);
    if (m <= 0x0F && im.px) nx = Math.min(nx, Math.max(im.tp + 1, im.ws + im.px));
    if (m === 0x12 && (Y & 4) && X) nx = Math.min(nx, Math.max(im.tp + 1, im.td + (IM_CFG.TO || 0)));
    if (m === 0x12 && !(Y & 4) && (Y & 3) === 0 && im.a) nx = im.tp + 1;   // counting highs: clock by clock
    if (m >= 0x15 && im.inPer) { /* the X-clock threshold only matters at a B event */ }
    this.imQuiet(sp, im, nx - 1 - im.tp);
    const c = im.tp + 1;
    this.imClock(sp, im, c, this.inLevel(im.A, c), this.inLevel(im.B, c));
    im.tp = c;
    imHist(im, { c, z: sp.z >>> 0, r: 0 });
  }
};

// ── SMPS %01010: sawtooth PWM with feedback (pin_mod.sv, pwm_vi). X[15:0] = base period, X[31:16] = frame (counts
// 1..frame), Y[15:0] = duty, taken at each frame start. A high when a frame ends stalls the restart (voltage limit);
// B high at any clock ends the pulse until the next frame (current limit). It depends on its inputs, so it is
// stepped (lazily, base period by base period, and at B edges) in the same time frame as the waveform modes.
const isSmps = sp => !!sp.mode && ((sp.mode >>> 1) & 31) === 0x0A && ((sp.mode >>> 18) & 7) !== 5;
const SM_IN = -5;                 // IN rises this many clocks from the frame start (as for sawtooth PWM)
P2.prototype.smStart = function (pin, t) {
  const sp = this.smart[pin], B = (sp.x & 0xFFFF) || 0x10000, run = !this.inReset(pin), t0 = Math.floor(t) + WAVE_LAG[0x09];
  sp.sm = { run, t0, B, F: (sp.x >>> 16) & 0xFFFF, yq: sp.y & 0xFFFF, ycur: sp.y & 0xFFFF, zlo: 1, sq0: 0, c: t0, nt: t0 + B,
    A: this.inSrc(pin, 0), Bi: this.inSrc(pin, 1), q: [], out: 0, oh: [[-Infinity, 0]] };
  if (run) { const o = sp.sm.ycur >= 1 ? 1 : 0; sp.sm.out = o; sp.sm.oh.push([t0, o]); }
};
P2.prototype.smCmd = function (sp, t, kind, v) { if (sp.sm && sp.sm.run) { this.smRun(sp, t); sp.sm.q.push({ t: Math.floor(t) + WAVE_LAG[0x09], kind, v: v >>> 0 }); } };
P2.prototype.smRun = function (sp, T) {
  const s = sp.sm; if (!s || !s.run || s.busy) return;
  s.busy = 1;
  T = Math.floor(T);
  // A and B as the machine samples them: fitted to bench16 on silicon (20 and 200 MHz)
  const lagA = globalThis.SM_ALAG !== undefined ? globalThis.SM_ALAG : 5 - this.padProp(), lagB = globalThis.SM_BLAG !== undefined ? globalThis.SM_BLAG : 4;
  while (s.c <= T) {
    const c = s.c;
    if (s.q.length) { const keep = []; for (const m of s.q) { if (m.t > c) { keep.push(m); continue; } if (m.kind === 'wx') { s.F = (m.v >>> 16) & 0xFFFF; s.B = (m.v & 0xFFFF) || 0x10000; } else s.yq = m.v & 0xFFFF; } s.q = keep; }
    const b0 = this.inLevel(s.Bi, c - lagB);
    let next = 0;
    if (c === s.nt - 1) {                                   // a base period ends
      const a0 = this.inLevel(s.A, c - lagA), top = s.zlo === s.F;
      if (top && !a0) { next = 1; sp.z = ((s.F << 16) | s.zlo) >>> 0; s.zlo = 1; s.ycur = s.yq; this.setFlag(sp, 1, c + 1 + SM_IN); }
      else if (!top) s.zlo = (s.zlo + 1) & 0xFFFF;
      s.nt = c + 1 + s.B;
    }
    s.sq0 = (!next && s.sq0) || b0 ? 1 : 0;
    const out = !s.sq0 && s.ycur >= s.zlo ? 1 : 0;
    if (out !== s.out) { s.out = out; s.oh.push([c + 1, out]); if (s.oh.length > 4096) s.oh.splice(1, 2048); }
    // skip ahead to the next base-period end, B edge or command
    let to = Math.min(T, s.nt - 2);
    if (s.q.length) to = Math.min(to, Math.min(...s.q.map(m => m.t)) - 1);
    if (!s.sq0 && to > c) { const nb = this.inNext(s.Bi, c + 1 - lagB, to - lagB); if (nb !== null) to = Math.min(to, nb + lagB - 1); }
    s.c = Math.max(c + 1, to + 1);
  }
  s.busy = 0;
};
P2.prototype.smLevel = function (sp, t) {
  const s = sp.sm; if (!s || !s.run) return 0;
  this.smRun(sp, t);
  const h = s.oh; for (let i = h.length - 1; i >= 0; i--) if (h[i][0] <= t) return h[i][1];
  return 0;
};
// ── ADC pads and SINC smart pins ─────────────────────────────────────────────────────────────────────────────
// A pin with WRPIN P[12:10] (bits 20:18) = %100 is in ADC mode: its read state is the pad's sigma-delta bitstream,
// whose density follows the selected input (P[9:7], bits 17:15: %000 GIO, %001 VIO (calibration), %010 FLOAT,
// %011 the pin at 1x, %100..%111 the pin at 3.16x / 10x / 31.6x / 100x around VIO/2). Each ADC measures only its own
// pin's voltage: it is analog, in the pad, ahead of any smart-pin logic (Chip Gracey); the smart pin's A/B selectors
// only pick whose IN (bitstream) a smart pin reads. FLOAT was the B
// pin until a late silicon change disconnected it (it put noise into the A conversions, Chip Gracey): the ADC now
// measures nothing and reads its own midpoint, the density of VIO/2 at 1x (P_ADC_FLOAT, for the floating bias point).
// The analog part is an ideal first-order modulator without noise, its density fitted to Chip's P2 Edge (bench20):
// density = 0.507 + gain × 0.6552 × (V − VIO/2) / VIO, clipped to 0 … 1 (GIO reads 17.9% ones, VIO 83.5%; a SINC2
// conversion of 8192 clocks gives 2940 / 13674 there, as silicon does within a count or two). A pin's voltage is
// what drives it (a digital output 0 / 3.3 V, a DAC level), else the value set by setAnalog (default VIO/2).
// Measured on Chip's P2 Edge, bench48 (16-bit DAC sweeps through a jumper, 200 MHz): the gains are 3.17x / 9.72x /
// 29.6x / 80.9x (not 3.16 / 10 / 31.6 / 100), and the density at VIO/2 stays near 50.7% at every gain (a duty offset
// after the gain stage, not one at the input): 50.70 / 50.70 / 50.61 / 50.39 / 49.79% for 1x .. 100x.
// (v81: bench48 read through P0's 990R DAC, so those gains include the input's own load (bench68: Rin 380k / 46k / 17.5k
// / 5.6k), which the simulator now models separately: the gains themselves are bench48's x (Rin + 990) / Rin, 3.175 /
// 9.928 / 31.26 / 95.19, close to the nominal 3.16 / 10 / 31.6 / 100. A 990R source reads as bench48 did.)
const ADC_GAIN = [1, 1, 1, 1, 3.167 * 380990 / 380e3, 9.719 * 46990 / 46e3, 29.59 * 18490 / 17.5e3, 80.89 * 6590 / 5.6e3], ADC_MID = 0.507, ADC_SLOPE = 0.6552;
const ADC_MIDS = [ADC_MID, ADC_MID, ADC_MID, ADC_MID, 0.5070, 0.5061, 0.5039, 0.4979];
// A pin in ADC mode can still be driven (PAD_IO.sv: ADC mode keeps the HHH / LLL drive of logic mode, M6 = P[14]
// inverts OUT). Enabled by DIR with the smart pin off, by TT bit 0 (P[6]) with it on (pin.sv pad_dir: a SINC / scope
// smart pin with TT = %00 leaves the pad undriven); the level is OUT. Strengths fitted from bench48 against P0's
// 990-ohm DAC: fast ~15 ohms, '1k5' 1308, '15k' 13300, '150k' 140k ohms; '1mA' 0.758 mA, '100uA' 108 uA, '10uA' 9.7 uA.
// (the 1 mA drive: 1.08 mA, turning resistive, 1.19k to its rail, below ~1.29 V of headroom: bench61's static I-V points,
// the drive against a 990R / 124R DAC at 9 levels, high and low, at 20 / 80 / 200 MHz: rms 46 counts, the most (137) at
// the knee, where silicon's curve is round; bench48's 0.758 mA into the DAC with 0.9 V; bench59's 1 mA edges exact at
// 200 MHz with it. v62 had 1.38 mA, fitted from bench59's edges alone. rk: that resistance)
// bench61 also showed the drives are the same in the logic modes as in ADC mode (every strength, both levels), and that
// the 100 uA drive has the same kind of knee: 111 uA, like 7.4k to its rail within ~0.8 V of it (rms 7 counts, max 26;
// as a pure current source it was 180 counts off near the rail). (10 uA: its 12 mV into a 990R DAC can't fix it better
// than bench59's edges, which pass with 9.7 uA.)
// id: the current while the node moves (the pads' solver: edges), where it differs from the static i (bench69, v81: with
// the node C refitted, 100 uA's edges on a bare pin and on the jumpered pair alike are ~6% fast at every level with 111
// uA, right with ~104 uA; 10 uA's ~2% with 10.5, ~10.3. The 1 mA drive's edges fit its static current.)
const ADC_DRIVE = [{ r: 15 }, { r: 1308 }, { r: 13300 }, { r: 140000 }, { i: envN('P2_I_1MA', 1.08e-3), rk: envN('P2_RK_1MA', 1190) },
  { i: envN('P2_I_100UA', 111e-6), rk: envN('P2_RK_100UA', 7400), id: envN('P2_ID_100UA', 104e-6) }, { i: envN('P2_I_10UA', 10.5e-6), rk: envN('P2_RK_10UA', 48000), id: envN('P2_ID_10UA', 10.3e-6) }, null];
// (10 uA, bench67: 10.4 uA at 1.8 V of headroom, 11.1 at 3.1 V (taken as 10.5), turning into 48k within ~0.5 V of
// its rail - six static lines against P2's ADC input / 150k / 15k agree within 3k - which stretches its edges' last
// levels 2-4x, as silicon's. Was a pure 9.7 uA, fitted to bench59's edges, whose node C the sim has ~4% low.)
// A DAC pin's output resistance and open-circuit full scale by P[9:8] (bench60: each mode's levels and its output
// resistance against P2's 1k5 / 15k / 100 uA drives, read by P2's ADC through the P0-P2 jumper): the datasheet's
// 990R/3.3V, 600R/2.0V, 124R/3.3V, 75R/2.0V are 990 / 573 / 110 / 67 ohms and 3.300 / 1.884 / 3.300 / 1.992 V on
// silicon (the 2 V modes behave as the 3.3 V ladders with a shunt to GND: 990 || 1.32k, 110 || 168), linear within
// a few mV. (990 is bench48's value, the reference the drive strengths were fitted against.)
const DAC_R = [990, 573, 110, 67], DAC_FS = [3.3, envN('P2_DAC_FS_600', 1.884), 3.3, envN('P2_DAC_FS_75', 1.992)];
P2.DAC_R = DAC_R; P2.DAC_FS = DAC_FS;
// ── can the HDMI pins carry a streamer's TMDS bits? (the HDMI monitor shows a picture only if so) ───────────────────
// An HDMI receiver terminates each line with 50 ohms to 3.3 V, so a pin's edges are fast whatever drives it (tau =
// (R || 50) x C, under a ns); what matters is that the pin follows OUT (the streamer's bits) and swings enough at the
// termination: at least HDMI_SWING per pin (75 mV: 150 mV differential, a receiver's minimum). Logic drives: fast and
// 1k5 do (~120 mV for 1k5), 15k / 150k / 1 mA / 100 uA / 10 uA / float don't. DAC modes: BIT_DAC switched by OUT
// (TT = %10), any of the four DACs, with nibbles far enough apart ($F7 at 990R: ~85 mV). Checked per frame (free).
// Returns null, or why not: 'P8, P9: not driven (DIR low)' (pins grouped by reason; '; ' between reasons).
const HDMI_TERM = 50, HDMI_SWING = envN('P2_HDMI_SWING', 0.075);
const DRV_NAME = ['fast', '1k5', '15k', '150k', '1 mA', '100 uA', '10 uA', 'float'];
P2.prototype.hdmiPinsProblem = function (base) {
  const drv = this.pinsDrive || this.pinsDir, why = new Map();
  const atTerm = (vs, r) => (vs * HDMI_TERM + 3.3 * r) / (r + HDMI_TERM);     // a Thevenin source into 50 ohms to 3.3 V
  const drvV = (k, hi) => { const d = ADC_DRIVE[k]; if (!d) return 3.3; if (d.r) return atTerm(hi ? 3.3 : 0, d.r); return hi ? 3.3 : Math.max(0, 3.3 - d.i * HDMI_TERM); };
  for (let k = 0; k < 8; k++) {
    const p = (base + k) & 63, m = (this.smart[p].mode || 0) >>> 0, s = (m >>> 1) & 31, tt = (m >>> 6) & 3;
    let w = null;
    if (!((drv[p >> 5] >>> (p & 31)) & 1)) w = s ? 'not driven (a smart mode is on and TT bit 0 is low)' : 'not driven (DIR low)';
    else if (s && smDrive(m)) w = `smart pin mode %${s.toString(2).padStart(5, '0')} drives the pin, not the streamer`;
    else if (((m >>> 18) & 7) === 5) {                                          // DAC mode
      const R = (m >>> 16) & 3, fs = DAC_FS[R], hi = (m >>> 12) & 15, lo = (m >>> 8) & 15;
      if (s >= 1 && s <= 3) w = 'a smart DAC mode (noise / dither) sets its level, not OUT';
      else if (!s && tt === 0) w = 'DAC mode with TT = %00 puts out a fixed level, not OUT (BIT_DAC needs TT = %10)';
      else if (!s && tt === 1) w = 'DAC mode with TT = %01 puts out a cog\'s DAC channel, not OUT (BIT_DAC needs TT = %10)';
      else if (!s && tt === 3 && !(p & 1)) w = 'BIT_DAC with TT = %11 follows OTHER (noise on an even pin), not OUT';
      else if (Math.abs(atTerm(fs * hi * 17 / 255, DAC_R[R]) - atTerm(fs * lo * 17 / 255, DAC_R[R])) < HDMI_SWING)
        w = `BIT_DAC levels $${hi.toString(16).toUpperCase()} / $${lo.toString(16).toUpperCase()} are too close to swing the line`;
    } else if (othOn(m) && !(p & 1)) w = 'TT = %1x puts out OTHER (noise on an even pin), not OUT';
    else {
      const h = padStr(m, 1), l = padStr(m, 0);
      if (Math.abs(drvV(h, 1) - drvV(l, 0)) < HDMI_SWING) w = `the ${h === l ? DRV_NAME[h] : DRV_NAME[h] + ' / ' + DRV_NAME[l]} drive is too weak to swing the line (use fast or 1k5, or BIT_DAC)`;
    }
    if (w) { if (!why.has(w)) why.set(w, []); why.get(w).push('P' + p); }
  }
  return why.size ? [...why].map(([w, ps]) => `${ps.join(', ')}: ${w}`).join('; ') : null;
};
// ── analog sources on pins ───────────────────────────────────────────────────────────────────────────────────────
// What is outside a pin, as an ideal voltage source (a jumper to a driven pin takes precedence; see adcNode):
//   { kind: 'dc', v }                                  a steady voltage (setAnalog)
//   { kind: 'sine' | 'square' | 'triangle' | 'saw', v, amp, f, phase?, duty? }   v ± amp at f Hz (phase in degrees;
//                                                      duty: the square wave's high fraction, default 0.5)
//   { kind: 'sweep', v, amp, f0, f1, dur, log? }       a sine whose frequency goes from f0 to f1 over dur seconds,
//                                                      linearly (or exponentially, log), then again from f0
//   { kind: 'noise', v, rms }                          white noise (one value per clock) around v
//   { kind: 'wav', v, amp, wav, loop? }                a recording registered with P2.addWav(id, rate, samples -1..1)
// Any kind may add noise: rms (volts, white, a fresh value every clock). The noise comes from a hash of (pin, clock,
// seed), so a replay (Share run) sees the same values. Time runs from when the source was set (seconds, so a clock
// change doesn't change its frequency). The pin's voltage is clamped to -0.3 .. 3.6 V (its protection diodes).
const WAVS = new Map();                               // id -> { rate, data: Float32Array } (shared, never copied)
P2.addWav = (id, rate, data) => { WAVS.set(String(id), { rate: +rate, data: data instanceof Float32Array ? data : Float32Array.from(data) }); };
P2.hasWav = id => WAVS.has(String(id));
const SRC_KINDS = new Set(['dc', 'sine', 'square', 'triangle', 'saw', 'sweep', 'noise', 'wav', 'line']);
P2.prototype.setSource = function (pin, spec) {
  pin &= 63;
  if (typeof spec === 'number') spec = Number.isNaN(spec) ? null : { kind: 'dc', v: spec };
  if (spec) {
    if (!SRC_KINDS.has(spec.kind)) throw new Error('unknown analog source kind ' + spec.kind);
    const n = (x, d) => Number.isFinite(+x) ? +x : d;
    spec = { kind: spec.kind, v: n(spec.v, 1.65), amp: n(spec.amp, 0), f: n(spec.f, 1000), phase: n(spec.phase, 0), duty: n(spec.duty, 0.5),
      f0: n(spec.f0, 100), f1: n(spec.f1, 10000), dur: Math.max(1e-9, n(spec.dur, 0.01)), log: !!spec.log, rms: Math.max(0, n(spec.rms, 0)),
      wav: spec.wav === undefined ? '' : String(spec.wav), loop: spec.loop !== false, seed: n(spec.seed, 1) >>> 0, at: this.seconds(this.now) };
    if (spec.kind === 'line') { spec.v = 1.65; spec.amp = 1.65; spec.lv0 = 1; spec.edges = []; }   // (a logic line, idle high: 0 V / 3.3 V, toggling at the clocks in edges - lineSend: v155)
  }
  if (!this.sources) this.sources = new Array(64).fill(null);
  if (this.circ && this.circ.pinNode[pin] >= 0) this.bbSync(this.circ, this.now);
  this.sources[pin] = spec || null;
  if (this.circ && this.circ.pinNode[pin] >= 0) this.bbBuild(this.circ);   // (its time step follows the source)
  (this.analogLog || (this.analogLog = [])).push({ t: this.now, pin, spec: spec || null });
  if (this.analogLog.length > 1000) this.analogLog.splice(0, 500);
  const cfg = this.pinCfg || this.buildPinCfg(); if (cfg.adc.length) this.adcTouch(cfg.adc, this.now);
};
P2.prototype.setAnalog = function (pin, volts) { this.setSource(pin, Number.isNaN(+volts) ? null : +volts); };
// is the source on a pin steady (its value never changes)?
P2.prototype.srcSteady = function (pin) { if (this.circ && this.circ.pinNode[pin] !== -3) return false; const s = this.sources && this.sources[pin]; return !s || (s.kind === 'dc' && !s.rms) || (s.kind !== 'noise' && s.kind !== 'dc' && !s.amp && !s.rms); };
// a hash of (pin, clock, seed) to a normal deviate (Box-Muller on two 32-bit hashes)
const hash32 = (a, b) => { let h = Math.imul(a ^ 0x9E3779B9, 0x85EBCA6B) ^ b; h = Math.imul(h ^ (h >>> 16), 0x7FEB352D); h = Math.imul(h ^ (h >>> 15), 0x846CA68B); return (h ^ (h >>> 16)) >>> 0; };
const gaussAt = (pin, t, seed) => {                   // (four bytes of one hash summed: ~normal, unit variance)
  const r = hash32(hash32(pin * 7919 + seed, Math.floor(t / 4294967296)), t % 4294967296);
  return ((r & 255) + ((r >>> 8) & 255) + ((r >>> 16) & 255) + (r >>> 24) - 510) * 0.0067659;
};
const frac = x => x - Math.floor(x);
// the voltage a pin's source puts out at clock t (NaN: no source)
P2.prototype.analogAt = function (pin, t) {
  if (this.circ && this.circ.pinNode[pin] !== -3) return this.circV(pin, t);   // (a breadboard pin: its node, the source in it)
  const s = this.sources && this.sources[pin]; return s ? this.srcValue(s, pin, t) : NaN;
};
// the same for a source spec s (as setSource keeps it)
P2.prototype.srcValue = function (s, pin, t) {
  let v = s.v;
  if (s.kind === 'line') {                            // (the count of edges at or before t: a binary search)
    const E = s.edges; let lo = 0, hi = E.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (E[m] <= t) lo = m + 1; else hi = m; }
    return (s.lv0 ^ (lo & 1)) ? v + s.amp : v - s.amp;
  }
  if (s.kind !== 'dc' && s.kind !== 'noise') {
    const u = this.seconds(t) - (s.at || 0);         // (a breadboard's generator has no start time: from the run's start. Without the || 0 its output was NaN - found in v190)
    if (s.kind === 'sweep') {
      const w = frac(u / s.dur) * s.dur, k = s.f1 / s.f0;
      const cyc = s.log && k > 0 && k !== 1 ? s.f0 * s.dur / Math.log(k) * (Math.pow(k, w / s.dur) - 1) : s.f0 * w + (s.f1 - s.f0) * w * w / (2 * s.dur);
      v += s.amp * Math.sin(2 * Math.PI * cyc);
    } else if (s.kind === 'wav') {
      const W = WAVS.get(s.wav);
      if (W && W.data.length) {
        let x = u * W.rate; const n = W.data.length;
        if (s.loop) x = frac(x / n) * n; else if (x >= n - 1) x = -1;
        if (x >= 0) { const i = Math.floor(x), f = x - i; v += s.amp * (W.data[i] + (W.data[(i + 1) % n] - W.data[i]) * f); }
      }
    } else {
      const ph = frac(s.f * u + s.phase / 360);
      v += s.amp * (s.kind === 'sine' ? Math.sin(2 * Math.PI * ph) : s.kind === 'square' ? (ph < s.duty ? 1 : -1) : s.kind === 'triangle' ? 1 - 4 * Math.abs(ph - 0.5) : 2 * ph - 1);
    }
  }
  if (s.rms) v += s.rms * gaussAt(pin, t, s.seed);
  // (a breadboard's generator - pin 64 and up - is bench equipment: to +-GEN_VMAX, v190. A source on a pin itself is
  // held by the pin's protection diodes)
  if (pin >= 64) return v < -GEN_VMAX ? -GEN_VMAX : v > GEN_VMAX ? GEN_VMAX : v;
  return v < -0.3 ? -0.3 : v > 3.6 ? 3.6 : v;
};
const GEN_VMAX = 400;                               // (250 V rms is 354 V at its peaks)
P2.GEN_VMAX = GEN_VMAX;
// the source spec on a pin at clock t, from the log of setSource calls (null: none then)
P2.prototype.srcAt = function (pin, t) {
  const L = this.analogLog; if (!L) return null;
  for (let i = L.length - 1; i >= 0; i--) if (L[i].pin === pin && L[i].t <= t) return L[i].spec;
  return null;
};
// For the trace: each pin's source voltage over [from, to] seconds, a column at a time: { from, to, cols, pins:
// { pin: [mn[], mx[]] } } (null where no source). A column a whole cycle or more long gets the waveform's full swing,
// noise spans +-2.5 rms once a column holds more than 32 clocks; otherwise the column is sampled (every clock, up to
// 64 points). Uses the source in force at each column's middle.
// A pin's three signals on one time axis, for the trace (from / to in seconds, a pixel column each), as
// { from, to, cols, pins: { p: { out: [mn, mx], v: [mn, mx], in: [mn, mx] } } }:
//   OUT  what pin.sv drives into the pad: a smart output's out_f, else the cogs' OUT (-1 where DIR is low), which
//        reach pin.sv RTL_DIR clocks after the instruction
//   pin  the pin's voltage: PIN_IN clocks (the input registers) before IN shows it - levelAt / the solver's node /
//        a DAC's level are in IN's time; between OUT and the pin, the output registers and the pad (padProp)
//   IN   what a cog reads (INA / TESTP): the pin through the input registers, or a smart pin's IN flag
// Each column: its clocks one by one when it holds few, else PIN_ROWS_K of them spread across it.
// opt.clk: from / to are clocks, not seconds (the Smart pin window). opt.full: both sides of pin.sv as well, the rows'
// time being the signals at pin.sv's ports:
//   cogs <-> pin.sv  dir / cout: pin_dir / pin_out (the cogs' DIR, and DIR & OUT, ORed over the cogs), cin = IN
//   pin.sv <-> pad   oe / pout: the pad's output enable and the level pin.sv tells it to put out (out_loc: a smart
//                    output, OTHER, or the cogs' OUT, before the pad's own O inversion), PAD_OUT clocks after
//                    pin_out (a smart output's out_f: one less); pin: the pad itself (padProp later); pin's voltage;
//                    pin_ (pad IN): the pad's logic level into pin.sv, PIN_IN register clocks before IN shows it
P2.PIN_IN = 3; P2.PIN_ROWS_K = 48; P2.PAD_OUT = 3;
P2.prototype.pinRows = function (pins, from, to, cols, opt) {
  const out = { from, to, cols, pins: {} }, byClk = !!(opt && opt.clk), full = !!(opt && opt.full);
  if (!(to > from) || cols < 1 || !pins.length) return out;
  const clk = byClk ? c => c : sec => this.clkBase + (sec - this.secBase) * this.freq, dt = (to - from) / cols, now = Math.floor(this.now);
  const D = this.dirLog, PI = P2.PIN_IN, LD = P2.RTL_DIR, PO = P2.PAD_OUT, pp = this.padProp();
  // the cogs' DIR / OUT at pin.sv on clock c: the dirLog entry at or before c - RTL_DIR (raw: [dir, dir & out])
  const dirOut = (pin, c, cur, raw) => {
    const tq = c - LD; let i = cur.i;
    if (i < 0 || i >= D.length || D[i] > tq) { let lo = 0, hi = D.length / 5 - 1; i = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (D[m * 5] <= tq) { i = m * 5; lo = m + 1; } else hi = m - 1; } }
    while (i + 5 < D.length && D[i + 5] <= tq) i += 5;
    cur.i = i;
    const b = pin & 31, d = i < 0 ? 0 : (pin < 32 ? D[i + 1] : D[i + 2]) >>> b & 1, o = d ? (pin < 32 ? D[i + 3] : D[i + 4]) >>> b & 1 : 0;
    if (raw) { raw[0] = d; raw[1] = o; return o; }
    return i < 0 || !d ? -1 : o;
  };
  const raw = [0, 0];
  this.flushWaves(); this.histRead = true;            // (waveform pins: from the pin log where it has them)
  try { for (const pin of pins) {
    const sp = this.smart[pin], m = sp.mode >>> 0, dac = ((m >>> 18) & 7) === 5;
    const smartOut = ((m >>> 1) & 31) && ((m >>> 6) & 1);           // (a smart mode with its output on: out_f)
    const K = P2.RTL_OUT_PIN + this.padProp();                        // (out_f -> what levelAt / the log give)
    const dl = dac && this.dacLog ? this.dacLog.filter(e => e.pin === pin) : null;
    const onBB = !dl && this.circ && this.circ.pinNode[pin] >= 0;      // (a pad / breadboard pin: its node's voltage, edges and all)
    const volts = c => dl ? dacV(c) : onBB ? this.circV(pin, c) : this.voltsAt(pin, c);
    const dacV = t => { let lo = 0, hi = dl.length - 1, j = -1; while (lo <= hi) { const k = (lo + hi) >> 1; if (dl[k].t <= t) { j = k; lo = k + 1; } else hi = k - 1; } return j < 0 ? 0 : dl[j].v < 0 ? 1.65 : dl[j].fs * dl[j].v / 255; };
    const row = () => [new Array(cols).fill(null), new Array(cols).fill(null)];
    const R = { out: row(), v: row(), in: row() };
    const F = full ? { dir: row(), cout: row(), oe: row(), pout: row(), pin_: row() } : null;
    const FK = full ? Object.keys(F) : null, fMn = new Array(5), fMx = new Array(5);
    // (pin.sv's out_loc: a smart output / OTHER from the simulator's view of it; else the cogs' pin_out, PAD_OUT later)
    const locOwn = full && (smDrive(m) || othOn(m)), oeConst = full && ((m >>> 1) & 31) ? (m >>> 6) & 1 : -1;
    const cur = { i: -1 }, cur2 = { i: -1 }, cur3 = { i: -1 };
    for (let j = 0; j < cols; j++) {
      const c0 = Math.max(0, clk(from + j * dt)), c1 = Math.min(now, clk(from + (j + 1) * dt));
      if (c1 < c0) continue;
      // (by clocks: a column is the clocks from its start up to the next's)
      const a = Math.ceil(c0), b = byClk ? Math.max(a, Math.ceil(c1) - 1) : Math.floor(c1), n = b - a + 1;
      const K2 = n <= 0 ? 1 : Math.min(n, P2.PIN_ROWS_K);
      let oMn = 9, oMx = -9, vMn = Infinity, vMx = -Infinity, iMn = 9, iMx = -9;
      if (full) { fMn.fill(9); fMx.fill(-9); }
      for (let q = 0; q < K2; q++) {
        const c = n <= 0 ? Math.round((c0 + c1) / 2) : K2 === n ? a + q : Math.round(a + q * (n - 1) / (K2 - 1 || 1));
        let o;
        if (smartOut) { const d = this.drivenLevel(pin, c + K); o = d === null ? -1 : d; } else o = dirOut(pin, c, cur);
        const v = volts(c + PI), i = this.inAt(pin, c) ? 1 : 0;
        if (o < oMn) oMn = o; if (o > oMx) oMx = o; if (v < vMn) vMn = v; if (v > vMx) vMx = v; if (i < iMn) iMn = i; if (i > iMx) iMx = i;
        if (full) {
          dirOut(pin, c, cur2, raw); const cd = raw[0], co = raw[1];
          dirOut(pin, c - PO, cur3, raw);
          const oe = oeConst >= 0 ? oeConst : raw[0], po = locOwn ? this.outLocAt(pin, c + PI + pp) : raw[1], pi = this.levelAt(pin, c + PI) ? 1 : 0;
          const f = [cd, co, oe, po, pi];
          for (let k = 0; k < 5; k++) { if (f[k] < fMn[k]) fMn[k] = f[k]; if (f[k] > fMx[k]) fMx[k] = f[k]; }
        }
      }
      R.out[0][j] = oMn; R.out[1][j] = oMx; R.v[0][j] = Math.max(-0.3, Math.min(3.6, vMn)); R.v[1][j] = Math.max(-0.3, Math.min(3.6, vMx)); R.in[0][j] = iMn; R.in[1][j] = iMx;
      if (full) for (let k = 0; k < 5; k++) { F[FK[k]][0][j] = fMn[k]; F[FK[k]][1][j] = fMx[k]; }
    }
    // (clocks from OUT to the pin: a smart output's out_f RTL_OUT_PIN - PIN_IN registers, the cogs' OUT one more, + the pad)
    R.lag = { outPin: (smartOut ? P2.RTL_OUT_PIN : P2.RTL_OUT_PIN + 1) - PI + pp, pinIn: PI, ideal: !!this.ideal };
    if (full) {
      Object.assign(R, F);
      // (the layers: pin_out -> pad OUT; the pad's propagation; pad IN -> IN through the input registers (a smart pin's
      // IN is its own flag); a smart output's out_f is PAD_OUT - 1 clocks before the pad)
      R.lag.cogPad = smartOut ? null : PO; R.lag.smartPad = smartOut ? PO - 1 : null; R.lag.padPin = pp; R.lag.padIn = ((m >>> 1) & 31) ? null : PI;
      R.lag.own = locOwn ? (smDrive(m) ? 'smart' : 'other') : 'out'; R.lag.oeFixed = oeConst >= 0;
    }
    out.pins[pin] = R;
  } } finally { this.histRead = false; }
  out.vt = pins.map(p => this.pinVt(p));
  return out;
};
P2.prototype.srcWave = function (from, to, cols) {
  const out = { from, to, cols, pins: {} }, L = this.analogLog;
  if (this.circ && to > from && cols >= 1) this.bbWave(from, to, cols, out);   // (breadboard pins: their nodes' voltages)
  if (!L || !L.length || !(to > from) || cols < 1) return out;
  const pins = [...new Set(L.map(e => e.pin))], clk = sec => this.clkBase + (sec - this.secBase) * this.freq, dt = (to - from) / cols;
  for (const pin of pins) {
    if (out.pins[pin]) continue;                       // (on the breadboard: shown as its node)
    const mn = new Array(cols).fill(null), mx = new Array(cols).fill(null); let any = false;
    for (let j = 0; j < cols; j++) {
      const c0 = Math.max(0, clk(from + j * dt)), c1 = Math.max(c0, clk(from + (j + 1) * dt)), cm = Math.floor((c0 + c1) / 2), s = this.srcAt(pin, cm);
      if (!s) continue;
      any = true;
      const n = c1 - c0, sec = n / this.freq;
      let f = s.kind === 'sweep' ? Math.max(s.f0, s.f1) : s.kind === 'wav' ? (WAVS.get(s.wav) || { rate: 0 }).rate / 2 : s.f;
      let lo, hi;
      if (s.kind === 'dc' || s.kind === 'noise' || !s.amp) { lo = hi = s.v; }
      else if (s.kind !== 'wav' && f * sec >= 1) { lo = s.v - s.amp; hi = s.v + s.amp; }
      else {
        const k = Math.max(1, Math.min(64, Math.ceil(n) + 1)); lo = Infinity; hi = -Infinity;
        const quiet = s.rms ? { ...s, rms: 0 } : s;
        for (let q = 0; q < k; q++) { const v = this.srcValue(quiet, pin, Math.floor(c0 + (k > 1 ? q * n / (k - 1) : 0))); if (v < lo) lo = v; if (v > hi) hi = v; }
      }
      if (s.rms) {
        if (n > 32) { lo -= 2.5 * s.rms; hi += 2.5 * s.rms; }
        else { lo = Infinity; hi = -Infinity; for (let c = Math.floor(c0); c <= Math.max(Math.floor(c0), Math.floor(c1) - (n >= 1 ? 1 : 0)); c++) { const v = this.srcValue(s, pin, c); if (v < lo) lo = v; if (v > hi) hi = v; } }
      }
      mn[j] = Math.max(-0.3, Math.min(3.6, lo)); mx[j] = Math.max(-0.3, Math.min(3.6, hi));
    }
    if (any) out.pins[pin] = [mn, mx];
  }
  return out;
};
// A pin in DAC mode reads 0 on IN (silicon, bench14) unless its ADC is on: pin.sv drives the pad's ADC enable
// (pad_po) from OUT, which a cog only drives while its DIR bit is high (TT = 0x; OTHER for the smart DAC modes with
// TT = 1x), and not in BIT_DAC (TT = 1x, smart off) or the other smart modes. So the ADC runs only while the DAC drives. With it on, IN is the ADC bitstream of the pin's own voltage at 1x.
P2.prototype.dacAdcOn = function (pin) {
  const m = this.smart[pin].mode >>> 0, tt = (m >>> 6) & 3, smart = (m >>> 1) & 31;
  if (smart > 3 || (!smart && tt >= 2)) return false;
  // the OUT the pad sees is each cog's DIR & (OUT | streamer output), ORed over the cogs (cog.sv pin_out)
  const w = pin >> 5, b = pin & 31; let out = 0;
  for (const c of this.cogs) if (c.running) out |= ((c.reg[0x1FA + w] & (c.reg[0x1FC + w] | (c.xOut ? c.xOut[w] : 0))) >>> b) & 1;
  return !!out;
};
// A DAC pin's own ADC (OUT high; bench60: P0 in each DAC mode at 7 levels, counted by P1's SINC2 on P0's IN, against
// P2's ADC on the same node through the jumper): it is the pin's ordinary 1x ADC reading the pin's own node (it follows
// P2's 1k5 drive pulling the node, as P2's ADC does), with that pin's own offset and gain (bench55's per-pin spread: P0
// reads 10 counts above P2 at GND and 65 at VIO, as its GIO / VIO references). So it runs the measured modulator (lag,
// noise, spread) on the node: the DAC through its output resistance against a jumpered pin's drive, an analog source
// or the breadboard (adcCoef / dacOwnV).
P2.prototype.dacAdcBit = function (pin, t) {
  if (!this.dacAdcOn(pin)) return 0;
  if (this.smart[pin].adm) return this.adcBit(pin, t);
  const VIO = 3.3, v = this.voltsAt(pin, t), d = Math.max(0, Math.min(1, ADC_MID + ADC_SLOPE * (v - VIO / 2) / VIO)), ph = 0.5 + pin * 0.0137;
  return Math.floor((t + 1) * d + ph) - Math.floor(t * d + ph);
};
P2.prototype.isAdc = function (pin) { return ((this.smart[pin].mode >>> 18) & 7) === 4; };
// the voltage on a pin at clock t
P2.prototype.voltsAt = function (pin, t) {
  const sp = this.smart[pin], m = sp.mode >>> 0;
  if (((m >>> 18) & 7) === 4) return this.adcNode(pin, t);
  if (((m >>> 18) & 7) === 5) { const r = this.dacLevel(pin, (this.pinsOut[pin >> 5] >>> (pin & 31)) & 1, sp.out); if (r && r.v >= 0) return r.fs * r.v / 255; }
  if (((m >>> 18) & 7) !== 4) {
    const d = this.drivenLevel(pin, t); if (d !== null) return d ? 3.3 : 0;
  }
  const y = this.wireOf && this.wireOf.get(pin);
  if (y !== undefined && y !== pin) {
    const my = this.smart[y].mode >>> 0;
    if (((my >>> 18) & 7) === 5) { const r = this.dacLevel(y, (this.pinsOut[y >> 5] >>> (y & 31)) & 1, this.smart[y].out); if (r && r.v >= 0) return r.fs * r.v / 255; }
    const d = this.drivenLevel(y, t); if (d !== null) return d ? 3.3 : 0;
  }
  const a = this.analogAt(pin, t);
  return Number.isNaN(a) ? 1.65 : a;
};
// an ADC-mode pin's voltage: its own drive (adcDrive) against what is outside: a jumpered pin (a DAC through its
// output resistance, or a digital output through ~15 ohms) or a voltage set on the pin (ideal); with neither, the
// drive takes it to its rail, and with nothing at all it sits at VIO/2
// what a jumper brings to an ADC-mode pin: null, or { v, r } from a DAC pin or a driven digital pin
P2.prototype.adcJumper = function (pin, t) {
  const y = this.wireOf && this.wireOf.get(pin);
  if (y === undefined || y === pin) return null;
  const my = this.smart[y].mode >>> 0;
  if (((my >>> 18) & 7) === 5) {
    // (the level dacRecord just logged: recordPins touches the ADC pins before it stores the new OUT, so reading
    // pinsOut here gave the old level at the change and the new one at whatever clock a later read asked about)
    const dn = this.dacNow; if (dn && dn[y] >= 0) return { v: this.dacFs[y] * dn[y] / 255, r: DAC_R[(my >>> 16) & 3] };
    const r = this.dacLevel(y, (this.pinsOut[y >> 5] >>> (y & 31)) & 1, this.smart[y].out); if (r && r.v >= 0) return { v: r.fs * r.v / 255, r: DAC_R[(my >>> 16) & 3] };
  }
  else if (((my >>> 18) & 7) !== 4) {
    // (a logic pin: its own strength - fast, 1k5 / 15k / 150k, or a current drive with its knee; bench67)
    const d = this.drivenLevel(y, t); if (d === null) return null;
    const k = ADC_DRIVE[padStr(my, d)] || ADC_DRIVE[0];
    return k.r ? { v: d ? 3.3 : 0, r: k.r } : { v: d ? 3.3 : 0, i: k.i, rk: k.rk };
  }
  return null;
};
// An ADC pin's own input loads its node: bench67 (P2 in 1x ADC mode with its own 150k / 15k drive, nothing else on
// the node) reads 0.33 V / 40 mV off the rail where the drive alone would give the rail: ~540k to VIO / 2 (the four
// lines give 513k .. 549k), the modulator's input resistor into its integrator. The other gains (bench68: P0's
// dithered 16-bit DAC near VIO / 2 through 990R and through 124R into P2 at each gain, the slopes of reading vs level
// in the ratio (Rin + 990) / (Rin + 124)) take smaller ones, about 550k / gain from 10x up: 3x ~380k (+-50%), 10x 46k,
// 30x 17.5k, 100x 5.6k, to within a few mV of VIO / 2 (the two resistances' offsets agree). bench68's 1x pair can't
// resolve 540k (it gives > 400k), so 1x keeps bench67's. GIO / VIO / FLOAT don't connect the pin (bench68: a jumpered
// drive doesn't move them). 0 when ideal.
const ADC_RIN = envN('P2_ADC_RIN', 540e3);
const ADC_RINS = [0, 0, 0, ADC_RIN, envN('P2_ADC_RIN3', 380e3), envN('P2_ADC_RIN10', 46e3), envN('P2_ADC_RIN30', 17.5e3), envN('P2_ADC_RIN100', 5.6e3)];
// (to the pin's own null: VIO / 2 less its input-referred offset, the amplifier's virtual ground; bench56's 30x / 100x nulls
// would move toward 1.65 V by up to ~40 DAC16 steps with a load to exactly VIO / 2, and silicon's don't)
P2.prototype.adcBias = function (pin) { return 1.65 - (this.adcPar ? this.adcPar[pin * 6 + 4] : 0); };
P2.prototype.adcRin = function (pin) { return this.ideal ? 0 : ADC_RINS[(((this.smart[pin].mode >>> 0) >>> 15) & 7)]; };
// a static node: the voltage where the currents of its elements ({ v, r }: a resistance to v; { v, i, rk }: a current
// drive toward the rail v that turns into rk ohms within i x rk of it) sum to zero (monotonic: bisection)
function nodeSolve(els) {
  let g = 0, gv = 0, cur = false;
  for (const e of els) if (e.r !== undefined) { g += 1 / e.r; gv += e.v / e.r; } else cur = true;
  if (!cur) return gv / g;
  const f = V => { let s = 0; for (const e of els) { if (e.r !== undefined) { s += (e.v - V) / e.r; continue; }
    const sg = e.v ? 1 : -1, h = sg * (e.v - V), rk = e.rk || BB_IDRV_SAT; s += sg * (h < e.i * rk ? h / rk : e.i); } return s; };
  let lo = 0, hi = 3.3;
  if (f(lo) <= 0) return lo; if (f(hi) >= 0) return hi;
  for (let n = 0; n < 48; n++) { const m = (lo + hi) / 2; if (f(m) > 0) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
// a DAC pin's own node: its level through its output resistance against what is outside (a jumpered pin's drive: a
// DAC's, an ADC-mode pin's pad drive, a logic output's), or an analog source on the pin (ideal: it wins)
P2.prototype.dacOwnV = function (pin, t) {
  const m = this.smart[pin].mode >>> 0, a = this.analogAt(pin, t);
  if (!Number.isNaN(a)) return a;
  const lv = this.dacNow && this.dacNow[pin] >= 0 ? this.dacNow[pin] : 0;
  let v = DAC_FS[(m >>> 16) & 3] * lv / 255; const r = DAC_R[(m >>> 16) & 3];
  const y = this.wireOf && this.wireOf.get(pin);
  if (y === undefined || y === pin) return v;
  const my = this.smart[y].mode >>> 0;
  let e = null;
  if (((my >>> 18) & 7) === 5) { const ly = this.dacNow && this.dacNow[y] >= 0 ? this.dacNow[y] : NaN; if (ly === ly) e = { v: DAC_FS[(my >>> 16) & 3] * ly / 255, r: DAC_R[(my >>> 16) & 3] }; }
  else if (((my >>> 18) & 7) === 4) e = this.adcDrive(y);
  else { const d = this.drivenLevel(y, t); if (d !== null) { const k = ADC_DRIVE[padStr(my, d)] || ADC_DRIVE[0]; e = k.r ? { v: d ? 3.3 : 0, r: k.r } : { v: d ? 3.3 : 0, i: k.i, rk: k.rk }; } }   // (its own strength, v81)
  if (!e) return v;
  if (e.r !== undefined) return (v * e.r + e.v * r) / (r + e.r);
  let u = v + (e.v ? 1 : -1) * e.i * r;
  if (e.rk && Math.abs(e.v - u) < e.i * e.rk) u = (v * e.rk + e.v * r) / (r + e.rk);
  return Math.max(0, Math.min(3.3, u));
};
P2.prototype.adcNode = function (pin, t) {
  let ext = this.adcJumper(pin, t);                     // { v, r }
  if (!ext) { const a = this.analogAt(pin, t); if (!Number.isNaN(a)) ext = { v: a, r: 0 }; }
  const d = this.adcDrive(pin), rin = this.adcRin(pin);
  if (ext && ext.r === 0) return ext.v;                 // (an ideal source wins)
  if (rin || (ext && ext.r === undefined)) {            // (the input's own load, or a jumpered current drive: solved)
    const els = rin ? [{ v: this.adcBias(pin), r: rin }] : []; if (d) els.push(d); if (ext) els.push(ext);
    return els.length ? nodeSolve(els) : 1.65;
  }
  if (!d) return ext ? ext.v : 1.65;
  if (!ext) return d.v;                                 // (driven, nothing outside: to the rail)
  let v = d.r !== undefined ? (ext.v * d.r + d.v * ext.r) / (ext.r + d.r) : ext.v + (d.v ? 1 : -1) * d.i * ext.r;
  if (d.rk && Math.abs(d.v - v) < d.i * d.rk) v = (ext.v * d.rk + d.v * ext.r) / (ext.r + d.rk);   // (a current drive out of headroom: its resistance)
  return Math.max(0, Math.min(3.3, v));
};
// The 1x transfer near GND (bench70: a 124R dithered DAC swept 0 .. 3.3 V into P2 and P3): both pins read as if the
// input were ~5.4 mV higher from GND up to ~0.6 V, fading to nothing by ~1.25 V (~18 counts of a 8192-clock SINC2
// conversion; bench67's 1k5-to-GND lines show it too, so it is the ADC's, not the DAC's). Mid scale and VIO as before.
const ADC_BOW_V = envN('P2_ADC_BOW_V', 5.4e-3), ADC_BOW_0 = 0.6, ADC_BOW_1 = 1.25;
const adcLowBow = v => v <= ADC_BOW_0 ? ADC_BOW_V : v >= ADC_BOW_1 ? 0 : ADC_BOW_V * (ADC_BOW_1 - v) / (ADC_BOW_1 - ADC_BOW_0);
P2.prototype.adcDensity = function (pin, t) { return Math.max(0, Math.min(1, this.adcDrive1(pin, t))); };
// the same before the clamp to 0 .. 1: what the gain stage puts into the modulator (adcStep limits it to
// ADC_D_LO .. ADC_D_HI, its own swing)
P2.prototype.adcDrive1 = function (pin, t) {
  const m = this.smart[pin].mode >>> 0, sel = (m >>> 15) & 7, VIO = 3.3, P = this.adcPar, k = pin * 6;
  let v, g = ADC_GAIN[sel];
  if (sel === 0) v = 0; else if (sel === 1) v = VIO;
  else if (sel === 2) v = VIO / 2;                       // FLOAT: nothing connected (see above)
  else v = this.voltsAt(pin, t);
  if (sel === 3 && !this.ideal) v += adcLowBow(v);
  if (!P) return ADC_MIDS[sel] + g * ADC_SLOPE * (v - VIO / 2) / VIO;
  if (sel < 3) return ADC_MIDS[sel] + ADC_SLOPE * (v - VIO / 2) / VIO + P[k + sel];   // (the references: as measured)
  return ADC_MIDS[sel] + P[k + 3] + g * ADC_SLOPE * P[k + 5] * (v - VIO / 2 + P[k + 4]) / VIO;
};
// what the pad drives onto an ADC-mode pin: null (nothing) or { v: rail, r } / { v: rail, i }
P2.prototype.adcDrive = function (pin) {
  const m = this.smart[pin].mode >>> 0, smart = (m >>> 1) & 31, w = pin >> 5, b = pin & 31;
  let dir = 0, out = 0;
  for (const c of this.cogs) if (c.running) { const d = (c.reg[0x1FA + w] >>> b) & 1; dir |= d; out |= d & (((c.reg[0x1FC + w] | (c.xOut ? c.xOut[w] : 0)) >>> b) & 1); }
  const en = smart ? (m >>> 6) & 1 : dir;
  if (!en) return null;
  const hi = out ^ ((m >>> 14) & 1), k = ADC_DRIVE[hi ? (m >>> 11) & 7 : (m >>> 8) & 7];
  return k ? { v: hi ? 3.3 : 0, r: k.r, i: k.i, rk: k.rk } : null;
};
// The modulator, as measured on Chip's P2 Edge (bench49 / bench50: raw bitstreams captured window by window, and
// 256 back-to-back conversions per condition, at 20 / 80 / 140 / 200 / 260 MHz):
// - It is a continuous-time first-order loop whose feedback switches ADC_LAG_NS (3.5 ns) after each clock's decision:
//   0.07 clock at 20 MHz, 0.7 at 200 MHz. That is why silicon's bits come in runs an ideal modulator wouldn't make
//   (mid scale at 200 MHz: 0011 / 00111 rather than 0101; GIO: 1 or 11 between runs of ~9 zeros rather than 4-5),
//   and the run lengths at every clock frequency fit this one time. Per clock: q = (x >= 0), then x += d - the
//   feedback over the clock (the bit from k + 1 clocks ago for the first f of the clock, then the bit from k clocks
//   ago; k + f = the lag in clocks). The density d still averages out exactly: a steady input reads as before.
// - Its noise is flicker (1/f): the Allan deviation of back-to-back 8192-clock SINC2 conversions is flat (the same
//   for 1, 4 or 16 conversions averaged) and the same at every clock frequency: ~0.57 counts of 16384 at 1x and 3x,
//   ~0.8 at 10x, ~1.5 at 30x, ~4.5 at 100x. So two flicker processes add to the density: one after the gain stage
//   (Allan 3.5e-5) and one at the input, times the gain (3.4e-6 per unit of gain: ~17 uV). Each is a sum of 20
//   octaves (Voss-McCartney), octave k a normal deviate per block of 2^(k+6) clocks, taken from a hash of (pin,
//   octave, block): the same at every replay. (Wider than this over minutes: drift, temperature; not modelled.)
// p.adcIdeal = true gives the old ideal modulator (no lag, no noise; bit(t) as a first-order modulator from the
// pin's phase), for tests that want exact numbers.
// The input is kept as segments sp.adm.segs = [[t0, a, b, g], ...]: from clock t0 on, density = clamp(a + b *
// source volts) (b = 0: steady) and g the gain the input noise is scaled by. All changes go through recordPins (OUT /
// DIR, WRPIN / WXPIN / WYPIN, a jumpered DAC's level, cog start / stop, setWires, setInput) or setSource, which
// call adcTouch at the clock the change reaches the pins; a jumpered pin whose level a smart pin makes on its own
// (an NCO, say) changes without recordPins, so for a jumpered ADC pin each read also checks the density. The loop is
// stepped clock by clock when a bit is read (adcStep), keeping the last ADM_RING bits for readers a little behind
// (a SINC pin stepped lazily); a long gap nobody reads is skipped (the integrator carried over the skip).
// - Overdriven (bench57: a step out of a saturating level at 10x / 100x, captured bit by bit at 20 / 80 / 200 MHz),
//   the integrator winds up: the gain stage's output goes past full scale (to densities ADC_D_LO .. ADC_D_HI) and
//   the integrator follows it until it reaches its own rail, ADC_WIND_NS of full-scale integration (0.79 us: 158
//   clocks at 200 MHz, 16 at 20). Back in range, the bits stay stuck until the integrator has come back: 100x
//   (overdriven both ways) 11 / 42 / 100 clocks at 20 / 80 / 200 MHz on silicon, ~0.5 us; 10x from 1.15 to 0.30,
//   23 / 90 clocks at 20 / 80 MHz. Then the density is right at once (no slew).
// - A DAC pin jumpered to it brings its level through its output resistance into the pair's capacitance (the
//   jumpered pair's 38 pF, as measured for the pads in bench54): each change reaches the modulator as an RC curve
//   (segments a fraction of the time constant apart; DAC_R x 2 x C_PIN, 990 ohms: ~40 ns).
// ── per-pin spread (switchable: P2.setAdcSpread('off' | 'chip' | 'random', seed); env P2_ADC_SPREAD) ─────────────
// Each pin's ADC is a little different (bench55: SINC2 at GIO / VIO / FLOAT on P0..P55 of Chip's P2 Edge, 200 MHz):
// GIO 2258 .. 3286 counts of 16384 (sd 221), VIO 13092 .. 13965 (sd 192), FLOAT tracking each pin's own midpoint
// (sd 27 from (GIO + VIO) / 2); the span VIO - GIO sd 102 (~1% gain); the same at 20 MHz within ~20 counts, and
// unchanged over the run. What the offset is (bench56: the null, by bisection of a 16-bit DAC through the jumpers
// P0<->P2, P1<->P3, at 1x .. 100x): mostly AFTER the gain (the null moves as 1 / gain: within 15 DAC counts at every
// gain with a post-gain duty offset and a few mV at the input, the latter not told apart from the DAC's own error).
// The model as it was is P2's (fit: 0.2 mV, +0.0007). Per pin: dg / dv / df (GIO / VIO / FLOAT densities against
// P2's), off (post-gain duty offset, at every gain), pre (volts at the input), gam (gain factor, from the span).
// 'chip': P0..P55 as measured on Chip's P2 Edge; P0..P3 fitted from bench56, the others off = their midpoint's shift
// (P0, P1, P3: 0.75 .. 1.7 of it is post-gain, the rest small input offsets), pre = 0. 'random': drawn per pin
// (seeded) with those spreads, pre ~ 5 mV rms. Applies from the clock it is set (adcTouch).
const ADC_CHIP_GIO = [2953,2756,2941.5,2687.5,3076,2360.5,2996,3068.5,2951,3130.5,2785.5,2900,2675.5,2824,3186.5,2843,2916,2802.5,2618.5,2413.5,2747,2642.5,2963.5,2598.5,2875.5,3089.5,2892,2567,3286,2700,3106.5,2738,2606.5,2687.5,2483.5,2791.5,2674,2561.5,2700,3017,2896.5,2418.5,2597.5,2906,2679,2335,2780,2258,2816.5,2699.5,3059.5,2694,3090,2822.5,2927,2852.5];
const ADC_CHIP_VIO = [13740.5,13525.5,13674.5,13545.5,13796,13435.5,13686.5,13898.5,13769,13965,13461,13513.5,13584,13517.5,13811.5,13726.5,13561.5,13611,13475.5,13173,13442,13351.5,13735,13289.5,13653.5,13874.5,13562.5,13396,13903,13549,13819,13683,13459.5,13496,13377.5,13537.5,13602,13593,13580.5,13711,13478.5,13269.5,13459.5,13742.5,13450,13091.5,13664,13120,13629,13327.5,13781.5,13551,13787.5,13594,13774.5,13728];
const ADC_CHIP_FLT = [8355,8180.5,8299.5,8154,8409,7916.5,8352,8502.5,8309.5,8572.5,8186,8210.5,8153,8218,8507,8321.5,8255.5,8192.5,8077,7815,8082.5,7959,8305,7976.5,8229.5,8470,8264,8012.5,8585,8136,8441,8254.5,7996.5,8148,7982,8164,8125,8072,8156.5,8370,8188,7839,8033,8337,8058.5,7729.5,8216,7748,8223.5,7986.5,8443.5,8126.5,8409,8196,8325,8280.5];
const ADC_CHIP_FIT = { 0: [-5.76e-3, 0.00402], 1: [-12.71e-3, -0.00766], 2: [-0.18e-3, 0.00072], 3: [-10.34e-3, -0.00821] };
const ADC_SPREAD0 = (typeof process !== 'undefined' && process.env && process.env.P2_ADC_SPREAD) || 'off';
// The input thresholds' per-pin shifts (pinPar: [logic, Schmitt high, Schmitt low, level] volts against the model), as
// bench62 measured P0..P3 (other pins: not measured, no jumpers there: 0). 'random': normal, with the sd the four
// pins showed (logic 13 mV, Schmitt high 7, low 0.5, level 3). (DAC levels: bench62 found each pin's DAC within ~4 mV
// of the others once its own ADC's spread is taken out, the size of the ADC references' drift since bench55: no
// per-pin DAC spread is modelled.)
// (v76: the logic shifts refitted once a jumpered dithered DAC reached the pin through its RC rather than as a fixed lag
// (+2.7 .. +6.4 mV: Y / 256 LSBs of 3.3 / 255 V, not 3.3 * Y / 65536). The RC (tau ~9 clocks) barely smooths the
// 256-clock dither, so the crossings still land on the 8-bit grid: bench62's logic lines read 20 .. 120 counts high,
// were 45 .. 225 low)
const PIN_CHIP = { 0: [24.4e-3, 13.3e-3, 0.7e-3, 1.5e-3], 1: [24.8e-3, -1.2e-3, 0.3e-3, 3.0e-3], 2: [0.0e-3, -0.9e-3, 0.6e-3, -1.0e-3], 3: [0.9e-3, 11.7e-3, 0.8e-3, 5.2e-3] };
const PIN_SD = [13e-3, 7e-3, 0.5e-3, 3e-3];
P2.prototype.setAdcSpread = function (mode = 'off', seed = 1) {
  this.adcSpread = mode; this.adcSeed = seed >>> 0;
  this.pinPar = null;
  if (mode === 'chip' || mode === 'random') {
    const Q = new Float64Array(64 * 4);
    for (let pin = 0; pin < 64; pin++) for (let j = 0; j < 4; j++) {
      if (mode === 'chip') Q[pin * 4 + j] = PIN_CHIP[pin] ? PIN_CHIP[pin][j] : 0;
      else { const a = hash32(this.adcSeed * 1543 + pin, j + 40), b = hash32(a ^ 0x6C8E9CF5, j + 47); Q[pin * 4 + j] = PIN_SD[j] * Math.sqrt(-2 * Math.log((a + 1) / 4294967297)) * Math.cos(2 * Math.PI * b / 4294967296); }
    }
    this.pinPar = Q;
    if (this.circ) this.bbSync(this.circ, this.now);   // (the breadboard's pads decide against the new thresholds from now)
  }
  if (mode !== 'chip' && mode !== 'random') { this.adcSpread = 'off'; this.adcPar = null; }
  else {
    const P = new Float64Array(64 * 6), q = 16384, g2 = ADC_CHIP_GIO[2], v2 = ADC_CHIP_VIO[2], f2 = ADC_CHIP_FLT[2], s2 = v2 - g2;
    for (let pin = 0; pin < 64; pin++) {
      const k = pin * 6; let dg = 0, dv = 0, df = 0, off = 0, pre = 0, gam = 1;
      if (mode === 'chip' && pin < ADC_CHIP_GIO.length) {
        dg = (ADC_CHIP_GIO[pin] - g2) / q; dv = (ADC_CHIP_VIO[pin] - v2) / q; df = (ADC_CHIP_FLT[pin] - f2) / q;
        gam = (ADC_CHIP_VIO[pin] - ADC_CHIP_GIO[pin]) / s2;
        const fit = ADC_CHIP_FIT[pin];
        if (fit) { pre = fit[0] - ADC_CHIP_FIT[2][0]; off = fit[1] - ADC_CHIP_FIT[2][1]; } else off = (dg + dv) / 2;
      } else if (mode === 'random') {
        const nrm = j => { const a = hash32(this.adcSeed * 977 + pin, j), b = hash32(a ^ 0x2545F491, j + 7); return Math.sqrt(-2 * Math.log((a + 1) / 4294967297)) * Math.cos(2 * Math.PI * b / 4294967296); };
        const mid = 201 * nrm(1) / q, sp = 102 * nrm(2) / q;
        dg = mid - sp / 2; dv = mid + sp / 2; df = mid + 27 * nrm(3) / q; gam = 1 + sp / (s2 / q);
        pre = 5e-3 * nrm(4); off = mid - ADC_SLOPE * pre / 3.3;
      }
      P[k] = dg; P[k + 1] = dv; P[k + 2] = df; P[k + 3] = off; P[k + 4] = pre; P[k + 5] = gam;
    }
    this.adcPar = P;
  }
  if (this.smart) { const cfg = this.pinCfg || this.buildPinCfg(); if (cfg.adc.length) this.adcTouch(cfg.adc, this.now); }
};
const ADM_SEGS = 256, ADM_RING = 4096, ADM_SKIP = 1 << 16;
const ADC_D_LO = envN('P2_ADC_D_LO', -0.58), ADC_D_HI = envN('P2_ADC_D_HI', 1.58), ADC_WIND_NS = envN('P2_ADC_WIND_NS', 790);
const ADC_LAG_NS = envN('P2_ADC_LAG_NS', 3.5), ADC_NOISE_OUT = envN('P2_ADC_NOISE_OUT', 4.0e-5), ADC_NOISE_IN = envN('P2_ADC_NOISE_IN', 3.0e-6);
const ADC_NOISE_WHITE = envN('P2_ADC_NOISE_WHITE', 3e-4);   // white noise at the input, per clock, times the gain
const FLK_K = 20, FLK_K0 = 6, FLK_ALLAN = 1.65;       // octaves, smallest block 2^6 clocks; Allan deviation per unit
// the modulator's input from clock t on: density = clamp(a + b * source voltage), b = 0 for a steady input (a is
// then the density), else the pin's voltage is its source's (an ideal source: the pad's own drive can't move it);
// g: the gain (the input noise's scale)
P2.prototype.adcCoef = function (pin, t) {
  if ((((this.smart[pin].mode >>> 0) >>> 18) & 7) === 5) {   // (a DAC pin's own ADC: 1x on its node)
    const P = this.adcPar, k = pin * 6, g = ADC_GAIN[3] * ADC_SLOPE / 3.3 * (P ? P[k + 5] : 1);
    const a0 = ADC_MIDS[3] + (P ? P[k + 3] + g * P[k + 4] : 0) - g * 1.65;
    ADC_AB[2] = 1; ADC_AB[3] = 0;
    if (!this.srcSteady(pin)) { ADC_AB[0] = a0; ADC_AB[1] = g; }
    else { const d = a0 + g * this.dacOwnV(pin, t); ADC_AB[0] = this.adcIdeal ? Math.max(0, Math.min(1, d)) : d; ADC_AB[1] = 0; }
    return ADC_AB;
  }
  const sel = ((this.smart[pin].mode >>> 0) >>> 15) & 7;
  ADC_AB[2] = ADC_GAIN[sel];
  if (sel >= 3 && !this.srcSteady(pin) && !this.adcJumper(pin, t)) {
    const P = this.adcPar, k = pin * 6, g = ADC_GAIN[sel] * ADC_SLOPE / 3.3 * (P ? P[k + 5] : 1);
    ADC_AB[0] = ADC_MIDS[sel] + (P ? P[k + 3] + g * P[k + 4] : 0) - g * 1.65; ADC_AB[1] = g; ADC_AB[3] = 0;
  } else if (sel >= 3 && this.jumpDyn(pin)) {          // (jumpered to a pin whose level moves on its own: its voltage clock by clock, jumpV)
    const P = this.adcPar, k = pin * 6, g = ADC_GAIN[sel] * ADC_SLOPE / 3.3 * (P ? P[k + 5] : 1);
    ADC_AB[0] = ADC_MIDS[sel] + (P ? P[k + 3] + g * P[k + 4] : 0) - g * 1.65; ADC_AB[1] = g; ADC_AB[3] = 1;
  } else { ADC_AB[0] = this.adcIdeal ? this.adcDensity(pin, t) : this.adcDrive1(pin, t); ADC_AB[1] = 0; ADC_AB[3] = 0; }
  return ADC_AB;
};
const ADC_AB = [0, 0, 1, 0];
// is pin jumpered to one whose level changes between pin writes (a smart output, OTHER noise, a dynamic DAC)?
P2.prototype.jumpDyn = function (pin) {
  const y = this.wireOf && this.wireOf.get(pin); if (y === undefined || y === pin) return false;
  const cfg = this.pinCfg || this.buildPinCfg(), my = this.smart[y].mode >>> 0;
  if (((my >>> 18) & 7) === 5) return !!cfg.dacDynM[y];
  return ((my >>> 18) & 7) !== 4 && this.locDyn(y);
};
// the voltage at an ADC pin jumpered to such a pin, at clock c: the other pin's level (a DAC's, through its output
// resistance; a logic pin's drive) against this pin's own drive, through the pair's RC (R x 2 C_PIN), stepped per clock
P2.prototype.jumpV = function (pin, m, c) {
  const y = this.wireOf.get(pin), my = this.smart[y].mode >>> 0;
  let v, r;
  if (((my >>> 18) & 7) === 5) { const lv = this.padDacAt(y, c); v = DAC_FS[(my >>> 16) & 3] * (Number.isNaN(lv) ? (this.dacNow ? this.dacNow[y] || 0 : 0) : lv) / 255; r = DAC_R[(my >>> 16) & 3]; }
  else {
    // (a logic pin: its own strength (v81, NEXT F; was a fast 15 ohms whatever WRPIN set): a resistor as is; a current
    // drive solved against this pin's drive and input load, its resistance for the RC the larger of its knee's and
    // what its headroom over its current gives there)
    const l = this.drivenLevel(y, c);
    if (l === null) { v = 1.65; r = 1e9; }
    else {
      const k = ADC_DRIVE[padStr(my, l)] || ADC_DRIVE[0]; v = l ? 3.3 : 0;
      if (k.r) r = k.r;
      else {
        const d = this.adcDrive(pin), rin = this.adcRin(pin), els = [{ v, i: k.id || k.i, rk: k.rk }]; if (d) els.push(d); if (rin) els.push({ v: this.adcBias(pin), r: rin });
        const u = els.length > 1 ? nodeSolve(els) : v + (l ? -1 : 1) * 1e-3, ri = Math.max(k.rk || 0, Math.abs(v - u) / (k.id || k.i));
        const tau = this.ideal ? 0 : ri * (2 * C_PIN + C_JMP) * this.freq;
        if (m.jt !== c - 1 || !(tau > 0.05)) m.jv = u; else m.jv += (u - m.jv) * (1 - Math.exp(-1 / tau));
        m.jt = c;
        return !this.ideal && ((((this.smart[pin].mode >>> 0) >>> 15) & 7) === 3) ? m.jv + adcLowBow(m.jv) : m.jv;
      }
    }
  }
  const d = this.adcDrive(pin);
  if (d) {
    if (d.r !== undefined) { v = (v * d.r + d.v * r) / (r + d.r); r = r * d.r / (r + d.r); }
    else { const vi = v + (d.v ? 1 : -1) * d.i * r; if (d.rk && Math.abs(d.v - vi) < d.i * d.rk) { v = (v * d.rk + d.v * r) / (r + d.rk); r = r * d.rk / (r + d.rk); } else v = Math.max(0, Math.min(3.3, vi)); }
  }
  const rin = this.adcRin(pin);                          // (the input's own load to VIO / 2: bench67 / bench68)
  if (rin) { v = (v * rin + this.adcBias(pin) * r) / (r + rin); r = r * rin / (r + rin); }
  const tau = this.ideal ? 0 : r * (2 * C_PIN + C_JMP + (((my >>> 18) & 7) === 5 ? C_DAC : 0)) * this.freq;
  if (m.jt !== c - 1 || !(tau > 0.05)) m.jv = v; else m.jv += (v - m.jv) * (1 - Math.exp(-1 / tau));
  m.jt = c;
  return !this.ideal && ((((this.smart[pin].mode >>> 0) >>> 15) & 7) === 3) ? m.jv + adcLowBow(m.jv) : m.jv;   // (the 1x bow near GND, bench70: what the modulator sees)
};
const flkG = (pin, k, i) => {                         // octave k's value in block i (pin's own; output / input below)
  const a = hash32(pin * 131 + k, i), b = hash32(a ^ 0x5BD1E995, i + 1);
  return Math.sqrt(-2 * Math.log((a + 1) / 4294967297)) * Math.cos(2 * Math.PI * b / 4294967296);
};
P2.prototype.adcTouch = function (list, t) {
  for (let k = 0; k < list.length; k++) {
    const pin = list[k], sp = this.smart[pin], [a, b, g, j] = this.adcCoef(pin, t), m = sp.adm;
    if (!m) {
      const x = 0.5 + pin * 0.0137;
      sp.adm = { rc: null, jv: 0, jt: -2, segs: [[t, a, b, g, j]], t, x: this.adcIdeal ? t * a + x - Math.floor(t * a + x) - 1 : x - 1, h: 0, ring: new Uint8Array(ADM_RING), fo: new Float64Array(FLK_K), fi: new Float64Array(FLK_K), so: 0, si: 0, ft: -1 };
      continue;
    }
    const s = m.segs, L = s[s.length - 1];
    if (L[1] === a && L[2] === b && L[3] === g && (L[4] || 0) === j) continue;
    if (t < m.t) t = m.t;                               // (bits already worked out: the change starts after them)
    const rc = m.rc;
    // a jumpered DAC's change, same gain, steady before and after: through the pair's RC (see above)
    if (!b && !L[2] && L[3] === g && !this.adcIdeal && this.wireOf && this.wireOf.has(pin) && this.adcJumpDac(pin)) {
      const y = this.wireOf.get(pin), tau = this.dacTau(y);
      const d0 = rc ? rc.d1 + (rc.d0 - rc.d1) * Math.exp(-Math.max(0, t - rc.ts) / rc.tau) : L[1];
      while (s.length > 1 && s[s.length - 1][0] >= t) s.pop();
      if (tau < 0.05) { m.rc = null; const Z = s[s.length - 1]; if (t <= Z[0]) { Z[1] = a; Z[2] = b; Z[3] = g; } else s.push([t, a, b, g]); }
      else {
        m.rc = { ts: t, d0, d1: a, tau };
        const st = Math.max(1, Math.round(tau / 4));
        for (let j = 0; ; j += st) {
          const v = a + (d0 - a) * Math.exp(-(j + st / 2) / tau), done = Math.abs(v - a) < 2e-4, row = [t + j, done ? a : v, 0, g];
          const Z = s[s.length - 1]; if (t + j <= Z[0]) { Z[1] = row[1]; Z[2] = 0; Z[3] = g; } else s.push(row);
          if (done) break;
        }
      }
      if (s.length > ADM_SEGS) s.splice(0, s.length - ADM_SEGS / 2);
      continue;
    }
    m.rc = null;
    while (s.length > 1 && s[s.length - 1][0] > t) s.pop();   // (a jumper's RC curve still ahead: the new input replaces it)
    const Z = s[s.length - 1];
    if (t <= Z[0]) { Z[1] = a; Z[2] = b; Z[3] = g; Z[4] = j; continue; }
    s.push([t, a, b, g, j]);
    if (s.length > ADM_SEGS) s.splice(0, s.length - ADM_SEGS / 2);
  }
};
// the flicker noise's octaves as of clock c (all of them: after a start or a skip)
P2.prototype.flkAt = function (pin, m, c) {
  let so = 0, si = 0;
  for (let k = 0; k < FLK_K; k++) { const i = Math.floor(c / (1 << (k + FLK_K0))); m.fo[k] = flkG(pin * 2, k, i); m.fi[k] = flkG(pin * 2 + 1, k, i); so += m.fo[k]; si += m.fi[k]; }
  m.so = so; m.si = si; m.ft = c;
};
// step the loop clock by clock to clock T, keeping the last ADM_RING bits
P2.prototype.adcStep = function (pin, m, T) {
  const s = m.segs, ring = m.ring, ideal = this.adcIdeal;
  if (T - m.t > ADM_SKIP + ADM_RING) { m.t = T - ADM_RING; m.ft = -1; }   // (nobody read the bits in between)
  let i = s.length - 1; while (i > 0 && s[i][0] > m.t) i--;
  const lag = this.ideal ? 0 : ADC_LAG_NS * 1e-9 * this.freq, lk = Math.min(2, Math.floor(lag)), lf = lag - lk;
  const no = ADC_NOISE_OUT / FLK_ALLAN, ni = ADC_NOISE_IN / FLK_ALLAN, nw = ADC_NOISE_WHITE * 1.732 / 255, ps = pin * 0x9E37 + 0x51;
  if (!ideal && m.ft < 0) this.flkAt(pin, m, m.t);
  let x = m.x, h = m.h, so = m.so, si = m.si;
  const xr = ADC_WIND_NS * 1e-9 * this.freq;
  while (m.t <= T) {
    while (i + 1 < s.length && s[i + 1][0] <= m.t) i++;
    const g = s[i], a = g[1], b = g[2], end = i + 1 < s.length ? Math.min(T, s[i + 1][0] - 1) : T, nz = ni * g[3], wz = nw * g[3];
    for (let c = m.t; c <= end; c++) {
      let d = b ? a + b * (g[4] ? this.jumpV(pin, m, c) : this.analogAt(pin, c)) : a;
      if (ideal) { d = d < 0 ? 0 : d > 1 ? 1 : d; x += d; const q = x >= 0 ? 1 : 0; x -= q; ring[c & (ADM_RING - 1)] = q; continue; }
      if (!(c & 63) && c !== m.ft) {                  // (an octave's block ends: new values for those octaves)
        for (let k = 0; k < FLK_K; k++) {
          if (c % (1 << (k + FLK_K0))) break;
          const bi = Math.floor(c / (1 << (k + FLK_K0)));
          so -= m.fo[k]; m.fo[k] = flkG(pin * 2, k, bi); so += m.fo[k];
          si -= m.fi[k]; m.fi[k] = flkG(pin * 2 + 1, k, bi); si += m.fi[k];
        }
      }
      d += no * so + nz * si;
      if (wz) { const r = hash32(ps, c % 4294967296); d += wz * ((r & 255) + ((r >>> 8) & 255) + ((r >>> 16) & 255) + (r >>> 24) - 510); }   // (4 uniforms: ~normal)
      d = d < ADC_D_LO ? ADC_D_LO : d > ADC_D_HI ? ADC_D_HI : d;
      const q = x >= 0 ? 1 : 0;
      h = ((h << 1) | q) & 7;                           // (bit 0: this clock's decision, bit 1: the one before, ...)
      x += d - lf * ((h >>> (lk + 1)) & 1) - (1 - lf) * ((h >>> lk) & 1);
      if (x > xr) x = xr; else if (x < -xr) x = -xr;  // (the integrator's rail: see ADC_WIND_NS)
      ring[c & (ADM_RING - 1)] = q;
    }
    m.t = end + 1;
  }
  m.x = x; m.h = h; m.so = so; m.si = si; m.ft = m.t - 1;
};
// the bitstream bit at clock t
P2.prototype.adcBit = function (pin, t) {
  const sp = this.smart[pin];
  // (a jumpered pin whose level a smart pin makes on its own changes without recordPins: re-checked at the read's
  // clock, drivenLevel being per clock; a DAC pin's levels all come through recordPins, so not re-checked)
  if (!sp.adm || (this.wireOf && this.wireOf.has(pin) && t >= sp.adm.segs[sp.adm.segs.length - 1][0] && t >= this.adcChgT && !this.adcJumpDac(pin))) ADC_ONE[0] = pin, this.adcTouch(ADC_ONE, t);
  const m = sp.adm;
  if (t >= m.t) this.adcStep(pin, m, Math.max(t, Math.min(t + 1023, Math.floor(this.now))));   // (ahead in a batch, never past now: changes come at now or later)
  if (m.t - t <= ADM_RING && t >= m.segs[0][0]) return m.ring[t & (ADM_RING - 1)];
  const s = m.segs; let i = s.length - 1; while (i > 0 && s[i][0] > t) i--;   // (too long ago: as if ideal)
  let d = s[i][1] + s[i][2] * (s[i][2] ? (s[i][4] ? this.jumpV(pin, m, t) : this.analogAt(pin, t)) : 0); d = d < 0 ? 0 : d > 1 ? 1 : d;
  return Math.floor((t + 1) * d + 0.5) - Math.floor(t * d + 0.5);
};
const ADC_ONE = [0];
P2.prototype.adcJumpDac = function (pin) { const y = this.wireOf.get(pin); return y !== undefined && y !== pin && ((this.smart[y].mode >>> 18) & 7) === 5; };

// ── breadboard: parts wired to the pins ─────────────────────────────────────────────────────────────────────────
// A small circuit outside the chip (P2.parseBreadboard, P2.setCircuit): resistors, capacitors, potentiometers, LEDs,
// diodes, push buttons, switches, light-dependent resistors, signal generators and wires, between the pins, GND, 3V3
// and named nodes. Solved by nodal analysis: backward Euler for the capacitors, piecewise-linear diodes (LEDs, and
// each circuit pin's clamp diodes to VIO and GND), stepped on a fixed grid (dt from the circuit's time constants and
// generator frequencies, 25 ns .. 1 us) lazily, when something reads a circuit pin. Over each step a pin brings what
// it drove, averaged exactly from the pin log / DAC log (per clock for a smart pin making its own output), through
// the pad strength its mode picks (ADC_DRIVE: fast ~15 ohms, 1k5, 15k, 150k, 1 mA / 100 uA / 10 uA current drives;
// a DAC pin through DAC_R): a PWM pin into an RC filter gives its average. A pin also brings an analog source set on
// it (setSource) through 1 ohm. What a circuit pin reads: IN is its node's voltage against VIO/2 (a pin driving fast
// reads what it drives, as before, timing included); analogAt, so an ADC pin, is the node's voltage clock by clock
// (between steps linearly). A wire joining only pins (no parts) is a jumper (setWires, with its measured timing).
// The steps already taken ahead of now are taken back when a pin change lands in them (recordPins), and the circuit
// is brought up to a smart-pin change, a clock change, a part change before it happens (bbSync), so the result never
// depends on when something looked. The state at the last step at or before now (anchor) is all a copy of the chip needs;
// the history of steps (for readers a little behind, the trace, LED brightness) is kept off the copied state.
const BB_KIND = { r: 'r', res: 'r', resistor: 'r', c: 'c', cap: 'c', capacitor: 'c', pot: 'pot', potentiometer: 'pot', trimpot: 'pot',
  led: 'led', d: 'd', diode: 'd', button: 'button', btn: 'button', pushbutton: 'button', switch: 'switch', sw: 'switch', toggle: 'switch',
  ldr: 'ldr', photocell: 'ldr', photoresistor: 'ldr', wire: 'wire', jumper: 'wire', gen: 'gen', generator: 'gen', siggen: 'gen',
  asw: 'asw', aswitch: 'asw', analogswitch: 'asw', tgate: 'asw',
  l: 'l', ind: 'l', inductor: 'l', coil: 'l', choke: 'l',
  npn: 'npn', '2n3904': 'npn', q2n3904: 'npn', pnp: 'pnp', '2n3906': 'pnp', q2n3906: 'pnp',
  nmos: 'nmos', nfet: 'nmos', nch: 'nmos', pmos: 'pmos', pfet: 'pmos', pch: 'pmos',      // (v239: MOSFETs; and any part's own name is a keyword - "ao3400a D G S")
  photo: 'photo', phototransistor: 'photo',
  opamp: 'opamp', comp: 'comp', comparator: 'comp', vreg: 'vreg', regulator: 'vreg', ldo: 'vreg' };      // (v258-pre2: the op-amp, the comparators and the regulator)      // (v258-pre1: the phototransistor - its light from an LED of the circuit, or a level)
// Diodes, LEDs and transistors are solved by their equations (v181: src/bbparts.js, shared with the P1's solver).
const BBParts = (typeof self !== 'undefined' && self.BBParts) || (typeof globalThis !== 'undefined' && globalThis.BBParts) || require('./bbparts.js');
const BB_PREFIX = { r: 'R', c: 'C', pot: 'POT', led: 'LED', d: 'D', button: 'BTN', switch: 'SW', ldr: 'LDR', wire: 'W', gen: 'GEN', asw: 'ASW', npn: 'Q', pnp: 'Q', l: 'L', nmos: 'M', pmos: 'M', photo: 'Q', opamp: 'U', comp: 'U', vreg: 'U' };
const LED_VF = { red: 1.8, orange: 1.9, yellow: 2.0, green: 2.1, blue: 2.8, white: 2.9, ir: 1.2 };
const BB_SI = { p: 1e-12, n: 1e-9, u: 1e-6, 'µ': 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6, G: 1e9, R: 1, r: 1 };
const BB_GMIN = 1e-12, BB_OFF = 0, BB_CLOSED = 0.05, BB_IDRV_SAT = 15, BB_HIST = 16384;
const BB_DT_MIN = 25e-9, BB_DT_MAX = 1e-6;
// '10k', '4k7', '100n', '2.2uF', '50%', '1.65V', '1e-6'
const bbNum = s => {
  s = String(s).trim();
  let m = /^([+-]?\d+)([pnuµmkKMGRr])(\d+)$/.exec(s);
  if (m) return +(m[1] + '.' + m[3]) * BB_SI[m[2]];
  m = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)\s*([pnuµmkKMG]?)(?:ohms?|Ω|f|F|hz|Hz|HZ|v|V|s|A|H)?(%)?$/.exec(s);
  if (!m) return NaN;
  return +m[1] * (m[2] ? BB_SI[m[2]] : 1) * (m[3] ? 0.01 : 1);
};
// a node's name: P0..P63, GND, 3V3 (VIO, VDD, VCC, 3.3V), or any other name (a node of the circuit's own)
const bbNet = s => {
  const u = String(s).toUpperCase();
  if (/^P\d\d?$/.test(u) && +u.slice(1) < 64) return 'P' + (+u.slice(1));
  if (u === 'GND' || u === 'VSS' || u === '0V') return 'GND';
  if (u === '3V3' || u === 'VIO' || u === 'VDD' || u === 'VCC' || u === '3.3V') return '3V3';
  return /^[A-Za-z_][\w.]*$/.test(s) ? String(s) : null;
};
const bbFrac = v => v > 1 ? v / 100 : v;              // (a position or light level: 0..1, or a percentage)
// Parse a breadboard description, one part per line (anything after ' or // is a note):
//   [NAME:] KIND nodes... values... [key=value...]
//   r A B 10k                 resistor                     c A B 100n [v0=0]         capacitor
//   pot A W B 10k [40%]       potentiometer, W the wiper, 40% of the way from B to A (pot W 10k: A = 3V3, B = GND)
//   led A K [red]             LED, anode A, cathode K      d A K                     diode (vf=0.65)
//   button A B [nc]           push button (or normally closed)   switch A B [on]   toggle switch
//   switch C U D [up|down]    (v258) a toggle switch with two throws: C to U (up, as it starts unless down is written) or C to D
//   opamp P N O [VCC VEE] [LM358]  (v258-pre2) an op-amp: in+, in-, out, and its supplies (3V3 and GND unless given); an ordinary
//                             rail-to-rail one (1 MHz, 1 V/us) unless a part is named (LM358, MCP6002, or a part line of the block:
//                             part NAME opamp gain= gbw= sr= vos= hi= lo= rout= ilim= iq=)
//   comp P N O [VCC VEE] [oc] [LM393]  a comparator: its output high while in+ is above in- (oc: open collector - it only pulls down)
//   vreg IN OUT [GND] [3.3] [LM1117-3.3]  a voltage regulator: OUT held that many volts above GND while IN is high enough (drop=0.3 V,
//                             ilim=0.5 A unless a part is named: LM1117-3.3, AMS1117-3.3, MCP1700-3.3, LM7805)
//   photo C E [led=LED1] [ctr=100%] [light=50%] [iph=2m]  (v258) a phototransistor, collector C, emitter E: its collector's
//                             current is that LED's current times ctr - or, with no LED, iph (2 mA) times the light; it falls away
//                             as C comes down to E (0.1 V: a transistor's saturation)
//   ldr A B [light=50%]       light-dependent resistor (1M dark .. 1k bright)
//   gen A B sine 1.65 1 1k    signal generator: kind (dc sine square triangle saw sweep noise), centre volts,
//                             amplitude, Hz [duty= rms= phase= f0= f1= dur= log r=50 (output resistance; a dc one's is 0.1)]
//                             (v258: the amplitude may be written ±1V or +-1V, and every figure with its unit: 1.65V 1kHz)
//   asw A B CTL [50] [low]    analog switch (a 4066 gate): A and B joined through its on resistance (r=50) while CTL is
//                             above 1.65 V (low: while it is below); CTL draws no current
//                             (high is the default and may be written; low = activelow = inverted = nc)
//   l A B 1m [r=0.5] [isat=A] inductor (henries: 1m, 100u, 4u7), r its winding's resistance (0.5 ohms unless given),
//                             isat: the current at which its core has lost half its inductance (none: it never saturates)
//   (a capacitor takes esr=ohms: its series resistance, 0 unless given)
//   d A K [schottky | 1n4001] a diode, anode A: a 1N4148 unless a type is given (1n5817 = schottky), or vf=0.3: that at 10 mA
//   npn C B E [hfe=N]         a 2N3904 (also written 2n3904 C B E): collector, base, emitter; its real gain curve
//   pnp C B E [hfe=N]         a 2N3906 (also 2n3906 C B E)         unless hfe= fixes the gain
//   nmos D G S [AO3400A]      (v239) a MOSFET: drain, gate, source; N-channel (a 2N7000 unless a part is named) or
//   pmos D G S [AO3401A]      P-channel (a BS250). Its body diode is in it. Also written by the part's name: ao3400a D G S
//   npn C B E [BC547B]        (v239) a transistor or a diode by the name of a part: the app's own (BBParts.LIBRARY) or the block's:
//   part NAME KIND key=value...   A PART OF THE PROGRAM'S OWN, from its data sheet's figures (BBParts.definePart) - not a
//                             thing on the board: a name the lines of this block may use. KIND: d, npn, pnp, nmos, pmos -
//                             and (v258) r, c, l, led, ldr, asw with their own settings (part ELKO100 c 100u esr=0.1): written
//                             where the value goes (c a b ELKO100, or ELKO100 a b). Its name may not read as a value or as a
//                             designator (R1, C3).
//       part AO3400A nmos vth=1.05 rds=0.018@10 rds=0.024@2.5 ciss=630p coss=75p crss=50p vsd=0.7@1   ' the sheet it is from
//   wire A B                  joins two nodes (between pins only: a jumper)
//   sub NAME node node ...    (v241) A SUB-CIRCUIT OF THE BLOCK'S OWN, to a line "end": part lines between its named nodes
//   [U1:] NAME A B ...        and its own; a use gives its nodes in order and is expanded into parts U1.R1 ... on U1.node
//   sub NAME a b from DRAWING (v257) ONE LINE, NO END: the sub's inside is the schematic of that name (the page gives its lines)
//   sub NAME a b r=10k        (pre7) VALUES after the nodes, each with what it is unless a use says (U1: NAME x y r=4k7);
//                             the sub's lines write one as $r (r a b $r - also inside key=value, and on a use of another sub)
// Returns { parts: [{ id, kind, nets, ... }], errors: [{ line, msg }], defs: { name: the block's own parts },
//   subs: [{ name, nodes, line, end, uses }], insts: [{ id, of, nets, line }] } (line counted from 1; a part of a use has sub, of)
P2.parseBreadboard = function (text) {
  const parts = [], errors = [], count = {}, defs = {}, insts = [], seen = new Set();
  let used = new Set(), sink = parts;
  const lines = String(text || '').split(/\r?\n/);
  // (v258-pre14; Chip, 21 Dec 2026, of a drawn LED gone dark: the block's own unnamed  r  had been named R1 before the drawing's R1
  // was read - "two parts are called R1", and the drawn one was left out. "yes, fix it") THE NAMES WRITTEN ANYWHERE IN THE BLOCK
  // ARE KEPT FOR THEIR PARTS: a part with no name gets the next number none of them has (outside a sub's own lines)
  const reserved = new Set(); { let inSub = 0; for (const raw of lines) { const t = raw.replace(/'.*$/, '');
    if (/^\s*sub\s/i.test(t)) inSub++; else if (/^\s*end\b/i.test(t)) inSub = Math.max(0, inSub - 1);
    else if (!inSub) { const m = /^\s*([A-Za-z_]\w*)\s*:/.exec(t); if (m) reserved.add(m[1].toUpperCase()); } } }
  // (v239) the block's own parts first: a line may use a part defined below it
  const isDef = raw => /^\s*part\s/i.test(raw);
  lines.forEach((raw, li) => { if (!isDef(raw)) return;
    const d = BBParts.definePart(raw.replace(/^\s*part\s+/i, '')); if (d.error) return errors.push({ line: li + 1, msg: d.error });
    const k = d.name.toLowerCase(); if (BB_KIND[k] && !BBParts.PARTS[k]) return errors.push({ line: li + 1, msg: `a part cannot be called "${d.name}": that is a kind of part` });
    if (!Number.isNaN(bbNum(d.name)) || /^(R|C|L|D|Q|M|U|W|LED|LDR|SW|BTN|POT|ASW|GEN)\d+$/i.test(d.name)) return errors.push({ line: li + 1, msg: `a part cannot be called "${d.name}": that reads as ${Number.isNaN(bbNum(d.name)) ? 'a designator' : 'a value'} (a name such as ELKO100 or LDR_GL55)` });
    if (defs[k]) return errors.push({ line: li + 1, msg: `two parts are called ${d.name}` });
    d.defLine = li + 1; defs[k] = d; });
  const known = k => defs[k] || BBParts.PARTS[k] || null;
  // (v241) SUB-CIRCUITS: "sub NAME node node ..." to "end" is a circuit of the block's own with named nodes - not parts
  // on the board, a kind of part its lines may use: "U1: NAME P3 m1 vmot". Each use is EXPANDED HERE into ordinary
  // parts (SPICE's .subckt, flattened): its parts are called U1.R1 ..., its inner nodes U1.name, its named nodes are
  // the nodes the line gives; pins, GND and 3V3 inside it are the board's. So both chips' solvers, the window, the
  // scope and an AI's runs have nothing new to know. A sub may use another (not itself); a part line may be anywhere.
  const subs = {}, skip = new Set();
  { let open = null;
    lines.forEach((raw, li) => {
      const line = raw.replace(/('|\/\/).*$/, '').trim(), m = /^sub(?:\s+(.*))?$/i.exec(line);
      if (m) { skip.add(li);
        if (open) return errors.push({ line: li + 1, msg: `sub ${open.name} is still open: end it before another sub begins` });
        // (v257-pre3; Chip, 19 Dec 2026: "Is is possible to define a subcircuit schematically?" - "Yes, that is a great idea.")
        //   sub INVERTER in out from inverter_cell      ONE LINE, NO END: the sub-circuit's inside is the schematic of that name
        // (a comment that opens { schematic inverter_cell ; its pins are that drawing's wire ends of these names). The page
        // reads the drawing and puts its lines AFTER the block's own, as  sub INVERTER in out ... end  - which here is that
        // declared sub's body, not a second sub of the name (src/breadboard.js blockOf; src/schematic.js forSub). A declared
        // sub with no body given (the block parsed by itself) has its name and nodes and nothing inside.
        let rest = m[1] || '', decl = null; { const fm = /^(.*\S)\s+from\s+([A-Za-z_]\w*)$/i.exec(rest); if (fm) { rest = fm[1]; decl = fm[2]; } }
        const t = rest.split(/[\s,]+/).filter(Boolean), name = t.shift() || '', k = name.toLowerCase(), nodes = [], params = []; let bad = null;
        if (!/^[A-Za-z_][\w+-]*$/.test(name)) bad = 'a sub-circuit needs a name and its nodes (sub HALFBRIDGE in out vm ... end)';
        else if (BB_KIND[k] || known(k) || k === 'part' || k === 'sub' || k === 'end') bad = `a sub-circuit cannot be called "${name}": that is a part`;
        else if (subs[k] && !(subs[k].from && !subs[k].given && !decl)) bad = `two sub-circuits are called ${name}`;
        else if (!t.length || /=/.test(t[0])) bad = `sub ${name} needs at least one node (sub ${name} in out ...)`;
        else for (const w of t) {
          // (v241-pre7) a value of the sub's, with what it is unless a use says otherwise: r=10k - its lines write it $r
          const pv = /^([A-Za-z_]\w*)=(.+)$/.exec(w);
          if (pv) { if (!nodes.length) { bad = `sub ${name} needs a node before its values (sub ${name} in out ${w})`; break; } if (params.some(q => q.name.toLowerCase() === pv[1].toLowerCase())) { bad = `sub ${name} has ${pv[1]} twice`; break; } params.push({ name: pv[1], def: pv[2] }); continue; }
          if (params.length) { bad = `sub ${name}: its nodes come first, then its values (${w} is after ${params[0].name}=)`; break; }
          const n = bbNet(w);
          if (!n || /=/.test(w)) { bad = `"${w}" is not a node's name`; break; }
          if (/^(P\d+|GND|3V3)$/.test(n)) { bad = `${w} is the board's own: a sub-circuit's nodes have names of their own (a pin, GND or 3V3 may be used inside it as it is)`; break; }
          if (nodes.includes(n)) { bad = `sub ${name} names ${n} twice`; break; }
          nodes.push(n); }
        if (bad) errors.push({ line: li + 1, msg: bad });
        if (decl) { if (!bad) subs[k] = { name, nodes, params, line: li + 1, end: li + 1, body: [], uses: 0, bad: false, from: decl, given: false }; return; }
        if (!bad && subs[k] && subs[k].from && !subs[k].given) { open = subs[k]; open.given = true; open.bodyAt = li + 1; return; }      // (the body of a sub the block declared from a schematic)
        open = { name, nodes, params, line: li + 1, end: 0, body: [], uses: 0, bad: !!bad }; return; }
      if (/^end$/i.test(line)) { skip.add(li);
        if (!open) return errors.push({ line: li + 1, msg: 'end, with no sub before it' });
        if (open.from) open.bodyEnd = li + 1; else open.end = li + 1; if (!open.bad) subs[open.name.toLowerCase()] = open; open = null; return; }
      if (open) { skip.add(li); if (line && !isDef(raw)) open.body.push(li); }
    });
    if (open) { errors.push({ line: open.line, msg: `sub ${open.name} has no end` }); if (!open.bad) subs[open.name.toLowerCase()] = open; }
  }
  // one use of a sub-circuit: its lines once more, in the use's own names
  const inst = (S, id, toks, li, cx, err) => {
    const depth = cx ? cx.depth : 0;
    if (depth >= 6) return err(`sub-circuits inside one another too deep (does ${S.name} use itself?)`);
    const nets = [], vals = {}; for (const q of S.params) vals[q.name.toLowerCase()] = q.def;
    for (const t of toks) {
      const kv = /^([A-Za-z_]\w*)=(.*)$/.exec(t);
      if (kv) { const q = S.params.find(x => x.name.toLowerCase() === kv[1].toLowerCase());
        if (!q) return err(S.params.length ? `${S.name} has no value "${kv[1]}" (it has: ${S.params.map(x => x.name + '=' + x.def).join(' ')})` : `${S.name} is a sub-circuit with no values of its own: its line gives its nodes only (${S.name} ${S.nodes.join(' ')})`);
        if (!kv[2]) return err(`${kv[1]}= needs its value (${q.name}=${q.def})`);
        vals[q.name.toLowerCase()] = kv[2]; continue; }
      const n = bbNet(t); if (!n) return err(`"${t}" is not a pin (P0..P63), GND, 3V3 or a node name`);
      nets.push(cx ? cx.net(n) : n); }
    if (nets.length !== S.nodes.length) return err(`${S.name} has ${S.nodes.length} node${S.nodes.length > 1 ? 's' : ''} (${S.nodes.join(' ')}): ${nets.length} given`);
    const pre0 = cx ? cx.pre : '', cnt = cx ? cx.count : count;
    if (!id) do { cnt.U = (cnt.U || 0) + 1; id = 'U' + cnt.U; } while (used.has((pre0 + id).toUpperCase()));
    const full = pre0 + id;
    if (used.has(full.toUpperCase())) return err(`two parts are called ${full}`);
    used.add(full.toUpperCase()); S.uses++;
    const map = Object.create(null); S.nodes.forEach((n, i) => { map[n] = nets[i]; });
    const pre = full + '.';
    insts.push({ id: full, of: S.name, nets, line: li + 1, vals });
    const sub = { pre, sub: full, of: S.name, depth: depth + 1, count: {}, vals, net: n => /^(P\d+|GND|3V3)$/.test(n) ? n : n in map ? map[n] : pre + n };
    for (const bl of S.body) one(lines[bl], bl, sub);
  };
  const one = (raw, li, cx) => {
    let line = raw.replace(/('|\/\/).*$/, '').trim();
    if (!line) return;
    // (v241-pre7) $name in a sub's line: the value this use has for it (the use's own, else the sub's)
    if (cx && /\$/.test(line)) { let no = null; line = line.replace(/\$([A-Za-z_]\w*)/g, (m, nm) => { const v = cx.vals[nm.toLowerCase()]; if (v === undefined) { no = no || nm; return m; } return v; });
      if (no) { const m = `in sub ${cx.of}: $${no} is not a value of this sub (they are named after its nodes: sub ${cx.of} ... ${no}=10k)`, k = li + '|' + m; if (!seen.has(k)) { seen.add(k); errors.push({ line: li + 1, msg: m }); } return; } }
    const err = msg => { const m = cx ? `in sub ${cx.of}: ${msg}` : msg, k = li + '|' + m; if (seen.has(k)) return; seen.add(k); errors.push({ line: li + 1, msg: m }); };
    let toks = line.split(/[\s,]+/).filter(Boolean), id = null;
    if (/^[A-Za-z_]\w*:$/.test(toks[0])) { id = toks.shift().slice(0, -1); }
    else if (toks.length > 1 && toks[1] === ':') { id = toks[0]; toks = toks.slice(2); }
    const kw = (toks.shift() || '').toLowerCase(), byName = BB_KIND[kw] ? null : known(kw), kind = BB_KIND[kw] || (byName && byName.kind);
    if (!kind && subs[kw]) return inst(subs[kw], id, toks, li, cx, err);
    if (!kind) return err(`unknown part "${kw}" (r, c, l, pot, led, d, npn, pnp, nmos, pmos, photo, button, switch, asw, ldr, gen, opamp, comp, vreg, wire - or a part's name: ${Object.values(BBParts.PARTS).filter(p => p.fig).map(p => p.name).join(', ')}, or one this block defines with "part NAME KIND ...", or a sub-circuit it defines with "sub NAME nodes ... end")`);
    const opts = {}, nums = [], words = [];
    for (let t of toks) {
      const kv = /^([A-Za-z]\w*)=(.*)$/.exec(t);
      if (kv) { opts[kv[1].toLowerCase()] = kv[2].replace(/^(±|\+-|\+\/-)/, ''); continue; }
      t = t.replace(/^(±|\+-|\+\/-)(?=[\d.])/, '');                      // (v258: an amplitude written ±1V or +-1V)
      if (/^\d/.test(t) && known(t.toLowerCase())) { words.push(t); continue; }      // (v239) a part's name that begins with a digit: 2N7000, 1N5819
      if (/^[+-]?[\d.]/.test(t) && (kind === 'vreg' && /^\d+(\.\d+)?V$/i.test(t) || !/^3\.?3?V3?$/i.test(t))) { const v = bbNum(t); if (Number.isNaN(v)) return err(`can't read the value "${t}"`); nums.push(v); continue; }      // (v258-pre2: a regulator's 3.3V is its value, not the rail)
      words.push(t);
    }
    const semi = kind === 'd' || kind === 'npn' || kind === 'pnp' || kind === 'nmos' || kind === 'pmos';
    const own = kind === 'r' || kind === 'c' || kind === 'l' || kind === 'led' || kind === 'ldr' || kind === 'asw' || kind === 'opamp' || kind === 'comp' || kind === 'vreg';      // (v258: a part of the block's own by name)
    const flagWords = kind === 'led' ? Object.keys(LED_VF) : kind === 'd' ? Object.keys(BBParts.DIODES) : kind === 'gen' ? ['dc', 'sine', 'square', 'triangle', 'saw', 'sweep', 'noise', 'log'] : kind === 'button' ? ['nc', 'no', 'pressed'] : kind === 'switch' ? ['on', 'off', 'up', 'down'] : kind === 'comp' ? ['oc'] : kind === 'opamp' || kind === 'vreg' ? [kind] : kind === 'asw' ? ['low', 'high', 'activelow', 'activehigh', 'inverted', 'nc', 'no'] : [];
    const nets = [], flags = [];
    // (v239) a part's name on a semiconductor's line (npn c b GND BC547B; type=BC547B the same): the last word that is one,
    // when the line has more words than the part has legs - so a node may still be called as a part is
    let named = byName;
    if (semi && opts.type !== undefined && !named) { named = known(String(opts.type).toLowerCase()); if (!named && kind !== 'd') return err(`no part is called "${opts.type}" (define it in this block: part ${opts.type} ${kind} ...)`); }
    if (semi && !named && words.length > (kind === 'd' ? 1 : 3)) for (let k = words.length - 1; k >= 0; k--) { const d = known(words[k].toLowerCase()); if (d && !(kind === 'd' && flagWords.includes(words[k].toLowerCase()))) { named = d; words.splice(k, 1); break; } }
    if (own && !named) for (let k = words.length - 1; k >= 0; k--) { const d = known(words[k].toLowerCase()); if (d && d.kind === kind) { named = d; words.splice(k, 1); break; } }
    if (named && named.kind !== kind) return err(`${named.name} is ${{ d: 'a diode', npn: 'an NPN transistor', pnp: 'a PNP transistor', nmos: 'an N-channel MOSFET', pmos: 'a P-channel MOSFET', r: 'a resistor', c: 'a capacitor', l: 'an inductor', led: 'an LED', ldr: 'a light-dependent resistor', asw: 'an analog switch', opamp: 'an op-amp', comp: 'a comparator', vreg: 'a voltage regulator' }[named.kind]}, not ${kind === 'd' ? 'a diode' : 'a ' + kind}`);
    const M = own && named ? named.m : {};                                // (its figures: what the line does not say itself)
    for (const w of words) { if (flagWords.includes(w.toLowerCase())) flags.push(w.toLowerCase()); else { const n = bbNet(w); if (!n) return err(`"${w}" is not a pin (P0..P63), GND, 3V3 or a node name`); nets.push(n); } }
    const on = (k, d) => { const v = opts[k] !== undefined ? bbNum(opts[k]) : d; return Number.isNaN(v) ? d : v; };
    const p = { id: null, kind, nets: null };
    if (kind === 'pot') {
      if (nets.length === 1) p.nets = ['3V3', nets[0], 'GND'];
      else if (nets.length === 3) p.nets = nets;
      else return err('a pot needs its wiper (pot P0 10k) or all three ends (pot 3V3 P0 GND 10k)');
      p.r = on('r', nums[0] ?? 10000); p.pos = Math.max(0, Math.min(1, bbFrac(on('pos', nums[1] ?? 0.5))));
    } else if (kind === 'asw') {
      if (nets.length !== 3) return err('an analog switch needs its two ends and its control (asw A B P4)');
      p.nets = nets; p.r = Math.max(1e-3, on('r', nums[0] ?? M.r ?? 50)); p.inv = flags.some(f => f === 'low' || f === 'activelow' || f === 'inverted' || f === 'nc');
    } else if (kind === 'npn' || kind === 'pnp') {
      if (nets.length !== 3) return err(`a transistor needs its collector, base and emitter (${kw} out P4 GND)`);
      p.nets = nets; { const h = on('hfe', on('beta', nums[0] ?? 0)); p.hfe = h > 0 ? Math.max(1, Math.min(2000, h)) : null; } p.model = kind === 'npn' ? '2N3904' : '2N3906';
      if (named) { p.model = named.name; p.def = named.m; }
    } else if (kind === 'photo') {
      if (nets.length === 1) nets.push('GND');
      if (nets.length !== 2) return err(`a phototransistor needs its collector and emitter (photo P4 GND led=LED1)`);
      p.nets = nets; p.led = opts.led ? String(opts.led) : null; p.ctr = Math.max(0, on('ctr', 1));      // (a ratio: 100% or 1; 200% is 2)
      p.light = Math.max(0, Math.min(1, bbFrac(on('light', 0.5)))); p.iph = Math.max(0, on('iph', 2e-3));
      if (cx && p.led) p.led = cx.pre + p.led;
    } else if (kind === 'opamp' || kind === 'comp') {      // (v258-pre2) in+ in- out [vcc vee]: a hidden node of its own is added when it is built (BBParts.mkAmp)
      if (nets.length === 3) nets.push('3V3', 'GND');
      if (nets.length !== 5) return err(`${kind === 'opamp' ? 'an op-amp' : 'a comparator'} needs in+, in- and its output (${kw} P0 n P1), and then both its supplies or neither (${kw} P0 n P1 V5 GND)`);
      const d = named || known(kind === 'opamp' ? 'mcp6002' : flags.includes('oc') ? 'lm393' : 'mcp6541');
      p.nets = nets; p.model = named ? named.name : kind === 'opamp' ? 'op-amp' : flags.includes('oc') ? 'comparator (open collector)' : 'comparator';
      p.def = flags.includes('oc') && !d.m.oc ? Object.assign({}, d.m, { oc: 1 }) : d.m; if (!named) p.def = BBParts.ampModel(kind, Object.assign({}, flags.includes('oc') ? { oc: 1 } : {}));
      for (const k of ['gain', 'gbw', 'sr', 'vos', 'hi', 'lo', 'rout', 'ilim', 'iq', 'ron']) if (opts[k] !== undefined) { p.def = BBParts.ampModel(kind, Object.assign({}, p.def, { [k]: k === 'gain' && /db$/i.test(opts[k]) ? Math.pow(10, parseFloat(opts[k]) / 20) : k === 'sr' && /\/[uµ]s$/i.test(opts[k]) ? bbNum(opts[k].replace(/V?\/[uµ]s$/i, '')) * 1e6 : bbNum(opts[k]) })); }
      p.inner = '~' + (cx ? cx.pre : '') + '@int';      // (named after the part when it has its id: see below)
    } else if (kind === 'vreg') {
      if (nets.length === 2) nets.push('GND');
      if (nets.length !== 3) return err('a regulator needs its input and its output, and its ground unless that is GND (vreg V5 3V3x [GND] 3.3)');
      const d = named || null; p.nets = nets; p.def = d ? Object.assign({}, d.m) : BBParts.vregModel({}); p.model = d ? d.name : 'regulator';
      if (nums[0] !== undefined) p.def.v = nums[0]; for (const k of ['drop', 'ilim', 'iq', 'rout']) if (opts[k] !== undefined) p.def[k] = bbNum(opts[k]); if (opts.v !== undefined) p.def.v = bbNum(opts.v);
    } else if (kind === 'switch' && nets.length === 3) {      // (v258-pre1) a toggle switch with two throws: common, up, down
      p.nets = nets; p.on = !flags.includes('down'); p.throws = 2;
    } else if (kind === 'nmos' || kind === 'pmos') {
      if (nets.length !== 3) return err(`a MOSFET needs its drain, gate and source (${kw} out P4 GND)`);
      const d = named || known(kind === 'nmos' ? '2n7000' : 'bs250');
      p.nets = nets; p.model = d.name; p.def = d.m;
    } else {
      if (nets.length === 1 && kind !== 'wire') nets.push('GND');
      if (nets.length !== 2) return err(`${kw} needs two ends (${kw} P0 GND ...)`);
      p.nets = nets;
      if (named && own) p.model = named.name;
      if (kind === 'r') { p.r = on('r', nums[0] ?? M.r); if (!(p.r > 0)) return err('a resistor needs its value (r P0 GND 10k)'); }
      else if (kind === 'l') { p.l = on('l', nums[0] ?? M.l); if (!(p.l > 0)) return err('an inductor needs its value (l 3V3 sw 1m)'); p.rs = Math.max(1e-3, on('r', on('rs', nums[1] ?? M.r ?? 0.5))); p.isat = Math.max(0, on('isat', M.isat ?? 0)); }
      else if (kind === 'c') { p.c = on('c', nums[0] ?? M.c); if (!(p.c > 0)) return err('a capacitor needs its value (c P0 GND 100n)'); p.v0 = on('v0', M.v0 ?? 0); p.esr = Math.max(0, on('esr', M.esr ?? 0)); }
      else if (kind === 'led') { p.color = flags[0] || (opts.color || M.color || 'red').toLowerCase(); p.vf = on('vf', M.vf ?? LED_VF[p.color] ?? 1.8); p.rs = on('rs', M.rs ?? 8); }
      else if (kind === 'd') { p.type = flags[0] || (opts.type && BBParts.DIODES[String(opts.type).toLowerCase()] ? String(opts.type).toLowerCase() : '1n4148'); p.vf = opts.vf !== undefined ? on('vf', 0.65) : null; if (named && !flags[0]) { p.type = named.name.toLowerCase(); p.def = named.m; } }
      else if (kind === 'button') { p.nc = flags.includes('nc'); p.pressed = flags.includes('pressed'); }
      else if (kind === 'switch') { p.on = flags.includes('on') || flags.includes('up'); }
      else if (kind === 'ldr') { p.light = Math.max(0, Math.min(1, bbFrac(on('light', nums[0] ?? M.light ?? 0.5)))); p.dark = on('dark', M.dark ?? 1e6); p.bright = on('bright', M.bright ?? 1000); }
      else if (kind === 'gen') {
        const k = flags.find(f => f !== 'log') || (opts.kind || 'sine').toLowerCase();
        p.spec = { kind: k, v: on('v', nums[0] ?? 1.65), amp: on('amp', nums[1] ?? (k === 'dc' ? 0 : 1)), f: on('f', nums[2] ?? 1000), duty: on('duty', 0.5), phase: on('phase', 0),
          rms: on('rms', 0), f0: on('f0', 100), f1: on('f1', 10000), dur: on('dur', 0.01), log: flags.includes('log') };
        p.r = Math.max(0.01, on('r', k === 'dc' ? 0.1 : 50));      // (v258-pre1; Chip, 05:20: a dc generator is a bench supply - 0.1 ohm unless written; "Yes, good idea.")
      }
    }
    const pre0 = cx ? cx.pre : '', cnt = cx ? cx.count : count;
    if (!id) { const pre = BB_PREFIX[kind]; do { cnt[pre] = (cnt[pre] || 0) + 1; id = pre + cnt[pre]; } while (used.has((pre0 + id).toUpperCase()) || (!pre0 && reserved.has(id.toUpperCase()))); }
    id = pre0 + id;
    if (used.has(id.toUpperCase())) return err(`two parts are called ${id}`);
    used.add(id.toUpperCase()); p.id = id; p.line = li + 1;
    if (p.inner) p.inner = '~' + id + '.int';
    if (cx) { p.nets = p.nets.map(cx.net); p.sub = cx.sub; p.of = cx.of; }      // (a part of a sub-circuit's use: its line is the sub's)
    sink.push(p);
  };
  lines.forEach((raw, li) => { if (!isDef(raw) && !skip.has(li)) one(raw, li, null); });
  // (v258-pre1) a phototransistor's LED is a part of the circuit, by its name
  for (const p of parts) if (p.kind === 'photo' && p.led) { const q = parts.find(q => (q.kind === 'led' || q.kind === 'd') && q.id.toUpperCase() === p.led.toUpperCase());
    if (q) p.led = q.id; else errors.push({ line: p.line, msg: `${p.id}: no LED is called ${p.led} (its light comes from an LED of this circuit, by its name)` }); }
  // a sub-circuit nothing uses is read all the same, so that what is wrong in it is said
  for (const k in subs) if (!subs[k].uses) { const S = subs[k], u = used, n = insts.length; used = new Set(); sink = [];
    inst(S, '_', S.nodes.slice(), S.line - 1, null, msg => errors.push({ line: S.line, msg })); S.uses = 0; used = u; sink = parts; insts.length = n; }
  return { parts, errors, defs, subs: Object.values(subs).map(S => ({ name: S.name, nodes: S.nodes, params: S.params, line: S.line, end: S.end, uses: S.uses, from: S.from || undefined, given: S.from ? !!S.given : undefined })), insts };
};
// the breadboard block in a program's source: { breadboard ... } or {{ breadboard ... }} (null if none);
// line: the source line (from 1) of the block's first line of parts
P2.BB_KIND = BB_KIND;      // (v257-pre14: src/schematic.js KINDS is held to it - a box named for a kind is that part)
P2.findBreadboard = function (src) {
  // (v256-pre11) { breadboard from NAME ... }: the block takes its parts and wiring from the schematic of that name (a comment
  // that opens { schematic NAME - src/schematic.js forBlock; the page's Breadboard.blockOf puts them with the block's lines).
  // `from` is that name (or null); the text is the block's own lines, after the name.
  const m = /\{\{?[ \t]*breadboard\b(?:[ \t]+from[ \t]+([A-Za-z_]\w*))?([^}]*)\}/i.exec(String(src || ''));
  if (!m) return null;
  const before = src.slice(0, m.index + m[0].length - 1 - m[2].length);
  return { text: m[2], line: before.split('\n').length, index: m.index, length: m[0].length, from: m[1] || null };
};
// what a part's settings make of it, as the solver needs: conductances (lin), capacitors, diodes, generators
P2.prototype.bbBuild = function (c) {
  const n = c.n, ref = name => c.ref[name], lin = [], caps = [], dev = [], gens = [], asw = [], ind = [], cb = [], terms = [], nL = c.parts.filter(p => p.kind === 'l').length, devOf = {};
  for (let i = 0; i < c.parts.length; i++) {
    const p = c.parts[i], [A, B, C] = p.nets.map(ref);
    if (p.kind === 'r') lin.push([A, B, 1 / Math.max(1e-3, p.r)]);
    else if (p.kind === 'pot') { lin.push([A, B, 1 / Math.max(1, p.r * (1 - p.pos))]); lin.push([B, C, 1 / Math.max(1, p.r * p.pos)]); }   // (pos 1: the wiper at A)
    else if (p.kind === 'button') { if (p.pressed !== p.nc) lin.push([A, B, 1 / BB_CLOSED]); }
    else if (p.kind === 'switch') { if (p.throws) lin.push(p.on ? [A, B, 1 / BB_CLOSED] : [A, C, 1 / BB_CLOSED]); else if (p.on) lin.push([A, B, 1 / BB_CLOSED]); }      // (v258: a toggle with two throws)
    else if (p.kind === 'ldr') lin.push([A, B, 1 / (Math.pow(p.dark, 1 - p.light) * Math.pow(p.bright, p.light))]);
    // a capacitor and an inductor: each one's current (from A to B) is an unknown of its own, after the nodes (k) -
    // so it is kept, taken back and copied with the voltages, and the trapezoidal rule has what it needs (bbComp)
    else if (p.kind === 'c') { caps.push([A, B, p.c, i]); cb.push({ a: A, b: B, c: p.c, esr: p.esr || 0, k: c.nv + nL + cb.length, part: i }); }
    else if (p.kind === 'l') ind.push({ a: A, b: B, l: p.l, r: p.rs, isat: p.isat || 0, k: c.nv + ind.length, part: i });
    else if (p.kind === 'aon') terms.push({ k: A, ao: p.ao, name: p.pin, lin: p.lin ? 1 : 0 });      // (an add-on's node: what it puts there is taken step by step - bbStep)
    else if (p.kind === 'led' || p.kind === 'd') { dev.push(BBParts.mkDiode(A, B, BBParts.partDiode(p), i)); devOf[i] = dev.length - 1; }
    else if (p.kind === 'gen') gens.push({ a: A, b: B, r: p.r, part: i });
    else if (p.kind === 'asw') asw.push({ a: A, b: B, ctl: C, r: p.r, inv: p.inv ? 1 : 0, part: i });
    else if (p.kind === 'npn' || p.kind === 'pnp') dev.push(BBParts.mkBjt(A, B, C, p.kind === 'pnp', BBParts.bjtModel(p.model, p.hfe, p.def), i));   // (nets: collector, base, emitter)
    else if (p.kind === 'nmos' || p.kind === 'pmos') dev.push(BBParts.mkFet(A, B, C, p.kind === 'pmos', p.def, i), BBParts.fetBody(A, C, p.kind === 'pmos', p.def, -1));   // (v239; nets: drain, gate, source; and its body diode)
  }
  for (const p of c.pins) { const k = c.pinNode[p]; dev.push(BBParts.mkDiode(k, -2, BBParts.CLAMP, -1), BBParts.mkDiode(-1, k, BBParts.CLAMP, -1)); }   // (the pad's clamp diodes)
  // (v258-pre2) the op-amps and comparators (with their hidden inner node, the last of their nets) and the regulators
  for (let i = 0; i < c.parts.length; i++) { const p = c.parts[i];
    if (p.kind === 'opamp' || p.kind === 'comp') { const [P, N, O, H, L, I] = p.nets.map(ref); dev.push(BBParts.mkAmp(P, N, O, H, L, I, p.def, i)); }
    else if (p.kind === 'vreg') { const [A, B, C] = p.nets.map(ref); dev.push(BBParts.mkVreg(A, B, C, p.def, i)); } }
  // (v258-pre1) the phototransistors last, after the LEDs they take their light from (each round of Newton's method reads them)
  for (let i = 0; i < c.parts.length; i++) { const p = c.parts[i]; if (p.kind !== 'photo') continue;
    const j = p.led ? c.parts.findIndex(q => (q.kind === 'led' || q.kind === 'd') && q.id.toUpperCase() === p.led.toUpperCase()) : -1;
    dev.push(BBParts.mkPhoto(ref(p.nets[0]), ref(p.nets[1]), j >= 0 && devOf[j] !== undefined ? devOf[j] : -1, p.ctr ?? 1, p.led ? 0 : (p.iph ?? 2e-3) * (p.light ?? 0.5), i)); }
  c.capNode.fill(0); for (const [a, b] of caps) { if (a >= 0) c.capNode[a] = 1; if (b >= 0) c.capNode[b] = 1; }
  // the pins' own capacitance on a pad's node (C_PIN each; it doesn't make the node a capacitor node: a pin driven
  // hard still jumps to its new level within the clock, as without it)
  const cn = new Float64Array(n);
  for (const p of c.pins) if (!this.ideal && c.cpin && c.cpin[p] && c.pinNode[p] >= 0) {   // (ideal: no pin capacitance)
    const pd = P2.padMode(this.smart[p].mode), cp = C_PIN + (pd && pd.k === 1 ? C_SCH : pd && pd.k === 2 ? C_CMP : 0);   // (a Schmitt / comparator receiver adds its input's capacitance: bench54 against bench59)
    caps.push([c.pinNode[p], -1, cp, -1]); cn[c.pinNode[p]] += cp;
  }
  for (const pt of c.wires || []) if (pt.implicit && !this.ideal) { const k = c.pinNode[+pt.nets[0].slice(1)]; if (k >= 0) { caps.push([k, -1, C_JMP, -1]); cn[k] += C_JMP; } }   // (a jumper's own capacitance, bench59)
  for (const [a, b, cap, i] of caps) if (i >= 0) { if (a >= 0) cn[a] += cap; if (b >= 0) cn[b] += cap; }
  c.lin = lin; c.caps = caps; c.cb = cb; c.dev = dev; c.gens = gens; c.asw = asw; c.ind = ind; c.terms = terms; c.lts = terms.filter(q => q.lin);      // (lts, v242: the add-ons' LOGIC pins that listen on a node - bbLogic)
 
  c.aw = new Uint8Array(asw.length);                   // (the analog switches: closed or not)
  c.fastN = ind.length + dev.filter(d => d.t === 'q' || d.t === 'm' || d.t === 'a').length;      // (parts with fast doings of their own: short steps after a change, BB_FINE)
  c.fl = 0;
  const dio = c.dio = dev.filter(d => d.t === 'd');     // (the diodes among the devices: LEDs and diodes of parts, the pads' clamps)
  // the parts' LEDs and diodes: each one's current over a step (c.li, kept with the history of steps)
  c.ledOf = new Int32Array(c.parts.length).fill(-1); c.nd = 0;
  for (const d of dio) if (d.part >= 0) c.ledOf[d.part] = c.nd++;
  if (!c.li || c.li.length !== c.nd) c.li = new Float64Array(c.nd);
  const linDt = asw.length ? lin.concat(asw.map(w => [w.a, w.b, 1 / w.r])) : lin;      // (for the time step: an analog switch as closed)
  // the linear part, and the time step: an eighth of the shortest time constant a capacitor sees through the parts
  // (the pins' own drives switch, so they don't set it), a 32nd of a generator's period, within 25 ns .. 1 us
  const G0 = c.G0 = new Float64Array(n * n), I0 = c.I0 = new Float64Array(n);
  for (let k = 0; k < n; k++) G0[k * n + k] += BB_GMIN;
  for (const [a, b, g] of lin) bbG(G0, I0, n, a, b, g);
  let dt = BB_DT_MAX;
  for (const [a, b, cap, ci] of caps) {
    if (ci < 0) continue;                              // (a pin's own capacitance: see c.dtW)
    let g = 0; for (const k of [a, b]) if (k >= 0) { let s = 0; for (const [x, y, gg] of linDt) if (x === k || y === k) s += gg; g = Math.max(g, s); }
    if (g > 0) dt = Math.min(dt, cap / g / 8);
  }
  // an inductor: an eighth of L x the conductance at its ends (its L / R), a 64th of its period with each capacitor
  for (const q of ind) {
    let g = 0; for (const k of [q.a, q.b]) if (k >= 0) { let s = 0; for (const [x, y, gg] of linDt) if (x === k || y === k) s += gg; g = Math.max(g, s); }
    if (g > 0) dt = Math.min(dt, q.l * g / 8);
    for (const [, , cap, ci] of caps) if (ci >= 0) dt = Math.min(dt, 2 * Math.PI * Math.sqrt(q.l * cap) / 64);
  }
  // (v239) a MOSFET's gate charged through the parts (a gate resistor): an eighth of that time constant. Its drain's
  // capacitance does not set the step (with a load of a few ohms every step would be the shortest there is).
  for (const d of dev) if (d.t === 'm' && d.g >= 0 && d.m.cgs + d.m.cgd > 0) { let g = 0; for (const [x, y, gg] of linDt) if (x === d.g || y === d.g) g += gg; if (g > 0) dt = Math.min(dt, (d.m.cgs + d.m.cgd) / g / 8); }
  for (const gn of gens) { const s = c.parts[gn.part].spec; dt = Math.min(dt, 1 / (32 * Math.max(1, s.kind === 'sweep' ? Math.max(s.f0, s.f1) : s.f || 1))); }
  // (v258-pre2) AN OP-AMP'S OR A COMPARATOR'S OWN POLE as it closes a loop - a fifth of 1 / (2 pi GBW), tens of nanoseconds: taken
  // ALWAYS only where a generator has edges (square, triangle, saw, noise); else only over the steps after one where its inner node
  // moved more than 1 mV (bbDtC, c.dtA) - a slow sine through an op-amp took 30 ns steps and ran at a seventieth of real time
  c.dtA = Infinity; c.ampIn = [];
  for (const d of dev) if (d.t === 'a') { c.dtA = Math.min(c.dtA, Math.max(BB_DT_MIN, 1 / (2 * Math.PI * d.m.gbw * 5))); c.ampIn.push(d.T[5]); }
  if (c.dtA < Infinity && gens.some(gn => !/^(dc|sine)$/.test(c.parts[gn.part].spec.kind))) dt = Math.min(dt, c.dtA);
  // an analog source on a circuit pin (setSource) the same: each step takes its value once, so the step must follow it
  if (this.sources) for (const p of c.pins) {
    const s = this.sources[p]; if (!s || s.kind === 'dc' || s.kind === 'noise' || (!s.amp && s.kind !== 'wav')) continue;
    const f = s.kind === 'sweep' ? Math.max(s.f0, s.f1) : s.kind === 'wav' ? (WAVS.get(s.wav) || { rate: 0 }).rate / 2 : s.f;
    if (f > 0) dt = Math.min(dt, 1 / (32 * f));
  }
  // a pad's node charged through a weak drive (its own, a DAC's, the level modes' 1.5k): an eighth of that time
  // constant (a current drive: 0.1 V a step), down to a clock
  // (dtW: used over steps that follow one where such a drive was on)
  c.dtSec = Math.max(BB_DT_MIN, dt); c.dtW = c.dtSec; c.weak = c.weak || new Float64Array(64);
  c.weak.fill(0);
  if (c.pads && c.pads.length) for (const p of c.pins) {
    const k = c.pinNode[p]; if (k < 0 || !cn[k] || !c.cpin[p]) continue;
    let w = Infinity;
    for (const d of this.padDrives(p)) { if (d.r > 100) w = Math.min(w, cn[k] * d.r / PAD_DTN); else if (d.i) w = Math.min(w, 0.8 * cn[k] / d.i / PAD_DTN); }
    if (w < c.dtSec) { c.weak[p] = w; c.dtW = Math.min(c.dtW, w); }
  }
  c.steady = 0;
};
// conductance g between nodes a and b (-1 GND, -2 3V3, else an unknown); a current i into a, out of b
const bbFix = r => r === -2 ? 3.3 : 0;
function bbG(G, I, n, a, b, g) {
  if (a >= 0) G[a * n + a] += g; if (b >= 0) G[b * n + b] += g;
  if (a >= 0 && b >= 0) { G[a * n + b] -= g; G[b * n + a] -= g; }
  else if (a >= 0) I[a] += g * bbFix(b); else if (b >= 0) I[b] += g * bbFix(a);
}
function bbI(I, a, b, i) { if (a >= 0) I[a] += i; if (b >= 0) I[b] -= i; }
// G x = I by Gaussian elimination with partial pivoting (G, I are overwritten)
function bbSolve(n, G, I, x) {
  for (let k = 0; k < n; k++) {
    let p = k, m = Math.abs(G[k * n + k]);
    for (let i = k + 1; i < n; i++) { const a = Math.abs(G[i * n + k]); if (a > m) { m = a; p = i; } }
    if (p !== k) { for (let j = 0; j < n; j++) { const t = G[k * n + j]; G[k * n + j] = G[p * n + j]; G[p * n + j] = t; } const t = I[k]; I[k] = I[p]; I[p] = t; }
    const d = G[k * n + k]; if (!d) continue;
    for (let i = k + 1; i < n; i++) { const f = G[i * n + k] / d; if (!f) continue; for (let j = k; j < n; j++) G[i * n + j] -= f * G[k * n + j]; I[i] -= f * I[k]; }
  }
  for (let k = n - 1; k >= 0; k--) { let s = I[k]; for (let j = k + 1; j < n; j++) s -= G[k * n + j] * x[j]; const d = G[k * n + k]; x[k] = d ? s / d : 0; }
}
const bbVolt = (x, r) => r >= 0 ? x[r] : bbFix(r);
// Set the circuit: text (as in the source's breadboard block), { parts } from parseBreadboard, or null (none).
// Returns the parse errors. Capacitors start at v0 (0 V).
P2.prototype.setCircuit = function (spec) {
  if (this.circ) this.bbSync(this.circ, this.now);
  const parsed = spec == null ? { parts: [], errors: [] } : typeof spec === 'string' ? P2.parseBreadboard(spec) : { parts: spec.parts || spec, errors: spec.errors || [] };
  this.bbUser = JSON.parse(JSON.stringify(parsed.parts || []));
  return this.bbRebuild(true, parsed.errors.slice());
};
// Build the circuit: the user's parts (bbUser, with the settings setPart gave them) plus a node for each pin whose pad
// needs the analog solver (padNeed: Schmitt, comparator, level and feedback modes, and the pins they listen to),
// joined to the pins jumpered to it. fresh: a new breadboard (its capacitors start at v0); otherwise (a pad mode
// changed) every node starts where it was. Pins new to the circuit start at their voltage now.
P2.prototype.bbRebuild = function (fresh, errors = []) {
  const old = this.circ, oldJ = old ? old.jumpers : [];
  if (old) this.bbSync(old, this.now);
  const user = this.bbUser || [], need = this.padNeed();
  // the user's own jumpers (setWires) that join a pad's node: wires of the circuit too
  const key = w => Math.min(w[0], w[1]) + ':' + Math.max(w[0], w[1]), oldK = new Set(oldJ.map(key));
  const keep = (this.wires || []).filter(w => !oldK.has(key(w)));
  const implicit = [], inPad = new Set(need.pins);
  for (const p of need.pins) implicit.push({ kind: 'pad', id: '~P' + p, nets: ['P' + p], implicit: 1 });
  for (let grew = true; grew;) { grew = false; for (const [a, b] of keep) if (inPad.has(a) !== inPad.has(b)) { inPad.add(a); inPad.add(b); grew = true; } }
  for (const [a, b] of keep) if (inPad.has(a) && inPad.has(b)) implicit.push({ kind: 'wire', id: '~W' + a + '_' + b, nets: ['P' + a, 'P' + b], implicit: 1 });
  // (v239-pre15) AN ADD-ON'S NODES: each pin of an add-on that carries volts is a part of the circuit on the net its
  // block names - so the net is there (with no { breadboard } block too), the solver has what the add-on puts on it,
  // and the Breadboard window and the Scope find it by its name as any net.
  (this.aos || []).forEach((d, ai) => { for (const nm in d.nodes || {}) implicit.push({ kind: 'aon', id: '~N' + ai + '.' + nm, nets: [d.nodes[nm].net], implicit: 1, ao: ai, pin: nm, lin: d.nodes[nm].logic && d.nodes[nm].in ? 1 : 0 }); });
  // (v258-pre2) an op-amp's or comparator's inner node: a net of its own, hidden (its name begins with ~), so the solver keeps it
  const parts = user.map(p => p.inner ? Object.assign({}, p, { nets: p.nets.concat([p.inner]) }) : p).concat(implicit);
  // nodes: wires join names; a group with only pins and wires in it is a jumper between those pins
  const up = new Map(), find = a => { while (up.has(a) && up.get(a) !== a) a = up.get(a); return a; };
  for (const p of parts) for (const nm of p.nets) if (!up.has(nm)) up.set(nm, nm);
  for (const p of parts) if (p.kind === 'wire') { const a = find(p.nets[0]), b = find(p.nets[1]); if (a !== b) up.set(b, a); }
  const groups = new Map();
  for (const nm of up.keys()) { const r = find(nm); if (!groups.has(r)) groups.set(r, { names: [], parts: 0, pad: 0 }); groups.get(r).names.push(nm); }
  for (const p of parts) if (p.kind !== 'wire') for (const nm of p.nets) { const g = groups.get(find(nm)); g.parts++; if (p.kind === 'pad') g.pad = 1; }
  const ref = {}, names = [], pinNode = new Int16Array(64).fill(-3), jumpers = [], cpin = new Uint8Array(64);
  for (const g of groups.values()) {
    const pins = g.names.filter(x => /^P\d+$/.test(x)).map(x => +x.slice(1)), gnd = g.names.includes('GND'), vio = g.names.includes('3V3');
    if (gnd && vio) errors.push({ line: 0, msg: 'a wire joins 3V3 to GND' });
    if (!g.parts && !gnd && !vio) { for (let i = 1; i < pins.length; i++) jumpers.push([pins[0], pins[i]]); for (const nm of g.names) ref[nm] = -3; continue; }
    const r = gnd ? -1 : vio ? -2 : names.length;
    if (r >= 0) names.push(g.names.find(x => /^P\d+$/.test(x)) || g.names.find(x => x !== 'GND' && x !== '3V3') || g.names[0]);
    for (const nm of g.names) ref[nm] = r;
    for (const p of pins) { pinNode[p] = r; if (g.pad || need.pads.some(d => d.pin === p)) cpin[p] = 1; }   // (a pad's node: the pins' own capacitance)
  }
  // jumpers: the ones this circuit made before go, the new ones join any set by setWires
  if (oldJ.length || jumpers.length) this.setWires(keep.concat(jumpers));
  if (!parts.some(p => p.kind !== 'wire')) { this.circ = null; this.bbAdcTouch(); return errors; }
  // (the unknowns: the nodes' voltages, then each inductor's current)
  const nv = names.length, n = nv + parts.filter(p => p.kind === 'l' || p.kind === 'c').length, pins = []; for (let p = 0; p < 64; p++) if (pinNode[p] >= 0) pins.push(p);
  // where each node starts: a fresh breadboard's capacitors at v0; anything else where it is now
  const start = new Float64Array(n);
  if (old && old.ind) for (const q of old.ind) { const j = parts.filter(p => p.kind !== 'wire').findIndex(p => p.kind === 'l' && p.id === old.parts[q.part].id); if (j >= 0) { const at = nv + parts.filter(p => p.kind !== 'wire').slice(0, j).filter(p => p.kind === 'l').length; start[at] = old.x[q.k]; } }   // (an inductor that stays keeps its current)
  for (let k = 0; k < nv; k++) {
    const nm = names[k];
    if (old && !/^P\d+$/.test(nm) && old.ref[nm] >= 0) { start[k] = old.x[old.ref[nm]]; continue; }
    const pin = /^P\d+$/.test(nm) ? +nm.slice(1) : -1;
    start[k] = pin >= 0 ? this.voltsAt(pin, this.now) : 0;
    if (old) for (let q = 0; q < 64; q++) if (pinNode[q] === k && old.pinNode[q] >= 0) { start[k] = old.x[old.pinNode[q]]; break; }
  }
  const userParts = parts.filter(p => p.kind !== 'wire');
  const c = {
    parts: userParts, wires: parts.filter(p => p.kind === 'wire'), names, ref, n, nv, pinNode, pins, jumpers, cpin,
    user: user.some(p => p.kind !== 'wire'), padKey: need.key, busy: 0, catchT: this.now, calm: 0, pads: [], padOf: new Int16Array(64).fill(-1),
    t: this.now, x: new Float64Array(n), xo: new Float64Array(n), anchor: { t: this.now, x: new Float64Array(n), xp: new Float64Array(n).fill(NaN), calm: 0 },
    G0: null, I0: null, lin: null, caps: null, dio: null, gens: null, dtSec: 0, steady: 0, jump: 0,
    G: new Float64Array(n * n), I: new Float64Array(n), Gw: new Float64Array(n * n), Iw: new Float64Array(n), xn: new Float64Array(n),
    pg: new Float64Array(64), pv: new Float64Array(64), pi: new Float64Array(64), sat: new Uint8Array(64), psr: new Float64Array(64).fill(BB_IDRV_SAT), sig: new Float64Array(4 * pins.length + 3 * parts.length + 1), sigP: null, terms: [], sigN: -1, sigDt: 0,
    pmask: [0, 0], inMask: [0, 0], capNode: new Uint8Array(n), logI: 0, dacI: 0, dacP: new Int32Array(64).fill(-1), dacV: new Float64Array(64).fill(NaN), dacFs: new Float64Array(64)
  };
  for (const p of pins) c.pmask[p >> 5] = (c.pmask[p >> 5] | (1 << (p & 31))) >>> 0;
  for (let p = 0; p < 64; p++) if (pinNode[p] !== -3) c.inMask[p >> 5] = (c.inMask[p >> 5] | (1 << (p & 31))) >>> 0;
  c.wired = new Uint8Array(64); for (const p of pins) for (const q of pins) if (q !== p && pinNode[q] === pinNode[p]) c.wired[p] = 1;
  this.padsSet(c, need, old);
  this.bbBuild(c);
  if (fresh) for (const [a, b, , i] of c.caps) { if (i < 0) continue; const v0 = c.parts[i].v0 || 0; if (a >= 0 && b < 0) start[a] = bbFix(b) + v0; else if (b >= 0 && a < 0) start[b] = bbFix(a) - v0; }
  c.x.set(start); c.anchor.x.set(start);              // (the anchor too: the history of steps begins from it - without this a capacitor's v0 was lost, found at v181)
  this.circ = c;
  bbHist(c, this).len = 0;
  this.bbStep(c, this.now, this.now, 1e-12);
  this.bbPush(c, this.now);
  this.bbAdcTouch();
  return errors;
};
// ADC pins measure a circuit pin clock by clock (adcCoef): start a new modulator segment where that changed
P2.prototype.bbAdcTouch = function () { const cfg = this.pinCfg || this.buildPinCfg(); if (cfg.adc.length) this.adcTouch(cfg.adc, this.now); };
// change a part's settings ({ pos, pressed, on, light, r, c, vf, spec }) from now on
P2.prototype.setPart = function (id, props) {
  const c = this.circ; if (!c) return false;
  const p = c.parts.find(q => q.id.toUpperCase() === String(id).toUpperCase()); if (!p) return false;
  this.bbSync(c, this.now);
  for (const k of ['pos', 'light']) if (props[k] !== undefined) p[k] = Math.max(0, Math.min(1, +props[k]));
  for (const k of ['pressed', 'on']) if (props[k] !== undefined) p[k] = !!props[k];
  for (const k of ['r', 'c', 'vf']) if (props[k] !== undefined && +props[k] > 0) p[k] = +props[k];
  if (props.spec) p.spec = Object.assign({}, p.spec, props.spec);
  this.bbBuild(c);
  return true;
};
// What a copy of the simulator needs of the pin and DAC logs to step its circuit on from the anchor
// exactly as this one does: the entries from the last one at or before the anchor (for the DAC log: each pin's last
// one before it, then all after). Without a circuit: nothing (as before).
P2.prototype.copyLogs = function () {
  const c = this.circ; if (!c) return { log: [], dacLog: this.dacLog ? [] : undefined };
  const T = c.anchor.t, L = this.log; let i = L.length - 1; while (i > 0 && L[i].t > T) i--;
  const log = L.slice(Math.max(0, i)).map(e => ({ ...e }));
  let dacLog;
  if (this.dacLog) {
    const D = this.dacLog, seen = new Set(), head = []; let j = D.length - 1; while (j >= 0 && D[j].t > T) j--;
    for (let k = j; k >= 0 && seen.size < 64; k--) if (!seen.has(D[k].pin)) { seen.add(D[k].pin); head.push({ ...D[k] }); }
    dacLog = head.reverse().concat(D.slice(j + 1).map(e => ({ ...e })));
  }
  return { log, dacLog };
};
// the history of steps (not part of the copied state: rebuilt from the anchor in a copy)
function bbHist(c, p2) {
  let h = c.hist;
  if (!h) {
    h = { N: BB_HIST, t: new Float64Array(BB_HIST), v: new Float64Array(BB_HIST * Math.max(1, c.n)), jmp: new Uint8Array(BB_HIST), cm: new Int32Array(BB_HIST), sl: new Uint8Array(BB_HIST * Math.max(1, c.n)).fill(1), li: new Float32Array(BB_HIST * Math.max(1, c.nd | 0)), lm: new Uint8Array(BB_HIST), fl: new Uint8Array(BB_HIST), start: 0, len: 0, q: 0 };
    Object.defineProperty(c, 'hist', { value: h, writable: true, enumerable: false, configurable: true });
    c.t = c.anchor.t; c.x.set(c.anchor.x); c.steady = 0; c.sigN = -1; c.calm = c.anchor.calm || 0; c.fl = c.anchor.fl || 0;
    h.t[0] = c.t; h.v.set(c.x, 0); h.cm[0] = c.calm; h.len = 1;
  }
  return h;
}
P2.prototype.bbPush = function (c, t) {
  const h = c.hist, n = c.n;
  if (this.bbThinW && h.len) this.bbThinFeed(c, h, t);
  let k;
  if (h.len < h.N) k = (h.start + h.len++) % h.N;
  else { if (h.L && h.t[h.start] > h.ct) this.bbCommit(c, Math.min(this.now, h.t[(h.start + 1) % h.N])); k = h.start; h.start = (h.start + 1) % h.N; }   // (the trace's summaries take it first)
  if (c.nd && h.li.length >= h.N * c.nd) h.li.set(c.li, k * c.nd); h.lm[k] = c.mixed ? 1 : 0; h.fl[k] = c.fl;
  if (c.mixed && c.mlo) { if (!h.ml) { h.ml = new Float32Array(h.N * Math.max(1, n)); h.mh = new Float32Array(h.N * Math.max(1, n)); } h.ml.set(c.mlo, k * n); h.mh.set(c.mhi, k * n); }
  h.t[k] = t; h.v.set(c.x, k * n); h.jmp[k] = c.jump; h.cm[k] = c.calm; if (c.setl && c.setl.length === n) h.sl.set(c.setl, k * n); else h.sl.fill(1, k * n, k * n + n);
  // (v242, Listen: the one recorder) each node's voltage over the step just taken - the mean of where it was and
  // where it is - from the step's start on; said only when it has moved (0.2 mV), so a still circuit says nothing
  if (this.auSink && c.nv) { const S = this.auSink, x = c.x, nv = c.nv; let X = h.auX;
    if (!X) { X = h.auX = Float64Array.from(x); h.auL = new Float64Array(nv).fill(NaN); h.auK = c.names.map(nm => 'n:' + nm); }
    else { const L = h.auL, K = h.auK; let s0 = -1;
      for (let j = 0; j < nv; j++) { const m = (X[j] + x[j]) / 2; X[j] = x[j]; if (!(Math.abs(m - L[j]) < 2e-4)) { if (s0 < 0) s0 = this.seconds(c.t); L[j] = m; S(K[j], s0, m); } } } }
  c.t = t;
  if (c.lts && c.lts.length) this.bbLogic(c, t);      // (v242: the add-ons' logic pins on nodes look at this step)
  if (t <= this.now) {
    c.anchor.t = t; c.anchor.x.set(c.x); c.anchor.calm = c.calm; c.anchor.fl = c.fl;   // (and the step before it, for bbDtC's look at how far a node moved)
    if (c.anchor.xp) { if (h.len >= 2) { const q = bbK(h, h.len - 2); c.anchor.xp.set(h.v.subarray(q * n, q * n + n)); } else c.anchor.xp.fill(NaN); }
    for (let q = 0; q < c.pads.length; q++) {          // (each pad's last few flips, all decided by then, for a copy to go on from)
      const r = padRing(c, h, q), pd = c.pads[q]; if (pd.ancK === r.tot) continue;
      const a = pd.anc; a.length = 0; pd.ancK = r.tot;
      for (let j = Math.max(0, r.len - 4); j < r.len; j++) { const i = pfK(r, j); a.push([r.tc[i], r.ti[i], r.td[i], r.v[i]]); }
    }
  }
};
// the history entry j steps from the oldest
const bbK = (h, j) => (h.start + j) % h.N;
// the last history entry at or before clock t (-1: older than all)
function bbFind(h, t) {
  let lo = 0, hi = h.len - 1;
  if (hi < 0 || h.t[bbK(h, 0)] > t) return -1;
  const q = h.q;                                      // (usually the same or the next one as last time)
  if (q >= 0 && q < h.len && h.t[bbK(h, q)] <= t && (q === hi || h.t[bbK(h, q + 1)] > t)) return q;
  if (q + 1 < h.len && h.t[bbK(h, q + 1)] <= t && (q + 1 === hi || h.t[bbK(h, q + 2)] > t)) return (h.q = q + 1);
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (h.t[bbK(h, m)] <= t) lo = m; else hi = m - 1; }
  return (h.q = lo);
}
// ── the pad's input receivers (WRPIN M[12:0], the datasheet's "Equivalent Schematics for Each Unique I/O Pin
// Configuration" and PAD_IO.sv) ─────────────────────────────────────────────────────────────────────────────────────
// M[12:9] %0000-%0111: logic / logic+feedback / adjacent logic+feedback / Schmitt / Schmitt+fb / adjacent Schmitt+fb /
// pin > adjacent / pin > adjacent + fb, with C = M[8] (clocked IN and output), I = M[7] (IN inverted), O = M[6] (output
// inverted), HHH / LLL drive. %11xx: pin (or adjacent pin) > an 8-bit level (M[7:0]), output OUT, or the result
// (inverted: FBN) through 1.5k. "Feedback": the pad drives what its receiver gives (^ O) instead of OUT; the adjacent
// modes listen to the pin's neighbour (P0/P1, P2/P3, ...) and repeat it onto the pin, and IN follows the neighbour.
// Measured on Chip's P2 (bench52-54): logic threshold 1.545 V, no hysteresis; Schmitt ~2.06 V up, ~1.12 V down (to a
// 13 mV DAC step: 2.058-2.071 / 1.113-1.126, the values used match the simulator's dither-averaged DAC there); the
// level ~ D/256 x VIO (fit below); the comparators have no offset of their own (the two DACs used differ by ~4 mV).
// Delays past the logic receiver's (whose 5.6 ns is in the pin timing already): Schmitt ~1.6 ns; the comparators
// mostly recover from how far the input was past the threshold the other way (E): 6.6 + 5.9 E ns (v78; v57: 8.0 + 4.7 E),
// plus 6.4 / od for a step to od volts past it, or 1.15 / sqrt(slope in V/ns) for a ramp (v57 steps: level 32 falling from 3.3 V 37 ns, rising
// from 0 V 12 ns, level 224 the other way round, 1.65 V either side ~20; ramps: the 150k / 15k comparator and the
// level-FBN oscillators). The pad's own loop is faster than the way to IN: pin to receiver to feedback drive ~3.6 ns
// (clocked inverting logic and Schmitt loops toggle every clock at 200 MHz; the repeater modes, bench53), + the
// receiver's; a jumper ~1.8 ns more to the pins at its other end. Clocked: IN a clock later, the drive at the clock
// edge after the receiver decides. A pin's own capacitance ~22 pF (Schmitt relaxation oscillators at 150k / 15k / 10 uA / 100 uA).
// C_PIN / C_JMP +4% in v81 (bench69: 150k edges on a bare pin, timed by its neighbour's comparator, and on the jumpered
// pair were both 3-4% fast: the shortfall was common to the pad and the jumper, not the jumper's alone).
// Plain logic pins (M[12:9] = 0) stay on the digital paths (I / C / O handled there); the others become nodes of the
// breadboard's solver (bbRebuild) with C_PIN per pin, and their receiver is a pad (c.pads) whose output changes
// (flips) are found from the node voltages step by step, each with the clock IN shows it (ti) and the clock the
// feedback drive changes (td); a feedback flip landing inside a step cuts the step there.
const PIN_VT = envN('P2_PIN_VT', 1.545), SCH_VH = envN('P2_SCH_VH', 2.059), SCH_VL = envN('P2_SCH_VL', 1.125);
const C_PIN = envN('P2_C_PIN', 17.7e-12), C_JMP = envN('P2_C_JMP', 11.86e-12), C_SCH = envN('P2_C_SCH', 4.5e-12), C_CMP = envN('P2_C_CMP', 1.5e-12), FB_NS = envN('P2_FB_NS', 3.6), SCH_NS = envN('P2_SCH_NS', 1.6);
const CMP_0 = envN('P2_CMP_0', 6.58), CMP_E = envN('P2_CMP_E', 5.92), CMP_S = envN('P2_CMP_S', 6.36), CMP_R = envN('P2_CMP_R', 1.15), CMP_SYNC = envN('P2_CMP_SYNC', 2.5);
// the comparators' delay past the logic receiver's, ns: E volts the input was past the threshold the other way since
// the last decision (recovery), then a step to od volts past it, or a ramp of s V/ns through it. (v78, bench66: the
// level comparator at 64 / 96 / 128 / 160 / 192 swept over 100..250 MHz: CMP_0 8.0 -> 6.58, CMP_E 4.71 -> 5.92, and
// CMP_R 0.974 -> 1.15 to keep bench54's ramp oscillators where they were; the
// "rise / fall asymmetry" is this recovery term: a step from far past the threshold (level 64 falling, 192 rising)
// takes ~14 ns longer than one from near it, and ~2 ns more than v57's fit gave.)
const cmpNs = (E, od, s) => Math.max(2, CMP_0 + CMP_E * E + (s === Infinity ? CMP_S / Math.max(0.05, od) : CMP_R / Math.sqrt(Math.max(1e-7, s))));
const PAD_LVL = D => 3.3 * (0.9947 * D - 0.08) / 255;
// Per pin, the receivers' thresholds differ a little (bench62, Chip's P2 Edge, 200 MHz: P0..P3 through the jumpers,
// each pin's receiver against its partner's 16-bit DAC): logic 1565 / 1568 / 1540 / 1540 mV, Schmitt high 2064 / 2050 /
// 2050 / 2063, Schmitt low 1121 on all four (within 0.5 mV), the level comparator within -1 .. +5 mV of its curve.
// pinPar (setAdcSpread 'chip' / 'random'; null when off) holds each pin's shifts [logic, Schmitt high, Schmitt low,
// level] in volts against the model's (P2 in bench52).
P2.prototype.pinVt = function (p) { const P = this.pinPar; return P ? PIN_VT + P[p * 4] : PIN_VT; };
// the threshold of pad pd (pin p's receiver) when its decided state is s
P2.prototype.padThr = function (pd, p, s) {
  const P = this.pinPar, k = p * 4;
  if (pd.k === 0) return P ? PIN_VT + P[k] : PIN_VT;
  if (pd.k === 1) return s ? (P ? SCH_VL + P[k + 2] : SCH_VL) : (P ? SCH_VH + P[k + 1] : SCH_VH);
  if (pd.k === 2) return 0;
  return P ? pd.lv + P[k + 3] : pd.lv;
};
const PAD_DTN = envN('P2_PAD_DTN', 32), PAD_JIT_NS = envN('P2_PAD_JIT_NS', 0.5);   // (steps per time constant of a pad node's weak drive)
const PF_N = 65536;                                   // flips kept per pad (for readers behind)
// a mode's pad receiver, or null for plain logic / ADC / DAC
P2.padMode = m => {
  const M = ((m >>> 0) >>> 8) & 0x1FFF;
  if (!(M >>> 12)) {
    const f = M >>> 9;
    // (plain logic with a weak drive, HHH or LLL not the fast one: the pin charges its own capacitance through it, so it
    // is a node of the solver too, its IN the logic receiver's decision on that voltage)
    if (!f) return (M & 0x3F) ? { k: 0, src: 0, fb: 0, C: (M >>> 8) & 1, I: (M >>> 7) & 1, O: (M >>> 6) & 1, hi: (M >>> 3) & 7, lo: M & 7, lv: 0, weak: 1 } : null;
    return { k: [0, 0, 0, 1, 1, 1, 2, 2][f], src: f === 2 || f === 5 ? 1 : 0, fb: f === 1 || f === 2 || f === 4 || f === 5 || f === 7 ? 1 : 0,
      C: (M >>> 8) & 1, I: (M >>> 7) & 1, O: (M >>> 6) & 1, hi: (M >>> 3) & 7, lo: M & 7, lv: 0 };
  }
  if ((M >>> 11) === 3) { const f = (M >>> 9) & 3; return { k: 3, src: f >= 2 ? 1 : 0, fb: f ? 1 : 0, C: (M >>> 8) & 1, I: 0, O: f & 1, hi: 1, lo: 1, lv: PAD_LVL(M & 255) }; }
  return null;
};
// a pad's mode in words (the trace's label, the breadboard view)
P2.padName = pd => {
  const k = ['logic', 'Schmitt', 'pin > P' + (pd.pin ^ 1), 'level ' + Math.round((pd.lv * 255 / 3.3 + 0.08) / 0.9947)][pd.k];
  return (pd.src && pd.k !== 2 ? 'P' + (pd.pin ^ 1) + ' ' : '') + k + (pd.fb ? (pd.k === 3 ? (pd.O ? ' fb-' : ' fb+') : pd.O ? ' fb, inverted' : ' fb') : '') + (pd.C ? ', clocked' : '') + (pd.I ? ', IN inverted' : '');
};
// the pins that need the solver (pads, and the neighbours the comparator / adjacent modes listen to)
P2.prototype.padNeed = function () {
  const pads = [], pins = new Set();
  for (let p = 0; p < 64; p++) {
    const d = P2.padMode(this.smart[p].mode); if (!d) continue;
    pads.push(Object.assign({ pin: p }, d)); pins.add(p);
    if (d.k === 2 || d.src) pins.add(p ^ 1);
  }
  const list = [...pins].sort((a, b) => a - b);
  return { pads, pins: list, key: list.join(',') };
};
// the pad records of circuit c (a pad that was there before, the same kind on the same pin, keeps its state)
P2.prototype.padsSet = function (c, need, old) {
  c.pads = []; c.padOf.fill(-1);
  for (const d of need.pads) {
    const node = c.pinNode[d.pin], adj = c.pinNode[d.pin ^ 1];
    const pd = Object.assign(d, { node, un: d.src ? adj : node, an: adj, s0: 0, anc: [], ancK: -1 });
    const was = old && old.pads ? old.pads.find(q => q.pin === d.pin && q.k === d.k && q.src === d.src) : null;
    if (was) { pd.s0 = old.fake ? was.s0 : this.padDec(old, old.pads.indexOf(was)); pd.anc = []; }
    else {
      const V = q => this.voltsAt(q, this.now), u = d.k === 2 ? V(d.pin) - V(d.pin ^ 1) : V(d.src ? d.pin ^ 1 : d.pin);
      const q = d.pin;
      pd.s0 = d.k === 2 ? (u > 0 ? 1 : 0) : d.k === 3 ? (u > this.padThr(d, q, 0) ? 1 : 0) : d.k === 1 ? (u > this.padThr(d, q, 0) ? 1 : u < this.padThr(d, q, 1) ? 0 : u > this.pinVt(q) ? 1 : 0) : (u > this.pinVt(q) ? 1 : 0);
    }
    c.padOf[d.pin] = c.pads.length; c.pads.push(pd);
  }
};
// the drives a pin can put on its node (for the time step): its strengths (the level modes' 1.5k, a DAC's resistance)
P2.prototype.padDrives = function (pin) {
  const m = this.smart[pin].mode >>> 0, pad = (m >>> 18) & 7;
  if (pad === 5) return [];                            // (a DAC's 75-990 ohms: settled within a step, as a fast drive)
  return [padStr(m, 1), padStr(m, 0)].map(i => ADC_DRIVE[i]).filter(Boolean);
};
// the drive strength (ADC_DRIVE index) a mode uses for a level
const padStr = (m, lvl) => (((m >>> 0) >>> 19) & 3) === 3 ? 1 : lvl ? (m >>> 11) & 7 : (m >>> 8) & 7;
// the flips of a pad (in the history, not the copied state): tc (the receiver decided), ti (IN shows it), td (the
// feedback drive changes), v (the receiver's new output, before I / O)
function padRing(c, h, k) {
  if (!h.pf) h.pf = [];
  let r = h.pf[k];
  if (!r) {
    r = h.pf[k] = { tc: new Float64Array(PF_N), ti: new Float64Array(PF_N), td: new Float64Array(PF_N), v: new Uint8Array(PF_N), start: 0, len: 0, tot: 0 };
    for (const f of c.pads[k].anc) padPushF(r, f[0], f[1], f[2], f[3]);
  }
  return r;
}
function padPushF(r, tc, ti, td, v) {
  let k; if (r.len < PF_N) k = (r.start + r.len++) % PF_N; else { k = r.start; r.start = (r.start + 1) % PF_N; }
  r.tc[k] = tc; r.ti[k] = ti; r.td[k] = td; r.v[k] = v; r.tot++;
}
const pfK = (r, j) => (r.start + j) % PF_N;
// the receiver's decision (its output by when it decided: the state the next crossing starts from)
P2.prototype.padDec = function (c, k) { const r = padRing(c, bbHist(c, this), k); return r.len ? r.v[pfK(r, r.len - 1)] : c.pads[k].s0; };
// the last flip with field f (ti / td) at or before t (-1: none kept)
function padFind(r, f, t) {
  let lo = 0, hi = r.len - 1;
  if (hi < 0 || r.tc[pfK(r, 0)] > t) return -1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (r.tc[pfK(r, m)] <= t) lo = m; else hi = m - 1; }
  let j = lo; while (j >= 0 && r[f][pfK(r, j)] > t) j--;
  return j;
}
// what IN shows for pad k at clock t (the receiver's output ^ I), and what its feedback drives (^ O)
P2.prototype.padIn = function (c, k, t) {
  if (t >= c.t) this.bbAdvance(c, t + 1);             // (a receiver deciding at t: in the step from t)
  const pd = c.pads[k], r = padRing(c, bbHist(c, this), k), j = padFind(r, 'ti', t);
  return (j < 0 ? pd.s0 : r.v[pfK(r, j)]) ^ pd.I;
};
P2.prototype.padOut = function (c, k, t) {
  const pd = c.pads[k], r = padRing(c, bbHist(c, this), k), j = padFind(r, 'td', t);
  return (j < 0 ? pd.s0 : r.v[pfK(r, j)]) ^ pd.O;
};
// the receivers' decisions over the step just taken (c.xo at t0 -> c.x at t1): crossings of pads not in skip, as
// [k, tc, ti, td, v]
P2.prototype.padScan = function (c, t0, t1, skip) {
  // (ideal: the receivers decide and drive back with no delay of their own; a live feedback loop keeps the 1 ns floor
  // below, as it needs some delay to oscillate at all)
  const id = this.ideal, PADN = id ? 0 : PAD_NS, FBN = id ? 0 : FB_NS, SCHN = id ? 0 : SCH_NS;
  const out = [], f = (this.freq || 0) * 1e-9, base = Math.floor(PADN * f + 1e-9), xo = c.xo, x = c.x;
  for (let k = 0; k < c.pads.length; k++) {
    if (skip && skip[k]) continue;
    const pd = c.pads[k], s = this.padDec(c, k);
    const u0 = pd.k === 2 ? bbVolt(xo, pd.node) - bbVolt(xo, pd.an) : bbVolt(xo, pd.un), u1 = pd.k === 2 ? bbVolt(x, pd.node) - bbVolt(x, pd.an) : bbVolt(x, pd.un);
    const thr = this.padThr(pd, pd.pin, s);
    if (s ? !(u1 < thr) : !(u1 > thr)) continue;
    // where: at once if the input node jumped this step (a pin-capacitance node after a drive change) or was already
    // past the threshold, else where the straight line from u0 to u1 crosses it
    const fast = q => q < 0 || (!c.capNode[q] && c.setl[q]);
    const jumped = c.jump && fast(pd.k === 2 ? pd.node : pd.un) && (pd.k !== 2 || fast(pd.an));
    const past = s ? u0 < thr : u0 > thr;
    const tc = jumped || past || u1 === u0 ? t0 : t0 + (thr - u0) / (u1 - u0) * (t1 - t0);
    // the receiver's delay past the logic receiver's (x, ns): the Schmitt's, or the comparators' by their overdrive
    let xd = pd.k === 1 ? SCHN : 0;
    if (pd.k >= 2 && !id) {
      const E = this.padExc(c, k, s, thr, t0, u0), sl = tc === t0 ? Infinity : Math.abs(u1 - u0) / Math.max(1e-9, (t1 - t0) / f);
      xd = cmpNs(E, Math.abs(u1 - thr), sl);
      if (pd.k === 2 && !pd.fb) xd += this.cmpKick(pd.pin, xd + (sl === Infinity ? 0 : E / sl));
    }
    // IN shows it x later than the logic receiver would (whose time the circuit's clocks are in); the feedback drive
    // changes FB_NS + x after the crossing (+ WIRE_NS for a node with a jumper in it), live; clocked, at the clock
    // edge after the receiver decides (FB_NS - 0.5 + x)
    // (a comparator's P_SYNC_IO register takes its output CMP_SYNC ns before the unclocked path reaches IN: bench66)
    const exact = tc === Math.floor(tc), w = c.wired && c.wired[pd.pin] && !id ? WIRE_NS : 0, xi = pd.C && pd.k >= 2 && !id ? Math.max(0, xd - CMP_SYNC) : xd;
    let ti = exact ? tc + Math.floor((PADN + xi) * f + 1e-9) - base : Math.ceil(tc + xi * f);
    let td = exact ? tc + Math.floor((PADN + FBN + xd + w) * f + 1e-9) - base : Math.ceil(tc + (FBN + xd + w) * f);
    if (pd.C) { ti++; td = pd.src ? td + 1 : Math.floor(tc + (FBN - (id ? 0 : 0.5) + xi) * f + 1e-9) + 1; }
    else if (pd.fb && !pd.src) {                       // (a pin driving its own input, live: when it happens, between clocks too, give or take PAD_JIT_NS)
      const jit = id ? 0 : (hash32(pd.pin * 7919 + 17, Math.floor(tc * 1024) >>> 0) / 4294967296 - 0.5) * PAD_JIT_NS;
      td = tc + Math.max(1, FBN + xd + w + jit) * f;
    }
    out.push([k, tc, ti, td, s ^ 1]);
  }
  return out;
};
// The pin comparator (pin > adjacent pin) against a DAC on the adjacent pin's node is slower than the level comparator
// at the same threshold when the DAC is a 990R or 600R one, and not when it is 124R / 75R (bench76: P2 comparing the
// P0-P2 node with P1's or P3's DAC on the P1-P3 node, 100..250 MHz: 990R +0.5 ns with the threshold near the rail the
// edge leaves, +2.5 at mid scale, +2.2 near the rail it ends at; 600R the same; 124R / 75R within 0.3 ns of the level
// comparator; a 1k5 edge +3.5 ns): the pin's edge reaches the adjacent node through the capacitance between the two
// (neighbouring pins, the jumpers side by side) and moves the reference the same way, until the DAC pulls it back
// through its resistance into the node's capacitance (tau). Modelled as the kick's area up to the decision over the
// swing: CMP_X (the capacitance between the nodes over the reference node's: 0.1, ~5 pF; v77's 0.25 V of 3.3 on a
// jumpered DAC node is the same coupling) x tau x (1 - exp(-tx / tau)), tx ns from the edge's start to the decision.
// Only a DAC's node (a logic pin holds its node), and not a feedback pad: a comparator driving its own pin swings a
// few tens of mV around the reference, which follows as a filtered triangle, and bench54's loops (the ramp term CMP_R)
// were fitted without it (with the kick the 150k loop ran 11% slow).
// (a kick shorter than the edge that makes it is smaller: x tau / (tau + CMP_XR), the edge's ~3 ns)
const CMP_X = envN('P2_CMP_X', 0.105), CMP_XR = envN('P2_CMP_XR', 3);
P2.prototype.cmpKick = function (pin, tx) {
  if (!CMP_X) return 0;
  const a = pin ^ 1, y = this.wireOf && this.wireOf.get(a), dac = q => q !== undefined && q !== null && (((this.smart[q].mode >>> 0) >>> 18) & 7) === 5;
  const d = dac(a) ? a : dac(y) ? y : -1; if (d < 0) return 0;
  const tau = DAC_R[(this.smart[d].mode >>> 16) & 3] * (y !== undefined && y !== a ? 2 * C_PIN + C_JMP : C_PIN) * 1e9;
  return CMP_X * tau * tau / (tau + CMP_XR) * (1 - Math.exp(-Math.max(0, tx) / tau));
};
// how far a comparator pad's input went past its threshold on the side it was on (s) since its last decision, up to t0
P2.prototype.padExc = function (c, k, s, thr, t0, u0) {
  const pd = c.pads[k], h = bbHist(c, this), r = padRing(c, h, k), n = c.n, last = r.len ? r.tc[pfK(r, r.len - 1)] : -Infinity;
  let E = s ? u0 - thr : thr - u0;
  for (let j = bbFind(h, t0), i = 0; j >= 0 && i < 4096; j--, i++) {
    const q = bbK(h, j); if (h.t[q] < last) break;
    const v = h.v, u = pd.k === 2 ? (pd.node >= 0 ? v[q * n + pd.node] : bbFix(pd.node)) - (pd.an >= 0 ? v[q * n + pd.an] : bbFix(pd.an)) : pd.un >= 0 ? v[q * n + pd.un] : bbFix(pd.un);
    E = Math.max(E, s ? u - thr : thr - u);
  }
  return Math.max(0, E);
};
// the next feedback drive change in [from, to) (else to)
P2.prototype.padNext = function (c, from, to) {
  const h = bbHist(c, this);
  for (let k = 0; k < c.pads.length; k++) {
    if (!c.pads[k].fb) continue;
    const r = padRing(c, h, k);
    for (let j = r.len - 1; j >= 0 && j >= r.len - 8; j--) { const td = r.td[pfK(r, j)]; if (td >= from && td < to) to = td; }
  }
  return to;
};
P2.prototype.padTot = function (c) { const h = bbHist(c, this); let n = 0; for (let k = 0; k < c.pads.length; k++) n = Math.max(n, padRing(c, h, k).tot); return n; };
// bring the input smart pins (counters, timers, SINC) whose inputs are pads up to clock t
P2.prototype.padCatch = function (c, t) {
  if (this.padCatching) return;
  this.padCatching = 1;
  try {
    for (const sp of this.smart) {
      const pad = q => c.padOf[q] >= 0;
      if (sp.im && sp.im.run && (pad(sp.im.A.q) || pad(sp.im.B.q))) this.imAdvance(sp, t);
      if (sp.snc && (pad(sp.snc.A.q) || pad(sp.snc.B.q))) this.sncRun(sp, t);
    }
  } finally { this.padCatching = 0; }
};
// the clocks in (a, b] at which IN shows pad pin's receiver change (at most K), into out
P2.prototype.padCross = function (pin, a, b, out, K = Infinity) {
  const c = this.circ, k = c.padOf[pin]; if (k < 0 || b <= a) return 0;
  let n = 0;
  for (let from = a; from < b && n < K; from += PF_N >> 6) {   // (a chunk at a time, so the history keeps it all: a pad flips a few times a clock at most)
    const to = Math.min(b, from + (PF_N >> 6));
    if (c.t <= to) this.bbAdvance(c, to + 1);
    const r = padRing(c, bbHist(c, this), k);
    for (let j = Math.max(0, padFind(r, 'tc', from - 64)); j < r.len && n < K; j++) { const ti = r.ti[pfK(r, j)]; if (r.tc[pfK(r, j)] > to) break; if (ti > from && ti <= to && ti !== out[out.length - 1]) { out.push(ti); n++; } }
  }
  return n;
};
// a pin's mode changed (WRPIN): the circuit again if the pins needing the solver changed, else the pads' settings and
// the time step (a pad's drive strength) from now on
P2.prototype.padTouch = function (pin) {
  const c = this.circ;
  if (!c && !P2.padMode(this.smart[pin].mode)) return;
  const need = this.padNeed();
  if (!c || c.padKey !== need.key) { this.bbRebuild(false); return; }
  if (c.pinNode[pin] === -3) return;
  this.bbSync(c, this.now);
  const h = bbHist(c, this), was = c.pads.map((pd, k) => ({ pd, s: this.padDec(c, k) }));
  this.padsSet(c, need, { pads: was.map(w => Object.assign({}, w.pd, { s0: w.s })), fake: 1 });
  if (h.pf) h.pf.length = 0;
  this.bbBuild(c);
};
// the step size in clocks (at the clock frequency now)
P2.prototype.bbDtC = function (c) {
  let dt = c.dtSec;
  // (a weak drive on: its time constant; for a pad without feedback only while its node moves, more than 0.05 mV in the
  // last step, or its drive has just changed: from the step history and the pin log, so a replay chooses the same)
  if (c.dtW < dt) for (const p of c.pins) if (c.weak[p] && c.weak[p] < dt && (c.pg[p] || c.pi[p] || this.drivenLevel(p, c.t) !== null)) {
    const j = c.padOf[p], pd = j >= 0 ? c.pads[j] : null;
    if (pd && !pd.fb) {
      const h = bbHist(c, this), k = c.pinNode[p];
      // (the step before: in the history, else the anchor's, which a copy rebuilt from the anchor starts with)
      const prev = h.len >= 2 ? h.v[bbK(h, h.len - 2) * c.n + k] : c.anchor.xp && c.t === c.anchor.t ? c.anchor.xp[k] : NaN;
      const moved = !(Math.abs(h.v[bbK(h, h.len - 1) * c.n + k] - prev) <= 5e-5);
      if (!moved && this.drivenLevel(p, c.t) === this.drivenLevel(p, c.t - 1)) continue;
    }
    dt = c.weak[p];
  }
  if (c.dtA < dt && c.ampIn.length) {      // (v258-pre2: an op-amp's inner node moving - its short steps, from the step history as a replay has it)
    const h = bbHist(c, this);
    for (const k of c.ampIn) { if (k < 0) continue; const prev = h.len >= 2 ? h.v[bbK(h, h.len - 2) * c.n + k] : c.anchor.xp && c.t === c.anchor.t ? c.anchor.xp[k] : NaN;
      if (!(Math.abs(h.v[bbK(h, h.len - 1) * c.n + k] - prev) <= 1e-3)) { dt = c.dtA; break; } }
  }
  if (dt < c.dtSec && c.calm) dt = Math.min(c.dtSec, dt * Math.pow(2, Math.min(c.calm, 30)));   // (nothing moving: longer steps)
  const k = dt * this.freq;
  return k >= 1 || !c.pads.length ? Math.max(1, Math.round(k)) : Math.max(1 / 16, Math.round(k * 16) / 16);   // (a pad node: down to a 16th of a clock)
};
// Steps end where a circuit pin's drive changes (so an LED on a PWM pin is on or off for whole steps), unless the
// drive changes twice within an eighth of a step: faster than that it is averaged over the step.
P2.prototype.bbAdvance = function (c, T) {
  const h = bbHist(c, this);
  if (c.busy) return;
  if (c.terms.length && !this.aoBusy && this.aos) {    // (v239-pre15: the add-ons with nodes are brought to T first - what they put on their nodes till then is theirs to say)
    this.aoBusy = 1;
    try { const Tc = this.devCap(T); for (const q of c.terms) { const d = this.aos[q.ao]; if (d && !d.lin && d.t < Math.floor(Tc)) this.devRun(d, Tc); } } finally { this.aoBusy = 0; }      // (not one that LISTENS on a node: it goes with the steps - bbLogic)
  }
  // (v242) what a logic pin on a node saw in a step taken ahead of now: given now that the chip has come that far
  if (c.lpend && c.lpend.length) { const nowC = Math.floor(this.now); while (c.lpend.length && c.lpend[0].t <= nowC && c.lpend[0].t <= c.t) { const e = c.lpend.shift(); this.bbLogicAt(c, e.t, e.v); } }
  c.busy = 1;
  while (c.t < T) {
    const d = this.bbDtC(c), t0 = c.t;
    let t1;
    if (c.pads.length) t1 = this.bbNext(c, t0 + 1e-6, t0 + d);   // (pads: every drive change ends a step)
    else {
      // a change in the step's first eighth still ends it there when it's a lone edge (a PWM edge landing just after a
      // step boundary: averaged, the pin showed a fraction of the swing held for a whole step after the edge); only a
      // drive that changes again within an eighth of a step is averaged
      const e8 = Math.max(1, d >> 3); t1 = this.bbNext(c, t0 + 1, t0 + d);
      if (t1 < t0 + e8 && this.bbNext(c, t1 + 1, t1 + e8) < t1 + e8) { t1 = this.bbNext(c, t0 + e8, t0 + d); c.mixN = 1; }
    }
    if (!(t1 > t0)) t1 = t0 + d;                      // (never a step of no length)
    if (!c.pads.length) {
      this.bbStep(c, t0, t1); this.bbPush(c, t1);
      // (v241-pre3) NOTHING IS MOVING: the step just taken was one bbStep passed over (the same inputs over the same
      // length, the circuit steady), and so will every whole step be until a pin's drive next changes - they are
      // taken AS ONE, ending on the same grid (a whole number of steps on), so what follows is step for step what it
      // was. A MOSFET's gate resistor makes steps of some 80 ns: a circuit sitting still took twelve million of them
      // a second, each a few calls for nothing (Chip, 7 Dec 2026: "when I press the buttons, it takes several seconds
      // for the LEDs to light" - the demo ran at a fifth of real time). Not with generators, sources or add-ons'
      // nodes (they move by themselves), nor past now (the anchor is the last step at or before it).
      // (v242-pre2) ADD-ONS' NODES TOO (Chip, 8 Dec 2026: "Did the pins being nodes slow down the simulation?" - the
      // 74HC595 with its outputs on LEDs took 1.8 million steps for two seconds in which nothing moved but four times
      // a second: real time at best, where the same LEDs on chip pins take a fortieth of it). What an add-on has put
      // on a node is in its log, and bbNext ends the run of steps at the next entry; so the run goes as far as every
      // add-on on the circuit has been brought (those run ahead of it), and for one that goes WITH the steps (it
      // listens on a node) to its next wake-up or the next edge on a chip pin of its own, whichever is first.
      if (c.idle && !P2.BB_EVERY_STEP && t1 === t0 + d && !c.gens.length && !(this.sources && c.pins.some(p => this.sources[p])) && this.bbDtC(c) === d) {
        let lim = Math.min(T, Math.floor(this.now));
        if (c.terms.length) { let seen = null; for (const q of c.terms) { const D = this.aos && this.aos[q.ao]; if (!D || D.err || (seen || (seen = new Set())).has(D)) continue; seen.add(D);
          if (!D.lin) {                                 // (run ahead of the circuit, as far as the chip has been: past that only its own wake-up can move its nodes)
            if (D.t < lim && D.ao.wake) { let w = null; try { w = D.ao.wake(D.st); } catch (e) { w = null; } if (w !== null && w !== undefined && w === w) lim = Math.min(lim, Math.max(Math.floor(D.t), Math.ceil(D.t + (w + (D.lag || 0) - this.seconds(D.t)) * this.freq))); }
            continue; }
          if (D.wkc < lim) lim = D.wkc; if (D.watch.length && lim > t1) { const ne = this.devNextEv(D, Math.max(D.t, t1 - d), lim); if (ne < lim) lim = ne; } } }
        let k = lim > t1 + d ? Math.floor((this.bbNext(c, t1, lim) - t1) / d) : 0;
        if (k > 1) this.bbPush(c, t1 + k * d);
      }
      continue;
    }
    if (t0 - (c.catchT || 0) > (PF_N >> 2) || this.padTot(c) - (c.catchN || 0) > (PF_N >> 2)) { c.catchT = t0; c.catchN = this.padTot(c); this.padCatch(c, Math.min(t0, this.now) - 64); }   // (lazy readers keep up with the flips kept)
    // with pads: their receivers' decisions over the step; a feedback drive that changes inside it cuts it there
    // (one already due at its start: the step again with it), each pad deciding once a step
    const skip = new Uint8Array(c.pads.length);
    c.xo.set(c.x);
    for (let it = 0; ; it++) {
      this.bbStep(c, t0, t1);
      const f = this.padScan(c, t0, t1, skip);
      if (!f.length) break;
      let cut = Infinity; for (const x of f) if (c.pads[x[0]].fb && x[3] < t1) cut = Math.min(cut, x[3]);
      for (const x of f) if (x[1] <= cut || cut === Infinity) { padPushF(padRing(c, h, x[0]), x[1], x[2], x[3], x[4]); skip[x[0]] = 1; }
      if (cut === Infinity || it > 16) break;
      c.x.set(c.xo); c.steady = 0; c.sigN = -1;
      if (cut > t0) t1 = cut;
    }
    // calm: the inputs didn't change and no node moved more than 0.1 mV: the next step may be twice as long
    let dv = 0; for (let q = 0; q < c.n; q++) dv = Math.max(dv, Math.abs(c.x[q] - c.xo[q]));
    c.calm = !c.jump && dv < 1e-4 && t1 >= t0 + d ? c.calm + 1 : 0;   // (a step cut short by a change: the next one starts with it)
    this.bbPush(c, t1);
  }
  c.busy = 0;
};
// the first clock in [from, to) at which a circuit pin's drive changes (else to)
P2.prototype.bbNext = function (c, from, to) {
  let best = c.pads.length ? this.padNext(c, from, to) : to;
  for (const q of c.terms) { const d = this.aos && this.aos[q.ao], N = d && d.nodes[q.name]; if (N) for (let i = N.lt.length - 1; i >= 0 && N.lt[i] >= from; i--) if (N.lt[i] < best) best = N.lt[i]; }      // (an add-on's node changes there)
  from = Math.ceil(from);   // (drives change on whole clocks: with pads a step may start between clocks, and a change at its start is in it)
  const L = this.log, mk = c.pmask;
  if (L.length && (mk[0] | mk[1])) {
    // (pins with P_SYNC_IO drive a clock after their pin-log change: bbDrive)
    let k0 = 0, k1 = 0;
    for (const p of c.pins) { const m = this.smart[p].mode >>> 0; if ((m >>> 16) & 1 && ((m >>> 19) & 3) !== 2) { if (p < 32) k0 |= 1 << p; else k1 |= 1 << (p - 32); } }
    let i = Math.min(c.logI, L.length - 1);
    while (i > 0 && L[i].t >= from) i--;
    while (i + 1 < L.length && L[i + 1].t < from) i++;
    c.logI = i;
    for (let j = (k0 | k1) ? Math.max(1, i) : i + 1; j < L.length && L[j].t < best; j++) {
      const e = L[j], f = L[j - 1]; if (e.t < from - 1 || !f) continue;
      const x0 = ((e.d0 ^ f.d0) | (e.o0 ^ f.o0)) & mk[0], x1 = ((e.d1 ^ f.d1) | (e.o1 ^ f.o1)) & mk[1];
      if (e.t >= from && ((x0 & ~k0) | (x1 & ~k1))) { best = e.t; break; }
      if ((x0 & k0) | (x1 & k1)) { const u = Math.floor(e.t) + 1; if (u >= from && u < best) best = u; }
    }
  }
  for (const p of c.pins) {
    const sp = this.smart[p], pad = ((sp.mode >>> 0) >>> 18) & 7;
    // (noise and the dither modes change faster than any step: bbDrive averages them over each step, exactly, and they
    // cut no steps; a waveform's edges do)
    const sm = (sp.mode >>> 1) & 31, q = pad === 5 && sm >= 1 && sm <= 3 ? -2 : this.locSrc(p), sq = q >= 0 ? this.smart[q] : null;
    if (pad === 5 && (this.pinCfg || this.buildPinCfg()).dacDynM[p]) {
      if (q === -2) continue;
      const e = sq && sq.wv && this.isWave(sq) ? this.bbWaveEdges(sq, from - 1, best) : null;
      if (e) { if (e.length) best = Math.min(best, e[0][0]); }
      else { let prev = this.padDacAt(p, from - 1); for (let t = from; t < best; t++) { const v = this.padDacAt(p, t); if (v !== prev) { best = t; break; } } }
    } else if (pad !== 5 && q !== p && this.bbSmartOut(sp)) {   // (OTHER: noise, or following another pin's output)
      if (q === -2) continue;
      const e = sq && sq.wv && this.isWave(sq) ? this.bbWaveEdges(sq, from - 1, best) : null;
      if (e) { if (e.length) best = Math.min(best, e[0][0]); }
      else { let prev = this.drivenLevel(p, from - 1); for (let t = from; t < best; t++) { const l = this.drivenLevel(p, t); if (l !== prev) { best = t; break; } } }
    } else if (pad === 5 && this.dacLog && this.dacLog.length) {
      const D = this.dacLog; let i = Math.min(c.dacI, D.length - 1);
      while (i > 0 && D[i].t >= from) i--;
      while (i + 1 < D.length && D[i + 1].t < from) i++;
      for (let j = i + 1; j < D.length && D[j].t < best; j++) if (D[j].pin === p && D[j].t >= from) { best = D[j].t; break; }
    } else if (this.bbSmartOut(sp)) {
      const e = this.bbWaveEdges(sp, from - 1, best);
      if (e) { if (e.length) best = Math.min(best, e[0][0]); }
      else { let prev = this.drivenLevel(p, from - 1); for (let t = from; t < best; t++) { const l = this.drivenLevel(p, t); if (l !== prev) { best = t; break; } } }
    }
  }
  return best;
};
// take back the steps after clock T (to the last step at or before it)
P2.prototype.bbRewind = function (c, T) {
  const h = bbHist(c, this);
  if (c.t <= T) return;
  const j = bbFind(h, T);
  c.steady = 0; c.sigN = -1;
  if (j < 0) {                                        // (older than the history: again from the anchor)
    h.start = 0; h.len = 1; h.q = 0; h.t[0] = c.anchor.t; h.v.set(c.anchor.x, 0); c.t = c.anchor.t; c.x.set(c.anchor.x); c.calm = h.cm[0] = c.anchor.calm || 0; c.fl = h.fl[0] = c.anchor.fl || 0;
    if (h.pf) h.pf.length = 0;                       // (the pads' flips: from the anchor's too)
    if (c.t < T) { this.bbAdvance(c, T); this.bbRewind(c, T); }
    return;
  }
  h.len = j + 1; h.q = Math.min(h.q, j); const k = bbK(h, j); c.t = h.t[k]; c.x.set(h.v.subarray(k * c.n, k * c.n + c.n)); c.calm = h.cm[k]; c.fl = h.fl[k];
  for (let q = 0; q < c.pads.length; q++) { const r = padRing(c, h, q); while (r.len && r.tc[pfK(r, r.len - 1)] > c.t) { r.len--; r.tot++; } }
};
// bring the circuit up to clock t, then take back anything beyond it (before a change that acts from t on)
P2.prototype.bbSync = function (c, t) { if (c.t < t) this.bbAdvance(c, t); this.bbRewind(c, t); };
// a node's voltage at clock t (linearly between steps)
P2.prototype.bbAt = function (c, k, t) {
  if (t >= c.t) this.bbAdvance(c, t + 1);              // (the step from t: a node jumping at t shows its new value at t)
  const h = bbHist(c, this), j = bbFind(h, t), n = c.n;
  if (j < 0) return h.v[bbK(h, 0) * n + k];
  const a = bbK(h, j), ta = h.t[a];
  if (j + 1 >= h.len) return h.v[a * n + k];
  const b = bbK(h, j + 1), tb = h.t[b], va = h.v[a * n + k];
  if (h.jmp[b] && !c.capNode[k] && h.sl[b * n + k]) return h.v[b * n + k];   // (a node that settled within the step: its new value)
  if (t === ta) return va;
  return va + (h.v[b * n + k] - va) * (t - ta) / (tb - ta);
};
P2.prototype.circV = function (pin, t) { const c = this.circ, k = c.pinNode[pin]; return k >= 0 ? this.bbAt(c, k, t) : bbFix(k); };
P2.prototype.inCircuit = function (pin) { return !!this.circ && this.circ.pinNode[pin] !== -3; };
// does the pin drive this level hard (the fast drive)? Then it reads what it drives, the circuit can't move it
P2.prototype.bbFast = function (pin, lvl) {
  const m = this.smart[pin].mode >>> 0;
  if (((m >>> 18) & 7) === 4) lvl ^= (m >>> 14) & 1;
  return padStr(m, lvl) === 0;
};
// a smart pin making its own output (its level isn't in the pin log)
P2.prototype.bbSmartOut = function (sp) {
  if (sp.mode && ((sp.mode >>> 18) & 7) !== 5 && othOn(sp.mode) && this.locDyn(sp.pin)) return true;   // (OTHER noise, or following a moving output: per clock)
  if (!sp.mode || !((sp.mode >>> 6) & 1)) return false;
  return ((sp.mode >>> 1) & 31) === 0x1E || !!(sp.ss && !sp.ss.rx) || !!sp.sm || !!(sp.wv && this.isWave(sp));
};
// a waveform smart pin's level changes at clocks in (a, b) as [clock, level] (as drivenLevel sees them), or null
P2.prototype.bbWaveEdges = function (sp, a, b) {
  if (!(sp.wv && this.isWave(sp))) return null;
  const off = 1 - this.padProp(), e = this.waveEdges(sp, a + off, b - 1 + off, 4096);
  if (!e) return null;
  for (const x of e) x[0] -= off;
  return e;
};
// what pin drives over clocks [t0, t1), averaged: c.pg (conductance), c.pv (conductance x volts), c.pi (current in)
// a logic feedback pad's resistive drive (P_LOGIC_B_FB repeating its neighbour onto its pin through 1k5 / 15k) is ~20%
// stronger than the same resistor driven from OUT (G, v81: bench53 / bench66's repeater edges ran 15-21% slow with the
// nominal resistor while P0's own 15k into the same node fits (bench69); x0.8 puts 15k / 1k5 at 80..200 MHz within
// ~1-4%). The comparators' FBP / FBN through 1k5 keep theirs (their repeater lines were within a clock, and bench54's
// level-FBN oscillators go 4% further off with it). (0.79: at exactly 0.8 bench53-80's 'rep logic-15k fall' reads 15
// instead of ~47, a phase-sensitive slip in the repeater's flips that 0.79 / 0.81 don't hit: open, see HANDOFF v81.)
const FB_RSCALE = envN('P2_FB_RSCALE', 0.79);
P2.prototype.bbDrive = function (c, pin, t0, t1) {
  const sp = this.smart[pin], m = sp.mode >>> 0, pad = (m >>> 18) & 7, len = t1 - t0, w = pin >> 5, b = pin & 31;
  let g = 0, gv = 0, ci = 0;
  const fb = c.padOf[pin] >= 0 && c.pads[c.padOf[pin]].fb ? c.padOf[pin] : -1;   // (a feedback pad drives what its receiver gives)
  const add = (lvl, L, at) => {
    if (fb >= 0) lvl = this.padOut(c, fb, at);
    else if (pad === 4) lvl ^= (m >>> 14) & 1;
    const k = ADC_DRIVE[padStr(m, lvl)]; if (!k) return;
    if (k.r) { const R = fb >= 0 && k.r > 100 && c.pads[fb].src && c.pads[fb].k !== 3 ? k.r * FB_RSCALE : k.r; g += L / R; if (lvl) gv += L * 3.3 / R; } else { const i = k.id || k.i; ci += L * (lvl ? i : -i); if (c.psr) c.psr[pin] = k.rk || BB_IDRV_SAT; }
  };
  if (pad === 5) {                                     // a DAC: its levels from the DAC log, through its output resistance
    const D = this.dacLog, R = DAC_R[(m >>> 16) & 3];
    const lvl = (v, fs, L) => { if (v >= 0) { g += L / R; gv += L * fs * v / 255 / R; } };
    const cfgD = this.pinCfg || this.buildPinCfg();
    if (cfgD.dacDynM[pin]) {                         // (moving on its own: clock by clock; a dither mode as its mean, its ripple being one LSB)
      const fs = DAC_FS[(m >>> 16) & 3], sm = (m >>> 1) & 31;
      if (sm === 2 || sm === 3) lvl(this.padDacMean(pin, t0), fs, len); else for (let t = t0; t < t1; t++) lvl(this.padDacAt(pin, t), fs, 1);
    }
    else if (!D || !D.length) { const r = this.dacLevel(pin, (this.pinsOut[w] >>> b) & 1, sp.out); if (r) lvl(r.v, r.fs, len); }
    else {
      let i = Math.min(c.dacI, D.length - 1);
      while (i > 0 && D[i].t > t0) i--;
      while (i + 1 < D.length && D[i + 1].t <= t0) i++;
      c.dacI = i;
      // this pin's level at t0: carried forward from where it was last worked out, or looked for backwards
      let j = c.dacP[pin], v = c.dacV[pin], fs = c.dacFs[pin];
      if (j < 0 || j > i || j >= D.length) { v = NaN; fs = 3.3; for (j = i; j >= 0; j--) if (D[j].pin === pin && D[j].t <= t0) { v = D[j].v; fs = D[j].fs; break; } if (j < 0) j = 0; }
      for (let q = j + 1; q <= i; q++) if (D[q].pin === pin && D[q].t <= t0) { v = D[q].v; fs = D[q].fs; }
      c.dacP[pin] = i; c.dacV[pin] = v; c.dacFs[pin] = fs;
      let cur = t0;
      for (let q = i + 1; q < D.length && D[q].t < t1; q++) {
        if (D[q].pin !== pin || D[q].t <= t0) continue;
        lvl(v, fs, D[q].t - cur); cur = D[q].t; v = D[q].v; fs = D[q].fs;
      }
      lvl(v, fs, t1 - cur);
    }
  } else if (this.bbSmartOut(sp)) {
    const e = this.bbWaveEdges(sp, t0, t1);
    if (e) { let l = this.drivenLevel(pin, t0), cur = t0; for (const [t, v] of e) { if (l !== null) add(l, t - cur, cur); cur = t; l = v; } if (l !== null) add(l, t1 - cur, cur); }
    else for (let t = t0; t < t1; t++) { const l = this.drivenLevel(pin, t); if (l !== null) add(l, 1, t); }
  } else {
    // (P_SYNC_IO on a logic / comparator pad: the output is registered, a clock after the pin log, as drivenLevel; v78)
    const L = this.log, sh = (m >>> 16) & 1 && ((m >>> 19) & 3) !== 2 ? 1 : 0, a0 = t0 - sh, a1 = t1 - sh;
    if (!L.length) { const e = (this.pinsDrive || this.pinsDir)[w]; if ((e >>> b) & 1) add((this.pinsOut[w] >>> b) & 1, len, t0); }
    else {
      let i = Math.min(c.logI, L.length - 1);
      while (i > 0 && L[i].t > a0) i--;
      while (i + 1 < L.length && L[i + 1].t <= a0) i++;
      c.logI = i;
      let s = L[i].t <= a0 ? i : -1, cur = a0;
      for (let j = i + 1; ; j++) {
        const end = j < L.length && L[j].t < a1;
        const nt = end ? L[j].t : a1;
        if (nt > cur && s >= 0) { const e = L[s]; if (((w ? e.d1 : e.d0) >>> b) & 1) add(((w ? e.o1 : e.o0) >>> b) & 1, nt - cur, cur + sh); }
        if (nt > cur) cur = nt;
        if (!end) break;
        s = j;
      }
    }
  }
  if (pad === 4) { const rin = this.adcRin(pin); if (rin) { g += len / rin; gv += len * this.adcBias(pin) / rin; } }   // (an ADC pin's own input load)
  c.pg[pin] = g / len; c.pv[pin] = gv / len; c.pi[pin] = ci / len;
};
// one step from clock t0 to t1 (dts: its length in seconds, if not (t1 - t0) clocks); c.x holds the start, then the end
P2.prototype.bbStep = function (c, t0, t1, dts) {
  const n = c.n, G = c.G, I = c.I, Gw = c.Gw, Iw = c.Iw, x = c.xn, sig = c.sig;
  if (dts === undefined) dts = (t1 - t0) / this.freq;
  const tm = Math.floor((t0 + t1) / 2);
  // what changes from step to step: the pins' drives, generator outputs, sources on pins
  let s = 0;
  for (let q = 0; q < c.pins.length; q++) {
    const p = c.pins[q];
    if (t1 > t0) this.bbDrive(c, p, t0, t1); else { c.pg[p] = 0; c.pv[p] = 0; c.pi[p] = 0; }
    sig[s++] = c.pg[p]; sig[s++] = c.pv[p]; sig[s++] = c.pi[p];
  }
  for (const gn of c.gens) sig[s++] = this.srcValue(c.parts[gn.part].spec, 64 + gn.part, tm);
  const s1 = s;                                         // (the add-ons' nodes: a conductance to ground and the volts behind it, each)
  for (const q of c.terms) { const N = this.aoNodeAt(q, t0); sig[s++] = N ? N.lg[N.i] : 0; sig[s++] = N ? N.lv[N.i] : 0; }
  // (a node tied to a source: its value at the step's end, as backward Euler takes it; a smooth source (not a square,
  // saw or noise) moves continuously, so its change is no jump: the node is drawn and read linearly across the step)
  const s0 = s; let cont = 0;                         // (s0: where the sources' entries start; cont: which are smooth)
  if (this.sources) for (const p of c.pins) { const sr = this.sources[p]; if (sr) { if (s - s0 < 31 && sr.kind !== 'square' && sr.kind !== 'saw' && sr.kind !== 'dc' && !sr.rms) cont |= 1 << (s - s0); sig[s++] = this.srcValue(sr, p, t1); } }
  let sameSig = s === c.sigN, sameJ = sameSig;
  if (sameSig) for (let i = 0; i < s; i++) if (sig[i] !== c.sigP[i] && !(c.pads.length && Math.abs(sig[i] - c.sigP[i]) <= 1e-12 * Math.abs(sig[i]))) {
    sameSig = false;
    if (!(i >= s0 && i - s0 < 31 && (cont >>> (i - s0)) & 1)) { sameJ = false; break; }
  }
  const same = sameSig && dts === c.sigDt;
  c.jump = (c.pads.length ? sameJ : sameJ && dts === c.sigDt) ? 0 : 1;   // (the inputs changed: a node without a capacitor jumps to its new value; with pads a step's length changes often)
  if (same && c.steady) { c.mixN = 0; c.idle = 1; return; }       // (nothing changes: the same answer, exactly - the LEDs' currents too; idle: bbAdvance may pass over such steps)
  c.idle = 0;
  if (!c.sigP || c.sigP.length < sig.length) c.sigP = new Float64Array(sig.length);
  c.sigP.set(sig.subarray(0, s)); c.sigN = s; c.sigDt = dts;
  // what holds for the whole step: the linear parts, the pins' drives, generators, sources
  if (!c.Gb || c.Gb.length !== n * n) { c.Gb = new Float64Array(n * n); c.Ib = new Float64Array(n); c.x0s = new Float64Array(n); }
  const Gb = c.Gb, Ib = c.Ib;
  Gb.set(c.G0); Ib.set(c.I0);
  for (const p of c.pins) { const k = c.pinNode[p]; Gb[k * n + k] += c.pg[p]; Ib[k] += c.pv[p]; }
  s = 3 * c.pins.length;
  for (const gn of c.gens) { const v = sig[s++], g = 1 / gn.r; bbG(Gb, Ib, n, gn.a, gn.b, g); bbI(Ib, gn.a, gn.b, v * g); }
  for (const q of c.terms) { const g = sig[s++], v = sig[s++]; if (g && q.k >= 0) { Gb[q.k * n + q.k] += g; Ib[q.k] += g * v; } }
  if (this.sources) for (const p of c.pins) if (this.sources[p]) { const k = c.pinNode[p]; Gb[k * n + k] += 1; Ib[k] += sig[s++]; }
  if (!c.setl || c.setl.length !== n) c.setl = new Uint8Array(n);
  // HOW THE STEP IS TAKEN (v181). Capacitors and inductors by the trapezoidal rule: it keeps a ringing circuit's
  // energy, where backward Euler's steps lose some each time (an LC tank died away in a few periods). But after
  // anything abrupt - the inputs jumped (a pin's edge), a switch or a pin's drive changed state, a diode or
  // transistor switched (BBParts.switched) - the trapezoidal rule would bounce from step to step, so the next two
  // steps are backward Euler's (c.fl bits 0..1). And where the circuit has an inductor or a transistor, the step
  // after such a change is cut into short ones (a 32nd of it twice, then doubling: BB_FINE; c.fl bit 2), so a
  // transistor's turn-off and an inductor's flyback are followed and not jumped over. c.fl is kept with each step.
  const settle = !(dts > 2e-12), jumped = !sameJ || settle;
  let be = Math.max(c.fl & 3, jumped ? 2 : 0), sw = false, m = 1;
  if (c.fastN && !settle && (jumped || (c.fl & 4))) { m = BB_FINE; while (m > 1 && dts / m < BB_DT_MIN / 2) m >>= 1; }
  c.x0s.set(c.x);
  if (c.nd) c.li.fill(0);
  for (let f = 1 / m, acc = 0, first = true; acc < 1 - 1e-9;) {
    const h = dts * f;
    G.set(Gb); I.set(Ib);
    this.bbComp(c, G, I, c.x, h, be > 0 ? 0 : 1, c.setl);
    const ab = this.bbNewton(c, G, I, c.x, h, x, c.aw, c.sat);
    if (c.nd) for (const d of c.dio) if (d.part >= 0) c.li[c.ledOf[d.part]] += f * Math.max(0, BBParts.diodeI(d, x));
    c.x.set(x);
    if (be > 0) be--;
    if (ab) { sw = true; be = 2; }
    acc += f; if (first) first = false; else f *= 2;
  }
  c.fl = be | (sw ? 4 : 0);
  let dv = 0; for (let k = 0; k < n; k++) dv = Math.max(dv, Math.abs(c.x[k] - c.x0s[k]));
  c.steady = same && dv <= 1e-12 && !c.fl ? 1 : 0;    // (the same inputs gave the same answer: they will again)
  // the LEDs' / diodes' currents over the step: from its voltages (above) - or, where the pins' drive changed inside
  // it (too fast to end steps: the drive was averaged), for each drive the pins really had, by its time
  c.mixed = 0;
  if (c.mixN) { c.mixN = 0; c.mixed = 1; this.bbLed(c, t0, t1); }   // (bbAdvance: this step runs over changes)
};
const BB_FINE = 32;
// The capacitors and inductors into G / I for a step of h seconds from the voltages and currents x0. tr: by the
// trapezoidal rule (else backward Euler). Each one's current i (from a to b) is unknown k:
//   a capacitor (C, series resistance esr; vc = Va - Vb - esr i, the voltage on the capacitance itself)
//     backward Euler   Va - Vb - (esr + h / C) i = vc0
//     trapezoidal      Va - Vb - (esr + h / 2C) i = vc0 + (h / 2C) i0
//   an inductor (L, winding r; vL = Va - Vb - r i)
//     backward Euler   Va - Vb - (r + L / h) i = - (L / h) i0
//     trapezoidal      Va - Vb - (r + 2L / h) i = - (2L / h) i0 - vL0
//   L falls as its core saturates: L / (1 + (i0 / isat)^2), not under a 20th.
// The pins' own few pF stay backward Euler's, as conductances (and only where a pin's node is weakly driven for the
// step: else the node settles within it). setl: marks the nodes a capacitance holds (not settled within the step).
P2.prototype.bbComp = function (c, G, I, x0, h, tr, setl) {
  const n = c.n;
  if (setl) setl.fill(1);
  for (const [a, b, cap, i] of c.caps) {
    if (i >= 0) { if (setl) { if (a >= 0) setl[a] = 0; if (b >= 0) setl[b] = 0; } continue; }
    const g = cap / h; if (4 * g < G[a * n + a]) continue;
    if (setl) { if (a >= 0) setl[a] = 0; if (b >= 0) setl[b] = 0; }
    bbG(G, I, n, a, b, g); bbI(I, a, b, g * (bbVolt(x0, a) - bbVolt(x0, b)));
  }
  const br = (a, b, k, z, rhs) => {                   // Va - Vb - z i = rhs, and i out of a, into b
    if (a >= 0) { G[a * n + k] += 1; G[k * n + a] += 1; } else rhs -= bbFix(a);
    if (b >= 0) { G[b * n + k] -= 1; G[k * n + b] -= 1; } else rhs += bbFix(b);
    G[k * n + k] -= z; I[k] += rhs;
  };
  for (const q of c.cb) {
    const i0 = x0[q.k], vc0 = bbVolt(x0, q.a) - bbVolt(x0, q.b) - q.esr * i0, w = h / q.c;
    if (tr) br(q.a, q.b, q.k, q.esr + w / 2, vc0 + w / 2 * i0); else br(q.a, q.b, q.k, q.esr + w, vc0);
  }
  for (const q of c.ind) {
    const i0 = x0[q.k], L = q.isat ? q.l * Math.max(0.05, 1 / (1 + (i0 / q.isat) * (i0 / q.isat))) : q.l, w = L / h;
    if (tr) br(q.a, q.b, q.k, q.r + 2 * w, -2 * w * i0 - (bbVolt(x0, q.a) - bbVolt(x0, q.b) - q.r * i0)); else br(q.a, q.b, q.k, q.r + w, -w * i0);
  }
};
// G x = I with the diodes and transistors by Newton's method (each a tangent at the last round's voltages, until
// every one's current is what its tangent said), the analog switches (aw) and the pins' current drives (sat) by their
// states. x0: the voltages the step starts from, h its seconds; the answer in x. True when something changed
// abruptly: a switch or a drive's state, or a device switched.
P2.prototype.bbNewton = function (c, G, I, x0, h, x, aw, sat) {
  const n = c.n, Gw = c.Gw, Iw = c.Iw, dev = c.dev;
  let abrupt = false;
  BBParts.prep(dev, x0, h);
  for (let it = 0; it < 60; it++) {
    Gw.set(G); Iw.set(I);
    BBParts.stamp(dev, Gw, Iw, n);
    for (let i = 0; i < c.asw.length; i++) { const w = c.asw[i]; if (aw[i]) bbG(Gw, Iw, n, w.a, w.b, 1 / w.r); }      // (analog switches: closed by their control's voltage)
    for (const p of c.pins) { const i = c.pi[p], k = c.pinNode[p]; if (!i) continue; if (sat[p]) bbG(Gw, Iw, n, k, i > 0 ? -2 : -1, 1 / (c.psr ? c.psr[p] : BB_IDRV_SAT)); else Iw[k] += i; }
    bbSolve(n, Gw, Iw, x);
    let changed = !BBParts.update(dev, x);
    for (let i = 0; i < c.asw.length; i++) { const w = c.asw[i], hi = bbVolt(x, w.ctl) > 1.65 ? 1 : 0, o = hi ^ w.inv; if (o !== aw[i] && it < 12) { aw[i] = o; changed = abrupt = true; } }   // (one that drives its own control could flip for ever: it stays as it is after 12 rounds)
    if (it < 16) for (const p of c.pins) {
      const i = c.pi[p]; if (!i) continue;
      const v = x[c.pinNode[p]], rail = i > 0 ? 3.3 : 0, rs = c.psr ? c.psr[p] : BB_IDRV_SAT;      // (out of headroom: a resistance to the rail, 15 ohms, or the 1 mA drive's 1.19k)
      if (!sat[p] && Math.abs(i) * rs > (i > 0 ? rail - v : v - rail)) { sat[p] = 1; changed = abrupt = true; }
      else if (sat[p] && Math.abs(rail - v) / rs > Math.abs(i)) { sat[p] = 0; changed = abrupt = true; }
    }
    if (!changed) break;
  }
  return abrupt || BBParts.switched(dev);
};
// The circuit a clock on from the voltages x0 with the pins' drives as they stand in c.pg / c.pv / c.pi (generators
// and sources at clock t), nothing kept: the voltages (c.xs). For what a drive
// averaged over a step hides: an LED's current while its pin is high, a pin's voltage at this moment.
P2.prototype.bbSnap = function (c, x0, t) {
  const n = c.n, G = c.G, I = c.I, dts = 1 / this.freq;
  if (!c.xs || c.xs.length !== n) c.xs = new Float64Array(n);
  if (!c.sAsw || c.sAsw.length !== c.asw.length) c.sAsw = new Uint8Array(c.asw.length);
  if (!c.sSat) c.sSat = new Uint8Array(64);
  const x = c.xs, aw = c.sAsw, sat = c.sSat;
  aw.set(c.aw);
  sat.set(c.sat);
  G.set(c.G0); I.set(c.I0);
  for (const p of c.pins) { const k = c.pinNode[p]; G[k * n + k] += c.pg[p]; I[k] += c.pv[p]; }
  for (const gn of c.gens) { const v = this.srcValue(c.parts[gn.part].spec, 64 + gn.part, t), g = 1 / gn.r; bbG(G, I, n, gn.a, gn.b, g); bbI(I, gn.a, gn.b, v * g); }
  if (this.sources) for (const p of c.pins) if (this.sources[p]) { const k = c.pinNode[p]; G[k * n + k] += 1; I[k] += this.srcValue(this.sources[p], p, t); }
  this.bbComp(c, G, I, x0, dts, 0, null);
  this.bbNewton(c, G, I, x0, dts, x, aw, sat);
  return x;
};
// the pins' drives kept / put back around bbSnap's own (c.pg, c.pv, c.pi, c.psr)
function bbKeep(c, back) {
  if (!c.kp) c.kp = [new Float64Array(64), new Float64Array(64), new Float64Array(64), new Float64Array(64)];
  const A = [c.pg, c.pv, c.pi, c.psr];
  for (let i = 0; i < 4; i++) if (A[i]) { if (back) A[i].set(c.kp[i]); else c.kp[i].set(A[i]); }
}
// a step [t0, t1) inside which the pins' drive changed: the LEDs' / diodes' currents (c.li) as the mean, by time, of
// what they are under each drive the pins had (the stretches between changes, the first 64 of them; as many as 8
// different drives are solved)
P2.prototype.bbLed = function (c, t0, t1) {
  const nd = c.nd, np = c.pins.length, K = 8, n = c.n;
  if (!c.ls || c.ls.length !== K * 3 * np) { c.ls = new Float64Array(K * 3 * np); c.lc = new Float64Array(K * nd); c.lw = new Float64Array(K); }
  if (!c.mlo || c.mlo.length !== n) { c.mlo = new Float64Array(n); c.mhi = new Float64Array(n); }
  const S = c.ls, C = c.lc, W = c.lw, lo = c.mlo, hi = c.mhi;
  lo.fill(Infinity); hi.fill(-Infinity);               // (v189: each node's lowest and highest under the drives the pins had - what a display shows of the step)
  bbKeep(c, false);
  let ns = 0, a = t0;
  for (let cnt = 0; a < t1 && cnt < 64; cnt++) {
    let b = this.bbNext(c, a + 1, t1); if (!(b > a)) b = a + 1;
    for (const p of c.pins) this.bbDrive(c, p, a, b);
    let k = 0;
    for (; k < ns; k++) { let eq = true; for (let q = 0; q < np && eq; q++) { const p = c.pins[q], o = (k * np + q) * 3; eq = S[o] === c.pg[p] && S[o + 1] === c.pv[p] && S[o + 2] === c.pi[p]; } if (eq) break; }
    if (k === ns) {
      if (ns === K) { a = b; continue; }
      for (let q = 0; q < np; q++) { const p = c.pins[q], o = (k * np + q) * 3; S[o] = c.pg[p]; S[o + 1] = c.pv[p]; S[o + 2] = c.pi[p]; }
      const x = this.bbSnap(c, c.x, a);
      for (let i = 0; i < n; i++) { if (x[i] < lo[i]) lo[i] = x[i]; if (x[i] > hi[i]) hi[i] = x[i]; }
      for (let i = 0; i < c.dio.length; i++) { const d = c.dio[i]; if (d.part >= 0) C[k * nd + c.ledOf[d.part]] = Math.max(0, BBParts.diodeI(d, x)); }
      W[k] = 0; ns++;
    }
    W[k] += b - a; a = b;
  }
  let tot = 0; for (let k = 0; k < ns; k++) tot += W[k];
  if (tot > 0) for (let i = 0; i < nd; i++) { let v = 0; for (let k = 0; k < ns; k++) v += C[k * nd + i] * W[k]; c.li[i] = v / tot; }
  for (let i = 0; i < n; i++) if (!(lo[i] <= hi[i])) lo[i] = hi[i] = c.x[i];
  bbKeep(c, true);
};
// FOR A DISPLAY (v189): node k over clocks [a, b] inside the step that ends at history entry q, a step inside which
// the pins' drive changed (h.lm: too fast to end steps, so the solver took the drive's average - right for what a
// capacitor holds, but a node that follows the pins, a divider's say, really swings with them). Into o: [lo, hi].
// Up to four stretches of drive in [a, b]: each solved as it is (the capacitors as the step left them) - a Scope
// zoomed in sees the pulses; more: the step's lowest and highest (a band, as a scope shows a fast square wave).
P2.prototype.bbMixCol = function (c, h, q, k, a, b, o) {
  const n = c.n; let lo = Infinity, hi = -Infinity;
  const A = Math.floor(a), B = Math.max(A + 1, Math.ceil(b));
  let cuts = 0; for (let t = A; cuts < 5;) { const e = this.bbNext(c, t + 1, B); if (!(e < B)) break; cuts++; t = e; }
  if (cuts < 4 && !c.busy) {
    if (!c.mx0 || c.mx0.length !== n) c.mx0 = new Float64Array(n);
    c.mx0.set(h.v.subarray(q * n, q * n + n));
    bbKeep(c, false);
    for (let t = A; t < B;) {
      let e = this.bbNext(c, t + 1, B); if (!(e > t)) e = t + 1;
      for (const p of c.pins) this.bbDrive(c, p, t, e);
      const v = this.bbSnap(c, c.mx0, t)[k]; if (v < lo) lo = v; if (v > hi) hi = v;
      t = e;
    }
    bbKeep(c, true);
  } else if (h.ml) { lo = h.ml[q * n + k]; hi = h.mh[q * n + k]; }
  if (!(lo <= hi)) lo = hi = h.v[q * n + k];
  o[0] = lo; o[1] = hi;
};
// node k at clock t for a display: as bbAt, but inside a step the drive changed in: under the drive at t
P2.prototype.bbShowAt = function (c, k, t) {
  if (t >= c.t) this.bbAdvance(c, t + 1);
  const h = bbHist(c, this), j = bbFind(h, t);
  if (j >= 0 && j + 1 < h.len && h.lm[bbK(h, j + 1)] && t > h.t[bbK(h, j)]) { const o = c.mo || (c.mo = [0, 0]); this.bbMixCol(c, h, bbK(h, j + 1), k, t, t + 1, o); return (o[0] + o[1]) / 2; }
  return this.bbAt(c, k, t);
};
// clock times in (a, b] around which a circuit pin's voltage crosses VIO/2 (at most K of them), into out
P2.prototype.bbCross = function (pin, a, b, K, out) {
  const c = this.circ, k = c.pinNode[pin]; if (k < 0 || b <= a) return 0;
  const h = bbHist(c, this), n = c.n, VT = this.pinVt(pin);
  let found = 0, from = a;
  while (from < b && found < K) {
    const to = Math.min(b, from + (h.N >> 1) * this.bbDtC(c));
    if (c.t < to) this.bbAdvance(c, to);
    let j = Math.max(0, bbFind(h, from));
    for (; j + 1 < h.len && found < K; j++) {
      const p = bbK(h, j), q = bbK(h, j + 1), tp = h.t[p], tq = h.t[q];
      if (tp > to) break;
      const vp = h.v[p * n + k], vq = h.v[q * n + k];
      if ((vp > VT) !== (vq > VT)) {
        const tc = tp + (VT - vp) / (vq - vp) * (tq - tp);
        if (tc > a - 1 && tc <= b + 1) { const x = Math.ceil(tc); out.push(x - 1, x, x + 1); found++; }
      }
    }
    from = to;
  }
  return found;
};
// Thinned histories for the displays (the scope, the trace), longer than the history of steps: each node's lowest and
// highest voltage and its voltage at the end of each bucket of `res` clocks (buckets on a fixed grid of the clock, the
// last `N` of them). The fine history of steps holds only its last 16384 steps: a pad node (a 1k5 PWM pin) takes
// steps down to a fraction of a clock, so that's a fraction of a ms, and a scope window of 2 ms read past it showed
// the oldest step's value (a flat line). Fed from bbPush, only while a display wants them; not part of any copy.
P2.prototype.bbThinWant = function (id, resSec, N) {
  const W = this.bbThinW || {};
  if (resSec > 0 && N > 0) { const o = W[id]; if (o && o[0] === resSec && o[1] === N) return; W[id] = [resSec, Math.min(1 << 16, Math.max(64, N | 0))]; }
  else { if (!W[id]) return; delete W[id]; }
  this.bbThinW = Object.keys(W).length ? W : null; this.bbThinV++;
};
function bbThinRings(p2, c, h) {
  if (h.thinV === p2.bbThinV && h.thinF === p2.freq && h.thin) return h.thin;
  const W = p2.bbThinW || {}, n = Math.max(1, c.n), old = h.thin || [], R = [];
  for (const id of Object.keys(W)) {
    const res = Math.max(1 / 16, W[id][0] * p2.freq), N = W[id][1];
    let r = old.find(x => x.res === res && x.N === N && !R.includes(x));   // (a ring kept under another name keeps its buckets)
    if (!r) r = { id, res, N, b0: 0, len: 0, start: 0, mn: new Float32Array(N * n), mx: new Float32Array(N * n), ve: new Float32Array(N * n) };
    R.push(r);
  }
  R.sort((a, b) => a.res - b.res);                    // (the finest first)
  h.thin = R; h.thinV = p2.bbThinV; h.thinF = p2.freq;
  return R;
}
// the step from the last history entry (its clock and voltages) to clock tb (voltages c.x) into each ring's buckets
P2.prototype.bbThinFeed = function (c, h, tb) {
  const R = bbThinRings(this, c, h), n = c.n; if (!n) return;
  const a = bbK(h, h.len - 1), ta = h.t[a], va = h.v, oa = a * n, vb = c.x, jmp = c.jump;
  if (!(tb > ta)) return;
  const sl = c.setl && c.setl.length === n ? c.setl : null, mix = c.mixed && c.mlo && c.mlo.length === n;
  for (const r of R) {
    const res = r.res, N = r.N;
    let ia = Math.floor(ta / res); const ib = Math.floor(tb / res);
    if (ib - ia >= N) ia = ib - N + 1;                // (a step longer than the whole ring: its last part)
    const last = r.b0 + r.len - 1;
    if (!r.len || ia > last + 1 || ia < r.b0) { r.b0 = ia; r.len = 0; r.start = 0; }   // (a gap, or rewound past its start: again from here)
    else if (ia < last) r.len = ia - r.b0 + 1;        // (rewound: drop the buckets after this one)
    for (let b = ia; b <= ib; b++) {
      const s0 = Math.max(ta, b * res), s1 = Math.min(tb, (b + 1) * res), f0 = (s0 - ta) / (tb - ta), f1 = (s1 - ta) / (tb - ta);
      let q;
      const fresh = !r.len || b > r.b0 + r.len - 1;
      if (fresh) {
        if (r.len < N) q = (r.start + r.len++) % N;
        else { q = r.start; r.start = (r.start + 1) % N; r.b0++; }
      } else q = (r.start + (b - r.b0)) % N;
      const o = q * n;
      for (let i = 0; i < n; i++) {
        const x = va[oa + i], y = vb[i], st = jmp && !c.capNode[i] && (!sl || sl[i]);   // (a node that settled within the step: its new value, as bbAt)
        const u = st ? (s0 > ta ? y : x) : x + (y - x) * f0, w = st ? y : x + (y - x) * f1;
        let lo = u < w ? u : w, hi = u < w ? w : u;
        if (mix) { if (c.mlo[i] < lo) lo = c.mlo[i]; if (c.mhi[i] > hi) hi = c.mhi[i]; }   // (a step the drive changed in: what the node swung over)
        if (fresh) { r.mn[o + i] = lo; r.mx[o + i] = hi; }
        else { if (lo < r.mn[o + i]) r.mn[o + i] = lo; if (hi > r.mx[o + i]) r.mx[o + i] = hi; }
        r.ve[o + i] = w;
      }
    }
  }
};
// a node's voltage at clock t for a display: the history of steps, else the finest thinned history reaching back
// that far (linear between its buckets' ends), else NaN
P2.prototype.bbVal = function (c, k, t) {
  if (k < 0) return bbFix(k);
  if (t >= c.t) this.bbAdvance(c, t + 1);
  const h = bbHist(c, this);
  if (t >= h.t[bbK(h, 0)]) return this.bbShowAt(c, k, t);
  const n = c.n;
  for (const r of h.thin || []) {
    const b = Math.floor(t / r.res), e = t / r.res - b;   // (between the end of bucket b-1 and the end of bucket b)
    if (b - 1 < r.b0 || b > r.b0 + r.len - 1) continue;
    const p = ((r.start + (b - 1 - r.b0)) % r.N) * n + k, q = ((r.start + (b - r.b0)) % r.N) * n + k;
    return r.ve[p] + (r.ve[q] - r.ve[p]) * e;
  }
  return NaN;
};
// a node's lowest and highest voltage over clocks [c0, c1] for a display, into o ([lo, hi]): false if nothing
// reaches back that far. The history of steps, else a thinned history (its buckets half or more inside), else the
// 64-step summaries
P2.prototype.bbCol = function (c, k, c0, c1, o) {
  if (k < 0) { o[0] = o[1] = bbFix(k); return true; }
  const h = bbHist(c, this), n = c.n, t0 = h.t[bbK(h, 0)];
  let lo = Infinity, hi = -Infinity;
  if (c0 >= t0) {
    lo = this.bbShowAt(c, k, c0); hi = lo; const e = this.bbShowAt(c, k, Math.min(c.t, c1)); lo = Math.min(lo, e); hi = Math.max(hi, e);
    const i0 = Math.max(0, bbFind(h, c0));
    for (let i = i0; i < h.len; i++) { const q = bbK(h, i); if (h.t[q] > c1) break; if (h.t[q] < c0 || h.lm[q]) continue; const v = h.v[q * n + k]; if (v < lo) lo = v; if (v > hi) hi = v; }
    // (steps the drive changed in, where they lie in the column: what the node did under the drives it had)
    for (let i = i0 + 1; i < h.len; i++) { const q = bbK(h, i), ta = h.t[bbK(h, i - 1)]; if (ta >= c1) break; if (!h.lm[q]) continue;
      const a = Math.max(c0, ta), b = Math.min(c1, h.t[q]); if (!(b > a)) continue;
      this.bbMixCol(c, h, q, k, a, b, o); if (o[0] < lo) lo = o[0]; if (o[1] > hi) hi = o[1]; }
    o[0] = lo; o[1] = hi; return true;
  }
  for (const r of h.thin || []) {
    const ba = Math.floor(c0 / r.res), bz = Math.floor(Math.min(c1, c.t) / r.res);
    if (ba < r.b0 || bz > r.b0 + r.len - 1) continue;
    for (let b = ba; b <= bz; b++) {                  // (a bucket counts in the column that holds half or more of it)
      const in0 = Math.max(c0, b * r.res), in1 = Math.min(c1, (b + 1) * r.res);
      if (in1 - in0 < r.res / 2 && bz > ba) continue;
      const q = ((r.start + (b - r.b0)) % r.N) * n + k;
      if (in1 - in0 < r.res / 2) { const u = this.bbVal(c, k, c0), w = this.bbVal(c, k, c1); if (u === u) { lo = Math.min(lo, u); hi = Math.max(hi, u); } if (w === w) { lo = Math.min(lo, w); hi = Math.max(hi, w); } continue; }   // (a column inside one bucket: its ends)
      if (r.mn[q] < lo) lo = r.mn[q]; if (r.mx[q] > hi) hi = r.mx[q];
    }
    if (lo <= hi) { o[0] = lo; o[1] = hi; return true; }
  }
  for (const A of bbCoarse(c, h)) {                   // (older: the finest summary that reaches back that far)
    if (!A.len || A.t0[A.start] > c1) continue;
    let lo2 = 0, hi2 = A.len - 1; while (lo2 < hi2) { const m = (lo2 + hi2) >> 1; if (A.t1[(A.start + m) % BB_CN] < c0) lo2 = m + 1; else hi2 = m; }   // (the first that ends at or after c0)
    for (let i = lo2; i < A.len; i++) { const q = (A.start + i) % BB_CN; if (A.t1[q] < c0) continue; if (A.t0[q] > c1) break; if (A.mn[q * n + k] < lo) lo = A.mn[q * n + k]; if (A.mx[q * n + k] > hi) hi = A.mx[q * n + k]; }
    if (lo <= hi) break;
  }
  if (lo > hi) return false;
  o[0] = lo; o[1] = hi; return true;
};
// For the trace, longer than the history of steps: each node's lowest and highest voltage over 64 steps, and over
// 64 of those (filled in from the history up to now when the trace asks; only for showing)
const BB_CN = 8192, BB_CK = 64;
function bbCoarse(c, h) {
  if (!h.L) { const n = Math.max(1, c.n); h.L = [0, 1].map(() => ({ t0: new Float64Array(BB_CN), t1: new Float64Array(BB_CN), mn: new Float64Array(BB_CN * n), mx: new Float64Array(BB_CN * n), start: 0, len: 0, k: 0, a0: 0, a1: 0, amn: new Float64Array(n), amx: new Float64Array(n) })); h.ct = -Infinity; }
  return h.L;
}
function bbFeed(L, lv, n, ta, tb, mn, mx) {
  const A = L[lv];
  if (!A.k) { A.a0 = ta; A.amn.set(mn); A.amx.set(mx); }
  else for (let i = 0; i < n; i++) { if (mn[i] < A.amn[i]) A.amn[i] = mn[i]; if (mx[i] > A.amx[i]) A.amx[i] = mx[i]; }
  A.a1 = tb;
  if (++A.k < BB_CK) return;
  let k; if (A.len < BB_CN) k = (A.start + A.len++) % BB_CN; else { k = A.start; A.start = (A.start + 1) % BB_CN; }
  A.t0[k] = A.a0; A.t1[k] = A.a1; A.mn.set(A.amn, k * n); A.mx.set(A.amx, k * n); A.k = 0;
  if (lv + 1 < L.length) bbFeed(L, lv + 1, n, A.a0, A.a1, A.amn, A.amx);
}
P2.prototype.bbCommit = function (c, upTo) {
  const h = bbHist(c, this), L = bbCoarse(c, h), n = c.n; if (!n) return;
  let j = h.ct === -Infinity ? 1 : Math.max(1, bbFind(h, h.ct) + 1);
  for (; j < h.len; j++) {
    const k = bbK(h, j), t = h.t[k]; if (t > upTo) break;
    const v = h.v.subarray(k * n, k * n + n);
    if (h.lm[k] && h.ml) { if (!h.fm || h.fm.length !== n) { h.fm = new Float64Array(n); h.fx = new Float64Array(n); } for (let i = 0; i < n; i++) { h.fm[i] = Math.min(v[i], h.ml[k * n + i]); h.fx[i] = Math.max(v[i], h.mh[k * n + i]); } bbFeed(L, 0, n, h.t[bbK(h, j - 1)], t, h.fm, h.fx); }
    else bbFeed(L, 0, n, h.t[bbK(h, j - 1)], t, v, v);
    h.ct = t;
  }
};
// For the trace: circuit pins' voltages over [from, to] seconds, a column at a time, into out.pins (as srcWave)
P2.prototype.bbWave = function (from, to, cols, out) {
  const c = this.circ; if (!c) return;
  const h = bbHist(c, this), n = c.n, clk = sec => this.clkBase + (sec - this.secBase) * this.freq, dt = (to - from) / cols;
  const T = Math.floor(clk(to)); if (T > c.t && T <= this.now + this.pinLag()) this.bbAdvance(c, T);
  this.bbCommit(c, Math.min(c.t, this.now));
  bbCoarse(c, h); const o = [0, 0];
  for (let pin = 0; pin < 64; pin++) {
    const k = c.pinNode[pin]; if (k === -3) continue;
    const mn = new Array(cols).fill(null), mx = new Array(cols).fill(null);
    for (let j = 0; j < cols; j++) {
      const c0 = clk(from + j * dt), c1 = clk(from + (j + 1) * dt);
      if (c0 > c.t) continue;
      if (k < 0) { mn[j] = mx[j] = bbFix(k); continue; }
      if (!this.bbCol(c, k, c0, c1, o)) continue;
      const lo = o[0], hi = o[1];
      mn[j] = Math.max(-0.3, Math.min(3.6, lo)); mx[j] = Math.max(-0.3, Math.min(3.6, hi));
    }
    out.pins[pin] = [mn, mx];
  }
};
// What the breadboard window shows: each node's voltage now, each part's settings and its current (averaged over
// the last `win` seconds of steps, for LEDs: their brightness), the pins in the circuit
P2.prototype.circView = function (win = 0.03) {
  const c = this.circ; if (!c) return null;
  if (c.t < this.now) this.bbAdvance(c, this.now);
  const h = bbHist(c, this), n = c.n, ref = c.ref, now = this.now, from = now - win * this.freq;
  // (where the pins' drive changes too fast for steps and is averaged over them: the voltages at this moment, with the
  // drive the pins have now)
  let snap = null;
  if (!c.pads.length && h.len) {
    const j = bbFind(h, now), k = bbK(h, Math.min(h.len - 1, j + 1 < h.len && h.t[bbK(h, Math.max(0, j))] < now ? j + 1 : Math.max(0, j)));
    if (h.lm[k]) {
      const x0 = new Float64Array(n); for (let r = 0; r < n; r++) x0[r] = this.bbAt(c, r, now);
      bbKeep(c, false);
      for (const p of c.pins) this.bbDrive(c, p, now, now + 1);
      snap = Float64Array.from(this.bbSnap(c, x0, now));
      bbKeep(c, true);
    }
  }
  const nodes = {}; for (const nm of Object.keys(ref)) { const r = ref[nm]; if (r !== -3 && nm[0] !== '~') nodes[nm] = r >= 0 ? (snap ? snap[r] : this.bbAt(c, r, now)) : bbFix(r); }      // (v258-pre2: an op-amp's inner node, ~U1.int, is not shown)
  const V = (x, nm) => { const r = ref[nm]; return r >= 0 ? x[r] : bbFix(r); };
  const avgLed = li => {                               // an LED's / diode's current over the window (each step's own)
    const nd = c.nd; let s = 0, w = 0, j = Math.max(0, bbFind(h, from));
    for (; j + 1 < h.len; j++) {
      const a = h.t[bbK(h, j)], k = bbK(h, j + 1), b = h.t[k]; if (a >= now) break;
      const L = Math.min(b, now) - Math.max(a, from); if (L <= 0) continue;
      s += h.li[k * nd + li] * L; w += L;
    }
    return w ? s / w : h.li[bbK(h, Math.max(0, bbFind(h, now))) * nd + li];
  };
  const parts = c.parts.filter(p => !p.implicit).map(p => {
    const o = { id: p.id, kind: p.kind, nets: p.inner ? p.nets.slice(0, -1) : p.nets };
    for (const k of ['r', 'c', 'pos', 'pressed', 'nc', 'on', 'light', 'color', 'vf']) if (p[k] !== undefined) o[k] = p[k];
    if (p.spec) o.spec = p.spec;
    const va = nodes[p.nets[0]], vb = nodes[p.nets[1]];
    // (v258-pre20; Chip, 21 Dec 2026, of R2 reading 0 A beside LED2 reading 779 uA in series: "Otherwise, it looks untrustworthy.")
    // AN LED'S i IS ITS CURRENT NOW, as a resistor's is; glowI, its 30 ms average, is what its glow and the average fields show
    if (p.kind === 'led' || p.kind === 'd') { const li = c.ledOf[c.parts.indexOf(p)]; o.glowI = li >= 0 ? avgLed(li) : 0; o.i = li >= 0 && h.len ? h.li[bbK(h, Math.max(0, bbFind(h, now))) * c.nd + li] : o.glowI; }
    else if (p.kind === 'r') o.i = (va - vb) / p.r;
    else if (p.kind === 'pot') o.i = (nodes[p.nets[0]] - nodes[p.nets[2]]) / p.r;
    else if (p.kind === 'asw') { o.inv = !!p.inv; o.closed = (nodes[p.nets[2]] > 1.65) !== !!p.inv; o.i = o.closed ? (va - vb) / p.r : 0; }
    else if (p.kind === 'l') { const q = c.ind.find(q => c.parts[q.part] === p); o.l = p.l; o.rs = p.rs; o.i = q ? this.bbAt(c, q.k, now) : 0; }
    else if (p.kind === 'npn' || p.kind === 'pnp') Object.assign(o, { model: p.model }, BBParts.bjtView(BBParts.bjtModel(p.model, p.hfe, p.def), p.kind === 'pnp', nodes[p.nets[0]], nodes[p.nets[1]], nodes[p.nets[2]]));
    else if (p.kind === 'nmos' || p.kind === 'pmos') Object.assign(o, { model: p.model }, BBParts.fetView(p.def, p.kind === 'pmos', nodes[p.nets[0]], nodes[p.nets[1]], nodes[p.nets[2]]));
    else if (p.kind === 'opamp' || p.kind === 'comp') Object.assign(o, { model: p.model }, BBParts.ampView(p.def, p.nets.slice(0, 5).map(nm => nodes[nm]).concat([this.bbAt(c, ref[p.nets[5]], now)])));
    else if (p.kind === 'vreg') Object.assign(o, { model: p.model, vout: p.def.v }, BBParts.vregView(p.def, p.nets.map(nm => nodes[nm])));
    else if (p.kind === 'photo') { const d = c.dev.find(q => q.t === 'p' && q.part === c.parts.indexOf(p)), j = p.led ? c.parts.findIndex(q => q.id.toUpperCase() === p.led.toUpperCase()) : -1, li = j >= 0 ? c.ledOf[j] : -1;
      Object.assign(o, { led: p.led, ctr: p.ctr, iph: p.iph }, BBParts.photoView(p.led ? (p.ctr ?? 1) * Math.max(0, li >= 0 ? avgLed(li) : 0) : (p.iph ?? 2e-3) * (p.light ?? 0.5), va - vb)); void d; }
    if (p.kind === 'switch' && p.throws) o.throws = 2;
    if (p.model && !o.model) o.model = p.model;
    o.v = va - vb;
    return o;
  });
  const pins = {}; for (const p of c.pins) pins[p] = nodes['P' + p];
  for (let p = 0; p < 64; p++) if (c.pinNode[p] === -1 || c.pinNode[p] === -2) pins[p] = bbFix(c.pinNode[p]);
  const pads = {}; for (let k = 0; k < c.pads.length; k++) { const pd = c.pads[k]; pads[pd.pin] = { mode: P2.padName(pd), in: this.padIn(c, k, now), v: pins[pd.pin] }; }
  return { nodes, parts, pins, jumpers: c.jumpers, dt: c.dtSec, pads, user: c.user };
};

// SINC2 / SINC3 / raw bitstream smart pins %11000 (every clock) and %11001 (on B rising), from pin_snc.sv. X[5:4]
// picks the mode (%00 SINC2 conversion, %01 SINC2 periodic, %10 SINC3 periodic, %11 raw bitstream) and X[3:0] the
// period (2^n clocks); WYPIN sets any period in the periodic modes. Stepped lazily, clock by clock, when it's read.
const isSnc = sp => !!sp.mode && (((sp.mode >>> 1) & 31) === 0x18 || ((sp.mode >>> 1) & 31) === 0x19) && ((sp.mode >>> 18) & 7) !== 5;
const SNC_IN = envN('P2_SNC_IN', 1);                 // clocks from a conversion's end to IN / Z (1 since v118: see SNC_DIR)
// DIR changes are kept per pin (rh: [clock, reset]) so a smart pin stepped lazily, after DIR changed, still sees the
// reset (DIR low) as it was clock by clock: reading the current DIR started every pin's counter at its WRPIN instead
// of its DIRH (two pins started by one DIRH ran 8 clocks apart; bench57 on silicon: in step)
// (5 since v111: bench57 again, with the ack reaching IN 3 clocks on as silicon has it - bench89; under the old at-once ack the
// same data fitted 3, the difference hidden in the capture loop's first wait)
P2.SNC_A = envN('P2_SNC_A', 0);
const SCP_DIR = envN('P2_SCP_DIR', 3);                // (the scope modes' own: it was SNC_DIR's until v118)
// v118, bench57 settled. Its capture cog does AKPIN and a TESTP at once, which falls through (the ack takes its
// clocks: bench89, bench92), so its 6-clock polling runs from DIRH and not from a window's flag - and that shows
// where the windows are against DIRH: 5 clocks on, not 3 (the 3 came from benches whose loop first waited for a
// flag, which hides it). With 5 the SINC2 / SINC3 pins' "A taken 2 clocks sooner" (SNC_A, an open item since v84)
// is not needed any more: it was this. The flag reaches IN 1 clock after a window ends (SNC_IN, was 2) and a
// command's acknowledge lands 4 clocks on (P2.ACK_LAG, was 3): a WRPIN 24 clocks after a window's flag was seen with
// 5 clocks' delay then kills the next window's flag, which rises the clock before it lands - bench57's ref runs lost
// that window on silicon ("the down-step lands a window early", open since v67: the record is one long short).
// The scope modes keep their 3 (SCP_DIR); a SINC result is on the scope bus SCP_SNC = 0 clocks after IN (was 1).
// bench57's P4 capture is now the P2's bit for bit, all six runs at 20 / 80 / 200 MHz; bench73 81 of 81 as before.
const SNC_DIR = envN('P2_SNC_DIR', 5);                // clocks from DIR's change (the instruction) to the counter seeing it
P2.prototype.sncStart = function (pin, t) {
  const sp = this.smart[pin], old = sp.snc;
  sp.snc = { c: Math.floor(t) + 1, ext: ((sp.mode >>> 1) & 31) === 0x19, A: this.inSrc(pin, 0), B: this.inSrc(pin, 1),
    mode: old ? old.mode : 0, reload: old ? old.reload : 1, cntr: old ? old.reload : 1, inta: old ? old.inta : 0, intb: old ? old.intb : 0,
    intc: old ? old.intc : 0, raw: 0, b: 0, q: [], zh: [], rh: [[Math.floor(t) + 1, this.inReset(pin) ? 1 : 0]] };
};
P2.prototype.sncCmd = function (sp, t, kind, v) { if (sp.snc) { this.sncRun(sp, t); sp.snc.q.push({ t: Math.floor(t) + 1, kind, v: v >>> 0 }); } };
P2.prototype.sncRun = function (sp, T) {
  const s = sp.snc; if (!s || s.busy) return;
  s.busy = 1; T = Math.floor(T);
  const M = 0x7FFFFFF, rev14 = r => { let o = 0; for (let i = 0; i < 14; i++) o |= ((r >>> i) & 1) << (13 - i); return o; };
  // an A input that is an ADC pin's bitstream is read from its modulator directly (levelAt would flush the
  // streamers and look the pin up again every clock: done once here)
  const qa = s.A.q, adcA = this.isAdc(qa), dacA = !adcA && (((this.smart[qa].mode >>> 0) >>> 18) & 7) === 5, offA = IM_CFG.S + (s.A.d || 0) + s.A.hop * this.padProp() + P2.SNC_A, invA = s.A.inv;
  if (adcA || dacA) this.xFlush(T);
  while (s.c <= T) {
    const c = s.c++;
    if (s.q.length) { const keep = []; for (const m of s.q) { if (m.t > c) { keep.push(m); continue; }
      if (m.kind === 'wx') { s.mode = (m.v >>> 4) & 3; s.reload = (1 << (m.v & 15)) & 0x3FFF; }
      else if (m.kind === 'wy' && s.mode) s.reload = m.v & 0x3FFF; } s.q = keep; }
    while (s.rh.length > 1 && s.rh[1][0] <= c) s.rh.shift();
    const reset = s.rh[0][1];
    if (s.ext) { const bNow = this.inLevel(s.B, c); s.b = ((s.b << 1) | bNow) & 3; }   // (B only clocks the external mode)
    const go = s.ext ? s.b === 1 : true;
    if (!go && !reset) continue;
    const a1 = adcA ? this.adcBit(qa, c - 1 - offA) ^ invA : dacA ? this.dacAdcBit(qa, c - 1 - offA) ^ invA : this.inLevel(s.A, c - 1 + (s.mode === 3 ? 0 : SNC_A));
    const done = go && !reset && s.cntr === 1;
    // (the counter's top 5 bits share Z with the raw bitstream, so in raw mode it is 9 bits: a period of 0 (WYPIN 0)
    // or over 511 counts down from 511 / reload & 511, pin_snc.sv cntr)
    s.cntr = (reset || done ? s.reload : s.cntr - 1) & (s.mode === 3 ? 0x1FF : 0x3FFF);
    const inta = (s.inta + (a1 && !s.mode ? rev14(s.reload) : a1)) & M;
    const intb = s.mode & 2 ? (s.intb + s.inta) & M : done ? s.intc : s.intb;
    const add = s.mode & 2 ? s.intb : s.inta;
    const intc = done ? add & M : (s.intc + add) & M;
    if (done) {                                     // Z is taken from the registers as they stand (the counter at 1)
      let r;
      if (!s.mode) { const sample = (s.intc - s.intb + 0x800) & M; r = (sample >>> 12) & 0x7FFF; }
      else if (s.mode === 3) r = s.raw;
      else r = s.intc >>> 0;
      s.zh.push([c + SNC_IN, r >>> 0]); if (s.zh.length > 1024) s.zh.splice(0, 512);   // (kept for streamer captures read late: scpByte)
      this.setFlag(sp, 1, c + SNC_IN);
    }
    if (s.mode === 3) s.raw = ((a1 << 31) | (s.raw >>> 1)) >>> 0;
    s.inta = inta; s.intb = intb; s.intc = intc;
    // nothing changes the result but the integrators until the next conversion ends: skip ahead when the input
    // is steady (the sums then grow by a fixed amount each clock)
    if (!s.ext && !s.q.length && !reset && s.cntr > 3 && s.mode !== 3) {
      const to = Math.min(T, c + s.cntr - 2, s.rh.length > 1 ? s.rh[1][0] - 1 : Infinity);
      if (to > c + 4) {
        const steady = !adcA && !(dacA && this.dacAdcOn(qa)) && !(this.wireOf && this.wireOf.get(qa) !== undefined && this.isAdc(this.wireOf.get(qa))) && this.inNext(s.A, c + (dacA ? 0 : SNC_A), to - 1 + (dacA ? 0 : SNC_A)) === null;
        if (steady) {
          const a = this.inLevel(s.A, c + (dacA ? 0 : SNC_A)), k = to - c, inc = a && !s.mode ? rev14(s.reload) : a;
          for (let j = 0; j < k; j++) {             // (k is under 2^14: still a plain loop, but without pin lookups)
            const ia = (s.inta + inc) & M, ib = s.mode & 2 ? (s.intb + s.inta) & M : s.intb, ad = s.mode & 2 ? s.intb : s.inta;
            s.intc = (s.intc + ad) & M; s.inta = ia; s.intb = ib;
          }
          s.cntr -= k; s.c = to + 1;
        }
      }
    }
  }
  s.busy = 0;
};
P2.prototype.sncResult = function (sp, t) {
  this.sncRun(sp, t);
  const zh = sp.snc.zh; for (let i = zh.length - 1; i >= 0; i--) if (zh[i][0] <= t) return zh[i][1] >>> 0;
  return 0;
};
// Scope smart pin %11010 (pin_scp.sv): every clock the A input feeds a 70-bit tap line; a windowed filter (X[1:0]:
// 70-tap Tukey, 47-tap Tukey, 30-tap Hann) integrates it twice into an 8-bit sample (RDPIN, updated every clock), and
// the sample crossing the trigger levels (X[7:2] arm, X[15:10] fire, in the sample's top six bits) raises IN.
const isScp = sp => !!sp.mode && ((sp.mode >>> 1) & 31) === 0x1A && ((sp.mode >>> 18) & 7) !== 5;
const SCP_TAPS = [
  [[0, 1], [2, 1], [5, 1], [13, -1], [16, -1], [18, -1], [51, -1], [53, -1], [56, -1], [64, 1], [67, 1], [69, 1]],   // 70-tap Tukey
  [[0, 1], [2, 1], [5, 1], [11, -1], [14, -1], [16, -1], [30, -1], [32, -1], [35, -1], [41, 1], [44, 1], [46, 1]],   // 47-tap Tukey
  [[0, 1], [1, 1], [3, 1], [11, -1], [13, -1], [14, -1], [15, -1], [16, -1], [18, -1], [26, 1], [28, 1], [29, 1]],   // 30-tap Hann
];
P2.prototype.scpStart = function (pin, t) {
  const sp = this.smart[pin];
  const c0 = Math.floor(t) + 1, old = sp.scp, hb = old ? old.hb : new Uint8Array(SCP_HB);
  sp.scp = { c: c0, A: this.inSrc(pin, 0), ring: new Uint8Array(128), pos: 0, inta: 0, intb: 0, armed: 0, X: sp.x & 0xFFFF, q: [], zh: [], rh: [[c0, this.inReset(pin) ? 1 : 0]], hb, hbLo: c0 };
  hb[c0 & (SCP_HB - 1)] = 0;
};
P2.prototype.scpRun = function (sp, T) {
  const s = sp.scp; if (!s || s.busy) return;
  s.busy = 1; T = Math.floor(T);
  while (s.c <= T) {
    const c = s.c++;
    if (s.q.length) { const keep = []; for (const m of s.q) { if (m.t > c) keep.push(m); else s.X = m.v & 0xFFFF; } s.q = keep; }
    while (s.rh.length > 1 && s.rh[1][0] <= c) s.rh.shift();   // (DIR as it was at clock c: see SNC_DIR)
    if (s.rh[0][1]) { s.ring.fill(0); s.inta = 0; s.intb = 0; s.armed = 0; s.hb[(c + 1) & (SCP_HB - 1)] = 0; continue; }
    s.pos = (s.pos + 1) & 127; s.ring[s.pos] = this.inLevel(s.A, c + SCP_A);
    const f = s.X & 3, taps = SCP_TAPS[f === 0 ? 0 : f === 1 ? 1 : 2];
    let delta = 0; for (const [k, w] of taps) delta += w * s.ring[(s.pos - k) & 127];
    delta = (delta << 28) >> 28;                    // (4 bits, signed)
    const ia = s.inta, scale = f & 2 ? 4 : f & 1 ? 2 : 1;
    const ib = s.intb, la = (s.X >>> 2) & 63, lb = (s.X >>> 10) & 63;
    const armedNew = ((la > lb) ? 1 : 0) ^ (((ib >>> 5) & 63) < (s.armed ? lb : la) ? 1 : 0);
    if (s.armed && !armedNew) this.setFlag(sp, 1, c + 2);
    s.armed = armedNew;
    s.inta = ((ia + delta) << 25) >> 25;            // 7 bits, signed
    s.intb = (ib + ia * scale) & 0x7FF;             // 11 bits
    s.hb[(c + 1) & (SCP_HB - 1)] = (s.intb >>> 3) & 255;
    if (c >= T - 64) { s.zh.push([c + 1, (s.intb >>> 3) & 255, s.armed]); if (s.zh.length > 96) s.zh.splice(0, 32); }
  }
  s.busy = 0;
};
P2.prototype.scpResult = function (sp, t) {
  this.scpRun(sp, t);
  let r = [0, 0, 0]; for (const e of sp.scp.zh) if (e[0] <= t) r = e;
  return r;
};
// ── the hub's scope bus (hub.sv scp_sigx, per cog): SETSCP picks a group of four pins (D[5:2]) and turns it on (D[6]);
// the bus is then each pin's result byte, pin +0 in [7:0] - a scope pin's sample (every clock), a SINC pin's last
// conversion (held between them), any other pin its RDPIN result's low byte. GETSCP reads it, and the streamer's
// scope / ADC modes (m_wfbyte_1a .. m_wflong_4a, cog_xfr.sv scp_sig) write it to hub. Fitted to silicon (bench73:
// scope and SINC pins on logic inputs, every byte of 81 lines, GETSCP two clocks apart from two phases and the
// streamer at 1, ~6 and 16 clocks a sample):
// SCP_A: a scope pin sees its logic A input a clock later than v83 had it (inLevel(A, c - 1), was c);
// SNC_A: a SINC2 / SINC3 pin's logic A input is taken 2 clocks sooner (inLevel(A, c + 1), was c - 1) - but not the
// raw-bitstream mode's (%11: bench57's digital edges hold it at c - 1; the RTL feeds both a[1], so the 2 clocks are
// the simulator's own SINC timing, not understood: an open item; SNC_DIR at 5 instead fit bench73 but broke bench55-57);
// SCP_SNC: a SINC result reaches the bus a clock after RDPIN's SNC_IN; SCP_GET / SCP_XFR: GETSCP and a capture
// sample (s.at(k), the clock the pins are taken) read the bus as at their own clock - the same register (hub.sv);
// SCP_SEL: a SETSCP takes effect 3 clocks after the instruction (a GETSCP right after it still reads the old group).
const SCP_A = envN('P2_SCP_A', -1), SNC_A = envN('P2_SNC_A', 0), SCP_SNC = envN('P2_SCP_SNC', 0);   // (SNC_A 2 and SCP_SNC 1 until v118: see SNC_DIR)
const SCP_GET = envN('P2_SCP_GET', 0), SCP_XFR = envN('P2_SCP_XFR', 0), SCP_SEL = envN('P2_SCP_SEL', 3);
const SCP_HB = 1 << 16;                               // (a scope pin's per-clock sample history, for captures read late)
// a pin's result byte on the bus at clock t
P2.prototype.scpByte = function (pin, t) {
  const sp = this.smart[pin];
  if (sp.scp) {
    const s = sp.scp; this.scpRun(sp, t);
    if (t < s.hbLo) return 0;
    if (t <= s.c && t > s.c - SCP_HB) return s.hb[t & (SCP_HB - 1)];
    return this.scpResult(sp, t)[1];
  }
  if (sp.snc) return this.sncResult(sp, t - SCP_SNC) & 255;
  return sp.z & 255;
};
// the cog's scope bus at clock t (32 bits; 0 before any SETSCP)
P2.prototype.scpSig = function (c, t) {
  const h = c.scpHist; let e = h[0];
  for (let i = h.length - 1; i >= 0; i--) if (h[i][0] <= t) { e = h[i]; break; }
  const sel = e[1]; if (!(sel & 16)) return e[2] >>> 0;
  const b = (sel & 15) << 2;
  return (this.scpByte(b, t) | this.scpByte(b + 1, t) << 8 | this.scpByte(b + 2, t) << 16 | this.scpByte(b + 3, t) << 24) >>> 0;
};
// ── sync serial %11100 (transmit) / %11101 (receive): a clock-by-clock port of pin_ser.sv's sync half. B is the
// clock (a rising edge clocks a bit), A the data in (receive); X[4:0] = bits - 1, X[5] = transmit: allow loading
// during the first bit / receive: sample the data at the clock edge (else the clock before); Y = data to send.
// Stepped lazily from one B edge (or command) to the next. Pipeline offsets as for USB (USB_CFG: CMD, IN, RQ).
const isSyncSer = sp => !!sp.mode && (((sp.mode >>> 1) & 31) === 0x1C || ((sp.mode >>> 1) & 31) === 0x1D) && ((sp.mode >>> 18) & 7) !== 5;
P2.prototype.ssStart = function (pin, t) {
  const sp = this.smart[pin], old = sp.ss || sp.ssKeep;   // the shifter and the Y buffer are registers WRPIN does not clear (silicon, bench15)
  sp.ss = { rx: ((sp.mode >>> 1) & 31) === 0x1D, A: this.inSrc(pin, 0), B: this.inSrc(pin, 1), c: Math.floor(t) + 1,
    pos: 4, full: 0, multi: (sp.x >>> 5) & 1, len: sp.x & 31, zq: old ? old.zq : 0, yq: old ? old.yq : (sp.y >>> 0), a: 0, b: 0, dd: 0, q: [], out: 0, oh: [[-Infinity, 0]], rh: [[-Infinity, this.inReset(pin) ? 1 : 0]] };
};
P2.prototype.ssCmd = function (pin, t, kind, v) { const s = this.smart[pin].ss; if (s) s.q.push({ t: t + USB_CFG.CMD, kind, v: v >>> 0 }); };
P2.prototype.ssRun = function (sp, T) {
  const s = sp.ss; if (!s) return;
  T = Math.floor(T);
  let guard = 0;
  while (s.c <= T && guard++ < 1e7) {
    // nothing to do until a command lands or B changes: skip there (keeping the A/B registers current)
    const nextCmd = s.q.length ? Math.min(...s.q.map(m => m.t)) : Infinity;
    const nb = this.inNext(s.B, s.c, Math.min(T, nextCmd - 1));
    const nr = s.rh.length > 1 ? s.rh[1][0] - 1 : Infinity;
    const quietTo = Math.min(T, nextCmd - 1, nr, nb === null ? T : nb - 1) - 2;
    if (s.steady && quietTo > s.c && !(s.b & 1) === !(s.b & 2) && (s.b & 1) === this.inLevel(s.B, s.c)) {
      if (s.rx) { const aF = this.inLevel(s.A, quietTo - 1), aF2 = this.inLevel(s.A, quietTo); s.a = (aF << 1) | aF2; } s.c = quietTo + 1; continue;
    }
    this.ssClock(sp, s, s.c);
    s.c++;
  }
};
P2.prototype.ssClock = function (sp, s, c) {
  let wx = 0, wy = 0, wd = 0, ack = 0;
  if (s.q.length) { const keep = []; for (const m of s.q) { if (m.t > c) { keep.push(m); continue; } if (m.kind === 'wx') { wx = 1; wd = m.v; } else if (m.kind === 'wy') { wy = 1; wd = m.v; } } s.q = keep; }
  while (s.rh.length > 1 && s.rh[1][0] <= c) s.rh.shift();
  const reset = s.rh[0][1], tx = !s.rx;
  const a1 = (s.a >>> 1) & 1, a0 = s.a & 1, b1 = (s.b >>> 1) & 1, b0 = s.b & 1;
  const idle = reset || (tx && s.pos === 0);
  const clk = !idle && !b1 && b0;
  const last = s.pos === s.len + 4;
  const done = clk && last;
  const shift = clk && (s.rx || s.pos >= 4) && !(tx && last);
  const load = tx && ((idle || done) || (s.multi && s.full && s.pos === 4));
  const fullNew = reset ? 0 : wy ? 1 : s.full && !load ? 1 : 0;
  const posNew = idle || done ? 4 : s.pos + (clk ? 1 : 0);
  const zd = load ? s.yq : ((((s.multi ? a0 : a1) & 1) << 31) | (s.zq >>> 1)) >>> 0;
  const out = reset ? 0 : load ? s.yq & 1 : shift ? (s.zq >>> 1) & 1 : s.zq & 1;
  const signal = tx ? (!reset && !fullNew && s.full) : done;
  const update = s.rx ? (!reset && s.dd) : done;
  if (out !== s.out) { s.out = out; s.oh.push([c + 1, out]); if (s.oh.length > 4096) s.oh.splice(1, 2048); }
  if (signal) this.setFlag(sp, 1, c + 1 + USB_CFG.IN);
  if (reset) this.setFlag(sp, 0, c + 1 + USB_CFG.IN);
  if (update) { sp.z = s.zq >>> 0; sp.zc = s.zq >>> 31; (s.zh || (s.zh = [])).push([c + 1, sp.z, sp.zc]); if (s.zh.length > 64) s.zh.shift(); }
  s.steady = !wx && !wy && !clk && !signal && !update && !s.dd && (reset || !load) && fullNew === s.full && posNew === s.pos && (!(load || shift) || zd === s.zq);
  s.full = fullNew; s.pos = posNew; if (load || shift) s.zq = zd; s.dd = done ? 1 : 0;
  if (wy) s.yq = wd;
  if (wx) { s.multi = (wd >>> 5) & 1; s.len = wd & 31; }
  if (s.rx) s.a = ((s.a << 1) | this.inLevel(s.A, c)) & 3;   // (a transmitter never uses A)
  s.b = ((s.b << 1) | this.inLevel(s.B, c)) & 3;
};
// the level a sync-transmit pin drives at clock t
P2.prototype.ssLevel = function (sp, t) {
  this.ssRun(sp, t - 1);
  const h = sp.ss.oh; for (let i = h.length - 1; i >= 0; i--) if (h[i][0] <= t) return h[i][1];
  return 0;
};
// RDPIN/RQPIN: the last word received (the result register as it stood RQ clocks after the instruction)
P2.prototype.ssResult = function (sp, t) {
  this.ssRun(sp, t + USB_CFG.RQ);
  const h = sp.ss.zh || []; let r = [0, 0, 0];
  for (const e of h) if (e[0] <= t + USB_CFG.RQ) r = e;
  return { v: r[1] >>> 0, c: r[2] };
};
// ── USB smart-pin pair %11011 (even pin = DM, odd pin = DP): a clock-by-clock port of the silicon's own logic,
// pin_usb.sv and the parts of pin.sv around it (P2 Verilog source from Chip Gracey, Nov 2026). The even pin
// holds all of it: X[15:0] = host / full-speed / 14-bit NCO add, Y = the transmit FIFO byte, the result is
// {received byte, status}. The pair is stepped lazily, all pairs together (they can see each other through
// jumpers), whenever something reads a pin, a flag or the result, or writes to them. Clock offsets from the cog
// to the pin logic (USB_CFG) are pipeline stages outside the pin; the pad delays are the ones measured in bench6.
// CMD: WRPIN/WXPIN/WYPIN/AKPIN/RDPIN reach the pin this many clocks after the instruction (cog and hub
//      registers); DIR: a DIR change reaches the pin's reset; RD: a read at clock u sees the pin logic's input
//      from clock u-RD (pin_in, then the hub's pin_inx register); IN: the pin's IN register shows to TESTP this many clocks later; RQ: RQPIN/RDPIN latch the
//      result register this many clocks after the instruction.
const USB_CFG = (typeof globalThis !== 'undefined' && globalThis.USB_CFG) || { CMD: 2, DIR: 4, RD: 2, IN: 1, RQ: 0 };
const isUsbMode = sp => !!sp.mode && ((sp.mode >>> 1) & 31) === 0x1B && ((sp.mode >>> 18) & 7) !== 5;
// pad drive strength of a low-level pattern code (P[5:3] when driving high, P[2:0] when low): fast, 1.5k, 15k,
// 150k, 1 mA, 100 uA, 10 uA, float
const PAD_STR = [7, 5, 3, 2, 4, 3, 2, 0];
P2.prototype.usbPair = function (pin) { const u = this.smart[pin & ~1].usb; return u || null; };
P2.prototype.usbSetup = function (pin, t) {
  const e = pin & ~1, spE = this.smart[e];
  if (!isUsbMode(spE)) { if (spE.usb && !isUsbMode(this.smart[e | 1])) { this.usbRun(t + USB_CFG.CMD); spE.z = padAt(spE.usb.czrH, t + USB_CFG.CMD)[1] >>> 0; spE.usbNco = (spE.mode >>> 1) & 31 ? undefined : spE.usb.nco; spE.usbPad = spE.usb.pad; for (const h of Object.values(spE.usbPad)) { const l = h[h.length - 1]; if (l[2]) h.push([t + USB_CFG.CMD, l[1], 0]); } if (this.uk && this.uk.e === e) this.ukLine(spE.usbPad, t + USB_CFG.CMD); this.usbPairs.delete(e); spE.usb = null; } return; }
  if (spE.usb) { this.usbRun(t + USB_CFG.CMD); this.usbCmd(e, t, 'ack', 0, pin); return; }
  const dirE = !this.inReset(e), dirO = !this.inReset(e | 1), x = spE.x >>> 0;
  spE.usb = {
    e, c: Math.max(0, t + USB_CFG.CMD), q: [],
    dirE, dirO, nco: spE.usbNco || 0,   // X[31:16], the NCO: kept while the pin is off, rewritten by any other smart mode host: (x >>> 15) & 1, fspd: (x >>> 14) & 1, add: x & 0x3FFF,
    tmod: 0, tone: 0, tdat: 0, tout: 0, tbuf: (spE.y >>> 0) & 0xFF,
    rmod: 0, rone: 0, rdat: 0x7F, rpre: 0, rbuf: 0, rsta: 0,
    rphs: 0, rmsb: 0, updt: 0, rclk: 0, tful: 0, tclk: 0, a: 0, b: 0,
    // the result register (pin_czr in pin.sv) loads only after a receiver clock with the mode on, so it keeps what
    // the pin last reported (the pair's earlier status, or another mode's result) until then (bench41)
    inE: 0, inO: 0, czr: spE.z >>> 0, czrC: (spE.z >>> 6) & 1, czrH: [[-1, spE.z >>> 0, (spE.z >>> 6) & 1]],
    pad: spE.usbPad || { [e]: [[-1, 0, 0]], [e | 1]: [[-1, 0, 0]] },   // (kept from an earlier USB spell: the lines keep their charge)
  };
  (this.usbPairs || (this.usbPairs = new Set())).add(e);
  this.setFlag(spE, 0, t); this.setFlag(this.smart[e | 1], 0, t);
};
// a command for the pin, landing USB_CFG.CMD clocks after the instruction at t (kind: wx, wy, ack, dir)
P2.prototype.usbCmd = function (pin, t, kind, d, which = pin) {
  const u = this.usbPair(pin); if (!u) return;
  const cyc = t + (kind === 'dir' ? USB_CFG.DIR : USB_CFG.CMD);
  u.q.push({ cyc: Math.max(cyc, u.c), kind, d: d >>> 0, pin: which });
};
P2.prototype.usbIn = function (pin) { const u = this.usbPair(pin); return !!u && this.usbPairs && this.usbPairs.has(u.e); };
// a pin's pad output (level, strength) at clock c
const padAt = (h, c) => { for (let i = h.length - 1; i >= 0; i--) if (h[i][0] <= c) return h[i]; return h[0]; };
// the level on pin's line as the pin logic sees it at clock c (after the two input synchronizer registers,
// piz/piy in CORE.sv): the strongest driver among its own pad and a pad wired to it (setWires), each through
// the pad delays; a line nothing drives reads the outside level. (A pad shows at clock c what the pin logic
// registered at c-1: pad_po and pad_m in pin.sv.)
// A line pulled by a resistor (or a current source) rather than driven takes a while to swing: ~0.7·R·C, with C
// the pin + jumper capacitance. With the P2 Edge's floating pins reading high, bench4 found the error bit set at
// every enable, on both sides and at both speeds: the line left to a 15k pull-down must still read high a full
// low-speed bit (~670 ns) later, so C is at least ~65 pF. 100 pF is used (an estimate, not a measurement).
const PAD_C_PF = 100, PAD_RC_NS = { 5: 0.7 * 1.5, 4: 0.7 * 3.3, 3: 0.7 * 15, 2: 0.7 * 150 };
P2.prototype.usbNetRaw = function (pin, pc) {
  let best = 0, lv = (this.ext[pin >> 5] >>> (pin & 31)) & 1, since = -Infinity;
  const own = this.usbPair(pin);
  if (own && own.pad[pin]) { const [t, v, s] = padAt(own.pad[pin], pc); if (s > best) { best = s; lv = v; since = t; } }
  else { const v = this.drivenLevel(pin, pc + 2 + this.padProp() + USB_CFG.RD); if (v !== null) { best = 7; lv = v; } }
  const y = this.wireOf && this.wireOf.get(pin);
  if (y !== undefined) {
    const wx = this.wireExtra(), uy = this.usbPair(y);
    if (uy && uy.pad[y]) { const [t, v, s] = padAt(uy.pad[y], pc - wx); if (s > best) { best = s; lv = v; since = t + wx; } }
    else { const v = this.drivenLevel(y, pc + 2 + this.padProp() + USB_CFG.RD - wx); if (v !== null && 7 > best) { best = 7; lv = v; since = -Infinity; } }
  }
  // (v258-pre3) a USB keyboard plugged into this pair: its pull-up, or its driver while it sends
  const uk = this.uk; if (uk && (pin & ~1) === uk.e) { const [t, v, s] = padAt(uk.pad[pin], pc); if (s > best) { best = s; lv = v; since = t; } }
  return { lv, s: best, since };
};
// the level on pin's line as the pin logic sees it at clock c (after the two input synchronizer registers,
// piz/piy in CORE.sv), through the pad delays: the strongest driver among its own pad and a pad wired to it
// (setWires); a line nothing drives reads the outside level. (A pad shows at clock c what the pin logic
// registered at c-1: pad_po and pad_m in pin.sv.)
P2.prototype.usbNet = function (pin, c, depth = 0) {
  const pc = c - 2 - this.padProp(), r = this.usbNetRaw(pin, pc);
  // nothing drives it: the line holds the level it was left at (its capacitance; bench4 on silicon: a pair
  // re-enabled after being left at J saw no SE1), else the outside level
  if (!r.s && depth < 4) {
    let tf = -Infinity;
    const own = this.usbPair(pin), y = this.wireOf && this.wireOf.get(pin), uy = y !== undefined ? this.usbPair(y) : null;
    for (const [h, off] of [[own && own.pad[pin], 0], [uy && uy.pad[y], this.wireExtra()]]) if (h) { const e = padAt(h, pc - off); if (e[0] >= 0) tf = Math.max(tf, e[0] + off); }
    if (tf > -Infinity) return this.usbNet(pin, tf - 1 + 2 + this.padProp(), depth + 1);
  }
  const ns = this.ideal ? 0 : PAD_RC_NS[r.s];
  if (ns && depth < 4 && r.since > -Infinity) {
    const d = Math.ceil(ns * PAD_C_PF * 1e-3 * 1e-9 * this.freq * 1e3);
    if (pc - r.since < d) { const before = this.usbNet(pin, r.since - 1 + 2 + this.padProp(), depth + 1); if (before !== r.lv) return before; }
  }
  return r.lv;
};
// does reading this pin's level involve a USB pad?
P2.prototype.usbTouches = function (pin) {
  if (!this.usbPairs || !this.usbPairs.size) return false;
  if (this.usbIn(pin)) return true;
  const y = this.wireOf && this.wireOf.get(pin);
  return y !== undefined && this.usbIn(y);
};
// step every USB pair up to (not including) clock T
P2.prototype.usbRun = function (T) {
  if (!this.usbPairs || !this.usbPairs.size) return;
  const pairs = [...this.usbPairs].map(e => this.smart[e].usb).filter(Boolean);
  let c = Infinity; for (const u of pairs) c = Math.min(c, u.c);
  for (; c < T; c++) for (const u of pairs) if (u.c === c) this.usbClock(u, c);
};
P2.prototype.usbClock = function (u, c) {
  const e = u.e, o = e | 1, spE = this.smart[e], spO = this.smart[o];
  // commands landing this clock
  let wx = 0, wy = 0, ackE = 0, ackO = 0, wd = 0;
  if (u.q.length) {
    const keep = [];
    for (const m of u.q) {
      if (m.cyc > c) { keep.push(m); continue; }
      if (m.kind === 'dir') { if (m.pin === e) u.dirE = !!m.d; else u.dirO = !!m.d; continue; }
      if (m.kind === 'wx' && m.pin === e) { wx = 1; wd = m.d; }
      if (m.kind === 'wy' && m.pin === e) { wy = 1; wd = m.d; }
      if (m.pin === e) ackE = 1; else ackO = 1;
    }
    u.q = keep;
  }
  const reset = !u.dirE, resetO = !u.dirO;
  const aF = this.usbNet(e, c), bF = this.usbNet(o, c);
  const { nco, host, fspd, tmod, tone, tdat, tout, tbuf, rmod, rone, rdat, rpre, rbuf, rsta, rphs, rmsb, rclk, tful, tclk, a, b } = u;
  // clocks
  const nco_new = (nco + u.add) & 0xFFFF;
  const tclk_new = (nco >>> 15) & 1 && !((nco_new >>> 15) & 1) ? 1 : 0;
  const resync = ((a ^ (a >>> 1)) & 1) || ((b ^ (b >>> 1)) & 1);
  const rphs_new = resync ? nco >>> 13 : rphs;
  const rmsb_new = (((nco >>> 13) - rphs_new) & 4) ? 1 : 0;
  const rclk_new = !rmsb && rmsb_new ? 1 : 0;
  // transmitter
  const tstu = tone === 6;
  const tful_new = reset ? 0 : wy ? 1 : tful && !(tclk && (tmod <= 3 || (!tstu && tmod === 15))) ? 1 : 0;
  const tmod_new = reset ? 0
    : tmod <= 3 ? (!tful ? tmod : tbuf & 0x80 ? 8 : tbuf & 4 ? 5 : tbuf & 3)
    : tmod <= 7 ? (tmod + 1) & 7
    : tstu ? tmod : tmod !== 15 ? tmod + 1 : tful ? 8 : 5;
  const tbit = tstu ? 0 : tmod_new === 8 ? tbuf & 1 : tdat & 1;
  const tone_new = !tbit ? 0 : (tone + 1) & 7;
  const tdat_new = tmod_new === 8 ? (tbuf >>> 1) & 0x7F : tstu ? tdat : (tdat & 0x40) | (tdat >>> 1);
  const tout_new = tmod_new <= 3 ? tmod_new & 3
    : tmod_new <= 7 ? (((tmod_new & 3) === 3 ? 2 : 0) | 1)
    : 2 | (((tmod <= 3 || (tout & 1)) ? 1 : 0) ^ (tbit ? 0 : 1));
  const outp = reset ? 0xFF
    : tout === 0 ? (host ? 0b00000010 : ((fspd ? 2 : 1) << 6) | 0b001111)
    : tout === 1 ? 0 : tout === 2 ? (fspd ? 1 : 2) << 6 : (fspd ? 2 : 1) << 6;
  // receiver
  const rpre_new = resync ? (((b >>> 1) & 1) << 1) | ((a >>> 1) & 1) : ((b & 1) << 1) | (a & 1);
  const J = fspd ? 2 : 1, K = fspd ? 1 : 2;
  const se0 = rpre_new === 0, se1 = rpre_new === 3, j_in = rpre_new === J, k_in = rpre_new === K, jk_in = rpre_new === 1 || rpre_new === 2;
  const k_pre = rpre === K, jk_pre = rpre === 1 || rpre === 2;
  const rone_new = reset || rpre_new !== rpre ? 0 : rone + (rone !== 7 ? 1 : 0);
  const bit_in = !reset && jk_in && jk_pre ? ((rpre_new ^ rpre ^ 1) & 1) : 1;
  const rstu = rmod >= 8 && rone === 6 && jk_in;
  const rbyt = rmod === 15 && jk_in && !rstu;
  const rerr = (rmod === 3 && !j_in) || (rstu && bit_in) || se1;
  const eop_in = rmod >= 8 && se0;
  const sop_in = rmod === 0 && k_in && k_pre && rdat === 0;
  const jk7_in = rone_new === 7 && (j_in || k_in);
  const rmod_new = reset ? 0
    : rmod === 0 ? (sop_in ? 8 : 0)
    : rmod <= 3 ? (j_in ? 0 : (rmod + 1) & 3)
    : rstu ? (!bit_in ? rmod : 0)
    : jk_in ? 8 | ((rmod + 1) & 15)
    : se0 ? 1 : 0;
  const rdat_new = reset ? 0x7F : rstu ? rdat : (bit_in << 6) | (rdat >>> 1);
  const rbuf_new = reset ? 0 : rbyt ? (bit_in << 7) | rdat : rbuf;
  const rsta_new =
    ((reset || sop_in ? 0 : ((rsta >>> 7) & 1) ^ (rbyt ? 1 : 0)) << 7) |
    ((reset || sop_in ? 0 : ((rsta >>> 6) & 1) | (rerr ? 1 : 0)) << 6) |
    ((reset || sop_in || jk7_in ? 0 : ((rsta >>> 5) & 1) | (eop_in ? 1 : 0)) << 5) |
    ((reset || eop_in || jk7_in ? 0 : ((rsta >>> 4) & 1) | (sop_in ? 1 : 0)) << 4) |
    ((!reset && rone_new === 7 ? 1 : 0) << 3) | ((!reset && se0 ? 1 : 0) << 2) | ((!reset && k_in ? 1 : 0) << 1) | (!reset && j_in ? 1 : 0);
  const signal = !reset && rclk && rsta_new !== rsta;
  const sigO = !reset && !tful_new && tful;
  // registers for clock c+1
  if (u.updt) { const v = ((rbuf << 8) | rsta) >>> 0, cb = (rsta >>> 6) & 1; if (v !== u.czr || cb !== u.czrC) { u.czr = v; u.czrC = cb; u.czrH.push([c + 1, v, cb]); if (u.czrH.length > 256) u.czrH.splice(0, 128); } }
  if (reset || signal || ackE) { const v = !reset && signal ? 1 : 0; if (v !== u.inE) { u.inE = v; this.setFlag(spE, v, c + 1 + USB_CFG.IN); } }
  if (resetO || sigO || ackO) { const v = !resetO && sigO ? 1 : 0; if (v !== u.inO) { u.inO = v; this.setFlag(spO, v, c + 1 + USB_CFG.IN); } }
  if (reset || tclk) { u.tmod = tmod_new; u.tone = tone_new; u.tdat = tdat_new; u.tout = tout_new; }
  if (wy) u.tbuf = wd & 0xFF;
  if (reset || rclk) { u.rmod = rmod_new; u.rone = rone_new; u.rdat = rdat_new; u.rpre = rpre_new; u.rbuf = rbuf_new; u.rsta = rsta_new; }
  u.nco = nco_new;
  if (wx) { u.host = (wd >>> 15) & 1; u.fspd = (wd >>> 14) & 1; u.add = wd & 0x3FFF; }
  u.rphs = rphs_new; u.rmsb = rmsb_new; u.updt = rclk; u.rclk = rclk_new; u.tful = tful_new; u.tclk = tclk_new;
  u.a = ((a << 1) | aF) & 3; u.b = ((b << 1) | bF) & 3;
  // pads for clock c+1: the even pin drives outp[6], the odd pin outp[7], both with the outp[5:0] pattern; output
  // enabled by each pin's TT bit (M[6])
  const pat = outp & 63; let chg = 0;
  for (const [p, sp, bit] of [[e, spE, 6], [o, spO, 7]]) {
    const on = isUsbMode(sp) && ((sp.mode >>> 6) & 1), v = (outp >>> bit) & 1, s = on ? PAD_STR[v ? (pat >>> 3) & 7 : pat & 7] : 0;
    const h = u.pad[p], last = h[h.length - 1];
    if (last[1] !== v || last[2] !== s) { h.push([c + 1, v, s]); if (h.length > 4096) h.splice(0, 2048); chg = 1; }
  }
  if (chg && this.uk && this.uk.e === e) this.ukLine(u.pad, c + 1);      // (a USB keyboard on the pair follows the host's pads)
  u.c = c + 1;
};
// RQPIN/RDPIN on the even pin: {received byte, status}, C = the error bit (status bit 6)
P2.prototype.usbResult = function (pin, t) {
  const u = this.usbPair(pin);
  if (!u || (pin & 1)) return { v: 0, c: 0 };
  const at = t + USB_CFG.RQ;
  this.usbRun(at + 1);
  const r = padAt(u.czrH, at);
  return { v: r[1], c: r[2] };
};

// ── A USB keyboard plugged into a pin pair (v258-pre3; RossH: Catalina's VGA HMI reads a USB keyboard) ────────────
// A LOW-SPEED HID keyboard on a USB pair's lines (even pin D-, odd pin D+): its 1.5 k pull-up on D-, and its own
// driver while it sends. It is a third driver on the pair's lines beside the pair's own pads and a pad wired to them
// (usbNetRaw), with a pad history of the same shape ([clock, level, strength]). It follows the HOST'S PADS as they
// change (ukLine, called where usbClock writes them), so it costs nothing while the bus is quiet:
//   SE0 for 2.5 us or more = a bus reset; a J -> K edge from idle = a packet (NRZI, bit stuffing, the 1.5 Mbit/s bit
//   cell from the system clock's frequency - the keyboard's own clock is taken as exact); the packet's SE0 ends it, and
//   the answer starts UK_TURN bit times after that SE0's end (USB 2.0 7.1.18: two to 6.5 bit times for a low-speed device).
// What it is: one configuration, one interface (HID, boot keyboard), endpoint 0 (8 bytes) and an interrupt IN
// endpoint 1 (8 bytes, 10 ms): the 8-byte report { modifiers, 0, six keys } in both protocols, the report descriptor
// of the HID specification's appendix B.1, an output report of one byte for the LEDs (Num, Caps, Scroll, Compose, Kana).
// Its idle rate starts at 500 ms (HID 1.11, 7.2.4) - a host that wants reports only on a change sends SET_IDLE 0.
const UK_BAUD = 1.5e6, UK_TURN = 3, UK_RESET_S = 2.5e-6;
const UK_PID = { OUT: 0xE1, IN: 0x69, SOF: 0xA5, SETUP: 0x2D, DATA0: 0xC3, DATA1: 0x4B, ACK: 0xD2, NAK: 0x5A, STALL: 0x1E, PRE: 0x3C };
const UK_PIDN = Object.fromEntries(Object.entries(UK_PID).map(([k, v]) => [v, k]));
const ukCrc5 = v => { let c = 0x1F; for (let i = 0; i < 11; i++) { const b = ((v >>> i) ^ c) & 1; c >>>= 1; if (b) c ^= 0x14; } return ~c & 0x1F; };
const ukCrc16 = (b, a, z) => { let c = 0xFFFF; for (let k = a; k < z; k++) { c ^= b[k]; for (let i = 0; i < 8; i++) c = c & 1 ? (c >>> 1) ^ 0xA001 : c >>> 1; } return ~c & 0xFFFF; };
const UK_REPORT_DESC = [0x05, 0x01, 0x09, 0x06, 0xA1, 0x01, 0x05, 0x07, 0x19, 0xE0, 0x29, 0xE7, 0x15, 0x00, 0x25, 0x01, 0x75, 0x01, 0x95, 0x08, 0x81, 0x02,
  0x95, 0x01, 0x75, 0x08, 0x81, 0x01, 0x95, 0x05, 0x75, 0x01, 0x05, 0x08, 0x19, 0x01, 0x29, 0x05, 0x91, 0x02, 0x95, 0x01, 0x75, 0x03, 0x91, 0x01,
  0x95, 0x06, 0x75, 0x08, 0x15, 0x00, 0x25, 0x65, 0x05, 0x07, 0x19, 0x00, 0x29, 0x65, 0x81, 0x00, 0xC0];
const UK_HID_DESC = [9, 0x21, 0x11, 0x01, 0, 1, 0x22, UK_REPORT_DESC.length, 0];
// (the vendor / product numbers are pid.codes' test pair, 1209:0001 - no maker's own)
const UK_DEV_DESC = [18, 1, 0x10, 0x01, 0, 0, 0, 8, 0x09, 0x12, 0x01, 0x00, 0x00, 0x01, 1, 2, 0, 1];
const UK_CFG_DESC = [9, 2, 34, 0, 1, 1, 0, 0xA0, 50, 9, 4, 0, 0, 1, 3, 1, 1, 0, ...UK_HID_DESC, 7, 5, 0x81, 3, 8, 0, 10];
const ukStr = s => [2 + 2 * s.length, 3, ...[...s].flatMap(ch => [ch.charCodeAt(0) & 255, ch.charCodeAt(0) >>> 8])];
const UK_STRINGS = [[4, 3, 0x09, 0x04], ukStr('Propeller Bench'), ukStr('Virtual USB Keyboard')];
// US layout: a character -> [usage, shift]
const UK_ASCII = (() => {
  const m = {}; const put = (ch, u, sh) => { m[ch] = [u, sh ? 1 : 0]; };
  for (let i = 0; i < 26; i++) { put(String.fromCharCode(97 + i), 4 + i, 0); put(String.fromCharCode(65 + i), 4 + i, 1); }
  '1234567890'.split('').forEach((ch, i) => put(ch, 0x1E + i, 0)); '!@#$%^&*()'.split('').forEach((ch, i) => put(ch, 0x1E + i, 1));
  put('\r', 0x28); put('\n', 0x28); put('\x1b', 0x29); put('\b', 0x2A); put('\t', 0x2B); put(' ', 0x2C);
  '-=[]\\'.split('').forEach((ch, i) => put(ch, 0x2D + i, 0)); '_+{}|'.split('').forEach((ch, i) => put(ch, 0x2D + i, 1));
  ";'`,./".split('').forEach((ch, i) => put(ch, 0x33 + i, 0)); ':"~<>?'.split('').forEach((ch, i) => put(ch, 0x33 + i, 1));
  return m;
})();
P2.UK = { PID: UK_PID, ASCII: UK_ASCII, REPORT_DESC: UK_REPORT_DESC, crc5: ukCrc5, crc16: ukCrc16 };
// pin: either pin of the pair (the even one is D-), or null / -1 to take the keyboard away
P2.prototype.setUsbKbd = function (pin) {
  if (pin === null || pin === undefined || pin < 0 || pin > 63) { this.uk = null; return; }
  const e = pin & ~1;
  this.uk = { e, on: true, pad: { [e]: [[-1, 1, 5]], [e | 1]: [[-1, 0, 0]] },
    ln: 1, lnT: -Infinity, rx: null, got: null, txUntil: -Infinity,
    addr: 0, cfg: 0, proto: 1, idle: 125, leds: 0, tok: null, sent: null, ctl: null,
    tog: 0, lastT: -Infinity, q: [], mods: 0, keys: [], cur: [0, 0, 0, 0, 0, 0, 0, 0],
    resets: 0, setups: 0, reports: 0, naks: 0, polls: 0, eops: 0, later: '', log: [], warns: [], wcount: {} };
};
// plugged / unplugged at clock t (the pull-up comes and goes; a keyboard plugged in again has forgotten its address)
P2.prototype.ukPlug = function (on, t = Math.floor(this.now)) {
  const d = this.uk; if (!d || d.on === !!on) return;
  d.on = !!on; this.ukBusReset(d, t, true);
  for (const p of [d.e, d.e | 1]) { const h = d.pad[p]; while (h.length > 1 && h[h.length - 1][0] >= t) h.pop(); }
  d.pad[d.e].push([t, on ? 1 : 0, on ? 5 : 0]); d.pad[d.e | 1].push([t, 0, 0]); d.txUntil = -Infinity; d.rx = null; d.got = null;
};
P2.prototype.ukNote = function (d, t, kind, text) {
  d.wcount[kind] = (d.wcount[kind] || 0) + 1;
  if (d.wcount[kind] <= 20) { d.warns.push({ t, kind, text }); if (d.warns.length > 100) d.warns.splice(0, 50); }
};
P2.prototype.ukLog = function (d, t, text) { d.log.push({ t, text }); if (d.log.length > 400) d.log.splice(0, 200); };
P2.prototype.ukBusReset = function (d, t, quiet) {
  d.addr = 0; d.cfg = 0; d.proto = 1; d.idle = 125; d.tok = null; d.sent = null; d.ctl = null; d.tog = 0; d.lastT = -Infinity;
  d.q = d.mods || d.keys.length ? [d.cur.slice()] : [];
  if (!quiet) { d.resets++; this.ukLog(d, t, 'bus reset'); }
};
// a key by its HID usage (4 = A ... $E0-$E7 the modifiers), down or up: the next report says so
P2.prototype.ukKey = function (usage, down) {
  const d = this.uk; if (!d) return false;
  usage &= 0xFF;
  if (usage >= 0xE0 && usage <= 0xE7) { const b = 1 << (usage - 0xE0); d.mods = down ? d.mods | b : d.mods & ~b; }
  else if (usage >= 4) { const i = d.keys.indexOf(usage); if (down && i < 0) d.keys.push(usage); else if (!down && i >= 0) d.keys.splice(i, 1); else return false; }
  else return false;
  // (more than six keys held: every key slot says ErrorRollOver, as the boot keyboard does - HID 1.11 appendix C)
  const k = d.keys.length > 6 ? [1, 1, 1, 1, 1, 1] : d.keys.concat([0, 0, 0, 0, 0, 0]).slice(0, 6);
  d.cur = [d.mods, 0, ...k];
  if (d.q.length >= 64) d.q.splice(1, 1);
  d.q.push(d.cur.slice());
  return true;
};
// typed text (US layout): each character a press and a release, Shift held where it needs it
P2.prototype.ukType = function (text) {
  const d = this.uk; if (!d) return 0; let n = 0;
  for (const ch of String(text)) {
    const m = UK_ASCII[ch]; if (!m) continue;
    if (m[1]) this.ukKey(0xE1, true); this.ukKey(m[0], true); this.ukKey(m[0], false); if (m[1]) this.ukKey(0xE1, false); n++;
  }
  return n;
};
// the host's pads changed at clock t (pads: { pin: [[clock, level, strength], ...] })
P2.prototype.ukLine = function (pads, t) {
  const d = this.uk; if (!d || !d.on) return;
  const hE = pads[d.e], hO = pads[d.e | 1], a = hE[hE.length - 1], b = hO[hO.length - 1];
  // the host drives both lines or neither (its idle is two 15 k pull-downs: the keyboard's pull-up wins, J)
  const st = a[2] >= 7 && b[2] >= 7 ? a[1] | (b[1] << 1) : 1;
  if (st === d.ln) return;
  const was = d.ln, since = d.lnT, tb = this.freq / UK_BAUD;
  d.ln = st; d.lnT = t;
  if (t < d.txUntil) { this.ukNote(d, t, 'clash', 'the host drove the lines while the keyboard was sending'); return; }
  if (was === 0) {                                   // an SE0 ends
    if (t - since >= UK_RESET_S * this.freq) { d.rx = null; d.got = null; this.ukBusReset(d, t); return; }
    const g = d.got; d.got = null; d.rx = null;
    if (g) this.ukPacket(d, g, t); else d.eops++;    // (an SE0 alone: the low-speed keep-alive)
    return;
  }
  if (st === 0) {                                    // an SE0 begins: the packet under way is all there
    const rx = d.rx; d.rx = null; d.got = null;
    if (!rx) return;
    const cells = rx.idx + Math.round((t - rx.last) / tb);
    if (cells > 1500) return;                        // (K held, not a packet: the host's resume signal)
    const bits = new Uint8Array(Math.max(cells, 0)).fill(1);
    for (const z of rx.zeros) if (z < cells) bits[z] = 0;
    const out = []; let ones = 0, bad = false;
    for (let i = 0; i < cells; i++) {
      if (ones === 6) { if (bits[i]) bad = true; ones = 0; continue; }     // (the stuffed bit)
      out.push(bits[i]); ones = bits[i] ? ones + 1 : 0;
    }
    if (bad || out.length < 16 || (out.length & 7) || out.slice(0, 8).join('') !== '00000001') { this.ukNote(d, t, 'bits', 'a packet the keyboard could not read (' + out.length + ' bits' + (bad ? ', a missing stuffed bit' : '') + ')'); return; }
    const by = []; for (let i = 8; i < out.length; i += 8) { let v = 0; for (let k = 0; k < 8; k++) v |= out[i + k] << k; by.push(v); }
    d.got = by; return;
  }
  if (st === 3) { d.rx = null; return; }
  if (!d.rx) { if (was === 1 && st === 2) d.rx = { last: t, idx: 0, zeros: [0] }; return; }
  const rx = d.rx; rx.idx += Math.max(1, Math.round((t - rx.last) / tb)); rx.zeros.push(rx.idx); rx.last = t;
  if (rx.zeros.length > 1200) d.rx = null;
};
// the keyboard sends a packet (bytes from the PID on), its first edge at clock t0
P2.prototype.ukSend = function (d, by, t0) {
  const tb = this.freq / UK_BAUD, bits = [0, 0, 0, 0, 0, 0, 0, 1]; let ones = 1;
  for (const v of by) for (let k = 0; k < 8; k++) { const x = (v >>> k) & 1; bits.push(x); ones = x ? ones + 1 : 0; if (ones === 6) { bits.push(0); ones = 0; } }
  const hE = d.pad[d.e], hO = d.pad[d.e | 1]; let lv = 1, n = 0;
  const put = (k, j) => { const c = Math.round(t0 + k * tb); hE.push([c, j === 1 ? 1 : 0, 7]); hO.push([c, j === 2 ? 1 : 0, 7]); };
  for (const x of bits) { if (!x) { lv = 3 - lv; put(n, lv); } n++; }
  put(n, 0); put(n + 2, 1);
  const end = Math.round(t0 + (n + 3) * tb); hE.push([end, 1, 5]); hO.push([end, 0, 0]);
  for (const h of [hE, hO]) if (h.length > 4096) h.splice(0, 2048);
  d.txUntil = end;
};
P2.prototype.ukAnswer = function (d, by, t) { this.ukSend(d, by, Math.round(t + UK_TURN * this.freq / UK_BAUD)); };
P2.prototype.ukData = function (d, tog, payload, t) {
  const by = [tog ? UK_PID.DATA1 : UK_PID.DATA0, ...payload], c = ukCrc16(by, 1, by.length);
  by.push(c & 255, c >>> 8); this.ukAnswer(d, by, t);
};
// a whole packet from the host (bytes from the PID on); t = the clock its end-of-packet SE0 ended
P2.prototype.ukPacket = function (d, by, t) {
  const pid = by[0], P = UK_PID;
  if (((pid ^ (pid >>> 4)) & 15) !== 15) { this.ukNote(d, t, 'pid', 'a packet with a bad PID byte $' + pid.toString(16)); return; }
  if (pid === P.SETUP || pid === P.IN || pid === P.OUT) {
    d.tok = null;
    if (by.length !== 3) { this.ukNote(d, t, 'token', 'a token of ' + by.length + ' bytes'); return; }
    const v = by[1] | (by[2] << 8), addr = v & 0x7F, ep = (v >>> 7) & 15;
    if (ukCrc5(v & 0x7FF) !== v >>> 11) { this.ukNote(d, t, 'crc5', 'a token with a wrong CRC5 (address ' + addr + ', endpoint ' + ep + ')'); return; }
    if (addr !== d.addr) return;
    if (pid === P.SETUP) { if (ep === 0) { d.tok = { pid, ep }; d.sent = null; } return; }
    if (pid === P.OUT) { d.tok = { pid, ep }; return; }
    return this.ukIn(d, ep, t);
  }
  if (pid === P.DATA0 || pid === P.DATA1) {
    const tok = d.tok; d.tok = null; if (!tok) return;
    if (by.length < 3 || ukCrc16(by, 1, by.length - 2) !== (by[by.length - 2] | (by[by.length - 1] << 8))) { this.ukNote(d, t, 'crc16', 'a data packet with a wrong CRC16'); return; }
    const data = by.slice(1, -2);
    if (tok.pid === P.SETUP) {
      if (data.length !== 8 || pid !== P.DATA0) { this.ukNote(d, t, 'setup', 'a SETUP whose data is not 8 bytes of DATA0'); return; }
      this.ukAnswer(d, [P.ACK], t); this.ukSetup(d, data, t); return;
    }
    if (tok.ep !== 0) return;                        // (no OUT endpoint but 0)
    const c = d.ctl;
    if (c && c.stage === 'out') {
      if ((pid === P.DATA1) === !!c.tog) { c.got.push(...data); c.tog ^= 1; if (c.got.length >= c.len || data.length < 8) { c.stage = 'status-in'; } }
      this.ukAnswer(d, [P.ACK], t); return;
    }
    if (c && (c.stage === 'in' || c.stage === 'status-out')) { this.ukAnswer(d, [P.ACK], t); d.ctl = null; return; }   // (the status stage of a read; early too)
    if (!c && !data.length) { this.ukAnswer(d, [P.ACK], t); return; }      // (a status stage sent again: its ACK was lost)
    this.ukAnswer(d, [P.STALL], t); return;
  }
  if (pid === P.ACK) {
    const s = d.sent; d.sent = null; if (!s) return;
    if (s.kind === 'ep1') { d.tog ^= 1; if (s.fromQ) d.q.shift(); d.reports++; return; }
    const c = d.ctl; if (!c) return;
    if (s.kind === 'in') { c.pos += s.n; c.tog ^= 1; if (s.n < 8 || (c.pos >= c.data.length && c.data.length === c.len)) c.stage = 'status-out'; return; }
    if (s.kind === 'status') { d.ctl = null; this.ukDone(d, c, t); }
  }
};
// an IN token for this keyboard
P2.prototype.ukIn = function (d, ep, t) {
  const P = UK_PID;
  if (ep === 0) {
    const c = d.ctl;
    if (!c || c.stage === 'stall') { this.ukAnswer(d, [P.STALL], t); return; }
    if (c.stage === 'in') { const part = c.data.slice(c.pos, c.pos + 8); d.sent = { kind: 'in', n: part.length }; this.ukData(d, c.tog, part, t); return; }
    if (c.stage === 'out') c.stage = 'status-in';
    if (c.stage === 'status-in') { d.sent = { kind: 'status' }; this.ukData(d, 1, [], t); return; }
    this.ukAnswer(d, [P.NAK], t); return;
  }
  if (ep !== 1 || !d.cfg) return;
  d.polls++;
  const due = d.idle && t - d.lastT >= d.idle * 0.004 * this.freq;
  if (d.q.length || due) { d.sent = { kind: 'ep1', fromQ: !!d.q.length }; d.lastT = t; this.ukData(d, d.tog, d.q.length ? d.q[0] : d.cur, t); return; }
  d.naks++; this.ukAnswer(d, [P.NAK], t);
};
// a control transfer's status stage went through: what the request asked for happens now (USB 2.0 9.4.6: the new
// address from the status stage on)
P2.prototype.ukDone = function (d, c, t) {
  const a = c.act; if (!a) return;
  if (a[0] === 'addr') d.addr = a[1];
  else if (a[0] === 'cfg') { d.cfg = a[1]; d.tog = 0; d.lastT = -Infinity; if (d.cfg && d.later) { const x = d.later; d.later = ''; this.ukType(x); } }   // (later: text to be typed once a host has set it up)
  else if (a[0] === 'tog') d.tog = 0;
  else if (a[0] === 'idle') d.idle = a[1];
  else if (a[0] === 'proto') d.proto = a[1];
  else if (a[0] === 'leds' && c.got.length) { d.leds = c.got[0] & 0x1F; this.ukLog(d, t, 'LEDs: ' + (['Num', 'Caps', 'Scroll', 'Compose', 'Kana'].filter((_, i) => (d.leds >>> i) & 1).join(', ') || 'all off')); }
};
// the eight bytes of a SETUP
P2.prototype.ukSetup = function (d, s, t) {
  const bm = s[0], rq = s[1], val = s[2] | (s[3] << 8), idx = s[4] | (s[5] << 8), len = s[6] | (s[7] << 8), hi = val >>> 8, lo = val & 255;
  let data = null, act = null, ok = true, name = '';
  d.setups++;
  if ((bm & 0x60) === 0) {
    if (rq === 6 && bm === 0x80) {
      data = hi === 1 ? UK_DEV_DESC : hi === 2 ? UK_CFG_DESC : hi === 3 ? UK_STRINGS[lo] : null;
      name = 'GET_DESCRIPTOR ' + (hi === 1 ? 'device' : hi === 2 ? 'configuration' : hi === 3 ? 'string ' + lo : 'type ' + hi); ok = !!data;
    } else if (rq === 6 && bm === 0x81) {
      data = hi === 0x21 ? UK_HID_DESC : hi === 0x22 ? UK_REPORT_DESC : null; name = 'GET_DESCRIPTOR ' + (hi === 0x21 ? 'HID' : hi === 0x22 ? 'report' : 'type ' + hi); ok = !!data;
    } else if (rq === 5 && bm === 0) { name = 'SET_ADDRESS ' + (val & 0x7F); act = ['addr', val & 0x7F]; }
    else if (rq === 9 && bm === 0) { name = 'SET_CONFIGURATION ' + val; ok = val <= 1; if (ok) act = ['cfg', val]; }
    else if (rq === 8 && bm === 0x80) { name = 'GET_CONFIGURATION'; data = [d.cfg]; }
    else if (rq === 0 && (bm & 0x80)) { name = 'GET_STATUS'; data = [0, 0]; }
    else if ((rq === 1 || rq === 3) && !(bm & 0x80)) { name = rq === 1 ? 'CLEAR_FEATURE' : 'SET_FEATURE'; if (bm === 2 && rq === 1) act = ['tog', 0]; }
    else if (rq === 10 && bm === 0x81) { name = 'GET_INTERFACE'; data = [0]; }
    else if (rq === 11 && bm === 1) { name = 'SET_INTERFACE ' + val; ok = val === 0; }
    else ok = false;
  } else if ((bm & 0x60) === 0x20 && (bm & 0x1F) === 1) {
    if (rq === 1 && bm === 0xA1) { name = 'GET_REPORT'; data = hi === 2 ? [d.leds] : d.cur.slice(); }
    else if (rq === 2 && bm === 0xA1) { name = 'GET_IDLE'; data = [d.idle]; }
    else if (rq === 3 && bm === 0xA1) { name = 'GET_PROTOCOL'; data = [d.proto]; }
    else if (rq === 9 && bm === 0x21) { name = 'SET_REPORT (the LEDs)'; act = ['leds', 0]; }
    else if (rq === 10 && bm === 0x21) { name = 'SET_IDLE ' + hi * 4 + ' ms'; act = ['idle', hi]; }
    else if (rq === 11 && bm === 0x21) { name = 'SET_PROTOCOL ' + (val ? 'report' : 'boot'); act = ['proto', val & 1]; }
    else ok = false;
  } else ok = false;
  if (!name) name = 'request $' + rq.toString(16) + ' (type $' + bm.toString(16) + ')';
  this.ukLog(d, t, name + (ok ? '' : ' - refused (STALL)'));
  if (!ok) { d.ctl = { stage: 'stall' }; return; }
  const c = d.ctl = { stage: 'status-in', data: null, pos: 0, tog: 1, len, got: [], act };
  if (data && len) { c.stage = 'in'; c.data = data.slice(0, len); }
  else if (!(bm & 0x80) && len) c.stage = 'out';
};
// what a window or a tool shows of it
P2.prototype.ukState = function () {
  const d = this.uk; if (!d) return null;
  return { pins: [d.e, d.e | 1], plugged: d.on, address: d.addr, configured: !!d.cfg, protocol: d.proto ? 'report' : 'boot', idleMs: d.idle * 4, leds: d.leds,
    held: d.keys.slice(), modifiers: d.mods, waiting: d.q.length, resets: d.resets, setups: d.setups, reports: d.reports, polls: d.polls, naks: d.naks,
    log: d.log.slice(-40), notes: d.warns.slice(-20) };
};

// ── pin DACs (pin.sv "pad_m", cog_xfr.sv "dac") ───────────────────────────────────────────────────────────────
// A pin is in DAC_MODE when its WRPIN P[12:10] (bits 20:18) = %101; P[9:8] picks the output (990 ohm or
// 123.75 ohm at 3.3 V full scale, 600 ohm or 75 ohm at 2.0 V). Its 8-bit level comes from:
//   smart pin off, TT = 00: P[7:0];  TT = 01: cog P[3:0]'s DAC channel (pin & 3);
//   TT = 1x: BIT_DAC, {2{P[7:4]}} when OUT (TT = 11: the OTHER signal) is high, else {2{P[3:0]}};
//   smart DAC modes %00001-%00011: noise / 16-bit dither (shown as the average level, Y/256). WYPIN writes Y[15:0],
//   the next value; pin_mod.sv copies it to Y[31:16], which the dither adds to, in reset and at each sample period's
//   end: modelled as at once (the up to X clocks until the period ends are not).
//   other smart modes: BIT_DAC driven by the smart pin's output.
// A cog's four DAC channels are SETDACS bytes, or the streamer's DAC data while it runs (D[27:24] picks which
// channels it drives and how; the rest keep their SETDACS values).
// A DAC pin jumpered to another pin (bench60: a BIT_DAC stepped by DRVH / DRVL, the jumpered pin's plain logic input
// captured every clock by a streamer, each mode at 3 or 4 levels, 20 / 80 / 200 MHz): the node follows the step
// through the DAC's output resistance into the pair's capacitance (2 C_PIN + C_JMP, as bench59 fitted it: 990R tau
// ~45 ns, 600R ~26 ns; silicon's crossings suggest ~50 pF, but an extra C_DAC of 5 pF moved bench55's jumpered-DAC ADC
// steps a clock too far, so it is 0, within a clock everywhere), and the other pin reads it against its threshold
// (1.545 V), DAC_NS more than a logic output's edge (0: every BIT_DAC step within a clock of silicon at 20 / 80 / 200 MHz). (A 600R/2V level of 204 is 1.51 V there: the other pin never sees it high, as on silicon.)
const DAC_NS = envN('P2_DAC_NS', 0), DAC_DYN_CLK = envN('P2_DAC_DYN_CLK', 0), C_DAC = envN('P2_C_DAC', 0), DAC_RC_N = 8;
// A jumpered DAC pin whose level moves on its own (BIT_DAC switched by its smart output or OTHER, the smart DAC modes):
// the node at (fractional) clock t from its levels clock by clock (padDacAt, held over each clock) through the same RC
// as an OUT-stepped DAC (bench64: NCO / PWM / OTHER-switched BIT_DACs, both nibbles non-zero, 4 modes, 20 / 80 / 200
// MHz). Cached per pin, so reading it clock after clock (a streamer, a cog polling) steps forward. NaN: not a DAC pin.
// Crosstalk onto a jumpered DAC node (bench65): a neighbouring pin's logic edge (p - 1, p + 1, driving in a logic mode)
// kicks the node the way it moved, XT.v volts decaying over XT.ns, XT.d clocks after the edge in the pin log. Silicon:
// P1's BIT_DAC stepped through OTHER by P0 (P0 -> P2, P1 -> P3 jumpers) lands later when P0 moves against the node,
// earlier with it, by up to 4 clocks at 200 MHz through the 990R DAC (none when P1 is stepped by its own OUT); the
// static levels are the same either way. 0 when ideal.
// (fitted on bench64 + bench65, 20 / 80 / 200 MHz: 0.25 V over 80 ns, no delay; the OTHER rows' error halves, every
// edge within 2 clocks. The kick is large and slow for capacitance between pins: more likely the neighbour's drive
// current through the pin group's shared supply / ground, seen by the DAC or by the reading pin's threshold)
const XT = { v: envN('P2_XT_V', 0.25), ns: envN('P2_XT_NS', 80), d: envN('P2_XT_D', 0) };
P2.XT = XT;
P2.prototype.dacXtalk = function (p, t) {
  if (!XT.v || this.ideal) return 0;
  const T = XT.ns * 1e-9 * this.freq, k1 = Math.floor(t - XT.d), W = Math.ceil(6 * T) + 2;
  let dv = 0;
  for (const q of [p - 1, p + 1]) {
    if (q < 0 || q > 63) continue;
    const pm = ((this.smart[q].mode >>> 0) >>> 18) & 7; if (pm === 4 || pm === 5) continue;
    let prev = this.drivenLevel(q, k1 - W);
    for (let k = k1 - W + 1; k <= k1; k++) {
      const l = this.drivenLevel(q, k);
      if (l !== null && prev !== null && l !== prev) dv += (l ? XT.v : -XT.v) * Math.exp(-(t - XT.d - k) / T);
      prev = l;
    }
  }
  return dv;
};
P2.prototype.dacDynNodeV = function (p, t) {
  const m = this.smart[p].mode >>> 0; if (((m >>> 18) & 7) !== 5) return NaN;
  const fs = DAC_FS[(m >>> 16) & 3], tau = this.dacTau(p), k0 = Math.floor(t);
  const L = k => { const v = this.padDacAt(p, k); return v === v ? fs * v / 255 : NaN; };
  if (!(tau > 1e-3)) return L(k0);
  const a = Math.exp(-1 / tau), back = Math.ceil(10 * tau) + 2;
  let c = this.dacDyn && this.dacDyn[p];
  if (!c || c.m !== m || c.tau !== tau || k0 < c.k || k0 - c.k > back) {
    if (!this.dacDyn) this.dacDyn = new Array(64).fill(null);
    const s = k0 - back; c = this.dacDyn[p] = { m, tau, k: s, v: L(s) };
  }
  while (c.k < k0) { const l = L(c.k); c.v = l === l ? l + (c.v - l) * a : c.v; c.k++; }
  const l = L(k0); if (l !== l || c.v !== c.v) return NaN;
  return l + (c.v - l) * Math.exp(-(t - k0) / tau);
};
P2.prototype.dacTau = function (p) { return this.ideal ? 0 : DAC_R[(this.smart[p].mode >>> 16) & 3] * (2 * C_PIN + C_JMP + C_DAC) * this.freq; };
// a jumpered DAC pin's level changes: [t, v0 (the node at t), v1, tau (clocks)] x DAC_RC_N, newest last
P2.prototype.dacRcPush = function (p, t, v1) {
  if (!this.dacRc) this.dacRc = new Array(64).fill(null);
  let a = this.dacRc[p]; if (!a) a = this.dacRc[p] = [];
  while (a.length && a[a.length - 1][0] >= t) a.pop();    // (a rewrite of the same clock)
  if (v1 !== v1) { a.length = 0; this.dacRc[p] = null; return; }
  const v0 = a.length ? this.dacNodeV(p, t) : v1;
  a.push([t, v0, v1, this.dacTau(p)]); if (a.length > DAC_RC_N) a.shift();
};
// the node a jumpered DAC pin drives, at (fractional) clock t: NaN before its records
P2.prototype.dacNodeV = function (p, t) {
  const a = this.dacRc && this.dacRc[p]; if (!a) return NaN;
  for (let i = a.length - 1; i >= 0; i--) { const r = a[i]; if (r[0] <= t) return r[3] > 1e-3 ? r[2] + (r[1] - r[2]) * Math.exp(-(t - r[0]) / r[3]) : r[2]; }
  return NaN;
};
const DPAT = [0x0000, 0x8888, 0x0088, 0x8800, 0x0008, 0x0080, 0x0800, 0x8000, 0xC8C8, 0x00C8, 0xC800, 0x9898, 0x0098, 0x9800, 0xD9C8, 0xBA98];
P2.prototype.xDacWord = function (c, s, dat) {
  const top = s.mod >>> 12, lo = s.mod & 15;
  const dacm = (s.D >>> 24) & 15;
  // DAC size per mode: dac1 / dac2 / dac4 / dac8
  let z = 0;                                           // 3 = dac1, 2 = dac2, 1 = dac4, 0 = dac8
  if (s.kind === 'imm' || s.kind === 'rfbits' || s.kind === 'rfwhole' || s.kind === 'cap') {
    if (s.b === 1) z = 3; else if (s.b === 2) z = (lo & 2) ? 2 : 3;
    else if (s.b === 4) z = (lo & 6) === 0 ? 3 : (lo & 6) === 2 ? 2 : 1;
    else if (s.b === 8) z = lo === 6 ? 2 : lo === 7 ? 1 : 0;
    else if (s.b === 16) z = lo === 15 ? 1 : 0;
  }
  const dax = [0, 1, 2, 3].map(k => z === 3 ? ((dat >>> k) & 1) * 255 : z === 2 ? ((dat >>> (2 * k)) & 3) * 85 : z === 1 ? ((dat >>> (4 * k)) & 15) * 17 : (dat >>> (8 * k)) & 255);
  const sel = DPAT[dacm], set = c.setdacs || 0;
  let w = 0;
  for (let ch = 0; ch < 4; ch++) {
    const f = (sel >>> (ch * 4)) & 15;
    const v = f & 8 ? ((f & 4 ? 255 : 0) ^ dax[f & 3]) : (set >>> (8 * ch)) & 255;
    w |= v << (8 * ch);
  }
  return w >>> 0;
};
P2.prototype.cogDac = function (c) { return cscOut(c, (c.xDac !== undefined && c.xDac !== null ? c.xDac : c.setdacs || 0) >>> 0); };
// the colour-space converter (cog_csc.sv, cog_csc_mod.sv) on a cog's four DAC channels, when SETCMOD D[6:5] is set:
// R, G, B (dac_in bytes 3..1) times the 3x3 matrix in SETCY / SETCI / SETCQ bits 31:8 (signed if D[4]), >> 7, plus
// their bits 7:0 (and the low byte of dac_in where D[3:1] say), and in VGA mode (01) a sync channel from bit 0 (D[0]
// inverts): dac3..0 = Y/R, I/G, Q/B, sync. The NTSC / PAL modes (10, 11) give the luma here (S-video's chroma pin: SETCQ's
// low byte): the chroma changes every clock, so the pin log carries its swing beside the level (cscRange: the lowest
// and highest the pin reaches with that word), the worker rebuilds the full waveform on request (compWave, from
// cscComposite below) and the monitor decodes from the same. Every converter output reaches the pins CSC_DLY clocks
// after its input (cog_csc_mod.sv: products, sums, [14:7], alignment, the output register): dacRecord logs it then.
// the chroma NCO's phase at clock t: it steps down by SETCFRQ every clock from when the converter came on
function cscPhase(c, t) { return ((c.cscPh || 0) - Math.imul(c.cfrq >>> 0 || 0, (t - (c.cscT || 0)) | 0)) >>> 0; }
// the composite / S-video sample (cog_csc.sv, cog_csc_mod.sv, bit for bit but without the pipeline's few clocks of
// delay): dac_in word w (R G B in bytes 3..1, the sync / blank bits in byte 0), the converter's settings, and the NCO
// phase ph. Y, I, Q are the matrix sums; I, Q are rotated by the phase in a 4-stage CORDIC to make the chroma iq.
// Returns { fyc: composite (luma + chroma), fys: luma with sync, fiq: chroma around SETCQ's low byte }
const s15 = v => (v << 17) >> 17, s12 = v => (v << 20) >> 20;
function cscComposite(w, cy, ci, cq, cmod, ph) {
  const sx = (cmod >>> 4) & 1, co = v => sx ? (v << 24 >> 24) : v & 255;
  const r = (w >>> 24) & 255, g = (w >>> 16) & 255, b = (w >>> 8) & 255, p = w & 255;
  const sum = k => (((r * co(k >>> 24)) & 0x7FFF) + ((g * co(k >>> 16)) & 0x7FFF) + ((b * co(k >>> 8)) & 0x7FFF)) & 0x7FFF;
  const sy = sum(cy), si = sum(ci), sq = sum(cq), y = sy >>> 7;
  const I = s15(si) >> 4, Q = s15(sq) >> 4;
  const S = [s12(I + Q), s12(I - Q), s12(-I + Q), s12(-I - Q)];          // pipq, pinq, nipq, ninq
  const p32 = ((ph >>> 31) ^ (ph >>> 30)) & 1, p31 = (ph >>> 31) & 1;
  let rx = S[(p32 << 1) | (p31 ^ 1)], ry = S[(p31 << 1) | p32];
  let ra = (ph >>> 30) & 1 ? ((0xC0 | ((ph >>> 24) & 63)) + 0x20) & 255 : (((ph >>> 24) & 63) - 0x20) & 255;
  for (const [sh, da] of [[1, 0x13], [2, 0x0A], [3, 0x05]]) {
    const nx = ra & 128 ? s12(rx + (ry >> sh)) : s12(rx - (ry >> sh)), ny = ra & 128 ? s12(ry - (rx >> sh)) : s12(ry + (rx >> sh));
    ra = (ra & 128 ? ra + da : ra - da) & 255; rx = nx; ry = ny;
  }
  const ry5 = ra & 128 ? s12(ry - (rx >> 4)) : s12(ry + (rx >> 4));
  const iq = (ry5 >> 4) & 255;
  const fys = p & 2 ? 0 : p & 1 ? ci & 255 : ((cy & 255) + y) & 255;
  return { fyc: (fys + iq) & 255, fys, fiq: ((cq & 255) + iq) & 255 };
}
P2.cscComposite = cscComposite; P2.cscPhase = cscPhase;
const CSC_DLY = 5; P2.CSC_DLY = CSC_DLY;
// the converter's pipeline register by register (cog_csc.sv, cog_csc_mod.sv), for the clocks where it matters that
// its registers hold whatever they held: they only clock while the converter is on, so turned on again the pins show
// the held output register, then outputs made from the held stages, each rotated by the NCO phase of its own clock,
// for CSC_DLY clocks (everywhere else cscComposite / cscOut give the same levels without stepping through them).
// State: the 9 products, 3 sums, the [14:7] delay and the y/i/q alignment registers, the 4-clock dac_in[7:0] delay p,
// the CORDIC's two registered stages (rx, ry, ra) and the output register dac
const cscPipeZero = () => ({ pr: [0, 0, 0, 0, 0, 0, 0, 0, 0], s: [0, 0, 0], x: [0, 0, 0], y: [0, 0, 0], p: 0, r2: [0, 0, 0], r4: [0, 0, 0], dac: 0 });
function cscRot(rx, ry, ra, sh, da) {
  return ra & 128 ? [s12(rx + (ry >> sh)), s12(ry - (rx >> sh)), (ra + da) & 255] : [s12(rx - (ry >> sh)), s12(ry + (rx >> sh)), (ra - da) & 255];
}
// one clock with the converter on: dac_in X, the settings, the NCO phase register during the clock (ph)
function cscStep(S, X, cy, ci, cq, m, ph) {
  const sx = (m >>> 4) & 1, co = v => sx ? (v << 24 >> 24) : v & 255;
  const r = (X >>> 24) & 255, g = (X >>> 16) & 255, b = (X >>> 8) & 255;
  const pr = [cy, ci, cq].flatMap(k => [(r * co(k >>> 24)) & 0x7FFF, (g * co(k >>> 16)) & 0x7FFF, (b * co(k >>> 8)) & 0x7FFF]);
  const s = [0, 3, 6].map(j => (S.pr[j] + S.pr[j + 1] + S.pr[j + 2]) & 0x7FFF);
  const x = S.s.map(v => (v >>> 7) & 255);
  const I = s15(S.s[1]) >> 4, Q = s15(S.s[2]) >> 4, SM = [s12(I + Q), s12(I - Q), s12(-I + Q), s12(-I - Q)];
  const p32 = ((ph >>> 31) ^ (ph >>> 30)) & 1, p31 = (ph >>> 31) & 1;
  const ra1 = (ph >>> 30) & 1 ? ((0xC0 | ((ph >>> 24) & 63)) + 0x20) & 255 : (((ph >>> 24) & 63) - 0x20) & 255;
  const r2 = cscRot(SM[(p32 << 1) | (p31 ^ 1)], SM[(p31 << 1) | p32], ra1, 1, 0x13);
  const r3 = cscRot(S.r2[0], S.r2[1], S.r2[2], 2, 0x0A), r4 = cscRot(r3[0], r3[1], r3[2], 3, 0x05);
  const [rx4, ry4, ra4] = S.r4, iq = ((ra4 & 128 ? s12(ry4 - (rx4 >> 4)) : s12(ry4 + (rx4 >> 4))) >> 4) & 255;
  const P = S.p & 255, [yv, iv, qv] = S.y, mode = (m >>> 5) & 3;
  let dac;
  if (mode === 1) {
    const fy = ((cy & 255) + (m & 8 ? P : 0) + yv) & 255, fi = ((ci & 255) + (m & 4 ? P : 0) + iv) & 255, fq = ((cq & 255) + (m & 2 ? P : 0) + qv) & 255;
    dac = (fy << 24) | (fi << 16) | (fq << 8) | (((P & 1) ^ (m & 1)) ? 255 : 0);
  } else {
    const fys = P & 2 ? 0 : P & 1 ? ci & 255 : ((cy & 255) + yv) & 255, fiq = ((cq & 255) + iq) & 255, fyc = (fys + iq) & 255;
    dac = mode === 3 ? fyc * 0x01010101 : (fyc << 24) | (fyc << 16) | (fiq << 8) | fys;
  }
  return { pr, s, x, y: S.x, p: (((X & 255) << 24) | (S.p >>> 8)) >>> 0, r2, r4, dac: dac >>> 0 };
}
P2.cscPipeZero = cscPipeZero; P2.cscStep = cscStep;
// the cog's dac_in word now
const dacIn = c => (c.xDac !== undefined && c.xDac !== null ? c.xDac : c.setdacs || 0) >>> 0;
// the converter goes off after clock `last`: its registers keep what they hold then (dac_in taken as the word now for
// the clocks that still matter: the last CSC_DLY + 1)
function cscFreeze(c, last) {
  const from = c.cscOnAt !== undefined && last - c.cscOnAt < CSC_DLY + 1 ? c.cscOnAt : last - CSC_DLY;
  let S = from === c.cscOnAt ? (c.cscPipe || cscPipeZero()) : cscPipeZero();
  const X = dacIn(c), cy = c.cy >>> 0, ci = c.ci >>> 0, cq = c.cq >>> 0, m = c.cmod || 0;
  for (let n = from; n <= last; n++) S = cscStep(S, X, cy, ci, cq, m, cscPhase(c, n));
  c.cscPipe = S; c.cscOnAt = undefined;
}
// the converter comes on at clock T (the NCO from 0 then): the CSC_DLY dac words the pins show before the first new
// input gets through, from the held registers (the inputs can't reach the output sooner)
function cscThaw(c, T) {
  let S = c.cscPipe || cscPipeZero(); const out = [];
  const cy = c.cy >>> 0, ci = c.ci >>> 0, cq = c.cq >>> 0, m = c.cmod || 0;
  for (let k = 0; k < CSC_DLY; k++) { out.push(S.dac); S = cscStep(S, 0, cy, ci, cq, m, cscPhase(c, T + k)); }
  c.cscOnAt = T;
  return out;
}
// the range (lowest, highest) a converter DAC channel sweeps with word w as the subcarrier turns (16 phases), or null
// where the channel has no chroma (VGA mode, or S-video's luma pin)
function cscRange(c, w, ch) {
  const m = c.cmod || 0, mode = (m >>> 5) & 3;
  if (mode < 2 || (mode === 2 && ch === 0)) return null;
  const cq = c.cq >>> 0, rg = c.cscRg || (c.cscRg = new Map());
  // (the same word on the next pin or the next call: the last word's ranges, by channel, before the map)
  let M = c.cscMemo;
  if (!M || M.rg !== rg || M.w !== w || M.cq !== cq) M = c.cscMemo = { rg, w, cq, r: [null, null, null, null] };
  if (M.r[ch]) return M.r[ch];
  const k = w + ':' + cq + ':' + ch;
  let r = rg.get(k);
  if (!r) {
    let a = 255, b = 0;
    for (let j = 0; j < 16; j++) { const o = cscComposite(w, c.cy >>> 0, c.ci >>> 0, cq, m, (j << 28) >>> 0), v = mode === 3 || ch >= 2 ? o.fyc : o.fiq; if (v < a) a = v; if (v > b) b = v; }
    if (rg.size > 4096) rg.clear();
    rg.set(k, r = [a, b]);
  }
  return (M.r[ch] = r);
}
// a matrix row (SETCY / SETCI / SETCQ bits 31:8, signed if sx) times R, G, B: the 15-bit sum
function cscMul(r, g, b, k, sx) {
  const kr = sx ? (k >> 24) : (k >>> 24), kg = sx ? (k << 8 >> 24) : (k >>> 16) & 255, kb = sx ? (k << 16 >> 24) : (k >>> 8) & 255;
  return (((r * kr) & 0x7FFF) + ((g * kg) & 0x7FFF) + ((b * kb) & 0x7FFF)) & 0x7FFF;
}
function cscOut(c, w) {
  const m = c.cmod || 0, mode = (m >>> 5) & 3;
  if (!mode) return w;
  const sx = (m >>> 4) & 1;
  const r = (w >>> 24) & 255, g = (w >>> 16) & 255, b = (w >>> 8) & 255, p = w & 255;
  const cy = c.cy >>> 0 || 0, ci = c.ci >>> 0 || 0, cq = c.cq >>> 0 || 0;
  const y = cscMul(r, g, b, cy, sx) >>> 7, i = cscMul(r, g, b, ci, sx) >>> 7, q = cscMul(r, g, b, cq, sx) >>> 7;
  if (mode === 1) {
    const fy = ((cy & 255) + (m & 8 ? p : 0) + y) & 255, fi = ((ci & 255) + (m & 4 ? p : 0) + i) & 255, fq = ((cq & 255) + (m & 2 ? p : 0) + q) & 255;
    const fs = ((p & 1) ^ (m & 1)) ? 255 : 0;
    return ((fy << 24) | (fi << 16) | (fq << 8) | fs) >>> 0;
  }
  const fys = p & 2 ? 0 : p & 1 ? ci & 255 : ((cy & 255) + y) & 255;          // luma: sync / blank / visible
  return mode === 3 ? (fys * 0x01010101) >>> 0 : ((fys << 24) | (fys << 16) | ((cq & 255) << 8) | fys) >>> 0;
}
// ── a DAC pin's level at any clock (pin.sv mbyte): BIT_DAC picks P[7:4] * 17 or P[3:0] * 17 by the pin's out_loc
// (OUT with TT = %10, OTHER with TT = %11, a smart output), and the smart DAC modes (pin_mod.sv %1_00xx: an X[15:0]
// clock period counter, X[31:16], reloading at 1 or reset; Y[31:16] taking WYPIN's Y[15:0] at reset and each period):
// %00001 the pin's 8 random bits every clock; %00010 (Y + random bits) >> 8; %00011 (Y + (counter's low byte - 1)) >> 8,
// a PWM dither; both saturating at Y >= $FF00. NaN: the DAC log has it (a fixed level, a cog's DAC channel)
P2.prototype.padDacAt = function (p, t) {
  const sp = this.smart[p], m = sp.mode >>> 0, P = (m >>> 8) & 255, tt = (m >>> 6) & 3, s = (m >>> 1) & 31;
  if (s >= 1 && s <= 3) {
    const d = sp.dd, X = sp.x & 0xFFFF, per = X || 65536;
    let cnt = X, y = sp.y & 0xFFFF;
    if (d && t >= d.t0) {
      const k = t - d.t0, ps = d.t0 + Math.floor(k / per) * per;
      cnt = (X - (k % per) + 65536) & 0xFFFF;
      y = yhAt(d.yh, ps, d.y0);
    }
    if (s === 1) return this.rndPinByte(p, t);
    const add = s === 2 ? this.rndPinByte(p, t) : ((cnt & 255) - 1) & 255;
    return (y >>> 8) === 255 ? 255 : ((y + add) >>> 8) & 255;
  }
  if (!s && tt < 2) return NaN;
  return this.outLocAt(p, t) ? ((P >>> 4) & 15) * 17 : (P & 15) * 17;
};
// a dither-mode DAC's mean level at clock t (%00010 / %00011: exactly Y / 256 over its cycle, saturating at 255)
P2.prototype.padDacMean = function (p, t) {
  const sp = this.smart[p], d = sp.dd; let y = sp.y & 0xFFFF;
  if (d && t >= d.t0) { const per = (sp.x & 0xFFFF) || 65536, ps = d.t0 + Math.floor((t - d.t0) / per) * per; y = yhAt(d.yh, ps, d.y0); }
  return (y >>> 8) === 255 ? 255 : y / 256;
};
// the clocks in (from, to] where a smart DAC pin in the PWM-dither mode (%00011) can change level: the X counter's low
// byte passing 0, 1 and where the dither crosses Y's low byte, period starts and Y loads; null if not that mode
P2.prototype.dacCand = function (p, from, to) {
  const sp = this.smart[p], m = sp.mode >>> 0, d = sp.dd;
  if (((m >>> 1) & 31) !== 3 || ((m >>> 18) & 7) !== 5 || !d) return null;
  from = Math.floor(from); to = Math.floor(to);
  const X = sp.x & 0xFFFF, per = X || 65536, out = [];
  if (to < d.t0) return out;
  // (the candidate clocks are those of the Y values of the last 33 .. 64 writes and the one before them, exactly as
  // the history held them before v96 - not only the values in force in the window. bench52's sweeps were fitted with
  // them: the pad's RC brings a threshold crossing up to tens of clocks after a level change, further than inNext looks
  // round a candidate, and the neighbouring values' points are what finds it. OPEN: find the crossing itself)
  const h = d.yh, N = d.n || 0, keep = N <= 64 ? N : ((N - 33) % 32) + 33, i0 = Math.max(0, h.length - 2 * keep);
  const yv = new Set([(i0 >= 2 ? h[i0 - 1] : d.y0) & 255]); for (let i = i0; i < h.length; i += 2) yv.add(h[i + 1] & 255);
  const want = new Set([0, 1]); for (const yl of yv) { want.add((256 - yl) & 255); want.add((257 - yl) & 255); }
  // within a period, k clocks in: the counter is X - k, its low byte (X - k) & 255
  for (let ps = d.t0 + Math.max(0, Math.floor((from - d.t0) / per)) * per; ps <= to; ps += per) {
    if (ps > from) out.push(ps);
    for (const lb of want) {
      const k0 = ((X - lb) % 256 + 256) % 256;                 // (the first k with that low byte)
      for (let k = k0; k < per; k += 256) { const t = ps + k; if (t > to) break; if (t > from) out.push(t); }
    }
    if (out.length > 200000) return null;
  }
  for (let i = h.length - 2; i >= i0 && h[i] > from; i -= 2) if (h[i] <= to) out.push(h[i]);
  out.sort((a, b) => a - b);
  return out;
};
// the dynamic DAC pins' changes (pinCfg.dacDyn) into the DAC log, in order, up to clock upto: a waveform's edges
// where BIT_DAC follows one (the pin's own smart output or its even neighbour's, through OTHER), else clock by clock
// (the last DAC_DYN_N clocks of the window, shared by the pins: the trace's view of noise)
const DAC_DYN_N = 16000;
P2.prototype.dacDynFlush = function (upto) {
  upto = Math.floor(upto);
  const from = this.dacDynT; if (upto <= from) return;
  this.dacDynT = upto;
  const cfg = this.pinCfg || this.buildPinCfg(), L = cfg.dacDyn; if (!L.length || !this.dacNow) return;
  const ev = [], span = Math.floor(DAC_DYN_N / L.length);
  // (Listen: a dithered or noise DAC's clock-by-clock levels are not handed over - its mean is the level dacRecord
  // notes; a BIT_DAC pin's are, and where only the last part is looked at here, the whole stretch is looked at for it)
  const au = !!this.auSink, auNo = au ? new Set() : null, auDi = au ? new Set() : null;
  const dr = this.pinsDrive;
  for (const p of L) {
    if (dr && !((dr[p >> 5] >>> (p & 31)) & 1)) continue;   // (v204: not driven - the pin floats)
    const m = this.smart[p].mode >>> 0, s = (m >>> 1) & 31, fs = DAC_FS[(m >>> 16) & 3];
    let prev = this.dacNow[p], src = -1; if (au && s >= 1 && s <= 3) { auNo.add(p); if (s >= 2) auDi.add(p); }
    if (!(s >= 1 && s <= 3)) { const q = smDrive(m) ? p : othOn(m) && (p & 1) && !othOn(this.smart[p - 1].mode) ? p - 1 : -1; if (q >= 0 && this.smart[q].wv && this.isWave(this.smart[q])) src = q; }
    const e = src >= 0 ? this.bbWaveEdges(this.smart[src], from, upto + 1) : s === 3 ? this.dacCand(p, from, upto) : null;
    if (e) { for (const x of e) { const t = src >= 0 ? x[0] : x; if (t <= from || t > upto) continue; const v = this.padDacAt(p, t); if (v !== prev) { ev.push([t, p, v, fs]); prev = v; } } continue; }
    const lo = Math.max(from, upto - span); if (lo > from) this.waveBusy = (this.waveBusy || 0) | 2;
    if (au && lo > from && !auNo.has(p)) { auNo.add(p); this.auLooks(p, from, upto, t => { const v = this.padDacAt(p, t); return v !== v ? 0 : v < 0 ? fs / 2 : fs * v / 255; }); }
    const dd = this.smart[p].dd, pd = dd && dd.pend; let t0 = lo;
    if (pd) { while (pd.length && pd[0] <= lo) { const t = pd.shift(); if (t <= (dd.logT || 0)) continue; const v = this.padDacAt(p, t); if (v !== prev) { ev.push([t, p, v, fs]); prev = v; } dd.logT = t; }      // (the latches before the part looked at clock by clock)
      while (pd.length && pd[0] <= upto) pd.shift(); if (dd.logT > t0) t0 = dd.logT; if (upto > (dd.logT || 0)) dd.logT = upto; }
    for (let t = t0 + 1; t <= upto; t++) { const v = this.padDacAt(p, t); if (v !== prev) { ev.push([t, p, v, fs]); prev = v; } }
  }
  ev.sort((a, b) => a[0] - b[0]);
  for (const [t, p, v, fs] of ev) { this.dacLog.push({ t, s: this.seconds(t), pin: p, v, fs }); this.dacTotal = (this.dacTotal || 0) + 1; this.dacNow[p] = v; this.dacFs[p] = fs; if (au) { if (!auNo.has(p)) this.auDac(t, p, v, fs); else if (auDi.has(p)) this.auDacMean(t, p, fs); } }
};
// (v224-pre6) the noted latches of the random-dither pins up to clock upto, into the DAC log at their own clocks
P2.prototype.dacLatchFlush = function (upto) {
  const cfg = this.pinCfg || this.buildPinCfg(), ev = [], dr = this.pinsDrive; let left = false;
  for (const p of cfg.dacDyn) {
    const sp = this.smart[p], dd = sp.dd, pd = dd && dd.pend; if (!pd || !pd.length) continue;
    const m = sp.mode >>> 0, fs = DAC_FS[(m >>> 16) & 3], driven = !dr || ((dr[p >> 5] >>> (p & 31)) & 1); let prev = this.dacNow[p];
    while (pd.length && pd[0] <= upto) { const t = pd.shift(); if (!driven || ((m >>> 1) & 31) !== 2 || t <= (dd.logT || 0)) continue; const v = this.padDacAt(p, t); if (v !== prev) { ev.push([t, p, v, fs]); prev = v; } dd.logT = t; }
    if (pd.length) left = true;
  }
  this.dacPend = left;
  ev.sort((a, b) => a[0] - b[0]);
  for (const [t, p, v, fs] of ev) { this.dacLog.push({ t, s: this.seconds(t), pin: p, v, fs }); this.dacTotal = (this.dacTotal || 0) + 1; this.dacNow[p] = v; this.dacFs[p] = fs; if (this.auSink) this.auDacMean(t, p, fs); }
};
// a pin's DAC level now (0..255, fractional for dither; -1 noise) and full scale, or null if it isn't in DAC_MODE
P2.prototype.dacLevel = function (p, outBit, smartOut) {
  const dr = this.pinsDrive; if (dr && !((dr[p >> 5] >>> (p & 31)) & 1)) return null;   // (v204: not driven - a DAC pin floats)
  const R = {}; if (!this.dacLevelInto(p, outBit, smartOut, R, -1)) return null;
  const o = { v: R.v, fs: R.fs };
  if (R.dly) { o.dly = R.dly; o.lo = R.lo; o.hi = R.hi; o.w = R.w; o.cog = R.cog; if (R.stale) o.stale = R.stale; }
  return o;
};
// the same into R (false: not in DAC_MODE): v, fs, and through the converter dly, lo / hi (NaN: no swing), w, cog,
// stale (or null). ser: dacRecord's call number, so each cog's DAC word is converted once per call (-1: no reuse)
P2.prototype.dacLevelInto = function (p, outBit, smartOut, R, ser) {
  const m = this.smart[p].mode >>> 0;
  if (((m >>> 18) & 7) !== 5) return false;
  const fs = DAC_FS[(m >>> 16) & 3], P = (m >>> 8) & 255, tt = (m >>> 6) & 3, smart = (m >>> 1) & 31;
  let v;
  R.fs = fs; R.dly = 0; R.lo = NaN; R.hi = NaN; R.w = 0; R.cog = -1; R.stale = null;
  if (!smart) {
    if (tt === 0) v = P;
    else if (tt === 1) {
      const cg = this.cogs[P & 15];
      let dw = 0;
      if (cg) { if (ser >= 0 && cg.dacSer === ser) dw = cg.dacSerW; else { dw = this.cogDac(cg); if (ser >= 0) { cg.dacSer = ser; cg.dacSerW = dw; } } }
      v = cg ? (dw >>> (8 * (p & 3))) & 255 : 0;
      if (cg && (cg.cmod >>> 5) & 3) {                // through the colour-space converter: later, and swinging with the chroma
        const w = (cg.xDac !== undefined && cg.xDac !== null ? cg.xDac : cg.setdacs || 0) >>> 0, r = cscRange(cg, w, p & 3);
        R.v = v; R.dly = CSC_DLY; R.w = w; R.cog = cg.id;
        if (r) { R.lo = r[0]; R.hi = r[1]; }
        if (cg.cscStaleOut) R.stale = cg.cscStaleOut.map(x => (x >>> (8 * (p & 3))) & 255);   // (just turned on: what the held registers give first, see SETCMOD)
        return true;
      }
    }
    else v = (((p < 32 ? this.oLoc0 : this.oLoc1) >>> (p & 31)) & 1) ? ((P >>> 4) & 15) * 17 : (P & 15) * 17;   // BIT_DAC by out_loc (OUT, or OTHER)
  } else if (smart <= 3) v = this.padDacAt(p, this.dacRecT);   // (noise / dither: per clock, padDacAt)
  else v = (((p < 32 ? this.oLoc0 : this.oLoc1) >>> (p & 31)) & 1) ? ((P >>> 4) & 15) * 17 : (P & 15) * 17;   // BIT_DAC by the smart output (or OTHER)
  if (smart > 3 || tt >= 2) { const cfg = this.pinCfg || this.buildPinCfg(); if (cfg.dacDynM[p]) v = this.padDacAt(p, this.dacRecT); }
  R.v = v;
  return true;
};
// log the DAC levels that changed (called with the pin log, at log time tl)
P2.prototype.dacRecord = function (tl, o0, o1, e0, e1) {
  if (e0 === undefined) { const d = this.pinsDrive || this.pinsDir || [0, 0]; e0 = d[0]; e1 = d[1]; }
  if (!this.dacNow) { this.dacNow = new Float32Array(64).fill(NaN); this.dacFs = new Float32Array(64); this.dacLog = []; }
  this.dacRecT = tl;
  if (this.dacTrace && (this.pinCfg || this.buildPinCfg()).dacDyn.length) this.dacDynFlush(tl - 1);   // (the dynamic pins' changes before this one, in order: when the trace is live)
  else if (this.dacPend) this.dacLatchFlush(tl - 1);
  if (!this.dacLo) { this.dacLo = new Float32Array(64).fill(NaN); this.dacHi = new Float32Array(64).fill(NaN); }
  let any = false;
  const R = this.dacR || (this.dacR = { v: 0, fs: 0, dly: 0, lo: NaN, hi: NaN, w: 0, cog: -1, stale: null });
  const ser = this.dacSer = (this.dacSer + 1) | 0, scan = (this.pinCfg || this.buildPinCfg()).dacScan, now = this.dacNow;
  for (let k = 0; k < scan.length; k++) {
    const p = scan[k], sp = this.smart[p];
    if (!sp.mode && Number.isNaN(now[p])) continue;
    const ob = ((p < 32 ? o0 : o1) >>> (p & 31)) & 1;
    const ok = (((p < 32 ? e0 : e1) >>> (p & 31)) & 1) !== 0 && this.dacLevelInto(p, ob, sp.out, R, ser);   // (not driven: the pin floats - no level)
    const v = ok ? R.v : NaN, lo = ok ? R.lo : NaN, hi = ok ? R.hi : NaN;
    if (ok && R.stale) {                              // a converter just on: the exact levels its held registers give, clock by clock (see SETCMOD)
      const st = R.stale;
      for (let j = 0; j < st.length; j++) { if (j && st[j] === st[j - 1]) continue; this.dacLog.push({ t: tl + j, s: this.seconds(tl + j), pin: p, v: st[j], fs: R.fs }); this.dacTotal = (this.dacTotal || 0) + 1; if (this.auSink) this.auDac(tl + j, p, st[j], R.fs); }
      now[p] = NaN; any = true;
    }
    const nv = now[p], nl = this.dacLo[p], nh = this.dacHi[p];
    if ((v === nv || (v !== v && nv !== nv)) && (lo === nl || (lo !== lo && nl !== nl)) && (hi === nh || (hi !== hi && nh !== nh))) continue;
    now[p] = v; this.dacLo[p] = lo; this.dacHi[p] = hi; if (ok) this.dacFs[p] = R.fs;
    if (this.wireOf && this.wireOf.has(p)) this.dacRcPush(p, tl + (ok ? R.dly : 0), ok && v >= 0 ? R.fs * v / 255 : NaN);
    // (a converter's output lands CSC_DLY clocks on; the log stays in the order things happened, so the readers that
    // take its new entries from the end still can: a converter entry may sit a few clocks ahead of the next ones)
    const t = tl + (ok ? R.dly : 0), e = { t, s: this.seconds(t), pin: p, v, fs: ok ? R.fs : 0 };
    if (lo === lo) { e.lo = lo; e.hi = hi; e.w = R.w; e.cog = R.cog; }   // (w, cog: for the per-clock level, cscComposite)
    this.dacLog.push(e); if (this.auSink) this.auDac(t, p, v, e.fs);
    this.dacTotal = (this.dacTotal || 0) + 1;
    any = true;
  }
  if (this.cscStalePending) { for (const c of this.cogs) if (c.cscStaleOut) c.cscStaleOut = undefined; this.cscStalePending = false; }
  if (this.dacLog.length > 200000) this.dacLog.splice(0, 100000);
  return any;
};
H.SETDACS = (p, c, w, d) => { c.setdacs = p.DL(c, w, d.lb) >>> 0; p.xLog(c, c.t, 5, c.setdacs, 0, 0, 0, 0); p.recordPins(true); return 2; };
// ── streamer output to pins (cog_xfr.sv "streamer - 2nd/3rd clock", outp): each sample's data, from S (imm modes),
// the LUT (imm->LUT and RFLONG->LUT modes) or the FIFO (RFxxxx modes), is shifted into place (1/2/4-bit modes by
// D[3:1]) and rotated by the 8-pin port in D[22:20]; outp is ORed with the cog's OUT bits (cog.sv: pin_out =
// DIR & (OUT | outp)) from XOUT clocks after the sample's tick, and cleared when the streamer stops. DAC outputs
// and the DDS/Goertzel modes are not simulated (LUMA8/RGBI8 colours from S / the byte, as cog_xfr.sv).
// (XRL_LAG 2, v234: as an interrupt's source XRL is a clock behind XRO at every one of 48 NCO periods - tqx42 on silicon; it was 1)
const XOUT = envN('P2_XOUT', 1), XRL_LAG = envN('P2_XRL_LAG', 2), XPRE = envN('P2_XPRE', 1);
P2.prototype.xOutSetup = function (s, D, S) {
  const mod = D >>> 16, top = mod >>> 12, lo = mod & 15;
  s.mod = mod; s.imm = S >>> 0;
  if (top >= 0xC) { s.kind = null; return; }
  const out = (mod >>> 7) & 1;
  // kind: 'immlut' / 'imm' / 'rflut' / 'rfbits' / 'rfwhole' / 'rgb'; b = bits per sample
  if (top <= 3) { s.kind = 'immlut'; s.b = [1, 2, 4, 8][top]; s.lutBase = (mod & 15) << 5; }
  else if (top === 4) { s.kind = 'imm'; s.b = 1; }
  else if (top === 5) { s.kind = 'imm'; s.b = 2; }
  else if (top === 6) { s.kind = 'imm'; s.b = (lo & 14) === 6 || lo === 14 ? 8 : lo === 15 ? 16 : 4; if (lo === 6 || lo === 7 || lo === 14) s.b = 8; }
  else if (top === 7) {
    if (lo === 0) { s.kind = 'imm'; s.b = 16; } else if (lo === 1) { s.kind = 'imm'; s.b = 32; }
    // (low nibble 9..15 is not a documented mode: on silicon 8 samples took one long - bench100 reserved - as the 4-bit
    // form does; taken for that. It was taken for the 8-bit form until v114)
    else { s.kind = 'rflut'; s.b = lo <= 3 ? 1 : lo <= 5 ? 2 : lo === 8 ? 8 : 4; s.lutBase = (S & 15) << 5; }
  }
  else if (top === 8) { s.kind = 'rfbits'; s.b = 1; }
  else if (top === 9) { s.kind = 'rfbits'; s.b = 2; }
  else if (top === 10) {
    if (lo === 6 || lo === 7 || lo === 14) { s.kind = 'rfwhole'; s.b = 8; }
    else if (lo === 15) { s.kind = 'rfwhole'; s.b = 16; }
    else { s.kind = 'rfbits'; s.b = 4; }
  } else if (top === 11) {
    if (lo === 0) { s.kind = 'rfwhole'; s.b = 16; } else if (lo === 1) { s.kind = 'rfwhole'; s.b = 32; }
    else if (lo >= 2 && lo <= 6) { s.kind = 'rgb'; s.b = 32; s.rgb = lo; } else { s.kind = null; return; }
  }
  s.out = !!out;
  s.alt = (mod & 1) && (s.kind === 'imm' && s.b <= 4 || s.kind === 'rflut' && s.b <= 4 || s.kind === 'rfbits');
  const m1 = s.b === 1, m2 = s.b === 2, m4 = s.b === 4, small = (s.kind === 'imm' || s.kind === 'rfbits') && s.b <= 4;
  s.shl = small ? (((mod >>> 3) & 1) && (m1 || m2 || m4) ? 4 : 0) + (((mod >>> 2) & 1) && (m1 || m2) ? 2 : 0) + (((mod >>> 1) & 1) && m1 ? 1 : 0) : 0;
  s.rol = ((mod >>> 4) & 7) * 8;
  s.reg = 0; s.k = 0; s.outs = []; s.D = D >>> 0;
  s.dacOn = ((D >>> 24) & 15) !== 0;
};
// reorder bits within each byte (the 'alternate' order, 1/2/4-bit groups)
function xAlt(p, b) {
  let r = 0;
  for (let byte = 0; byte < 4; byte++) {
    const v = (p >>> (byte * 8)) & 255; let o = 0;
    for (let i = 0; i < 8 / b; i++) o |= ((v >>> (i * b)) & ((1 << b) - 1)) << ((8 / b - 1 - i) * b);
    r |= o << (byte * 8);
  }
  return r >>> 0;
}
// (cog_xfr.sv imm2: shifted down a group, the top group kept: {imm2[31:28], imm2[31:04]} for 4 bits, so past the
// long the last group repeats; bench72 on silicon. Not a sign fill, which it was before v82)
const xShift = (v, b) => b >= 32 ? v : (((v >>> b) | (v & ~(0xFFFFFFFF >>> b))) >>> 0);
function xRgb(kind, g, imm = 0) {
  const b8 = (x, n) => x & ((1 << n) - 1);
  let r, gg, bb;
  if (kind === 2) {                                      // LUMA8: S[2:0] picks the colour (0 = orange)
    const y = g & 255;
    if (!(imm & 7)) { r = y; gg = y >>> 1; bb = 0; } else { r = imm & 4 ? y : 0; gg = imm & 2 ? y : 0; bb = imm & 1 ? y : 0; }
    return ((r << 24) | (gg << 16) | (bb << 8)) >>> 0;
  }
  if (kind === 3) {                                      // RGBI8: colour %rgb in the top 3 bits (0 = orange), 5-bit intensity
    const i5 = g & 31, v = (i5 << 3) | (i5 >>> 2), c = (g >>> 5) & 7;
    if (!c) { r = v; gg = ((i5 << 2) | (i5 >>> 3)) & 255; bb = 0; } else { r = c & 4 ? v : 0; gg = c & 2 ? v : 0; bb = c & 1 ? v : 0; }
    return ((r << 24) | (gg << 16) | (bb << 8)) >>> 0;
  }
  if (kind === 4) { r = (b8(g >>> 5, 3) << 5) | (b8(g >>> 5, 3) << 2) | b8(g >>> 6, 2); gg = (b8(g >>> 2, 3) << 5) | (b8(g >>> 2, 3) << 2) | b8(g >>> 3, 2); bb = b8(g, 2) * 0x55; }
  else if (kind === 5) { r = (b8(g >>> 11, 5) << 3) | b8(g >>> 13, 3); gg = (b8(g >>> 5, 6) << 2) | b8(g >>> 9, 2); bb = (b8(g, 5) << 3) | b8(g >>> 2, 3); }
  else { r = (g >>> 24) & 255; gg = (g >>> 16) & 255; bb = (g >>> 8) & 255; }
  return ((r << 24) | (gg << 16) | (bb << 8)) >>> 0;
}
// (a Streamer window watching: each command's FIFO data, by its start clock; the oldest dropped past 4096 commands)
// (pairs: the value, then the hub address it was read at, for the window's "from $xxxxx" - v105)
function xRec(c, T, v, adr) {
  let a = c.xrec.get(T);
  if (!a) { a = []; c.xrec.set(T, a); if (c.xrec.size > 4096) c.xrec.delete(c.xrec.keys().next().value); }
  a.push(v, adr);
}
// data of sample k (in order: the FIFO is read as the streamer goes)
P2.prototype.xSample = function (c, s, k) {
  const b = s.b, per32 = 32 / b;
  // (the RFxxxx modes take nothing while the FIFO is in write mode, and stream zeros: cog_mem.sv get_ok; bench100 rf-wrmode)
  const fifo = n => { if (c.fifoW) return 0; const a = c.fifo; const v = n === 1 ? this.rdB(a) : n === 2 ? this.rdW(a) : this.rdL(a); this.fifoUse(c, n); if (c.xrec) xRec(c, s.start, v >>> 0, a); return v >>> 0; };
  let dat;
  if (s.kind === 'cap') { const t = s.at(k); let v = 0; for (let i = 0; i < s.width; i++) v |= this.inAt((s.base + i) & 63, t) << i; dat = v >>> 0; }   // (a capture's sample, for its DAC channels)
  else if (s.kind === 'imm' || s.kind === 'immlut' || s.kind === 'rflut' || s.kind === 'rfbits') {
    let fresh = false, src;
    if (s.kind === 'imm') { fresh = k === 0 || b === 32; src = s.imm; }
    else if (s.kind === 'immlut') { fresh = k === 0; src = s.imm; }
    else if (s.kind === 'rflut') { fresh = k % per32 === 0; if (fresh) src = fifo(4); }
    else { fresh = k % (8 / b) === 0; if (fresh) src = fifo(1); }
    if (fresh) s.reg = s.alt ? xAlt(src, b) : src;
    else s.reg = xShift(s.reg, b);
    const bits = b === 32 ? s.reg : (s.reg & ((2 ** b) - 1)) >>> 0;
    if (s.kind === 'immlut' || s.kind === 'rflut') {
      const a = (s.lutBase + bits) & 0x1FF;
      if (a === 0x1FF) (c.xrlList || (c.xrlList = [])).push(s.tick(k) + 1 + XRL_LAG);
      dat = this.xLut(c, a, s.tick(k) + 1);
    } else dat = bits;
  } else if (s.kind === 'rfwhole') dat = fifo(b / 8);
  else if (s.kind === 'rgb') dat = xRgb(s.rgb, fifo(s.rgb === 5 ? 2 : s.rgb === 6 ? 4 : 1), s.imm);
  if (c.hdmi) { s.lastDat = dat >>> 0; return null; }        // HDMI: each sample is one pixel (or raw TMDS symbols), to hdmiSink
  if (s.dacOn) { s.lastDac = this.xDacWord(c, s, dat >>> 0); if (this.cscSink && ((c.cmod || 0) >>> 5 & 3) >= 2) this.cscSink(s.tick(k) + XOUT + this.pinLag(), c, s.lastDac); }   // (NTSC / PAL: to the composite decoder)
  // the 64 pins' word, rotated left by the port (s.rol, 0..56): in xLo / xHi (pins 31..0 / 63..32)
  if (!s.out) { this.xLo = 0; this.xHi = 0; return 0; }
  const low = ((dat & 255) << s.shl) & 255, W = (((dat >>> 8) << 8) | low) >>> 0, r = s.rol;
  if (r < 32) { this.xLo = (W << r) >>> 0; this.xHi = r ? W >>> (32 - r) : 0; }
  else { this.xHi = (W << (r - 32)) >>> 0; this.xLo = r > 32 ? W >>> (64 - r) : 0; }
  return 0;
};
// output events of every cog's streamer up to log time `upto`, pushed into the pin log in order
P2.prototype.xFlush = function (upto) {
  if (this.xFlushing) return;
  const lag = this.pinLag();
  upto = Math.min(upto, this.now + lag);                    // (never past what cog writes could still come before)
  // (run calls this before every instruction at or past xDue - with a sample every few clocks, that is most of
  // them: each cog's commands are looked at from the first one not finished yet, c.xh0, and the list of events is
  // made only when there is one)
  let ev = null;
  let due = Infinity;                                       // (the cog clock - log time less the pin lag - of the next thing still to come)
  const cogs = this.cogs, upC = upto - lag;
  for (let ci = 0; ci < cogs.length; ci++) {
    const c = cogs[ci], q = c.xq;
    if (c.xDueC > upC) { if (c.xDueC < due) due = c.xDueC; continue; }   // (nothing of this cog's is due yet)
    let cd = Infinity;
    if (q) { if (q.startAt <= upC) { this.xFlushing = true; this.xAdv(c, upC); this.xFlushing = false; } if (c.xq && c.xq.startAt < cd) cd = c.xq.startAt; }   // a buffered command whose time has come
    const h = c.xhist; let first = true;
    for (let hi = c.xh0; hi < h.length; hi++) {
      const s = h[hi];
      if (!s.kind || s.done) { if (first) c.xh0 = hi + 1; continue; }
      if (s.kind === 'dds' && s.start === Infinity) { first = false; continue; }      // (v267-pre9: a DDS command buffered behind one that never ends - an XCONT after a count of $FFFF - never starts: it stopped the run with "Infinity cannot be converted to a BigInt")
      if (s.kind === 'dds') { first = false; this.ddsRun(c, s, upto - XOUT - lag, ev || (ev = []), lag); if (s.ddsT <= (s.cut !== undefined ? Math.min(s.end, s.cut - 1) : s.end) && s.ddsT + XOUT < cd) cd = s.ddsT + XOUT; continue; }
      let pend = Infinity;                             // (this command's next event, as a cog clock)
      while (s.k < s.count) {
        const tk = s.nk === s.k ? s.nt : s.tick(s.k);    // (the sample left waiting last time: its clock is kept)
        if (s.cut !== undefined && tk >= s.cut) {
          if (s.stopped && (s.out || s.dacOn)) { const te = s.cut + XOUT + lag; if (te > upto) { pend = te - lag; break; } (ev || (ev = [])).push([te, c, 0, 0, null]); }   // XSTOP: the outputs clear
          s.done = true; break;
        }
        const te = tk + XOUT + lag;
        if (te > upto) { pend = te - lag; s.nk = s.k; s.nt = tk; break; }
        const v = this.xSample(c, s, s.k);
        if (v === null) { if (this.hdmiSink) this.hdmiSink(te, c, s.lastDat, s.rol); s.k++; continue; }
        if (s.out || s.dacOn) (ev || (ev = [])).push([te, c, this.xLo, this.xHi, s.lastDac]);
        s.k++;
      }
      if (s.k >= s.count && !s.cleared && s.end !== Infinity) {
        const te = s.end + XOUT + lag;                 // pins clear when the last sample period ends (bench12)
        // (a command that hands over to one with no pin or DAC output clears them too: cog_xfr.sv, bench88 pins-clear)
        if (te <= upto && (!s.continued || s.contOff)) { if (s.out || s.dacOn) (ev || (ev = [])).push([te, c, 0, 0, null]); s.cleared = true; s.done = true; }
        else if (s.continued && !s.contOff) s.done = true;
        else pend = te - lag;
      }
      if (s.done) { if (first) c.xh0 = hi + 1; } else { first = false; if (pend < cd) cd = pend; }
    }
    c.xDueC = cd; if (cd < due) due = cd;
  }
  this.xDue = due;
  if (!ev || !ev.length) return;
  if (ev.length > 1) ev.sort((a, b) => a[0] - b[0]);
  this.xFlushing = true;
  for (let i = 0; i < ev.length; i++) { const e = ev[i], c = e[1]; c.xOut = [e[2], e[3]]; c.xDac = e[4]; this.recordPins(true, e[0]); }
  this.xFlushing = false;
};
// ── streamer DDS / Goertzel (cog_xfr.sv "dds goertzel"): every clock while the command runs, the NCO phase
// (bits 30:22, scaled by S[11:9] and offset within the LUT block at S[8:0]) addresses the LUT. The LUT long goes to
// the DAC channels with each byte's msb inverted (D[27:24] picks the channels, as the other modes), and its top two
// bytes are the sine and cosine for the Goertzel: up to four pins (D[6:3] picks the nibble, S[15:12] enables,
// S[19:16] inverts) each add +1 or -1, and the sum (-4 … 4) times sin / cos is added each clock to the X and Y
// accumulators that GETXACC reads and clears (D[7] = SINC2: products are summed before they are accumulated).
// The pins are digital here (no ADC model), so Goertzel inputs come from pin levels.
const GETXACC_ALWAYS = envN('P2_GETXACC_ALWAYS', 0), XSTOP_DDS = envN('P2_XSTOP_DDS', 0), DDS_ACC = envN('P2_DDS_ACC', 4), DDS_SNC = envN('P2_DDS_SNC', 0), DDS_INL = envN('P2_DDS_INL', 0), DDS_PH = envN('P2_DDS_PH', 0);             // clocks from a sample to the accumulators (valid on the 5th clock: fitted, bench18)
P2.prototype.ddsSetup = function (s, D, S) {
  const mod = D >>> 16;
  s.mod = mod; s.kind = 'dds'; s.imm = S >>> 0; s.b = 32; s.out = false; s.D = D >>> 0;
  s.dacOn = ((D >>> 24) & 15) !== 0; s.snc = (mod >>> 7) & 1;
  s.inBase = ((((mod >>> 4) & 7) << 3) + (((mod >>> 3) & 1) << 2)) & 63;
  s.k = 0; s.outs = [];
};
P2.prototype.ddsRun = function (c, s, T, ev, lag) {
  const R = 2 ** 31;
  let f = (s.f >>> 0) % R;
  if (s.ddsT === undefined) {
    s.ddsT = s.start;                                  // the first clock the command runs
    s.ph = xNcoAt(s, s.T + 1 + Math.max(0, s.start - s.T - 1 + DDS_PH))[1];
  }
  const end = s.cut !== undefined ? Math.min(s.end, s.cut - 1) : s.end;
  const last = Math.min(T, end);
  const sz = (s.imm >>> 9) & 7, base = s.imm & 0x1FF, mask = 0x1FF >>> sz, ena = (s.imm >>> 12) & 15, sgn = (s.imm >>> 16) & 15;
  const nIn = (ena & 1) + ((ena >>> 1) & 1) + ((ena >>> 2) & 1) + ((ena >>> 3) & 1), halve = nIn === 2 || nIn === 4;
  const acc = c.xacc || (c.xacc = { X: 0, Y: 0, h: [], ga: undefined, gb: undefined, pa: undefined, pb: undefined, snc: undefined, bx: undefined, by: undefined });
  const was = this.xFlushing; this.xFlushing = true;   // (reading pin levels must not re-enter the flush)
  while (s.ddsT <= last) {
    const t = s.ddsT++;
    const off = ((((s.ph >>> (globalThis.DDS_SH || 22)) & 0x1FF) >>> sz) + base) & 0x1FF, a = ((~mask & base) | (mask & off)) & 0x1FF;
    const q = this.xLut(c, a, t + 1);
    if (s.segs) f = (xSegAt(s, t + 1 + DDS_PH).f >>> 0) % R;   // (a SETXFRQ mid-command)
    s.ph = (s.ph + f) % R;
    if (s.dacOn) {
      const w = this.xDacWord(c, s, (q ^ 0x80808080) >>> 0);
      if (w !== s.lastDacW) { s.lastDacW = w; ev.push([t + XOUT + lag, c, 0, 0, w]); }
    }
    if (ena) {
      let sum = 0;
      for (let j = 0; j < 4; j++) if ((ena >>> j) & 1) sum += (((sgn >>> j) & 1) ^ this.inAt((s.inBase + j) & 63, t - DDS_INL)) ? 1 : -1;
      if (halve) sum >>= 1;                            // (two or four inputs: the lsb is always 0, dropped)
      const cs = ((q >>> 16) & 255) << 24 >> 24, sn = (q >>> 24) << 24 >> 24;
      // the products' running sums are registers of the cog (they outlast a command); the SINC mode bit applies
      // from the command's first term (cog_xfr.sv: dds_snc and dds_in are registered on the same clock, gsnc and
      // gmul likewise - DDS_SNC 0, bench18's sinc2 line on the P2, v136; it was 1, a guess, the line excluded)
      const snc = t < s.start + DDS_SNC ? (acc.snc || 0) : s.snc;
      acc.ga = ((snc ? acc.ga || 0 : 0) + sum * cs) | 0; acc.gb = ((snc ? acc.gb || 0 : 0) + sum * sn) | 0;
      // the sums trail by one term: each clock adds the previous clock's products, so a burst's last term waits
      // in the pipeline and lands on the first clock of the next burst (P2 Knowledge Base, getxacc: EF-070)
      acc.X = (acc.X + (acc.pa || 0)) | 0; acc.Y = (acc.Y + (acc.pb || 0)) | 0;
      acc.pa = acc.ga; acc.pb = acc.gb;
      if (t >= s.start + DDS_SNC) acc.snc = s.snc;
      acc.h.push([t + DDS_ACC, acc.X, acc.Y]); if (acc.h.length > 512) acc.h.splice(0, 256);
    }
  }
  this.xFlushing = was;
  if (s.ddsT > end && end !== Infinity && !s.cleared) {
    if (s.dacOn && (!s.continued || s.stopped)) ev.push([end + XOUT + lag, c, 0, 0, null]);
    s.cleared = true; s.done = true;
  }
};
// GETXACC: the X / Y sums since the last GETXACC, as they stood at clock t
P2.prototype.xAcc = function (c, t) {
  this.xFlush(t + DDS_ACC + this.pinLag() + XOUT);
  const acc = c.xacc; if (!acc) return [0, 0];
  let X = acc.bx || 0, Y = acc.by || 0;
  for (const e of acc.h) if (e[0] <= t) { X = e[1]; Y = e[2]; }
  const r = [(X - (acc.bx || 0)) >>> 0, (Y - (acc.by || 0)) >>> 0];
  // the clear acts only during a Goertzel burst (a DDS command with inputs enabled running): read idle, or during
  // any other mode, GETXACC returns the live sums and clears nothing (P2 Knowledge Base, getxacc erratum E4)
  const s = c.stream, burst = s && s.kind === 'dds' && ((s.imm >>> 12) & 15) && s.start <= t && (s.cut === undefined || t < s.cut) && t <= s.end;
  if (burst || GETXACC_ALWAYS) { acc.bx = X; acc.by = Y; }
  return r;
};
// ── streamer (cog_xfr.sv): XINIT starts a command at once; XZERO/XCONT go into a one-command buffer (stalling
// while it is full) and start when the running command's last NCO rollover comes (XZERO restarts the NCO, XCONT
// carries its phase on). A command's NCO starts at the frequency value on the clock after XINIT/the handover (T),
// adds the frequency each clock, and each rollover (bit 31) is a sample; the command ends on its count'th
// rollover. Events: XRO on every rollover while running, XMT when a buffered command moves in, XFI when the
// streamer stops. Only pin-capture modes move data (into hub through the FIFO); other modes keep the timing only.
const ROLL = 2 ** 31;
const XMT_LAG = envN('P2_XMT_LAG', 3), XFI_LAG = envN('P2_XFI_LAG', 2), XRO_LAG = envN('P2_XRO_LAG', 1), XIDLE = envN('P2_XIDLE', 1), XFRQ_LAG = envN('P2_XFRQ_LAG', 1);
// (POLL / J / JN clear the XMT and XRO traps up to their own clock: an event seen the clock after stays - bench74,
// bench75; the other events clear a clock further: evClr)
const XEV_CLR = envN('P2_XEV_CLR', 0);
// the clock of a command's k-th rollover (k >= 1)
// (the NCO adds frq, the cog's frequency register, every clock, so a SETXFRQ - or a SETQ'd XZERO / XCONT's frequency
// loaded as it starts - changes a running command's rate at once: the stream's NCO is piecewise, a segment per rate.
// The stream itself is the first segment { T, init, f } (its sum is init + (x - T - 1) * f at clock x); s.segs holds
// the later ones, each { T, init, f, kB, k }: its sum at clock x is kB * 2^31 + init + (x - T - 1) * f, from clock T + 1
// on, and it times the rollovers from the k'th (absolute: kOff counts a continued command's earlier ones) on)
const xRoll = (s, k) => {
  const kk = k + s.kOff; let g = s;
  if (s.segs) for (let i = s.segs.length - 1; i >= 0; i--) if (s.segs[i].k <= kk) { g = s.segs[i]; break; }
  return g.T + Math.max(1, Math.ceil(((kk - (g.kB || 0)) * ROLL - g.init) / g.f) + 1);
};
P2.xRoll = xRoll;
// the segment whose rate is in the NCO's sum at clock x (the one the clock's addition used)
const xSegAt = (s, x) => { let g = s; if (s.segs) for (const q of s.segs) if (q.T + 1 <= x) g = q; return g; };
// the NCO's sum at clock x: [rollovers so far, nco[30:0]] (x may be T: the sum before the first addition)
const xNcoAt = (s, x) => {
  const g = xSegAt(s, x), R = 2147483648n, A = BigInt(g.init >>> 0) + BigInt(x - g.T - 1) * BigInt(g.f >>> 0) + 4n * R;
  return [(g.kB || 0) + Number(A / R) - 4, Number(A % R)];
};
P2.xNcoAt = xNcoAt; P2.xSegAt = xSegAt;
// a new rate f from the addition into clock tf + 1 on
const xSegAdd = (s, tf, f) => {
  s.nk = -1;                                            // (the samples' clocks move)
  if (s.segs) s.segs = s.segs.filter(q => q.T + 1 < tf);
  const [kB, init] = xNcoAt(s, tf);
  (s.segs || (s.segs = [])).push({ T: tf - 1, init, f, kB, k: kB + 1 });
};
P2.RND_COG = RND_COG; P2.RND_PIN_INV = [RND_PIN_INV0, RND_PIN_INV1];   // (the generator's taps: tests/silicon.js reads bench58 with them)                                          // (for copies of the simulator: p2sim-worker.js cloneSim)
P2.prototype.xMake = function (c, D, T, prev, zero, S = 0) {
  const mode = D >>> 28, cfg = (D >>> 16) & 15, count = (D & 0xFFFF) === 0xFFFF ? Infinity : D & 0xFFFF;
  // frq above $8000_0000: nco = {0, nco[30:0]} + frq keeps 32 bits, so a rollover (bit 31) is a clock where the low
  // 31 bits' sum does NOT carry - the same clocks as a carry of the complement phase stepping by $1_0000_0000 - frq.
  // The command is kept in that form (hi): $C000_0000 rolls over every 2nd clock (bench87: 16 samples in 39 clocks
  // with the instructions around them; the simulator counted 1.5 a clock)
  const fr = c.xfrq >>> 0 || 1, hi = fr > 0x80000000, f = hi ? 0x100000000 - fr : fr;
  // XCONT keeps the running NCO: its rollovers continue the previous command's
  let init = hi ? 0x7FFFFFFF + f : f;
  // (XCONT to an idle streamer: the NCO held its phase since the last command's last rollover, nco[30:0], and goes on
  // from there: cog_xfr.sv's nco = {1'b0, nco[30:0]} + frq; bench71)
  if (!prev && !zero) {
    const h = c.xhist, last = h && h.length ? h[h.length - 1] : null;
    if (last && last.count && last.end !== Infinity && last.end <= T) { const lo = xNcoAt(last, Math.max(last.T + 1, last.end))[1]; init = (last.hi !== hi ? 0x7FFFFFFF - lo : lo) + f; }
  }
  // Every property a command ever gets, from the start and in one order (as Cog and P2: "one shape"). They used to
  // be added as each mode needed them, a dozen different shapes, and every read of one in xFlush / xSample went
  // through the engine's slow lookup - once a sample now that run flushes before each instruction (v96: an HDMI
  // driver ran a third slower until this). xk: 1 XINIT, 2 XZERO, 3 XCONT, ran: a command ran into it (set by the
  // caller); nk / nt: the sample xFlush left waiting and its clock
  const cont = !!(prev && !zero);
  const s = { T: cont ? prev.T : T, init: cont ? prev.init : init, f: cont ? prev.f : f, kOff: cont ? prev.kOff + prev.count : 0, segs: cont && prev.segs ? prev.segs.slice() : undefined,
    D, count, start: T, S: S >>> 0, xk: 0, ran: false, nk: -1, nt: 0, end: 0, tick: undefined, at: undefined, t0: 0,
    mod: undefined, imm: undefined, kind: undefined, lutBase: undefined, b: undefined, rgb: undefined, out: undefined, alt: undefined, shl: undefined, rol: undefined, reg: undefined, outs: undefined, k: undefined, dacOn: undefined,
    capK: 0, hi: false, lastDat: undefined, lastDac: undefined, lastDacW: undefined, done: undefined, cleared: undefined, continued: undefined, contOff: undefined, cut: undefined, stopped: undefined,
    snc: undefined, inBase: undefined, ddsT: undefined, ph: undefined, pw: undefined, scp: undefined, width: undefined, base: undefined };
  s.hi = cont ? !!prev.hi : hi;
  // (an XCONT goes on at the rate frq has as it starts: a SETQ'd one's, or a SETXFRQ's since the last segment began)
  if (cont && xSegAt(s, T + 1).f !== f) xSegAdd(s, T, f);
  s.end = count === Infinity ? Infinity : count ? xRoll(s, count) : T;   // clock of the last rollover
  s.tick = k => k === 0 ? T : xRoll(s, k);                              // the clock each sample is taken
  s.at = k => k === 0 ? T + 1 : xRoll(s, k) + 1;                        // capture: sample k is registered a clock later
  s.t0 = T + 1;
  if (mode < 0xC && count) this.xOutSetup(s, D, S);
  if (mode === 0xF && (cfg & 7) === 7 && count) this.ddsSetup(s, D, S);
  // the streamer, pins to hub (XINIT / XZERO / XCONT with the write bit): the capture is finished lazily, when the cog
  // next looks (WAITXFI, POLLXFI / JXFI) or runs past the end, by reading back each sample's IN levels
  if (mode >= 0xC && ((D >>> 23) & 1) && count) {                       // pins -> hub capture
    let width = 0;
    if (mode === 0xC) width = 1; else if (mode === 0xD) width = 2;
    else if (mode === 0xE) width = cfg === 15 ? 16 : [6, 7, 14].includes(cfg) ? 8 : 4;
    else if (cfg === 0) width = 16; else if (cfg === 1) width = 32;
    else if (cfg >= 2 && cfg <= 6) {                                     // the scope / ADC modes: the cog's scope bus
      width = [8, 16, 16, 32, 32][cfg - 2];                               // (S[1:0] picks the byte / S[1] the word),
      s.scp = cfg; s.pw = [0, 8, 0, 16, 0][cfg - 2];                       // under 8p1a / 16p2a the pins' 8 / 16 bits
    }
    if (width) {
      this.capAny = true;
      s.width = width; s.alt = (D >>> 16) & 1 && width < 8;
      s.base = width >= 8 ? ((D >>> 20) & 7) << 3 : width === 4 ? ((D >>> 19) & 15) << 2 : width === 2 ? ((D >>> 18) & 31) << 1 : (D >>> 17) & 63;
      // (a pin capture mode with DAC channels selected drives them with each sample, as the output modes do with
      // theirs: cog_xfr.sv; bench90 capture-dac on silicon. kind 'cap': xFlush / xSample make the DAC words)
      if (!s.scp && ((D >>> 24) & 15)) { s.kind = 'cap'; s.mod = D >>> 16; s.imm = S >>> 0; s.b = width; s.out = false; s.shl = 0; s.rol = 0; s.reg = 0; s.k = 0; s.outs = []; s.D = D >>> 0; s.dacOn = true; }
    }
  }
  return s;
};
// bring the streamer up to clock t: start a buffered command whose time has come
P2.prototype.xAdv = function (c, t) {
  while (c.xq && c.xq.startAt <= t) {
    const q = c.xq; c.xq = null; this.xDue = -Infinity; c.xDueC = -Infinity;
    if (q.frq !== undefined) c.xfrq = q.frq;           // (SETQ + XZERO / XCONT: frq loads from the buffer as it starts)
    const prev = c.stream && c.stream.end === q.startAt ? c.stream : null;
    if (c.stream) { this.streamFinish(c, q.startAt); }
    const s = this.xMake(c, q.D, q.startAt, prev, q.zero, q.S); s.xk = q.zero ? 2 : 3; s.ran = !!prev;
    if (prev) { prev.continued = true; prev.contOff = !(s.out || s.dacOn); }   // (contOff: the next command drives neither pins nor DACs)
    xHist(c, s);
    c.xmtT = q.startAt + XMT_LAG; (c.xmtList || (c.xmtList = [])).push(c.xmtT); if (c.xmtList.length > 8) c.xmtList.shift();
    c.stream = s.count ? s : null;
  }
};
// the streamer's commands: kept until their output has been flushed (an HDMI field runs thousands of them
// between flushes), then only the last eight
function xHist(c, s) {
  const h = c.xhist || (c.xhist = []);
  h.push(s);
  let k = 0; while (h.length - k > 8 && (h[k].done || h.length - k > 4096)) k++;
  if (k) { h.splice(0, k); c.xh0 = Math.max(0, c.xh0 - k); }
}
P2.prototype.xCmd = function (c, kind, D, qf, S = 0) {
  const r = this.xCmd1(c, kind, D, qf, S);
  this.xLog(c, c.t, kind === 'XINIT' ? 1 : kind === 'XZERO' ? 2 : 3, D, S, c.q, qf, r - 2);
  return r;
};
P2.prototype.xCmd1 = function (c, kind, D, qf, S = 0) {
  const t = c.t;
  this.xDue = -Infinity; c.xDueC = -Infinity;          // (a new command: the next flush finds what is due again)
  this.xAdv(c, t);
  if (kind === 'XINIT') {
    if (qf) c.xfrq = c.q >>> 0;
    if (c.xq) { c.xmtT = t + 1 + XMT_LAG; (c.xmtList || (c.xmtList = [])).push(c.xmtT); if (c.xmtList.length > 8) c.xmtList.shift(); }   // (a buffered command thrown away: the buffer emptied, XMT - bench87)
    c.xq = null;
    for (const o of c.xhist || []) if (!o.done) o.cut = t + 1;   // the new command takes over at once
    if (c.stream) this.streamFinish(c, t + 1);
    const s = this.xMake(c, D, t + 1, null, true, S); s.xk = 1;
    xHist(c, s);
    c.stream = s.count ? s : null;
    return 2;
  }
  // XZERO/XCONT: wait while the buffer is full (until its command starts), then fill it
  let stall = 0;
  if (c.xq) { stall = Math.max(0, c.xq.startAt - t); this.xAdv(c, c.xq.startAt); }
  const now = t + stall;
  const run = c.stream && c.stream.end >= now + 1 ? c.stream : null;
  // (an idle streamer: it starts as XINIT does, a clock after the instruction; cog_xfr.sv's go is high with cnt = 0,
  // bench71 on silicon; it was now + 2 before v83)
  c.xq = { D, S, zero: kind === 'XZERO', startAt: run ? run.end : now + XIDLE, frq: qf ? c.q >>> 0 : undefined };
  return 2 + stall;
};
// SETXFRQ: frq takes the value at once (cog_xfr.sv), so the running command's NCO adds it from clock t + XFRQ_LAG + 1
// on - its remaining rollovers, its end and a buffered command's start move (bench74)
P2.prototype.xSetFrq = function (c, t, f) {
  const tf = t + XFRQ_LAG;
  this.xDue = -Infinity; c.xDueC = -Infinity;
  this.xAdv(c, tf - 1);                                // (a command starting by then starts at the old rate)
  const s = c.stream;
  if (s && s.count && s.end > tf && tf > s.T && xSegAt(s, tf + 1).f !== (f || 1)) {
    const old = s.end;
    xSegAdd(s, tf, f || 1);
    s.end = s.count === Infinity ? Infinity : xRoll(s, s.count);
    if (c.xq && c.xq.startAt === old) c.xq.startAt = s.end;
  }
  c.xfrq = f;
};
P2.prototype.fireX = function (c, code, a, b) {
  this.xAdv(c, b);
  const hist = c.xhist || [];
  let best = Infinity;
  if (code === 10) { for (const t of c.xmtList || []) if (t > a && t <= b) { best = t; break; } }
  else if (code === 11) {                              // the streamer stops: the last rollover of a command nothing follows
    for (const s of hist) {
      // (cut short: an XSTOP - or an XINIT with no count - of a running command is the streamer stopping, XFI
      // (cog_xfr.sv; bench87: POLLXFI 20 clocks after XSTOP reads 1); a command another one took over from has none)
      if (s.cut !== undefined && s.count && (s.end === Infinity || s.cut <= s.end)) { if (s.stopped) { const t = s.cut + XFI_LAG; if (t > a && t <= b) best = Math.min(best, t); } continue; }
      // (a command with a count of 0 on an idle streamer is nothing: no XFI - bench100 count0)
      if ((s.count || s.ran) && !s.continued && s.end !== Infinity && !(c.xq && c.xq.startAt <= s.end)) {
        const t = s.end + 1 + XFI_LAG;
        if (t > a && t <= b) best = Math.min(best, t);
      }
    }
  } else if (code === 12) {                            // a rollover while running
    for (const s of hist) {
      if (!s.count) continue;
      // first k with xRoll(s, k) + XRO_LAG + 1 > a
      let lo = 1, hi = s.count === Infinity ? 2 ** 40 : s.count;
      if (xRoll(s, hi) + XRO_LAG + 1 <= a) continue;
      while (lo < hi) { const m = Math.floor((lo + hi) / 2); if (xRoll(s, m) + XRO_LAG + 1 > a) hi = m; else lo = m + 1; }
      if (s.cut !== undefined && xRoll(s, lo) >= s.cut) continue;   // (no rollovers once it is stopped or replaced: bench87)
      const t = xRoll(s, lo) + XRO_LAG + 1;
      if (t <= b) best = Math.min(best, t);
    }
  }
  return best;
};
P2.prototype.streamFinish = function (c, upto) {
  const s = c.stream;
  if (!s) return;
  this.xFlush(upto);
  c.stream = null;
  if (!s.width) return;
  // (an XCONT / XZERO stalled on the full buffer finishes the running command at its end, in the future: the other
  // cogs haven't run there yet, so the pins - and the scope pins' inputs - aren't known. Written when this cog runs
  // on (step: xFinDrain), in order)
  if (upto > this.now || c.xFin.length) { c.xFin.push([s, upto]); return; }
  this.xCapture(c, s, upto);
};
// A capture's samples go to hub as they are taken (through the FIFO, a few clocks on), not when the command is
// finished with: until v110 a program that read its buffer after a timed wait, from another cog, or on JXFI / an XFI
// interrupt found nothing there, and GETPTR had not moved (bench87: 16 bytes in, GETPTR + 16, 600 clocks after XINIT).
// Called before each instruction while any cog captures: every sample registered CAP_HUB clocks before clock t.
P2.CAP_HUB = envN('P2_CAP_HUB', 6);
P2.prototype.capSync = function (t) {
  let any = false;
  for (const c of this.cogs) { const s = c.stream; if (c.xFin.length) any = true; if (!s || !s.width) continue; any = true; if (!c.xFin.length) this.xCapture(c, s, Math.min(t - P2.CAP_HUB, s.cut !== undefined ? s.cut : Infinity)); }
  this.capAny = any;
};
P2.prototype.xFinDrain = function (c) { while (c.xFin.length && c.xFin[0][1] <= this.now) { const [s, upto] = c.xFin.shift(); this.xCapture(c, s, upto); } };
P2.prototype.xCapture = function (c, s, upto) {
  let n = s.capK; while (n < s.count && s.at(n) <= upto) n++;
  if (upto >= s.end) n = s.count;
  if (n <= s.capK) return;
  // (the FIFO must be in write mode, WRFAST: in read mode a capture writes nothing and the pointer stays -
  // cog_mem.sv put_ok; bench100 cap-rdmode. It wrote anyway until v114)
  if (!c.fifoW) { s.capK = n; return; }
  const pins = (t, w) => { let v = 0; for (let i = 0; i < w; i++) v |= this.inAt((s.base + i) & 63, t) << i; return v >>> 0; };
  const sample = !s.scp ? t => pins(t, s.width) : t => {                // (cog_xfr.sv wflx: scp1 / scp2 / scp4)
    const b = this.scpSig(c, t + SCP_XFR), w2 = s.S & 2 ? b >>> 16 : b & 0xFFFF, w1 = s.S & 1 ? w2 >>> 8 : w2 & 255;
    const sc = s.scp === 2 || s.scp === 3 ? w1 : s.scp === 6 ? b : w2;
    return (s.pw ? (sc << s.pw | pins(t, s.pw)) : sc) >>> 0;
  };
  // (v108: the bytes go through the FIFO, so WRFAST's block count wraps them as it wraps WFBYTE's - they ran on
  // through hub RAM; the wrap, and its FBW event, at the sample's clock)
  const wrap = c.ff && c.ff.len && c.ff.write;
  const adv = (size, t) => { if (!wrap) { c.fifo = (c.fifo + size) & 0xFFFFF; return; } const t0 = c.t; c.t = t; this.fifoUse(c, size); c.t = t0; };
  if (s.width >= 8) {
    const size = s.width / 8;
    for (let k = s.capK; k < n; k++) { const v = sample(s.at(k)); if (size === 1) this.wrB(c.fifo, v); else if (size === 2) this.wrW(c.fifo, v); else this.wrL(c.fifo, v); adv(size, s.at(k)); }
    s.capK = n;
    return;
  }
  const per = 8 / s.width;
  let k = s.capK;
  for (; k + per <= n; k += per) {
    let b = 0;
    for (let i = 0; i < per; i++) b |= sample(s.at(k + i)) << ((s.alt ? per - 1 - i : i) * s.width);
    this.wrB(c.fifo, b); adv(1, s.at(k + per - 1));
  }
  s.capK = k;
};
// ── Smart pin internals, bit for bit: a port of pin.sv and its six mode modules (pin_mod / pin_mtr / pin_snc /
// pin_scp / pin_usb / pin_ser.sv). Every smart pin has one pool of state registers, shared by all its modes: sq[15:0],
// xq[31:0], yq[31:0], zq[31:0] and the A / B input histories a[1:0], b[1:0] (116 bits), plus the mode word wq, the
// A / B filters and the IN / C,Z,R result registers. The mode picks the module that reads and writes the pool, and
// the module gives each bit range its own name (pin_ser's sq[11:6] is "pos", pin_snc's xq[26:0] is "inta"). The
// simulator itself keeps closed forms per mode (sp.wv, sp.im, sp.snc, ...); this port is what the Smart pin window
// replays for one pin, clock by clock, to show the registers by their Verilog names. PinRtl.step is one clock edge.
const PinRtl = (() => {
  const st = () => ({ t: 0, wq: 0, dirq: 0, outq: 0, fax: 0, fbx: 0, fa: 0, fb: 0, sq: 0, xq: 0, yq: 0, zq: 0, a: 0, b: 0, pin_in: 0, c: 0, r: 0, out: 0, sig: 0, upd: 0, ain: 0, bin: 0, rnd: 0 });
  const io = () => ({ sd: 0, xh: 0, xl: 0, xd: 0, yh: 0, yl: 0, yd: 0, zh: 0, zl: 0, zd: 0, out: 0, signal: 0, update: 0, c: 0, r: 0 });
  const bits = s => parseInt(s.replace(/_/g, ''), 2) >>> 0;
  const lo16 = v => v & 0xFFFF, hi16 = v => v >>> 16;
  // pin_mtr's pt table (m[2:0] picks a row, {b, a} a 2-bit z delta in it), as in the source
  const PT = ((l) => l.reverse().map(bits))(['00_11_00_11__01_00_01_00__00_11_00_11__01_00_01_00', '00_00_01_00__00_00_01_00__11_11_00_11__00_00_01_00',
    '00_00_01_00__00_00_01_00__00_00_11_00__00_00_11_00', '00_00_01_00__00_00_01_00__00_00_00_00__00_00_00_00', '00_01_11_00__11_00_00_01__01_00_00_11__00_11_01_00',
    '00_01_11_00__11_00_00_01__01_00_00_11__00_11_01_00', '00_01_11_00__11_00_00_01__01_00_00_11__00_11_01_00', '00_01_11_00__11_00_00_01__01_00_00_11__00_11_01_00']);   // (listed pt[7] first)
  const rev14 = v => { let r = 0; for (let i = 0; i < 14; i++) r |= ((v >>> i) & 1) << (13 - i); return r; };
  const M27 = 0x7FFFFFF;
  // pin_mod: repository, DAC noise / dither / PWM, pulse / transition, NCO, PWM
  function mod(o, reset, m, wx, wy, wd, s) {
    const { sq, xq, yq, zq, a, b } = s, mm = m & 15, d4 = m >>> 4, s0 = sq & 1, a0 = a & 1, b0 = b & 1, m1 = (m >>> 1) & 1;
    const dat = !d4 && mm < 4, dac = !!d4 && mm < 4, tra = (mm >>> 1) === 2, nco = (mm >>> 1) === 3, pwm = mm >= 8;
    const tra_pls = mm === 4, tra_edg = mm === 5, pwm_tri = pwm && !(mm & 3), pwm_vi = pwm && !!(mm & 2);
    const pwm_top = lo16(zq) === hi16(zq), pwm_bot = lo16(zq) === 1, tra_more = zq >= 1, tra_last = zq === 1;
    const trig = !reset && hi16(xq) === 1;
    const next = dat && s0 || dac && trig || tra_pls && trig && !tra_more && s0 || tra_edg && trig && tra_last || nco && trig && s0 ||
      pwm && trig && pwm_top && (!pwm_tri || s0) && !(m1 && a0);
    const step = dac || tra && trig && tra_more || nco && trig || pwm && trig && !(pwm_tri && !s0 && pwm_bot) && !(pwm_top && m1 && a0);
    const add = nco ? yq : ((tra ? 0xFFFF0000 : 0) | (tra || pwm_tri && !s0 ? 0xFFFE : 0) | (a0 || tra || pwm ? 1 : 0)) >>> 0;
    const sum = zq + add, sm = sum >>> 0, c32 = sum >= 4294967296 ? 1 : 0;
    o.sd = dat && !reset && wx || tra_pls && !reset && (!s0 ? trig && tra_more : !(trig && !tra_more)) || tra_edg && !reset && (!!s0 !== (trig && tra_more)) ||
      nco && !reset && !!c32 || pwm_tri && !reset && (!s0 ? trig && pwm_bot : !(trig && pwm_top)) || pwm_vi && (!reset && !next && s0 || b0) ? 1 : 0;
    o.xh = !dat; o.xl = wx && !dat; o.xd = (((reset || trig ? lo16(xq) : (hi16(xq) - 1) & 0xFFFF) << 16) | lo16(wd)) >>> 0;
    o.yh = wx && tra_pls || wy && nco || (reset || next) && (dac || pwm); o.yl = wy && !dat;
    o.yd = (((wx && tra_pls || wy && nco ? hi16(wd) : lo16(yq)) << 16) | lo16(wd)) >>> 0;
    o.zh = reset && (dac || tra) || next && dac || wx && (dat || nco || pwm) || wy && tra || step && !pwm;
    const zdh = reset && (dac || tra) || next && dac ? 0 : wx && (dat || nco || pwm) || wy && tra ? hi16(wd) : hi16(sm);
    o.zl = reset && !dat && !pwm || next && dac || wx && nco || (reset || next) && pwm || wx && dat || wy && tra || step;
    const zdl = reset && !dat && !pwm || next && dac || wx && nco ? (dac && a0 ? 1 : 0) : (reset || next) && pwm ? (pwm_tri ? hi16(zq) : 1) : wx && dat || wy && tra ? lo16(wd) : lo16(sm);
    o.zd = ((zdh << 16) | zdl) >>> 0;
    o.out = !reset && (tra_pls && s0 && hi16(xq) > hi16(yq) || tra_edg && s0 || nco && (m & 1 ? c32 : sm >>> 31) || pwm && hi16(yq) >= lo16(zq) && !(pwm_vi && s0)) ? 1 : 0;
    o.signal = o.update = next ? 1 : 0; o.c = zq >>> 31; o.r = zq;
  }
  // pin_mtr: A / B counting and measurement, state / edge timing
  function mtr(o, reset, m, wx, wy, wd, s) {
    const { sq, xq, yq, zq, a, b } = s, mm = m & 15, m0 = m & 1;
    const xz = xq === 0, yz = yq === 0, yo = yq === 1;
    const msr = mm >= 8, tms = mm <= 1, tmh = mm === 2, tme = mm >= 3 && mm <= 7;
    const tmd = (sq >>> 6) & 1, tma = (sq >>> 5) & 1, tmc = (sq >>> 2) & 7, msd = sq & 3;
    const pi = ((m >>> 1) & 3) === 3 && !(tmc & 1) ? a : (b << 2) | a, msd_new = (PT[m & 7] >>> (pi * 2)) & 3;
    const ea = (a ^ (a >>> 1)) & 1, eb = (b ^ (b >>> 1)) & 1;
    const msr_set_y = msr && yo && !xz, msr_cont = msr && xz;
    const tms_clr_z = tms && !!ea, tms_done = tms && (!m0 ? !!ea : a === 2);
    const tmh_go = tmc & 2 ? !!ea : tmc & 1 ? a === 1 : !!(a & 1);
    const tc2 = !!(tmc & 4);
    const tmh_set_y = !tc2 ? tmh && tmh_go && yo : tmh && (tmh_go || yz);
    const tmh_dec_y = !tc2 ? tmh && tmh_go : tmh, tmh_clr_z = !tc2 ? tmh_set_y : tmh && tmh_go, tmh_inc_z = tmh;
    const tmh_done = !tc2 ? tmh_set_y : tmh && yz, tmh_cont = tc2 && tmh;
    const tml = !(tmc & 2) ? a === 1 : !!ea, tmt = !(tmc & 1) ? b === 1 : !!eb;
    const tma_new = reset ? 0 : !tma ? (tml ? 1 : 0) : (!(tmt && !tml) ? 1 : 0);
    const tme_lead = !tma && tml || !!tma && tmt && tml;
    const tmd_new = tme_lead ? a & 1 : tmd;
    const tme_state = tme_lead || !!tma && (a & 1) === tmd;
    const tme_set_y = tme && !!tma && tmt && yo;
    const tme_dec_y = (m & 7) <= 4 ? tme && !!tma && tmt : tme && !yo;
    const m3 = m & 7;
    const tme_inc_z = tme && (m3 === 3 && !!tma_new || m3 === 4 && tme_state || m3 === 5 && !!tma_new || m3 === 6 && tme_state || m3 === 7 && tme_lead);
    const set_y = msr_set_y || tmh_set_y || tme_set_y, dec_y = msr || tmh_dec_y || tme_dec_y;
    const clr_z = msr_set_y || tms_clr_z || tmh_clr_z || tme_set_y, inc_z = tms || tmh_inc_z || tme_inc_z;
    const done = msr_set_y || tms_done || tmh_done || tme_set_y, cont = msr_cont || tmh_cont;
    o.sd = (tmd_new << 6) | (tma_new << 5) | ((wy ? wd & 7 : tmc) << 2) | msd_new;
    o.xh = o.xl = wx; o.xd = wd >>> 0;
    o.yh = o.yl = 1; o.yd = reset || set_y ? xq : (yq - (dec_y ? 1 : 0)) >>> 0;
    o.zh = o.zl = 1; o.zd = ((reset || clr_z ? 0 : zq) + (msr ? (msd & 2 ? (0xFFFFFFFE | (msd & 1)) >>> 0 : msd & 1) : (inc_z && !(zq >>> 31) ? 1 : 0))) >>> 0;
    o.out = 0; o.signal = !reset && done ? 1 : 0; o.update = reset || cont || done ? 1 : 0;
    o.c = tms && !m0 ? (a >>> 1) & 1 : zq >>> 31; o.r = zq;
  }
  // pin_snc: SINC2 / SINC3 / raw bitstream (the ADC filter)
  function snc(o, reset, m, wx, wy, wd, s) {
    const { sq, xq, yq, zq, a, b } = s, mode = (sq >>> 14) & 3, reload = sq & 0x3FFF;
    const cntr = ((mode === 3 ? 0 : (zq >>> 27)) << 9) | ((yq >>> 27) << 4) | ((xq >>> 27) & 15);
    const inta = xq & M27, intb = yq & M27, intc = zq & M27, a1 = (a >>> 1) & 1;
    const mode_new = wx ? (wd >>> 4) & 3 : mode;
    const reload_new = wx ? (1 << (wd & 15)) & 0x3FFF : wy && mode ? wd & 0x3FFF : reload;
    const go = m & 1 ? b === 1 : true, done = go && cntr === 1;
    const cntr_new = reset || done ? reload : (cntr - 1) & 0x3FFF;
    const inta_new = (inta + (a1 && !mode ? rev14(reload) : a1)) & M27;
    const intb_new = mode & 2 ? (intb + inta) & M27 : done ? intc : intb;
    const intc_add = mode & 2 ? intb : inta, intc_new = done ? intc_add : (intc + intc_add) & M27;
    const sample = (intc - intb + 0x800) & M27;
    o.sd = (mode_new << 14) | reload_new;
    o.xh = o.xl = o.yh = o.yl = o.zh = o.zl = reset || go;
    o.xd = (((cntr_new & 15) << 27) | inta_new) >>> 0; o.yd = ((((cntr_new >>> 4) & 31) << 27) | intb_new) >>> 0;
    o.zd = mode === 3 ? ((a1 << 31) | (zq >>> 1)) >>> 0 : ((((cntr_new >>> 9) & 31) << 27) | intc_new) >>> 0;
    o.out = 0; o.signal = o.update = done ? 1 : 0; o.c = 0;
    o.r = !mode ? (((zq >>> 27) << 27) | (sample >>> 12)) >>> 0 : zq;
  }
  // pin_scp: scope (a 70-bit tap line, a windowed filter, the trigger)
  const TAPS = [[0, 1, 3, -11, -13, -14, -15, -16, -18, 26, 28, 29], [0, 2, 5, -11, -14, -16, -30, -32, -35, 41, 44, 46], [0, 2, 5, -13, -16, -18, -51, -53, -56, 64, 67, 69]];
  const tapBit = (s, i) => i === 0 ? s.a & 1 : i <= 32 ? (s.yq >>> (i - 1)) & 1 : i <= 48 ? (s.xq >>> (16 + i - 33)) & 1 : i <= 64 ? (s.sq >>> (i - 49)) & 1 : (s.zq >>> (19 + i - 65)) & 1;
  function scp(o, reset, m, wx, wy, wd, s) {
    const { sq, xq, yq, zq, a } = s;
    const level_b = (xq >>> 10) & 63, level_a = (xq >>> 2) & 63, filt = xq & 3, armed = (zq >>> 18) & 1;
    const inta = (zq >>> 11) & 127, intb = ((zq & 255) << 3) | ((zq >>> 8) & 7);
    let ny = ((yq << 1) | (a & 1)) >>> 0, nx = ((xq >>> 15) & 0xFFFE) | (yq >>> 31), ns = ((sq << 1) & 0xFFFF) | ((xq >>> 31) & 1), nz = (((zq >>> 19) << 1) & 31) | (sq >>> 15);
    if (reset) { ny = (ny & 0xAAAAAAAA) >>> 0; nx &= 0xAAAA; ns &= 0xAAAA; nz &= 0x0A; }
    let delta = 0; for (const k of TAPS[filt & 2 ? 0 : filt & 1 ? 1 : 2]) delta += k < 0 || Object.is(k, -0) ? -tapBit(s, -k) : tapBit(s, k);
    const sx7 = inta & 64 ? inta - 128 : inta;
    const inta_new = reset ? 0 : (inta + delta) & 127;
    const intb_new = reset ? 0 : (intb + (filt & 2 ? sx7 * 4 : filt & 1 ? sx7 * 2 : sx7)) & 0x7FF;
    const armed_new = reset ? 0 : ((level_a > level_b ? 1 : 0) ^ ((intb >>> 5) < (armed ? level_b : level_a) ? 1 : 0));
    o.sd = ns; o.xh = 1; o.xl = wx; o.xd = ((nx << 16) | lo16(wd)) >>> 0;
    o.yh = o.yl = 1; o.yd = ny; o.zh = o.zl = 1;
    o.zd = ((nz << 19) | (armed_new << 18) | (inta_new << 11) | ((intb_new & 7) << 8) | (intb_new >>> 3)) >>> 0;
    o.out = 0; o.signal = !reset && armed && !armed_new ? 1 : 0; o.update = 1; o.c = armed; o.r = zq & 255;
  }
  // pin_usb (the even pin of the pair holds all of it; the odd pin only passes its output and IN)
  function usb(o, reset, m, wx, wy, wd, s, odd) {
    if (odd) { o.sd = 0; o.xh = o.xl = o.yh = o.yl = o.zh = o.zl = 0; o.out = 0; o.signal = 0; o.update = 0; o.c = 0; o.r = 0; return; }
    const { sq, xq, yq, zq, a, b } = s;
    const rphs = (sq >>> 5) & 7, rmsb = (sq >>> 4) & 1, updt = (sq >>> 3) & 1, rclk = (sq >>> 2) & 1, tful = (sq >>> 1) & 1, tclk = sq & 1;
    const nco = hi16(xq), host = (xq >>> 15) & 1, fspd = (xq >>> 14) & 1, nco_add = xq & 0x3FFF;
    const tmod = yq >>> 28, tone = (yq >>> 25) & 7, tdat = (yq >>> 18) & 127, tout = (yq >>> 16) & 3, tbuf = yq & 255;
    const rmod = zq >>> 28, rone = (zq >>> 25) & 7, rdat = (zq >>> 18) & 127, rpre = (zq >>> 16) & 3, rsta = zq & 255;
    let rbuf = (zq >>> 8) & 255;
    const nco_new = (nco + nco_add) & 0xFFFF, tclk_new = (nco >>> 15) && !(nco_new >>> 15) ? 1 : 0;
    const resync = ((a ^ (a >>> 1)) | (b ^ (b >>> 1))) & 1;
    const rphs_new = resync ? nco >>> 13 : rphs, rmsb_new = (((nco >>> 13) - rphs_new) & 4) ? 1 : 0, rclk_new = !rmsb && rmsb_new ? 1 : 0;
    const tstu = tone === 6;
    const tful_new = reset ? 0 : wy ? 1 : tful && !(tclk && (tmod <= 3 || !tstu && tmod === 15)) ? 1 : 0;
    const tmod_inc = (tmod + 1) & 15;
    const tmod_new = reset ? 0 : tmod <= 3 ? (!tful ? tmod : tbuf & 128 ? 8 : tbuf & 4 ? 5 : 3 & tbuf) : tmod <= 7 ? 7 & tmod_inc : tstu ? tmod : tmod !== 15 ? tmod_inc : tful ? 8 : 5;
    const tbit = tstu ? 0 : tmod_new === 8 ? tbuf & 1 : tdat & 1;
    const tone_new = !tbit ? 0 : (tone + 1) & 7;
    const tdat_new = tmod_new === 8 ? tbuf >>> 1 : tstu ? tdat : (tdat & 64) | (tdat >>> 1);
    const tout_new = tmod_new <= 3 ? tmod_new & 3 : tmod_new <= 7 ? ((tmod_new & 3) === 3 ? 2 : 0) | 1 : 2 | (((tmod <= 3 || (tout & 1)) ? 1 : 0) ^ (tbit ? 0 : 1));
    const outp = (reset ? 255 : 0) | (tout === 0 && host ? 0b00000010 : 0) | (tout === 0 && !host ? ((fspd ? 2 : 1) << 6) | 0b001111 : 0) | (tout === 2 ? (fspd ? 1 : 2) << 6 : 0) | (tout === 3 ? (fspd ? 2 : 1) << 6 : 0);
    const rpre_new = resync ? (((b >>> 1) & 1) << 1) | ((a >>> 1) & 1) : ((b & 1) << 1) | (a & 1);
    const J = fspd ? 2 : 1, K = fspd ? 1 : 2;
    const se0_in = rpre_new === 0, se1_in = rpre_new === 3, j_in = rpre_new === J, k_in = rpre_new === K, jk_in = rpre_new === 1 || rpre_new === 2;
    const k_in_pre = rpre === K, jk_in_pre = rpre === 1 || rpre === 2;
    const rone_new = reset || rpre_new !== rpre ? 0 : rone + (rone !== 7 ? 1 : 0);
    const bit_in = !reset && jk_in && jk_in_pre ? ((rpre_new ^ rpre) & 1) ^ 1 : 1;
    const rstu = rmod >= 8 && rone === 6 && jk_in, rbyt = rmod === 15 && jk_in && !rstu;
    const rerr = rmod === 3 && !j_in || rstu && !!bit_in || se1_in, eop_in = rmod >= 8 && se0_in, sop_in = rmod === 0 && k_in && k_in_pre && rdat === 0;
    const jk7_in = rone_new === 7 && (j_in || k_in);
    const rmod_new = reset ? 0 : rmod === 0 ? (sop_in ? 8 : 0) : rmod <= 3 ? (j_in ? 0 : 3 & ((rmod + 1) & 15)) : rstu ? (!bit_in ? rmod : 0) : jk_in ? 8 | ((rmod + 1) & 15) : se0_in ? 1 : 0;
    const rdat_new = reset ? 127 : rstu ? rdat : (bit_in << 6) | (rdat >>> 1);
    const rbuf_new = reset ? 0 : rbyt ? (bit_in << 7) | rdat : rbuf;
    const r7 = reset || sop_in ? 0 : ((rsta >>> 7) & 1) ^ (rbyt ? 1 : 0), r6 = reset || sop_in ? 0 : ((rsta >>> 6) & 1) | (rerr ? 1 : 0);
    const r5 = reset || sop_in || jk7_in ? 0 : ((rsta >>> 5) & 1) | (eop_in ? 1 : 0), r4 = reset || eop_in || jk7_in ? 0 : ((rsta >>> 4) & 1) | (sop_in ? 1 : 0);
    const rsta_new = (r7 << 7) | (r6 << 6) | (r5 << 5) | (r4 << 4) | (!reset && rone_new === 7 ? 8 : 0) | (!reset && se0_in ? 4 : 0) | (!reset && k_in ? 2 : 0) | (!reset && j_in ? 1 : 0);
    o.sd = (rphs_new << 5) | (rmsb_new << 4) | (rclk << 3) | (rclk_new << 2) | (tful_new << 1) | tclk_new;
    o.xh = 1; o.xl = wx; o.xd = ((nco_new << 16) | lo16(wd)) >>> 0;
    o.yh = reset || !!tclk; o.yl = wy; o.yd = ((tmod_new << 28) | (tone_new << 25) | (tdat_new << 18) | (tout_new << 16) | lo16(wd)) >>> 0;
    o.zh = o.zl = reset || !!rclk; o.zd = ((rmod_new << 28) | (rone_new << 25) | (rdat_new << 18) | (rpre_new << 16) | (rbuf_new << 8) | rsta_new) >>> 0;
    o.out = (outp >>> 6) & 1; o.signal = !reset && rclk && rsta_new !== rsta ? 1 : 0; o.update = updt; o.c = (zq >>> 6) & 1; o.r = lo16(zq);
    o.usbOut = (outp >>> 7) & 1;
  }
  // pin_ser: sync / async serial transmit and receive
  function ser(o, reset, m, wx, wy, wd, s) {
    const { sq, xq, yq, zq, a, b } = s, sync = !(m & 2), baud = !sync, tx = !(m & 1), rx = !tx;
    const done_dly = (sq >>> 15) & 1, fracw = (sq >>> 14) & 1, frac = (sq >>> 13) & 1, full = (sq >>> 12) & 1, pos = (sq >>> 6) & 63, multi = (sq >>> 5) & 1, len = sq & 31;
    const bd = hi16(xq), ctr = lo16(xq);
    const idle = reset || tx && pos === 0;
    const fraca = ((ctr >>> 10) + (bd >>> 10)) & 127, fctr_empty = (ctr & 1023) === 1;
    const ctr_empty = frac ? fctr_empty && !fracw : ctr === 1;
    const clk = sync ? !idle && !(b & 2) && !!(b & 1) : !idle && ctr_empty;
    const last = pos === ((len + (baud && tx ? 5 : 4)) & 63), done = clk && last;
    const shift = clk && (rx || pos >= 4) && !(sync && tx && last);
    const load = tx && ((idle || done) && (sync || !!full) || sync && !!multi && !!full && pos === 4);
    const full_new = reset ? 0 : wy ? 1 : full && !load ? 1 : 0;
    const pos_new = idle || done ? (sync ? 4 : tx && full ? 3 : 0) : pos === 0 ? (a & 1 ? 1 : 0) : pos === 1 ? (!(a & 1) ? 2 : 1) : pos === 2 && rx && clk && (a & 1) ? 1 : (pos + (clk ? 1 : 0)) & 63;
    const baudh = frac ? ((fraca & 63) << 10) | ((bd & 1023) >>> 1) : bd >>> 1;
    const baudf = ((frac ? fraca & 63 : bd >>> 10) << 10) | (bd & 1023);
    const ctr_new = rx && pos <= 1 ? baudh : load || ctr_empty ? baudf : frac ? (ctr & 0xFC00) | (((ctr & 1023) - (fctr_empty ? 0 : 1)) & 1023) : (ctr - 1) & 0xFFFF;
    const wfr = !((wd >>> 26) & 63);
    o.sd = ((done ? 1 : 0) << 15) | ((!fctr_empty && (fraca & 64) ? 1 : 0) << 14) | ((wx ? (wfr ? 1 : 0) : frac) << 13) | (full_new << 12) | (pos_new << 6) | ((wx ? (wd >>> 5) & 1 : multi) << 5) | (wx ? wd & 31 : len);
    o.xh = wx; o.xl = baud; o.xd = ((((wfr ? (wd >>> 10) & 63 : (wd >>> 26) & 63) << 10) | ((wd >>> 16) & 1023)) << 16 | ctr_new) >>> 0;
    o.yh = o.yl = wy; o.yd = wd >>> 0;
    o.zh = o.zl = load || shift; o.zd = load ? yq : ((((sync ? (multi ? a & 1 : (a >>> 1) & 1) : a & 1)) << 31) | (zq >>> 1)) >>> 0;
    o.out = sync ? (load ? (!reset ? yq & 1 : 0) : shift ? (!reset ? (zq >>> 1) & 1 : 0) : (!reset ? zq & 1 : 0)) : reset || pos === 0 || last ? 1 : pos === 3 ? 0 : zq & 1;
    o.signal = tx ? (!reset && !full_new && full ? 1 : 0) : (done ? 1 : 0);
    o.update = sync && rx ? (!reset && done_dly ? 1 : 0) : (done || baud && tx ? 1 : 0);
    o.c = baud && tx ? (!idle ? 1 : 0) : zq >>> 31; o.r = zq;
  }
  const smartOf = wq => (wq >>> 1) & 31;
  const modOf = sm => sm === 0 ? null : sm <= 10 ? mod : sm <= 23 ? mtr : sm <= 25 ? snc : sm === 26 ? scp : sm === 27 ? usb : ser;
  // one clock edge. I: { k: pin_cmd[33:32] (0 none, 1 WRPIN / ack, 2 WXPIN, 3 WYPIN), d: pin_cmd[31:0], dir: pin_dir,
  // out: pin_out (OUT and DIR, as the hub ORs them), pi: pad_pi[6:0] (bit 0 this pin's read state, 1..3 pins +1..+3,
  // 4..6 pins -3, -2, -1), rnd: the hub's 8 noise bits for this pin, filt: the hub's 12 filter bits, odd: the pin is odd }
  const O = io();
  function step(s, I) {
    const k = I.k, d = I.d >>> 0, ack = k !== 0, wr = k === 1 && !(d & 1), wx = k === 2, wy = k === 3;
    const wq = s.wq, sm = smartOf(wq), smart = sm !== 0, usbm = sm === 27;
    const pix = (I.pi & 15) | ((s.outq & 1) << 4) | (((I.pi >>> 4) & 7) << 5);
    const a_in = ((wq >>> 31) ^ (pix >>> ((wq >>> 28) & 7))) & 1, b_in = (((wq >>> 27) & 1) ^ (pix >>> ((wq >>> 24) & 7))) & 1;
    const fsel = (wq >>> 21) & 3, fon = (wq >>> 23) & 1, fstep = (I.filt >>> (8 + fsel)) & 1, fm = [0xFC, 0xF8, 0xE0, 0x00][(I.filt >>> (fsel * 2)) & 3];
    const a_final = fon ? s.fa : (0b0110111010001010 >>> ((fsel << 2) | (b_in << 1) | a_in)) & 1;
    const b_final = fon ? s.fb : usbm ? (I.pi >>> 1) & 1 : b_in;
    const reset = !s.dirq, m = (((wq >>> 18) & 7) === 5 ? 16 : 0) | ((wq >>> 1) & 15);
    const o = O; o.out = 0; o.signal = 0; o.update = 0; o.xh = o.xl = o.yh = o.yl = o.zh = o.zl = 0; o.usbOut = 0;
    if (smart) modOf(sm)(o, reset, m, wx, wy, d, s, I.odd);
    s.ain = a_in; s.bin = b_in; s.out = o.out; s.sig = o.signal; s.upd = o.update;
    // the clock edge
    if (fon) {
      const ax = s.fax, bx = s.fbx;
      s.fa = ((fm | ax) & 255) === 255 ? 1 : ((fm | ~ax) & 255) === 255 ? 0 : s.fa; s.fb = ((fm | bx) & 255) === 255 ? 1 : ((fm | ~bx) & 255) === 255 ? 0 : s.fb;
      if (fstep) { s.fax = ((ax << 1) | a_in) & 255; s.fbx = ((bx << 1) | b_in) & 255; }
    }
    if (smart) { s.sq = o.sd & 0xFFFF; s.a = ((s.a << 1) & 2) | a_final; s.b = ((s.b << 1) & 2) | b_final; }
    if (o.xh || o.xl) s.xq = ((o.xh ? o.xd & 0xFFFF0000 : s.xq & 0xFFFF0000) | (o.xl ? o.xd & 0xFFFF : s.xq & 0xFFFF)) >>> 0;
    if (o.yh || o.yl) s.yq = ((o.yh ? o.yd & 0xFFFF0000 : s.yq & 0xFFFF0000) | (o.yl ? o.yd & 0xFFFF : s.yq & 0xFFFF)) >>> 0;
    if (o.zh || o.zl) s.zq = ((o.zh ? o.zd & 0xFFFF0000 : s.zq & 0xFFFF0000) | (o.zl ? o.zd & 0xFFFF : s.zq & 0xFFFF)) >>> 0;
    if (!smart || reset || o.signal || ack) s.pin_in = !smart ? a_final : !reset && o.signal ? 1 : 0;
    if (o.update) { s.c = o.c & 1; s.r = o.r >>> 0; }
    if (wr) s.wq = d;
    s.dirq = I.dir & 1; s.outq = I.out & 1; s.t++;
    return s;
  }
  // ── what each mode calls the pool's bits (names from the Verilog sources' comments and wires) ──
  // a field: [register, hi, lo, name, meaning]; registers 'sq' 'xq' 'yq' 'zq' 'a' 'b'
  const MODES = {
    off: { name: 'smart pin off', file: 'pin.sv', fields: [] },
    dat: { name: 'long repository', file: 'pin_mod.sv', fields: [['zq', 31, 0, 'dat', 'the long WXPIN wrote (RDPIN / RQPIN read it)'], ['sq', 0, 0, 'wx', 'a WXPIN just wrote: IN rises next clock']] },
    dac: { name: 'DAC noise / dither', file: 'pin_mod.sv', fields: [['xq', 31, 16, 'per~', 'base-period down-counter: the period ends at 1 (trig)'], ['xq', 15, 0, 'per', 'base period (WXPIN[15:0])'],
      ['yq', 31, 16, 'cur', 'the DAC value this period (16 bits: [15:8] the level, [7:0] dithered in)'], ['yq', 15, 0, 'nxt', 'the next value (WYPIN), taken at the end of the period'],
      ['zq', 31, 0, 'adc', 'counts A highs (the ADC bits) this period, from 0 or 1; RDPIN reads it']] },
    tra: { name: 'pulse / cycle output', file: 'pin_mod.sv', fields: [['xq', 31, 16, 'per~', 'base-period down-counter (trig at 1)'], ['xq', 15, 0, 'per', 'base period (WXPIN[15:0])'],
      ['yq', 31, 16, 'lev', 'compare level (WXPIN[31:16]): the output is high while per~ > lev'], ['zq', 31, 0, 'tra', 'pulses still to go (WYPIN sets it; each base period that starts a pulse takes one)'], ['sq', 0, 0, 'pulse', 'a pulse is running']] },
    edg: { name: 'transition output', file: 'pin_mod.sv', fields: [['xq', 31, 16, 'per~', 'base-period down-counter (trig at 1)'], ['xq', 15, 0, 'per', 'base period (WXPIN[15:0])'],
      ['zq', 31, 0, 'tra', 'transitions still to go (WYPIN)'], ['sq', 0, 0, 'out', 'the output: toggles on each transition']] },
    nco: { name: 'NCO', file: 'pin_mod.sv', fields: [['xq', 31, 16, 'per~', 'base-period down-counter (trig at 1)'], ['xq', 15, 0, 'per', 'base period (WXPIN[15:0])'],
      ['yq', 31, 0, 'add', 'the NCO addend (WYPIN)'], ['zq', 31, 0, 'acc', 'the NCO accumulator (WXPIN[31:16] sets its top half): each period adds add'], ['sq', 0, 0, 'carry', 'the last add carried out of acc[31]: IN rises']] },
    pwm: { name: 'PWM', file: 'pin_mod.sv', fields: [['xq', 31, 16, 'per~', 'base-period down-counter (trig at 1)'], ['xq', 15, 0, 'per', 'base period (WXPIN[15:0])'],
      ['yq', 31, 16, 'cur', 'duty this frame: high while cur >= fra~'], ['yq', 15, 0, 'nxt', 'duty for the next frame (WYPIN), taken as the frame ends'],
      ['zq', 31, 16, 'fra', 'frame (WXPIN[31:16])'], ['zq', 15, 0, 'fra~', 'frame counter (sawtooth: 1 up to fra; triangle: fra down to 1 and back up)'], ['sq', 0, 0, 'flag', 'triangle: counting up (set at the bottom, cleared at the top); SMPS: pulse cancelled by B']] },
    mtr: { name: 'measurement / counting', file: 'pin_mtr.sv', fields: [['xq', 31, 0, 'period', 'X (WXPIN): the measurement period, or the count / timeout'], ['yq', 31, 0, 'period counter', 'counts down from X; at 1 the result is taken and it reloads (X = 0: continuous, every clock)'],
      ['zq', 31, 0, 'accumulator', 'the count / time being made; RDPIN reads the finished one'], ['sq', 6, 6, 'tmd', 'edge timing: A at the leading edge'], ['sq', 5, 5, 'tma', 'edge timing: active (between a leading and a trailing edge)'],
      ['sq', 4, 2, 'tmc', 'WYPIN[2:0]: mode options (edges, decrement on B, timeout)'], ['sq', 1, 0, 'msd', 'counting: the z delta this clock (%01 +1, %11 -1)']] },
    snc: { name: 'SINC2 / SINC3 / raw ADC filter', file: 'pin_snc.sv', fields: [['sq', 15, 14, 'mode', '%00 SINC2 conversion, %01 SINC2 filter, %10 SINC3 filter, %11 raw bitstream (WXPIN[5:4])'], ['sq', 13, 0, 'reload', 'counter reload: the sample period in clocks (WXPIN[3:0] = 2^n, or WYPIN)'],
      ['zq', 31, 27, 'cntr[13:9]', 'clock counter, top 5 bits (raw mode: part of the bitstream)'], ['yq', 31, 27, 'cntr[8:4]', 'clock counter, middle 5 bits'], ['xq', 30, 27, 'cntr[3:0]', 'clock counter, low 4 bits: counts down, the sample is done at 1'],
      ['xq', 26, 0, 'inta', 'first integrator (adds A, the ADC bit; SINC2 conversion: adds the bit-reversed reload)'], ['yq', 26, 0, 'intb/diff', 'SINC3: second integrator; SINC2: the last sample\'s intc (the difference base)'], ['zq', 26, 0, 'intc', 'last integrator (raw mode: zq[31:0] is the last 32 ADC bits)']] },
    scp: { name: 'scope', file: 'pin_scp.sv', fields: [['xq', 15, 10, 'level b', 'trigger level b (WXPIN[15:10])'], ['xq', 7, 2, 'level a', 'trigger level a (WXPIN[7:2])'], ['xq', 1, 0, 'filt', 'filter: %00 70-tap Tukey, %01 47-tap Tukey, %1x 30-tap Hann'],
      ['zq', 23, 19, 'taps[68:64]', 'the A input\'s last 70 bits: oldest part'], ['sq', 15, 0, 'taps[63:48]', 'tap line'], ['xq', 31, 16, 'taps[47:32]', 'tap line'], ['yq', 31, 0, 'taps[31:0]', 'tap line: newest (yq[0] is A a clock ago)'],
      ['zq', 18, 18, 'armed', 'trigger armed (C of RDPIN): IN rises when it disarms'], ['zq', 17, 11, 'inta', 'first integrator of the window'], ['zq', 10, 8, 'intb[2:0]', 'second integrator, low bits'], ['zq', 7, 0, 'intb[10:3]', 'second integrator, top 8 bits: the sample RDPIN reads']] },
    usb: { name: 'USB host / device', file: 'pin_usb.sv', fields: [['xq', 31, 16, 'nco', 'bit-rate NCO'], ['xq', 15, 15, 'host', '1 = host, 0 = device'], ['xq', 14, 14, 'fspd', '1 = full speed, 0 = low speed'], ['xq', 13, 0, 'nco_add', 'NCO addend (WXPIN[13:0])'],
      ['yq', 31, 28, 'tmod', 'transmitter state (0..3 line state, 4..7 EOP, 8..15 the bits of a byte)'], ['yq', 27, 25, 'tone', 'ones sent in a row (a stuffed 0 after six)'], ['yq', 24, 18, 'tdat', 'byte being sent'], ['yq', 17, 16, 'tout', 'line driven: 0 idle, 1 SE0, 2 K, 3 J'], ['yq', 7, 0, 'tbuf', 'transmit buffer (WYPIN)'],
      ['zq', 31, 28, 'rmod', 'receiver state (0 wait for SOP, 1..3 EOP, 8..15 the bits of a byte)'], ['zq', 27, 25, 'rone', 'bit times of the same line state (saturates at 7)'], ['zq', 24, 18, 'rdat', 'byte being received'], ['zq', 17, 16, 'rpre', 'line state last sampled {DP, DM}'],
      ['zq', 15, 8, 'rbuf', 'last byte received'], ['zq', 7, 0, 'rsta', 'status: 7 byte toggle, 6 error, 5 EOP, 4 SOP, 3 7+ bit times idle, 2 SE0, 1 K, 0 J'],
      ['sq', 7, 5, 'rphs', 'receive phase (the NCO at the last line change)'], ['sq', 4, 4, 'rmsb', 'receive phase msb'], ['sq', 3, 3, 'updt', 'result update (a clock after rclk)'], ['sq', 2, 2, 'rclk', 'receive bit clock'], ['sq', 1, 1, 'tful', 'transmit buffer full'], ['sq', 0, 0, 'tclk', 'transmit bit clock']] },
    ser: { name: 'serial', file: 'pin_ser.sv', fields: [['xq', 31, 16, 'baud', 'bit period (WXPIN[31:16], or [15:10].[9:0] fractional when WXPIN[31:26] = 0)'], ['xq', 15, 0, 'ctr', 'bit-period counter: the bit clock is at 1'],
      ['yq', 31, 0, 'tx data', 'the word WYPIN wrote, waiting to load'], ['zq', 31, 0, 'shifter', 'the shift register: TX shifts out bit 0, RX shifts in at bit 31'],
      ['sq', 15, 15, 'done_dly', 'done, a clock late (sync RX result)'], ['sq', 14, 14, 'fracw', 'fractional bit period: an extra clock to wait'], ['sq', 13, 13, 'frac', 'fractional bit period mode'], ['sq', 12, 12, 'full', 'tx data waiting (WYPIN): IN low while full'],
      ['sq', 11, 6, 'pos', 'position: async TX 0 wait for data, 3 start bit, 4.. data bits, len+5 stop bit; async RX 0 wait high, 1 wait start, 2 half bit, 3 start, 4.. data; sync 4.. bits'], ['sq', 5, 5, 'multi', 'sync TX: load during the first bit; sync RX: sample at the clock edge'], ['sq', 4, 0, 'len', 'word length - 1 (WXPIN[4:0])']] },
  };
  const groupOf = (wq, odd) => {
    const sm = smartOf(wq), dacPad = ((wq >>> 18) & 7) === 5;
    if (!sm) return 'off'; if (sm <= 3) return dacPad ? 'dac' : 'dat'; if (sm === 4) return 'tra'; if (sm === 5) return 'edg'; if (sm <= 7) return 'nco'; if (sm <= 10) return 'pwm';
    if (sm <= 23) return 'mtr'; if (sm <= 25) return 'snc'; if (sm === 26) return 'scp'; if (sm === 27) return 'usb'; return 'ser';
  };
  const MODE_NAME = ['smart pin off', 'long repository / DAC noise', 'long repository / DAC 16-bit dither, noise', 'long repository / DAC 16-bit dither, PWM', 'pulse / cycle output', 'transition output',
    'NCO frequency', 'NCO duty', 'PWM triangle', 'PWM sawtooth', 'PWM switch-mode power supply, V and I feedback', 'A-B quadrature encoder', 'inc on A-rise & B-high',
    'inc on A-rise & B-high / dec on A-rise & B-low', 'inc on A-rise {/ dec on B-rise}', 'inc on A-high {/ dec on B-high}', 'time A-states', 'time A-highs', 'time X A-highs/rises/edges, or timeout',
    'for X periods, count time', 'for X periods, count states', 'for periods in X+ clocks, count time', 'for periods in X+ clocks, count states', 'for periods in X+ clocks, count periods',
    'SINC2 / SINC3 / raw, internally clocked', 'SINC2 / SINC3 / raw, externally clocked', 'scope with trigger', 'USB host / device', 'sync serial transmit', 'sync serial receive', 'async serial transmit', 'async serial receive'];
  const regOf = (s, r) => r === 'sq' ? s.sq : r === 'xq' ? s.xq : r === 'yq' ? s.yq : r === 'zq' ? s.zq : r === 'a' ? s.a : s.b;
  const fieldVal = (s, f) => { const v = regOf(s, f[0]), w = f[1] - f[2] + 1; return w >= 32 ? v >>> 0 : (v >>> f[2]) & ((1 << w) - 1); };
  // the state as the window shows it: the mode, each named field's value, the pool, IN / C / R
  function describe(s, odd) {
    const g = groupOf(s.wq, odd), M = MODES[g], sm = smartOf(s.wq);
    const fields = M.fields.map(f => ({ reg: f[0], hi: f[1], lo: f[2], name: f[3], note: f[4], v: fieldVal(s, f) }));
    const ext = {};
    if (g === 'dac') { const dacp = (((s.xq >>> 16) & 255) - 1) & 255, rnd = s.rnd || 0, dd = (s.yq >>> 16) + ((s.wq >>> 1) & 1 ? dacp : rnd), dacs = ((dd >>> 8) | ((s.yq >>> 24) === 255 ? 255 : 0)) & 255; ext.dac = (s.wq >>> 2) & 1 ? dacs : rnd; }
    if (g === 'snc') { const cn = ((((s.sq >>> 14) & 3) === 3 ? 0 : (s.zq >>> 27)) << 9) | ((s.yq >>> 27) << 4) | ((s.xq >>> 27) & 15); ext.cntr = cn; }
    if (g === 'scp') { let t = ''; for (let i = 69; i >= 0; i--) t += tapBit(s, i); ext.taps = t; }
    return { group: g, mode: sm, modeName: MODE_NAME[sm] + (sm >= 1 && sm <= 3 ? (((s.wq >>> 18) & 7) === 5 ? ' (DAC mode)' : ' (not DAC mode: long repository)') : ''), file: M.file, title: M.name, fields, ext,
      sq: s.sq, xq: s.xq >>> 0, yq: s.yq >>> 0, zq: s.zq >>> 0, a: s.a, b: s.b, wq: s.wq >>> 0, reset: !s.dirq, cout: s.outq & 1, in: s.pin_in, c: s.c, r: s.r >>> 0, out: s.out, ain: s.ain, bin: s.bin,
      filt: (s.wq >>> 23) & 1 ? { a: s.fa, b: s.fb, ax: s.fax, bx: s.fbx } : null, odd: !!odd && sm === 27 };
  }
  return { st, step, describe, MODES, MODE_NAME, groupOf };
})();
P2.PinRtl = PinRtl;
// The pin's commands reach it RTL_CMD clocks after the instruction's clock (cog.sv registers pin_cmd, hub.sv again);
// DIR / OUT reach its pin_dir / pin_out RTL_DIR clocks after the cog writes them; its pad_pi inputs are the levels
// the simulator gives (levelAt) RTL_IN clocks earlier; RDPIN reads pin_czr as it was RTL_RD clocks before.
// (fitted: tests/sim/rtl-cal.js, every RDPIN of an NCO, PWM, pulse, scope, A-high counter and high-time pin matches the
// simulator's, which were fitted to silicon; IN as a cog sees it is RTL_INA clocks after pin_in)
// (v92: a command is a clock ahead of DIR. cog.sv registers pin_cmd at the instruction's 'get' and hub.sv once more;
// DIRA is written at 'go', then hub.sv's pin_dir and pin.sv's pin_dirq. With both at 2 a WYPIN 4 clocks after DIRH
// just missed a pulse pin's first trigger for B = 1, 2, 4 and the train came a period late; bench77 on silicon has
// it in time. rtl-cal's RDPINs are the same at 1 and 2.)
P2.RTL_CMD = envN('P2_RTL_CMD', 1); P2.RTL_DIR = envN('P2_RTL_DIR', 2); P2.RTL_IN = envN('P2_RTL_IN', -3); P2.RTL_RD = envN('P2_RTL_RD', 1);
P2.RTL_EXACT = envN('P2_RTL_EXACT', 4_000_000);     // replay from clock 0 when the run is no longer than this (a second or so)
P2.RTL_WARM = envN('P2_RTL_WARM', 1_000_000);       // else from this many clocks back, from the simulator's X / Y / Z
// (also, while a pin is watched, its replay is brought up to the instruction first: another pin's waveform it reads
// is about to change, and the simulator's description of it (sp.wv) only holds from its last change on)
P2.prototype.cmdLog = function (pin, t, k, d) {
  if (this.rtl) this.rtlRun(t);
  const L = this.pinCmd[pin]; L.push(t, k, d >>> 0);
  if (L.length > 3 * 8192) { this.pinCmdLost[pin] = L[3 * 4096 - 3]; L.splice(0, 3 * 4096); }
};
// watch only this pin (-1: none): its registers are replayed from clock 0 when everything since then is still logged
// and the run is short enough, else from a while back, starting from the simulator's view (the window says so)
P2.prototype.rtlWatch = function (pin) {
  if (!(pin >= 0 && pin <= 63)) { this.rtls = []; this.rtl = null; return; }
  if (this.rtls.length === 1 && this.rtl.pin === pin) return;
  this.rtlWatchSet([pin]);
};
// watch these pins (several Smart pin windows): replays of pins still wanted keep going, new pins start one each.
// Each replay runs clock by clock (~3-8M clocks/s), so the run slows with every watched pin
P2.prototype.rtlWatchSet = function (pins) {
  const want = [...new Set(pins.filter(p => p >= 0 && p <= 63).map(p => p | 0))];
  this.rtls = want.map(p => this.rtls.find(w => w.pin === p) || this.rtlNew(p));
  this.rtl = this.rtls[0] || null;
};
P2.prototype.rtlNew = function (pin) {
  const ok = this.pinCmdLost[pin] < 0 && this.dirLost < 0 && (!this.log.length || this.log[0] === this.log0) && this.now <= P2.RTL_EXACT;
  const s = PinRtl.st(), sp = this.smart[pin];
  let from = 0;
  if (!ok) { from = Math.max(0, Math.floor(this.now) - P2.RTL_WARM, this.pinCmdLost[pin] + 1, this.dirLost + 1, this.log.length ? Math.ceil(this.log[0].t) : 0);
    // (a waveform output - pulse, transition, NCO, PWM - doesn't depend on its inputs and the simulator's description
    // of it is exact: its registers are set from that a few clocks back, so nothing has to settle)
    const wave = sp.wv && sp.wv.run && this.isWave(sp) && !(pinCmdAfter(this.pinCmd[pin], Math.floor(this.now) - P2.RTL_WAVE_BACK));
    if (wave) from = Math.max(from, Math.floor(this.now) - P2.RTL_WAVE_BACK);
    s.wq = sp.mode >>> 0; s.xq = sp.x >>> 0; s.yq = sp.y >>> 0; s.zq = sp.z >>> 0; s.dirq = this.dirAt(pin, from - P2.RTL_DIR);
    // (the last WXPIN again, so the mode's settings held in sq (a serial pin's word length, a SINC pin's reload) are there)
    s.t = from - 1; PinRtl.step(s, { k: 2, d: sp.x >>> 0, dir: s.dirq, out: 0, pi: 0, rnd: 0, filt: 0, odd: pin & 1 });
    if (wave) this.rtlSeedWave(s, sp, from); }
  s.t = from;
  return { pin, s, from, exact: ok, seeded: !ok && from === Math.floor(this.now) - P2.RTL_WAVE_BACK && !!(sp.wv && sp.wv.run && this.isWave(sp)), ci: 0, di: 0, busy: false, onStep: null };
};
const pinCmdAfter = (C, t) => C.length >= 3 && C[C.length - 3] >= t;
// a waveform pin's pin_mod registers at replay clock t, from the simulator's description (sp.wv): the base-period
// down-counter per~ (xq[31:16]), and per mode the pulses / edges to go (zq) and the pulse / level (sq[0]), the NCO's Z,
// the PWM frame counter (zq[15:0]), direction (sq[0]) and latched duty (yq[31:16]). The description is in pin time:
// replay clock t is pin time t + RTL_WV (OUT reaches the pin, as the trace shows it, that much later)
P2.RTL_WV = 7; P2.RTL_PH = 0; P2.RTL_WAVE_BACK = 64;
// clocks from the smart output (out_f) to the pin as the trace shows it: 5 register stages (the output flops, and the
// input flops, since the trace's time is the pin as a cog / another pin reads it), plus the pad's analog propagation
// (PAD_NS, a whole clock from ~180 MHz): 5 at 20 / 80 MHz, 6 at 200 / 320 (tests/run.js)
P2.RTL_OUT_PIN = 5;
P2.prototype.rtlSeedWave = function (s, sp, t) {
  const wv = sp.wv, B = wv.B, md = (a, n) => ((a % n) + n) % n;
  s.sq = (s.sq & ~1) >>> 0;
  s.pin_in = this.flagAt(sp, t) ? 1 : 0;              // (IN: raised by each event, held until an ack)
  if (wv.m === 0x06 || wv.m === 0x07) {
    // (the NCO's description starts 10 - min(B, 10) clocks after DIRH: fitted against the exact replay for B = 1..33,
    // the replay holds Z after wSteps(t + 7 - min(B, 10)) adds, per~ = min(B, 10) - 7 - (t - t0) mod B; sq[0] is the
    // carry of the last clock's zq + yq)
    const m = Math.min(B, 10), K = c => this.ncoZ(wv, Math.max(wv.kr, wSteps(wv, c + 7 - m)));
    if (t + 7 - m < wv.t0) return;
    s.xq = ((((md(m - 7 - (t - wv.t0) - 1, B) + 1) & 0xFFFF) << 16) | (sp.x & 0xFFFF)) >>> 0;
    s.zq = K(t) >>> 0; s.yq = wv.y >>> 0;
    if (K(t - 1) + wv.y >= 4294967296) s.sq |= 1;
    return;
  }
  const u = t + P2.RTL_WV;
  if (u < wv.t0) return;
  const ph = md(u - wv.t0 + P2.RTL_PH, B), k = wSteps(wv, u);
  s.xq = ((((B - ph) & 0xFFFF) << 16) | (sp.x & 0xFFFF)) >>> 0;   // (per~: B on a period's first clock, 1 (trig) on its last)
  // (pulses / edges: the base periods begun since the train's start; checked against the exact replay for B = 1..16.
  // Before v92 short periods needed floor(4 / B) fewer: their trains started early in the description)
  const uq = u, trains = ys => Math.floor((uq - ys) / B);
  if (wv.m === 0x04) {
    const j = trains(wv.ys), n = !wv.cnt ? 0 : Math.max(0, Math.min(wv.cnt, j + 1));
    s.zq = (wv.cnt - n) >>> 0; if (wv.cnt && j >= 0 && j < wv.cnt) s.sq |= 1;
  } else if (wv.m === 0x05) {
    const n = !wv.cnt ? 0 : Math.max(0, Math.min(wv.cnt, trains(wv.ts) + 1));
    s.zq = (wv.cnt - n) >>> 0; s.sq |= this.waveLevel(sp, uq); s.yq = sp.y & 0xFFFF;   // (WYPIN loads only yq[15:0] here)
  } else {
    const F = wv.F || 0x10000, per = wv.m === 0x08 ? 2 * F : F, i = k % per, n = Math.floor(k / per);
    const ctr = wv.m === 0x09 ? i + 1 : i < F ? F - i : i - F + 1;
    s.zq = (((F & 0xFFFF) << 16) | (ctr & 0xFFFF)) >>> 0; if (wv.m === 0x08 && i >= F) s.sq |= 1;
    s.yq = (((this.pwmY(wv, wv.t0 + n * per * B) & 0xFFFF) << 16) | (sp.y & 0xFFFF)) >>> 0;
  }
};
P2.prototype.dirAt = function (pin, t) { const L = this.dirLog; let v = 0; for (let i = 0; i < L.length && L[i] <= t; i += 5) v = ((pin < 32 ? L[i + 1] : L[i + 2]) >>> (pin & 31)) & 1; return v; };
// the hub's filter-step bits on clock t (hub.sv, the default HUBSET filter settings: 2/2 every clock, 3/3 every 32
// clocks, 5/5 every 512K, 8/8 every 4M) and the lengths
const RTL_FTAP = [0, 5, 19, 22];
const rtlFilt = t => { let v = 0b11_10_01_00; for (let i = 0; i < 4; i++) { const n = RTL_FTAP[i]; if (!n || ((Math.floor(t) >>> (n - 1)) & 1) && !((Math.floor(t - 1) >>> (n - 1)) & 1)) v |= 256 << i; } return v; };
// replay every watched pin up to clock t (or until ms run out, shared among them); returns true when all got there
P2.prototype.rtlRun = function (t, ms = Infinity) {
  const R = this.rtls, n = R.length; if (!n) return true;
  let all = true; const t0 = ms === Infinity ? 0 : performance.now();
  for (let i = 0; i < n; i++) {
    const w = R[i]; if (w.busy) { all = false; continue; }
    const left = ms === Infinity ? Infinity : Math.max(1, (ms - (performance.now() - t0)) / (n - i));
    w.busy = true; try { if (!this.rtlRun1(w, t, left)) all = false; } finally { w.busy = false; }
  }
  return all;
};
P2.prototype.rtlRun1 = function (w, t, ms) {
  const s = w.s, pin = w.pin, C = this.pinCmd[pin], D = this.dirLog, odd = pin & 1, base = pin & 32;
  const LC = P2.RTL_CMD, LD = P2.RTL_DIR, LI = P2.RTL_IN, t0 = performance.now();
  t = Math.floor(t);
  // (cursors into the logs: the first command / DIR entry not yet applied)
  let ci = Math.min(w.ci, C.length - C.length % 3); while (ci >= 3 && C[ci - 3] + LC >= s.t) ci -= 3; while (ci < C.length && C[ci] + LC < s.t) ci += 3;
  let di = Math.min(w.di, Math.max(0, D.length - 5)); while (di >= 5 && D[di] + LD > s.t) di -= 5; while (di + 5 < D.length && D[di + 5] + LD <= s.t) di += 5;
  const I = { k: 0, d: 0, dir: 0, out: 0, pi: 0, rnd: 0, filt: 0, odd };
  const rel = [0, 1, 2, 3, -3, -2, -1];
  let wqSeen = -1, need = 0, useAB = true, dacG = false;
  // a pin never given a smart / pad mode, with nothing else on it (breadboard, source, jumper, USB), reads straight from
  // the pin log (its drive, else its external level): a cursor instead of levelAt's search from the log's end
  const L = this.log, plainQ = new Int8Array(64).fill(-1), li = new Int32Array(64).fill(-1);
  const plain = q => { if (plainQ[q] < 0) plainQ[q] = !this.pinCmd[q].length && this.pinCmdLost[q] < 0 && !(this.circ && this.circ.pinNode[q] !== -3) && !(this.sources && this.sources[q]) && !(this.wireOf && this.wireOf.has(q)) && !this.usbTouches(q) && !(this.devPins && this.devPins[q]) ? 1 : 0; return plainQ[q] === 1; };
  const logLevel = (q, tq) => {
    let i = li[q];
    if (i < 0 || i >= L.length || L[i].t > tq) { let lo = 0, hi = L.length - 1; i = -1; while (lo <= hi) { const m = (lo + hi) >> 1; if (L[m].t <= tq) { i = m; lo = m + 1; } else hi = m - 1; } }
    while (i + 1 < L.length && L[i + 1].t <= tq) i++;
    li[q] = i; const e = i >= 0 ? L[i] : null, b = q & 31;
    const d = e ? (q < 32 ? e.d0 : e.d1) : 0;
    return (d >>> b) & 1 ? ((q < 32 ? e.o0 : e.o1) >>> b) & 1 : (this.ext[q >> 5] >>> b) & 1;
  };
  while (s.t < t) {
    if (((s.t & 4095) === 0) && performance.now() - t0 > ms) break;
    const ct = s.t;
    while (di + 5 < D.length && D[di + 5] + LD <= ct) di += 5;
    if (D.length && D[di] + LD <= ct) { I.dir = ((pin < 32 ? D[di + 1] : D[di + 2]) >>> (pin & 31)) & 1; I.out = I.dir & ((pin < 32 ? D[di + 3] : D[di + 4]) >>> (pin & 31)); }
    else { I.dir = s.dirq; I.out = s.outq; }
    I.k = 0; I.d = 0;
    while (ci < C.length && C[ci] + LC <= ct) { if (C[ci] + LC === ct) { I.k = C[ci + 1]; I.d = C[ci + 2]; } ci += 3; }   // (one command a clock reaches a pin)
    if (s.wq !== wqSeen) {                            // which of the pad inputs this mode reads
      wqSeen = s.wq; const sel = q => (q & 7) === 4 ? -1 : [0, 1, 2, 3, -1, 4, 5, 6][q & 7];
      need = 0; const sa = sel(s.wq >>> 28), sb = sel(s.wq >>> 24); if (sa >= 0) need |= 1 << sa; if (sb >= 0) need |= 1 << sb; if (((s.wq >>> 1) & 31) === 27) need |= 3;
      // (modes whose state doesn't depend on A / B: the inputs only for the a / b histories shown, the last 2 clocks)
      const g = PinRtl.groupOf(s.wq); dacG = g === 'dac';
      useAB = (s.wq >>> 23) & 1 || !(g === 'off' || g === 'dat' || g === 'tra' || g === 'edg' || g === 'nco' || g === 'pwm' && !((s.wq >>> 2) & 1));
    }
    let pi = 0;
    if (need && (useAB || ct >= t - 3)) for (let k = 0; k < 7; k++) if ((need >>> k) & 1) { const q = base | ((pin + rel[k]) & 31); pi |= (plain(q) ? logLevel(q, ct - LI) : this.levelAt(q, ct - LI)) << k; }
    I.pi = pi;
    I.rnd = dacG ? this.rndPinByte(pin, ct) : 0;
    I.filt = (s.wq >>> 23) & 1 ? rtlFilt(ct) : 0;
    PinRtl.step(s, I);
    s.rnd = I.rnd;
    if (w.onStep) w.onStep(s, w);
  }
  w.ci = ci; w.di = di;
  return s.t >= t;
};
// A smart pin the simulator has no model of its own for, run by the pin.sv port itself (v102: async receive from
// another pin's waveform - the simulator's own receive mode only takes the host's bytes, serialIn; found by
// bench/smart-pin-modes.spin2, where the Smart pin window showed the bytes arriving and the cog saw none). A replay
// as a Smart pin window has (rtlRun1: the pin's commands from the command log, DIR / OUT, the pins it reads), begun at
// the WRPIN from the registers as they are, kept up to each clock the cog asks about: its pin_in is IN, its R what
// RDPIN reads (RTL_RD clocks back). The changes of both are kept (ih / rh: clock, value) for a look back.
P2.RB_IN = envN('P2_RB_IN', 1);       // (flagAt's clock is one before the replay's pin_in a cog's IN sample matches: fitted, 1200 of 1200 samples)
function rbStep(s, w) {
  if (s.pin_in !== w.lastIn) { w.lastIn = s.pin_in; w.ih.push(s.t, s.pin_in); if (w.ih.length > 512) w.ih.splice(0, 256); }
  if (s.r !== w.lastR) { w.lastR = s.r; w.rh.push(s.t, s.r >>> 0); if (w.rh.length > 512) w.rh.splice(0, 256); }
  if (w.oh) { const v = rbPo(s); if (v !== w.lastOut) { w.lastOut = v; w.oh.push(s.t, v); if (w.oh.length > 16384) w.oh.splice(0, 8192); } }
}
// what pin.sv puts on the pad (pad_po): the smart output while the mode drives (md_drive: the waveform modes but the
// DACs, USB, serial TX), the cog's OUT (pin_outq) otherwise
function rbPo(s) { const m = (s.wq >>> 1) & 31; return (m >= 4 && m <= 0x0A || m === 0x1B || m >= 0x1C && !(m & 1) ? s.out : s.outq) & 1; }
// the level a replayed pin (w.oh: an output mode entered under DIR, smartSetup) puts out at pin-log clock t: out_f
// reaches the pin, as the log has it, RTL_OUT_PIN clocks and the pad's own later
P2.RB_OUT = envN('P2_RB_OUT', 0);
P2.prototype.rbLag = function () { return P2.RTL_OUT_PIN + this.padProp() + P2.RB_OUT; };
P2.prototype.rbOut = function (sp, t) { return this.rbAt(sp.rb, t - this.rbLag(), 2); };
P2.prototype.rbNew = function (pin, t) {
  const s = PinRtl.st(), sp = this.smart[pin], from = Math.floor(t);
  s.wq = sp.mode >>> 0; s.xq = sp.x >>> 0; s.yq = sp.y >>> 0; s.zq = sp.z >>> 0; s.dirq = this.dirAt(pin, from - P2.RTL_DIR);
  s.t = from;
  return { pin, s, from, exact: false, seeded: false, ci: 0, di: 0, busy: false, onStep: rbStep, ih: [from, 0], rh: [from, 0], lastIn: 0, lastR: 0 };
};
P2.prototype.rbAt = function (w, t, what) {
  t = Math.floor(t);
  if (w.s.t < t) this.rtlRun1(w, t, Infinity);
  const h = what === 2 ? w.oh : what ? w.rh : w.ih;
  for (let i = h.length - 2; i >= 0; i -= 2) if (h[i] <= t) return h[i + 1];
  return 0;
};
P2.prototype.rtlView = function (pin) {
  const w = pin === undefined ? this.rtl : this.rtls.find(x => x.pin === pin); if (!w) return null;
  return { pin: w.pin, t: w.s.t, now: Math.floor(this.now), from: w.from, exact: w.exact, seeded: !!w.seeded, level: this.levelRaw(w.pin, w.s.t), outLag: P2.RTL_OUT_PIN + this.padProp(), ...PinRtl.describe(w.s, w.pin & 1) };
};

// ── the streamer, register by register: a port of cog_xfr.sv (every reg and the wires the window shows keep the
// Verilog's names). The simulator itself runs the streamer by its timing (xMake / xRoll / xFlush above); this replay
// is driven by the cog's streamer instructions as the simulator issued them (c.xlog: XINIT / XZERO / XCONT held high
// while they stall, SETXFRQ, SETDACS, GETXACC), with the hub data the simulator's FIFO gave each command (c.xrec,
// kept while a Streamer window watches the cog), the LUT as it is now and the pins' levels from the pin log. Not
// modelled here: the HDMI encoder (hdmi_ena only). scp_sig is the simulator's scope bus (scpSig, I.scp). ──
const XfrRtl = (() => {
  const DPAT = [0x0000, 0x8888, 0x0088, 0x8800, 0x0008, 0x0080, 0x0800, 0x8000, 0xC8C8, 0x00C8, 0xC800, 0x9898, 0x0098, 0x9800, 0xD9C8, 0xBA98];
  const dec = new Map();
  // the mode decodes (cog_xfr.sv "mode decodes"), for a mod value
  function decode(mod) {
    let d = dec.get(mod); if (d) return d;
    const t = mod >>> 12, l = mod & 15, m = (pat) => { for (let i = 0; i < 16; i++) { const c = pat[15 - i]; if (c === '?') continue; if (((mod >>> i) & 1) !== +c) return false; } return true; };
    const P = s => m(s.replace(/_/g, ''));
    d = {
      immlut_1b: t === 0, immlut_2b: t === 1, immlut_4b: t === 2, immlut_8b: t === 3,
      imm_1p1d: t === 4, imm_2p2d: P('0101_????_????_??0?'), imm_2p1d: P('0101_????_????_??1?'),
      imm_4p4d: P('0110_????_????_?00?'), imm_4p2d: P('0110_????_????_?01?'), imm_4p1d: P('0110_????_????_?10?'),
      imm_8p4d: P('0110_????_????_0110'), imm_8p2d: P('0110_????_????_0111'), imm_8p1d: P('0110_????_????_1110'),
      imm_16p4d: P('0110_????_????_1111'), imm_16p2d: P('0111_????_????_0000'), imm_32p4d: P('0111_????_????_0001'),
      rflut_1b: P('0111_????_????_001?'), rflut_2b: P('0111_????_????_010?'), rflut_4b: P('0111_????_????_011?'), rflut_8b: P('0111_????_????_1000'),
      rfbyte_1p1d: t === 8, rfbyte_2p2d: P('1001_????_????_??0?'), rfbyte_2p1d: P('1001_????_????_??1?'),
      rfbyte_4p4d: P('1010_????_????_?00?'), rfbyte_4p2d: P('1010_????_????_?01?'), rfbyte_4p1d: P('1010_????_????_?10?'),
      rfbyte_8p4d: P('1010_????_????_0110'), rfbyte_8p2d: P('1010_????_????_0111'), rfbyte_8p1d: P('1010_????_????_1110'),
      rfword_16p4d: P('1010_????_????_1111'), rfword_16p2d: P('1011_????_????_0000'), rflong_32p4d: P('1011_????_????_0001'),
      rfbyte_luma8: P('1011_????_????_0010'), rfbyte_rgbi8: P('1011_????_????_0011'), rfbyte_rgb8: P('1011_????_????_0100'),
      rfword_rgb16: P('1011_????_????_0101'), rflong_rgb24: P('1011_????_????_0110'),
      wfbyte_1p1d: t === 12, wfbyte_2p2d: P('1101_????_????_??0?'), wfbyte_2p1d: P('1101_????_????_??1?'),
      wfbyte_4p4d: P('1110_????_????_?00?'), wfbyte_4p2d: P('1110_????_????_?01?'), wfbyte_4p1d: P('1110_????_????_?10?'),
      wfbyte_8p4d: P('1110_????_????_0110'), wfbyte_8p2d: P('1110_????_????_0111'), wfbyte_8p1d: P('1110_????_????_1110'),
      wfword_16p4d: P('1110_????_????_1111'), wfword_16p2d: P('1111_????_????_0000'), wflong_32p4d: P('1111_????_????_0001'),
      wfbyte_1a: P('1111_????_????_0010'), wfword_8p1a: P('1111_????_????_0011'), wfword_2a: P('1111_????_????_0100'),
      wflong_16p2a: P('1111_????_????_0101'), wflong_4a: P('1111_????_????_0110'),
      dds: P('1111_????_????_?111'),
    };
    d.immlut = d.immlut_1b || d.immlut_2b || d.immlut_4b || d.immlut_8b;
    d.imm = d.imm_1p1d || d.imm_2p2d || d.imm_2p1d || d.imm_4p4d || d.imm_4p2d || d.imm_4p1d || d.imm_8p4d || d.imm_8p2d || d.imm_8p1d || d.imm_16p4d || d.imm_16p2d || d.imm_32p4d;
    d.rflut = d.rflut_1b || d.rflut_2b || d.rflut_4b || d.rflut_8b;
    d.rf_bits = d.rfbyte_1p1d || d.rfbyte_2p2d || d.rfbyte_2p1d || d.rfbyte_4p4d || d.rfbyte_4p2d || d.rfbyte_4p1d;
    d.rf_whole = d.rfbyte_8p4d || d.rfbyte_8p2d || d.rfbyte_8p1d || d.rfword_16p4d || d.rfword_16p2d || d.rflong_32p4d;
    d.rf_rgb = d.rfbyte_luma8 || d.rfbyte_rgbi8 || d.rfbyte_rgb8 || d.rfword_rgb16 || d.rflong_rgb24;
    d.rf = d.rf_bits || d.rf_whole || d.rf_rgb;
    d.wf_bits = d.wfbyte_1p1d || d.wfbyte_2p2d || d.wfbyte_2p1d || d.wfbyte_4p4d || d.wfbyte_4p2d || d.wfbyte_4p1d;
    d.wf_whole = d.wfbyte_8p4d || d.wfbyte_8p2d || d.wfbyte_8p1d || d.wfword_16p4d || d.wfword_16p2d || d.wflong_32p4d;
    d.wf_scp = d.wfbyte_1a || d.wfword_8p1a || d.wfword_2a || d.wflong_16p2a || d.wflong_4a;
    d.wf = d.wf_bits || d.wf_whole || d.wf_scp;
    d.imm_1p = d.imm_1p1d; d.imm_2p = d.imm_2p2d || d.imm_2p1d; d.imm_4p = d.imm_4p4d || d.imm_4p2d || d.imm_4p1d;
    d.imm_8p = d.imm_8p4d || d.imm_8p2d || d.imm_8p1d; d.imm_16p = d.imm_16p4d || d.imm_16p2d;
    d.rfbyte_1p = d.rfbyte_1p1d; d.rfbyte_2p = d.rfbyte_2p2d || d.rfbyte_2p1d; d.rfbyte_4p = d.rfbyte_4p4d || d.rfbyte_4p2d || d.rfbyte_4p1d;
    d.wfbyte_1p = d.wfbyte_1p1d; d.wfbyte_2p = d.wfbyte_2p2d || d.wfbyte_2p1d; d.wfbyte_4p = d.wfbyte_4p4d || d.wfbyte_4p2d || d.wfbyte_4p1d;
    d.wfbyte = d.wfbyte_8p4d || d.wfbyte_8p2d || d.wfbyte_8p1d || d.wfbyte_1a;
    d.wfword = d.wfword_16p4d || d.wfword_16p2d || d.wfword_8p1a || d.wfword_2a;
    d.wflong = d.wflong_32p4d || d.wflong_16p2a || d.wflong_4a;
    d.b32 = d.immlut || d.imm_32p4d || d.rflut || d.rflong_32p4d || d.rf_rgb || d.wflong_32p4d || d.wflong_16p2a || d.wflong_4a || d.dds;
    d.b16 = d.imm_16p4d || d.imm_16p2d || d.rfword_16p4d || d.rfword_16p2d || d.wfword_16p4d || d.wfword_16p2d || d.wfword_8p1a || d.wfword_2a;
    d.b8 = d.imm_8p4d || d.imm_8p2d || d.imm_8p1d || d.rfbyte_8p4d || d.rfbyte_8p2d || d.rfbyte_8p1d || d.wfbyte_8p4d || d.wfbyte_8p2d || d.wfbyte_8p1d || d.wfbyte_1a;
    d.b4 = d.imm_4p4d || d.imm_4p2d || d.imm_4p1d || d.rfbyte_4p4d || d.rfbyte_4p2d || d.rfbyte_4p1d || d.wfbyte_4p4d || d.wfbyte_4p2d || d.wfbyte_4p1d;
    d.b2 = d.imm_2p2d || d.imm_2p1d || d.rfbyte_2p2d || d.rfbyte_2p1d || d.wfbyte_2p2d || d.wfbyte_2p1d;
    d.b1 = d.imm_1p1d || d.rfbyte_1p1d || d.wfbyte_1p1d;
    d.dac1 = d.imm_1p1d || d.rfbyte_1p1d || d.wfbyte_1p1d || d.imm_2p2d || d.rfbyte_2p2d || d.wfbyte_2p2d || d.imm_4p4d || d.rfbyte_4p4d || d.wfbyte_4p4d;
    d.dac2 = d.imm_2p1d || d.rfbyte_2p1d || d.wfbyte_2p1d || d.imm_4p2d || d.rfbyte_4p2d || d.wfbyte_4p2d || d.imm_8p4d || d.rfbyte_8p4d || d.wfbyte_8p4d;
    d.dac4 = d.imm_4p1d || d.rfbyte_4p1d || d.wfbyte_4p1d || d.imm_8p2d || d.rfbyte_8p2d || d.wfbyte_8p2d || d.imm_16p4d || d.rfword_16p4d || d.wfword_16p4d;
    d.alt1 = (d.imm_1p || d.rflut_1b || d.rfbyte_1p) && !!(mod & 1);
    d.alt2 = (d.imm_2p || d.rflut_2b || d.rfbyte_2p) && !!(mod & 1);
    d.alt4 = (d.imm_4p || d.rflut_4b || d.rfbyte_4p) && !!(mod & 1);
    d.straight = !(d.alt1 || d.alt2 || d.alt4 || d.rf_rgb);
    d.name = 'm_' + (Object.keys(d).find(k => d[k] === true && /_(\d+[bpda]|\dp\dd|\d+p\d+[da]|luma8|rgbi8|rgb8|rgb16|rgb24|1a|2a|4a)$/.test(k) || k === 'dds' && d.dds) || '?');
    dec.set(mod, d); return d;
  }
  const st = () => ({
    t: 0, buff_xinit: 0, buff_xfull: 0, buff_xmode: 0, buff_xfreq: 0, buff_d: 0, buff_s: 0, buff_q: 0,
    cnt: 0, imm: 0, frq: 0x80000000, nco: 0, nth: 0, act: 0, ini: 0, tic: 0, rol: 0, mod: 0,
    wfb: 0, imm2: 0, lut_q: 0, get_q: 0, dacu: 0, datm: 0, datz: 0, dacm: 0, dacz: 0,
    pinv: 0, pinu: 0, pinshl: 0, pinrol: 0, dds_msb: 0, dds_snc: 0, dds_in: 0, dac: 0, outpLo: 0, outpHi: 0, setdacv: 0,
    gact: 0, gmul: 0, gsnc: 0, gcos: 0, gsin: 0, acca: 0, accb: 0, accx: 0, accy: 0,
    // (the last clock's wires, for the view)
    w: { go: 0, buff_go: 0, inix: 0, actx: 0, get: 0, put: 0, put_d: 0, lut_e: 0, lut_a: 0, hdmi_ena: 0, xin: 0, nGet: 0 },
  });
  const sx8 = v => (v << 24) >> 24;
  // one clock. I: { xinit, xzero, xcont, xfreq, d, s, q, setxfrq, setdacs, getxacc, sd (SETXFRQ / SETDACS D),
  // inp(r, nb) -> pins r..r+nb-1 this clock (wrapping at P63), lut(a), get() (the next long / word / byte the FIFO gives), hdmi }
  function step(S, I) {
    const d = decode(S.mod), mod = S.mod;
    const nco31 = S.nco >>> 31, cnt = S.cnt;
    const go = (cnt === 0xFFFF || cnt === 1) && nco31 || cnt === 0 ? 1 : 0;
    const xzc = I.xzero || I.xcont;
    const buff_go = I.xinit || xzc && (!S.buff_xfull || go) ? 1 : 0;
    const xzero_go = S.buff_xfull && S.buff_xmode && go ? 1 : 0, xcont_go = S.buff_xfull && !S.buff_xmode && go ? 1 : 0;
    const inix = S.buff_xinit || xzero_go || xcont_go ? 1 : 0;
    const actx = inix && (S.buff_d & 0xFFFF) || ((cnt & 0xFFFE) || (cnt & 1) && !nco31) ? 1 : 0;
    const ticx = inix || nco31 ? 1 : 0;
    // nth: when to get / put in the bit modes
    const inc = d.rflut_1b ? 1 : d.rflut_2b ? 2 : d.rflut_4b || d.rfbyte_1p || d.wfbyte_1p ? 4 : d.rflut_8b || d.rfbyte_2p || d.wfbyte_2p ? 8 : d.rfbyte_4p || d.wfbyte_4p ? 16 : 0;
    const nthx = inix ? 32 : (S.nth & 31) + inc, n5 = (nthx >>> 5) & 1;
    const mx = inix ? S.buff_d >>> 16 : mod, mt = mx >>> 12, ml = mx & 15;
    const get_byte = mt === 8 && n5 || mt === 9 && n5 || mt === 10 && (((ml >>> 1) & 3) !== 3) && n5 || mt === 10 && ((ml >>> 1) & 3) === 3 && ml !== 15 || mt === 11 && (ml >>> 1) === 1 || mt === 11 && ml === 4;
    const get_word = mt === 10 && ml === 15 || mt === 11 && ml === 0 || mt === 11 && ml === 5;
    const get_long = mt === 7 && (ml & 14) && n5 || mt === 11 && ml === 1 || mt === 11 && ml === 6;
    const get = actx && ticx ? (get_long ? 3 : get_word ? 2 : get_byte ? 1 : 0) : 0;
    // 2nd clock
    const act0 = S.act & 1, act1 = (S.act >>> 1) & 1, tic = S.tic, ini = S.ini, nth5 = (S.nth >>> 5) & 1, at = act0 && tic;
    const ma_lut = at && (d.immlut || d.rflut), ma_lut_new = at && (ini && d.immlut || d.rflut && nth5);
    const ma_imm_new = at && (ini && d.immlut || ini && d.imm || d.imm_32p4d), ma_rf_new = at && (d.rflut && nth5 || d.rf_bits && nth5 || d.rf_whole || d.rf_rgb);
    const ma_wf = at && d.wf, ma_imm2 = at && !d.dds, ma_dds = act0 && d.dds;
    let wfd = 0, wp1 = 0, wp2 = 0, wp4 = 0;
    if ((ma_wf || ma_dds) && I.inp) {
      // (32 pins from the port up; DDS and the bit modes use only the low byte: 8, DDS reads them every clock)
      wfd = I.inp(((mod >>> 4) & 7) * 8, d.dds || d.wf_bits ? 8 : 32) >>> 0;
      const w1 = wfd & 255; wp1 = (w1 >>> ((mod >>> 1) & 7)) & 1; wp2 = (w1 >>> (((mod >>> 2) & 3) * 2)) & 3; wp4 = (w1 >>> (((mod >>> 3) & 1) * 4)) & 15;
    }
    const wfnx = d.wfbyte_1p ? (wp4 & 14) | wp1 : d.wfbyte_2p ? (wp4 & 12) | wp2 : d.wfbyte_4p ? wp4 : 0;
    const m0 = mod & 1, wfb = S.wfb;
    const wfbx = d.wfbyte_1p ? (m0 ? ((wfb << 1) | wp1) & 255 : (wp1 << 7) | (wfb >>> 1)) : d.wfbyte_2p ? (m0 ? ((wfb << 2) | wp2) & 255 : (wp2 << 6) | (wfb >>> 2)) : d.wfbyte_4p ? (m0 ? ((wfb << 4) | wp4) & 255 : (wp4 << 4) | (wfb >>> 4)) : 0;
    const put_byte = d.wfbyte_1p && (S.nth & 28) === 28 || d.wfbyte_2p && (S.nth & 24) === 24 || d.wfbyte_4p && (S.nth & 16) || d.wfbyte;
    const put = ma_wf && (mod & 128) ? (d.wflong ? 3 : d.wfword ? 2 : put_byte ? 1 : 0) : 0;
    // (scp_sig: the cog's scope bus, I.scp(); imm[1] picks its word, imm[0] the word's byte)
    const scp4 = ma_wf && d.wf_scp && I.scp ? I.scp() >>> 0 : 0, scp2 = S.imm & 2 ? scp4 >>> 16 : scp4 & 0xFFFF, scp1 = S.imm & 1 ? scp2 >>> 8 : scp2 & 255;
    const wflx = (d.wf_whole ? wfd : d.wfbyte_1a ? (wfd & ~255) | scp1 : d.wfword_8p1a ? (wfd & 0xFFFF00FF) | (scp1 << 8) : d.wfword_2a ? (wfd & 0xFFFF0000) | scp2
      : d.wflong_16p2a ? (scp2 << 16) | (wfd & 0xFFFF) : d.wflong_4a ? scp4 : 0) >>> 0;
    const wfdac = ((wflx & ~15) | (d.wf_bits ? wfnx : wflx & 15)) >>> 0;
    const put_d = ((wflx & ~255) | (d.wf_bits ? wfbx : wflx & 255)) >>> 0;
    const p = d.immlut || d.imm ? S.imm : S.get_q, g = S.get_q;
    let rfq;
    if (d.straight) rfq = p;
    else if (d.alt1) rfq = xAlt(p, 1); else if (d.alt2) rfq = xAlt(p, 2); else if (d.alt4) rfq = xAlt(p, 4);
    else rfq = xRgb(d.rfbyte_luma8 ? 2 : d.rfbyte_rgbi8 ? 3 : d.rfbyte_rgb8 ? 4 : d.rfword_rgb16 ? 5 : 6, g, S.imm);
    rfq >>>= 0;
    const i2 = S.imm2, sh = (n, keep) => ((i2 >>> n) | (i2 & keep)) >>> 0;
    const imm2x = ma_imm_new || ma_rf_new ? rfq
      : d.immlut_1b || d.imm_1p || d.rflut_1b || d.rfbyte_1p ? sh(1, 0x80000000)
      : d.immlut_2b || d.imm_2p || d.rflut_2b || d.rfbyte_2p ? sh(2, 0xC0000000)
      : d.immlut_4b || d.imm_4p || d.rflut_4b || d.rfbyte_4p ? sh(4, 0xF0000000)
      : d.immlut_8b || d.imm_8p || d.rflut_8b ? sh(8, 0xFF000000)
      : d.imm_16p ? ((i2 & 0xFFFF0000) | (i2 >>> 16)) >>> 0 : 0;
    const ddso = ((((S.nco >>> 22) & 0x1FF) >>> ((S.imm >>> 9) & 7)) + (S.imm & 0x1FF)) & 0x1FF, ddsm = 0x1FF >>> ((S.imm >>> 9) & 7);
    const ddsa = ((~ddsm & S.imm) | (ddsm & ddso)) & 0x1FF;
    const lb = d.immlut ? mod & 15 : S.imm & 15;
    const off = d.immlut_1b || d.rflut_1b ? (ma_lut_new ? rfq & 1 : (i2 >>> 1) & 1) : d.immlut_2b || d.rflut_2b ? (ma_lut_new ? rfq & 3 : (i2 >>> 2) & 3)
      : d.immlut_4b || d.rflut_4b ? (ma_lut_new ? rfq & 15 : (i2 >>> 4) & 15) : d.immlut_8b || d.rflut_8b ? (ma_lut_new ? rfq & 255 : (i2 >>> 8) & 255) : 0;
    const luta = ((lb << 5) + off) & 0x1FF;
    const lut_e = ma_dds || ma_lut, lut_a = ma_dds ? ddsa : luta;
    const dacux = act0 && (tic || d.dds) || !act0 && act1 || I.setdacs ? 1 : 0;
    const datzx = (d.b32 ? 16 : 0) | (d.b32 || d.b16 ? 8 : 0) | (d.b32 || d.b16 || d.b8 ? 4 : 0) | (d.b32 || d.b16 || d.b8 || d.b4 ? 2 : 0) | (d.b32 || d.b16 || d.b8 || d.b4 || d.b2 ? 1 : 0);
    const dacmx = act0 ? (mod >>> 8) & 15 : 0, daczx = d.dac1 ? 3 : d.dac2 ? 2 : d.dac4 ? 1 : 0;
    const pinvx = act0 && !d.wf && !d.dds && (mod & 128) ? 1 : 0, pinux = pinvx && tic ? 1 : 0;
    const pinshlx = ((mod & 8) && (d.b1 || d.b2 || d.b4) ? 4 : 0) | ((mod & 4) && (d.b1 || d.b2) ? 2 : 0) | ((mod & 2) && d.b1 ? 1 : 0);
    let iny = 0; const im = S.imm;
    for (let j = 3; j >= 0; j--) if ((im >>> (12 + j)) & 1) iny += (((im >>> (16 + j)) ^ (wp4 >>> j)) & 1) ? 1 : -1;
    iny &= 15;
    const ins = ((im >>> 12) & 1) + ((im >>> 13) & 1) + ((im >>> 14) & 1) + ((im >>> 15) & 1);
    const dds_inx = ins === 2 || ins === 4 ? (iny >>> 1) & 7 : iny & 7;
    // 3rd clock
    const z = S.datz, i2b = S.imm2;
    const dat = S.datm ? (S.lut_q ^ (S.dds_msb ? 0x80808080 : 0)) >>> 0
      : (((z & 16 ? i2b & 0xFFFF0000 : 0) | (z & 8 ? i2b & 0xFF00 : 0) | (z & 4 ? i2b & 0xF0 : 0) | (z & 2 ? i2b & 0xC : 0) | (z & 1 ? i2b & 2 : 0) | (i2b & 1)) >>> 0);
    const dsel = DPAT[S.dacm];
    const rep = (v, n) => { let r = 0; for (let k = 0; k < 8 / n; k++) r |= v << (k * n); return r & 255; };
    const daxOf = k => S.dacz === 3 ? ((dat >>> k) & 1 ? 255 : 0) : S.dacz === 2 ? rep((dat >>> (2 * k)) & 3, 2) : S.dacz === 1 ? rep((dat >>> (4 * k)) & 15, 4) : (dat >>> (8 * k)) & 255;
    let dacN = 0;
    for (let ch = 0; ch < 4; ch++) { const f = (dsel >>> (4 * ch)) & 15; const v = f & 8 ? ((f & 4 ? 255 : 0) ^ daxOf(f & 3)) & 255 : (S.setdacv >>> (8 * ch)) & 255; dacN |= v << (8 * ch); }
    const hdmi_ena = S.pinv && I.hdmi ? 1 : 0;
    // ── the clock edge ──
    const n = S;
    const old = { buff_s: S.buff_s, cnt: S.cnt, nco: S.nco, frq: S.frq, buff_xfull: S.buff_xfull, buff_xmode: S.buff_xmode, buff_xfreq: S.buff_xfreq, buff_d: S.buff_d, buff_q: S.buff_q, buff_xinit: S.buff_xinit, lut_q: S.lut_q, act: S.act, gact: S.gact, dds_in: S.dds_in, gsnc: S.gsnc, gcos: S.gcos, gsin: S.gsin, gmul: S.gmul, acca: S.acca, accb: S.accb, accx: S.accx, accy: S.accy, dacu: S.dacu, pinv: S.pinv, pinu: S.pinu, pinshl: S.pinshl, pinrol: S.pinrol, dds_snc: S.dds_snc };
    if (I.setdacs) n.setdacv = I.sd >>> 0;
    n.buff_xinit = I.xinit ? 1 : 0;
    n.buff_xfull = I.xinit ? 0 : xzc || old.buff_xfull && !go ? 1 : 0;
    if (buff_go) { n.buff_xmode = I.xzero ? 1 : 0; n.buff_xfreq = I.xfreq ? 1 : 0; n.buff_d = I.d >>> 0; n.buff_s = I.s >>> 0; n.buff_q = I.q >>> 0; }
    n.ini = inix; n.act = ((old.act & 1) << 1) | actx; n.tic = ticx;
    if (inix) n.cnt = old.buff_d & 0xFFFF; else if (cnt !== 0xFFFF && cnt !== 0 && nco31) n.cnt = (cnt - 1) & 0xFFFF;
    if (inix) { n.mod = old.buff_d >>> 16; n.imm = old.buff_s; }
    if (I.setxfrq) n.frq = I.sd >>> 0; else if (inix && old.buff_xfreq) n.frq = old.buff_q;
    if (actx) n.nco = old.buff_xinit || xzero_go ? (inix && old.buff_xfreq ? old.buff_q : old.frq) >>> 0 : (((old.nco & 0x7FFFFFFF) + (inix && old.buff_xfreq ? old.buff_q : old.frq)) >>> 0);
    if (actx && ticx) n.nth = nthx;
    n.rol = act0 && nco31 ? 1 : 0;
    if (ma_wf && d.wf_bits) n.wfb = wfbx;
    if (ma_imm2) n.imm2 = d.wf ? wfdac : imm2x;
    n.lut_q = lut_e && I.lut ? I.lut(lut_a) >>> 0 : old.lut_q;
    if (get && I.get) n.get_q = I.get(get) >>> 0;     // (the FIFO's data for a get is there the next clock: get_q)
    n.dacu = dacux;
    if (dacux) { n.datm = d.immlut || d.rflut || d.dds ? 1 : 0; n.datz = datzx; n.dacm = dacmx; n.dacz = daczx; n.dds_msb = d.dds ? 1 : 0; n.dds_snc = (mod >>> 7) & 1; }
    n.pinv = pinvx; n.pinu = pinux;
    if (pinux) { n.pinshl = pinshlx; n.pinrol = (mod >>> 4) & 7; }
    if (ma_dds) n.dds_in = dds_inx;
    if (old.dacu) n.dac = dacN >>> 0;
    if (!old.pinv || old.pinu || hdmi_ena) {
      if (!old.pinv) { n.outpLo = 0; n.outpHi = 0; }
      else {
        const W = ((dat & 0xFFFFFF00) | (((dat & 255) << old.pinshl) & 255)) >>> 0, r = old.pinrol * 8;
        if (r < 32) { n.outpLo = (W << r) >>> 0; n.outpHi = r ? W >>> (32 - r) : 0; } else { n.outpHi = (W << (r - 32)) >>> 0; n.outpLo = r > 32 ? W >>> (64 - r) : 0; }
      }
    }
    // goertzel
    n.gact = ((old.gact & 1) << 1) | (ma_dds ? 1 : 0);
    if (old.gact & 1) { const di = old.dds_in; n.gmul = di & 4 ? ((-di) | 4) & 7 : di; n.gsnc = old.dds_snc; n.gcos = (old.lut_q >>> 16) & 255; n.gsin = old.lut_q >>> 24; }
    if (old.gact & 2) {
      const k = old.gmul & 3, neg = old.gmul & 4, cs = sx8(old.gcos) * k, sn = sx8(old.gsin) * k;
      n.acca = ((old.gsnc ? old.acca : 0) + (neg ? -cs : cs)) | 0; n.accb = ((old.gsnc ? old.accb : 0) + (neg ? -sn : sn)) | 0;
      n.accx = ((I.getxacc ? 0 : old.accx) + old.acca) | 0; n.accy = ((I.getxacc ? 0 : old.accy) + old.accb) | 0;
    }
    const w = S.w; w.go = go; w.buff_go = buff_go; w.inix = inix; w.actx = actx; w.get = get; w.put = put; w.put_d = put_d; w.lut_e = lut_e ? 1 : 0; w.lut_a = lut_a; w.hdmi_ena = hdmi_ena; w.xin = I.xinit ? 1 : I.xzero ? 2 : I.xcont ? 3 : 0;
    S.t++;
  }
  return { st, step, decode, DPAT };
})();
P2.XfrRtl = XfrRtl;
// the cog's streamer instructions, for the replay (and the window): flat [t, kind, D, S, Q, xfreq, stall] per entry
// (kind 1 XINIT, 2 XZERO, 3 XCONT, 4 SETXFRQ, 5 SETDACS, 6 GETXACC); the oldest half dropped past 7 x 16384 numbers
const XLOG_N = 7, XLOG_MAX = 7 * 16384;
P2.prototype.xLog = function (c, t, kind, D, S, Q, xf, stall) {
  const L = c.xlog; L.push(t, kind, D >>> 0, S >>> 0, Q >>> 0, xf ? 1 : 0, stall);
  if (L.length > XLOG_MAX) { c.xlogLost = L[XLOG_MAX / 2 - XLOG_N]; L.splice(0, XLOG_MAX / 2); }
};
// clocks from an instruction's clock (c.t, as the simulator gives it) to the clock its strobe is high in cog_xfr.sv
// (fitted: tests/run.js, the replay's rollovers on the simulator's)
P2.XFR_CMD = envN('P2_XFR_CMD', 0);
P2.XFR_SPAN = 65536;                                  // the clocks a Streamer window can show
P2.XFR_FAR = envN('P2_XFR_FAR', 4_000_000);           // the most clocks a replay runs to reach the window (else it starts nearer)
// replay cog k's streamer up to clock `to` (rows kept for the last XFR_SPAN clocks). From the cog's start when its
// log is whole, else from the last XINIT before the window; else from the log's start (approximate until the
// commands line up). Kept between calls: a later `to` continues
P2.prototype.xfrReplay = function (k, to, span = 256) {
  const c = this.cogs[k]; if (!c) return null;
  const L = c.xlog, NL = L.length, LC = P2.XFR_CMD;
  to = Math.floor(to);
  let w = this.xfrW && this.xfrW[k];
  const want = to - Math.min(span, P2.XFR_SPAN) - 16;
  const valid = w && w.gen === c.xgen && w.S.t <= to && w.from <= want + 16 && to - w.S.t <= P2.XFR_FAR && (w.li <= NL) && (NL === 0 || w.first === L[0]);
  if (!valid) {
    // where to start: the cog's first streamer instruction (the log whole, not too far back); else the last XINIT
    // before the window; else the simulator's own command running then (its NCO and count at its first clock);
    // else the window's start from reset (approximate)
    let from = -1, li = 0, how = 'approx', setdacv = 0, frq = 0x80000000, seed = null;
    // (a cog that has given its streamer nothing yet: idle from reset, replayed over the window all the same - it
    // began at `to` before v96, and the view had one row or the span's by whether an earlier view had been taken)
    if (c.xlogLost < 0 && (!NL || to - L[0] <= P2.XFR_FAR)) { from = NL ? Math.max(0, L[0] + LC - 1) : Math.max(0, to - Math.min(span, P2.XFR_SPAN) - 64); how = 'exact'; }
    else {
      for (let i = NL - XLOG_N; i >= 0; i -= XLOG_N) if (L[i + 1] === 1 && L[i] + LC <= want) { if (to - L[i] <= P2.XFR_FAR) { from = L[i] + LC; li = i; how = 'xinit'; } break; }
      if (from < 0) {
        let best = null; for (const s of c.xhist || []) if (s.count && s.start <= want && s.xk && (!best || s.start > best.start)) best = s;
        if (!best) for (const s of c.xhist || []) if (s.count && s.xk && s.start <= to && (!best || s.start < best.start)) best = s;
        if (best) { seed = best; from = best.start; how = 'seeded'; for (li = 0; li < NL && L[li] + LC + Math.max(0, L[li + 6]) < from; li += XLOG_N); }
      }
      if (from < 0) { from = Math.max(NL ? L[0] + LC : to, to - Math.min(span, P2.XFR_SPAN) - 64); for (li = 0; li < NL && L[li] + LC < from; li += XLOG_N); }
    }
    if (from > to) from = to;
    // (the SETXFRQ / SETDACS before the start: their values)
    for (let i = 0; i < li; i += XLOG_N) { if (L[i + 1] === 4) frq = L[i + 2]; else if (L[i + 1] === 5) setdacv = L[i + 2]; else if (L[i + 5] && L[i + 1] <= 3) frq = L[i + 4]; }
    if (how !== 'exact' && li === 0 && c.xlogLost >= 0) { frq = c.xfrq; setdacv = c.setdacs || 0; }
    const S = XfrRtl.st(); S.t = from; S.frq = frq >>> 0; S.setdacv = setdacv >>> 0;
    if (seed) {
      // (the command's first clock, inix: an XINIT's buff_xinit, or a buffered XZERO / XCONT with go - cnt 1 and
      // nco[31] - and the NCO's phase as the simulator has it, which XCONT carries on)
      S.frq = P2.xSegAt(seed, seed.start + 1).f >>> 0;
      if (seed.xk === 1) S.buff_xinit = 1;
      else { S.buff_xfull = 1; S.buff_xmode = seed.xk === 2 ? 1 : 0; S.cnt = 1; S.nco = (0x80000000 | P2.xNcoAt(seed, seed.start === seed.T ? seed.T : Math.max(seed.T + 1, seed.start))[1]) >>> 0;
        // (active up to here if a command ran into this one; else the streamer was idle: cnt 0)
        if (seed.ran) S.act = 1; else S.cnt = 0; }
      S.buff_d = seed.D >>> 0; S.buff_s = (seed.S || 0) >>> 0;
    }
    const N = P2.XFR_SPAN;
    w = { k, gen: c.xgen, S, from, exact: how === 'exact' || how === 'xinit', how, li, first: NL ? L[0] : -1, rec: null, ri: 0, miss: -1, getA: -1, getT: -1,
      rows: w && w.rows ? w.rows : { nco: new Uint32Array(N), cnt: new Uint16Array(N), f: new Uint32Array(N), imm2: new Uint32Array(N), oLo: new Uint32Array(N), oHi: new Uint32Array(N), dac: new Uint32Array(N), mod: new Uint16Array(N), nth: new Uint8Array(N) } };
    (this.xfrW || (this.xfrW = []))[k] = w;
  }
  const S = w.S, R = w.rows, N = P2.XFR_SPAN;
  // the FIFO's data for each command, as the simulator fetched it (c.xrec: start clock -> values), matched by start
  // (kept in the replay, w.rec / w.ri: a call that began inside a command had no data for it before v94 - a paused
  // window stepped by Clock, or the Colour converter window's short views, read zeros from the FIFO)
  // w.miss: the clock of the last FIFO read that had no data (the cog not watched then, or watched from inside the command)
  // w.getA / w.getT: the hub address of the last value taken and the clock it was taken at (-1: not known)
  const get = () => { const a = w.rec, i = w.ri, v = a ? a[i] : undefined; w.ri += 2; w.getT = S.t; if (v === undefined) { w.miss = S.t; w.getA = -1; return 0; } w.getA = a[i + 1]; return v; };
  const lut = a => { const H = c.xlutHit; return H !== null && H.has(S.t) ? H.get(S.t) : c.lut[a & 0x1FF]; };      // (a read the paired cog's write took: xLut)
  const inp = (r, nb) => { let v = 0; const t = S.t; for (let q = 0; q < nb; q++) v |= this.inAt((r + q) & 63, t) << q; return v >>> 0; };
  const scp = () => this.scpSig(c, S.t + SCP_XFR);   // (the scope bus as the simulator's capture reads it)
  const I = { xinit: 0, xzero: 0, xcont: 0, xfreq: 0, d: 0, s: 0, q: 0, setxfrq: 0, setdacs: 0, getxacc: 0, sd: 0, inp, lut, get, hdmi: 0, scp };
  let li = w.li;
  while (S.t < to) {
    const t = S.t;
    I.xinit = I.xzero = I.xcont = I.xfreq = I.setxfrq = I.setdacs = I.getxacc = 0;
    // (the entries whose strobe is this clock; an XZERO / XCONT holds its strobe through its stall)
    while (li < L.length && L[li] + LC + Math.max(0, L[li + 6]) < t) li += XLOG_N;
    for (let i = li; i < L.length && L[i] + LC <= t; i += XLOG_N) {
      const kd = L[i + 1], t0 = L[i] + LC, st = L[i + 6];
      if (kd === 1 && t0 === t) { I.xinit = 1; I.d = L[i + 2]; I.s = L[i + 3]; I.q = L[i + 4]; I.xfreq = L[i + 5]; }
      else if ((kd === 2 || kd === 3) && t >= t0 && t <= t0 + st) { if (kd === 2) I.xzero = 1; else I.xcont = 1; I.d = L[i + 2]; I.s = L[i + 3]; I.q = L[i + 4]; I.xfreq = L[i + 5]; }
      else if (kd === 4 && t0 === t) { I.setxfrq = 1; I.sd = L[i + 2]; }
      else if (kd === 5 && t0 === t) { I.setdacs = 1; I.sd = L[i + 2]; }
      else if (kd === 6 && t0 === t) I.getxacc = 1;
    }
    I.hdmi = c.hdmi ? 1 : 0;
    // (a command starts this clock: its FIFO data)
    const d0 = S.buff_xinit || S.buff_xfull && ((S.cnt === 0xFFFF || S.cnt === 1) && (S.nco >>> 31) || S.cnt === 0);
    if (d0) { w.rec = null; w.ri = 0; if (c.xrec) { let bd = 4; for (const [T, a] of c.xrec) { const dd = Math.abs(T - t); if (dd < bd && T >= c.xrecFrom) { bd = dd; w.rec = a; } } } }   // (a command begun before the data was kept has only its later part: not used)
    // (row t: the registers during clock t, and that clock's wires)
    const j = t % N, W = S.w;
    R.nco[j] = S.nco; R.cnt[j] = S.cnt; R.imm2[j] = S.imm2; R.oLo[j] = S.outpLo; R.oHi[j] = S.outpHi; R.dac[j] = S.dac; R.mod[j] = S.mod; R.nth[j] = S.nth;
    const fr = (S.act & 1) | (S.tic << 1) | (S.ini << 2) | (S.rol << 3) | (S.buff_xfull << 4) | (S.buff_xmode << 5) | (S.pinv << 15) | (S.pinu << 16) | (S.dacu << 18) | ((S.nco >>> 31) << 19) | (((S.act >>> 1) & 1) << 21);
    XfrRtl.step(S, I);
    R.f[j] = (fr | (W.go << 6) | (W.buff_go << 7) | (W.inix << 8) | (W.xin << 9) | (W.get << 11) | (W.put << 13) | (W.lut_e << 17) | (W.hdmi_ena << 20)) >>> 0;
  }
  w.li = li;
  return w;
};
// the Streamer window's view of cog k: its registers at clock `to` and the last `span` clocks of rows (cols columns)
P2.prototype.xfrView = function (k, to, span, cols = 600) {
  const c = this.cogs[k]; if (!c) return null;
  to = Math.floor(to);
  this.xFlush(this.now + this.pinLag());              // (the FIFO data the samples so far have read)
  const w = this.xfrReplay(k, to, span); if (!w) return null;
  const S = w.S, R = w.rows, N = P2.XFR_SPAN;
  span = Math.max(1, Math.min(span, N, S.t - w.from));
  const n = Math.min(cols, span), per = span / n, from = S.t - span;
  const out = { from, to: S.t, n, f_or: new Array(n), f_and: new Array(n), nco: new Array(n), cnt: new Array(n), imm2: new Array(n), oLo: new Array(n), oHi: new Array(n), dac: new Array(n), mod: new Array(n), nth: new Array(n) };
  for (let i = 0; i < n; i++) {
    const a = from + Math.floor(i * per), b = Math.max(a, from + Math.floor((i + 1) * per) - 1);
    let fo = 0, fa = 0xFFFFFFFF;
    for (let t = a; t <= b; t++) { const j = t % N; fo |= R.f[j]; fa &= R.f[j]; }
    const j = b % N;
    out.f_or[i] = fo >>> 0; out.f_and[i] = fa >>> 0; out.nco[i] = R.nco[j]; out.cnt[i] = R.cnt[j]; out.imm2[i] = R.imm2[j]; out.oLo[i] = R.oLo[j]; out.oHi[i] = R.oHi[j]; out.dac[i] = R.dac[j]; out.mod[i] = R.mod[j]; out.nth[i] = R.nth[j];
  }
  const d = XfrRtl.decode(S.mod), regs = {};
  for (const key of ['buff_xinit', 'buff_xfull', 'buff_xmode', 'buff_xfreq', 'buff_d', 'buff_s', 'buff_q', 'cnt', 'imm', 'frq', 'nco', 'nth', 'act', 'ini', 'tic', 'rol', 'mod', 'wfb', 'imm2', 'lut_q', 'get_q', 'dacu', 'datm', 'datz', 'dacm', 'dacz', 'pinv', 'pinu', 'pinshl', 'pinrol', 'dds_msb', 'dds_snc', 'dds_in', 'dac', 'outpLo', 'outpHi', 'setdacv', 'acca', 'accb', 'accx', 'accy']) regs[key] = S[key];
  // which pins take this cog's DAC channels (DAC mode, smart off, TT = %01, the cog in P[3:0]): channel = pin & 3
  const dacPins = [];
  for (let p = 0; p < 64; p++) { const m = this.smart[p].mode >>> 0; if (((m >>> 18) & 7) === 5 && !((m >>> 1) & 31) && ((m >>> 6) & 3) === 1 && ((m >>> 8) & 15) === k) dacPins.push(p); }
  const dir = [this.pinsDir ? this.pinsDir[0] >>> 0 : 0, this.pinsDir ? this.pinsDir[1] >>> 0 : 0];
  const cmds = [];
  const L = c.xlog; for (let i = Math.max(0, L.length - 12 * XLOG_N); i < L.length; i += XLOG_N) cmds.push({ t: L[i] + P2.XFR_CMD, kind: L[i + 1], D: L[i + 2], S: L[i + 3], Q: L[i + 4], xfreq: L[i + 5], stall: L[i + 6] });
  // (the mode's family decodes, for the window's scene)
  const dec = {}; for (const key of ['immlut', 'imm', 'rflut', 'rf_bits', 'rf_whole', 'rf_rgb', 'rf', 'wf_bits', 'wf_whole', 'wf_scp', 'wf', 'dds', 'b32', 'b16', 'b8', 'b4', 'b2', 'b1', 'dac1', 'dac2', 'dac4', 'alt1', 'alt2', 'alt4', 'imm_16p', 'imm_32p4d', 'immlut_1b', 'immlut_2b', 'immlut_4b', 'immlut_8b', 'rflut_1b', 'rflut_2b', 'rflut_4b', 'rflut_8b', 'rfbyte_luma8', 'rfbyte_rgbi8', 'rfbyte_rgb8', 'rfword_rgb16', 'rflong_rgb24', 'wfbyte', 'wfword', 'wflong', 'wfbyte_1a', 'wfword_8p1a', 'wfword_2a', 'wflong_16p2a', 'wflong_4a']) dec[key] = !!d[key];
  return { cog: k, t: S.t, now: Math.floor(this.now), from: w.from, exact: w.exact, how: w.how, data: !!c.xrec && c.xrecFrom <= w.from, freq: this.freq, regs, getAddr: w.getA, getT: w.getT, wires: { ...S.w }, modeName: d.name, dec, bufName: XfrRtl.decode(S.buff_d >>> 16).name, hdmi: !!c.hdmi, hdmiRev: c.hdmiRev ? 1 : 0, cmod: c.cmod || 0, scpSel: c.scpSel, scpBus: this.scpSig(c, S.t + SCP_XFR),
    // (the scope bus's four pins: each one's smart mode and what its byte is - a scope pin's sample, a SINC pin's last result's low byte, else Z's low byte: scpByte)
    scpPins: [0, 1, 2, 3].map(j => { const p = ((c.scpSel & 15) << 2) + j, sp = this.smart[p], m = ((sp.mode >>> 0) >>> 1) & 31; return { pin: p, mode: m, name: PinRtl.MODE_NAME[m], kind: sp.scp ? 'scope' : sp.snc ? 'sinc' : m ? 'z' : 'off', reset: m ? !!this.inReset(p) : false }; }),
    dacPins, dir, cmds, rows: out, running: !!c.stream, started: !c.halted };
};
// ── the Colour converter window (src/cscwin.js): a cog's converter (cog_csc.sv, cog_csc_mod.sv) register by register ──
// the cog's converter instructions: flat [t, kind, D] per entry (kind 1 SETCMOD (D[8:0]), 2 SETCY, 3 SETCI, 4 SETCQ,
// 5 SETCFRQ, 0 the cog stopped: all cleared); past CLOG_MAX numbers the oldest half is folded into c.clog0
const CLOG_N = 3, CLOG_MAX = 3 * 16384;
P2.prototype.cLog = function (c, t, kind, D) {
  const L = c.clog; L.push(t, kind, D >>> 0);
  if (L.length > CLOG_MAX) {
    const b = c.clog0 || (c.clog0 = [0, 0, 0, 0, 0]);
    for (let i = 0; i < CLOG_MAX / 2; i += CLOG_N) { const kd = L[i + 1]; if (kd) b[kd - 1] = L[i + 2]; else b.fill(0); }
    L.splice(0, CLOG_MAX / 2);
  }
};
// the window's view of cog k's converter at clock `to`, and its last `span` clocks (cols columns). dac_in comes from the
// streamer's replay (xfrReplay: its dac register, SETDACS included), the settings from the cog's converter
// instructions (each takes effect the clock after its instruction's), and the pipeline is stepped register by register
// (cscStep) from 24 clocks before the window. The carrier's phase is exact when the converter was on all through (it
// is walked back from the simulator's phase now) or came on inside the window (from 0); a converter turned off inside
// the window leaves the phase before that unknown (taken from 0: 'approx')
P2.prototype.cscView = function (k, to, span, cols = 600) {
  const c = this.cogs[k]; if (!c) return null;
  to = Math.floor(to); span = Math.max(1, Math.min(span | 0 || 128, P2.XFR_SPAN - 64));
  this.xFlush(this.now + this.pinLag());
  // (the channel bytes of an RFBYTE / RFLONG command come from the FIFO data kept while the cog is watched: keep it
  // from now on if nobody does yet. v93 and before never asked for it here: such a driver's dac_in, and every output
  // made of it, was wrong)
  if (!c.xrec) { c.xrec = new Map(); c.xrecFrom = Math.floor(this.now); }
  const w = this.xfrReplay(k, to, span + 32), N = P2.XFR_SPAN, XR = w.rows, XS = w.S, xExact = w.how === 'exact', cur = dacIn(c);
  const data = !(w.miss >= Math.max(w.from, to - span - 24));       // (no FIFO read without its data in these clocks)
  const dacAt = t => t >= XS.t ? XS.dac >>> 0 : t >= w.from ? XR.dac[t % N] >>> 0 : xExact ? 0 : cur;
  const L = c.clog, NL = L.length;
  // (the simulator's phase is good from the last instruction's clock + 1: the walk back starts there)
  const lastT = NL ? L[NL - CLOG_N] : -1, end = lastT + 1 > to && lastT + 1 - to < 256 ? lastT + 1 : to;
  const t0 = Math.max(0, to - span - 24), M = end - t0 + 1;
  const set = c.clog0 ? c.clog0.slice() : [0, 0, 0, 0, 0];
  const apply = i => { const kd = L[i + 1]; if (kd) set[kd - 1] = L[i + 2]; else set.fill(0); };
  let li = 0; for (; li < NL && L[li] < t0; li += CLOG_N) apply(li);
  // the settings during each clock (an instruction at T: from T + 1)
  const sm = new Uint16Array(M), sy = new Uint32Array(M), si = new Uint32Array(M), sq = new Uint32Array(M), sf = new Uint32Array(M);
  let lastOn = -1, anyOff = false;
  for (let j = 0; j < M; j++) {
    const t = t0 + j; for (; li < NL && L[li] < t; li += CLOG_N) apply(li);
    sm[j] = set[0]; sy[j] = set[1]; si[j] = set[2]; sq[j] = set[3]; sf[j] = set[4];
    const on = (set[0] >>> 5) & 3; if (j && on && !((sm[j - 1] >>> 5) & 3)) lastOn = j; if (j && !on && ((sm[j - 1] >>> 5) & 3)) anyOff = true;
  }
  const onAt = j => (sm[j] >>> 5) & 3;
  // the carrier's phase register during each clock
  const ph = new Uint32Array(M); let exact;
  const allOn = lastOn < 0 && !anyOff && onAt(0);
  if (allOn) { ph[M - 1] = cscPhase(c, end); for (let j = M - 2; j >= 0; j--) ph[j] = (ph[j + 1] + sf[j]) >>> 0; exact = true; }
  else { ph[0] = 0; for (let j = 1; j < M; j++) ph[j] = onAt(j - 1) ? (ph[j - 1] - sf[j - 1]) >>> 0 : 0; exact = !onAt(0); }
  // the pipeline, clock by clock: row j = the registers during clock t0 + j
  const n = Math.min(cols, span), per = span / n, from = to - span;
  const R = { from, to, n, inp: new Array(n), lo: new Array(n), hi: new Array(n), ph: new Array(n), yiq: new Array(n), on: new Array(n) };
  let S = cscPipeZero(), col = 0, cLo = 0xFFFFFFFF, cHi = 0, cOn = 0;
  const colEnd = i => Math.max(from + Math.floor(i * per), from + Math.floor((i + 1) * per) - 1);
  const stillOn = onAt(M - 1);
  for (let j = 0; t0 + j < to; j++) {
    const t = t0 + j, X = dacAt(t), on = onAt(j);
    if (j === lastOn && stillOn && c.cscPipe) S = c.cscPipe;       // (turned on: the registers it held)
    const out = on ? S.dac : X;
    if (t >= from && col < n) {
      let l = 0, h = 0; for (let b = 0; b < 32; b += 8) { const v = (out >>> b) & 255; l |= Math.min(v, (cLo >>> b) & 255) << b; h |= Math.max(v, (cHi >>> b) & 255) << b; }
      cLo = l >>> 0; cHi = h >>> 0; cOn |= on ? 1 : 0;
      if (t >= colEnd(col)) { R.inp[col] = X; R.lo[col] = cLo; R.hi[col] = cHi; R.ph[col] = ph[j]; R.yiq[col] = (S.y[0] << 16) | (S.y[1] << 8) | S.y[2]; R.on[col] = cOn; col++; cLo = 0xFFFFFFFF; cHi = 0; cOn = 0; }
    }
    if (on) S = cscStep(S, X, sy[j], si[j], sq[j], sm[j] & 0x7F, ph[j]);
  }
  for (; col < n; col++) { R.inp[col] = 0; R.lo[col] = 0; R.hi[col] = 0; R.ph[col] = 0; R.yiq[col] = 0; R.on[col] = 0; }
  const jn = to - t0, D = sm[jn], mode = (D >>> 5) & 3, inNow = dacAt(to), in5 = dacAt(to - CSC_DLY);
  const cy = sy[jn], ci = si[jn], cq = sq[jn], cfrq = sf[jn];
  // the sample at the pins now (in 5 clocks ago): its matrix sums, and what the carrier makes of it over a turn
  const sx = (D >>> 4) & 1, r5 = in5 >>> 24, g5 = (in5 >>> 16) & 255, b5 = (in5 >>> 8) & 255;
  const sums = [cscMul(r5, g5, b5, cy, sx), cscMul(r5, g5, b5, ci, sx), cscMul(r5, g5, b5, cq, sx)];
  let swing = null;
  if (mode >= 2) { let a = 255, b = 0, ca = 255, cb = 0, fys = 0; for (let q = 0; q < 32; q++) { const o = cscComposite(in5, cy, ci, cq, D & 0x7F, (q << 27) >>> 0); a = Math.min(a, o.fyc); b = Math.max(b, o.fyc); ca = Math.min(ca, o.fiq); cb = Math.max(cb, o.fiq); fys = o.fys; } swing = { yc: [a, b], c: [ca, cb], fys }; }
  const pins = [];
  for (let p = 0; p < 64; p++) { const m = this.smart[p].mode >>> 0; if (((m >>> 18) & 7) === 5 && !((m >>> 1) & 31) && ((m >>> 6) & 3) === 1 && ((m >>> 8) & 15) === k) pins.push({ p, fs: DAC_FS[(m >>> 16) & 3] }); }
  const cmds = []; for (let i = Math.max(0, NL - 12 * CLOG_N); i < NL; i += CLOG_N) cmds.push({ t: L[i], kind: L[i + 1], D: L[i + 2] });
  const xd = XfrRtl.decode(XS.mod);
  return { cog: k, t: to, freq: this.freq, exact, data, mode, cmod: D & 0x7F, hdmi: (D >>> 8) & 1, hdmiRev: (D >>> 7) & 1, cy, ci, cq, cfrq, phs: ph[jn], inNow, in5, out: mode ? S.dac >>> 0 : inNow, sums, swing,
    pipe: { pr: S.pr.slice(), s: S.s.slice(), x: S.x.slice(), y: S.y.slice(), p: S.p >>> 0, r2: S.r2.slice(), r4: S.r4.slice(), dac: S.dac >>> 0 },
    pins, cmds, rows: R, xfr: { act: XS.act & 1, name: xd.name, port: ((XS.mod >>> 4) & 7) * 8, pinsOn: !!((XS.mod >>> 7) & 1) && (XS.mod >>> 12) < 12 }, started: !c.halted, on: !!c.running };
};
// a Streamer window watches these cogs: their FIFO data is kept from now on (c.xrec, start clock -> the values)
P2.prototype.xfrWatch = function (cogs) {
  for (const c of this.cogs) {
    const on = cogs.includes(c.id);
    if (on && !c.xrec) { c.xrec = new Map(); c.xrecFrom = Math.floor(this.now); } else if (!on) c.xrec = null;
  }
};

const HANDLERS = H;
P2.Cog = Cog; P2.H = H;      // (H: the instruction handlers, for the tracing tools of tests/tq)
// the FIFO's hub reads against RDxxxx / WRxxxx (fqRun; fitted on bench79 and bench78): FQ 0 turns the contention off,
// FQ_RDF 0 gives RDFAST its old flat 10 clocks; FQ_HB the first read's clock after a hub branch (from the branch's
// slot), FQ_PRE the longs the pipeline has taken when the first instruction runs, FQ_HX / FQ_RF / FQ_XB the clock of
// a take against the instruction's (hub-exec, RFxxxx, XBYTE)
P2.FQ = envN('P2_FQ', 1); P2.FQ_RDF = envN('P2_FQ_RDF', 1); P2.FQ_HB = envN('P2_FQ_HB', 0); P2.FQ_PRE = envN('P2_FQ_PRE', 1);
P2.Q_SLOT = envN('P2_Q_SLOT', 1); P2.Q_PH = envN('P2_Q_PH', 2); P2.RET_LATE = envN('P2_RET_LATE', 1); P2.IM_HS = envN('P2_IM_HS', 0); P2.BLK_SPAN = envN('P2_BLK_SPAN', 1); P2.BLKW_SPAN = envN('P2_BLKW_SPAN', 1); P2.FQ_PT = envN('P2_FQ_PT', -5); P2.FQ_PS = envN('P2_FQ_PS', 0);
P2.FQ_HX = envN('P2_FQ_HX', -1); P2.FQ_RF = envN('P2_FQ_RF', 0); P2.FQ_XB = envN('P2_FQ_XB', 1); P2.FQ_XEND = envN('P2_FQ_XEND', 1); P2.FQ_XEK = envN('P2_FQ_XEK', -1);
// (v234, the tq benches - 637 Spin2 loop timings of a P2 against this. FQ_XEND 1 / FQ_XEK -1: XBYTE takes its long one clock
// after the returning instruction's last clock (step()) - ALL 637 as on the P2; FQ_XEK -2: 125 off, 0: 163 off. Before, v233:
// the take at that instruction's START (FQ_XB 0, the knob left for FQ_XEND 0) - 145 off.)
// COGINIT timing (fitted to bench7 on silicon): sys-slot phase, clocks from the sys slot to the new cog's boot ROM,
// boot ROM clocks before its RDLONG (3 MOVs + SETQ), and what COGINIT costs the issuing cog besides its slot wait
P2.SYS_PHASE = envN('P2_SYS_PHASE', 2); P2.SPAN_RD = envN('P2_SPAN_RD', 1); P2.WAVE_RST_LAG = envN('P2_WAVE_RST_LAG', 3); P2.NCO_FIRST = envN('P2_NCO_FIRST', 1); P2.SPAN_WR = envN('P2_SPAN_WR', 1); P2.START_DELAY = envN('P2_START_DELAY', 7);
P2.BOOT_CT1 = envN('P2_BOOT_CT1', 2_550_000);         // the clock cog 0's CT1 event comes at, left by the boot ROM (bench83)
P2.BOOT_PRE = envN('P2_BOOT_PRE', 8); P2.COGINIT_COST = envN('P2_COGINIT_COST', 2);
// clocks after its hub slot that a single write lands in hub RAM, and that a single read samples it
P2.DBG_ENTRY = envN('P2_DBG_ENTRY', 0); P2.WR_LAND = envN('P2_WR_LAND', 0); P2.WR_BASE = envN('P2_WR_BASE', 3); P2.REP_HUB = envN('P2_REP_HUB', 1); P2.DBG_EXIT = envN('P2_DBG_EXIT', 4); P2.DBG_HUBRET = envN('P2_DBG_HUBRET', 1); P2.HB_BASE = envN('P2_HB_BASE', 13); P2.HB_PHASE = envN('P2_HB_PHASE', 3); P2.HB_IPHASE = envN('P2_HB_IPHASE', 3); P2.INT_HUBMID = envN('P2_INT_HUBMID', 1); P2.INT_SETUP_HUB = envN('P2_INT_SETUP_HUB', 3); P2.INT_MID = envN('P2_INT_MID', 1); P2.IM_FIND = envN('P2_IM_FIND', 1); P2.INT_CYC = envN('P2_INT_CYC', 1); P2.INT_PRI = envN('P2_INT_PRI', 1); P2.INT_NIXB = envN('P2_INT_NIXB', 1); P2.INT_BRANY = envN('P2_INT_BRANY', 1); P2.INT_XB = envN('P2_INT_XB', 0); P2.INT_SELT = envN('P2_INT_SELT', 1); P2.INT_EDGE = envN('P2_INT_EDGE', 1); P2.INT_RETI = envN('P2_INT_RETI', 2); P2.ATN_LAG = envN('P2_ATN_LAG', 2); P2.LOCK_SLOT = envN('P2_LOCK_SLOT', 1); P2.LOCK_LAG = envN('P2_LOCK_LAG', P2.LOCK_SLOT ? 6 : 2); P2.LUT_LAG = envN('P2_LUT_LAG', 2); P2.LUT_WLAG = envN('P2_LUT_WLAG', 1); P2.BLK_RD = envN('P2_BLK_RD', 8); P2.BLK_WR = envN('P2_BLK_WR', 2); P2.BLK_PH = envN('P2_BLK_PH', 0); P2.BLKW_PH = envN('P2_BLKW_PH', 0); P2.RD_SAMPLE = envN('P2_RD_SAMPLE', 0);
P2.decode = decode; P2.CORDIC = P2CORDIC;
root.P2Sim = P2;
// -- the system windows (src/syswin.js): one subsystem as the simulator has it at this clock - a snapshot of its own
// state, not a replay. kind: 'fifo' | 'events' | 'exec' (cog k), 'cordic' | 'hub' (the chip) --
P2.prototype.sysView = function (kind, k) {
  const t = Math.floor(this.now), cogs = this.cogs;
  const info = c => ({ cog: c.id, running: !!c.running, pc: c.pc >>> 0, exec: c.pc >= 0x400 ? 'hub' : c.pc >= 0x200 ? 'LUT' : 'cog',
    wait: c.running && c.t === Infinity ? (c.waitAtn ? 'WAITATN' : 'waiting') : '', debug: !!c.inDebug });
  if (kind === 'hub') { const tr = Math.floor(t), rx = rndX(this.hrng, tr + RND_GET).slice();      // (v242-pre3, Chip: "We should have an RND box in here, too" - the hub's random generator at this clock, and each cog's GETRND of it)
   return { kind, t, freq: this.freq, clkmode: this.clkmode >>> 0, seconds: this.seconds(), debugEnable: this.debugEnable | 0, protect: this.protect | 0,
    rnd: { lo: rx[0] >>> 0, hi: rx[1] >>> 0, seeds: this.hrng.seeds.length, seedT: this.hrng.seeds.length ? this.hrng.seeds[this.hrng.seeds.length - 1].t : -1, seedD: this.hrng.seeds.length ? this.hrng.seeds[this.hrng.seeds.length - 1].d >>> 0 : 0 },
    cogs: cogs.map(c => ({ ...info(c), id: c.id, slot: (t + 1 + c.id) & 7, rnd: rndCogWord(rx, c.id) })),
    // (v121: the locks as hub.sv's registers have them at this clock - sysAt: a LOCKTRY still waiting for its sys slot
    // has not taken its lock yet, the simulator's own this.locks has)
    locks: (A => Array.from(this.locks, (o, i) => A && A.known ? { i, owner: A.owner[i], alloc: A.alloc[i] } : { i, owner: o, alloc: this.lockAlloc[i] }))(P2.sysAt(this.sysSpan('hub', 0, t, 8), t)) }; }
  // (v121: the CORDIC as it is at this clock, from the log (sysSpan / sysAt) - not c.cordic / c.qx as they stand: the
  // simulator takes a result into the pair when the cog next looks, so commands long out stayed "in the pipeline" with
  // an older result in the pair, and a GETQX that waits runs whole at its first clock, its result shown before it
  // was out. Silicon has one pair, loaded the clock a result is out - cog.sv qx_czr)
  if (kind === 'cordic') { const A = P2.sysAt(this.sysSpan('cordic', 0, t, 8), t); return { kind, t, len: P2.Q_SLOT ? 58 : 55,
    cogs: cogs.map((c, i) => { const a = A.cogs[i], p = a.pair.known ? a.pair : { f: c.qf ?? -1, x: c.qx, y: c.qy, gotX: c.gotX, gotY: c.gotY };
      return { ...info(c), id: c.id, pipe: a.wait.concat(a.pipe).sort((m, n) => m.out - n.out).map(e => ({ at: e.out, in: e.in, x: e.x >>> 0, y: e.y >>> 0, f: e.f ?? -1 })), qx: p.x >>> 0, qy: p.y >>> 0, qf: p.f, gotX: !!p.gotX, gotY: !!p.gotY, reading: a.reading }; }) }; }
  const c = cogs[k]; if (!c) return null;
  if (kind === 'fifo') {
    const f = c.ff, s = c.stream, md = s ? s.D >>> 28 : -1;
    const user = c.pc >= 0x400 ? 'hubexec' : s && s.width ? 'streamer-write' : s && ((md === 7 && ((s.D >>> 16) & 15) >= 2) || (md >= 8 && md <= 11)) ? 'streamer-read' : 'cog';
    const ptr = c.fifo >>> 0, a0 = (ptr - 8) & 0xFFFF0 | 0, bytes = [];
    for (let i = 0; i < 32; i++) { const a = (a0 + i) & 0xFFFFF; bytes.push({ a, v: this.rdB(a) }); }
    return { kind, t, ...info(c), set: !!f, write: f ? !!f.write : !!c.fifoW, ptr, getptr: f && f.len ? (f.start0 + f.total) & 0xFFFFF : ptr,
      start: f ? f.start0 : -1, setT: f ? f.t0 : -1, blocks: f ? f.len / 64 : 0, used: f ? (f.len ? f.total : (ptr - f.start0) & 0xFFFFF) : 0,
      region: f && f.len ? { start: f.regs[0].start, len: f.regs[0].len, used: f.used } : null, base: f && f.len && f.base ? { start: f.base.start, len: f.base.len } : null,
      next: f && f.next ? { start: f.next.start, len: f.next.len } : null, fbw: (c.fbwList || []).slice(-4), user, streamName: s ? XfrRtl.decode(s.D >>> 16).name : '',
      lastT: c.ffT, lastA: c.ffA >>> 0, lastN: c.ffN, ahead: FIFO_AHEAD, bytes, q: this.fifoQ(c, t) };
  }
  if (kind === 'events') {
    const on = !!c.intState;
    // (a flag as a POLLxxx now would read it, without taking it: the trap's caches are put back)
    const peek = code => {
      if (!on) return code === 4 ? !!c.bootSe : code >= 1 && code <= 3 ? t >= c.ctAt[code] : false;
      const h = c.trapHit[code], sc = c.trapScan[code]; let v = false;
      try { v = this.trapAt(c, code, t); } catch (e) { v = false; }
      c.trapHit[code] = h; c.trapScan[code] = sc; return !!v;
    };
    const pk = []; for (let i = 0; i < 16; i++) pk.push(peek(i));
    // (v121, watched: the flags as the strip has them at this clock - a POLLxxx the simulator has run takes its flag
    // the clock after, the peek has it gone already. peek: the flags as peeked, for the tests)
    const A = c.evLog ? P2.sysAt(this.sysSpan('events', k, t, 8), t) : null, flags = A && A.known ? A.flags : pk;
    return { kind, t, ...info(c), flags, peek: pk, bootSe: !!c.bootSe, stall: on && !!c.intStall,
      ct: [1, 2, 3].map(i => ({ i, at: c.ctAt[i], passed: t >= c.ctAt[i] })),
      se: [0, 1, 2, 3].map(j => on && c.se[j] ? { cfg: c.se[j].cfg, t: c.se[j].t } : null),
      pat: on && c.pat ? { mask: c.pat.mask >>> 0, match: c.pat.match >>> 0, port: c.pat.port ? 1 : 0, eq: !!c.pat.eq } : null,
      ints: [1, 2, 3].map(j => ({ j, sel: on ? c.intSel[j] : 0, state: on ? c.intState[j] : 0, ijmp: c.reg[IREG[j][1]] >>> 0, iret: c.reg[IREG[j][0]] >>> 0 })) };
  }
  if (kind === 'exec') return { kind, t, ...info(c), c: c.c, z: c.z, q: c.q >>> 0, qFresh: !!c.qFresh, skip: this.skipAhead(c), skipf: !!c.skipf, skipDepth: c.skipDepth | 0,
    rep: c.rep ? { start: c.rep.start >>> 0, end: c.rep.end >>> 0, count: c.rep.count, left: c.rep.left } : null, stack: Array.from(c.stack, v => v >>> 0),
    xbyte: (c.stack[0] & 0xFFFFF) === 0x1FF, bcAddr: c.bcAddr, augS: c.augS, augD: c.augD, alt: c.altD >= 0 || c.altS >= 0 || c.altR >= 0,
    ptra: c.reg[0x1F8] >>> 0, ptrb: c.reg[0x1F9] >>> 0, ir: (c.pc < 0x200 ? c.reg[c.pc] : c.pc < 0x400 ? c.lut[c.pc - 0x200] : this.rdL(c.pc)) >>> 0, instructions: c.instructions };
  return null;
};
// -- the system windows clock by clock (v121, Chip: "a span of clocks, every clock a column" as the Streamer and Smart
// pin windows have). None of these subsystems has a Verilog port to replay, so the simulator keeps a small log of
// what each did and p.sysSpan(kind, cog, T, span) gives what the clocks T - span + 1 .. T need of it; P2Sim.sysAt(S, t)
// is the subsystem's state at one clock t of that span, made from the log alone (tests/run.js holds it to the
// simulator stopped at t).
//   cordic: every cog's commands (t0 the instruction's clock, in its hub slot, out its results) and GETQX / GETQY
//           (t0, at: the clock it had its value - later than t0 when it waited; which 0 X / 1 Y; mt: QMT), and base:
//           the result pair as it stood at the clock before the span (known: false when the log no longer reaches)
P2.prototype.sysSpan = function (kind, k, T = this.now, span = 256) {
  T = Math.floor(T); span = Math.max(8, Math.min(4096, Math.floor(span) || 256));
  const from = T - span + 1;
  if (kind === 'cordic') return { kind, from, to: T, span, len: P2.Q_SLOT ? 58 : 55, cogs: this.cogs.map(c => {
    const L = c.qlog, R = c.qrd, all = [], rds = [];
    for (let i = 0; i < L.length; i += 7) if (L[i] <= T) all.push({ t0: L[i], in: L[i + 1], out: L[i + 2], f: L[i + 3], x: L[i + 4], y: L[i + 5], row: L[i + 6] });
    for (let i = 0; i < R.length; i += 4) if (R[i] <= T) rds.push({ t0: R[i], at: R[i + 1], which: R[i + 2], mt: R[i + 3] });
    const base = qStateAt(all, rds, from - 1, c.qcut ? { known: false, f: -1, x: 0, y: 0, gotX: false, gotY: false } : { known: true, f: -1, x: 0, y: 0, gotX: false, gotY: false });
    return { id: c.id, running: !!c.running, base, cmds: all.filter(e => e.out >= from), reads: rds.filter(e => e.at >= from) };
  }) };
  //   hub: the sys instructions (t0, slot: the cog's turn on the hub's sys counter, cog, op, arg, res), the changes
  //        of cogs and locks in the span (ev, by clock), and base: who ran and who held which lock the clock before
  //        it - the chip as it is now with every later change undone. The hub RAM slot and the sys slot of a clock
  //        are formulas (P2.hubSlots)
  if (kind === 'hub') {
    const L = this.sysLog, E = this.sysEv, ops = [], ev = [];
    for (let i = 0; i < L.length; i += 6) if (L[i] <= T && L[i + 1] + 8 >= from) ops.push({ t0: L[i], slot: L[i + 1], cog: L[i + 2], op: L[i + 3], arg: L[i + 4], res: L[i + 5] });
    for (let i = 0; i < E.length; i += 7) ev.push({ t: E[i], lock: E[i + 1], i: E[i + 2], v: E[i + 3], was: E[i + 4], alloc: E[i + 5], allocWas: E[i + 6] });
    ev.sort((a, b) => a.t - b.t);
    const base = { known: !this.sysCut || (ev.length > 0 && ev[0].t < from), run: this.cogs.map(c => c.running ? 1 : 0), owner: Array.from(this.locks), alloc: Array.from(this.lockAlloc) };
    for (let k = ev.length - 1; k >= 0 && ev[k].t >= from; k--) { const e = ev[k]; if (e.lock) { base.owner[e.i] = e.was; base.alloc[e.i] = e.allocWas; } else base.run[e.i] = e.was; }
    return { kind, from, to: T, span, freq: this.freq, sysPhase: P2.SYS_PHASE, base, ops, ev: ev.filter(e => e.t >= from && e.t <= T) };
  }
  //   events: cog k's 16 flags as stretches [a, b) of clocks each was set (b: the clock a POLLxxx / WAITxxx / Jxxx
  //           took it; Infinity: still set), from the log kept while an Events window watches (since: the clock
  //           the log begins)
  if (kind === 'events') {
    const c = this.cogs[k]; if (!c) return null;
    const iv = [], L = c.evLog || [], on = !!c.intState;
    for (let i = 0; i < L.length; i += 3) if (L[i + 2] >= from && L[i + 1] <= T) iv.push({ code: L[i], a: L[i + 1], b: L[i + 2] });
    for (let code = 0; code < 16; code++) {
      if (!on) { if (code >= 1 && code <= 3 && c.ctAt[code] <= T) iv.push({ code, a: c.ctAt[code], b: Infinity }); if (code === 4 && c.bootSe) iv.push({ code, a: -Infinity, b: Infinity }); continue; }
      // (the flag now, as a POLLxxx would read it, without taking it: the trap's caches are put back)
      const h = c.trapHit[code], sc = c.trapScan[code]; let v = false, at = Infinity;
      try { v = this.trapAt(c, code, T); at = c.trapHit[code]; } catch (e) { v = false; }
      c.trapHit[code] = h; c.trapScan[code] = sc;
      if (v && c.trapClr[code] <= T) iv.push({ code, a: code === 4 && c.bootSe ? -Infinity : at, b: Infinity });
    }
    // (v124) ints: INT1..3's states - base [-, s1, s2, s3] the clock before the span, ev the changes in it by clock
    const I = c.intLog || [], all = [], ints = { base: c.intLog ? c.int0.slice() : on ? Array.from(c.intState) : [0, 0, 0, 0], ev: [] };
    for (let i = 0; i < I.length; i += 3) if (I[i] <= T) all.push({ t: I[i], j: I[i + 1], s: I[i + 2] });
    all.sort((x, y) => x.t - y.t);
    for (const e of all) if (e.t < from) ints.base[e.j] = e.s; else ints.ev.push(e);
    return { kind, cog: k, from, to: T, span, since: c.evLog ? c.evFrom : T, on, iv, ints };
  }
  //   fifo: cog k's FIFO from the log kept while a FIFO window watches (ffNote): ev, what happened at which clock of
  //         the span in clock order - a RDFAST / WRFAST / FBLOCK, the FIFO's own hub reads (run on to T here on a
  //         copy: the simulator works them out only when something asks), the longs taken out, the uses - and
  //         base, the level the clock before the span (longs read less longs taken; null: not known, or a WRFAST)
  if (kind === 'fifo') {
    const c = this.cogs[k]; if (!c) return null;
    const L = (c.ffLog || []).slice();
    if (c.ffLog && c.fq.on && c.running && !c.fifoW) this.fqRun({ fq: { ...c.fq, r: c.fq.r.slice(), cap: false }, ffLog: L }, T);
    const all = []; for (let i = 0; i < L.length; i += 4) if (L[i] <= T) all.push({ t: L[i], k: L[i + 1], a: L[i + 2], n: L[i + 3] });
    const ord = [0, 0, 1, 2, 3, 3, 0, 0];                 // (in a clock: a setup first, then the read, the take, the use)
    all.forEach((e, i) => { e.i = i; }); all.sort((x, y) => x.t - y.t || ord[x.k] - ord[y.k] || x.i - y.i);
    let base = null; const ev = [];
    for (const e of all) { delete e.i; if (e.t >= from) { ev.push(e); continue; } base = ffLevel(base, e); }
    return { kind, cog: k, from, to: T, span, since: c.ffLog ? c.ffFrom : T, full: FQ_FULL, depth: FIFO_AHEAD, base, ev };
  }
  //   exec: cog k's steps in the span from the log kept while an Executor window watches (exStep): t0 the clock it
  //         began, pc, w the long there, n its clocks (-1: still in it), to the PC after it
  if (kind === 'exec') {
    const c = this.cogs[k]; if (!c) return null;
    const L = c.exLog || [], ins = [];
    for (let i = 0; i < L.length; i += 6) if (L[i] <= T && (L[i + 3] < 0 || L[i] + L[i + 3] > from || (!L[i + 3] && L[i] >= from))) ins.push({ t0: L[i], pc: L[i + 1], w: L[i + 2], n: L[i + 3], to: L[i + 4], k: L[i + 5] });
    return { kind, cog: k, from, to: T, span, since: c.exLog ? c.exFrom : T, ins };
  }
  return null;
};
const ffLevel =(lvl, e) => e.k === 0 || e.k === 7 ? 0 : e.k === 1 ? null : e.k === 6 ? (e.a < 0 ? null : e.a) : lvl === null ? null : e.k === 2 ? lvl + 1 : e.k === 3 ? lvl - 1 : lvl;
// the windows that need a log kept only while they watch: list = [{ kind, cog }, ...] (the worker's sysWatchL)
P2.prototype.sysWatch = function (list) {
  const has = (kind, id) => list.some(e => e.kind === kind && e.cog === id), now = Math.floor(this.now);
  for (const c of this.cogs) {
    if (has('events', c.id)) { if (!c.evLog) { c.evLog = []; c.evFrom = now; c.intLog = []; c.int0 = c.intState ? Array.from(c.intState) : [0, 0, 0, 0]; } } else { c.evLog = null; c.intLog = null; c.int0 = null; }
    if (has('fifo', c.id)) { if (!c.ffLog) { c.ffFrom = now; c.ffLog = [now, 6, c.fq.on && !c.fifoW ? c.fq.nr - c.fq.np : -1, 0]; } } else c.ffLog = null;
    if (has('exec', c.id)) { if (!c.exLog) { c.exLog = []; c.exFrom = now; } } else c.exLog = null;
  }
};
// at clock t: the hub RAM slice (long address bits 4:2) each cog reaches, and the cog whose turn it is on the sys
// counter (hub_mem.sv's slot rotator sx, hub.sv's sys / sys_s)
P2.hubSlots = t => ({ ram: Array.from({ length: 8 }, (_, c) => (t + 1 + c) & 7), sys: (t - P2.SYS_PHASE) & 7 });
// a cog's result pair at clock t, from its commands and reads: the last result out by t, "there" until a later command
// (at its slot) or the GETQX / GETQY that read it (cog.sv qx_got); init: the pair with no result out by t
function qStateAt(cmds, reads, t, init) {
  let last = null; for (const e of cmds) if (e.out <= t) last = e;
  const s = last ? { known: true, f: last.f, x: last.x, y: last.y, gotX: true, gotY: true } : { ...init }, A = last ? last.out : -Infinity;
  for (const e of cmds) if (e.in >= A && e.in <= t) s.gotX = s.gotY = false;
  for (const r of reads) if (r.at >= A && r.at <= t) { if (r.which) s.gotY = false; else s.gotX = false; }
  return s;
}
P2.sysAt = function (S, t) {
  if (!S || t < S.from || t > S.to) return null;
  if (S.kind === 'cordic') return { t, cogs: S.cogs.map(c => ({ id: c.id,
    wait: c.cmds.filter(e => e.t0 <= t && e.in > t), pipe: c.cmds.filter(e => e.in <= t && e.out > t),
    reading: c.reads.filter(r => r.t0 <= t && r.at > t).length > 0, pair: qStateAt(c.cmds.filter(e => e.t0 <= t), c.reads.filter(r => r.t0 <= t), t, c.base) })) };
  if (S.kind === 'hub') {
    const run = S.base.run.slice(), owner = S.base.owner.slice(), alloc = S.base.alloc.slice();
    for (const e of S.ev) { if (e.t > t) break; if (e.lock) { owner[e.i] = e.v; alloc[e.i] = e.alloc; } else run[e.i] = e.v; }
    return { t, known: S.base.known, run, owner, alloc, ...P2.hubSlots(t), ops: S.ops.filter(o => o.t0 <= t && o.slot + 1 >= t) };
  }
  // (free: the instructions SKIPF stepped over for nothing right before this one - they took no clock)
  if (S.kind === 'exec') { let ins = null; for (const e of S.ins) { if (e.t0 > t) break; if (e.n) ins = e; } if (ins && ins.n >= 0 && t >= ins.t0 + ins.n) ins = null; return { t, known: t >= S.since, ins, clock: ins ? t - ins.t0 : -1, free: ins ? S.ins.filter(e => !e.n && e.t0 === ins.t0) : [] }; }
  if (S.kind === 'fifo') { let level = S.base; const here = []; for (const e of S.ev) { if (e.t > t) break; level = ffLevel(level, e); if (e.t === t) here.push(e); } return { t, known: t >= S.since, level, here }; }
  if (S.kind === 'events') { const flags = new Array(16).fill(false); for (const e of S.iv) if (e.a <= t && t < e.b) flags[e.code] = true;
    const ints = S.ints ? S.ints.base.slice() : [0, 0, 0, 0]; if (S.ints) for (const e of S.ints.ev) { if (e.t > t) break; ints[e.j] = e.s; }
    return { t, known: t >= S.since, flags, ints, taken: S.iv.filter(e => e.b === t).map(e => e.code) }; }
  return null;
};
// ── External SPI chips (v149 PSRAM, v150 flash): a common runner ──
// A device: { kind ('ps' | 'fl'), cs, clk (its CSn and CLK pins), pins (the data pins it can drive), ideal, t (clocks
// followed so far), csL / clkL (their levels then), tl (what it drives: [{ t, w0, w1, d0, d1, v0, v1 }]), ev (CSn / CLK
// changes as the pin log got them), log, warns, wcount, bursts, b (the burst under way), ... }. devRun(d, T) follows
// CSn, CLK and the data pins as the P2 drives them (psDrv: smart pins by drivenLevel, else the pin log) clock by clock
// up to T, skipping stretches where neither CSn nor CLK can change (devNextEv), and calls the device's own handlers
// (this[kind + 'Begin' / 'Rise' / 'Fall' / 'End']). Pin reads overlay what devices drive: levelRaw -> devPin, inPort
// -> devPort. Times are the pin log's (a P2 write shows on its own INA at that clock): the P2's output and input pad
// delays cancel round a chip, so a chip's output reaches INA its output delay after the falling edge's log clock.
// The devices also run eagerly (devCatchUp) at every pin-log write and before WRPIN / WXPIN / WYPIN, no further than
// the slowest running cog has got: run only lazily, a device reached clocks after CLK had become a smart pin and read
// the smart pin's level for times before it existed.
P2.prototype.devSet = function () {
  this.devs = [this.ps, this.fl, this.sd, this.sdn, ...(this.hy || []), ...(this.aos || [])].filter(Boolean);
  if (!this.devs.length) { this.devs = null; this.devPins = null; return; }
  const m = new Uint8Array(64); for (const d of this.devs) for (let p = 0; p < 64; p++) if (d.pins[p]) m[p] = 1;
  this.devPins = m;
};
P2.prototype.devNew = function (kind, cs, clk, ideal, extra) {
  return { kind, cs, clk, ideal, pins: new Uint8Array(64), t: Math.floor(this.now) - 1, csL: 1, clkL: 0, csHiT: -Infinity, rises: 0, lastRise: -1, mhz: 0, maxMhz: 0,
    b: null, tl: [{ t: -Infinity, w0: -Infinity, w1: -Infinity, d0: 0, d1: 0, v0: 0, v1: 0 }], ev: {}, log: [], warns: [], wcount: {}, bursts: 0, ...extra };
};
P2.prototype.devWarn = function (d, t, kind, text) {
  d.wcount[kind] = (d.wcount[kind] || 0) + 1;
  if (d.wcount[kind] <= 20) { d.warns.push({ t, kind, text }); if (d.warns.length > 200) d.warns.splice(0, 100); }
};
// the level the P2 itself drives on a pin at log clock t (cog / streamer from the pin log, smart outputs), or null
P2.prototype.psDrv = function (p, t) {
  if (this.smart[p].mode) return this.drivenLevel(p, t);
  const e = this.logAt(t), w = p >> 5, b = p & 31;
  const d = e ? (w ? e.d1 : e.d0) : (this.pinsDrive || this.pinsDir)[w], o = e ? (w ? e.o1 : e.o0) : this.pinsOut[w];
  return (d >>> b) & 1 ? (o >>> b) & 1 : null;
};
// the pin log's drive and OUT words at clock t, and one pin's driven level from them (null: not driven)
P2.prototype.psWords = function (t) {
  const e = this.logAt(t);
  return e ? [e.d0, e.d1, e.o0, e.o1] : [(this.pinsDrive || this.pinsDir)[0], (this.pinsDrive || this.pinsDir)[1], this.pinsOut[0], this.pinsOut[1]];
};
P2.prototype.psBit = function (W, p) { const w = p >> 5, b = p & 31; return (W[w] >>> b) & 1 ? (W[2 + w] >>> b) & 1 : null; };
// CSn's and CLK's changes as the pin log gets them, in time order: what devNextEv skips by. (Not the pin log itself:
// a waveform smart pin's edges come into it late, out of time order, and then the log can only be scanned)
P2.prototype.devNote = function (t, d0, d1, o0, o1) {
  for (const d of this.devs) for (const pin of (d.watch || [d.cs, d.clk])) {
    const b = 1 << (pin & 31), dw = pin < 32 ? d0 : d1, ow = pin < 32 ? o0 : o1;
    let v = (dw & b) ? ((ow & b) ? (d.od && this.weakHi(pin) ? d.idle[pin] : 1) : 0) : (d.flt && d.flt[pin] ? 2 : d.idle ? d.idle[pin] : pin === d.cs ? 1 : 0); const E = d.ev[pin] || (d.ev[pin] = []);      // (2: not driven, for an add-on's input that asked to be told - float: true)
    // (v255-pre8; ctwardell, the forum #631: "After wrpin(0, P_HIGH_FLOAT | P_LOW_15K) and then pinhigh(0), the pin isn't driven, but the add-on is
    // told 1.") A PIN WHOSE MODE LETS THAT LEVEL FLOAT IS NOT DRIVEN: with DIR high the pad drives a high as its HHH says and a low as its LLL
    // says, and %111 there is "float" (P_HIGH_FLOAT, P_LOW_FLOAT). A float: true input is told null then (padFloats).
    if (v !== 2 && (dw & b) && d.flt && d.flt[pin] && this.padFloats(pin, v)) v = 2;
    const prev = E.length ? E[E.length - 1] : null;
    if (prev && prev[1] === v && prev[0] <= t) continue;
    E.push([t, v]); if (prev && t < prev[0]) E.sort((x, y) => x[0] - y[0]);
    if (E.length > 4096) { let k = 0; while (k < E.length - 2 && E[k + 1][0] < d.t) k++; if (k) E.splice(0, k); }
  }
};
// the first clock in (from, to] where CSn or CLK can change (to + 1: none), from the noted changes and, for a smart pin
// making a waveform on CLK or CSn, its edges; any other smart mode on either pin is followed clock by clock
P2.prototype.devNextEv = function (d, from, to) {
  let nx = to + 1;
  for (const pin of (d.watch || [d.cs, d.clk])) {
    const sp = this.smart[pin];
    if (sp.mode && (!d.watch || ((sp.mode >>> 1) & 31))) {     // (an add-on's pins: a pad setting alone - a pull-up, M = 0 - is in the pin log)
      if (!(sp.wv && this.isWave(sp) && ((sp.mode >>> 6) & 1))) return from + 1;
      const hi = Math.min(to, from + (1 << 20)), e = this.waveEdges(sp, from - 2, hi + 2, 4);
      if (e === null) return from + 1;
      nx = Math.min(nx, e.length ? Math.max(from + 1, Math.floor(e[0][0]) - 2) : hi + 1);
      continue;
    }
    const E = d.ev[pin]; if (!E || !E.length) continue;
    let lo = 0, hi = E.length; while (lo < hi) { const m = (lo + hi) >>> 1; if (E[m][0] <= from) lo = m + 1; else hi = m; }
    if (lo < E.length && E[lo][0] <= to) nx = Math.min(nx, Math.max(from + 1, Math.ceil(E[lo][0])));
  }
  return nx;
};
P2.prototype.devCatchUp = function (t) {
  let lo = t; for (const c of this.cogs) if (c.running && Number.isFinite(c.t) && c.t + this.pinLag() < lo) lo = c.t + this.pinLag();
  for (const d of this.devs) this.devRun(d, lo - 1);
};
P2.prototype.devRun = function (d, T) {
  T = Math.floor(T);
  if (T <= d.t) return;
  if (d.kind === 'ao') return this.aoRun(d, T);            // (v239: an add-on;)
  const K = d.kind;
  for (let t = d.t + 1; t <= T; t++) {
    { const nt = this.devNextEv(d, t - 1, T);           // (nothing on CSn or CLK till then: on to there)
      if (nt > T) { d.t = T; return; }
      if (nt > t) t = nt; }
    if (d.rst !== undefined) { const r = this.psDrv(d.rst, t) ?? 0; if (r !== d.rstL) { d.rstL = r; this.hyReset(d, t, r); } }   // (a HyperBus chip's RESET#, low unless driven: v258-pre5)
    const cs = d.cs < 0 ? 0 : this.psDrv(d.cs, t) ?? 1, clk = this.psDrv(d.clk, t) ?? 0;      // (cs < 0: no chip select - the SD card's own bus, v260-pre6)
    if (cs !== d.csL) {
      if (!cs) {
        if (clk && !d.clkL && !d.ideal) this.devWarn(d, t, 'tcsp', 'CSn fell on the clock CLK rose (CSn must fall before the rising edge)');
        d.rises = 0; d.lastRise = -1; d.mhz = 0; d.maxMhz = 0; d.bursts++;
        this[K + 'Begin'](d, t);
      } else {
        if (clk && !d.clkL && !d.ideal) this.devWarn(d, t, 'tchd', 'CSn went high on the clock CLK rose (CSn must stay low past the rising edge)');
        this[K + 'End'](d, t); d.csHiT = t;
        const last = d.tl[d.tl.length - 1];                // (the chip lets go of its pins as CSn rises)
        if (last.d0 || last.d1) this.devOut(d, t, 0, 0, last.v0, last.v1, d.ideal ? 0 : d.thz);
        d.b = null;
      }
      d.csL = cs;
    }
    if (!cs && clk !== d.clkL) {
      if (clk) { if (d.lastRise >= 0) { d.mhz = this.freq / (t - d.lastRise) / 1e6; if (d.mhz > d.maxMhz) d.maxMhz = d.mhz; } d.lastRise = t; d.rises++; if (d.b) this[K + 'Rise'](d, t); }
      else if (d.b) this[K + 'Fall'](d, t);
    }
    d.clkL = clk; d.t = t;
  }
  if (d.t < T) d.t = T;
};
// what a device drives from log clock t + ns: new values; w0 / w1 (t + hold, t + max delay) bound where a read is marginal
P2.prototype.devOut = function (d, t, d0, d1, v0, v1, ns) {
  const f = this.freq * 1e-9;
  d.tl.push({ t: t + ns * f, w0: d.ideal ? t : t + d.thold * f, w1: d.ideal ? t : t + d.tmax * f, d0, d1, v0, v1 });
  if (d.tl.length > 8192) d.tl.splice(0, 4096);
};
// a data pin's level at a rising edge (and whether it changed on that very clock: the chip then takes the old value)
P2.prototype.devIn = function (d, W, W0, p, t) {
  const sm = this.smart[p].mode;
  let v = sm ? this.drivenLevel(p, t) : this.psBit(W, p), race = false;
  if (W0) { const v0 = sm ? this.drivenLevel(p, t - 1) : this.psBit(W0, p); if (v0 !== v && v0 !== null && v !== null) { race = true; v = v0; } }
  return [v ?? 0, race];
};
P2.prototype.devAt = function (d, t) {
  const tl = d.tl; let lo = 0, hi = tl.length;
  while (lo < hi) { const m = (lo + hi) >>> 1; if (tl[m].t <= t) lo = m + 1; else hi = m; }
  return lo ? lo - 1 : 0;
};
P2.prototype.devMarginal = function (d, k, t, w, m) {
  if (d.ideal) return;
  const nx = d.tl[k + 1], cur = d.tl[k], why = d.kind === 'hy' ? d.who + ': read data sampled within 1 ns of where it changes (' + d.tckd + ' ns after its clock edge here; the datasheet allows ' + (d.fl ? '1 .. 5.5' : '1 .. 8') + '): a real chip a little faster or slower would give the other byte - move the read by a clock'
    : 'read data sampled within the output hold .. delay of its falling edge: works only if the chip\'s delay is on the right side (tune the read delay)';
  if (nx && t >= nx.w0 && t < nx.w1 && (((w ? nx.v1 ^ cur.v1 : nx.v0 ^ cur.v0) & m) || ((w ? nx.d1 ^ cur.d1 : nx.d0 ^ cur.d0) & m))) this.devWarn(d, Math.floor(t), 'marginal', why);
  else if (t < cur.w1 && t >= cur.w0 && k > 0) { const pv = d.tl[k - 1]; if (((w ? pv.v1 ^ cur.v1 : pv.v0 ^ cur.v0) & m)) this.devWarn(d, Math.floor(t), 'marginal', why); }
};
// one pin: a device's level, or -1 when none drives it (levelRaw: the P2 isn't driving it)
// (v154) a read from outside run() - the worker's snapshot reading INA / INB at the run's end clock, a view - runs the
// chips no further than the last instruction's clock: past it, a cog waiting for an event (WAITSE, a smart pin) may yet
// wake and drive their pins at an earlier clock than the read's, and a chip run past that would miss it (the ROM's
// flash boot read garbage when a frame's snapshot landed while cog 0 waited)
P2.prototype.devCap = function (t) { return this.inRun || this.lastT === undefined ? t : Math.min(t, this.lastT); };
// (v255-pre8; ctwardell: "wake() not honoured during long waits ... An add-on asking to wake every 10 ms got 1 call in 0.5 s, against 50 with a
// busy loop. So expect checks on status can read old values.") THE ADD-ONS' TIME AT A LOOK FROM OUTSIDE A RUN (their windows, their status, a
// test's end). devCap holds a chip to the last instruction's clock, for a cog that may yet wake EARLIER than the look and drive the pins. A
// cog in a timed wait (WAITX, a waitms) cannot: it runs next at its own clock, c.t. So with every running cog at a known clock the add-ons go
// to the earliest of those (no further than the look); only with a cog waiting for an event (no clock known) is it the last instruction's.
P2.prototype.aoCap = function (t) {
  if (this.inRun || this.lastT === undefined) return t;
  const was = Math.min(t, this.lastT); let lo = t; for (const c of this.cogs) if (c.running) { if (!Number.isFinite(c.t)) return was; if (c.t < lo) lo = c.t; }
  return lo - 1 - was > 1000 ? lo - 1 : was;      // (a wait: no instruction takes a thousand clocks. Less than that and the look is where it always was)
};
P2.prototype.devPin = function (p, t) {
  for (const d of this.devs) {
    if (!d.pins[p]) continue;
    this.devRun(d, this.devCap(t)); const k = this.devAt(d, t), e = d.tl[k], w = p >> 5, m = 1 << (p & 31);
    if (!((w ? e.d1 : e.d0) & m)) continue;
    this.devMarginal(d, k, t, w, m);
    return ((w ? e.v1 : e.v0) >>> (p & 31)) & 1;
  }
  return -1;
};
// a port's levels with the devices' drive over the plain pins the P2 isn't driving (inPort)
P2.prototype.devPort = function (w, t, v) {
  for (const dv of this.devs) {
    this.devRun(dv, this.devCap(t)); const k = this.devAt(dv, t), e = dv.tl[k]; let d = w ? e.d1 : e.d0;
    if (!d) continue;
    const L = this.logAt(t); let pd = L ? (w ? L.d1 : L.d0) : (this.pinsDrive || this.pinsDir)[w];
    if (dv.od) { const ow = L ? (w ? L.o1 : L.o0) : this.pinsOut[w]; for (let i = 0; i < 32; i++) if (((d & pd) >>> i) & 1 && ((ow >>> i) & 1) && this.weakHi(w * 32 + i)) pd &= ~(1 << i); }
    if (d & pd) this.devWarn(dv, Math.floor(t), 'fight', 'the P2 and the chip both drive a pin (bus contention)');
    for (let i = 0; i < 32; i++) if (((d >>> i) & 1) && this.smart[w * 32 + i].mode) d &= ~(1 << i);   // (smart / pad-mode pins read through levelAt)
    d = (d & ~pd) >>> 0; if (!d) continue;
    this.devMarginal(dv, k, t, w, d);
    v = ((v & ~d) | ((w ? e.v1 : e.v0) & d)) >>> 0;
  }
  return v;
};
// (v239: the built-in motor, its AS5600 and the LED strings are gone from the simulator - they are add-ons now,
// tests/addons/motor.addon.txt and leds.addon.txt, run by the add-on layer below. What follows is what that layer uses.)
// a pin driven high through a pull-up resistor (WRPIN's HHH, in a logic pad mode): a device on an open-drain bus wins
// a plain pin (no smart mode's own pad: M[12:9] = 0) driven to level lv through a drive that is "float": HHH = %111 for a high, LLL = %111 for a low
P2.prototype.padFloats = function (p, lv) { const m = this.smart[p].mode >>> 0; return !((m >>> 17) & 15) && ((m >>> (lv ? 11 : 8)) & 7) === 7; };
P2.prototype.weakHi = function (p) { const m = this.smart[p].mode >>> 0; return !((m >>> 17) & 15) && ((m >>> 11) & 7) !== 0 && ((m >>> 11) & 7) !== 7; };
P2.prototype.moLevel = function (d, p, t) { const v = this.psDrv(p, t); return v === null ? (d.flt && d.flt[p] ? 2 : d.idle[p]) : d.flt && d.flt[p] && this.padFloats(p, v) ? 2 : v; };      // (v255-pre8: driven through a "float" drive is not driven - devNote)
// a device's watched pins' changes from its clock to T, in time order: [[clock, pin, level]] and each pin's level just
// after its clock (lv) - a waveform smart pin's from waveEdges, a plain pin's from the noted changes; null when a pin is
// a smart pin in some other mode (then the device goes clock by clock, as the SPI chips do)
P2.prototype.devEdges = function (d, from, T) {
  const ev = [], lv = {};
  for (const p of d.watch) {
    const sp = this.smart[p], M = (sp.mode >>> 1) & 31;
    lv[p] = this.moLevel(d, p, from + 1);
    if (M) {
      if (sp.wv && sp.wv.run && this.isWave(sp) && ((sp.mode >>> 6) & 1)) {
        let a = from, guard = 0;
        while (a < T && guard++ < 64) { const b = Math.min(T, a + (1 << 18)), e = this.waveEdges(sp, a, b, 1 << 16); if (e === null) return null; for (const x of e) ev.push([x[0], p, x[1] ? 1 : 0]); a = b; }
      } else return null;
      continue;
    }
    const E = d.ev[p]; if (!E) continue;
    let lo = 0, hi = E.length; while (lo < hi) { const m = (lo + hi) >>> 1; if (E[m][0] <= from) lo = m + 1; else hi = m; }
    for (let k = lo; k < E.length && E[k][0] <= T; k++) ev.push([E[k][0], p, E[k][1]]);
  }
  if (ev.length > 1) ev.sort((x, y) => x[0] - y[0]);
  return { ev, lv };
};
// ── ADD-ONS: A DEVICE THAT IS CODE (v239; docs/ADDONS-DESIGN.md "Kind 2"). THE PIN SIDE. ──
// An add-on is an object of plain functions over a state it makes itself:
//   pins:    [{ name: 'SER', dir: 'in' }, { name: 'QH', dir: 'out', drive: 'push-pull' | 'open-drain', idle: 0 | 1 }, ...]
//            in: it is told this pin's changes. out: it may drive it. Both ('io') for a bus line. idle: what an input
//            reads while the chip does not drive it (a pull-up: 1).
//   make(settings) -> state            everything it remembers; plain data, so the chip can be copied with it
//   edge(state, t, pin, level)         a watched pin changed at t seconds; may return what it now drives:
//                                      [{ pin: 'QH', level: 0 | 1 | null }]  (null: it lets go of the pin)
//   advance(state, t)                  its own doings on to t seconds (physics, a shift finishing); may return the same
//   wake(state) -> t | null            when it must be run next with no edge (a timeout, a conversion done)
//   view(state), signals(state)        for its window, the Scope and an AI: read at screen rate, never in the chip's path
// It is NOT called every clock. It is run to a clock when somebody needs its state - a pin read that it may drive, its
// window, an AI - and is then given its watched pins' changes since it last ran, in time order (devEdges: batched, as the
// built-in devices' are). Times are seconds; pins are its own names (the board says which chip pin each is).
// What it drives goes on the device's timeline (devOut) and is read by the chip through devPin / devPort as any chip's.
//   edge(state, t, pin, level, more)   more: another of its pins changes at this very time (the next call) - wait for it
// An add-on whose code throws is taken off its pins and not called again (aoFail); its error shows in its window.
// NOT YET: an input that ANOTHER device drives (it sees what the P2 drives, and idle otherwise); output delays; the P1.
// ── (v242) A LOGIC PIN ON A BREADBOARD NODE, A VOLTS PIN ON A CHIP PIN ──
// Chip, 7 Dec 2026: "Yep, we need that to work" (any add-on pin on any pin or node: chip -> sub-circuit -> device
// add-on -> load). The block says it: SER=m1 puts the 74HC595's SER on node m1; OUT1=P8 puts a 24 V output on P8.
// - A volts pin on a chip pin is nothing new to the solver: the pin is a net (P8), the add-on's source is on it.
// - A LOGIC pin on a node is kept as one of its nodes (d.nodes[NAME], logic: 1) and translated here, so the add-on's
//   code is what it was (edge(), { pin, level }):
//   OUT: level 0 -> 0 V behind AO_ROUT ohms; 1 -> AO_VIO behind AO_ROUT (open-drain: let go); null -> let go. A pin
//        with a pull-up (idle: 1 on an input, pull: 'up') has AO_RUP to AO_VIO on the node whenever it does not drive.
//   IN:  the node's volts after EACH STEP of the solver (bbPush -> bbLogic): above AO_VH it is 1, below AO_VL it is 0,
//        between them what it was (a slow edge does not chatter). A change is an edge at that step's clock: the
//        add-on is run to there at once (with the chip pins' changes up to there, in time order) and what it answers
//        is on its nodes from the next step. So such an add-on is NOT brought to T ahead of the circuit as the
//        others are - it goes with the steps, its wake-ups too (d.wkc) - and whoever needs it at T (its window, a
//        pin read) has the circuit stepped to T first (aoRun). A step taken ahead of now waits (c.lpend) until the
//        chip is there: what the chip's pins do before then is not known yet.
P2.AO_VIO = 3.3; P2.AO_ROUT = 25; P2.AO_RUP = 10000; P2.AO_VH = 1.85; P2.AO_VL = 1.45;
P2.prototype.bbLogic = function (c, t) {
  if (c.lpend && c.lpend.length) while (c.lpend.length && c.lpend[c.lpend.length - 1].t >= t) c.lpend.pop();      // (stepped again from before it)
  if (!this.aos) return;
  if (t > Math.floor(this.now)) { (c.lpend || (c.lpend = [])).push({ t, v: c.lts.map(q => q.k >= 0 ? c.x[q.k] : q.k === -3 || q.k === undefined ? 0 : bbFix(q.k)) }); if (c.lpend.length > 64) c.lpend.shift(); return; }
  this.bbLogicAt(c, t, null);
};
P2.prototype.bbLogicAt = function (c, t, vs) {
  const L = c.lts; let run = null;
  for (let i = 0; i < L.length; i++) {
    const q = L[i], d = this.aos[q.ao], N = d && d.nodes[q.name]; if (!N || d.err || t <= d.t) continue;
    const v = vs ? vs[i] : q.k >= 0 ? c.x[q.k] : q.k === -3 || q.k === undefined ? 0 : bbFix(q.k), lv = v > P2.AO_VH ? 1 : v < P2.AO_VL ? 0 : N.lev;
    if (lv !== N.lev) { N.lev = lv; (d.nq || (d.nq = [])).push([t, q.name, lv]); }
    if ((d.nq && d.nq.length) || d.wkc <= t || (run && run.has(d)) || (d.watch.length && this.devNextEv(d, d.t, t) <= t)) (run || (run = new Set())).add(d);      // (pre2: or an edge on a chip pin of its own - what it then puts on a node is there for the next step, not when someone next looks)
  }
  if (run) for (const d of run) { const was = this.aoBusy; this.aoBusy = 1; try { this.aoRun1(d, t); } catch (e) { this.aoFail(d, t, d.doing || 'a call', e); } finally { this.aoBusy = was; } d.t = t; this.aoWk(d); }
};
// its next wake-up as a clock (an add-on that goes with the solver's steps)
P2.prototype.aoWk = function (d) {
  let w = null; if (d.ao.wake && !d.err) { try { w = d.ao.wake(d.st); } catch (e) { w = null; } }
  d.wkc = w === null || w === undefined || !(w === w) ? Infinity : Math.max(d.t + 1, Math.ceil(d.t + (w + (d.lag || 0) - this.seconds(d.t)) * this.freq));
};
// (v242-pre8) the add-on library, for an add-on's STATUS: its declared variables read after every call, the changes and its notes logged (src/addons.js)
let aoLib_ = null; const aoLib = () => aoLib_ || (aoLib_ = typeof VAddons !== 'undefined' ? VAddons : typeof require === 'function' ? require('./addons.js') : null);
P2.prototype.aoNew = function (def, pinMap, state, name, nodeMap, lnodeMap) {
  const watch = [], idle = new Uint8Array(64), flt = new Uint8Array(64), nameOf = new Array(64).fill(null), pinOf = {}, od = new Uint8Array(64); let outs = 0, ods = 0;
  const d = this.devNew('ao', -1, -1, true, { ao: def, name: name || (def.about && def.about.name) || 'add-on', st: state, watch, idle, flt, nameOf, pinOf, odPin: od, lvl: new Int8Array(64).fill(-1), dw: [0, 0], vw: [0, 0], calls: 0 });
  const given = {}; for (const k in pinMap) given[k.toLowerCase()] = pinMap[k];      // (the board's names without regard to case)
  { const AL = aoLib(); if (AL && AL.statusStart) AL.statusStart(d); }
  d.nodes = {}; d.nodeN = 0;                          // (v239-pre15) its pins that carry volts: NAME -> { net, and what it has put there: clocks lt, conductances lg, volts lv }
  for (const q of def.pins || []) {
    if (q.node) { const net = nodeMap && nodeMap[q.name]; if (net) { d.nodes[q.name] = { net, lt: [-1e300], lg: [0], lv: [0], i: 0 }; d.nodeN++; } continue; }
    { const net = lnodeMap && lnodeMap[q.name];     // (v242) a logic pin on a node: one of its nodes, with what it is as a logic pin
      if (net) { const up = !!((q.idle && q.dir !== 'out') || q.pull === 'up');
        d.nodes[q.name] = { net, lt: [-1e300], lg: [up ? 1 / P2.AO_RUP : 0], lv: [up ? P2.AO_VIO : 0], i: 0, logic: 1, in: q.dir !== 'out' ? 1 : 0, out: q.dir !== 'in' ? 1 : 0, od: q.drive === 'open-drain' ? 1 : 0, up: up ? 1 : 0, lev: q.idle ? 1 : 0 };
        d.nodeN++; if (q.dir !== 'out') d.lin = (d.lin || 0) + 1; continue; } }
    const p = given[q.name.toLowerCase()]; if (!(p >= 0 && p < 64)) continue;
    // (v255-pre8; ctwardell: "With { addon probe F=P0 G=P0 }, only F gets edges, and there's no warning.") TWO OF ITS INPUTS MAY BE ON ONE CHIP
    // PIN: each is told the pin's changes as its own kind of input sees them (d.share[p]: { name, flt, idle, last }; one float: true and one
    // plain - the plain one is told its idle level while the pin floats). Anything but two inputs on one pin is said (d.shareWarn).
    if (nameOf[p]) { const first = (def.pins || []).find(x => x.name === nameOf[p]);
      if (q.dir !== 'in' || !first || first.dir !== 'in') { (d.shareWarn || (d.shareWarn = [])).push(q.name + '=P' + p + ': P' + p + ' is ' + nameOf[p] + '\'s already (only two inputs can share a chip pin)'); continue; }
      const kind = x => ({ name: x.name, flt: !!x.float, idle: x.idle ? 1 : 0, last: x.float ? null : x.idle ? 1 : 0 });
      const S = d.share || (d.share = {}); (S[p] || (S[p] = [kind(first)])).push(kind(q)); pinOf[q.name] = p;
      if (q.float) { flt[p] = 1; d.lvl[p] = 2; } if (q.idle) { idle[p] = 1; this.ext[p >> 5] = (this.ext[p >> 5] | (1 << (p & 31))) >>> 0; }
      continue; }
    nameOf[p] = q.name; pinOf[q.name] = p; idle[p] = q.idle ? 1 : 0;
    if (q.float && q.dir === 'in') flt[p] = 1;      // (v254: an input that is told when the pin floats - its level is then 2 in here, null to its edge)
    if (q.dir !== 'out') { watch.push(p); d.lvl[p] = flt[p] ? 2 : idle[p]; }
    if (q.dir !== 'in') { d.pins[p] = 1; outs++; if (q.drive === 'open-drain') { od[p] = 1; ods++; } }
    if ((q.idle && q.dir !== 'out') || q.pull === 'up') this.ext[p >> 5] = (this.ext[p >> 5] | (1 << (p & 31))) >>> 0;      // (its pull-up, as the AS5600 breakout's; pull: 'up' - one on an output it only pulls low)
  }
  d.od = outs > 0 && ods === outs;
  if (flt.some(x => x)) { const F = this.aoFlt || (this.aoFlt = [0, 0]); for (let p = 0; p < 64; p++) if (flt[p]) F[p >> 5] = (F[p >> 5] | (1 << (p & 31))) >>> 0; }
  return d;
};
// (v239-pre21) make(settings, wired): wired says which of its pins the block connected - { IN_A: 'P0', OUT1: 'm1' } - so
// an add-on can treat a pin that is not there as tied (a driver's enable left off the board is tied high)
P2.aoWired = C => Object.assign(Object.fromEntries(Object.entries(C.pins || {}).map(([k, p]) => [k, 'P' + p])), C.nodes || {}, C.lnodes || {});
// the add-ons on the board: [{ def, pins: { NAME: chip pin }, settings, name }]
// (v239-pre5) or { text, ... }: the add-on as its text (src/addons.js makes the object, inside its fence). One that does
// not read, or whose make() throws, is not put on the board and is listed with its error (aoBad -> addonsNow).
P2.prototype.setAddons = function (list) {
  this.aos = []; this.aoBad = [];
  const VA = typeof VAddons !== 'undefined' ? VAddons : typeof require === 'function' ? require('./addons.js') : null;
  for (const a of list || []) {
    if (!a) continue;
    let def = a.def;
    if (!def && a.text != null) { const c = VA ? VA.compile(a.text) : { error: 'this simulator cannot read add-ons' }; if (c.error) { this.aoBad.push({ name: a.name || a.type || 'add-on', type: a.type, error: c.error }); continue; } def = c.def; }
    if (!def || typeof def.make !== 'function') continue;
    const C = VA && VA.connect ? VA.connect(def, a) : { pins: a.pins || {}, nodes: {}, settings: a.settings || {}, errors: [] };      // (which keys are its pins, which its nodes, which settings)
    const sets = VA ? VA.settingsOf(def, C.settings) : { ...C.settings };
    let st; try { st = def.make({ ...sets }, P2.aoWired(C)); if (!st || typeof st !== 'object') throw new Error('make(settings) did not answer a state'); }
    catch (e) { this.aoBad.push({ name: a.name || a.type || 'add-on', type: a.type, error: 'make(settings) threw: ' + (e && e.message || e) }); continue; }
    const d = this.aoNew(def, C.pins, st, a.name, C.nodes, C.lnodes); d.wkc = Infinity; if (d.lin) this.aoWk(d); d.type = a.type || (def.about && def.about.name) || ''; d.user = a.text != null; d.sets = sets;
    { const un = (def.pins || []).filter(q => !q.node && !q.optional && d.pinOf[q.name] === undefined && !d.nodes[q.name]).map(q => q.name), nn = (def.pins || []).filter(q => q.node && !q.optional && !d.nodes[q.name]).map(q => q.name), W = C.errors.slice();
      if (d.shareWarn) W.push(...d.shareWarn);
      if (un.length) W.push('not on any chip pin or node: ' + un.join(', '));
      if (nn.length) W.push('not on any node: ' + nn.join(', '));
      if (W.length) d.warn = W.join('; '); }
    this.aos.push(d);
  }
  this.devSet();
  if (this.aos.some(d => d.nodeN) || (this.circ && this.circ.terms.length)) this.bbRebuild(false);      // (their nodes are nets of the circuit - with no breadboard too)
};
// an add-on's own code threw: it is taken off its pins and not called again; its error is kept for its window and an AI
P2.prototype.aoFail = function (d, T, during, e) {
  d.err = { during, message: String(e && e.message || e), at: this.seconds(Math.max(0, T)) };
  d.dw = [0, 0]; d.vw = [0, 0]; const last = d.tl[d.tl.length - 1]; if (last.d0 || last.d1) this.devOut(d, T, 0, 0, 0, 0, 0);
  for (const nm in d.nodes || {}) this.aoNodeSet(d, nm, null, 0, Math.floor(Math.max(0, T)));
};
// ── AN ADD-ON'S NODES (v239-pre15). Chip, 6 Dec 2026, of the NCV7724B's outputs: "those are 24V signals. They need to be
// available to the breadboard and scope, but cannot be connected to pins"; "Let's use 'node'". A pin declared
// node: true is on a breadboard node by its name (its block: OUT1=m1a). What the add-on answers for it -
// { pin, volts, ohms } - is that voltage behind that resistance from the node to ground (volts null: it lets go), and
// is one more source in the breadboard's solver, as a gen part is: kept as a short log of (clock, conductance, volts)
// so the circuit can be stepped again from an earlier clock exactly (a rewind, a copy of the chip). The add-on is
// given its nodes when it is called - io.NAME = { volts, amps } (amps: out of the add-on into the node), read from the
// circuit at that clock, and only if it looks. It is not called at the solver's steps: to look again it asks by wake().
P2.prototype.aoNodeAt = function (q, t) {
  const d = this.aos && this.aos[q.ao], N = d && d.nodes[q.name]; if (!N) return null;
  let i = N.lt.length - 1; while (i > 0 && N.lt[i] > t) i--; N.i = i; return N;
};
P2.prototype.aoNodeSet = function (d, name, volts, ohms, t) {
  const N = d.nodes && d.nodes[name]; if (!N) return;
  const off = volts === null || volts === undefined || !(+volts === +volts), g = off ? 0 : 1 / Math.max(1e-3, +ohms || 0), v = off ? 0 : Math.max(-400, Math.min(400, +volts));
  let L = N.lt.length - 1; while (L > 0 && N.lt[L] > t) { N.lt.pop(); N.lg.pop(); N.lv.pop(); L--; }
  if (N.lg[L] === g && N.lv[L] === v) return;
  const c = this.circ;
  if (c && !c.busy) this.bbSync(c, t);                 // (the circuit as it was up to t; from t on with this)
  if (N.lt[L] === t) { N.lg[L] = g; N.lv[L] = v; } else { N.lt.push(t); N.lg.push(g); N.lv.push(v); }
  if (c) { c.steady = 0; c.sigN = -1;
    if (N.lt.length > 96) { const h = c.hist, keep = h && h.len ? Math.min(c.anchor.t, h.t[h.start]) : c.anchor.t; let k = 0; while (k + 1 < N.lt.length - 1 && N.lt[k + 1] <= keep) k++; if (k > 0) { N.lt.splice(0, k); N.lg.splice(0, k); N.lv.splice(0, k); } } }
};
// its nodes as a call at clock t finds them: read from the circuit only when the add-on looks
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
P2.prototype.aoIo = function (d, t) {
  const hub = d.ao && d.ao.memory && d.ao.memory.anywhere === true ? (d.hubIo || (d.hubIo = aoHubIo(() => this.hub, this.hub.length))) : null;
  if (!d.nodeN) return hub ? { hub } : undefined;
  const io = {}, self = this; let got = null; if (hub) Object.defineProperty(io, 'hub', { value: hub });
  const read = () => { if (got) return got; got = {}; const c = self.circ, was = self.aoBusy; self.aoBusy = 1;
    try { for (const nm in d.nodes) { const N = d.nodes[nm], k = c ? c.ref[N.net] : undefined; let L = N.lt.length - 1; while (L > 0 && N.lt[L] > t) L--;
      const volts = k === undefined || k === -3 ? 0 : k >= 0 ? (c.busy ? c.x[k] : self.bbAt(c, k, t)) : bbFix(k); got[nm] = { volts, amps: N.lg[L] * (N.lv[L] - volts) }; } } finally { self.aoBusy = was; }
    return got; };
  for (const nm in d.nodes) Object.defineProperty(io, nm, { enumerable: true, get: () => read()[nm] });
  return io;
};
// what an add-on's call answered: onto its timeline at clock t
P2.prototype.aoApply = function (d, t, outs) {
  if (d.slog) aoLib().track(d, this.seconds(t), outs);      // (v242-pre8: its status read, what changed and its notes logged with the time)
  if (!outs || !outs.length) return;
  let ch = false;
  for (const o of outs) {
    if (d.nodeN && d.nodes[o.pin]) { const N = d.nodes[o.pin];
      if (!N.logic) this.aoNodeSet(d, o.pin, o.volts, o.ohms, Math.floor(t));
      else if (N.out) { const lv = o.level === null || o.level === undefined ? -1 : o.level ? 1 : 0;      // (v242: a logic pin on a node - its level as volts behind its output's resistance)
        if (lv === 0) this.aoNodeSet(d, o.pin, 0, P2.AO_ROUT, Math.floor(t)); else if (lv === 1 && !N.od) this.aoNodeSet(d, o.pin, P2.AO_VIO, P2.AO_ROUT, Math.floor(t));
        else if (N.up) this.aoNodeSet(d, o.pin, P2.AO_VIO, P2.AO_RUP, Math.floor(t)); else this.aoNodeSet(d, o.pin, null, 0, Math.floor(t)); }
      continue; }
    const p = d.pinOf[o.pin]; if (p === undefined || !d.pins[p]) continue;
    const w = p >> 5, m = (1 << (p & 31)) >>> 0, lv = o.level === null || o.level === undefined ? -1 : o.level ? 1 : 0, drv = lv === 0 || (lv === 1 && !d.odPin[p]);
    const nd = drv ? (d.dw[w] | m) >>> 0 : (d.dw[w] & ~m) >>> 0, nv = lv === 1 ? (d.vw[w] | m) >>> 0 : (d.vw[w] & ~m) >>> 0;
    if (nd !== d.dw[w] || nv !== d.vw[w]) { d.dw[w] = nd; d.vw[w] = nv; ch = true; }
  }
  if (ch) this.devOut(d, t, d.dw[0], d.dw[1], d.vw[0], d.vw[1], 0);
};
P2.prototype.aoRun = function (d, T) {
  if (d.err) { d.t = T; return; }
  // (v242) one that listens on a node: the circuit is stepped to T first - its steps give it the node's edges in
  // their order, and run it as they go
  if (d.lin && !this.aoBusy) { const c = this.circ; if (c && !c.busy && c.t < Math.floor(T)) this.bbAdvance(c, Math.floor(T)); if (d.t >= T) return; }
  const was = this.aoBusy; this.aoBusy = 1;           // (v239-pre15: while it is asked, the circuit it moves does not ask it again)
  try { this.aoRun1(d, T); } catch (e) { this.aoFail(d, T, d.doing || 'a call', e); } finally { this.aoBusy = was; }
  d.t = T; if (d.lin) this.aoWk(d);
};
// (v239-pre5) pins that change at one clock are given one after the other with more = true on all but the last: an
// add-on that must see them together (a motor driver's three inputs, SCL and SDA) waits for more = false.
P2.prototype.aoRun1 = function (d, T) {
  const A = d.ao, st = d.st, from = d.t, f = this.freq;
  // its own wake-ups due by clock c (the clock of a time in seconds: from this run's start, at the clock rate now)
  const s0 = this.seconds(from), wakes = c => { if (!A.wake) return; const lim = this.seconds(c);
    for (let g = 0; g < 100000; g++) { d.doing = 'wake'; const w = A.wake(st); if (w === null || w === undefined || w !== w) { d.lag = 0; return; }
      // (v255-pre4; RossH, 17 Dec 2026: "If wake() returns a time already passed, advance() is called with those past times and the drives are applied
      // at once, so a byte that should take ~87 us goes out in an instant.") A SCHEDULE BEGUN IN THE PAST KEEPS ITS SPACING. A wake-up that is new and
      // already behind this run's start (an act() or an edge() that counted on from a time the add-on had kept) is served now, and what follows it in
      // the add-on's own times is served the same d.lag seconds on - a bit time apart, not all at one clock. advance is told the add-on's own time, as
      // ever (the schedule is one piece to it); the catch-up call at a run's end is in that time too. The shift ends with the schedule (wake() null), or
      // when a wake-up is not behind the last one's real time any more (the add-on counts from the time that is again).
      if (d.lag && w >= d.lagAt) d.lag = 0;
      let real = w + (d.lag || 0); if (real < s0) { d.lag = s0 - w; d.lagAt = s0; real = s0; }
      if (!(real <= lim)) return; d.calls++; d.doing = 'advance'; if (d.lag) d.lagAt = real;
      { const tw = Math.max(from + 1, Math.min(c, Math.ceil(from + (real - s0) * f))); this.aoApply(d, tw, A.advance ? A.advance(st, w, this.aoIo(d, tw)) : null); } d.doing = 'wake'; if (A.wake(st) === w) return; } };
  const L3 = v => v === 2 ? 2 : v ? 1 : 0;      // (v254) a level in here: 0, 1, or 2 = the pin is not driven (only a float: true input ever has 2)
  const one = (t, p, lv, more) => { wakes(t); d.lvl[p] = lv;
    if (d.share && d.share[p]) {      // (two inputs on this chip pin: each told what it sees, those that changed, more = true on all but the last)
      const X = d.share[p].map(x => [x, lv === 2 ? (x.flt ? null : d.idle[p]) : lv]).filter(e => e[1] !== e[0].last);
      X.forEach((e, k) => { e[0].last = e[1]; d.calls++; d.doing = 'edge'; this.aoApply(d, t, A.edge(st, this.seconds(t), e[0].name, e[1], more || k + 1 < X.length, this.aoIo(d, t))); }); return; }
    d.calls++; d.doing = 'edge'; this.aoApply(d, t, A.edge(st, this.seconds(t), d.nameOf[p], lv === 2 ? null : lv, more, this.aoIo(d, t))); };
  // the watched pins' levels at one clock: those that changed, in the pins' order
  const all = (t, lv) => { let last = -1; for (const p of d.watch) if (L3(lv(p)) !== d.lvl[p]) last = p; if (last < 0) return; for (const p of d.watch) { const v = L3(lv(p)); if (v !== d.lvl[p]) one(t, p, v, p !== last); } };
  const E = d.watch.length ? this.devEdges(d, from, T) : { ev: [], lv: {} };
  // (v242) its logic pins on nodes: the edges the solver's steps found (d.nq: [clock, its pin's name, level]), in with the chip pins' by time
  let NQ = null; if (d.nq && d.nq.length) { NQ = d.nq.filter(e => e[0] <= T); d.nq = d.nq.filter(e => e[0] > T); if (!NQ.length) NQ = null; }
  const oneN = (t, nm, lv, more) => { wakes(t); d.calls++; d.doing = 'edge'; this.aoApply(d, t, A.edge(st, this.seconds(t), nm, lv, more, this.aoIo(d, t))); };
  if (E === null) {                                  // (a smart pin in some other mode: clock by clock, as the SPI chips go)
    for (let t = from + 1; t <= T; t++) { const nt = this.devNextEv(d, t - 1, T); if (nt > T) break; t = nt; all(t, p => this.moLevel(d, p, t)); }
    if (NQ) NQ.forEach((e, k) => oneN(Math.max(from + 1, e[0]), e[1], e[2], k + 1 < NQ.length && NQ[k + 1][0] === e[0]));
  } else {
    all(from + 1, p => E.lv[p]);
    const ev = NQ ? E.ev.concat(NQ).sort((x, y) => x[0] - y[0]) : E.ev, n = ev.length;
    for (let k = 0; k < n; k++) {
      const e = ev[k];
      if (typeof e[1] === 'string') { oneN(Math.max(from + 1, e[0]), e[1], e[2], k + 1 < n && ev[k + 1][0] === e[0]); continue; }
      const lv = L3(e[2]); if (lv === d.lvl[e[1]]) continue;
      let more = false; for (let j = k + 1; j < n && ev[j][0] === e[0]; j++) if (ev[j][1] !== e[1] && (typeof ev[j][1] === 'string' || L3(ev[j][2]) !== d.lvl[ev[j][1]])) { more = true; break; }
      one(e[0], e[1], lv, more);
    }
  }
  wakes(T);
  if (A.advance) { d.doing = 'advance'; this.aoApply(d, T, A.advance(st, this.seconds(T) - (d.lag || 0), this.aoIo(d, T))); }
};
// the add-ons as their windows and an AI see them
P2.prototype.addonsNow = function () {
  const T = this.aoCap(this.now);
  const safe = (d, k) => { const A = d.ao; if (!A[k]) return k === 'signals' ? [] : null; try { const v = A[k](d.st); return k === 'signals' ? (Array.isArray(v) ? v : []) : v; } catch (e) { if (!d.err) d.err = { during: k, message: String(e && e.message || e), at: this.seconds(T) }; return k === 'signals' ? [] : null; } };
  return [...(this.aos || []).map(d => { this.devRun(d, T); const A = d.ao;
    // what it drives now, by its own pin names (null: let go)
    const drives = {}; for (const n in d.pinOf) { const p = d.pinOf[n]; if (!d.pins[p]) continue; const w = p >> 5, m = (1 << (p & 31)) >>> 0; drives[n] = (d.dw[w] & m) ? ((d.vw[w] & m) ? 1 : 0) : (d.odPin[p] && (d.vw[w] & m) ? 1 : null); }
    let nodes; if (d.nodeN) { nodes = {}; const io = this.aoIo(d, Math.floor(T)); for (const nm in d.nodes) { const N = d.nodes[nm], L = N.lt.length - 1, x = io[nm]; nodes[nm] = { node: N.net, volts: x.volts, amps: x.amps, puts: N.lg[L] ? { volts: N.lv[L], ohms: 1 / N.lg[L] } : null }; } }
    return { name: d.name, type: d.type || (A.about && A.about.name) || '', about: A.about || null, pins: { ...d.pinOf }, nodes, drives, settings: d.sets || {}, view: safe(d, 'view'), signals: safe(d, 'signals'), calls: d.calls,
      actions: (A.actions || []).map(a => ({ name: a.name, args: a.args, says: a.says })), window: !!A.window, warning: d.warn || undefined, error: d.err || undefined, ...(d.slog ? aoLib().statusFace(d) : {}) }; }),
    ...(this.aoBad || []).map(b => ({ name: b.name, type: b.type || '', pins: {}, view: null, signals: [], calls: 0, actions: [], error: { during: 'reading it', message: b.error } }))];
};
// (v242-pre8) an add-on's status and its log, for an AI's questions: at (seconds: the variables as they were then; left out:
// now), from / to (seconds: the changes and notes between), max entries
P2.prototype.addonStatus = function (name, q) {
  const d = (this.aos || []).find(x => x.name === name) || (this.aos || []).find(x => x.name.toLowerCase() === String(name).toLowerCase()); if (!d) return { error: 'no add-on on the board is called ' + name + ((this.aos || []).length ? ' (there: ' + this.aos.map(x => x.name).join(', ') + ')' : '') };
  this.devRun(d, this.devCap(this.now)); const AL = aoLib(), now = this.seconds(this.devCap(this.now)); q = q || {};
  if (!d.slog) return { error: name + ' keeps no status' };
  const H = AL.history(d, q.from, q.to, q.max);
  return { name: d.name, addon: d.type || '', seconds: now, at: q.at === undefined || q.at === null ? now : q.at, status: AL.hasStatus(d.ao) ? AL.statusAt(d, q.at === undefined || q.at === null ? null : q.at) : null, declared: AL.statusDecl(d.ao),
    noStatus: AL.hasStatus(d.ao) ? undefined : 'this add-on declares no status (it was written before v242): only its view and its notes', history: H.entries, more: H.more, changes: H.changes, notes: H.notes, notKept: H.notKept,
      tooOld: H.keptFrom !== undefined && q.at !== undefined && q.at !== null && q.at < H.keptFrom ? 'the log no longer reaches back to ' + q.at + ' s (its ' + H.notKept + ' oldest entries are gone; it starts at ' + H.keptFrom + ' s): this status is as it was at ' + H.keptFrom + ' s' : undefined };
};
P2.prototype.addonAct = function (name, action, args) {
  const d = (this.aos || []).find(x => x.name === name) || (this.aos || []).find(x => x.name.toLowerCase() === String(name).toLowerCase()); if (!d) return { error: 'no add-on on the board is called ' + name + ((this.aos || []).length ? ' (there: ' + this.aos.map(x => x.name).join(', ') + ')' : '') };
  if (d.err) return { error: name + ' stopped: its ' + d.err.during + ' threw: ' + d.err.message };
  if (!d.ao.act) return { error: name + ' has no actions' };
  // (v255-pre4; RossH, 17 Dec 2026) AN ACT IS AT THE TIME THAT IS - this.now, as the host's serial bytes are (serialIn) - not at the last instruction's
  // clock (devCap: right for a READ from outside a run, which must not run a chip past a cog that may yet wake earlier). A program that waits - WAITX
  // between polls, a cog parked on an event - has its last instruction long behind `now`: the act was put THERE, and so was everything it began: a
  // UART add-on's byte lay wholly in the past of every cog that looked ("a byte that should take ~87 us goes out in an instant"), and one act after
  // another landed on the same clock. The add-on is run to now first; an edge a cog makes before now after this is given to it late (at now), not lost.
  this.devRun(d, Math.floor(this.now));
  const wasB = this.aoBusy; this.aoBusy = 1;
  // (v255-pre4) act is GIVEN the time (its fifth argument, seconds): what it begins, it can begin from now. (A schedule it leaves in the past all the same keeps its spacing: aoRun1.)
  let r; try { const ta = Math.max(d.t, Math.floor(this.now)); r = d.ao.act(d.st, action, args || {}, this.aoIo(d, ta), this.seconds(ta)); this.aoApply(d, ta, r && r.drive); } catch (e) { this.aoFail(d, Math.floor(this.devCap(this.now)), 'act("' + action + '")', e); return { error: name + ': act threw: ' + d.err.message }; } finally { this.aoBusy = wasB; }
  if (r && typeof r === 'object' && 'drive' in r) { r = { ...r }; delete r.drive; }
  return r === undefined || r === null ? { done: action } : r;
};
// memory: 4 KB pages made when written; unwritten bytes are random (a hash of chip and address: a PSRAM at power-up) or
// $FF (an erased flash). cowClone: a copy shares the pages, and either side copies one before writing it
let psOwn = 0;
const PS_AMASK = 0x7FFFFF;   // (v257-pre10) an APS6404L is 64 Mbit: A22..A0 of the 24 sent; a flash (seed null) passes its own 24 bits
function PsMem(chip, seed, mask) { this.chip = chip; this.seed = seed; this.pages = new Map(); this.own = ++psOwn; this.mask = mask || (seed === null ? 0xFFFFFF : PS_AMASK); }   // (mask: a HyperRAM's 16 MB, a HyperFlash's 32 MB - v258-pre5)
PsMem.prototype.rnd = function (a) {
  if (this.seed === null) return 0xFF;
  let h = Math.imul((a ^ this.seed) >>> 0, 0x9E3779B1) ^ Math.imul(this.chip + 1, 0x85EBCA77);
  h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15;
  return h & 255;
};
PsMem.prototype.get = function (a) { a &= this.mask; const p = this.pages.get(a >>> 12); return p ? p.b[a & 4095] : this.rnd(a); };
PsMem.prototype.page = function (a) {
  const k = (a & this.mask) >>> 12; let p = this.pages.get(k);
  if (!p) { const b = new Uint8Array(4096); for (let i = 0; i < 4096; i++) b[i] = this.rnd((k << 12) | i); p = { b, o: this.own }; this.pages.set(k, p); }
  else if (p.o !== this.own) { p = { b: p.b.slice(), o: this.own }; this.pages.set(k, p); }
  return p.b;
};
PsMem.prototype.set = function (a, v) { this.page(a)[a & 4095] = v & 255; };
PsMem.prototype.cowClone = function () { const o = new PsMem(this.chip, this.seed, this.mask); o.pages = new Map(this.pages); this.own = ++psOwn; return o; };
P2.PsMem = PsMem;

// ── PSRAM (v149): 1, 2, 4 or 8 APS6404L-style QSPI PSRAMs, 64 Mbit (8M x 8) each: 23 address bits, as the part (v257-pre10; it was 16M x 8 until then - the P2-EC32MB is 4 x 8 MB), on the P2 Edge's pins ──
// CSn = P57 and CLK = P56 for all of them; chip i's SIO3..SIO0 = P(55-4i)..P(52-4i), so the data bus is P52..P55
// (4 bits), P48..P55 (8), P40..P55 (16) or P24..P55 (32), P55 its MSB. Each chip has its own memory and its own
// SPI / QPI state. From the APS6404L datasheet (Rev. 2.3): the chip takes its inputs on CLK's rising edge and puts
// read data out tACLK (2 .. 5.5 ns) after a falling edge, held tKOH (1.5 ns) past the next; it powers up in SPI mode.
// Commands: SPI 03 read (serial, 0 wait, 33 MHz), 0B fast read (serial, 8 wait), EB quad read (quad address, 6 wait),
// 02 write (serial), 38 quad write (quad address and data), 35 enter QPI, 66 / 99 reset, C0 wrap toggle, 9F read ID
// (24 address bits, then MF ID $0D, KGD $5D, ...); QPI: EB (6 wait), 0B (4 wait, 66 MHz), 02 / 38 write, F5 exit QPI,
// 66 / 99, C0. A burst is linear (crosses its 1 KB page at 84 MHz or below) or, after C0, wraps in 32 bytes.
// Timing 'real': the new data at fall + PS_TACLK (typical), a read between fall + tKOH and fall + tACLK max is noted
// as marginal; data changing on the clock CLK rises is a setup / hold race (the chip takes the old value).
// Timing 'ideal': data out at the falling edge's own clock, inputs as they are on the rising edge's clock.
// Random at power-up (the same every run). The chips are not reset with the P2.
const PS_TACLK = envN('P2_PS_TACLK_NS', 3.5), PS_TCPH = 18, PS_TCEM = 8e-6;
const PS_PIN0 = 52, PS_CLK = 56, PS_CS = 57;
// n chips (0: none), timing 'real' | 'ideal'
P2.prototype.setPsram = function (n, timing) {
  n = [1, 2, 4, 8].includes(n | 0) ? n | 0 : 0;
  if (!n) { this.ps = null; this.devSet(); return; }
  const d = this.devNew('ps', PS_CS, PS_CLK, timing === 'ideal', { n, thold: 1.5, tmax: 5.5, thz: 5.5,
    chips: Array.from({ length: n }, (_, i) => ({ qpi: false, wrap32: false, resetEn: false, mem: new PsMem(i, 0x5EED0000) })) });
  for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) d.pins[PS_PIN0 - 4 * i + j] = 1;
  this.ps = d; this.devSet();
};
P2.prototype.psBegin = function (d, t) {
  if (!d.ideal && (t - d.csHiT) / this.freq * 1e9 < PS_TCPH) this.devWarn(d, t, 'tcph', `CSn high for only ${((t - d.csHiT) / this.freq * 1e9).toFixed(1)} ns between bursts (tCPH 18 ns)`);
  d.b = { t0: t, c: d.chips.map(() => ({ st: 'cmd', k: 0, sh: 0, cmd: -1, q: false, w: 0, addr: 0, a: 0, n: 0, out: false, bit: 7, hi: true, id: null, crossed: 0 })) };
};
// a rising edge at clock t: every chip takes its SIO pins
P2.prototype.psRise = function (d, t) {
  const W = this.psWords(t), W0 = d.ideal ? null : this.psWords(t - 1);
  for (let i = 0; i < d.n; i++) {
    const base = PS_PIN0 - 4 * i; let nib = 0, race = false;
    for (let j = 0; j < 4; j++) { const [v, r] = this.devIn(d, W, W0, base + j, t); nib |= v << j; race = race || r; }
    const c = d.b.c[i];
    if (race && !c.out) this.devWarn(d, t, 'race', `chip ${i}: SIO changed on the clock CLK rose (setup / hold 2 ns: the chip took the old value)`);
    this.psClock(d, i, c, nib, t);
  }
};
// one chip, one rising edge, the nibble on its SIO3..SIO0
P2.prototype.psClock = function (d, i, c, nib, t) {
  const chip = d.chips[i], si = nib & 1;
  if (c.st === 'cmd') {
    if (chip.qpi) { c.sh = (c.sh << 4) | nib; c.k += 4; } else { c.sh = (c.sh << 1) | si; c.k++; }
    if (c.k < 8) return;
    c.cmd = c.sh & 255; c.k = 0; c.sh = 0;
    const q = chip.qpi, cmd = c.cmd;
    if (cmd !== 0x99) chip.resetEn = false;
    // [address quad?, wait, data quad?, read?]
    const R = q ? { 0xEB: [1, 6, 1, 1], 0x0B: [1, 4, 1, 1], 0x02: [1, 0, 1, 0], 0x38: [1, 0, 1, 0] }
      : { 0x03: [0, 0, 0, 1], 0x0B: [0, 8, 0, 1], 0xEB: [1, 6, 1, 1], 0x02: [0, 0, 0, 0], 0x38: [1, 0, 1, 0], 0x9F: [0, 0, 0, 1] };
    const r = R[cmd];
    if (r) { c.aq = !!r[0]; c.w = r[1]; c.q = !!r[2]; c.rd = !!r[3]; c.st = 'addr'; return; }
    if ((q && [0xF5, 0x66, 0x99, 0xC0].includes(cmd)) || (!q && [0x35, 0x66, 0x99, 0xC0].includes(cmd))) { c.st = 'done'; return; }
    c.st = 'bad'; this.devWarn(d, t, 'cmd', `chip ${i}: command $${cmd.toString(16).toUpperCase().padStart(2, '0')} is not one the chip has in ${q ? 'QPI' : 'SPI'} mode (ignored to CSn high)`);
    return;
  }
  if (c.st === 'addr') {
    if (c.aq) { c.sh = (c.sh << 4) | nib; c.k += 4; } else { c.sh = (c.sh << 1) | si; c.k++; }
    if (c.k < 24) return;
    c.addr = c.a = c.sh & PS_AMASK; c.k = 0; c.sh = 0;
    if (c.cmd === 0x9F) c.id = [0x0D, 0x5D, 0, 0, 0, 0, 0, 0];
    if (c.rd) { if (c.w) c.st = 'wait'; else c.st = 'out'; }
    else c.st = 'in';
    return;
  }
  if (c.st === 'wait') { if (++c.k >= c.w) { c.st = 'out'; c.k = 0; } return; }
  if (c.st === 'in') {
    if (c.q) { c.sh = (c.sh << 4) | nib; c.k += 4; } else { c.sh = (c.sh << 1) | si; c.k++; }
    if (c.k < 8) return;
    chip.mem.set(c.a, c.sh & 255); c.n++; c.k = 0; c.sh = 0; this.psNext(d, i, c, t);
  }
};
// the address after a byte: linear (its 1 KB page crossed at 84 MHz or below only) or, after C0, round 32 bytes
P2.prototype.psNext = function (d, i, c, t) {
  const chip = d.chips[i];
  if (chip.wrap32) { c.a = (c.a & ~31) | ((c.a + 1) & 31); return; }
  c.a = (c.a + 1) & PS_AMASK;
  if (!(c.a & 0x3FF)) { c.crossed++; if (d.mhz > 84) this.devWarn(d, t, 'page', `chip ${i}: a linear burst crossed a 1 KB page at ${d.mhz.toFixed(1)} MHz (84 MHz at most)`); }
};
// a falling edge at clock t: the chips reading out put their next nibble (QPI / quad) or bit (SPI, on SIO1)
P2.prototype.psFall = function (d, t) {
  let any = false; const last = d.tl[d.tl.length - 1]; let d0 = last.d0, d1 = last.d1, v0 = last.v0, v1 = last.v1;
  for (let i = 0; i < d.n; i++) {
    const c = d.b.c[i]; if (c.st !== 'out') continue;
    const chip = d.chips[i], base = PS_PIN0 - 4 * i;
    let nib, drv;
    const byte = () => c.id ? (c.id[c.n] ?? 0) : chip.mem.get(c.a);
    if (c.q) { nib = c.hi ? byte() >>> 4 : byte() & 15; drv = 15; if (!c.hi) { c.n++; if (!c.id) this.psNext(d, i, c, t); } c.hi = !c.hi; }
    else { nib = ((byte() >>> c.bit) & 1) << 1; drv = 2; if (--c.bit < 0) { c.bit = 7; c.n++; if (!c.id) this.psNext(d, i, c, t); } }
    c.out = true; any = true;
    for (let j = 0; j < 4; j++) {
      const p = base + j, w = p >> 5, m = 1 << (p & 31), dv = (drv >>> j) & 1, lv = (nib >>> j) & 1;
      if (w) { d1 = dv ? d1 | m : d1 & ~m; v1 = lv ? v1 | m : v1 & ~m; } else { d0 = dv ? d0 | m : d0 & ~m; v0 = lv ? v0 | m : v0 & ~m; }
    }
  }
  if (any) this.devOut(d, t, d0 >>> 0, d1 >>> 0, v0 >>> 0, v1 >>> 0, d.ideal ? 0 : PS_TACLK);
};
P2.prototype.psEnd = function (d, t) {
  const b = d.b; if (!b) return;
  const secs = (t - b.t0) / this.freq;
  if (secs > PS_TCEM) this.devWarn(d, t, 'tcem', `CSn low for ${(secs * 1e6).toFixed(2)} us (tCEM 8 us: refresh is held off, data may be lost)`);
  const lim = { 0x03: 33, 0x9F: 33 };
  for (let i = 0; i < d.n; i++) {
    const c = b.c[i], chip = d.chips[i];
    if (c.st === 'done') {
      if (c.cmd === 0x35) chip.qpi = true; else if (c.cmd === 0xF5) chip.qpi = false; else if (c.cmd === 0xC0) chip.wrap32 = !chip.wrap32;
      else if (c.cmd === 0x66) chip.resetEn = true; else if (c.cmd === 0x99) { if (chip.resetEn) { chip.qpi = false; chip.wrap32 = false; } chip.resetEn = false; }
    }
    if (i === 0 || c.cmd !== b.c[0].cmd) {
      const name = { 0x03: 'READ', 0x0B: 'FAST READ', 0xEB: 'QUAD READ', 0x02: 'WRITE', 0x38: 'QUAD WRITE', 0x35: 'ENTER QPI', 0xF5: 'EXIT QPI', 0x66: 'RESET ENABLE', 0x99: 'RESET', 0xC0: 'WRAP TOGGLE', 0x9F: 'READ ID' }[c.cmd] || (c.cmd < 0 ? '(no command)' : 'unknown');
      d.log.push({ t0: b.t0, t1: t, chip: i, cmd: c.cmd, name, addr: c.addr, n: c.n, rd: !!c.rd && c.st !== 'bad', mhz: +d.maxMhz.toFixed(1), clocks: d.rises, qpi: chip.qpi, cross: c.crossed, all: i === 0 && b.c.every(x => x.cmd === c.cmd) });
      if (d.log.length > 400) d.log.splice(0, 200);
      const mx = c.cmd === 0x0B && chip.qpi ? 66 : lim[c.cmd] || 133;
      if (d.maxMhz > mx + 0.05 && c.cmd >= 0) this.devWarn(d, t, 'mhz' + c.cmd, `${name}: CLK at ${d.maxMhz.toFixed(1)} MHz (${mx} MHz at most)`);
    }
  }
};
// the PSRAM window's view
P2.prototype.psView = function (addr, len) {
  const d = this.ps; if (!d) return null;
  this.devRun(d, this.devCap(Number.isFinite(this.now) ? this.now : d.t));
  const a0 = addr & PS_AMASK & ~15, n = Math.min(1024, len || 256), rows = [];
  for (let a = a0; a < a0 + n; a += 16) rows.push({ a, chips: d.chips.map(c => Array.from({ length: 16 }, (_, j) => c.mem.get(a + j))) });
  const b = d.b && d.b.c[0];
  return { n: d.n, ideal: d.ideal, t: d.t, mhz: this.freq / 1e6, cs: d.csL, chips: d.chips.map(c => ({ qpi: c.qpi, wrap32: c.wrap32 })),
    burst: b ? { t0: d.b.t0, st: b.st, cmd: b.cmd, addr: b.addr, a: b.a, n: b.n, rises: d.rises, mhz: +d.mhz.toFixed(1) } : null,
    log: d.log.slice(-60), warns: d.warns.slice(-60), wcount: { ...d.wcount }, bursts: d.bursts, addr: a0, rows };
};

// ── Flash (v150): a Winbond W25Q128JV-IQ (128 Mbit SPI NOR) as the P2 Edge wires it: CS# P61, CLK P60, DI P59 (P2 -> flash),
// DO P58 (flash -> P2); /WP and /HOLD pulled up, so single SPI (and dual output, DO + DI). From the W25Q128JV datasheet
// (Rev. M): DI taken on CLK's rising edge, DO changes on the falling edge, valid tCLQV (6 ns max) after it, held tCLQX
// (1.5 ns); 03 read to 50 MHz (fR), everything else to 133 MHz; tSHSL 10 ns (50 after a program / erase / status write).
// Status register 1: BUSY, WEL, BP0-2, TB, SEC, SRP; 2: SRL, QE (1 from the factory on -IQ parts), LB1-3, CMP, SUS;
// 3: WPS, DRV1-0 (%11 at shipping). Program / erase need WEL (06), end on a byte boundary, are ignored while BUSY, and
// clear WEL; a page program ANDs its bytes in and wraps within its 256-byte page. Busy times (typical): tW 10 ms, tPP 0.4
// ms, tSE (4 KB) 45 ms, tBE1 (32 KB) 120 ms, tBE2 (64 KB) 150 ms, tCE 40 s; ideal timing: a few clocks. IDs: JEDEC
// (9F) EF 40 18; 90 / AB: EF 17. Block protection (BP / TB / SEC / CMP, the individual block locks) is kept in its bits
// but not enforced; suspend / resume, SFDP and the quad commands (IO2 / IO3 aren't wired) are noted and ignored.
// The memory is non-volatile: the worker keeps it from run to run (setFlash with the last run's memory).
const FL_CS = 61, FL_CLK = 60, FL_DI = 59, FL_DO = 58, FL_TCLQV = envN('P2_FL_TCLQV_NS', 5);
const FL_BUSY = { tw: 10e-3, pp: 0.4e-3, se: 45e-3, be1: 120e-3, be2: 150e-3, ce: 40, rst: 30e-6, sec: 0.4e-3 };
const FL_UID = [0xD2, 0x63, 0x14, 0x80, 0x1B, 0x4A, 0x2F, 0x29];
P2.prototype.setFlash = function (timing, mem) {
  if (!timing) { this.fl = null; this.devSet(); return; }
  const d = this.devNew('fl', FL_CS, FL_CLK, timing === 'ideal', { thold: 1.5, tmax: 6, thz: 7,
    mem: mem || new PsMem(0, null), sr: [0, 0x02, 0x60], wel: 0, busyUntil: -Infinity, busyWhat: '', pd: false, resetEn: false, lastWrite: false,
    secr: [null, null, null, null] });
  d.pins[FL_DO] = 1; d.pins[FL_DI] = 1;
  this.fl = d; this.devSet();
};
P2.prototype.flBusy = function (d, t) { return t < d.busyUntil; };
P2.prototype.flSr = function (d, n, t) { return n === 0 ? (d.sr[0] & 0xFC) | (d.wel << 1) | (this.flBusy(d, t) ? 1 : 0) : n === 1 ? d.sr[1] | 0x02 : d.sr[2]; };
// (P61, the flash's CS#, is the SD card's CLK: while the card is clocked the flash sees CS# toggle with no clock -
// not a command, nothing logged or noted; tSHSL is checked at a selection's first rising edge)
P2.prototype.flBegin = function (d, t) {
  d.b = { gap: (t - d.csHiT) / this.freq * 1e9, t0: t, st: 'cmd', k: 0, sh: 0, cmd: -1, addr: 0, a: 0, n: 0, need: 0, dum: 0, out: null, bit: 7, dual: false, data: [], bits: 0, ign: '' };
};
// the bytes a read command puts out, one at a time (k: the byte's index)
P2.prototype.flByte = function (d, b, k, t) {
  switch (b.cmd) {
    case 0x05: return this.flSr(d, 0, t); case 0x35: return this.flSr(d, 1, t); case 0x15: return this.flSr(d, 2, t);
    case 0x9F: return [0xEF, 0x40, 0x18][k] ?? 0;
    case 0x90: return ((k + (b.addr & 1)) & 1) ? 0x17 : 0xEF;
    case 0xAB: return 0x17;
    case 0x4B: return FL_UID[k] ?? 0;
    case 0x3D: return 0;
    case 0x5A: return 0xFF;
    case 0x48: { const r = (b.addr >>> 12) & 3, s = d.secr[r]; return r ? (s ? s[(b.addr + k) & 255] : 0xFF) : 0xFF; }
    default: return d.mem.get(b.addr + k);
  }
};
P2.prototype.flRise = function (d, t) {
  const b = d.b, W = this.psWords(t), W0 = d.ideal ? null : this.psWords(t - 1);
  if (d.rises === 1) { const need = d.lastWrite ? 50 : 10; if (!d.ideal && b.gap < need) this.devWarn(d, t, 'tshsl', `CS# high for only ${b.gap.toFixed(1)} ns (tSHSL ${need} ns${d.lastWrite ? ' after a program / erase / status write' : ''})`); d.lastWrite = false; }
  const [si, race] = this.devIn(d, W, W0, FL_DI, t);
  if (b.st === 'out' || b.st === 'ign') return;
  if (race) this.devWarn(d, t, 'race', 'DI changed on the clock CLK rose (setup 1 ns / hold 2 ns: the flash took the old value)');
  b.sh = (b.sh << 1) | si; b.k++; b.bits++;
  if (b.st === 'cmd') {
    if (b.k < 8) return;
    const cmd = b.cmd = b.sh & 255; b.k = 0; b.sh = 0;
    const hx = '$' + cmd.toString(16).toUpperCase().padStart(2, '0');
    if (cmd !== 0x99) d.resetEn = false;
    if (cmd === 0xFF) { b.st = 'ign'; b.ign = ''; return; }   // (all ones: a continuous-read mode reset, as the boot ROM sends first - nothing to do)
    if (d.pd && cmd !== 0xAB) { b.st = 'ign'; b.ign = 'powered down (only AB wakes it)'; return; }
    if (this.flBusy(d, t) && ![0x05, 0x35, 0x15, 0x75].includes(cmd)) { b.st = 'ign'; b.ign = 'busy'; this.devWarn(d, t, 'busy', `${hx} sent while BUSY (${d.busyWhat}): ignored - only the status reads and suspend are taken`); return; }
    // [address bytes, dummy bytes, then: 'out' (read), 'in' (data in), 'end' (nothing more)]
    const C = { 0x06: [0, 0, 'end'], 0x04: [0, 0, 'end'], 0x50: [0, 0, 'end'], 0x05: [0, 0, 'out'], 0x35: [0, 0, 'out'], 0x15: [0, 0, 'out'],
      0x01: [0, 0, 'in'], 0x31: [0, 0, 'in'], 0x11: [0, 0, 'in'], 0x03: [3, 0, 'out'], 0x0B: [3, 1, 'out'], 0x3B: [3, 1, 'out'], 0x02: [3, 0, 'in'],
      0x20: [3, 0, 'end'], 0x52: [3, 0, 'end'], 0xD8: [3, 0, 'end'], 0xC7: [0, 0, 'end'], 0x60: [0, 0, 'end'], 0x9F: [0, 0, 'out'], 0x90: [3, 0, 'out'],
      0xAB: [0, 3, 'out'], 0xB9: [0, 0, 'end'], 0x4B: [0, 4, 'out'], 0x66: [0, 0, 'end'], 0x99: [0, 0, 'end'], 0x48: [3, 1, 'out'], 0x42: [3, 0, 'in'],
      0x44: [3, 0, 'end'], 0x5A: [3, 1, 'out'], 0x3D: [3, 0, 'out'], 0x36: [3, 0, 'end'], 0x39: [3, 0, 'end'], 0x7E: [0, 0, 'end'], 0x98: [0, 0, 'end'],
      0x77: [0, 3, 'in'], 0x75: [0, 0, 'end'], 0x7A: [0, 0, 'end'] }[cmd];
    if (!C) {
      b.st = 'ign';
      b.ign = [0x6B, 0xEB, 0x32, 0x94, 0xE7, 0xE3].includes(cmd) ? 'quad (IO2 / IO3 are /WP and /HOLD, not wired to the P2)' : [0xBB, 0x92].includes(cmd) ? 'dual I/O (not modelled)' : 'not a W25Q128JV command';
      this.devWarn(d, t, 'cmd', `${hx}: ${b.ign} - ignored to CS# high`); return;
    }
    if (cmd === 0x5A || cmd === 0x75 || cmd === 0x7A) this.devWarn(d, t, 'nomodel', `${hx}: ${cmd === 0x5A ? 'SFDP reads $FF here' : 'suspend / resume are not modelled'}`);
    b.need = C[0]; b.dum = C[1]; b.then = C[2]; b.dual = cmd === 0x3B;
    b.st = b.need ? 'addr' : b.dum ? 'dummy' : b.then;
    if (b.st === 'out') b.out = 0;
    return;
  }
  if (b.st === 'addr') {
    if (b.k < 8 * b.need) return;
    b.addr = b.sh & 0xFFFFFF; b.k = 0; b.sh = 0;
    b.st = b.dum ? 'dummy' : b.then; if (b.st === 'out') b.out = 0;
    return;
  }
  if (b.st === 'dummy') { if (b.k < 8 * b.dum) return; b.k = 0; b.sh = 0; b.st = b.then; if (b.st === 'out') b.out = 0; return; }
  if (b.st === 'in') { if (b.k < 8) return; b.data.push(b.sh & 255); b.k = 0; b.sh = 0; return; }
};
// a falling edge: a read puts out its next bit on DO (or, dual output 3B, two: DO = IO1, DI = IO0)
P2.prototype.flFall = function (d, t) {
  const b = d.b; if (b.st !== 'out') return;
  const byte = this.flByte(d, b, b.out, t), last = d.tl[d.tl.length - 1];
  let d1 = last.d1, v1 = last.v1;
  const set = (p, lv) => { const m = 1 << (p & 31); d1 |= m; v1 = lv ? v1 | m : v1 & ~m; };
  if (b.dual) { set(FL_DO, (byte >>> b.bit) & 1); set(FL_DI, (byte >>> (b.bit - 1)) & 1); b.bit -= 2; }
  else { set(FL_DO, (byte >>> b.bit) & 1); b.bit--; }
  if (b.bit < 0) { b.bit = 7; b.out++; b.n++; }
  this.devOut(d, t, last.d0, d1 >>> 0, last.v0, v1 >>> 0, d.ideal ? 0 : FL_TCLQV);
};
P2.prototype.flEnd = function (d, t) {
  const b = d.b; if (!b || !d.rises) { d.csHiT = t; return; }
  // (fewer than 8 bits: not a command - nothing done, nothing logged. On the P2 Edge the SD card's CS is the flash's CLK:
  // each SD command's CS rising, while the SD clock (the flash's CS#) is low, is one flash clock - harmless, as on a board)
  if (b.cmd < 0) return;
  const cmd = b.cmd, hx = cmd >= 0 ? '$' + cmd.toString(16).toUpperCase().padStart(2, '0') : '';
  const whole = (b.bits % 8) === 0, busyFor = (what, s) => { d.busyUntil = t + (d.ideal ? 8 : s * this.freq); d.busyWhat = what; d.wel = 0; d.lastWrite = true; };
  let did = '';
  if (b.st !== 'ign' && cmd >= 0) {
    const needWel = [0x01, 0x31, 0x11, 0x02, 0x20, 0x52, 0xD8, 0xC7, 0x60, 0x42, 0x44].includes(cmd);
    if (needWel && !whole) { this.devWarn(d, t, 'bits', `${hx}: CS# rose after ${b.bits} bits, not on a byte boundary - ignored`); did = 'ignored (not on a byte boundary)'; }
    else if (needWel && !d.wel) { this.devWarn(d, t, 'wel', `${hx} without WRITE ENABLE (06) first - ignored`); did = 'ignored (WEL = 0)'; }
    else switch (cmd) {
      case 0x06: d.wel = 1; break;
      case 0x04: d.wel = 0; break;
      case 0x01: case 0x31: case 0x11: {
        const n = cmd === 0x01 ? 0 : cmd === 0x31 ? 1 : 2;
        if (b.data.length) { const v = b.data[0]; d.sr[n] = n === 0 ? v & 0xFC : n === 1 ? (v & 0x79) | 0x02 | (d.sr[1] & 0x38) | (v & 0x38) : v & 0x64; did = 'SR' + (n + 1) + ' = $' + d.sr[n].toString(16).toUpperCase().padStart(2, '0'); }
        busyFor('status register write', FL_BUSY.tw); break;
      }
      case 0x02: {
        const a0 = b.addr, data = b.data.slice(-256), pg = d.mem.page(a0);
        for (let k = 0; k < data.length; k++) { const a = (a0 & ~255) | ((a0 + k) & 255); pg[a & 4095] &= data[k]; }
        if ((a0 & 255) + b.data.length > 256) this.devWarn(d, t, 'wrap', `PAGE PROGRAM at $${a0.toString(16).toUpperCase().padStart(6, '0')}: ${b.data.length} bytes ran past the 256-byte page and wrapped to its start`);
        did = `${b.data.length} bytes`; busyFor('page program', FL_BUSY.pp); break;
      }
      case 0x20: case 0x52: case 0xD8: case 0xC7: case 0x60: {
        const sz = cmd === 0x20 ? 4096 : cmd === 0x52 ? 32768 : cmd === 0xD8 ? 65536 : 1 << 24, a0 = cmd === 0xC7 || cmd === 0x60 ? 0 : b.addr & ~(sz - 1);
        if (sz === 1 << 24) d.mem.pages.clear(); else for (let a = a0; a < a0 + sz; a += 4096) d.mem.pages.delete(a >>> 12);
        did = `${sz >= 1 << 20 ? 'all 16 MB' : sz / 1024 + ' KB'} from $${a0.toString(16).toUpperCase().padStart(6, '0')}`;
        busyFor(cmd === 0x20 ? 'sector erase' : cmd === 0x52 ? '32 KB block erase' : cmd === 0xD8 ? '64 KB block erase' : 'chip erase', cmd === 0x20 ? FL_BUSY.se : cmd === 0x52 ? FL_BUSY.be1 : cmd === 0xD8 ? FL_BUSY.be2 : FL_BUSY.ce); break;
      }
      case 0x42: case 0x44: {
        const r = (b.addr >>> 12) & 3;
        if (!r) { this.devWarn(d, t, 'cmd', `${hx}: security register address $${b.addr.toString(16)} is not 1, 2 or 3 - ignored`); break; }
        if (cmd === 0x44) d.secr[r] = null; else { const s = d.secr[r] || (d.secr[r] = new Uint8Array(256).fill(0xFF)); b.data.slice(-256).forEach((v, k) => { s[(b.addr + k) & 255] &= v; }); }
        busyFor(cmd === 0x44 ? 'security register erase' : 'security register program', cmd === 0x44 ? FL_BUSY.se : FL_BUSY.sec); break;
      }
      case 0xB9: d.pd = true; break;
      case 0xAB: d.pd = false; break;
      case 0x66: d.resetEn = true; break;
      case 0x99: if (d.resetEn) { d.wel = 0; d.busyUntil = t + (d.ideal ? 8 : FL_BUSY.rst * this.freq); d.busyWhat = 'reset'; d.pd = false; did = 'reset'; } d.resetEn = false; break;
    }
  }
  const name = { 0x06: 'WRITE ENABLE', 0x04: 'WRITE DISABLE', 0x50: 'VOLATILE SR WRITE ENABLE', 0x05: 'READ STATUS 1', 0x35: 'READ STATUS 2', 0x15: 'READ STATUS 3', 0x01: 'WRITE STATUS 1', 0x31: 'WRITE STATUS 2',
    0x11: 'WRITE STATUS 3', 0x03: 'READ', 0x0B: 'FAST READ', 0x3B: 'DUAL OUTPUT READ', 0x02: 'PAGE PROGRAM', 0x20: 'SECTOR ERASE', 0x52: 'BLOCK ERASE 32K', 0xD8: 'BLOCK ERASE 64K', 0xC7: 'CHIP ERASE', 0x60: 'CHIP ERASE',
    0x9F: 'JEDEC ID', 0x90: 'MFR / DEVICE ID', 0xAB: 'RELEASE POWER-DOWN', 0xB9: 'POWER-DOWN', 0x4B: 'UNIQUE ID', 0x66: 'RESET ENABLE', 0x99: 'RESET', 0x48: 'READ SECURITY REG', 0x42: 'PROGRAM SECURITY REG',
    0x44: 'ERASE SECURITY REG', 0xFF: 'MODE RESET', 0x5A: 'READ SFDP', 0x3D: 'READ BLOCK LOCK', 0x36: 'BLOCK LOCK', 0x39: 'BLOCK UNLOCK', 0x7E: 'GLOBAL LOCK', 0x98: 'GLOBAL UNLOCK', 0x77: 'SET BURST WRAP', 0x75: 'SUSPEND', 0x7A: 'RESUME' }[cmd] || (cmd < 0 ? '(no command)' : 'unknown');
  const rd = b.then === 'out' && b.st === 'out';
  // (status polling: one entry with a count, so a long BUSY wait doesn't push everything else out of the log)
  const pv = d.log[d.log.length - 1];
  if (pv && pv.cmd === cmd && [0x05, 0x35, 0x15].includes(cmd) && !did && !pv.did && b.st !== 'ign') { pv.k = (pv.k || 1) + 1; pv.t1 = t; return; }
  d.log.push({ k: 1, t0: b.t0, t1: t, cmd, name, addr: [0x03, 0x0B, 0x3B, 0x02, 0x20, 0x52, 0xD8, 0x48, 0x42, 0x44, 0x5A, 0x3D, 0x36, 0x39].includes(cmd) ? b.addr : -1, n: rd ? b.out : b.data.length, rd, mhz: +d.maxMhz.toFixed(1), clocks: d.rises, did: b.st === 'ign' && b.ign ? 'ignored (' + b.ign + ')' : did });
  if (d.log.length > 400) d.log.splice(0, 200);
  const mx = cmd === 0x03 ? 50 : 133;
  if (d.maxMhz > mx + 0.05 && cmd >= 0 && b.st !== 'ign') this.devWarn(d, t, 'mhz' + cmd, `${name}: CLK at ${d.maxMhz.toFixed(1)} MHz (${mx} MHz at most${cmd === 0x03 ? ' for 03 READ: use 0B FAST READ above that' : ''})`);
};
// the Flash window's view
P2.prototype.flView = function (addr, len) {
  const d = this.fl; if (!d) return null;
  const now = Number.isFinite(this.now) ? this.now : d.t; this.devRun(d, this.devCap(now));
  const a0 = addr & 0xFFFFFF & ~15, n = Math.min(1024, len || 256), rows = [];
  for (let a = a0; a < a0 + n; a += 16) rows.push({ a, b: Array.from({ length: 16 }, (_, j) => d.mem.get(a + j)) });
  let used = 0; for (const k of d.mem.pages.keys()) used++;
  return { ideal: d.ideal, t: d.t, mhz: this.freq / 1e6, cs: d.csL, sr: [0, 1, 2].map(i => this.flSr(d, i, now)), wel: d.wel, busy: this.flBusy(d, now), busyWhat: d.busyWhat,
    busyLeft: this.flBusy(d, now) ? (d.busyUntil - now) / this.freq : 0, pd: d.pd, pages: used,
    burst: d.b ? { t0: d.b.t0, st: d.b.st, cmd: d.b.cmd, addr: d.b.addr, n: d.b.n, rises: d.rises } : null,
    log: d.log.slice(-60), warns: d.warns.slice(-60), wcount: { ...d.wcount }, bursts: d.bursts, addr: a0, rows };
};

// ── HyperRAM / HyperFlash board (v258-pre5; RossH: "a Board entry which allows you to select the pins that it is installed on") ──
// Parallax's P2 add-on board 64004-ES on a pin group: base = P0, P16, P32 or P48. DQ0..7 = base+0..7 (shared by both
// chips); HyperRAM CK base+8, RWDS base+10, CS# base+12; HyperFlash CK base+9, RWDS base+11, CS# base+13; base+14 the
// flash's INT# (not driven here); base+15 RESET# of both, HELD LOW BY THE BOARD until the program drives it high.
// (The pin map: VonSzarvas of Parallax, forums.parallax.com/discussion/170553, and rogloh's driver's initHyperDriver.)
// The chips, off the ES schematic: U100 ISSI IS66WVH16M8BLL-100B1LI (128 Mbit HyperRAM, 3 V, 100 MHz: two stacked
// 64 Mbit dies), U101 ISSI IS26KL256S-DABLI00 (256 Mbit HyperFlash, 3 V, 100 MHz). From their datasheets:
// HYPERBUS: a transaction is CS# low, 3 clocks of Command-Address (6 bytes, one on each CK edge, the first on the first
// rising edge: CK idles low), a latency, then data on every edge. CA[47] 1 = read, CA[46] 1 = register space (RAM),
// CA[45] 1 = linear burst (0 = wrapped), CA[44:16] word address A31..A3, CA[2:0] A2..A0: addresses are of 16-bit WORDS;
// the memory here is kept in bytes in bus order (the word's first byte at 2 * A). The latency count's clock 1 is the
// third clock, so the first data byte belongs to the rising edge of clock latency + 3 (edge 2 * latency + 5).
// RWDS: from CS# low the chip drives it - the RAM HIGH (this stacked part has only fixed latency: always twice the
// count in CR0), the flash low; in a read it is low through the latency and then toggles with the data (high with a
// word's first byte); in a RAM write the chip lets go of it after CA and the host drives it as a mask (high: the byte
// is not written). Outputs change tCKD after a CK edge (typical here: HY_TCKD / HF_TCKD; a read within 1 ns of
// that change is noted as marginal). Inputs are taken on the edge's clock; data that changes on that very clock is a
// race (the old value is taken).
// THE RAM: ID0 (A = 0: die address, 14 row / 9 column bits, maker 3 = ISSI), ID1 (A = 1: 0, a HyperRAM), CR0 (A =
// $800; $8F1F at power-up: latency code 1 = 6 clocks, fixed, legacy wrap, 32 bytes), CR1 (A = $801), EACH DIE ITS OWN
// (CA[35] = word address bit 22 chooses the die); register writes have no latency (the word follows CA). Latency codes
// 0 / 1 / 14 / 15 = 5 / 6 / 3 / 4 clocks. Wrapped bursts of 128 / 64 / 16 / 32 bytes (CR0[1:0]); with CR0[2] = 0
// (hybrid) one wrap and then on linearly. A linear burst cannot go from one die into the other. tCSM: CS# low 4 us at
// most (the refresh waits for it); tCSHI 10 ns; RESET# low puts the registers back.
// THE FLASH: reads with the latency of its volatile configuration register (VCR[7:4]: 5 + code, 16 clocks at power-up;
// $8EBB); writes are one 16-bit word with no latency (commands), or after the Word Program command a run of words
// within one 512-byte line. Commands (word address, low data byte): reset / ASO exit F0; status read 555 = 70 then a
// read; status clear 555 = 71; ID / CFI 555 = 98 (or unlocked 90): the words at 0, 1, $0E, the "QRY" table; unlock
// 555 = AA, 2AA = 55 and then at 555: A0 word program, 25 (at the sector) write to buffer - count - words - 29,
// 80 + unlock + 10 chip erase or (at the sector) 30 sector erase, 38 / C7 load / read VCR, 39 / C6 / C8 program /
// read / erase NVCR, 36 / C4 and 37 / C5 the interrupt registers (kept, INT# is not driven), 34 / 3C the POR timer;
// 33 at a sector's 555 blank check (status bit 5 set if not blank); D0 evaluate erase status. 256 KB sectors (128).
// Programming ANDs the bytes in. Busy times (typical): word 500 us, buffer 475 us, sector erase 930 ms, chip erase
// 110 s, blank check 15 ms (ideal timing: a few clocks). The status word: bit 7 ready, 5 erase fail / not blank,
// 4 program fail, 3 write-buffer abort, 0 erase status. NOT MODELLED (noted when a program asks): suspend / resume,
// deep power-down, the sector protection, secure silicon, ECC and CRC commands, the parameter sectors.
// The flash is non-volatile: the worker keeps its memory from run to run (setHyper with the last run's memory).
// THE TYPICAL OUTPUT DELAYS ARE SET BY A REAL DRIVER: rogloh's hyperdrv / hypermemory chooses its read delay for the P2's
// clock from a table measured on this board. With 4 ns (RAM; the datasheet: 1 .. 8) and 3 ns (flash; 1 .. 5.5) its
// reads of both chips are right at every P2 clock tried from 80 to 290 MHz at sysclk/2, and 110 .. 230 MHz with its
// fast reads (sysclk/1); the RAM alone would take 4 .. 5 ns, the flash 1 .. 4 (tests/hyper-checks.js holds a few).
const HY_TCKD = envN('P2_HY_TCKD_NS', 4), HF_TCKD = envN('P2_HF_TCKD_NS', 3), HY_TDSV = 10, HY_BASES = [0, 16, 32, 48];
const HY_RAM_LAT = { 0: 5, 1: 6, 14: 3, 15: 4 }, HY_RAM_MHZ = { 3: 85, 4: 104, 5: 133, 6: 166 }, HY_WRAP = [128, 64, 16, 32];
const HF_MHZ = [52, 62, 72, 83, 93, 104, 114, 125, 135, 145, 156, 166];
const HF_BUSY = { word: 500e-6, buf: 475e-6, sector: 0.93, chip: 110, blank: 15e-3, ees: 70e-6 };
// the ID / CFI words (word address & $FF): the maker and device IDs, then the CFI query table from $10 - "QRY", the
// command set, Vcc 2.7 .. 3.6 V, the typical times as powers of two ($1F word program 512 us, $20 buffer 512 us, $21
// sector erase 1024 ms, $22 chip erase 131 s) and how many times longer the worst case is ($23 .. $26: 4 x), $27 the
// size (2^25 bytes), $2A the write buffer (2^9 bytes), one erase region of 128 sectors of 256 KB, and "PRI" 1.5 at $40.
// (rogloh's eraseFlash takes its time-out from $21 / $22 and $25 / $26.) What is not listed reads 0; past $79, $FFFF.
const HF_ID = { 0x00: 0x0001, 0x01: 0x007E, 0x0C: 0x0005, 0x0E: 0x0071, 0x10: 0x0051, 0x11: 0x0052, 0x12: 0x0059, 0x13: 0x0002, 0x15: 0x0040, 0x1B: 0x0027, 0x1C: 0x0036,
  0x1F: 0x0009, 0x20: 0x0009, 0x21: 0x000A, 0x22: 0x0011, 0x23: 0x0002, 0x24: 0x0002, 0x25: 0x0002, 0x26: 0x0002, 0x27: 0x0019, 0x2A: 0x0009,
  0x2C: 0x0001, 0x2D: 0x007F, 0x30: 0x0004, 0x40: 0x0050, 0x41: 0x0052, 0x42: 0x0049, 0x43: 0x0031, 0x44: 0x0035 };
const HY_RAM_BYTES = 0x1000000, HF_BYTES = 0x2000000, HF_SECTOR = 0x40000;
// the board (base 0, 16, 32 or 48) as two chips' pins; P2.HY.chips(cfg) turns any form into [chip | null, chip | null]
const hyBoard = b => [{ kind: 'ram', dq: b, ck: b + 8, rwds: b + 10, cs: b + 12, rst: b + 15 }, { kind: 'flash', dq: b, ck: b + 9, rwds: b + 11, cs: b + 13, rst: b + 15 }];
P2.HY = { BASES: HY_BASES, board: hyBoard, pins: b => ({ dq: b, ramCk: b + 8, flashCk: b + 9, ramRwds: b + 10, flashRwds: b + 11, ramCs: b + 12, flashCs: b + 13, int: b + 14, reset: b + 15 }), RAM_BYTES: HY_RAM_BYTES, FLASH_BYTES: HF_BYTES, SECTOR: HF_SECTOR,
  chips(cfg) {
    if (cfg === null || cfg === undefined || cfg === false || cfg === 'none') return null;
    if (typeof cfg === 'number' || /^\d+$/.test(String(cfg))) return HY_BASES.includes(+cfg) ? hyBoard(+cfg) : null;
    const L = Array.isArray(cfg) ? cfg : cfg.chips; if (!Array.isArray(L)) return null;
    const n = v => v === null || v === undefined || v === '' || +v < 0 ? -1 : +v;
    const out = [0, 1].map(i => { const c = L[i]; if (!c || !/^(ram|flash)$/.test(c.kind)) return null; return { kind: c.kind, dq: n(c.dq), ck: n(c.ck), rwds: n(c.rwds), cs: n(c.cs), rst: n(c.rst !== undefined ? c.rst : c.reset) }; });
    return out[0] || out[1] ? out : null;
  },
  // what cannot be wired so (both chips' pins): an empty list when it can
  check(L) {
    const bad = [], on = (L || []).map((c, i) => c ? i : -1).filter(i => i >= 0);
    for (const i of on) {
      const c = L[i], w = 'chip ' + (i + 1);
      if (!(c.dq >= 0 && c.dq <= 56)) bad.push(w + ': DQ0..7 must start at P0 .. P56');
      for (const f of ['ck', 'rwds', 'cs']) if (!(c[f] >= 0 && c[f] <= 63)) bad.push(w + ': ' + f.toUpperCase() + ' needs a pin');
      if (c.rst > 63) bad.push(w + ': RESET# is not a pin');
      for (const f of ['ck', 'rwds', 'cs', 'rst']) if (c[f] >= c.dq && c[f] < c.dq + 8) bad.push(w + ': its ' + (f === 'rst' ? 'RESET#' : f === 'cs' ? 'CS#' : f.toUpperCase()) + ' is one of its DQ pins');
      if (new Set([c.ck, c.rwds, c.cs]).size < 3) bad.push(w + ': CK, RWDS and CS# must be three pins');
    }
    if (on.length === 2) {
      const [a, b] = L;
      if (a.cs === b.cs) bad.push('the chips need a CS# each');
      if (a.dq !== b.dq && Math.abs(a.dq - b.dq) < 8) bad.push('the two buses overlap (the same DQ pins for one bus, or eight apart for two)');
      for (const [x, y] of [[a, b], [b, a]]) for (const f of ['ck', 'rwds', 'cs', 'rst']) if (x[f] >= 0 && y.dq !== x.dq && x[f] >= y.dq && x[f] < y.dq + 8) bad.push('a control pin of one chip is a DQ pin of the other');
      if ([a.ck, a.rwds].includes(b.cs) || [b.ck, b.rwds].includes(a.cs)) bad.push('a chip\'s CS# is the other chip\'s CK or RWDS');
    }
    return [...new Set(bad)];
  } };
// cfg: a board base (0, 16, 32, 48), or { chips: [chip, chip] } / [chip, chip] with chip = { kind: 'ram' | 'flash', dq,
// ck, rwds, cs, rst (-1: none, tied high) } (v258-pre6: one or two chips, either kind, on pins of the person's choice;
// the same dq = one shared bus). timing 'real' | 'ideal'. mems: the flashes' memories from the last run - one PsMem
// (the first flash) or [slot 0, slot 1]. Returns an error text when the pins cannot be so (nothing is fitted then).
P2.prototype.setHyper = function (cfg, timing, mems) {
  this.hy = []; this.hr = null; this.hf = null;
  const L = P2.HY.chips(cfg); if (!L) { this.devSet(); return; }
  const bad = P2.HY.check(L); if (bad.length) { this.devSet(); return bad.join('; '); }
  const ideal = timing === 'ideal', two = !!(L[0] && L[1]), board = HY_BASES.find(b => JSON.stringify(hyBoard(b)) === JSON.stringify(L));
  const M = Array.isArray(mems) ? mems : [null, null]; if (mems && !Array.isArray(mems)) M[L[0] && L[0].kind === 'flash' ? 0 : 1] = mems;
  L.forEach((c, i) => {
    if (!c) { this.hy.push(null); return; }
    const fl = c.kind === 'flash', rst = c.rst >= 0 ? c.rst : undefined, T = fl ? HF_TCKD : HY_TCKD;
    const d = this.devNew('hy', c.cs, c.ck, ideal, { fl, slot: i, spec: c, who: (fl ? 'HyperFlash' : 'HyperRAM') + (two ? ' (chip ' + (i + 1) + ')' : ''), base: c.dq, rw: c.rwds, rst, watch: [c.cs, c.ck, rst].filter(x => x !== undefined),
      rstL: rst === undefined ? 1 : 0, rstLoT: -Infinity, rstHiT: -Infinity, resets: 0, tckd: T, thold: T - 1, tmax: T + 1, thz: 7 });      // (thold .. tmax: a read within 1 ns of the data's change is noted)
    for (let k = 0; k < 8; k++) d.pins[c.dq + k] = 1; d.pins[c.rwds] = 1;
    if (fl) Object.assign(d, { mem: M[i] && M[i].mask === HF_BYTES - 1 ? M[i] : new PsMem(0, null, HF_BYTES - 1), vcr: 0x8EBB, nvcr: 0x8EBB, sr: 0x80, u: 0, aso: 'read', ov: null, nxt: null, wb: null, busyUntil: -Infinity, busyWhat: '', icr: 0xFFFF, isr: 0xFFFF, por: 0xFFFF });
    else Object.assign(d, { mem: new PsMem(0, 0x48590000 + i * 0x1111, HY_RAM_BYTES - 1), cr0: [0x8F1F, 0x8F1F], cr1: [0x0002, 0x0002] });
    this.hy.push(d);
  });
  this.hyBoardBase = board === undefined ? null : board;
  this.hr = this.hy.find(d => d && !d.fl) || null; this.hf = this.hy.find(d => d && d.fl) || null;     // (the first of each kind)
  this.devSet();
};
P2.prototype.hyLat = function (d, die) { return d.fl ? 5 + Math.min(11, (d.vcr >>> 4) & 15) : 2 * (HY_RAM_LAT[(d.cr0[die] >>> 4) & 15] || 6); };
// what the chip drives from log clock t + ns: the data byte (null: lets go of DQ) and RWDS (null: lets go)
P2.prototype.hyDrive = function (d, t, dq, rw, ns) {
  let d0 = 0, d1 = 0, v0 = 0, v1 = 0;
  for (let i = 0; i < 9; i++) {
    const p = i < 8 ? d.base + i : d.rw, lv = i < 8 ? (dq === null ? -1 : (dq >>> i) & 1) : (rw === null ? -1 : rw);
    if (lv < 0) continue;
    const m = 1 << (p & 31); if (p >> 5) { d1 |= m; if (lv) v1 |= m; } else { d0 |= m; if (lv) v0 |= m; }
  }
  this.devOut(d, t, d0 >>> 0, d1 >>> 0, v0 >>> 0, v1 >>> 0, d.ideal ? 0 : ns);
};
// RESET# changed (devRun): low puts the chip back as it powers up and ends what it was doing
P2.prototype.hyReset = function (d, t, lv) {
  if (lv) { d.rstHiT = t; const ns = (t - d.rstLoT) / this.freq * 1e9; if (!d.ideal && d.resets && ns < 200) this.devWarn(d, t, 'trp', `RESET# low for only ${ns.toFixed(0)} ns (tRP 200 ns)`); return; }
  d.rstLoT = t; d.resets++;
  if (d.fl) {
    if (t < d.busyUntil) this.devWarn(d, t, 'rstbusy', `RESET# during ${d.busyWhat}: what it was writing is left undefined - do it again`);
    d.busyUntil = -Infinity; d.busyWhat = ''; d.vcr = d.nvcr; d.sr = 0x80; d.u = 0; d.aso = 'read'; d.ov = null; d.nxt = null; d.wb = null;
  } else { d.cr0 = [0x8F1F, 0x8F1F]; d.cr1 = [0x0002, 0x0002]; }
  if (d.b) { d.b = null; const last = d.tl[d.tl.length - 1]; if (last.d0 || last.d1) this.devOut(d, t, 0, 0, last.v0, last.v1, d.ideal ? 0 : d.thz); }
};
P2.prototype.hyBegin = function (d, t) {
  const gap = (t - d.csHiT) / this.freq * 1e9, who = d.who;
  d.b = null;
  if (!d.rstL) { this.devWarn(d, t, 'reset', `${who}: CS# fell with RESET# low - RESET# (P${d.rst}) is pulled low until the program drives it high; nothing is taken`); return; }
  if (!d.ideal) {
    const since = (t - d.rstHiT) / this.freq * 1e9, need = d.fl ? 150 : 200;
    if (since < need) this.devWarn(d, t, 'trh', `${who}: CS# fell ${since.toFixed(0)} ns after RESET# went high (tRH ${need} ns)`);
    if (d.fl && (t - d.rstLoT) / this.freq < 30e-6) { this.devWarn(d, t, 'trph', d.who + ': CS# fell less than 30 us after RESET# went low (tRPH): it is not ready, nothing is taken'); return; }
    if (gap < 10) this.devWarn(d, t, 'tcshi', `${who}: CS# high for only ${gap.toFixed(1)} ns between transactions (tCSHI 10 ns)`);
  }
  d.b = { t0: t, st: 'ca', e: 0, ca: [0, 0, 0, 0, 0, 0], rd: false, as: false, lin: false, A: 0, a0: 0, a: 0, i: 0, n: 0, masked: 0, die: 0, reg: -1, lat: 0, first: 0, len: 32, hyb: false, w: [], bad: '', ran: 0, norw: 0, busyRd: 0 };
  this.hyDrive(d, t, null, d.fl ? 0 : 1, HY_TDSV);     // (RWDS from CS# low: the RAM high = twice the latency, always, on this part; the flash low)
};
P2.prototype.hyRise = function (d, t) { this.hyEdge(d, t, 1); };
P2.prototype.hyFall = function (d, t) { this.hyEdge(d, t, 0); };
// the byte on DQ at an edge's clock, whether it changed on that very clock, and RWDS as the host drives it (null: it does not)
P2.prototype.hyByte = function (d, t) {
  const W = this.psWords(t), W0 = d.ideal ? null : this.psWords(t - 1); let v = 0, race = false;
  for (let i = 0; i < 8; i++) { const r = this.devIn(d, W, W0, d.base + i, t); v |= r[0] << i; race = race || r[1]; }
  const sm = this.smart[d.rw].mode, rw = sm ? this.drivenLevel(d.rw, t) : this.psBit(W, d.rw);
  return [v, race, rw === undefined ? null : rw];
};
// the address of a burst's byte i: linear, or wrapped in len bytes (hybrid: one wrap, then on)
P2.prototype.hyAddr = function (d, b, t) {
  const i = b.i, size = d.fl ? HF_BYTES : HY_RAM_BYTES / 2;
  if (b.lin || (b.hyb && i >= b.len)) {
    const off = b.lin ? b.a0 + i : (b.a0 & ~(b.len - 1)) + i;
    if (d.fl) return off % size;
    const dieBase = b.die * size, inDie = (b.a0 % size) + (b.lin ? i : off - b.a0);
    if (inDie >= size && !b.ran) { b.ran = 1; this.devWarn(d, t, 'die', d.who + ': a burst ran off the end of a die - it cannot go on into the other die (this part is two stacked 8 MB dies): start a new transaction there'); }
    return dieBase + (inDie % size);
  }
  return (b.a0 & ~(b.len - 1)) | ((b.a0 + i) & (b.len - 1));
};
P2.prototype.hyEdge = function (d, t, rise) {
  const b = d.b; b.e++;
  if (b.st === 'ca') {
    const r = this.hyByte(d, t);
    if (b.e === 1 && !rise) this.devWarn(d, t, 'ckidle', d.who + ': CK was high when CS# fell (it must idle low: the first Command-Address byte is taken on the first RISING edge)');
    if (r[1]) this.devWarn(d, t, 'race', d.who + ': DQ changed on the clock CK moved (setup / hold 1 ns: the chip took the old value) - put the data\'s changes between the clock\'s edges');
    b.ca[b.e - 1] = r[0];
    if (b.e < 6) return;
    const c = b.ca; b.rd = !!(c[0] & 0x80); b.as = !!(c[0] & 0x40); b.lin = !!(c[0] & 0x20);
    b.A = ((c[0] & 0x1F) * 0x1000000 + (c[1] << 16) + (c[2] << 8) + c[3]) * 8 + (c[5] & 7);
    if (d.fl) {
      b.a0 = b.a = (b.A % (HF_BYTES / 2)) * 2; b.len = [32, 64, 16, 32][d.vcr & 3];
      if (b.rd) { b.lat = this.hyLat(d, 0); b.first = 2 * b.lat + 5; b.st = 'lat'; } else b.st = 'fw';
      return;
    }
    const wa = b.A % (HY_RAM_BYTES / 2); b.die = (wa >>> 22) & 1; b.a0 = b.a = wa * 2;
    b.len = HY_WRAP[d.cr0[b.die] & 3]; b.hyb = !(d.cr0[b.die] & 4);
    if (b.as) {
      b.reg = wa & 0x3FFFFF;
      if (![0, 1, 0x800, 0x801].includes(b.reg)) { b.bad = 'no register at word address $' + b.reg.toString(16).toUpperCase(); this.devWarn(d, t, 'reg', d.who + ': ' + b.bad + ' (ID0 = 0, ID1 = 1, CR0 = $800, CR1 = $801)'); }
      if (!b.rd) { b.st = 'regw'; this.hyDrive(d, t, null, null, d.thz); return; }
    }
    b.lat = this.hyLat(d, b.die); b.first = 2 * b.lat + 5; b.st = 'lat';
    if (b.rd) this.hyDrive(d, t, null, 0, HY_TCKD); else this.hyDrive(d, t, null, null, d.thz);     // (a read: RWDS low through the latency; a write: the host's to drive)
    return;
  }
  if (b.st === 'lat') { if (b.e < b.first) return; b.st = b.rd ? 'out' : 'in'; }
  if (b.st === 'out') {
    let v;
    if (d.fl) v = this.hfRead(d, b, t);
    else if (b.as) { const w = b.reg === 0 ? (b.die << 14) | 0x0D83 : b.reg === 1 ? 0x0000 : b.reg === 0x800 ? d.cr0[b.die] : b.reg === 0x801 ? d.cr1[b.die] : 0xFFFF; v = (b.i & 1) ? w & 255 : w >>> 8; }
    else v = d.mem.get(this.hyAddr(d, b, t));
    this.hyDrive(d, t, v, rise ? 1 : 0, d.fl ? HF_TCKD : HY_TCKD); b.i++; b.n++;
    return;
  }
  if (b.st === 'in') {                                   // (a RAM memory write: RWDS high masks the byte)
    const r = this.hyByte(d, t);
    if (r[1]) this.devWarn(d, t, 'race', d.who + ': DQ changed on the clock CK moved (the chip took the old value)');
    if (r[2] === null && !b.norw) { b.norw = 1; this.devWarn(d, t, 'rwds', d.who + ': RWDS is not driven during a write\'s data (the host must hold it low for each byte to be written, high to mask one): taken as low'); }
    if (r[2]) b.masked++; else { d.mem.set(this.hyAddr(d, b, t), r[0]); b.n++; }
    b.i++; return;
  }
  if (b.st === 'regw') {
    const r = this.hyByte(d, t); b.w.push(r[0]);
    if (b.w.length < 2) return;
    const v = (b.w[0] << 8) | b.w[1]; b.n = 2; b.st = 'done';
    if (b.reg === 0x800) { d.cr0[b.die] = v; if (!(v & 0x8000)) this.devWarn(d, t, 'dpd', d.who + ': CR0 bit 15 written 0 (deep power-down) - not modelled, the die stays awake'); if (HY_RAM_LAT[(v >>> 4) & 15] === undefined) this.devWarn(d, t, 'latcode', `${d.who}: CR0 latency code %${((v >>> 4) & 15).toString(2).padStart(4, '0')} is reserved (0 / 1 / 14 / 15 = 5 / 6 / 3 / 4 clocks): taken as 6`); }
    else if (b.reg === 0x801) d.cr1[b.die] = v;
    else if (b.reg === 0 || b.reg === 1) this.devWarn(d, t, 'idw', d.who + ': a write to an ID register (read only)');
    return;
  }
  if (b.st === 'fw') { const r = this.hyByte(d, t); if (r[1]) this.devWarn(d, t, 'race', d.who + ': DQ changed on the clock CK moved (the chip took the old value)'); if (b.w.length < 1024) b.w.push(r[0]); b.i++; }
};
P2.prototype.hfSr = function (d, t) { return (d.sr & 0x7F) | (t < d.busyUntil ? 0 : 0x80); };
// a byte of a flash read: the status word or a register (after its command), the ID / CFI words, else the array
P2.prototype.hfRead = function (d, b, t) {
  const hiLo = w => (b.i & 1) ? w & 255 : (w >>> 8) & 255;
  if (d.ov === 'sr') return hiLo(this.hfSr(d, t));
  if (t < d.busyUntil) { if (!b.busyRd) { b.busyRd = 1; this.devWarn(d, t, 'busyrd', `${d.who}: a read while ${d.busyWhat} is under way gives no data (read the status word: 555 = 70, then read; bit 7 = ready)`); } return 0xFF; }
  if (d.ov) return hiLo(d.ov === 'vcr' ? d.vcr : d.ov === 'nvcr' ? d.nvcr : d.ov === 'icr' ? d.icr : d.ov === 'isr' ? d.isr : d.por);
  const a = this.hyAddr(d, b, t);
  if (d.aso === 'id') { const k = (a >>> 1) & 0xFF, w = HF_ID[k] !== undefined ? HF_ID[k] : k > 0x79 ? 0xFFFF : 0; return (a & 1) ? w & 255 : w >>> 8; }
  return d.mem.get(a);
};
P2.prototype.hfBusy = function (d, t, secs, what) { d.busyUntil = t + (d.ideal ? 8 : Math.ceil(secs * this.freq)); d.busyWhat = what; };
// program bytes from byte address a: ANDed in (a 0 cannot be made a 1 again)
P2.prototype.hfProgram = function (d, t, a, bytes) {
  let back = false;
  for (let i = 0; i < bytes.length; i++) { const old = d.mem.get(a + i), v = bytes[i] & 255; if (~old & v & 255) back = true; if ((old & v) !== old) d.mem.set(a + i, old & v); }
  if (back) this.devWarn(d, t, 'pgm0', `${d.who}: programming at $${a.toString(16).toUpperCase()} asked for 1s where the flash holds 0s - they stay 0 (erase the sector first)`);
};
// a flash write transaction: the command machine. Returns its name for the log
P2.prototype.hfWrite = function (d, b, t) {
  const W = b.w, wa = b.A % (HF_BYTES / 2), ca = wa & 0x7FF, sec = Math.floor(wa * 2 / HF_SECTOR), hx = (v, n) => '$' + v.toString(16).toUpperCase().padStart(n || 2, '0');
  if (W.length < 2) { this.devWarn(d, t, 'short', d.who + ': a write with no data word (CS# rose after ' + (6 + W.length) + ' bytes: a command is Command-Address and one 16-bit word)'); return '(no data)'; }
  const D = (W[0] << 8) | W[1], c = D & 0xFF, busy = t < d.busyUntil, nxt = d.nxt;
  const bad = (kind, text) => { d.u = 0; d.nxt = null; this.devWarn(d, t, kind, d.who + ': ' + text); return '(ignored)'; };
  if (busy) { if (ca === 0x555 && c === 0x70) { d.ov = 'sr'; return 'STATUS READ'; } return bad('busy', `a command (${hx(c)} at ${hx(ca, 3)}) while ${d.busyWhat} is under way is ignored - only the status read is taken`); }
  if (nxt === 'pgm') {
    d.nxt = null; d.u = 0; const a = wa * 2, n = W.length & ~1;
    if (((a + n - 1) >>> 9) !== (a >>> 9)) this.devWarn(d, t, 'line', d.who + ': a word-program burst crossed a 512-byte line (it must stay within one)');
    this.hfProgram(d, t, a, W.slice(0, n)); this.hfBusy(d, t, n > 2 ? HF_BUSY.buf : HF_BUSY.word, 'a program'); b.n = n;
    return n > 2 ? 'PROGRAM ' + n + ' bytes' : 'WORD PROGRAM';
  }
  if (nxt === 'vcr') { d.nxt = null; d.vcr = D; if (((D >>> 4) & 15) > 11) this.devWarn(d, t, 'latcode', d.who + ': VCR latency code ' + ((D >>> 4) & 15) + ' is reserved (0..11 = 5..16 clocks): taken as 16'); return 'VCR = ' + hx(D, 4); }
  if (nxt === 'nvcr') { d.nxt = null; d.nvcr &= D; this.hfBusy(d, t, HF_BUSY.word, 'programming the NVCR'); return 'NVCR = ' + hx(d.nvcr, 4); }
  if (nxt === 'icr' || nxt === 'isr' || nxt === 'por') { d.nxt = null; d[nxt] = D; return nxt.toUpperCase() + ' = ' + hx(D, 4); }
  if (nxt === 'wbc') {
    if (sec !== d.wb.sec || D > 255) { d.sr |= 0x18; d.wb = null; return bad('wba', 'write to buffer: ' + (D > 255 ? 'a count of ' + (D + 1) + ' words (256 at most)' : 'the count was written to another sector') + ' - aborted (status bits 3 and 4; clear with 555 = 71)'); }
    d.wb.want = D + 1; d.nxt = 'wbd'; return 'BUFFER COUNT ' + (D + 1);
  }
  if (nxt === 'wbd') {
    const wb = d.wb;
    if (wb.m.length / 3 < wb.want) {
      const a = wa * 2, line = a >>> 9;
      if (wb.line < 0) wb.line = line;
      if (line !== wb.line) { d.sr |= 0x18; d.wb = null; return bad('wba', 'write to buffer: a word outside the 512-byte line the first one chose - aborted (status bits 3 and 4; clear with 555 = 71)'); }
      wb.m.push(a, W[0], W[1]); return 'BUFFER WORD';
    }
    d.nxt = null; d.u = 0; d.wb = null;
    if (c !== 0x29 || sec !== wb.sec) { d.sr |= 0x18; return bad('wba', 'write to buffer: ' + hx(c) + ' where the confirm (29 at the sector) was due - aborted (status bits 3 and 4; clear with 555 = 71)'); }
    for (let k = 0; k < wb.m.length; k += 3) this.hfProgram(d, t, wb.m[k], [wb.m[k + 1], wb.m[k + 2]]);
    this.hfBusy(d, t, HF_BUSY.buf, 'a buffer program'); b.n = wb.m.length / 3 * 2; return 'PROGRAM BUFFER (' + wb.m.length / 3 + ' words)';
  }
  if (c === 0xF0) { d.aso = 'read'; d.ov = null; d.u = 0; d.nxt = null; d.wb = null; d.sr &= ~0x08; return 'RESET / ASO EXIT'; }
  if (d.u === 0) {
    if (ca === 0x555 && c === 0xAA) { d.u = 1; return 'UNLOCK 1'; }
    if (ca === 0x555 && c === 0x70) { d.ov = 'sr'; return 'STATUS READ'; }
    if (ca === 0x555 && c === 0x71) { d.sr = 0x80; return 'STATUS CLEAR'; }
    if (ca === 0x555 && c === 0x98) { d.aso = 'id'; return 'CFI ENTER'; }
    if (ca === 0x555 && c === 0x33) {
      let blank = true; const k0 = sec * (HF_SECTOR >>> 12); for (let k = k0; k < k0 + (HF_SECTOR >>> 12) && blank; k++) { const p = d.mem.pages.get(k); if (p && p.b.some(x => x !== 0xFF)) blank = false; }
      d.sr = blank ? d.sr & ~0x20 : d.sr | 0x20; this.hfBusy(d, t, HF_BUSY.blank, 'a blank check'); return 'BLANK CHECK sector ' + sec + (blank ? ' (blank)' : ' (not blank)');
    }
    if (c === 0xD0) { d.sr |= 0x01; this.hfBusy(d, t, HF_BUSY.ees, 'an erase-status check'); return 'EVALUATE ERASE STATUS'; }
    if (c === 0xB0 || c === 0x30 || c === 0x51 || c === 0x50) return bad('susp', 'suspend / resume (' + hx(c) + ') is not modelled: ignored');
    return bad('cmd', `${hx(c)} at ${hx(ca, 3)} is not a command (after no unlock: 555 = AA starts one; 70 status, 71 clear, 98 CFI, 33 blank check, F0 reset)`);
  }
  if (d.u === 1 || d.u === 4) { if (ca === 0x2AA && c === 0x55) { d.u++; return 'UNLOCK 2'; } return bad('seq', `${hx(c)} at ${hx(ca, 3)} where the second unlock word (2AA = 55) was due: the sequence is dropped`); }
  if (d.u === 3) { if (ca === 0x555 && c === 0xAA) { d.u = 4; return 'UNLOCK 1'; } return bad('seq', `${hx(c)} at ${hx(ca, 3)} after the erase command 80 (555 = AA, 2AA = 55, then 10 at 555 or 30 at the sector): dropped`); }
  if (d.u === 5) {
    d.u = 0;
    if (ca === 0x555 && c === 0x10) { d.mem.pages = new Map(); d.mem.own = ++psOwn; this.hfBusy(d, t, HF_BUSY.chip, 'a chip erase'); return 'CHIP ERASE'; }
    if (c === 0x30) { const k0 = sec * (HF_SECTOR >>> 12); for (let k = k0; k < k0 + (HF_SECTOR >>> 12); k++) d.mem.pages.delete(k); this.hfBusy(d, t, HF_BUSY.sector, 'a sector erase'); return 'SECTOR ERASE ' + sec + ' (' + hx(sec * HF_SECTOR, 7) + ')'; }
    return bad('seq', `${hx(c)} at ${hx(ca, 3)} where 10 at 555 (chip erase) or 30 at a sector (sector erase) was due`);
  }
  // d.u === 2: unlocked
  d.u = 0;
  if (c === 0x25) { d.wb = { sec, want: 0, line: -1, m: [] }; d.nxt = 'wbc'; return 'WRITE TO BUFFER sector ' + sec; }
  if (c === 0xB9) return bad('dpd', 'deep power-down (B9) is not modelled: ignored');
  if (ca !== 0x555) return bad('seq', `${hx(c)} at ${hx(ca, 3)} after the unlock: a command is written to 555`);
  switch (c) {
    case 0xA0: d.nxt = 'pgm'; return 'WORD PROGRAM setup';
    case 0x80: d.u = 3; return 'ERASE setup';
    case 0x90: d.aso = 'id'; return 'ID ENTER';
    case 0x38: d.nxt = 'vcr'; return 'LOAD VCR';
    case 0xC7: d.ov = 'vcr'; return 'READ VCR';
    case 0x39: d.nxt = 'nvcr'; return 'PROGRAM NVCR';
    case 0xC6: d.ov = 'nvcr'; return 'READ NVCR';
    case 0xC8: d.nvcr = 0xFFFF; this.hfBusy(d, t, HF_BUSY.word, 'erasing the NVCR'); return 'ERASE NVCR';
    case 0x36: d.nxt = 'icr'; return 'LOAD ICR';
    case 0xC4: d.ov = 'icr'; return 'READ ICR';
    case 0x37: d.nxt = 'isr'; return 'LOAD ISR';
    case 0xC5: d.ov = 'isr'; return 'READ ISR';
    case 0x34: d.nxt = 'por'; return 'PROGRAM POR TIMER';
    case 0x3C: d.ov = 'por'; return 'READ POR TIMER';
    case 0xF0: d.sr &= ~0x08; return 'WRITE-BUFFER-ABORT RESET';
    case 0x88: case 0x40: case 0x60: case 0xC0: case 0x50: case 0xE0: case 0x75: case 0x78: return bad('asp', 'the sector protection, secure silicon, ECC and CRC commands (' + hx(c) + ') are not modelled: ignored');
  }
  return bad('cmd', hx(c) + ' at 555 after the unlock is not a command');
};
P2.prototype.hyEnd = function (d, t) {
  const b = d.b; if (!b) return;
  const who = d.who, secs = (t - b.t0) / this.freq;
  if (b.st === 'ca') { if (b.e) this.devWarn(d, t, 'short', `${who}: CS# rose after ${b.e} of the 6 Command-Address bytes: nothing was done`); else return; }   // (CS# low with no clock: nothing)
  let name;
  if (b.st === 'ca') name = '(cut short)';
  else if (d.fl) {
    if (b.rd) { name = d.ov === 'sr' ? 'READ status' : t < d.busyUntil ? 'READ (busy)' : d.ov ? 'READ ' + d.ov.toUpperCase() : d.aso === 'id' ? 'READ ID / CFI' : 'READ'; if (b.st === 'out' || b.st === 'lat') d.ov = null; }
    else name = this.hfWrite(d, b, t);
  } else {
    const rn = { 0: 'ID0', 1: 'ID1', 0x800: 'CR0', 0x801: 'CR1' }[b.reg];
    name = (b.rd ? 'READ' : 'WRITE') + (b.as ? ' ' + (rn || 'register?') + (b.as && !b.rd && b.w.length === 2 ? ' = $' + ((b.w[0] << 8) | b.w[1]).toString(16).toUpperCase().padStart(4, '0') : '') + ' (die ' + b.die + ')' : '');
    if (!d.ideal && secs > 4e-6) this.devWarn(d, t, 'tcsm', `${d.who}: CS# low for ${(secs * 1e6).toFixed(2)} us (tCSM 4 us: the refresh waits for CS#, data may be lost) - break long bursts up`);
    if (b.st === 'regw') this.devWarn(d, t, 'short', d.who + ': a register write with no data word (it follows the Command-Address at once: 8 clock edges in all)');
    if (!b.rd && !b.as && b.st === 'lat') this.devWarn(d, t, 'short', `${d.who}: a write ended before its data (after Command-Address come ${b.lat} latency clocks - twice CR0's ${b.lat / 2} on this part - then the data)`);
  }
  if (b.rd && b.st === 'lat') this.devWarn(d, t, 'short', `${who}: a read ended before its data (after Command-Address come ${b.lat} latency clocks${d.fl ? '' : ' - twice CR0\'s ' + b.lat / 2 + ' on this part'}; the first byte follows the next rising edge)`);
  d.log.push({ t0: b.t0, t1: t, slot: d.slot, chip: d.fl ? 'flash' : 'ram', name, rd: b.rd, reg: b.as && !d.fl, lin: b.lin, addr: b.a0, word: b.A, n: b.n, masked: b.masked, lat: b.rd || (!d.fl && !b.as) ? b.lat : 0, die: b.die, mhz: +d.maxMhz.toFixed(1), clocks: d.rises,
    data: d.fl && !b.rd && b.w.length >= 2 ? (b.w[0] << 8) | b.w[1] : undefined });
  if (d.log.length > 400) d.log.splice(0, 200);
  if (!d.ideal && b.st !== 'ca') {
    if (d.maxMhz > 100.05) this.devWarn(d, t, 'mhz', `${who}: CK at ${d.maxMhz.toFixed(1)} MHz (100 MHz at most for this 3 V part)`);
    else if (b.lat && b.e >= b.first) {
      const mx = d.fl ? HF_MHZ[b.lat - 5] : HY_RAM_MHZ[b.lat / 2];
      if (mx && d.maxMhz > mx + 0.05) this.devWarn(d, t, 'latmhz', `${who}: CK at ${d.maxMhz.toFixed(1)} MHz with a latency of ${d.fl ? b.lat : b.lat / 2} clocks (${mx} MHz at most for that latency: the access time needs more clocks)`);
    }
  }
};
// the HyperRAM window's view: chip = the slot (0, 1) whose memory is shown, or 'ram' / 'flash' for the first of that kind
P2.prototype.hyView = function (chip, addr, len) {
  const D = (this.hy || []).filter(Boolean); if (!D.length) return null;
  const now = Number.isFinite(this.now) ? this.now : D[0].t; for (const d of D) this.devRun(d, this.devCap(now));
  const sel = (chip === 'ram' ? this.hr : chip === 'flash' ? this.hf : this.hy[+chip]) || D[0], fl = sel.fl;
  const size = fl ? HF_BYTES : HY_RAM_BYTES, a0 = ((addr || 0) % size) & ~15, n = Math.min(1024, len || 256), rows = [];
  for (let a = a0; a < a0 + n; a += 16) rows.push({ a, b: Array.from({ length: 16 }, (_, j) => sel.mem.get(a + j)) });
  const bu = d => d.b ? { t0: d.b.t0, st: d.b.st, rd: d.b.rd, addr: d.b.a0, n: d.b.n, edges: d.b.e } : null, wcount = {};
  const log = [].concat(...D.map(d => d.log)).sort((x, y) => x.t0 - y.t0).slice(-60), warns = [].concat(...D.map(d => d.warns.map(w => ({ ...w, slot: d.slot })))).sort((x, y) => x.t - y.t).slice(-60);
  for (const d of D) for (const k in d.wcount) wcount['c' + (d.slot + 1) + ':' + k] = d.wcount[k];
  const st = d => {
    if (!d) return null;
    const o = { slot: d.slot, kind: d.fl ? 'flash' : 'ram', pins: { ...d.spec }, cs: d.csL, reset: d.rstL, resets: d.resets, bursts: d.bursts, burst: bu(d) };
    if (!d.fl) return Object.assign(o, { cr0: d.cr0.slice(), cr1: d.cr1.slice(), latency: [0, 1].map(i => this.hyLat(d, i)), wrap: [0, 1].map(i => HY_WRAP[d.cr0[i] & 3]), hybrid: [0, 1].map(i => !(d.cr0[i] & 4)), id0: [0x0D83, 0x4D83] });
    let used = 0; for (const k of d.mem.pages.keys()) used++; const busy = now < d.busyUntil;
    return Object.assign(o, { sr: this.hfSr(d, now), vcr: d.vcr, nvcr: d.nvcr, latency: this.hyLat(d, 0), wrap: [32, 64, 16, 32][d.vcr & 3], mode: d.aso === 'id' ? 'ID / CFI' : 'read array', pending: d.nxt || (d.u ? 'unlock ' + d.u : '') || (d.ov ? 'next read: ' + d.ov : ''),
      busy, busyWhat: busy ? d.busyWhat : '', busyLeft: busy ? (d.busyUntil - now) / this.freq : 0, pages: used });
  };
  const chips = this.hy.map(st), board = this.hyBoardBase;
  return { board, base: board, pins: board === null ? null : P2.HY.pins(board), ideal: D[0].ideal, t: Math.max(...D.map(d => d.t)), mhz: this.freq / 1e6,
    reset: D.every(d => d.rstL) ? 1 : 0, resets: Math.max(...D.map(d => d.resets)), chips, ram: st(this.hr), flash: st(this.hf),
    chip: sel.slot, kind: fl ? 'flash' : 'ram', size, log, warns, wcount, addr: a0, rows };
};

// ── SD card (v153): a 32 GB SDHC card in SPI mode as the P2 Edge wires its microSD socket: CS P60, CLK P61, DI P59
// (P2 -> card), DO P58 (card -> P2) - the flash's pins with CS and CLK swapped, so while one is selected the other's
// clock pin sits still. Byte by byte from CS falling (commands, tokens and data are whole bytes): DI taken on CLK's
// rising edge, DO changed on the falling edge (valid SD_TODLY after it, 14 ns max), $FF when there is nothing to say.
// Commands (SD Physical Layer spec, SPI mode): CMD0 (CRC $95 needed: enters SPI mode, idle), CMD8 (R7, echoes the
// check pattern; CRC $87 needed), CMD55 + ACMD41 (HCS: the card leaves idle after its power-up time - 50 ms real),
// CMD58 (R3: OCR, CCS = 1 once ready), CMD59 (CRC on / off), CMD16, CMD9 / CMD10 (CSD v2 / CID as data blocks),
// CMD13 (R2), CMD6 (switch: high speed), CMD17 / CMD18 (read single / multiple 512-byte blocks: R1, then $FF until the
// data is there - 100 us real - then $FE, the data, CRC16), CMD12 (stop), CMD24 / CMD25 (write: R1, the host's $FE /
// $FC token, 512 bytes, CRC; data response $05, then DO held low while busy - 500 us real; $FD ends CMD25), CMD32 /
// 33 / 38 (erase), ACMD13 / ACMD22 / ACMD23 / ACMD51. Ncr = 1 byte ($FF) before every response. Addresses are block
// numbers (SDHC). Notes: CLK above 400 kHz before the card is ready, above 25 MHz (50 after CMD6 high speed), a bad
// CRC, commands before CMD0, an address past the card's end, a write token missing, CS high in mid-transfer.
// The card (d.card, kept by the worker from run to run): { mem: SdMem (512-byte sectors, 4 KB pages kept as written,
// copy-on-write), sectors, label, gen (counts writes) } - built as FAT32 from files (P2.fatBuild) or
// loaded from an image (P2.sdFromImage).
const SD_CS = 60, SD_CLK = 61, SD_DI = 59, SD_DO = 58, SD_TODLY = envN('P2_SD_TODLY_NS', 8);
const SD_SECTORS = 62333952;                     // (a 32 GB card: C_SIZE 60872, (C_SIZE + 1) * 512 KB)
const SD_T = { init: 50e-3, nac: 100e-6, prog: 500e-6, stop: 2e-6, erase: 2e-3 };
let sdOwn = 0;
function SdMem() { this.pages = new Map(); this.own = ++sdOwn; }
SdMem.prototype.sector = function (s) {           // a copy of sector s (zeros if never written)
  const p = this.pages.get(Math.floor(s / 8)); const o = new Uint8Array(512);
  if (p) o.set(p.b.subarray((s % 8) * 512, (s % 8) * 512 + 512)); return o;
};
SdMem.prototype.write = function (s, data) {
  const k = Math.floor(s / 8); let p = this.pages.get(k);
  if (!p) { p = { b: new Uint8Array(4096), o: this.own }; this.pages.set(k, p); }
  else if (p.o !== this.own) { p = { b: p.b.slice(), o: this.own }; this.pages.set(k, p); }
  p.b.set(data.subarray ? data.subarray(0, 512) : data.slice(0, 512), (s % 8) * 512);
};
SdMem.prototype.erase = function (s0, s1) { for (let s = s0; s <= s1; s++) { const k = Math.floor(s / 8); if (this.pages.has(k)) this.write(s, new Uint8Array(512)); } };
SdMem.prototype.cowClone = function () { const o = new SdMem(); o.pages = new Map(this.pages); this.own = ++sdOwn; return o; };
P2.SdMem = SdMem;
const crc7 = b => { let c = 0; for (const x of b) for (let i = 7; i >= 0; i--) { const bit = ((x >> i) & 1) ^ ((c >> 6) & 1); c = (c << 1) & 0x7F; if (bit) c ^= 0x09; } return c; };
const crc16 = b => { let c = 0; for (const x of b) { c ^= x << 8; for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xFFFF : (c << 1) & 0xFFFF; } return c; };
P2.sdCard = (mem, sectors, label) => ({ mem: mem || new SdMem(), sectors: sectors || SD_SECTORS, label: label || 'blank', gen: 0 });
P2.prototype.setSd = function (timing, card, wiring) {
  if (!timing) { this.sd = null; this.sdn = null; this.devSet(); return; }
  // (v260-pre6) the card's lines: the P2 Edge's socket (CLK P61, CMD / DI P59, DAT0 / DO P58, DAT3 / CS P60: no DAT1, DAT2), or a
  // six-line breakout at a base pin (wiring { base }): DAT0..DAT3 = base..base + 3, CMD = base + 4, CLK = base + 5
  const B = wiring && Number.isInteger(wiring.base) && wiring.base >= 0 && wiring.base <= 52 ? wiring.base : null;
  const P = B === null ? { base: null, clk: SD_CLK, cmd: SD_DI, d: [SD_DO, -1, -1, SD_CS] } : { base: B, clk: B + 5, cmd: B + 4, d: [B, B + 1, B + 2, B + 3] };
  const d = this.devNew('sd', P.d[3], P.clk, timing === 'ideal', { thold: 0, tmax: 14, thz: 14, card: card || P2.sdCard(), P,
    x: { st: 'off', talk: false, app: false, crc: false, hs: false, initAt: -1, q: [], pend: null, busyUntil: -Infinity, cmd: null, wst: null, wsec: 0, wmulti: false, wbuf: null, last: null, mode: null, n: null } });
  d.pins[P.d[0]] = 1;
  this.sd = d;
  const n = this.devNew('sdn', -1, P.clk, timing === 'ideal', { thold: 0, tmax: 14, thz: 14, watch: [P.clk] });
  n.pins[P.cmd] = 1; for (const p of P.d) if (p >= 0) n.pins[p] = 1;
  this.sdn = n; this.sdnOff(); this.devSet();
};
P2.prototype.sdSecs = function (d, s) { return d.ideal ? 2 : s * this.freq; };
// (DO is driven from the selection's first falling edge, not as CS falls: P60, the card's CS, is the flash's CLK, and a
// card driving DO whenever P60 is low would fight the flash's reads. A real card in SPI mode drives DO while selected)
P2.prototype.sdBegin = function (d, t) { d.b = { t0: t, sh: 0, cur: null }; };
P2.prototype.sdDrive = function (d, t, bit) {
  const last = d.tl[d.tl.length - 1], p = d.P.d[0], m = (1 << (p & 31)) >>> 0, hi = p >= 32, dd = [last.d0, last.d1], vv = [last.v0, last.v1], w = hi ? 1 : 0;
  dd[w] = (dd[w] | m) >>> 0; vv[w] = (bit ? vv[w] | m : vv[w] & ~m) >>> 0;
  this.devOut(d, t, dd[0], dd[1], vv[0], vv[1], d.ideal ? 0 : SD_TODLY);
};
// the next byte out: a queued response, a data block once it is there, 0 while busy, else $FF
P2.prototype.sdNext = function (d, t) {
  const x = d.x;
  if (x.q.length) return x.q.shift();
  if (x.pend && t >= x.pend.at) {
    const p = x.pend, data = p.data || d.card.mem.sector(p.sec), c = crc16(data);
    x.q.push(0xFE, ...data, c >> 8, c & 255);
    if (p.multi) { x.pend = { sec: p.sec + 1, at: t + this.sdSecs(d, SD_T.nac / 4), multi: true }; if (x.pend.sec >= d.card.sectors) { x.pend = null; this.devWarn(d, t, 'range', 'READ MULTIPLE ran past the card\'s last block'); } }
    else x.pend = null;
    if (p.log) p.log.n++;
    return x.q.shift();
  }
  return t < x.busyUntil ? 0x00 : 0xFF;
};
P2.prototype.sdRise = function (d, t) {
  const b = d.b, W = this.psWords(t), W0 = d.ideal ? null : this.psWords(t - 1);
  if (d.x.mode === 'sd') return;                             // (the card is on its own SD bus: CS is DAT3 there)
  const [bit, race] = this.devIn(d, W, W0, d.P.cmd, t);
  if (race) this.devWarn(d, t, 'race', 'DI changed on the clock CLK rose (the card took the old value)');
  b.sh = ((b.sh << 1) | bit) & 255;
  if (d.rises % 8 === 0) this.sdByte(d, b.sh, t);
};
P2.prototype.sdFall = function (d, t) {
  const b = d.b, pos = d.rises % 8;
  if (!d.x.talk || d.x.mode === 'sd') return;               // (a card not in SPI mode yet - no CMD0 - doesn't drive DO)
  if (pos === 0 || b.cur === null) b.cur = this.sdNext(d, t);
  this.sdDrive(d, t, (b.cur >> (7 - pos)) & 1);
};
P2.prototype.sdLog = function (d, t, e) { d.log.push({ t0: t, ...e }); if (d.log.length > 400) d.log.splice(0, 200); return d.log[d.log.length - 1]; };
// a whole byte in from the host
P2.prototype.sdByte = function (d, v, t) {
  const x = d.x;
  if (x.wst === 'token') {
    if (v === 0xFF) return;
    if (!x.wmulti && v === 0xFE || x.wmulti && v === 0xFC) { x.wst = 'data'; x.wbuf = []; return; }
    if (x.wmulti && v === 0xFD) { x.wst = null; x.busyUntil = t + this.sdSecs(d, SD_T.prog); x.q.push(0xFF); return; }
    this.devWarn(d, t, 'token', `a write waited for its data token (${x.wmulti ? '$FC, or $FD to stop' : '$FE'}) and got $${v.toString(16).toUpperCase().padStart(2, '0')}`);
    x.wst = null; return;
  }
  if (x.wst === 'data') {
    x.wbuf.push(v);
    if (x.wbuf.length < 514) return;
    const data = new Uint8Array(x.wbuf.slice(0, 512)), c = (x.wbuf[512] << 8) | x.wbuf[513];
    if (x.crc && c !== crc16(data)) { x.q.push(0x0B); x.wst = x.wmulti ? 'token' : null; this.devWarn(d, t, 'crc', 'a written block\'s CRC16 was wrong (CRC on): data response $0B, not written'); return; }
    if (x.wsec < d.card.sectors) { d.card.mem.write(x.wsec, data); d.card.gen++; } else this.devWarn(d, t, 'range', `write to block ${x.wsec}, past the card's end`);
    if (x.wlog) x.wlog.n++;
    x.q.push(0x05); x.busyUntil = t + this.sdSecs(d, SD_T.prog);
    if (x.wmulti) { x.wsec++; x.wst = 'token'; } else x.wst = null;
    return;
  }
  if (x.cmd) { x.cmd.push(v); if (x.cmd.length === 6) { const c = x.cmd; x.cmd = null; this.sdCmd(d, c, t); } return; }
  if ((v & 0xC0) === 0x40) x.cmd = [v];
};
const SD_NAME = { 0: 'GO_IDLE_STATE', 6: 'SWITCH_FUNC', 8: 'SEND_IF_COND', 9: 'SEND_CSD', 10: 'SEND_CID', 12: 'STOP_TRANSMISSION', 13: 'SEND_STATUS', 16: 'SET_BLOCKLEN', 17: 'READ_SINGLE_BLOCK',
  18: 'READ_MULTIPLE_BLOCK', 24: 'WRITE_BLOCK', 25: 'WRITE_MULTIPLE_BLOCK', 32: 'ERASE_WR_BLK_START', 33: 'ERASE_WR_BLK_END', 38: 'ERASE', 55: 'APP_CMD', 58: 'READ_OCR', 59: 'CRC_ON_OFF' };
const SD_ANAME = { 13: 'SD_STATUS', 22: 'SEND_NUM_WR_BLOCKS', 23: 'SET_WR_BLK_ERASE_COUNT', 41: 'SD_SEND_OP_COND', 51: 'SEND_SCR' };
P2.prototype.sdCmd = function (d, c, t) {
  const x = d.x, idx = c[0] & 63, arg = ((c[1] << 24) | (c[2] << 16) | (c[3] << 8) | c[4]) >>> 0, app = x.app; x.app = false;
  const name = (app ? 'ACMD' : 'CMD') + idx + ' ' + ((app ? SD_ANAME : SD_NAME)[idx] || ''), e = this.sdLog(d, t, { cmd: idx, app, arg, name: name.trim(), r: -1, n: 0, mhz: +d.maxMhz.toFixed(1) });
  const idle = x.st === 'idle' ? 1 : 0, R = (...b) => { x.q.push(0xFF, ...b); e.r = b[0]; };
  const crcOk = (crc7(c.slice(0, 5)) << 1 | 1) === c[5];
  if (x.st === 'off' && !crcOk) { this.devWarn(d, t, 'crc', `${name.trim()}: CRC7 wrong ($${c[5].toString(16).toUpperCase()} sent, $${((crc7(c.slice(0, 5)) << 1) | 1).toString(16).toUpperCase()} right) - a card still in SD mode ignores it: no answer, and it stays out of SPI mode`); e.r = -2; return; }
  if ((idx === 0 || idx === 8 || x.crc) && !crcOk && !app) { this.devWarn(d, t, 'crc', `${name.trim()}: CRC7 wrong ($${c[5].toString(16).toUpperCase()} sent, $${((crc7(c.slice(0, 5)) << 1) | 1).toString(16).toUpperCase()} right) - R1 $${(0x08 | idle).toString(16).padStart(2, '0').toUpperCase()}`); R(0x08 | idle); return; }
  if (x.st === 'off' && idx !== 0) { this.devWarn(d, t, 'order', `${name.trim()} before CMD0: a card that is not in SPI mode yet does not answer`); e.r = -2; return; }
  const lim = x.st !== 'ready' ? 0.4 : x.hs ? 50 : 25;
  if (d.maxMhz > lim + 0.01) {
    if (x.st === 'ready') this.devWarn(d, t, 'mhz', `CLK at ${d.maxMhz.toFixed(2)} MHz (${lim} MHz at most${x.hs ? '' : ' without CMD6 high speed'})`);
    else if (!d.wcount.mhzInit) this.devWarn(d, t, 'mhzInit', `CLK at ${d.maxMhz.toFixed(2)} MHz before the card is ready: the spec allows 400 kHz during initialization, though most cards accept faster (the boot ROM uses about 0.56 MHz). Noted once.`);
  }
  const block = (data, at) => { x.pend = { data: Uint8Array.from(data), at: t + (at ?? this.sdSecs(d, 2e-6)), log: e }; };
  if (app) switch (idx) {
    case 41: if (x.initAt < 0) x.initAt = t; if (t >= x.initAt + this.sdSecs(d, SD_T.init) || d.ideal) x.st = 'ready'; R(x.st === 'ready' ? 0 : 1); return;
    case 13: R(x.st === 'ready' ? 0 : 1, 0); block(new Uint8Array(64)); return;
    case 22: R(0); block([0, 0, 0, 0]); return;
    case 23: R(idle); return;
    case 51: R(idle); block([0x02, 0x35, 0x80, 0x00, 0, 0, 0, 0]); return;
    default: R(0x04 | idle); return;
  }
  switch (idx) {
    case 0: x.mode = 'spi'; x.st = 'idle'; x.talk = true; x.pend = null; x.wst = null; x.q.length = 0; x.initAt = -1; x.hs = false; R(0x01); return;
    case 8: R(idle, 0x00, 0x00, (arg >> 8) & 15, arg & 255); return;
    case 55: x.app = true; R(idle); return;
    case 58: { const ocr = (x.st === 'ready' ? 0xC0000000 : 0) | 0x00FF8000; R(idle, ocr >>> 24, (ocr >> 16) & 255, (ocr >> 8) & 255, ocr & 255); return; }
    case 59: x.crc = !!(arg & 1); R(idle); return;
    case 16: R(arg === 512 ? idle : 0x40 | idle); return;
    case 13: R(idle, 0); return;
    case 9: { const cs = Math.floor(d.card.sectors / 1024) - 1, csd = [0x40, 0x0E, 0x00, 0x32, 0x5B, 0x59, 0x00, (cs >> 16) & 0x3F, (cs >> 8) & 255, cs & 255, 0x7F, 0x80, 0x0A, 0x40, 0x00, 0];
      csd[15] = (crc7(csd.slice(0, 15)) << 1) | 1; R(idle); block(csd); return; }
    case 10: { const cid = [0x00, 0x50, 0x32, 0x50, 0x32, 0x53, 0x49, 0x4D, 0x10, 0x12, 0x34, 0x56, 0x78, 0x01, 0xAB, 0]; cid[15] = (crc7(cid.slice(0, 15)) << 1) | 1; R(idle); block(cid); return; }
  }
  if (x.st !== 'ready') { R(0x04 | idle); this.devWarn(d, t, 'order', `${name.trim()} before the card is ready (CMD0, CMD8, then CMD55 + ACMD41 until R1 = $00)`); return; }
  switch (idx) {
    case 6: { if (arg >>> 31 && (arg & 15) === 1) x.hs = true; const s = new Uint8Array(64); s[1] = 0x01; s[13] = 0x03; s[16] = (arg & 15) === 1 ? 1 : 0; R(0); block(s); return; }
    case 17: case 18:
      if (arg >= d.card.sectors) { R(0x40); this.devWarn(d, t, 'range', `${name.trim()}: block ${arg} is past the card's end (${d.card.sectors} blocks)`); return; }
      R(0); x.pend = { sec: arg, at: t + this.sdSecs(d, SD_T.nac), multi: idx === 18, log: e }; return;
    case 12: x.pend = null; x.q.length = 0; x.q.push(0xFF, 0xFF, 0x00); e.r = 0; x.busyUntil = t + this.sdSecs(d, SD_T.stop); return;
    case 24: case 25:
      if (arg >= d.card.sectors) { R(0x40); this.devWarn(d, t, 'range', `${name.trim()}: block ${arg} is past the card's end`); return; }
      R(0); x.wst = 'token'; x.wsec = arg; x.wmulti = idx === 25; x.wlog = e; return;
    case 32: x.es = arg; R(0); return;
    case 33: x.ee = arg; R(0); return;
    case 38: if (x.es !== undefined && x.ee !== undefined) { d.card.mem.erase(Math.min(x.es, x.ee), Math.max(x.es, x.ee)); d.card.gen++; } R(0); x.busyUntil = t + this.sdSecs(d, SD_T.erase); return;
    default: R(0x04); this.devWarn(d, t, 'cmd', `CMD${idx} is not modelled (illegal command)`); return;
  }
};
P2.prototype.sdEnd = function (d, t) {
  const x = d.x;
  if (x.mode === 'sd') return;
  if (x.wst === 'data') this.devWarn(d, t, 'cs', 'CS# went high in the middle of a written block: the block is lost');
  if (x.cmd) this.devWarn(d, t, 'cs', 'CS# went high in the middle of a command');
  if (x.pend && x.pend.multi) this.devWarn(d, t, 'cs', 'CS# went high during READ MULTIPLE without CMD12');
  x.cmd = null; if (x.wst === 'data') x.wst = null;
};
// the SD card window's view
P2.prototype.sdView = function (sector) {
  const d = this.sd; if (!d) return null;
  const now = Number.isFinite(this.now) ? this.now : d.t; this.devRun(d, this.devCap(now));
  const s = Math.max(0, Math.min(d.card.sectors - 1, sector | 0)), data = d.card.mem.sector(s);
  if (this.sdn) this.devRun(this.sdn, this.devCap(now));
  const N = d.x.n || {};
  return { ideal: d.ideal, t: d.t, mhz: this.freq / 1e6, cs: d.csL, st: d.x.mode === 'sd' ? N.st : d.x.st, bus: d.x.mode === 'sd' ? (N.wide ? 'SD, 4 data lines' : 'SD, 1 data line') : d.x.mode === 'spi' ? 'SPI' : 'none yet', rca: d.x.mode === 'sd' ? N.rca : undefined, wiring: d.P.base === null ? 'socket' : d.P.base, pinsText: P2.sdPinsText(d.P), hs: d.x.hs, crc: d.x.crc, busy: now < (d.x.mode === 'sd' ? N.busyUntil : d.x.busyUntil), sectors: d.card.sectors, label: d.card.label, gen: d.card.gen,
    pages: d.card.mem.pages.size, log: d.log.slice(-400), warns: d.warns.slice(-60), wcount: { ...d.wcount }, bursts: d.bursts, sector: s, data: Array.from(data) };
};

// ── The card on its own bus: SD mode (v260-pre6) ──
// Chip, 22 Dec 2026: the forum's P2 developers "have been speculating about how to do this" - the card's native bus, "the special 4-pin fast mode".
// By the SD Association's Physical Layer Simplified Specification (the bus protocol, the commands and responses, the state machine, the CRCs).
// The same card as the SPI one above (this.sd: its memory, its log, its notes); this device (this.sdn) has no chip select and follows CLK alone.
// WHICH BUS: a card powers up on its SD bus; CMD0 with CS (= DAT3) low makes it an SPI card until power-off - so the first whole command with
// DAT3 high makes this one an SD-bus card for the run (x.mode 'sd'), and CMD0 with DAT3 low leaves it to the SPI model (x.mode 'spi').
// THE LINES: CLK from the host; CMD both ways - a 48-bit command in (start 0, direction 1, index 6, argument 32, CRC7, end 1), the response out on
// the same line Ncr clocks later (48 bits, or 136 for R2: CID / CSD); DAT0 (1 line) or DAT0..DAT3 (4 lines, after ACMD6) for data and busy.
// The card takes CMD and DAT on CLK's rising edge and changes what it drives on the falling edge (after CMD6's high speed: on the rising edge).
// The lines are pulled up (the breakout's resistors; the card's own on DAT3): modelled as the card holding a line high wherever it has nothing
// to say - the P2's own drive goes first on a pin (devPin), so a P2 that still drives a line the card answers on reads itself: noted ("fight").
// A DATA BLOCK: start bit 0 on each line, the data (1 line: 4096 bits, MSB first; 4 lines: 1024 nibbles, a byte's high nibble first, DAT3 its
// top bit), a CRC16 (x^16 + x^12 + x^5 + 1) FOR EACH LINE over that line's own bits, end bit 1. Read: Nac after the response (100 us real).
// Write: the host's block, then 2 clocks, then the CRC status on DAT0 (0, 010 good / 101 bad CRC, 1) and DAT0 low while the card programs
// (500 us real; this model lets go on a CLK edge, as it does everything: keep CLK running while waiting).
// States idle, ready, ident, stby, tran, data, rcv, prg; CMD0, 2, 3, 6, 7, 8, 9, 10, 12, 13, 15, 16, 17, 18, 23, 24, 25, 32, 33, 38, 55 and
// ACMD6, 13, 22, 23, 41, 42, 51. CRC7 is needed on every command (a bad one: no response). 400 kHz until CMD3, 25 MHz, 50 after CMD6.
// No closures in the state (a look-ahead copy of the chip must not write into this one): what follows a response or a block is data (then).
const SDN_ST = ['idle', 'ready', 'ident', 'stby', 'tran', 'data', 'rcv', 'prg', 'dis'], SDN_NCR = 4, SDN_NID = 5;
const SDN_NAME = { 2: 'ALL_SEND_CID', 3: 'SEND_RELATIVE_ADDR', 7: 'SELECT_CARD', 15: 'GO_INACTIVE_STATE', 23: 'SET_BLOCK_COUNT' }, SDN_ANAME = { 6: 'SET_BUS_WIDTH', 42: 'SET_CLR_CARD_DETECT' };
const crc16bits = bits => { let c = 0; for (const b of bits) { const top = (c >> 15) & 1; c = (c << 1) & 0xFFFF; if (top ^ b) c ^= 0x1021; } return c; };
P2.sdPinsText = P => P.base === null ? 'the P2 Edge\'s socket: CLK P61, CMD (DI) P59, DAT0 (DO) P58, DAT3 (CS) P60 - no DAT1, DAT2' : `a six-line breakout: DAT0..DAT3 P${P.base}..P${P.base + 3}, CMD P${P.base + 4}, CLK P${P.base + 5}`;
P2.sdnSyms = function (bytes, wide) {
  const s = [];
  if (wide) { s.push(0); for (const b of bytes) s.push(b >> 4, b & 15); const n = s.length, c = [0, 1, 2, 3].map(k => { const bits = []; for (let i = 1; i < n; i++) bits.push((s[i] >> k) & 1); return crc16bits(bits); });
    for (let j = 15; j >= 0; j--) s.push(((c[0] >> j) & 1) | (((c[1] >> j) & 1) << 1) | (((c[2] >> j) & 1) << 2) | (((c[3] >> j) & 1) << 3)); }
  else { s.push(14); for (const b of bytes) for (let j = 7; j >= 0; j--) s.push(14 | ((b >> j) & 1)); const c = crc16(bytes); for (let j = 15; j >= 0; j--) s.push(14 | ((c >> j) & 1)); }
  s.push(15); return s;
};
P2.prototype.sdnOff = function () {
  const d = this.sdn, S = this.sd; if (!d || !S) return;
  S.x.mode = null; S.x.hs = false;
  S.x.n = { st: 'idle', rca: 0, wide: false, app: false, flags: 0, sh: null, rq: null, dq: null, wr: null, rd: 0, wsec: 0, wmulti: false, wlog: null, cnt: -1, wrote: 0, busyUntil: -Infinity, busyThen: null,
    sym: 15, cmdv: 1, on: false, lastRise: -1, maxMhz: 0, es: undefined, ee: undefined };
  if (S.P.base !== null) this.sdnPut(d, Math.max(0, d.t), 15, 1, true);      // (a breakout's pull-ups are there from the start; the socket's lines are the boot pattern's until the card is on its SD bus)
};
P2.prototype.sdnPut = function (d, t, sym, cmdv, force) {
  const S = this.sd, P = S.P, n = S.x.n; if (!n.on && !force) return; n.on = true;
  if (!force && sym === n.sym && cmdv === n.cmdv) return; n.sym = sym; n.cmdv = cmdv;
  const dd = [0, 0], vv = [0, 0], set = (p, v) => { if (p < 0) return; const w = p >> 5, m = (1 << (p & 31)) >>> 0; dd[w] = (dd[w] | m) >>> 0; if (v) vv[w] = (vv[w] | m) >>> 0; };
  set(P.cmd, cmdv); for (let k = 0; k < 4; k++) set(P.d[k], (sym >> k) & 1);
  this.devOut(d, t, dd[0], dd[1], vv[0], vv[1], d.ideal ? 0 : SD_TODLY);
};
P2.prototype.sdnBegin = function (d, t) { d.b = {}; };
P2.prototype.sdnEnd = function () {};
P2.prototype.sdnRise = function (d, t) {
  const S = this.sd, x = S.x, n = x.n, P = S.P; if (x.mode === 'spi') return;
  if (n.lastRise >= 0) { const m = this.freq / (t - n.lastRise) / 1e6; if (m > n.maxMhz) n.maxMhz = m; } n.lastRise = t;
  const lvl = (p, what) => { let v = this.psDrv(p, t); if (!d.ideal) { const v0 = this.psDrv(p, t - 1); if (v0 !== v && v0 !== null && v !== null) { v = v0; this.devWarn(S, t, 'race', what + ' changed on the clock CLK rose (the card took the old value): change it on CLK\'s falling edge'); } } return v ?? 1; };
  if (!n.rq) { const b = lvl(P.cmd, 'CMD');                       // (the card listens on CMD whenever it has no response to give)
    if (!n.sh) { if (b === 0) n.sh = [0]; }
    else { n.sh.push(b);
      if (n.sh.length === 2 && b !== 1) n.sh = null;                // (direction bit 0: not a host's frame)
      else if (n.sh.length === 48) { const bits = n.sh, c = []; n.sh = null; for (let i = 0; i < 6; i++) { let v = 0; for (let j = 0; j < 8; j++) v = (v << 1) | bits[i * 8 + j]; c.push(v); }
        this.sdnCmd(d, c, t, P.d[3] >= 0 ? this.psDrv(P.d[3], t) ?? 1 : 1); } } }
  if (x.mode === 'sd' && n.wr && !n.dq && t >= n.busyUntil) { const w = n.wr; let sym = 0; for (let k = 0; k < 4; k++) sym |= (P.d[k] >= 0 && (k === 0 || n.wide) ? lvl(P.d[k], 'DAT' + k) : 1) << k;
    if (w.ph === 0) { if (!(sym & 1)) { w.ph = 1; w.syms = []; if (n.wide && sym !== 0) this.devWarn(S, t, 'start', 'a written block began with DAT0 low but not all four lines (4-line bus: the start bit is 0 on each line)'); } }
    else { w.syms.push(sym); if (w.syms.length === (n.wide ? 1024 : 4096) + 17) this.sdnWrote(d, t); } }
  if (x.mode === 'sd' && x.hs) this.sdnLaunch(d, t);
};
P2.prototype.sdnFall = function (d, t) { const x = this.sd.x; if (x.mode === 'sd' && !x.hs) this.sdnLaunch(d, t); };
// the card's lines for the coming clock: a response bit on CMD; on DAT a block's symbol, busy (DAT0 low), or nothing (high)
P2.prototype.sdnLaunch = function (d, t) {
  const S = this.sd, x = S.x, n = x.n, P = S.P; let cmdv = 1, sym = 15; const hadQ = !!n.dq;
  if (n.rq) { const q = n.rq; if (q.wait > 0) q.wait--; else { cmdv = q.bits[q.i++]; if (q.i >= q.bits.length) { n.rq = null; if (q.then) this.sdnThen(d, t, q.then); } } }
  else if (n.dq) { const q = n.dq; if (q.wait > 0) q.wait--; else if (t >= q.at) { sym = q.syms[q.i++]; if (q.i >= q.syms.length) { n.dq = null; if (q.then) this.sdnThen(d, t, q.then); } } }
  if (!hadQ) { if (t < n.busyUntil) sym &= 14; else if (n.busyThen) { const k = n.busyThen; n.busyThen = null; this.sdnThen(d, t, k); } }
  if (!d.ideal || true) {                                           // (a line the card pulls low while the P2 still drives it)
    if (cmdv === 0 && this.psDrv(P.cmd, t) !== null) this.devWarn(S, t, 'fight', 'the card answers on CMD while the P2 still drives it: let go of CMD (FLTL / DIRL) right after the command\'s end bit - the P2 reads its own level, not the response');
    else if (sym !== 15) for (let k = 0; k < 4; k++) if (P.d[k] >= 0 && !((sym >> k) & 1) && this.psDrv(P.d[k], t) !== null) { this.devWarn(S, t, 'fight', `the card drives DAT${k} while the P2 still drives it: let go of the data lines when the card is to speak (a read, the CRC status and busy after a written block)`); break; } }
  this.sdnPut(d, t, sym, cmdv);
};
P2.prototype.sdnSend = function (d, t, bytes, at, then) { const n = this.sd.x.n; n.dq = { wait: 2, at: at === undefined ? -Infinity : at, syms: P2.sdnSyms(bytes, n.wide), i: 0, then }; };
// what follows a response, a block or a busy time (data, not a closure: see above)
P2.prototype.sdnThen = function (d, t, k) {
  const S = this.sd, x = S.x, n = x.n;
  if (k.do === 'hs') { x.hs = true; n.st = 'tran'; }
  else if (k.do === 'tran') { if (n.st === 'data' || n.st === 'prg') n.st = 'tran'; }
  else if (k.do === 'read') {                                       // a block of a read is out
    if (k.log) k.log.n++;
    if (k.id !== n.rd) return;
    if (k.multi && k.left !== 1) { const sec = k.sec + 1; if (sec >= S.card.sectors) { n.st = 'tran'; n.flags |= 0x80000000; this.devWarn(S, t, 'range', 'READ MULTIPLE ran past the card\'s last block'); return; }
      this.sdnSend(d, t, S.card.mem.sector(sec), t + this.sdSecs(S, SD_T.nac / 4), { do: 'read', id: k.id, multi: true, sec, left: k.left > 0 ? k.left - 1 : k.left, log: k.log }); }
    else n.st = 'tran';
  } else if (k.do === 'status') { n.busyUntil = t + this.sdSecs(S, SD_T.prog); n.st = 'prg'; n.busyThen = { do: 'wrote', more: k.more }; }
  else if (k.do === 'wrote') { if (k.more && n.st === 'prg') { n.st = 'rcv'; n.wr = { ph: 0, syms: null }; } else if (n.st === 'prg') n.st = 'tran'; }
};
// a written block is in: its data, each line's CRC16, the end bit
P2.prototype.sdnWrote = function (d, t) {
  const S = this.sd, x = S.x, n = x.n, w = n.wr, N = n.wide ? 1024 : 4096, data = new Uint8Array(512); let ok = true;
  if (n.wide) { for (let i = 0; i < 512; i++) data[i] = (w.syms[2 * i] << 4) | w.syms[2 * i + 1];
    for (let k = 0; k < 4; k++) { const bits = []; for (let i = 0; i < N; i++) bits.push((w.syms[i] >> k) & 1); let got = 0; for (let j = 0; j < 16; j++) got = (got << 1) | ((w.syms[N + j] >> k) & 1); if (got !== crc16bits(bits)) ok = false; } }
  else { for (let i = 0; i < 512; i++) { let v = 0; for (let j = 0; j < 8; j++) v = (v << 1) | (w.syms[i * 8 + j] & 1); data[i] = v; } let got = 0; for (let j = 0; j < 16; j++) got = (got << 1) | (w.syms[N + j] & 1); if (got !== crc16(data)) ok = false; }
  if (!(w.syms[N + 16] & 1)) this.devWarn(S, t, 'end', 'a written block\'s end bit was 0 (after the CRC16 comes one 1 bit, then the P2 lets go of the data lines)');
  n.wr = null;
  if (!ok) { n.flags |= 1 << 23; this.devWarn(S, t, 'crc', `a written block's CRC16 was wrong${n.wide ? ' (4-line bus: each line has its own CRC16 over that line\'s 1024 bits)' : ''}: CRC status 101, not written`); }
  else if (n.wsec >= S.card.sectors) { n.flags |= 0x80000000; this.devWarn(S, t, 'range', `write to block ${n.wsec}, past the card's end`); }
  else { S.card.mem.write(n.wsec, data); S.card.gen++; n.wrote++; if (n.wlog) n.wlog.n++; }
  let more = false; if (ok) { n.wsec++; if (n.wmulti) { if (n.cntW > 0) n.cntW--; more = n.cntW !== 0; } }
  n.dq = { wait: 2, at: -Infinity, syms: ok ? [14, 14, 15, 14, 15] : [14, 15, 14, 15, 15], i: 0, then: ok ? { do: 'status', more } : { do: 'tran' } }; if (!ok) n.st = 'prg';
};
P2.prototype.sdnCmd = function (d, c, t, dat3) {
  const S = this.sd, x = S.x, n = x.n, P = S.P, card = S.card, idx = c[0] & 63, arg = ((c[1] << 24) | (c[2] << 16) | (c[3] << 8) | c[4]) >>> 0, okCrc = ((crc7(c.slice(0, 5)) << 1) | 1) === c[5];
  if (x.mode === null) { if (!dat3) return; x.mode = 'sd'; this.sdnPut(d, t, 15, 1, true); }      // (DAT3 low: CMD0 would ask for SPI - the SPI model's)
  const app = n.app, nm = (app ? SDN_ANAME[idx] || SD_ANAME[idx] : SDN_NAME[idx] || SD_NAME[idx]) || '', name = ((app ? 'ACMD' : 'CMD') + idx + ' ' + nm).trim();
  const e = this.sdLog(S, t, { cmd: idx, app, arg, name, r: -1, n: 0, mhz: +n.maxMhz.toFixed(2), bus: n.wide ? 'SD4' : 'SD1' });
  { const early = n.st === 'idle' || n.st === 'ready' || n.st === 'ident', lim = early ? 0.4 : x.hs ? 50 : 25;
    if (n.maxMhz > lim + 0.01) { if (!early) this.devWarn(S, t, 'mhz', `CLK at ${n.maxMhz.toFixed(2)} MHz (${lim} MHz at most${x.hs ? '' : ' without CMD6 high speed'})`);
      else if (!S.wcount.mhzInit) this.devWarn(S, t, 'mhzInit', `CLK at ${n.maxMhz.toFixed(2)} MHz before the card has its address (CMD3): the spec allows 400 kHz while cards are identified, though most accept faster. Noted once.`); }
    n.maxMhz = 0; }
  if (n.st === 'ina') { e.r = -2; return; }
  if (!okCrc) { n.flags |= 1 << 23; n.app = false; e.r = -2; this.devWarn(S, t, 'crc', `${name}: CRC7 wrong ($${c[5].toString(16).toUpperCase().padStart(2, '0')} sent, $${((crc7(c.slice(0, 5)) << 1) | 1).toString(16).toUpperCase().padStart(2, '0')} right) - on the SD bus every command needs its CRC7: no response`); return; }
  if (!dat3 && idx === 0) this.devWarn(S, t, 'mode', 'CMD0 with DAT3 (CS) low asks a card for SPI mode: this card is on its SD bus already and stays there (a card changes only from power-up)');
  n.app = false; const st0 = SDN_ST.indexOf(n.st), cnt0 = n.cnt; n.cnt = -1;
  const resp = (i6, v, nocrc, wait, then) => { const b = [i6 & 63, v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255, v & 255], bits = []; for (const y of b) for (let j = 7; j >= 0; j--) bits.push((y >> j) & 1);
    const cr = nocrc ? 127 : crc7(b); for (let j = 6; j >= 0; j--) bits.push((cr >> j) & 1); bits.push(1); n.rq = { wait: wait || SDN_NCR, bits, i: 0, then: then || null }; };
  const R1 = (extra, then) => { const v = (n.flags | (st0 << 9) | (t >= n.busyUntil ? 256 : 0) | (extra || 0)) >>> 0; n.flags = 0; resp(idx, v, false, 0, then); e.r = v; };
  const R2 = (reg, wait) => { const bits = [0, 0, 1, 1, 1, 1, 1, 1]; for (const y of reg) for (let j = 7; j >= 0; j--) bits.push((y >> j) & 1); n.rq = { wait: wait || SDN_NCR, bits, i: 0, then: null }; e.r = 0; };
  const bad = why => { n.flags |= 1 << 22; e.r = -3; this.devWarn(S, t, 'cmd', `${name}: ${why} - an illegal command gets no response (the next response's status has ILLEGAL_COMMAND)`); };
  const need = (...ok) => ok.includes(n.st) ? true : (bad(`not allowed in the card's state "${n.st}" (it is for ${ok.join(' / ')})`), false);
  const mine = () => (arg >>> 16) === n.rca;
  const csd = () => { const cs = Math.floor(card.sectors / 1024) - 1, r = [0x40, 0x0E, 0x00, x.hs ? 0x5A : 0x32, 0x5B, 0x59, 0x00, (cs >> 16) & 0x3F, (cs >> 8) & 255, cs & 255, 0x7F, 0x80, 0x0A, 0x40, 0x00, 0]; r[15] = (crc7(r.slice(0, 15)) << 1) | 1; return r; };
  const cid = () => { const r = [0x00, 0x50, 0x32, 0x50, 0x32, 0x53, 0x49, 0x4D, 0x10, 0x12, 0x34, 0x56, 0x78, 0x01, 0xAB, 0]; r[15] = (crc7(r.slice(0, 15)) << 1) | 1; return r; };
  if (idx === 0) { const on = n.on, sym = n.sym, cmdv = n.cmdv, lr = n.lastRise; this.sdnOff(); x.mode = 'sd'; const m = x.n; m.on = on; m.sym = sym; m.cmdv = cmdv; m.lastRise = lr; x.initAt = -1; e.r = -1; return; }
  if (app) switch (idx) {
    case 41: { if (!need('idle', 'ready')) return; let ocr = 0x00FF8000;
      if (arg & 0x00FFFF80) { if (!(arg & 0x40000000)) this.devWarn(S, t, 'hcs', 'ACMD41 without HCS (argument bit 30): a high-capacity card (this one, as every card over 2 GB) stays busy for such a host - send $40FF8000');
        else { if (x.initAt < 0) x.initAt = t; if (t >= x.initAt + this.sdSecs(S, SD_T.init) || S.ideal) { n.st = 'ready'; ocr |= 0xC0000000; } } }
      resp(63, ocr >>> 0, true); e.r = ocr >>> 0; return; }
    case 6: if (!need('tran')) return; n.wide = (arg & 3) === 2; if (n.wide && P.d[1] < 0) this.devWarn(S, t, 'wire', 'ACMD6 chose the 4-line bus, but the P2 Edge\'s socket has only DAT0 and DAT3: DAT1 and DAT2 go nowhere. Chips… → SD card → a six-line breakout');
      R1(32); return;
    case 42: case 23: if (!need('tran')) return; R1(32); return;
    case 51: if (!need('tran')) return; R1(32); n.st = 'data'; this.sdnSend(d, t, [0x02, 0x35, 0x80, 0x00, 0, 0, 0, 0], t + this.sdSecs(S, 2e-6), { do: 'tran' }); return;
    case 13: { if (!need('tran')) return; R1(32); n.st = 'data'; const b = new Uint8Array(64); b[0] = n.wide ? 0x80 : 0; b[8] = 0x04; this.sdnSend(d, t, b, t + this.sdSecs(S, 2e-6), { do: 'tran' }); return; }
    case 22: if (!need('tran')) return; R1(32); n.st = 'data'; this.sdnSend(d, t, [n.wrote >>> 24, (n.wrote >> 16) & 255, (n.wrote >> 8) & 255, n.wrote & 255], t + this.sdSecs(S, 2e-6), { do: 'tran' }); return;
    default: bad('not an application command this card has'); return;
  }
  switch (idx) {
    case 8: if (!need('idle')) return; if (((arg >> 8) & 15) !== 1) { e.r = -2; this.devWarn(S, t, 'volt', 'CMD8: the voltage field is not %0001 (2.7 - 3.6 V): no response'); return; } resp(8, arg & 0xFFF); e.r = arg & 0xFFF; return;
    case 55: if (n.st !== 'idle' && !mine()) { e.r = -2; this.devWarn(S, t, 'rca', `CMD55 for address $${(arg >>> 16).toString(16).toUpperCase()}: this card's is $${n.rca.toString(16).toUpperCase()} (from CMD3; 0 before) - no response`); return; } n.app = true; R1(32); return;
    case 2: if (!need('ready')) return; n.st = 'ident'; R2(cid(), SDN_NID); return;
    case 3: if (!need('ident', 'stby')) return; n.rca = n.rca ? (n.rca + 1) & 0xFFFF || 1 : 0xAAAA; { const v = ((n.rca << 16) | ((n.flags >>> 8) & 0xC000) | ((n.flags >>> 6) & 0x2000) | (st0 << 9) | 256) >>> 0; n.flags = 0; resp(3, v); e.r = v; } n.st = 'stby'; return;
    case 9: case 10: if (!need('stby')) return; if (!mine()) { e.r = -2; return; } R2(idx === 9 ? csd() : cid()); return;
    case 7: if (mine() && n.rca) { if (!need('stby', 'tran')) return; n.st = 'tran'; R1(); } else if (n.st === 'tran' || n.st === 'data' || n.st === 'stby') { n.st = 'stby'; n.dq = null; n.rd++; n.wr = null; e.r = -1; } else bad('the card has no address yet (CMD3)'); return;
    case 13: if (!mine()) { e.r = -2; return; } R1(); return;
    case 15: if (mine()) n.st = 'ina'; e.r = -1; return;
    case 12: if (!need('data', 'rcv', 'prg')) return; { const writing = n.st === 'rcv' || n.st === 'prg'; n.dq = null; n.rd++; n.wr = null; n.busyThen = null; R1(); n.st = 'tran'; n.busyUntil = Math.max(n.busyUntil, t + this.sdSecs(S, writing ? SD_T.prog : SD_T.stop)); } return;
  }
  if (!need('tran')) return;
  switch (idx) {
    case 16: R1(arg === 512 ? 0 : 1 << 29); return;
    case 23: n.cnt = arg & 0xFFFF; R1(); return;
    case 6: { const set = arg >>> 31 && (arg & 15) === 1, s = new Uint8Array(64); s[1] = 0x64; s[13] = 0x03; s[16] = (arg & 15) === 1 ? 1 : 0; R1(); n.st = 'data'; this.sdnSend(d, t, s, t + this.sdSecs(S, 2e-6), set ? { do: 'hs' } : { do: 'tran' }); return; }
    case 17: case 18:
      if (arg >= card.sectors) { n.flags |= 0x80000000; R1(); this.devWarn(S, t, 'range', `${name}: block ${arg} is past the card's end (${card.sectors} blocks; a high-capacity card's address is a block number, not a byte address)`); return; }
      R1(); n.st = 'data'; n.rd++; this.sdnSend(d, t, card.mem.sector(arg), t + this.sdSecs(S, SD_T.nac), { do: 'read', id: n.rd, multi: idx === 18, sec: arg, left: idx === 18 && cnt0 > 0 ? cnt0 : -1, log: e }); return;
    case 24: case 25:
      if (arg >= card.sectors) { n.flags |= 0x80000000; R1(); this.devWarn(S, t, 'range', `${name}: block ${arg} is past the card's end`); return; }
      R1(); n.st = 'rcv'; n.wr = { ph: 0, syms: null }; n.wsec = arg; n.wmulti = idx === 25; n.cntW = idx === 25 && cnt0 > 0 ? cnt0 : -1; n.wlog = e; n.wrote = 0; return;
    case 32: n.es = arg; R1(); return;
    case 33: n.ee = arg; R1(); return;
    case 38: if (n.es !== undefined && n.ee !== undefined) { card.mem.erase(Math.min(n.es, n.ee), Math.max(n.es, n.ee)); card.gen++; } R1(); n.busyUntil = t + this.sdSecs(S, SD_T.erase); return;
    default: bad('not modelled'); return;
  }
};

// ── FAT32 for the SD card (v153): build a card from files, read the files back off a card or an image ──
// fatBuild(files, sectors, label): an MBR with one FAT32 (LBA, type $0C) partition from sector 8192 to the end, 32 KB
// clusters, 32 reserved sectors, two FATs, FSInfo at 1, backups at 6 / 7, the files (paths with '/' make folders) one
// after another, long names (VFAT) wherever a name is not a plain upper-case 8.3 one. Only the sectors that hold
// something are stored (SdMem), so a 32 GB card costs what its files do.
const FAT_DATE = ((2026 - 1980) << 9) | (11 << 5) | 22, FAT_TIME = (12 << 11);
P2.fatBuild = function (files, sectors = SD_SECTORS, label = 'P2 SD CARD') {
  const mem = new SdMem(), P0 = 8192, ps = sectors - P0, spc = 64, rsv = 32, csz = spc * 512;
  let fsz = 1, clusters = 0;
  for (;;) { clusters = Math.floor((ps - rsv - 2 * fsz) / spc); const need = Math.ceil((clusters + 2) * 4 / 512); if (need <= fsz) break; fsz = need; }
  const dataLba = P0 + rsv + 2 * fsz, cl2lba = c => dataLba + (c - 2) * spc;
  const fat = new Map([[0, 0x0FFFFFF8], [1, 0x0FFFFFFF]]); let next = 2;
  const alloc = n => { const first = next; for (let i = 0; i < n; i++) fat.set(next + i, i === n - 1 ? 0x0FFFFFFF : next + i + 1); next += n; return n ? first : 0; };
  // the folder tree
  const root = { name: '', kids: new Map(), files: [] };
  for (const f of files) {
    const parts = f.path.split(/[\\/]/).filter(Boolean); let dir = root;
    for (const p of parts.slice(0, -1)) { const k = p.toLowerCase(); if (!dir.kids.has(k)) dir.kids.set(k, { name: p, kids: new Map(), files: [] }); dir = dir.kids.get(k); }
    dir.files.push({ name: parts[parts.length - 1], bytes: f.bytes });
  }
  // short names: NAME~N.EXT when a name isn't plain 8.3 upper case; long name entries then
  const SFN = "A-Z0-9!#$%&'()\\-@^_`{}~", ok = new RegExp(`^[${SFN}]{1,8}(\\.[${SFN}]{1,3})?$`), clean = v => v.toUpperCase().replace(new RegExp(`[^${SFN}]`, 'g'), '_');
  const short = (name, used) => {
    const dot = name.lastIndexOf('.'), b0 = dot > 0 ? name.slice(0, dot) : name, e0 = dot > 0 ? name.slice(dot + 1) : '';
    // (v250-pre1; RossH, the forum #523: Catalyst said "cannot open file LS" with ls.bin on the virtual card.) A NAME
    // THAT FITS 8.3 KEEPS ITS OWN 8.3 NAME IN UPPER CASE, WHATEVER ITS CASE - as Windows and Linux write a card: ls.bin
    // is LS      BIN (it was LS~1    BIN with a long name beside it, which a reader of 8.3 names alone - Catalyst's,
    // FSRW, the P2's boot ROM - never finds). All lower case in the name or in the extension is two bits of the entry's
    // byte 12, as Windows NT keeps it, and no long name; a name of mixed case has a long name beside its 8.3 one.
    { const up = name.toUpperCase(); if (ok.test(up)) { const k = b0.toUpperCase().padEnd(8) + e0.toUpperCase().padEnd(3); if (!used.has(k)) { used.add(k);
      const cs = v => v === v.toUpperCase() ? 0 : v === v.toLowerCase() ? 1 : -1, cb = cs(b0), ce = cs(e0);
      return cb >= 0 && ce >= 0 ? { sn: k, lfn: false, nt: (cb ? 0x08 : 0) | (ce ? 0x10 : 0) } : { sn: k, lfn: true, nt: 0 }; } } }
    const base = clean(b0.replace(/[. ]/g, '')) || '_', ext = clean(e0.replace(/ /g, '')).slice(0, 3);
    for (let n = 1; ; n++) { const tail = '~' + n, k = (base.slice(0, 8 - tail.length) + tail).padEnd(8) + ext.padEnd(3); if (!used.has(k)) { used.add(k); return { sn: k, lfn: true }; } }
  };
  const entry = (sn, attr, clus, size) => { const e = new Uint8Array(32); for (let i = 0; i < 11; i++) e[i] = sn.charCodeAt(i); e[11] = attr; const dv = new DataView(e.buffer);
    dv.setUint16(14, FAT_TIME, true); dv.setUint16(16, FAT_DATE, true); dv.setUint16(18, FAT_DATE, true); dv.setUint16(20, clus >>> 16, true); dv.setUint16(22, FAT_TIME, true); dv.setUint16(24, FAT_DATE, true); dv.setUint16(26, clus & 0xFFFF, true); dv.setUint32(28, size, true); return e; };
  const lfnEntries = (name, sn) => {
    let sum = 0; for (let i = 0; i < 11; i++) sum = (((sum & 1) << 7) + (sum >> 1) + sn.charCodeAt(i)) & 255;
    const u = Array.from(name, ch => ch.charCodeAt(0)); u.push(0); while (u.length % 13) u.push(0xFFFF);
    const out = [], n = u.length / 13, pos = [1, 3, 5, 7, 9, 14, 16, 18, 20, 22, 24, 28, 30];
    for (let k = n; k >= 1; k--) { const e = new Uint8Array(32); e[0] = k | (k === n ? 0x40 : 0); e[11] = 0x0F; e[13] = sum;
      for (let j = 0; j < 13; j++) { const ch = u[(k - 1) * 13 + j]; e[pos[j]] = ch & 255; e[pos[j] + 1] = ch >> 8; } out.push(e); }
    return out;
  };
  // folders first (their sizes are known from their names), then the files' clusters
  const plan = dir => { const used = new Set(); dir.list = [];
    for (const k of dir.kids.values()) { const s = short(k.name, used); k.sn = s.sn; dir.list.push({ kind: 'dir', node: k, ...s }); plan(k); }
    for (const f of dir.files) { const s = short(f.name, used); dir.list.push({ kind: 'file', node: f, ...s }); }
    dir.nent = (dir === root ? 1 : 2) + dir.list.reduce((a, it) => a + 1 + (it.lfn ? Math.ceil((it.node.name.length + 1) / 13) : 0), 0) + 1;
  };
  plan(root);
  const allocDirs = dir => { dir.clus = alloc(Math.max(1, Math.ceil(dir.nent * 32 / csz))); for (const k of dir.kids.values()) allocDirs(k); };
  allocDirs(root);
  const allocFiles = dir => { for (const f of dir.files) f.clus = alloc(Math.ceil(f.bytes.length / csz)); for (const k of dir.kids.values()) allocFiles(k); };
  allocFiles(root);
  // writing: a cluster's worth of bytes from a cluster on
  const put = (clus, bytes) => { for (let o = 0; o < bytes.length; o += 512) { const s = new Uint8Array(512); s.set(bytes.subarray(o, o + 512)); mem.write(cl2lba(clus) + o / 512, s); } };
  const writeDir = (dir, parent) => {
    const ents = [];
    if (dir === root) ents.push(entry(label.toUpperCase().slice(0, 11).padEnd(11), 0x08, 0, 0));
    else { ents.push(entry('.'.padEnd(11), 0x10, dir.clus, 0)); ents.push(entry('..'.padEnd(11), 0x10, parent === root ? 0 : parent.clus, 0)); }
    for (const it of dir.list) {
      if (it.lfn) ents.push(...lfnEntries(it.node.name, it.sn));
      ents.push(it.kind === 'dir' ? entry(it.sn, 0x10, it.node.clus, 0) : entry(it.sn, 0x20, it.node.clus, it.node.bytes.length));
      if (it.nt) ents[ents.length - 1][12] = it.nt;
    }
    const buf = new Uint8Array(Math.ceil(ents.length * 32 / 512) * 512); ents.forEach((e, i) => buf.set(e, i * 32)); put(dir.clus, buf);
    for (const k of dir.kids.values()) writeDir(k, dir);
    for (const f of dir.files) if (f.bytes.length) put(f.clus, f.bytes);
  };
  writeDir(root, null);
  // the FATs: only the sectors with entries
  const fs = new Map(); for (const [c, v] of fat) { const s = Math.floor(c / 128); if (!fs.has(s)) fs.set(s, new Uint8Array(512)); new DataView(fs.get(s).buffer).setUint32((c % 128) * 4, v, true); }
  for (const [s, b] of fs) { mem.write(P0 + rsv + s, b); mem.write(P0 + rsv + fsz + s, b); }
  // the boot sector, FSInfo, their backups, the MBR
  const bs = new Uint8Array(512), dv = new DataView(bs.buffer);
  bs.set([0xEB, 0x58, 0x90]); for (let i = 0; i < 8; i++) bs[3 + i] = 'MSWIN4.1'.charCodeAt(i);
  dv.setUint16(11, 512, true); bs[13] = spc; dv.setUint16(14, rsv, true); bs[16] = 2; bs[21] = 0xF8; dv.setUint16(24, 63, true); dv.setUint16(26, 255, true);
  dv.setUint32(28, P0, true); dv.setUint32(32, ps, true); dv.setUint32(36, fsz, true); dv.setUint32(44, 2, true); dv.setUint16(48, 1, true); dv.setUint16(50, 6, true);
  bs[64] = 0x80; bs[66] = 0x29; dv.setUint32(67, 0x50325344, true); for (let i = 0; i < 11; i++) bs[71 + i] = label.toUpperCase().padEnd(11).charCodeAt(i); for (let i = 0; i < 8; i++) bs[82 + i] = 'FAT32   '.charCodeAt(i);
  bs[510] = 0x55; bs[511] = 0xAA;
  const fi = new Uint8Array(512), fv = new DataView(fi.buffer); fv.setUint32(0, 0x41615252, true); fv.setUint32(484, 0x61417272, true); fv.setUint32(488, clusters - (next - 2), true); fv.setUint32(492, next, true); fv.setUint32(508, 0xAA550000, true);
  mem.write(P0, bs); mem.write(P0 + 1, fi); mem.write(P0 + 6, bs); mem.write(P0 + 7, fi);
  const mbr = new Uint8Array(512), mv = new DataView(mbr.buffer); mbr.set([0x00, 0xFE, 0xFF, 0xFF, 0x0C, 0xFE, 0xFF, 0xFF], 446); mv.setUint32(454, P0, true); mv.setUint32(458, ps, true); mbr[510] = 0x55; mbr[511] = 0xAA;
  mem.write(0, mbr);
  return mem;
};
// the files on a card or an image: [{ path, size, dir, clus }] and read(file) -> bytes. FAT32 (or FAT16 / FAT12 with
// a fixed root) with or without an MBR; null if no FAT volume is found
P2.fatOpen = function (mem, sectors) {
  const sec = s => mem.sector(s), u16 = (b, o) => b[o] | (b[o + 1] << 8), u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
  let p0 = 0; const s0 = sec(0);
  const isBoot = b => b[510] === 0x55 && b[511] === 0xAA && u16(b, 11) === 512 && b[13] && (b[13] & (b[13] - 1)) === 0 && b[16] >= 1;
  if (!isBoot(s0) && s0[510] === 0x55 && s0[511] === 0xAA) for (let i = 0; i < 4; i++) { const t = s0[446 + i * 16 + 4], l = u32(s0, 446 + i * 16 + 8); if (t && l && isBoot(sec(l))) { p0 = l; break; } }
  const bs = sec(p0); if (!isBoot(bs)) return null;
  const spc = bs[13], rsv = u16(bs, 14), nf = bs[16], rootEnt = u16(bs, 17), fsz = u16(bs, 22) || u32(bs, 36), tot = u16(bs, 19) || u32(bs, 32);
  const rootSecs = Math.ceil(rootEnt * 32 / 512), fatLba = p0 + rsv, rootLba = fatLba + nf * fsz, dataLba = rootLba + rootSecs, ncl = Math.floor((tot - (dataLba - p0)) / spc);
  const type = rootEnt === 0 ? 32 : ncl < 4085 ? 12 : 16, rootClus = type === 32 ? u32(bs, 44) : 0;
  const fcache = new Map(), fsec = s => { if (!fcache.has(s)) fcache.set(s, sec(fatLba + s)); return fcache.get(s); };
  const nextOf = c => {
    if (type === 32) { const o = c * 4; return u32(fsec(Math.floor(o / 512)), o % 512) & 0x0FFFFFFF; }
    if (type === 16) { const o = c * 2; return u16(fsec(Math.floor(o / 512)), o % 512); }
    const o = c + (c >> 1), b0 = fsec(Math.floor(o / 512))[o % 512], b1 = fsec(Math.floor((o + 1) / 512))[(o + 1) % 512], v = b0 | (b1 << 8); return c & 1 ? v >> 4 : v & 0xFFF;
  };
  const eoc = c => c < 2 || (type === 32 ? c >= 0x0FFFFFF8 : type === 16 ? c >= 0xFFF8 : c >= 0xFF8);
  const chain = c => { const out = []; while (!eoc(c) && out.length < ncl + 2) { out.push(c); c = nextOf(c); } return out; };
  const lbaOf = c => dataLba + (c - 2) * spc;
  const dirSecs = c => c === 0 && type !== 32 ? Array.from({ length: rootSecs }, (_, i) => rootLba + i) : chain(c || rootClus).flatMap(k => Array.from({ length: spc }, (_, i) => lbaOf(k) + i));
  const files = [];
  const walk = (c, path, depth) => {
    if (depth > 16) return;
    let lfn = []; const ss = dirSecs(c);
    for (const s of ss) { const b = sec(s); for (let o = 0; o < 512; o += 32) {
      if (b[o] === 0) return; if (b[o] === 0xE5) { lfn = []; continue; }
      const attr = b[o + 11];
      if (attr === 0x0F) { const pos = [1, 3, 5, 7, 9, 14, 16, 18, 20, 22, 24, 28, 30]; let s2 = ''; for (const p of pos) { const ch = b[o + p] | (b[o + p + 1] << 8); if (ch === 0 || ch === 0xFFFF) break; s2 += String.fromCharCode(ch); } lfn[(b[o] & 31) - 1] = s2; continue; }
      if (attr & 0x08) { lfn = []; continue; }
      let name = lfn.length ? lfn.join('') : null; lfn = [];
      if (!name) { let base = String.fromCharCode(...b.subarray(o, o + 8)).trimEnd(), ext = String.fromCharCode(...b.subarray(o + 8, o + 11)).trimEnd(); if (b[o + 12] & 0x08) base = base.toLowerCase(); if (b[o + 12] & 0x10) ext = ext.toLowerCase(); name = ext ? base + '.' + ext : base; }      // (byte 12: the name / the extension is in lower case)
      if (name === '.' || name === '..') continue;
      const clus = (u16(b, o + 20) << 16 | u16(b, o + 26)) >>> 0, size = u32(b, o + 28);
      if (attr & 0x10) { files.push({ path: path + name + '/', dir: true, size: 0, clus }); walk(clus, path + name + '/', depth + 1); }
      else files.push({ path: path + name, dir: false, size, clus });
    } }
  };
  walk(0, '', 0);
  const read = f => { const out = new Uint8Array(f.size); let o = 0; for (const c of chain(f.clus)) { for (let i = 0; i < spc && o < f.size; i++) { const b = sec(lbaOf(c) + i); out.set(b.subarray(0, Math.min(512, f.size - o)), o); o += 512; } if (o >= f.size) break; } return out; };
  return { type, p0, label: String.fromCharCode(...bs.subarray(type === 32 ? 71 : 43, type === 32 ? 82 : 54)).trimEnd(), files, read, clusterBytes: spc * 512, clusters: ncl };
};
// an image file's bytes as a card: the 4 KB pages that are not all zero
P2.sdFromImage = function (bytes, label) {
  const mem = new SdMem(), n = Math.ceil(bytes.length / 512);
  for (let k = 0; k * 4096 < bytes.length; k++) {
    const pg = bytes.subarray(k * 4096, Math.min(bytes.length, k * 4096 + 4096)); let any = false; for (let i = 0; i < pg.length; i++) if (pg[i]) { any = true; break; }
    if (!any) continue; const b = new Uint8Array(4096); b.set(pg); mem.pages.set(k, { b, o: mem.own });
  }
  return P2.sdCard(mem, n, label || 'image');
};
// a card as image bytes, up to its last sector holding data (a 32 GB card can't be one file in a browser)
P2.sdToImage = function (card, full) {
  let last = 0; for (const k of card.mem.pages.keys()) last = Math.max(last, k + 1);
  const n = full ? card.sectors * 512 : Math.min(card.sectors * 512, last * 4096), out = new Uint8Array(n);
  for (const [k, p] of card.mem.pages) if (k * 4096 < n) out.set(p.b.subarray(0, Math.min(4096, n - k * 4096)), k * 4096);
  return out;
};

// ── Board resistors and the cold boot (v154) ──
// pulls[pin]: 1 a pull-up, -1 a pull-down, 2 nothing but the pin's own capacitance - a floating pin keeps the level it
// was last driven to (silicon: "undriven pins hold their last level"). The boot ROM tells them apart exactly so: drive
// low (or high), float, wait 150 clocks (7.5 us at RCFAST), TESTP (booter $109, ROM long $054). Not modelled for other
// pins: a floating pin elsewhere still reads its outside level (ext, low unless set).
P2.prototype.setPulls = function (map) {
  this.pulls = null; this.keepLv = null;
  const ent = Object.entries(map || {}); if (!ent.length) return;
  this.pulls = new Int8Array(64); this.keepLv = new Uint8Array(64);
  for (const [k, v] of ent) this.pulls[k | 0] = v;
  this.recordPins(true);
};
P2.prototype.pullApply = function (e0, e1, o0, o1) {
  for (let p = 0; p < 64; p++) {
    const v = this.pulls[p]; if (!v) continue;
    const w = p >> 5, b = 1 << (p & 31), driven = (w ? e1 : e0) & b;
    if (driven) this.keepLv[p] = (w ? o1 : o0) & b ? 1 : 0;
    const lv = v === 1 ? 1 : v === -1 ? 0 : this.keepLv[p];
    this.ext[w] = lv ? (this.ext[w] | b) >>> 0 : (this.ext[w] & ~b) >>> 0;
  }
};
// ── A serial line into a pin (v155): the terminal's keystrokes as a real async waveform - 8N1, LSB first, idle high -
// so the boot ROM's autobaud (it times the edges of "> ") and any smart pin or bit-banged receiver see it as a P2 board's
// RX pin would. The line is a 'line' source on the pin (0 V / 3.3 V); each byte is placed after the last one's stop bit,
// or now. The bit period is in clocks at the clock rate when the bytes are sent.
P2.prototype.lineSend = function (pin, bytes, baud) {
  pin &= 63;
  let s = this.sources && this.sources[pin];
  if (!s || s.kind !== 'line') {
    this.setSource(pin, { kind: 'line' }); s = this.sources[pin];
    const sp = this.smart[pin];                       // (an async RX pin already set up takes the line through pin.sv from now on)
    // (v250-pre2) A RECEIVER THAT WAS ALREADY RUNNING WHEN THE LINE IS MADE: THE KNOWN FAULT OF v201, CURED. The port
    // was seeded with the cog's mode and X and went on from there - but pin.sv's async receiver does not work from X:
    // the WXPIN COMMAND loads its working registers (sq: the bits and the state; X's low word: the half bit period),
    // so a port that never saw the command clocked every byte at the fastest rate ("l" at 230,400 baud arrived as $80,
    // $B0; RossH's Catalyst, booted from the card, echoed garbage - the forum #523). The port is now BEGUN AS THE
    // PROGRAM BEGAN IT: DIR low, WRPIN mode, WXPIN X, WYPIN Y, DIR high, a few clocks of the idle line - ending at this
    // clock, waiting for a start bit, which is the state a receiver on an idle line is in however long it has run.
    if (((sp.mode >>> 1) & 31) === 0x1F && !sp.rb) {
      const w = this.rbNew(pin, this.now), q = PinRtl.st(), I = { k: 0, d: 0, dir: 0, out: 0, pi: 0x7F, rnd: 0, filt: 0, odd: pin & 1 };
      const go = (k, d, dir) => { I.k = k; I.d = d >>> 0; I.dir = dir; PinRtl.step(q, I); };
      q.t = w.s.t - 16;
      go(0, 0, 0); go(0, 0, 0); go(1, sp.mode & ~1, 0); go(2, sp.x, 0); go(3, sp.y, 0); go(0, 0, 0);
      while (q.t < w.s.t) go(0, 0, 1);
      w.s = q; w.lastIn = q.pin_in; w.lastR = q.r; sp.rb = w;
    }
  }
  const T = this.freq / (baud || 115200), E = s.edges;
  let t = Math.max(Math.floor(this.now) + 1, s.free || 0), lv = s.lv0 ^ (E.length & 1);
  for (const b of bytes) {
    const bits = [0]; for (let i = 0; i < 8; i++) bits.push((b >> i) & 1); bits.push(1);
    bits.forEach((x, i) => { if (x !== lv) { E.push(Math.round(t + i * T)); lv = x; } });
    t = Math.round(t + 10 * T);
  }
  s.free = t;
  return t;
};
// (v197: lineSend stood INSIDE coldBoot, so a run that never booted had none - the Terminal typed into a program
// started with Run threw "lineSend is not a function" until a Boot had been done in that worker)
// power-up: what cog.sv's cold boot leaves - the 16 KB ROM in $FC000..$FFFFF, then COGINIT #0,$FC000 (the warm boot:
// SETQ #$1F7 / RDLONG 0,PTRB / JMP #0, PTRB = $FC000): the booter runs from the ROM's first $1F8 longs, at RCFAST,
// senses the boot resistors on P59..P61 and boots from serial, the flash or the SD card. P63 (RX) idles high
P2.prototype.coldBoot = function () {
  this.load(new Uint8Array(0));
  const c0 = this.cogs[0]; c0.ctAt = [0, 0, 0, 0]; c0.bootSe = false;
  this.startCog(0, false, 0xFC000, 0, 0xFC000);
  this.setInput(63, 1);
};

if (typeof module !== 'undefined') module.exports = P2;
})(typeof window !== 'undefined' ? window : globalThis);

