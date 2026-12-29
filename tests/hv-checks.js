// v190: (1) HIGH VOLTAGES - a breadboard's generator is bench equipment to +-400 V (it was held to the pins' -0.3 ..
// 3.6 V), so AC line circuits can be tried; a pin is still held by its protection diodes. And the P2's breadboard
// generator works at all (its start time was missing: its output was NaN). (2) STEP 3 OF THE PLAN, the first part:
// a node behind a part on a fast P2 pin is shown as it swings (not the average the solver steps with); a P1 pin
// driven from a counter's PLL shows its real frequency above the clock's rate.
// Called from run.js; also alone: node tests/hv-checks.js
const fs = require('fs'), path = require('path');
module.exports = async function hvChecks(ctx, DIST, check) {
  const root = path.join(__dirname, '..');
  const { compile } = require('./simrun.js'), P2 = require('../src/p2sim.js');
  if (!globalThis.BBParts) globalThis.BBParts = require('../src/bbparts.js');
  const m = require('../src/p1circuit.js'), P1C = m.P1Circuit || m, { P1 } = require('../src/p1sim.js'), OpenSpin = require('../vendor/openspin.browser.js');
  const idle = new Uint8Array((await compile('CON _clkfreq = 20_000_000\nDAT org\n    fltl #0\nl   jmp #l\n')).binary);
  const span = (p, secs, names) => { const mn = {}, mx = {}; for (let i = 0; i < secs * 1000; i++) { p.run(p.now + p.freq * 0.001); const v = p.circView().nodes; for (const k of names) { mn[k] = Math.min(mn[k] ?? 1e9, v[k]); mx[k] = Math.max(mx[k] ?? -1e9, v[k]); } } return { mn, mx }; };
  // ── a generator works, and at any voltage ──
  { const p = new P2(); p.load(idle); const errs = p.setCircuit('gen sig GND sine 1.65 1 130 r=1\nr sig a 1k\nr a GND 1k'); const s = span(p, 0.1, ['sig', 'a']);
    check('P2 breadboard generator: a 1 V sine around 1.65 V at 130 Hz swings its node 0.65 .. 2.65 V, a divider behind it half of that (its output was NaN before v190: it had no start time)',
      !errs.length && Math.abs(s.mn.sig - 0.65) < 0.03 && Math.abs(s.mx.sig - 2.65) < 0.03 && Math.abs(s.mx.a - 1.325) < 0.03 && Math.abs(s.mn.a - 0.325) < 0.03, s); }
  { const p = new P2(); p.load(idle);
    const errs = p.setCircuit('gen line GND sine 0 170 60 r=0.1\nd line bus 1n4001\nc bus GND 10u\nr bus GND 100k\nr bus div 990k\nr div GND 10k\nr line P0 1M\nr line a 47k\nled a GND red');
    const s = span(p, 0.04, ['line', 'bus', 'div', 'P0', 'a']), led = p.circView().parts.find(x => x.kind === 'led');
    check('High voltage, P2: the 120 V line (a sine of 170 V peaks at 60 Hz) swings +-170 V; a diode and 10 uF hold the bus at 169 V; a 100:1 divider shows 1.69 V; a pin on the line through 1 M is held to -0.4 .. 3.7 V by its protection diodes; an LED behind 47k lights on the positive halves',
      !errs.length && Math.abs(s.mx.line - 170) < 0.6 && Math.abs(s.mn.line + 170) < 0.6 && s.mx.bus > 168.6 && s.mx.bus < 169.8 && Math.abs(s.mx.div - 1.69) < 0.02 && s.mx.P0 > 3.4 && s.mx.P0 < 3.9 && s.mn.P0 < -0.2 && s.mn.P0 > -0.6 && s.mx.a > 1.7 && s.mx.a < 2.1 && led.i > 0.0003, { s, led }); }
  { const p = new P2(); p.load(idle); p.setCircuit('gen hv GND dc 1000 r=1\nr hv GND 1k\ngen lv GND dc -250 r=1\nr lv GND 1k'); p.run(p.freq * 0.001); const v = p.circView().nodes;
    check('High voltage: a DC supply of -250 V gives it; one asked for 1000 V gives its limit, 400 V', Math.abs(v.lv + 249.75) < 0.05 && Math.abs(v.hv - 399.6) < 0.05 && P2.GEN_VMAX === 400, v); }
  { const parts = P2.parseBreadboard('gen line GND sine 0 325 50 r=0.1\nd line bus 1n4001\nc bus GND 10u\nr bus GND 100k\nr line P0 1M').parts, freq = 80e6, c = P1C.build(parts, 0, freq); P1C.pinEdge(c, 0, 0, 0);
    const mn = {}, mx = {}; for (let t = c.dtClk; t < freq * 0.045; t += c.dtClk) { P1C.step(c, t, t / freq, freq); for (const k of ['line', 'bus', 'P0']) { const v = c.x[c.ref[k]]; mn[k] = Math.min(mn[k] ?? 1e9, v); mx[k] = Math.max(mx[k] ?? -1e9, v); } }
    check('High voltage, P1: the 230 V line (325 V peaks at 50 Hz) on the P1\'s breadboard - +-325 V, a rectified bus of 324 V, a pin through 1 M held to -0.4 .. 3.7 V',
      Math.abs(mx.line - 325) < 0.6 && Math.abs(mn.line + 325) < 0.6 && mx.bus > 323.6 && mx.bus < 324.8 && mx.P0 > 3.4 && mx.P0 < 3.9 && mn.P0 < -0.2 && mn.P0 > -0.6, { mn, mx }); }
  // ── a node behind a part on a fast P2 pin ──
  { const bin = new Uint8Array((await compile('CON _clkfreq = 200_000_000\nDAT org\n    drvl #8\nl   outnot #8\n    nop\n    nop\n    jmp #l\n')).binary);      // (P8 toggles every 10 clocks: 10 MHz)
    const p = new P2(); p.load(bin); p.setCircuit('r P8 mid 1k\nr mid GND 1k\nr P8 f 10k\nc f GND 100n'); p.run(200e6 * 0.02);
    const c = p.circ, o = [0, 0], now = p.now, col = (k, a, b) => { p.bbCol(c, k, a, b, o); return [o[0], o[1]]; };
    const wide = col(c.ref.mid, now - 2000, now - 1000), wf = col(c.ref.f, now - 2000, now - 1000), wp = col(c.pinNode[8], now - 2000, now - 1000);
    const z = []; for (let t = now - 1500; t < now - 1500 + 40; t += 2) { const v = col(c.ref.mid, t, t + 2); z.push(v[1] - v[0] < 0.05 ? (v[0] > 0.8 ? 'H' : 'L') : 'e'); }
    const zs = z.join(''), pt = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19].map(i => p.bbVal(c, c.ref.mid, now - 1500 + i) > 0.8 ? 1 : 0).join('');
    let mixed = 0; const h = c.hist; for (let i = 0; i < h.len; i++) if (h.lm[(h.start + i) % h.N]) mixed++;
    check('Fast pin, P2: a divider on a pin toggling at 10 MHz (faster than the solver steps: it takes the average) is SHOWN over a wide column as it swings, 0 .. 1.64 V, and the pin 0 .. 3.27 V; zoomed in to 2 clocks a column it is a square wave of 10 clocks a half (flat high, flat low, an edge between); a point read is the level of that clock; the RC filter beside it stays at its mean',
      mixed > 1000 && wide[0] < 0.01 && Math.abs(wide[1] - 1.636) < 0.01 && wp[0] < 0.01 && wp[1] > 3.26 && Math.abs(wf[0] - 1.637) < 0.01 && wf[1] - wf[0] < 0.005
      && /^[HLe]+$/.test(zs) && /H{4}eL{4}eH{4}|L{4}eH{4}eL{4}/.test(zs) && !/H{5}|L{5}/.test(zs) && /1{10}0{10}|0{10}1{10}|^1+0{10}1+$|^0+1{10}0+$/.test(pt), { wide, wp, wf, zs, pt, mixed }); }
  // ── a P1 pin from a counter's PLL ──
  { const rom = new Uint8Array(fs.readFileSync(path.join(__dirname, 'p1rtl', 'p1rom.bin'))), out = {};
    for (const mhz of [10, 50, 100, 200]) {
      const frq = Math.round(mhz / 1280 * 2 ** 32), src = `CON _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\nPUB go\n  dira[0] := 1\n  frqa := ${frq}\n  ctra := %00010_111 << 23\n  repeat\n`;
      const r = OpenSpin.compile({ 'a.spin': Buffer.from(src) }, 'a.spin', {}), im = new Uint8Array(32768); im.set(r.binary);
      const d = im[10] | im[11] << 8; for (const a of [d - 4, d - 8]) { im[a] = 0xFF; im[a + 1] = 0xFF; im[a + 2] = 0xF9; im[a + 3] = 0xFF; }
      const p = new P1(); p.setRom(rom); p.launch(im); const ed = []; let last = 0, order = true, lt = -1;
      p.onPins = (t, o, dr) => { if (t < lt) order = false; lt = t; const v = (dr & 1) ? (o & 1) : 0; if (v !== last) { last = v; ed.push(t); } };
      p.run(60000); const e = ed.filter(t => t > 50000), gaps = e.slice(1).map((t, i) => t - e[i]);
      out[mhz] = { mhz: e.length / 2 / (10000 / 80e6) / 1e6, min: Math.min(...gaps), max: Math.max(...gaps), order };
    }
    check('P1 pin from a counter\'s PLL (CTRA %00010, tap /1): the pin shows 10, 50, 100 and 200 MHz as what they are (above the clock\'s rate each edge is reported at its own time inside the clock: 0.4 clocks apart at 100 MHz, 0.2 at 200), the reports in order of time',
      [10, 50, 100, 200].every(f => Math.abs(out[f].mhz - f) < f * 0.002 + 0.01 && out[f].order) && Math.abs(out[100].min - 0.4) < 0.001 && Math.abs(out[100].max - 0.4) < 0.001 && Math.abs(out[200].min - 0.2) < 0.001 && out[10].min === 4 && out[10].max === 4, out); }
  // ── the P1's video generator's pins (v192) ──
  { const rom = new Uint8Array(fs.readFileSync(path.join(__dirname, 'p1rtl', 'p1rom.bin'))), out = {};
    for (const mhz of [25, 40, 100, 160]) {
      const frq = Math.round(mhz / 1280 * 2 ** 32);
      const src = `CON _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\nPUB go\n  cognew(@entry, 0)\n  repeat\nDAT\n        org\nentry   mov dira, #$FF\n        mov frqa, vfrq\n        mov ctra, vctr\n        mov vcfg, vcf\n        mov vscl, vsc\n:l      waitvid cols, pix\n        jmp #:l\nvfrq    long ${frq}\nvctr    long %00001_111 << 23\nvcf     long %0_01_0_0_0_000 << 23 | $FF\nvsc     long 1 << 12 | 32\ncols    long $FF00\npix     long $55555555\n`;
      const r = OpenSpin.compile({ 'a.spin': Buffer.from(src) }, 'a.spin', {}), im = new Uint8Array(32768); im.set(r.binary);
      const d = im[10] | im[11] << 8; for (const a of [d - 4, d - 8]) { im[a] = 0xFF; im[a + 1] = 0xFF; im[a + 2] = 0xF9; im[a + 3] = 0xFF; }
      const p = new P1(); p.setRom(rom); p.launch(im); const ed = []; let last = 0, order = true, lt = -1;
      p.onPins = (t, o, dr) => { if (t < lt) order = false; lt = t; const v = (dr & 1) ? (o & 1) : 0; if (v !== last) { last = v; ed.push(t); } };
      p.run(80000); const e = ed.filter(t => t > 70000), gaps = e.slice(1).map((t, i) => t - e[i]);
      out[mhz] = { mhz: e.length / (10000 / 80e6) / 1e6, min: Math.min(...gaps), max: Math.max(...gaps), order };
    }
    const flat = (f, g) => Math.abs(out[f].min - g) < 0.001 && Math.abs(out[f].max - g) < 0.001;
    check('P1 video generator\'s pins (VGA mode, alternate pixels, one PLLA cycle a pixel): pixels at 25, 40, 100 and 160 MHz show as that, each pixel edge at its own time inside the clock - 3.2, 2, 0.8 and 0.5 clocks apart, evenly (v191: 25 MHz as 3 and 4 clocks, 100 MHz as 60, 160 MHz as no edges at all), the reports in order of time',
      [25, 40, 100, 160].every(f => Math.abs(out[f].mhz - f) < f * 0.002 + 0.01 && out[f].order) && flat(25, 3.2) && flat(40, 2) && flat(100, 0.8) && flat(160, 0.5), out); }
  // ── the page: the part menu's supplies ──
  const pg = await ctx.newPage(); const perr = []; pg.on('pageerror', e => perr.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2 && window.spin2project);
  const src = await pg.evaluate(() => fetch ? document.documentElement.innerHTML.includes('AC line, 120 V 60 Hz') && document.documentElement.innerHTML.includes('DC supply (a bench supply') : false).catch(() => false);
  const txt = fs.readFileSync(path.join(root, 'src', 'kb-extra.js'), 'utf8');
  check('High voltage: Add part offers a DC supply and the 120 V AC line; the assistant\'s breadboard guide says what the generators reach and that a pin is still held by its diodes', src && /HIGH VOLTAGES \(v190\)/.test(txt) && !perr.length, { src, perr });
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1500, height: 950 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 1500))); };
  try { await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); } finally { await b.close(); }
  console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
})();
