// The Virtual P1 where the chip is not its published Verilog (v179, p.silicon; VIRTUAL-P1-FIXES.md - measured on a
// P8X32A at 80 MHz, 23 Nov 2026): the counters' PLL above 80 MHz (the video generator's frames), the CLK register's
// 75 us stall, Z after a hub write. Each is checked both ways: the chip's (the app), and the RTL's with the switch off.
// Called from run.js; also alone: node tests/p1-silicon-checks.js   (no browser)
const fs = require('fs'), path = require('path'), vm = require('vm');
const { P1 } = require('../src/p1sim.js');
const OpenSpin = require('../vendor/openspin.browser.js');
const HEAD = 'CON\n  _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\n';
// Z after WRLONG / WRBYTE / WRWORD with WZ: the six cases of the note's table, a 1 or 0 for each at $7000 + 4 n
const WRZ = HEAD + `PUB main
  cognew(@entry, 0)
  repeat
DAT
              org     0
entry
              wrlong  old0, adr
              wrlong  val0, adr0       wz
              call    #rec
              wrlong  old1, adr
              wrlong  val1, adr0       wz
              call    #rec
              wrlong  old2, adr
              wrbyte  val2, adr0       wz
              call    #rec
              wrlong  old3, adr
              wrbyte  val3, adr0       wz
              call    #rec
              wrlong  old4, adr
              wrword  val4, adr0       wz
              call    #rec
              wrlong  old5, adr
              wrbyte  val5, adr1       wz
              call    #rec
done          jmp     #done
rec           mov     r, #0
              muxz    r, #1
              wrlong  r, resp
              add     resp, #4
rec_ret       ret
old0          long    $AABBCCDD
val0          long    0
old1          long    0
val1          long    5
old2          long    $AABBCCDD
val2          long    $FFFFFF00
old3          long    0
val3          long    1
old4          long    $AABBCCDD
val4          long    $00010000
old5          long    $0000CC00
val5          long    0
adr           long    $6000
adr0          long    $6000
adr1          long    $6001
resp          long    $7000
r             res     1
`;
// The video generator on PLLA at tap /1, 64 PLL cycles a frame: the clocks 100 WAITVIDs take, for each FRQA, at $7000 + 4 n
const PLL = HEAD + `PUB main
  cognew(@entry, 0)
  repeat
DAT
              org     0
entry         movi    ctra, #%00001_111       ' PLL internal, tap /1
              mov     vscl, vs
              movi    vcfg, #%0_01_1_00_000   ' VGA mode on
loop          mov     frqa, frqs
              mov     k, #8                   ' (a few frames at the new rate first)
:settle       waitvid zero, zero
              djnz    k, #:settle
              mov     t, cnt
              mov     k, #100
:frames       waitvid zero, zero
              djnz    k, #:frames
              mov     u, cnt
              sub     u, t
              wrlong  u, resp
              add     resp, #4
              add     loop, #1
              djnz    n, #loop
done          jmp     #done
frqs          long    $0CCC_CCCD, $1333_3333, $1999_999A, $2000_0000, $3333_3333     ' 64, 96, 128, 160, 256 MHz at 80 MHz
vs            long    1 << 12 + 64
zero          long    0
resp          long    $7000
n             long    5
k             res     1
t             res     1
u             res     1
`;
// 200 bytes (0, 1, 2 ...) at 115200 baud on P30 from a PASM cog, timed by WAITCNT; 5 ms in, the Spin cog writes the CLK register
// with the mode it already has
const CLK = HEAD + `PUB main
  cognew(@tx, 0)
  waitcnt(clkfreq / 200 + cnt)
  clkset(clkmode, clkfreq)
  repeat
DAT
              org     0
tx            or      outa, txm
              or      dira, txm
              mov     t, cnt
              add     t, bit
              waitcnt t, bit
bytes         mov     v, c
              add     c, #1
              or      v, stops               ' (four stop bits: a terminal finds the next byte again)
              shl     v, #1
              mov     k, #13
:bit          shr     v, #1           wc
              muxc    outa, txm
              waitcnt t, bit
              djnz    k, #:bit
              djnz    n, #bytes
done          jmp     #done
txm           long    1 << 30
bit           long    80_000_000 / 115_200
n             long    200
c             long    0
stops         long    $F00
t             res     1
v             res     1
k             res     1
`;
const compile = (name, src) => { const r = OpenSpin.compile({ [name]: Buffer.from(src) }, name, {}); if (!r.binary) throw new Error(name + ': ' + JSON.stringify(r).slice(0, 600)); return new Uint8Array(r.binary); };
// hub RAM as the booter leaves it after a serial load (the worker's ramImage: the stack marks below DBASE)
const ramImage = img => { const im = new Uint8Array(32768); im.set(img.subarray(0, 32768)); const d = im[10] | im[11] << 8; for (const a of [d - 4, d - 8]) { im[a] = 0xFF; im[a + 1] = 0xFF; im[a + 2] = 0xF9; im[a + 3] = 0xFF; } return im; };
module.exports = async function (ctx, DIST, check) {
  const rom = new Uint8Array(fs.readFileSync(path.join(__dirname, 'p1rtl', 'p1rom.bin')));
  const run = (img, silicon, clocks, ref) => { const p = new P1(); p.silicon = silicon; p.setRom(rom); const im = ramImage(img); p.setEeprom(im); p.launch(im); if (ref) p.runRef(clocks); else p.run(clocks); return p; };
  const longs = (p, n) => Array.from({ length: n }, (_, i) => (p.ram[0x7000 + i * 4] | p.ram[0x7001 + i * 4] << 8 | p.ram[0x7002 + i * 4] << 16 | p.ram[0x7003 + i * 4] << 24) >>> 0);
  // 3. Z after a hub write
  const wz = compile('wrz.spin', WRZ);
  const zc = longs(run(wz, true, 400000), 6), zr = longs(run(wz, false, 400000), 6), zf = longs(run(wz, true, 400000, true), 6);
  check('Virtual P1 = the chip: Z after WRLONG / WRBYTE / WRWORD with WZ is set when what was just written is zero (the six measured cases: 1 0 1 0 1 1) - the FPGA\'s RAM gives the old contents (0 1 0 1 0 0), still so with the switch off; the reference edge agrees',
    zc.join(' ') === '1 0 1 0 1 1' && zr.join(' ') === '0 1 0 1 0 0' && zf.join(' ') === zc.join(' '), { chip: zc, rtl: zr, ref: zf });
  // 1. the counters' PLL: 64 cycles a frame at 64 / 96 / 128 / 160 MHz and 256 asked (the ceiling, 227 MHz), in clocks a frame
  const pl = compile('pll.spin', PLL);
  const per = p => longs(p, 5).map(x => x / 100);
  const fc = per(run(pl, true, 1200000)), fr = per(run(pl, false, 1200000)), ff = per(run(pl, true, 1200000, true));
  const want = [80, 64 / 96 * 80, 40, 32, 64 / 227 * 80];
  check('Virtual P1 = the chip: the video generator on a counter PLL above 80 MHz runs at the frequency asked - 64-cycle frames take 80, 53.3, 40 and 32 clocks at 64, 96, 128 and 160 MHz, and 22.6 at the 227 MHz ceiling (256 asked); the RTL\'s accumulator aliases (96 MHz as 64, 128 as 32, and no clock at all at 160: WAITVID never returns), still so with the switch off',
    fc.every((x, i) => Math.abs(x - want[i]) < 0.35) && fr[0] === 80 && fr[1] === 80 && fr[2] === 160 && fr[3] === 0 && ff.join() === fc.join(), { chip: fc, want, rtl: fr, ref: ff });
  // 4. (v219) the PLL's lock: switched on at 128 MHz with 64-cycle frames going round (tests/p1/p1pll.spin notes CNT at each
  // WAITVID), the chip's record was 101 69 57 51 46 43 38 36 35 37 38 42 43 44 42 40 38 37 38 39 41 42 42 41 40 39 clocks a frame
  // (VIRTUAL-P1-FIXES.md item 4): it slews up, overshoots to 35 and rings about 40. The loop in p1sim.js is fitted to that.
  { const img = compile('p1pll.spin', fs.readFileSync(path.join(__dirname, 'p1', 'p1pll.spin'), 'utf8'));
    const frames = (silicon, ref) => { const p = run(img, silicon, 600000, ref), g = p.cogs[1], st = [...g.ram.slice(0, 60)].findIndex((x, i) => (x >>> 26) === 0x28 && (x & 0x1FF) === 0x1F1 && i > 10), buf = (g.ram[st] >>> 9 & 0x1FF) - 120, T = [...g.ram.slice(buf, buf + 120)];
      const d = (a, b) => T.slice(a + 1, b).map((x, i) => (x - T[a + i]) >>> 0); return { on: d(0, 48), down: d(48, 72), up: d(72, 96), one: d(96, 120), lk: g.a.lk, whole: Number.isInteger(g.a.pll) }; };
    const c = frames(true), f = frames(true, true), REC = [101, 69, 57, 51, 46, 43, 38, 36, 35, 37, 38, 42, 43, 44, 42, 40, 38, 37, 38, 39, 41, 42, 42, 41, 40, 39];
    // where the record's frames fall against the simulator's is not known to a frame: the best of three places, 20 frames, in clocks a frame
    const rms = Math.min(...[0, 1, 2].map(k => Math.sqrt(c.on.slice(0, 20).reduce((a, v, i) => a + (v - REC[i + k]) ** 2, 0) / 20)));
    const lo = Math.min(...c.on.slice(0, 12)), hi2 = Math.max(...c.on.slice(c.on.indexOf(lo), c.on.indexOf(lo) + 8)), tail = c.on.slice(-10);
    check('Virtual P1 = the chip: the counter PLL takes its time to lock (v219) - switched on at 128 MHz, the 64-cycle frames come down from over 60 clocks, overshoot to 35 .. 37, swing back to 43 .. 45 and ring in to 40 (the last ten 38 .. 42), within 3 clocks a frame of the chip\'s record over the first twenty; an octave down settles about 80, 1 % up stays within 3 of 40; then the PLL is in lock, its phase whole numbers again; the reference edge gives the same frames',
      c.on[0] > 60 && lo >= 35 && lo <= 37 && hi2 >= 43 && hi2 <= 45 && tail.every(x => x >= 38 && x <= 42) && rms < 3 && c.down.slice(-6).every(x => x >= 70 && x <= 92) && c.one.every(x => x >= 37 && x <= 43) && c.lk === 1 && c.whole
      && JSON.stringify(f.on) === JSON.stringify(c.on) && JSON.stringify(f.down) === JSON.stringify(c.down), { on: c.on.join(' '), rms: +rms.toFixed(2), down: c.down.join(' '), up: c.up.join(' '), one: c.one.join(' '), lk: c.lk, whole: c.whole, ref: f.on.join(' ') }); }
  // the fast edge = the reference edge with the switch on too (video and counters)
  const { lockstep } = require('./p1rtl/lockstep.js');
  const ee = n => new Uint8Array(OpenSpin.compile({ [n + '.spin']: fs.readFileSync(path.join(__dirname, 'p1rtl', 'progs', n + '.spin')) }, n + '.spin', { eeprom: true }).binary);
  const ls = ['video', 'counters', 'hub'].map(n => lockstep(rom, ee(n), 60000, { every: 7, silicon: true }));
  const lp = lockstep(rom, ramImage(pl), 300000, { every: 7, silicon: true });
  check('Virtual P1 = the chip: the fast edge = the reference edge with the switch on (video, counters, hub: 60,000 clocks each; the PLL program above: 300,000)', ls.every(r => !r) && !lp, ls.find(r => r) || lp);
  // 2. the CLK register's stall, through the worker (its seconds, its terminal)
  const cl = compile('clk.spin', CLK);
  const worker = silicon => {
    const msgs = [], w = { console, self: {}, postMessage(m) { msgs.push(m); }, importScripts() {}, setTimeout, clearTimeout, performance, atob, P1Sim: require('../src/p1sim.js'), P1Circuit: require('../src/p1circuit.js') };
    w.globalThis = w; vm.createContext(w);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src', 'p1rom.js'), 'utf8') + '\n' + fs.readFileSync(path.join(__dirname, '..', 'src', 'p1sim-worker.js'), 'utf8'), w);
    const send = d => w.onmessage({ data: d });
    send({ type: 'load', run: 1, image: cl.buffer.slice(0), mode: 'launch', paused: true, baud: 115200, silicon });
    for (let i = 0; i < 12; i++) send({ type: 'clock', n: 200000 });
    const st = msgs.filter(m => m.type === 'state'), last = st[st.length - 1]; send({ type: 'stop' });
    const bytes = st.flatMap(m => (m.serial || []).filter(x => x[0] === 30).map(x => x[1]));
    const lost = []; for (let i = 0; i < 200; i++) if (!bytes.includes(i)) lost.push(i);      // (the values that never arrived whole)
    return { n: bytes.length, lost, clean: bytes.length === 200 && bytes.every((b, i) => b === i), seconds: last.seconds };
  };
  const a = worker(true), b = worker(false);
  const stalls = Math.round((a.seconds - b.seconds) / 75e-6);
  check('Virtual P1 = the chip: a write to the CLK register stops the clock for 75 us, also with the mode it already has - a cog sending bytes at 115200 baud loses 1 to 3 of them there (5 ms in, near the 45th) and the run is 75 us longer; with the switch off the line is clean',
    !a.clean && a.lost.length >= 1 && a.lost.length <= 3 && a.lost.every(i => i >= 42 && i <= 48) && b.clean && stalls === 1 && Math.abs((a.seconds - b.seconds) - 75e-6) < 1e-9, { chip: a, rtl: b, stalls });
};
if (require.main === module) (async () => {
  let pass = 0, fail = 0;
  const check = (name, ok, info) => { console.log(`  ${ok ? '✓' : '✗'} ${name}`); if (!ok) { fail++; if (info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 900)); } else pass++; };
  try { await module.exports(null, null, check); } catch (err) { console.log(err); fail++; }
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
