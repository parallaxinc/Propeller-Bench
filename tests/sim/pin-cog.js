// What a cog sees of a smart pin (IN in an INA sample, RDPIN's value) against the pin.sv port's own registers at the
// same clocks (P2Sim.PinRtl, the Smart pin window's replay), for the modes modelled in v102:
//   dac   the smart DAC modes (%00001 .. %00011 on a DAC pad): IN at each sample period's end, RDPIN = A's highs in it
//   rx    async receive (%11111) from another pin's waveform (an async-transmit smart pin): IN, RDPIN, and the bytes
// usage: node tests/sim/pin-cog.js [sweep]     (sweep: the DAC modes' constants P2Sim.DD_IN / DD_ACK / DD_RD / DD_A)
// tests/run.js calls check().
const { compile, P2Sim } = require('../simrun.js');
const DAC = (mode, X, wy) => `
CON _clkfreq = 200_000_000
DAT org
        wrpin   ##P_NCO_DUTY | P_OE, #10                ' A's source: a bit stream, 5 / 16 high
        wxpin   #1, #10
        wypin   ##$5000_0000, #10
        dirh    #10
        waitx   #50
        wrpin   ##P_DAC_990R_3V | ${mode} | P_OE | P_PLUS2_A, #8
        wxpin   #${X}, #8
        wypin   ##$4000, #8
        dirh    #8
        mov     ptr, ##$4000
        mov     ptr2, ##$8000
        mov     n, #300
loop    getct   tt
        mov     v, ina
        wrlong  tt, ptr2
        add     ptr2, #4
        wrlong  v, ptr2
        add     ptr2, #4
        ${wy ? 'test    n, #1 wz' : 'modz    _clr wz'}
 if_nz  wypin   n, #8
        rdpin   v, #8
        wrlong  v, ptr
        add     ptr, #4
        waitx   n
        djnz    n, #loop
        wrlong  ##$DEADBEEF, ##$3FFC
        jmp     #$
ptr     long    0
ptr2    long    0
tt      long    0
n       long    0
v       long    0
`;
const RX = (baud, bits) => `
CON _clkfreq = 200_000_000
DAT org
        wrpin   ##P_ASYNC_TX | P_OE, #7
        wxpin   ##${baud} | ${bits - 1}, #7
        dirh    #7
        wrpin   ##P_ASYNC_RX | P_MINUS1_A, #8
        wxpin   ##${baud} | ${bits - 1}, #8
        dirh    #8
        waitx   #100
        wypin   ch, #7
        mov     ptr, ##$4000
        mov     ptr2, ##$8000
        mov     n, #300
loop    getct   tt
        mov     v, ina
        wrlong  tt, ptr2
        add     ptr2, #4
        wrlong  v, ptr2
        add     ptr2, #4
        testp   #7 wc
 if_c   add     ch, #$13
 if_c   wypin   ch, #7
        testp   #8 wc
 if_c   rdpin   v, #8
 if_nc  rqpin   v, #8
        wrc     f
        wrlong  v, ptr
        add     ptr, #4
        wrlong  f, ptr
        add     ptr, #4
        waitx   n
        djnz    n, #loop
        wrlong  ##$DEADBEEF, ##$3FFC
        jmp     #$
ch      long    $41
ptr     long    0
ptr2    long    0
tt      long    0
n       long    0
v       long    0
f       long    0
`;
// the bytes alone: a tight loop that takes every word as it arrives
const RXB = baud => `
CON _clkfreq = 200_000_000
DAT org
        wrpin   ##P_ASYNC_TX | P_OE, #7
        wxpin   ##${baud} | 7, #7
        dirh    #7
        wrpin   ##P_ASYNC_RX | P_MINUS1_A, #8
        wxpin   ##${baud} | 7, #8
        dirh    #8
        waitx   #100
        wypin   ch, #7
        mov     ptr, ##$4000
loop    testp   #7 wc
 if_c   add     ch, #$13
 if_c   wypin   ch, #7
        testp   #8 wc
 if_nc  jmp     #loop
        rdpin   v, #8
        shr     v, #24
        wrbyte  v, ptr
        add     ptr, #1
        jmp     #loop
ch      long    $41
ptr     long    0
v       long    0
`;
const END = 700000;
const hubOf = p => a => (p.hub[a] | (p.hub[a + 1] << 8) | (p.hub[a + 2] << 16) | (p.hub[a + 3] << 24)) >>> 0;
function runTo(img, watch) {
  const p = new P2Sim(); p.load(img); const R = new Uint32Array(END), N = new Uint8Array(END), hubL = hubOf(p);
  if (watch) { p.rtlWatch(8); p.rtl.onStep = s => { if (s.t < END) { R[s.t] = s.r; N[s.t] = s.pin_in; } }; }
  while (p.now < END - 10000 && hubL(0x3FFC) !== 0xDEADBEEF) p.run(p.now + 2000);
  if (watch) p.rtlRun(Math.floor(p.now));
  return { p, R, N, hubL };
}
const DAC_CASES = [['P_DAC_DITHER_PWM', 5, 0], ['P_DAC_DITHER_PWM', 13, 0], ['P_DAC_DITHER_PWM', 37, 1], ['P_DAC_DITHER_RND', 100, 0], ['P_DAC_NOISE', 64, 1], ['P_DAC_DITHER_PWM', 9, 1]];
const RX_CASES = [['(40 << 16)', 8], ['(17 << 16)', 8], ['((33 << 16) | (21 << 10))', 8], ['(64 << 16)', 12]];
const RXB_CASES = ['(40 << 16)', '((33 << 16) | (21 << 10))', '((7 << 16) | (40 << 10))', '(100 << 16)'];
// the replay's registers, from a run with the pin watched; the cog's samples, from a run with nothing watched
async function dacScore(truth) {
  let inOk = 0, rdOk = 0, n = 0;
  for (let ci = 0; ci < DAC_CASES.length; ci++) {
    const img = (await compile(DAC(...DAC_CASES[ci]))).binary; if (!truth[ci]) truth[ci] = runTo(img, true);
    const { p, hubL } = runTo(img, false), { R, N } = truth[ci], C = p.pinCmd[8], rds = [];
    for (let i = 0; i < C.length; i += 3) if (C[i + 1] === 1 && C[i + 2] === 1) rds.push(C[i]);
    // (v109: the cog sees these modes' IN 3 clocks later than the first fit had it - bench84 on silicon - so its
    // INA sample at clock t is the port's pin_in at t - 1, not t + 2 as for the other modes)
    // (v113: the program's GETCT is the simulator's clock + CT_OFF)
    for (let k = 0; k < 300; k++) { n++; if (N[hubL(0x8000 + k * 8) - P2Sim.CT_OFF - 1] === ((hubL(0x8000 + k * 8 + 4) >>> 8) & 1)) inOk++; if (R[rds[k] - P2Sim.RTL_RD] === hubL(0x4000 + k * 4)) rdOk++; }
  }
  return { inOk, rdOk, n };
}
async function check() {
  const dac = await dacScore([]);
  const rx = { inOk: 0, n: 0, rdOk: 0, reads: 0 };
  for (const [baud, bits] of RX_CASES) {
    const img = (await compile(RX(baud, bits))).binary, T = runTo(img, true), { p, hubL } = runTo(img, false), C = p.pinCmd[8], rds = [];
    for (let i = 0; i < C.length; i += 3) if (C[i + 1] === 1 && C[i + 2] === 1) rds.push(C[i]);
    let ri = 0;
    for (let k = 0; k < 300; k++) { rx.n++; if (T.N[hubL(0x8000 + k * 8) - P2Sim.CT_OFF + 2] === ((hubL(0x8000 + k * 8 + 4) >>> 8) & 1)) rx.inOk++;
      if (hubL(0x4004 + k * 8)) { rx.reads++; if (T.R[rds[ri] - P2Sim.RTL_RD] === hubL(0x4000 + k * 8)) rx.rdOk++; ri++; } }
  }
  const bytes = [];
  for (const baud of RXB_CASES) {
    const p = new P2Sim(); p.load((await compile(RXB(baud))).binary); p.run(203000);
    const sent = [], sp = p.smart[7]; while (p.now < 250000) { p.run(p.now + 50); for (const f of sp.frames || []) if (!sent.includes(f)) sent.push(f); }
    let n = 0, ok = 0; for (let a = 0x4000; p.hub[a] && n < 36; a++, n++) if (p.hub[a] === (sent[n].v & 255)) ok++;
    bytes.push({ baud, sent: sent.length, got: n, ok });
  }
  return { dac, rx, bytes };
}
module.exports = { check };
if (require.main === module) (async () => {
  if (process.argv[2] !== 'sweep') { console.log(JSON.stringify(await check(), null, 1)); return; }
  const truth = [], out = [];
  for (const IN of [-8, -7, -6, -5]) for (const ACK of [0, 1, 2]) for (const RD of [-1, 0, 1]) for (const A of [0, 1, 2]) { Object.assign(P2Sim, { DD_IN: IN, DD_ACK: ACK, DD_RD: RD, DD_A: A }); out.push({ IN, ACK, RD, A, ...(await dacScore(truth)) }); }
  out.sort((x, y) => (y.inOk + y.rdOk) - (x.inOk + x.rdOk)); for (const o of out.slice(0, 8)) console.log(JSON.stringify(o));
})().catch(e => { console.error(e); process.exit(1); });
