// (v252) THE TERMINAL NOTICES A BAUD MISMATCH. Chip, 14 Dec 2026: "Make the Terminal notice a baud mismatch." Christof
// Eb. (the forum #572) typed into a program whose receiver ran at 737,280 baud while the Terminal sent 921,600, and
// saw garbage with no hint why. The Virtual P2 reads the program's receiver on P63, its transmitter on P62 and its
// clock record (src/p2sim-worker.js baudNotes); a real board and the Virtual P1 have their text looked at
// (src/baudcheck.js). Each says so in the status line, with a button that puts it right.
// Called from run.js; also alone: node tests/baud-checks.js
const path = require('path');
module.exports = async function baudChecks(ctx, DIST, check) {
  // the text check alone (a real board's Terminal uses the same): garbage is noticed, text and a P1's cursor codes are not
  { const B = require(path.join(__dirname, '..', 'src', 'baudcheck.js'));
    const seen = []; const w = B.watch({ onGarble: i => seen.push(i) });
    const text = Array.from('Hello from the P2, line after line of ordinary text.\r\n'.repeat(4), c => c.charCodeAt(0));
    w.feed(text); const quiet = seen.length;
    w.feed([0x00, 0xF8, 0x80, 0xFE, 0x12, 0x9A, 0x00, 0xE0, 0xFF, 0x80].concat(...Array(8).fill([0x86, 0x00, 0xF0, 0x55, 0xC3, 0x00, 0x80, 0x18]))); const loud = seen.length;
    const w2 = B.watch({ onGarble: i => seen.push(i) }); w2.feed(Array.from('\x10\x01Count: 1\x0D\x02\x05\x03Done\x0B'.repeat(10), c => c.charCodeAt(0)), true); const pst = seen.length - loud;
    const w3 = B.watch({ onGarble: i => seen.push(i) }); for (let k = 0; k < 4; k++) w3.framing(); const fr = seen.length - loud - pst;
    check('the Terminal\'s text check: ordinary text is quiet, a stretch of garbage is noticed once, a P1\'s Parallax Serial Terminal codes are not garbage, four framing errors are noticed',
      quiet === 0 && loud === 1 && pst === 0 && fr === 1, { quiet, loud, pst, fr });
    const g = [B.guess('CON _clkfreq = 200_000_000\n  BAUD = 230_400\n'), B.guess("CON\n  DEBUG_BAUD = 2_000_000\n"), B.guess("PUB go()\n  ser.start(31, 30, 0, 115200)\n"), B.guess("CON  x = 12345\n  ' 9600 in a comment\n")];
    check('the rate a program\'s source seems to use: a usual rate written in it (230,400 in CON; 115,200 in a call), DEBUG_BAUD first; none in a comment or an odd number',
      JSON.stringify(g) === JSON.stringify([230400, 2000000, 115200, 0]), g); }

  const pg = await ctx.newPage(); await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2build);
  const status = () => pg.evaluate(() => { const e = document.getElementById('bp-status'); return { text: e.textContent, html: e.innerHTML, title: (e.querySelector('[title]') || {}).title || '' }; });
  const runFor = async (name, src, ms, before) => {
    await pg.evaluate(([n, s]) => { spin2vp2.stop && spin2vp2.stop(); PropellerBench.open(n, s, { top: true, replace: true }); }, [name, src]);
    if (before) await pg.evaluate(before);
    await pg.evaluate(() => spin2vp2.simulate()); await pg.waitForFunction(() => spin2vp2.active, null, { timeout: 15000 });
    await pg.waitForTimeout(ms);
  };
  // (1) the receiver on P63 at 230,400, the Terminal at 115,200: said, with Match it; Match it sets the Terminal
  const RX = `CON
  _clkfreq = 200_000_000
  BAUD = 230_400
PUB main() | c
  pinstart(63, P_ASYNC_RX, ((clkfreq / BAUD) << 16) | 7, 0)
  repeat
    if pinr(63)
      c := rdpin(63) >> 24
`;
  await runFor('rx.spin2', RX, 1500, () => { const s = document.getElementById('vp2-baud'); s.value = '115200'; s.dispatchEvent(new Event('change')); });
  const a = await status();
  await pg.evaluate(() => { const b = document.querySelector('#bp-status button.st-act'); if (b) b.click(); });
  await pg.waitForTimeout(300);
  const a2 = { baud: await pg.evaluate(() => document.getElementById('vp2-baud').value), st: (await status()).text };
  check('the Virtual P2: a program whose receiver on P63 is at 230,400 baud while the Terminal sends 115,200 is said in the status line ("P63\'s receiver is at 230,400, the Terminal sends 115,200"), the whole story on hover, and its Match it button sets the Terminal to 230,400',
    /P63's receiver is at 230,400, the Terminal sends 115,200/.test(a.text) && /Match it: 230,400 baud/.test(a.text) && /bit period/.test(a.title) && a2.baud === '230400' && /Terminal: 230,400 baud/.test(a2.st), { a, a2 });
  // (2) the transmitter on P62 at 230,400 with the Terminal at 115,200, no receiver: said as a note (it reads right here)
  const TX = `CON
  _clkfreq = 200_000_000
  BAUD = 230_400
PUB main()
  pinstart(62, P_ASYNC_TX | P_OE, ((clkfreq / BAUD) << 16) | 7, 0)
  repeat
    wypin(62, "A")
    waitms(5)
`;
  await runFor('tx.spin2', TX, 1500, () => { const s = document.getElementById('vp2-baud'); s.value = '115200'; s.dispatchEvent(new Event('change')); });
  const b = await status();
  check('a program that sends on P62 at 230,400 with the Terminal at 115,200: "the program sends at 230,400, the Terminal is set for 115,200", as a note (here it reads right; a real board would garble)',
    /the program sends at 230,400, the Terminal is set for 115,200/.test(b.text) && /real board/.test(b.title) && /Match it/.test(b.text), b);
  // (3) the clock: built for a 25 MHz crystal at 200 MHz, with Chips… set to 20 MHz - 160 MHz, said with Crystal…;
  // and its receiver, now off too, is put down to the clock, with no Match it (the crystal is the thing to fix)
  const CLK = `CON
  _xinfreq = 25_000_000
  _clkfreq = 200_000_000
  BAUD = 921_600
PUB main() | c
  pinstart(63, P_ASYNC_RX, ((clkfreq / BAUD) << 16) | 7, 0)
  repeat
    if pinr(63)
      c := rdpin(63) >> 24
`;
  await runFor('clk.spin2', CLK, 1500, () => { const x = document.getElementById('vp2-xtal'); x.value = '20'; x.dispatchEvent(new Event('change')); const s = document.getElementById('vp2-baud'); s.value = '921600'; s.dispatchEvent(new Event('change')); });
  const c = await status();
  await pg.evaluate(() => { const x = document.getElementById('vp2-xtal'); x.value = 'auto'; x.dispatchEvent(new Event('change')); });
  check('the clock: a program built for 25 MHz at 200 MHz, run with Chips… → Crystal at 20 MHz, is said ("Clock: the program expects 200 MHz, the chip runs at 160 MHz") with a Crystal… button - before its receiver, which the clock explains',
    /Clock: the program expects 200 MHz, the chip runs at 160 MHz/.test(c.text) && /Crystal…/.test(c.text) && /20%/.test(c.title), c);
  // (4) the Virtual P1: its Terminal reads P30 at the bar's rate - a program bit-banging 9600 baud read at 115,200 is garbage, said
  const P1 = `CON
  _clkmode = xtal1 + pll16x
  _xinfreq = 5_000_000
  BAUD = 9600
PUB main | t, b, k, c
  outa[30] := 1
  dira[30] := 1
  repeat
    repeat k from 0 to 5
      c := byte[@msg][k]
      b := (c | $100) << 1
      t := cnt
      repeat 10
        outa[30] := b & 1
        b >>= 1
        waitcnt(t += clkfreq / BAUD)
DAT
msg     byte    "Hello!", 0
`;
  await runFor('p1tx.spin', P1, 3500, () => { const s = document.getElementById('vp2-baud'); s.value = '115200'; s.dispatchEvent(new Event('change')); });
  const d = await status();
  check('the Virtual P1: a program sending at 9600 baud read at 115,200 - "The Terminal\'s text looks garbled: the Terminal is at 115,200 baud, the program seems to use 9,600", with Match it',
    /looks garbled/.test(d.text) && /9,600/.test(d.text) && /Match it: 9,600 baud/.test(d.text), d);
  await pg.evaluate(() => { spin2vp2.stop && spin2vp2.stop(); const s = document.getElementById('vp2-baud'); s.value = '115200'; s.dispatchEvent(new Event('change')); });
  await pg.close();
  // (v253-pre15; Kaio, 16 Dec 2026) A BROWSER IN ANOTHER LANGUAGE: the compiler's listing then says "XINFREQ:  20.000.000"
  // (German), "20 000 000" (French), "20'000'000" (Swiss) - read as 20, the chip ran at 200 Hz and showed 0.00 MHz
  const lst = ['20.000.000', '20\u202F000\u202F000', '20\u2019000\u2019000', '20_000_000', '20,000,000', ' 12_000_000\nCLKFREQ: 180_000_000', '0'].map(t => require(path.join(__dirname, '..', 'src', 'bench-core.js')).xinfreqOf({ listing: 'CLKMODE: $0100_09FB\nXINFREQ:  ' + t + '\n' }));
  const loc = {};
  for (const locale of ['de-DE', 'fr-FR', 'de-CH']) {
    const c2 = await ctx.browser().newContext({ locale }), p2 = await c2.newPage();
    await p2.goto(DIST); await p2.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2build);
    await p2.evaluate(() => { try { localStorage.removeItem('spin2.xtal'); } catch {} PropellerBench.open('de.spin2', 'CON _clkfreq = 200_000_000\nPUB go() | i\n  repeat\n    waitms(1)\n    i++\n', { top: true, replace: true }); });
    await p2.evaluate(() => spin2vp2.simulate()); await p2.waitForFunction(() => spin2vp2.active, null, { timeout: 15000 });
    await p2.waitForTimeout(1200);
    loc[locale] = await p2.evaluate(() => ({ n: (20000000).toLocaleString(), st: [...document.querySelectorAll('*')].map(e => e.children.length ? '' : e.textContent).find(t => /MHz \u00b7 .*instructions/.test(t)) || '' }));
    await c2.close();
  }
  check('a browser in another language (German, French, Swiss German - the compiler writes XINFREQ with that language\'s grouping of digits): the crystal is read whole and a 200 MHz program runs at 200 MHz, not at 200 Hz',
    lst.join() === '20000000,20000000,20000000,20000000,20000000,12000000,0' && Object.values(loc).every(x => / 200 MHz /.test(x.st) && !/^0|\b0 instr/.test(x.st)) && loc['de-DE'].n === '20.000.000', { lst, loc });
};
if (require.main === module) (async () => {
  process.env.PLAYWRIGHT_BROWSERS_PATH = process.env.PLAYWRIGHT_BROWSERS_PATH || '/opt/pw-browsers';
  const { chromium } = require('playwright'); const b = await chromium.launch(); const ctx = await b.newContext();
  let fails = 0; const check = (name, ok, info) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) { fails++; console.log('   ', JSON.stringify(info).slice(0, 1500)); } };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check);
  await b.close(); process.exit(fails ? 1 : 0);
})();
