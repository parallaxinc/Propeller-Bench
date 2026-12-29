// Flash (v150): the W25Q128JV on P61 CS# / P60 CLK / P59 DI / P58 DO, run by tests/flash/bitbang.spin2 (Spin2 bit-bang,
// SPI mode 0): JEDEC ID ($7F000), MFR / DEVICE ID ($7F004), WRITE ENABLE + SECTOR ERASE $10_0000 then the status right
// after ($7F008) and the BUSY polls it took ($7F00C), a PAGE PROGRAM without WRITE ENABLE (ignored), PAGE PROGRAM $A0..$A7,
// READ 10 bytes ($7F010..), FAST READ 4 from $10_0004 ($7F020..), UNIQUE ID ($7F028..), a PAGE PROGRAM of 4 bytes at
// $10_01FE that wraps within its page, read back from $10_0100 ($7F030..). $600D at $7F03C when done.
// Called from run.js; also runs alone: node tests/flash-checks.js [--no-page]
const path = require('path'), fs = require('fs');
module.exports = async function flashChecks(ctx, DIST, check) {
  const { compile, P2Sim } = require('./simrun.js');
  const src = fs.readFileSync(path.join(__dirname, 'flash', 'bitbang.spin2'), 'latin1');
  const bin = (await compile(src)).binary, R = 0x7F000;
  const run = (timing, mem) => {
    const p = new P2Sim(); p.load(bin); p.setFlash(timing, mem);
    const t0 = Date.now(); while (p.rdL(R + 60) !== 0x600D && Date.now() - t0 < 60000) p.run(p.now + 2e5);
    p.devRun(p.fl, p.now); return p;
  };
  const B = (p, a, n) => Array.from({ length: n }, (_, i) => p.rdB(a + i));
  for (const timing of ['ideal', 'real']) {
    const p = run(timing), names = p.fl.log.map(e => e.name + (e.did ? ' [' + e.did + ']' : ''));
    check(`flash (${timing}): JEDEC ID EF 40 18, MFR / DEVICE ID EF 17, UNIQUE ID 8 bytes`, p.rdL(R) === 0xEF4018 && p.rdL(R + 4) === 0xEF17 && B(p, R + 40, 8).some(x => x && x !== 0xFF), [p.rdL(R).toString(16), p.rdL(R + 4).toString(16)]);
    check(`flash (${timing}): PAGE PROGRAM without WRITE ENABLE is ignored (noted); with it the bytes read back by READ and FAST READ, the erased ones $FF`,
      names.includes('PAGE PROGRAM [ignored (WEL = 0)]') && p.fl.wcount.wel === 1 && B(p, R + 16, 10).join() === [0xA0, 0xA1, 0xA2, 0xA3, 0xA4, 0xA5, 0xA6, 0xA7, 0xFF, 0xFF].join() && B(p, R + 32, 4).join() === [0xA4, 0xA5, 0xA6, 0xA7].join(), [B(p, R + 16, 10), B(p, R + 32, 4)]);
    check(`flash (${timing}): a PAGE PROGRAM past the page's end wraps to its start (noted)`, B(p, R + 48, 2).join() === '194,195' && p.fl.mem.get(0x1001FE) === 0xC0 && p.fl.wcount.wrap === 1, B(p, R + 48, 2));
    if (timing === 'real') check('flash (real): SECTOR ERASE keeps BUSY set for its typical 45 ms (hundreds of status polls)', (p.rdL(R + 8) & 1) === 1 && p.rdL(R + 12) > 300 && p.now / p.freq > 0.045, [p.rdL(R + 8), p.rdL(R + 12)]);
    else check('flash (ideal): SECTOR ERASE is done at once (one status poll)', p.rdL(R + 12) === 1, p.rdL(R + 12));
  }
  // non-volatile: a second run on the same memory sees the first run's bytes; program ANDs, erase sets $FF
  {
    const mem = new P2Sim.PsMem(0, null); run('ideal', mem);
    const p = new P2Sim(); p.setFlash('ideal', mem);
    check('flash: the memory a run leaves is the next run\'s (non-volatile); unwritten sectors read $FF', p.fl.mem.get(0x100003) === 0xA3 && p.fl.mem.get(0x200000) === 0xFF && mem.pages.size === 1, [p.fl.mem.get(0x100003), mem.pages.size]);
  }
  // dual output read (3B): DO = IO1, DI = IO0, two bits a clock
  {
    const dsrc = src.replace(`  long[R + 60] := $600D\n  repeat`, `  pinlow(FCS)
  tx($3B)
  addr($10_0000)
  tx(0)
  pinfloat(FDI)
  repeat i from 0 to 1
    v := 0
    repeat 4
      v := v << 2 | pinread(FDO) << 1 | pinread(FDI)
      clk()
    byte[R + 52 + i] := v
  pinhigh(FCS)
  long[R + 60] := $600D
  repeat`);
    const b2 = (await compile(dsrc)).binary; const p = new P2Sim(); p.load(b2); p.setFlash('ideal');
    const t0 = Date.now(); while (p.rdL(R + 60) !== 0x600D && Date.now() - t0 < 60000) p.run(p.now + 2e5);
    check('flash: DUAL OUTPUT READ (3B) gives two bits a clock on DO (IO1) and DI (IO0)', B(p, R + 52, 2).join() === '160,161', B(p, R + 52, 2));
  }
  if (!ctx) return;
  // the page: the bar's Flash option, the Flash window, the contents kept from run to run, Erase chip
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); localStorage.removeItem('spin2.flash'); } catch {} });
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2);
  const e = (fn, arg) => pg.evaluate(fn, arg);
  const runText = async t => {
    await e(x => { editor.setText(x); const d = document.getElementById('bp-debug'); if (d.checked) d.click(); }, t);
    // (v201: the run before is stopped first - its stale "paused" let the Run click below land before the new run had
    // stopped at its first line, which then stayed paused: the check that failed one run in three on a slow machine)
    await e(() => { if (spin2vp2.state) spin2vp2.stop(); }); for (let i = 0; i < 50 && (await e(() => !!spin2vp2.paused)); i++) await pg.waitForTimeout(50);
    await e(() => document.getElementById('vp2-step').click());
    for (let i = 0; i < 100 && !(await e(() => spin2vp2.paused)); i++) await pg.waitForTimeout(100);
    await e(() => document.getElementById('vp2-run').click()); await pg.waitForTimeout(3000);
    await e(() => document.getElementById('vp2-run').click()); await pg.waitForTimeout(500);
  };
  await e(() => { const s = document.getElementById('vp2-fln'); s.value = 'real'; s.dispatchEvent(new Event('change')); });
  await runText(src);
  await e(() => document.getElementById('vp2-flash').click()); await pg.waitForTimeout(800);
  await e(() => { const i = document.querySelector('.sy-flash .sy-maddr'); i.value = '$100000'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); }); await pg.waitForTimeout(800);
  const w = await e(() => { const x = document.querySelector('.sy-flash'); return x ? x.innerText : ''; });
  check('flash window: the part and wiring, the commands (BUSY polling as one row with a count), the notes, the programmed bytes at $100000',
    /W25Q128JV/.test(w) && /READ STATUS 1 \$05\s*× \d+/.test(w) && /PAGE PROGRAM \$02/.test(w) && /no WRITE ENABLE first × 1/.test(w) && /\$100000\s+A0 A1 A2 A3 A4 A5 A6 A7 FF/.test(w), w.slice(0, 900));
  // a second program that only reads: the bytes the first run programmed are still there
  const reader = `CON _clkfreq = 200_000_000
  FCS = 61, FCK = 60, FDI = 59, FDO = 58
PUB go() | i
  pinhigh(FCS)
  pinlow(FCK)
  pinlow(FCS)
  tx($03)
  tx($10)
  tx(0)
  tx(0)
  repeat i from 0 to 3
    byte[$7F070 + i] := rx()
  pinhigh(FCS)
  repeat
PRI clk()
  pinhigh(FCK)
  pinlow(FCK)
PRI tx(b) | i
  repeat i from 7 to 0
    pinwrite(FDI, (b >> i) & 1)
    clk()
PRI rx() : rv
  repeat 8
    rv := rv << 1 | pinread(FDO)
    clk()
`;
  await runText(reader); await pg.waitForFunction(() => { const x = document.querySelector('.sy-flash'); return x && /READ \$03/.test(x.innerText); }, null, { timeout: 8000 }).catch(() => {}); await pg.waitForTimeout(300);      // (a fixed 600 ms was too short on a loaded machine: v183)
  const w2 = await e(() => { const x = document.querySelector('.sy-flash'); return x ? x.innerText : ''; });
  check('flash: a second run (another program, READ only) finds the first run\'s bytes - the flash keeps them from run to run', /READ \$03\s+\$100000\s+4/.test(w2) && !/SECTOR ERASE/.test(w2) && /\$100000\s+A0 A1 A2 A3/.test(w2), w2.slice(0, 600));
  await e(() => { window.confirm = () => false; document.querySelector('.sy-flash .fl-erase').click(); });      // (v240-pre4: it asks in the page - confirm() answers No here, as in the claude.ai pane)
  await pg.waitForSelector('.ui-ask button.main', { timeout: 5000 }).catch(() => {}); await e(() => { const b = document.querySelector('.ui-ask button.main'); if (b) b.click(); }); await pg.waitForTimeout(900);
  const w3 = await e(() => { const x = document.querySelector('.sy-flash'); return x ? x.innerText : ''; });
  check('flash window: Erase chip empties it ($FF everywhere, 0 sectors with data)', /0 of 4096/.test(w3) && /\$100000\s+FF FF FF FF/.test(w3), w3.slice(0, 400));
  check('flash: no page errors', !errs.length, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  let pass = 0, fail = 0;
  const check = (name, ok, info) => { console.log(`  ${ok ? '✓' : '✗'} ${name}`); if (!ok) { fail++; if (info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 500)); } else pass++; };
  let browser = null, ctx = null;
  if (!process.argv.includes('--no-page')) { const { chromium } = require('playwright'); browser = await chromium.launch(); ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } }); }
  const DIST = 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html');
  try { await module.exports(ctx, DIST, check); } catch (e) { console.log(e); fail++; }
  if (browser) await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
