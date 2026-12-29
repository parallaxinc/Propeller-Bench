// Shared helpers for the audits (v96, Chip's item 0): node tests/audit/a1.js [program ...], a5.js, a6.js [program ...], a7.js
//   a1  the engine is the same however the run is sliced and whatever is watched
//   a5  the pin log and the pin rows of waveform smart pins against each pin's level clock by clock
//   a6  the windows' views through the worker, by history (opened late, run / paused, Back, two spans ...)
//   a7  the Scope's capture against the pins' levels clock by clock
// SPIN2_ROOT=<another copy of the project> runs them on that copy (an older release, to compare)
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = process.env.SPIN2_ROOT || path.join(__dirname, '..', '..');
const { compile, compileFiles, P2Sim } = require(path.join(ROOT, 'tests/simrun.js'));
const BD = path.join(ROOT, 'tests/bench');

const SMART = `CON _clkfreq = 200_000_000
DAT org
        wrpin   ##P_NCO_FREQ | P_OE, #0
        wxpin   #3, #0
        wypin   ##$0400_0000, #0
        dirh    #0
        wrpin   ##P_COUNT_HIGHS | P_MINUS2_A, #2
        wxpin   #100, #2
        dirh    #2
        wrpin   ##P_PWM_SAWTOOTH | P_OE, #4
        wxpin   ##(50 << 16) | 3, #4
        wypin   #20, #4
        dirh    #4
        wrpin   ##P_ASYNC_TX | P_OE, #6
        wxpin   ##(10 << 16) | 7, #6
        dirh    #6
        wrpin   ##P_HIGH_TICKS | P_PLUS1_A, #3
        dirh    #3
        wrpin   ##P_PULSE | P_OE, #8
        wxpin   ##(3 << 16) | 7, #8
        dirh    #8
        wrpin   ##P_REG_UP_DOWN | P_MINUS2_A | P_PLUS2_B, #10
        dirh    #10
        dirh    #5
.l      testp   #6 wc
 if_c   wypin   ch, #6
 if_c   add     ch, #1
        wypin   #5, #8
        outnot  #5
        rdpin   v, #2
        add     n, #1
        test    n, #7 wz
 if_z   wypin   n, #4
        waitx   #97
        jmp     #.l
ch      long    $41
v       long    0
n       long    0
`;
const XFR = 'CON _clkfreq = 200_000_000\nDAT org\n wrpin ##P_DAC_75R_2V | P_TT_01, #16 addpins 3\n dirh #16 addpins 3\n dirh #8 addpins 7\n mov pa, ##$1000\n mov pb, #0\n.f wrlong pb, pa\n add pb, ##$0403_0201\n add pa, #4\n cmp pa, ##$1100 wc\n if_c jmp #.f\n.l rdfast #0, ##$1000\n setxfrq ##$2000_0000\n xinit ##$A091_0000 | 40, #0\n xcont ##$AF91_0000 | 30, #0\n xzero ##$6F91_0000 | 16, ##$8421_C3A5\n waitxfi\n waitx #200\n jmp #.l\n';
const CSC = m => `CON _clkfreq = 200_000_000\nDAT org\n wrpin ##P_DAC_75R_2V | P_TT_01, #16 addpins 3\n dirh #16 addpins 3\n setcy ##$26_4B_0F_3C\n setci ##$2E_EB_E7_28\n setcq ##$10_D7_18_80\n setcfrq ##76_870_144\n setcmod #%${m}\n setxfrq ##$0800_0000\n` +
  `.l xcont ##X_IMM_1X32_4DAC8 | X_DACS_3_2_1_0 | 8, ##$FF00_0000\n xcont ##X_IMM_1X32_4DAC8 | X_DACS_3_2_1_0 | 8, ##$00FF_0000\n xcont ##X_IMM_1X32_4DAC8 | X_DACS_3_2_1_0 | 8, ##$4040_FF00\n xcont ##X_IMM_1X32_4DAC8 | X_DACS_3_2_1_0 | 4, ##$0000_0002\n xcont ##X_IMM_1X32_4DAC8 | X_DACS_3_2_1_0 | 4, ##$0000_0001\n jmp #.l\n`;
const RGB8 = `CON _clkfreq = 200_000_000\nDAT org\n wrpin ##P_DAC_75R_2V | P_TT_01, #16 addpins 3\n dirh #16 addpins 3\n setcmod #%01_0_000_0\n setcy ##$80_00_00_00\n setci ##$00_80_00_00\n setcq ##$00_00_80_00\n rdfast #1, #0\n setxfrq ##$0800_0000\n xinit ##X_RFBYTE_RGB8 | X_DACS_3_2_1_0 | 64, #0\n.l xcont ##X_RFBYTE_RGB8 | X_DACS_3_2_1_0 | 64, #0\n jmp #.l\n`;

async function file(top, files = [], debug = false) {
  const F = {}; for (const f of [top, ...files]) F[path.basename(f)] = f.endsWith('.bmp') ? new Uint8Array(fs.readFileSync(f)) : fs.readFileSync(f, 'latin1').replace(/\r/g, '').replace(/\bfield\b/g, 'field_');
  return compileFiles(F, path.basename(top), { debug });
}
const PROGS = {
  smart: () => compile(SMART),
  xfr: () => compile(XFR),
  csc: () => compile(CSC('11_1_000_0')),
  rgb8: () => compile(RGB8),
  smiley: () => file(path.join(BD, 'Smiley_NTSC.spin2')),
  ntsc: () => file(path.join(BD, 'NTSC_PAL_Demo.spin2'), [path.join(BD, 'NTSC_PAL.spin2'), path.join(BD, 'mario720x480.bmp')]),
  vga: () => file(path.join(BD, 'vga_text_demo.spin2'), [path.join(BD, 'HDTV_1920x1080_text_135x160.spin2')]),
  hdmi: () => file(path.join(BD, 'HDMI_Spiral_Demo_800x480.spin2')),
  modes: () => file(path.join(ROOT, 'bench/streamer-modes.spin2')),
  spin: () => file(path.join(BD, 'spin-loop.spin2')),
  audit: () => file(path.join(ROOT, 'tests/sim/audit.spin2')),
};
const sha = () => { const h = crypto.createHash('sha1'); return { add(o) { h.update(typeof o === 'string' ? o : JSON.stringify(o)); }, buf(b) { h.update(Buffer.from(b.buffer, b.byteOffset, b.byteLength)); }, hex: () => h.digest('hex').slice(0, 12) }; };
// the simulator's own state at its clock: hub, cogs, smart pins (not the logs)
function stateHash(p) {
  const h = sha(); h.buf(p.hub);
  for (const c of p.cogs) { const r = c.reg || c.regs; if (r) h.buf(r); if (c.lut) h.buf(c.lut); h.add([c.pc, c.t, !!c.running, c.q, c.cmod, c.xfrq]); }
  h.add(p.smart.map(s => [s.mode >>> 0, s.x >>> 0, s.y >>> 0, s.z >>> 0]));
  h.add([p.now, p.instructions, Array.from(p.pinsOut), Array.from(p.pinsDir), p.inPort(0), p.inPort(1)]);
  return h.hex();
}
// the worker in this realm
let msgs = [];
function worker() {
  if (!globalThis.__wk) {
    Object.assign(globalThis, { P2Sim, P2_OPCODES: require(path.join(ROOT, 'src/p2ops.js')), self: globalThis, importScripts() {} });
    globalThis.postMessage = m => msgs.push(m);
    require('vm').runInThisContext(fs.readFileSync(path.join(ROOT, 'src/p2sim-worker.js'), 'utf8'), { filename: 'p2sim-worker.js' });
    globalThis.__wk = true;
  }
  const X = s => require('vm').runInThisContext(s);
  const send = d => globalThis.onmessage({ data: d });
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const take = () => { const m = msgs; msgs = []; return m; };
  // wait until the smart pin replays are done (a long catch-up comes in pieces)
  const settle = async () => { for (let i = 0; i < 400; i++) { await wait(5); const ps = msgs.filter(m => m.type === 'pinState'); if (!X('pinWatch.length') || (ps.length && ps[ps.length - 1].done && !X('pinTimer'))) break; } };
  const last = (type, f) => { for (let i = msgs.length - 1; i >= 0; i--) if (msgs[i].type === type && (!f || f(msgs[i]))) return msgs[i]; return null; };
  return { X, send, wait, take, settle, last, msgs: () => msgs, now: () => X('Math.floor(p2.now)') };
}
// the paths where two JSON-able values differ (first few)
function diff(a, b, pre = '', out = [], max = 12) {
  if (out.length >= max) return out;
  if (a === b || (a !== a && b !== b)) return out;
  const ta = Object.prototype.toString.call(a), tb = Object.prototype.toString.call(b);
  if (ta !== tb || a === null || b === null || typeof a !== 'object') { out.push(`${pre}: ${JSON.stringify(a)} | ${JSON.stringify(b)}`.slice(0, 200)); return out; }
  if (ArrayBuffer.isView(a) || Array.isArray(a)) {
    if (a.length !== b.length) { out.push(`${pre}.length: ${a.length} | ${b.length}`); return out; }
    let n = 0, first = -1; for (let i = 0; i < a.length; i++) { if (typeof a[i] === 'object' && a[i] !== null) { diff(a[i], b[i], `${pre}[${i}]`, out, max); continue; } if (!(a[i] === b[i] || (a[i] !== a[i] && b[i] !== b[i]))) { n++; if (first < 0) first = i; } }
    if (n) out.push(`${pre}: ${n} of ${a.length} differ, first [${first}] ${a[first]} | ${b[first]}`);
    return out;
  }
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diff(a[k], b[k], pre ? pre + '.' + k : k, out, max);
  return out;
}
module.exports = { ROOT, compile, compileFiles, P2Sim, PROGS, sha, stateHash, worker, diff, SMART, XFR, CSC, RGB8 };
