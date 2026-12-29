// PSRAM (v149): APS6404L-style chips on P57 CSn / P56 CLK / P55 down, run by tests/psram/bitbang.spin2 - four chips on a
// 16-bit bus. The program: RESET (66 / 99) and READ ID in SPI mode, ENTER QPI, QUAD WRITE 8 bytes to $000100 (chip c
// gets nibbles 2k ^ c, 2k+1 ^ c, so every nibble on the bus is different), QUAD READ them back slowly ($7F004..), a QUAD
// READ of unwritten memory ($7F028..), a cog loop toggling CLK and reading INB DLY clocks after each falling edge
// ($7F040..; DLY at $7F100), and a streamer capture P40..P55 -> WFWORD every 4 clocks against a transition smart pin
// on CLK started DLY2 clocks later ($7E000..; DLY2 at $7F104). $600D at $7F03C when done.
// Called from run.js; also runs alone: node tests/psram-checks.js
const path = require('path'), fs = require('fs');
module.exports = async function psramChecks(ctx, DIST, check) {
  const { compile, P2Sim } = require('./simrun.js');
  const src = fs.readFileSync(path.join(__dirname, 'psram', 'bitbang.spin2'), 'latin1');
  const R = 0x7F000;
  const exp = Array.from({ length: 16 }, (_, i) => { let w = 0; for (let c = 0; c < 4; c++) { const b = (((i & ~1) ^ c) << 4) | ((i | 1) ^ c); w |= ((i & 1 ? b & 15 : b >> 4) << ((3 - c) * 4)); } return w; });
  const bins = {};
  const bin = async mhz => bins[mhz] || (bins[mhz] = (await compile(src.replace('_clkfreq = 200_000_000', `_clkfreq = ${mhz}_000_000`))).binary);
  const run = async (mhz, timing, dly, dly2 = 0) => {
    const p = new P2Sim(); p.load(await bin(mhz)); p.setPsram(4, timing); p.wrL(0x7F100, dly); p.wrL(0x7F104, dly2);
    const t0 = Date.now(); while (p.rdL(R + 60) !== 0x600D && Date.now() - t0 < 30000) p.run(p.now + 2e5);
    p.devRun(p.ps, p.now);
    return p;
  };
  // the protocol, slowly
  {
    const p = await run(200, 'real', 8);
    const rd = []; for (let i = 0; i < 16; i++) rd.push(p.rdW(R + 4 + i * 2));
    const un = []; for (let i = 0; i < 4; i++) un.push(p.rdW(R + 40 + i * 2));
    const unExp = [0, 1].flatMap(j => [1, 0].map(h => [0, 1, 2, 3].reduce((w, c) => w | (((p.ps.chips[c].mem.get(0x123400 + j) >> (4 * h)) & 15) << ((3 - c) * 4)), 0)));
    const names = p.ps.log.map(e => e.name);
    // (v257-pre10) the chip is 64 Mbit: A23 of the 24 address bits sent is not used, so $800100 is $000100 again
    check('psram: a chip is 8 MB - an address past $7FFFFF comes round to the same byte', p.ps.chips.every(c => c.mem.get(0x800100) === c.mem.get(0x000100) && c.mem.get(0x800100) !== c.mem.get(0x400100)), p.ps.chips.map(c => [c.mem.get(0x100), c.mem.get(0x800100), c.mem.get(0x400100)]));
    check('psram: READ ID in SPI mode gives MF ID $0D then KGD $5D on SO (SIO1) of every chip', p.rdL(R) === 0x0D5D, p.rdL(R).toString(16));
    check('psram: RESET ENABLE / RESET / ENTER QPI put all four chips in QPI mode', p.ps.chips.every(c => c.qpi) && names.slice(0, 4).join() === 'RESET ENABLE,RESET,READ ID,ENTER QPI', names);
    check('psram: QUAD WRITE then QUAD READ (6 wait clocks) gives each chip its own 8 bytes back, nibble by nibble', rd.every((w, i) => w === exp[i]), rd.map(w => w.toString(16)));
    check('psram: unwritten memory reads the chips\' power-up contents (random, the same every run)', un.every((w, i) => w === unExp[i]) && un.some(w => w), [un, unExp]);
    check('psram: each burst is logged with command, address and bytes; Spin2\'s slow bursts break tCEM (8 us)', names.includes('QUAD WRITE') && p.ps.log.some(e => e.name === 'QUAD WRITE' && e.addr === 0x100 && e.n === 8) && p.ps.wcount.tcem > 0, [names, p.ps.wcount]);
  }
  // read timing: INB DLY clocks into a WAITX after each falling edge
  const sweep = async (mhz, timing) => { const out = []; for (let d = 5; d <= 8; d++) { const p = await run(mhz, timing, d); const got = []; for (let i = 0; i < 16; i++) got.push(p.rdW(R + 64 + i * 2));
    out.push((got.every((g, i) => g === exp[i]) ? 'ok' : got.slice(1).every((g, i) => g === exp[i]) ? 'old' : 'bad') + (p.ps.wcount.marginal ? '*' : '')); } return out.join(' '); };
  const i200 = await sweep(200, 'ideal'), r200 = await sweep(200, 'real'), r300 = await sweep(300, 'real');
  check('psram: ideal timing - the new nibble from a 6-clock WAITX at 200 MHz, never marginal', i200 === 'old ok ok ok', i200);
  check('psram: real timing - 3.5 ns later: from 7 at 200 MHz (marginal there), from 8 at 300 MHz (7 marginal)', r200 === 'old old ok* ok' && r300 === 'old old old* ok', [r200, r300]);
  // the streamer: a transition smart pin clocking, P40..P55 -> WFWORD every 4 clocks
  {
    const cap = async (timing, d2) => { const p = await run(200, timing, 8, d2); const idx = []; for (let i = 0; i < 14; i++) idx.push(exp.indexOf(p.rdW(0x7E000 + i * 2))); return idx; };
    const a = await cap('ideal', 1), b = await cap('real', 1);
    const clean = x => x.every(v => v >= 0) && x.every((v, i) => i === 0 || v === x[i - 1] || v === x[i - 1] + 1) && x[x.length - 1] >= 8;
    check('psram: a streamer capture against a smart-pin CLK takes every nibble once, in order; real timing samples one nibble later than ideal at the same phase',
      clean(a) && clean(b) && a.slice(5).every((v, i) => v === b.slice(5)[i] + 1), [a, b]);
  }
  // memory: copy-on-write between a checkpoint and the run going on
  {
    const p = new P2Sim(); p.setPsram(2, 'real'); const m = p.ps.chips[0].mem;
    m.set(0x100, 0x11); const c = m.cowClone(); m.set(0x100, 0x22); c.set(0x101, 0x44);
    check('psram: a checkpoint\'s copy of a chip\'s memory keeps its own bytes (copy-on-write pages)', m.get(0x100) === 0x22 && c.get(0x100) === 0x11 && c.get(0x101) === 0x44 && m.get(0x101) === m.rnd(0x101), [m.get(0x100), c.get(0x100)]);
  }
  // speed: an idle stretch with CSn low (a WAITX of seconds) costs nothing
  {
    const t0 = Date.now(); const p = await run(200, 'real', 8, 600_000_000);
    check('psram: CSn held low through a 3 s WAITX is skipped, not stepped clock by clock', p.rdL(R + 60) === 0x600D && Date.now() - t0 < 5000, Date.now() - t0);
  }
  if (!ctx) return;
  // the page: the bar's PSRAM option, the PSRAM window
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); localStorage.removeItem('spin2.psram'); } catch {} });
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2);
  const e = (fn, arg) => pg.evaluate(fn, arg);
  await e(t => { editor.setText(t); const d = document.getElementById('bp-debug'); if (d.checked) d.click(); const s = document.getElementById('vp2-psn'); s.value = '4'; s.dispatchEvent(new Event('change')); }, src.replace('fast(R + 66, 15, long[$7F100])', 'fast(R + 66, 15, 8)').replace('sfast($7E000, long[$7F104])', 'sfast($7E000, 1)'));
  await e(() => document.getElementById('vp2-step').click());
  for (let i = 0; i < 100 && !(await e(() => spin2vp2.paused)); i++) await pg.waitForTimeout(100);
  await e(() => document.getElementById('vp2-run').click()); await pg.waitForTimeout(3000);
  await e(() => document.getElementById('vp2-run').click()); await pg.waitForTimeout(500);
  await e(() => document.getElementById('vp2-psram').click()); await pg.waitForTimeout(900);
  const w = await e(() => { const x = document.querySelector('.sy-psram'); return x ? x.innerText : ''; });
  check('psram window: four chips in QPI, the bursts (QUAD WRITE $000100, 8 bytes), the notes and the chips\' memory', /4 PSRAMs/.test(w) && /16-bit bus P40\.\.P55/.test(w) && /0 QPI/.test(w) && /QUAD WRITE \$38\s+\$000100\s+8/.test(w) && /CSn low > 8 us/.test(w) && /chip 3/.test(w), w.slice(0, 600));
  // (v257-pre10) the board by its name: P2-EC32MB sets the four chips; the PSRAM line set by hand says which board it makes
  { const b = await e(() => { const k = document.getElementById('vp2-boardkind'), n = document.getElementById('vp2-psn'), set = (el, v) => { el.value = v; el.dispatchEvent(new Event('change')); }, o = [];
      o.push(k.value); set(k, 'ec'); o.push(n.value, localStorage.getItem('spin2.psram')); set(k, 'ec32'); o.push(n.value, localStorage.getItem('spin2.psram')); set(n, '2'); o.push(k.value); set(n, '0'); o.push(k.value); set(n, '4'); o.push(k.value); return o.join(' '); });
    check('chips: the board by name - P2 Edge is no PSRAM, P2-EC32MB is the four chips on P40..P55, anything else is your own', b === 'ec32 0 0 4 4 own ec ec32', b); }
  check('psram: no page errors', !errs.length, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  let pass = 0, fail = 0;
  const check = (name, ok, info) => { console.log(`  ${ok ? '✓' : '✗'} ${name}`); if (!ok) { fail++; if (info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 400)); } else pass++; };
  let browser = null, ctx = null;
  if (!process.argv.includes('--no-page')) { const { chromium } = require('playwright'); browser = await chromium.launch(); ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } }); }
  const DIST = 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html');
  try { await module.exports(ctx, DIST, check); } catch (e) { console.log(e); fail++; }
  if (browser) await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
