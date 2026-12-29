// (v250-pre1) RossH, the forum #523 (12 Dec 2026), with Catalyst (_BOOT_P2.BIX) and one of its commands (ls.bin) on
// the virtual SD card: "What actually does happen depends on how you load it. 1. Using Board->Run binary File ...
// Catalyst reports cannot open file LS ... 2. Using Boot ... when I type ls I just see garbage echoed". BOTH WERE OURS:
// (1) the card built from files gave ls.bin the 8.3 name LS~1.BIN with a long name beside it (P2.fatBuild) - a real
//     card, written by Windows or Linux, has it as LS.BIN, and a reader of 8.3 names alone (Catalyst's, the boot ROM's)
//     never finds LS~1;
// (2) after a Boot the Terminal's line was not on P63 until the first key (termLine left a boot out), so a program's
//     smart-pin receiver was set up without it and met lineSend's known fault: every byte typed arrived wrong.
// Run with his two files, by hand, on v250-pre1: Boot from the card, "ls" typed -> "LS.BIN  _BOOT_P2.BIX".
// Called from run.js; also alone: node tests/card-name-checks.js
const path = require('path');
module.exports = async function cardNameChecks(ctx, DIST, check) {
  const P2 = require(path.join(__dirname, '..', 'src', 'p2sim.js'));
  const enc = s => new Uint8Array(Array.from(s, c => c.charCodeAt(0)));
  const img = P2.fatBuild([{ path: 'ls.bin', bytes: enc('one') }, { path: '_BOOT_P2.BIX', bytes: enc('two') }, { path: 'ReadMe.txt', bytes: enc('three') }, { path: 'DATA.csv', bytes: enc('4') }, { path: 'a long name.spin2', bytes: enc('5') }, { path: 'Sub/x.bin', bytes: enc('6') }]);
  // the root folder's entries, raw: [name11, attr, byte12] - the root is the first data cluster of the FAT32 volume
  const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0, s0 = img.sector(0), p0 = u32(s0, 446 + 8), bs = img.sector(p0);
  const rootLba = p0 + (bs[14] | bs[15] << 8) + bs[16] * u32(bs, 36) + (u32(bs, 44) - 2) * bs[13], raw = [];
  for (let k = 0; k < 4; k++) { const b = img.sector(rootLba + k); for (let o = 0; o < 512 && b[o]; o += 32) raw.push([String.fromCharCode(...b.subarray(o, o + 11)), b[o + 11], b[o + 12]]); }
  const list = P2.fatOpen(img);
  const ent = n => raw.find(e => e[1] !== 0x0F && e[0] === n), lfns = raw.filter(e => e[1] === 0x0F).length;
  check('a card built from files: a name that fits 8.3 keeps its own 8.3 name in upper case whatever its case - ls.bin is LS.BIN (it was LS~1.BIN), with its lower case in byte 12 and no long name; DATA.csv the same (the extension alone); ReadMe.txt, of mixed case, is README.TXT with a long name beside it; only a name that does not fit gets NAME~1',
    !!ent('LS      BIN') && ent('LS      BIN')[2] === 0x18 && !ent('LS~1    BIN') && !!ent('_BOOT_P2BIX') && ent('_BOOT_P2BIX')[2] === 0 && !!ent('DATA    CSV') && ent('DATA    CSV')[2] === 0x10 && !!ent('README  TXT') && ent('README  TXT')[2] === 0
    && !!ent('ALONGN~1SPI') && !!ent('SUB        ') && ent('SUB        ')[2] === 0 && lfns === 1 + 1 + 2, { raw: raw.map(e => e[0] + ' ' + e[1].toString(16) + ' ' + e[2].toString(16)), lfns });
  const names = (list && (list.files || list) || []).map(f => f.path).sort();
  check('read back, every file has the name it was given (the lower case of byte 12 is read)', JSON.stringify(names.filter(n => !/\/$/.test(n))) === JSON.stringify(['DATA.csv', 'ReadMe.txt', 'Sub/x.bin', '_BOOT_P2.BIX', 'a long name.spin2', 'ls.bin'].sort()), names);

  // (2) a program booted from the card, with a smart-pin receiver on P63: what is typed arrives right
  const pg = await ctx.newPage(); await pg.goto(DIST); await pg.waitForFunction(() => window.PropellerBench && window.spin2vp2 && window.spin2project && window.spin2build);
  const ECHO = `CON
  _clkfreq = 180_000_000
  BAUD = 230_400
PUB main() | c, n
  pinstart(62, P_ASYNC_TX | P_OE, ((clkfreq / BAUD) << 16) | 7, 0)
  pinstart(63, P_ASYNC_RX, ((clkfreq / BAUD) << 16) | 7, 0)
  tx("R")
  tx(">")
  repeat
    if pinr(63)
      c := rdpin(63) >> 24
      tx("[")
      tx(c)
      tx("]")
PRI tx(c)
  wypin(62, c)
  waitus(120)
`;
  const run = async board => pg.evaluate(async ([src, board]) => { PropellerBench.open('echo.spin2', src, { top: true, replace: true }); await new Promise(r => setTimeout(r, 300));
    const r = await PropellerBench.tool('test_program', { clocks: 60000000, baud: 230400, serial_in: 'ls', serial_in_at: board ? 40000000 : 20000000, board });
    return { compiled: r.compiled, out: r.debugOutput, boot: r.board && r.board.boot, err: r.error || r.errors }; }, [ECHO, board]);
  const plain = await run(undefined), booted = await run({ sd: true, boot: 'sd', files: [{ path: 'ls.bin', text: 'x' }] });
  check('what is typed to a program that was BOOTED FROM THE CARD arrives right at its smart-pin receiver (the Terminal\'s line is on P63 from power-on, as a Prop Plug holds it): "ls" comes back as [l][s], as it does for a program that was simply run (it came as garbage after a boot)',
    plain.compiled && /R>\[l\]\[s\]$/.test(plain.out || '') && booted.compiled && /R>\[l\]\[s\]$/.test(booted.out || '') && !!booted.boot, { plain, booted });
  await pg.close();
  // (v250-pre2) the fault itself, cured: A LINE MADE UNDER A RECEIVER THAT IS ALREADY RUNNING (P2.lineSend). The page-free
  // Bench, with the worker told to leave the line off P63 after a boot as it did until v250 (P2_LATE_LINE): the first
  // key makes the line, and the port is begun as the program began it (it saw no WXPIN before, and clocked every byte
  // at the fastest rate: "l" came as $80, $B0).
  { const fs = require('fs'), os = require('os'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lateline-')); fs.writeFileSync(path.join(dir, 'echo.spin2'), ECHO);
    const { create } = require(path.join(__dirname, '..', 'tools', 'bench-headless.js')); const was = process.env.P2_LATE_LINE; process.env.P2_LATE_LINE = '1';
    let late = null, bench = null; try { bench = create({ dir }); const r = await bench.tool('test_program', { file: 'echo.spin2', clocks: 60000000, baud: 230400, serial_in: 'ls', serial_in_at: 40000000, board: { sd: true, boot: 'sd' } }); late = { out: r.debugOutput, err: r.error || r.errors }; }
    catch (e) { late = { err: String(e && e.message || e) }; } finally { if (was === undefined) delete process.env.P2_LATE_LINE; else process.env.P2_LATE_LINE = was; try { bench && bench.end(); } catch {} try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }
    check('a serial line made on a pin whose smart-pin receiver is ALREADY RUNNING is received right (the simulator\'s known fault since v201, cured: the port is begun with the program\'s WRPIN and WXPIN, not seeded from the cog\'s registers): typed at the first key after a boot with no line on P63, "ls" comes back as [l][s] ("l" came as $80, $B0)',
      late && /R>\[l\]\[s\]$/.test(late.out || ''), late); }
  // (v252-pre2) RossH again, 14 Dec 2026, his sync_tx_prime_bug.spin2 (xmit_mmc of Catalina's cogsd2.t, the SD2 driver):
  // a P_SYNC_TX pin reset with DIRL, primed with WYPIN, released with DIRH sent the Y of its first start, not the primed
  // word (A5 A5 A5 A5 00 95 for 40 00 00 00 00 95): DIR reached the pin at once, the WYPIN 2 clocks later. Now as USB.
  { const fs = require('fs'), os = require('os'), bench = require(path.join(__dirname, '..', 'tools', 'bench-headless.js')).create({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'pb-stx-')) });
    const src = fs.readFileSync(path.join(__dirname, 'fixtures', 'sync_tx_prime.spin2'), 'utf8'), got = [];
    for (const y of ['$A5A5A5A5', '$FFFFFFFF']) {
      const r = await bench.tool('test_program', { source: src.replace('$A5A5A5A5', y), chip: 'p2', clocks: 400000 });
      const d = r.compiled ? await bench.tool('decode', { kind: 'spi', sck: 61, mosi: 59, miso: -1, cs: 60, mode: 3 }) : r;
      got.push((d.decoded || []).map(x => x.value.toString(16).padStart(2, '0')).join(' ')); }
    check('a sync-transmit pin primed with WYPIN while in reset sends the primed word at DIRH: the SD CMD0 frame 40 00 00 00 00 95, whatever Y it started with (RossH, Catalina SD2)',
      got.every(g => g === '40 00 00 00 00 95'), got); }
  // (v252-pre3) Christof Eb., the forum #572, 14 Dec 2026: his FlexProp P2XCForth, built for a 25 MHz crystal at 200 MHz,
  // ran at 160 MHz (every crystal was 20 MHz), so its 921600 baud receiver met ~737 kbaud from the Terminal. The crystal
  // now comes from Chips… (xtal_hz here), else the compiler's XINFREQ, else the program's own clock record, else 20 MHz.
  { const fs = require('fs'), os = require('os'), bench = require(path.join(__dirname, '..', 'tools', 'bench-headless.js')).create({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'pb-xtal-')) });
    const run = async (source, xtal) => (await bench.tool('test_program', Object.assign({ source, chip: 'p2', clocks: 3000000 }, xtal ? { xtal_hz: xtal } : {}))).freq;
    const flex = fs.readFileSync(path.join(__dirname, 'fixtures', 'xtal_flexlike.spin2'), 'utf8');
    const got = { spin2_25: await run("CON _xinfreq = 25_000_000\n  _clkfreq = 200_000_000\nPUB go()\n  repeat\n"),
      pasm_25: await run("CON _xtlfreq = 25_000_000\n  _clkfreq = 200_000_000\nDAT org\n  drvnot #0\n  waitx #100\n  jmp #$-2\n"),
      spin2_20: await run("CON _clkfreq = 200_000_000\nPUB go()\n  repeat\n"),
      flex_auto: await run(flex), flex_set20: await run(flex, 20e6) };
    check('the crystal: a program built for 25 MHz runs at the 200 MHz it asks for (Spin2 and PASM-only, from the compiler; a FlexProp-style binary, from its record at $14 / $18); a 20 MHz one still does; a crystal fixed in Chips… wins (Christof Eb., #572)',
      got.spin2_25 === 200e6 && got.pasm_25 === 200e6 && got.spin2_20 === 200e6 && got.flex_auto === 200e6 && got.flex_set20 === 160e6, got); }
};
if (require.main === module) (async () => {
  process.env.PLAYWRIGHT_BROWSERS_PATH = process.env.PLAYWRIGHT_BROWSERS_PATH || '/opt/pw-browsers';
  const { chromium } = require('playwright'); const b = await chromium.launch(), ctx = await b.newContext(); let n = 0, bad = 0;
  const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 1800))); };
  await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); await b.close(); console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
})();
