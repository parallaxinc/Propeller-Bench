// SD card (v153): a 32 GB SDHC card on P60 CS / P61 CLK / P59 DI / P58 DO, run by tests/sd/bitbang.spin2 (Spin2 bit-bang,
// SPI mode 0): CMD0, CMD8, CMD55 + ACMD41 until ready, CMD58, CMD17 block 0 (the MBR) and the block at $7EFFC (a file's
// first sector), CMD24 block 100 + read back, CMD9 (the CSD). The FAT32 builder / reader and images; the flash and the
// card sharing P58..P61; the SD card window. Called from run.js; also alone: node tests/sd-checks.js [--no-page]
const path = require('path'), fs = require('fs');
module.exports = async function sdChecks(ctx, DIST, check) {
  const { compile, P2Sim } = require('./simrun.js');
  const src = fs.readFileSync(path.join(__dirname, 'sd', 'bitbang.spin2'), 'latin1');
  const fsrc = fs.readFileSync(path.join(__dirname, 'flash', 'bitbang.spin2'), 'latin1');
  const bin = (await compile(src)).binary, fbin = (await compile(fsrc)).binary, R = 0x7F000;
  const enc = s => new TextEncoder().encode(s);
  const fileLba = (card, f) => { const b = card.mem.sector(8192); return 8192 + 32 + 2 * (b[36] | b[37] << 8 | b[38] << 16) + (f.clus - 2) * 64; };
  const runOn = (p, ms = 60000) => { const t0 = Date.now(); while (p.rdL(R + 60) !== 0x600D && Date.now() - t0 < ms) p.run(p.now + 2e5); for (const d of p.devs || []) p.devRun(d, p.now); return p; };
  for (const timing of ['ideal', 'real']) {
    const card = P2Sim.sdCard(P2Sim.fatBuild([{ path: 'HELLO.TXT', bytes: enc('Hello from the SD card!') }, { path: 'docs/a long name.txt', bytes: enc('x') }]));
    const f = P2Sim.fatOpen(card.mem, card.sectors).files.find(x => x.path === 'HELLO.TXT');
    const p = new P2Sim(); p.load(bin); p.setSd(timing, card); p.wrL(R - 4, fileLba(card, f)); runOn(p);
    const str = (a, n) => String.fromCharCode(...Array.from({ length: n }, (_, i) => p.rdB(a + i)));
    check(`sd (${timing}): CMD0 R1 $01, CMD8 echoes $1AA, ACMD41 ready ${timing === 'ideal' ? 'at once' : 'after its 50 ms power-up (many tries)'}, OCR $C0FF8000 (powered up, CCS = SDHC)`,
      p.rdL(R) === 1 && p.rdL(R + 4) === 1 && p.rdL(R + 8) === 0x1AA && (timing === 'ideal' ? p.rdL(R + 12) === 1 : p.rdL(R + 12) > 50) && p.rdL(R + 16) === 0xC0FF8000, [p.rdL(R), p.rdL(R + 4), p.rdL(R + 8).toString(16), p.rdL(R + 12), p.rdL(R + 16).toString(16)]);
    check(`sd (${timing}): CMD17 reads the MBR (55 AA, a FAT32 LBA partition) and a file's sector off the FAT32 card`, p.rdL(R + 20) === 0 && p.rdB(R + 0x100 + 510) === 0x55 && p.rdB(R + 0x100 + 511) === 0xAA && p.rdB(R + 0x100 + 450) === 0x0C && str(R + 0x300, 23) === 'Hello from the SD card!', [p.rdB(R + 0x100 + 450), str(R + 0x300, 23)]);
    check(`sd (${timing}): CMD24 writes block 100 (data response $05), read back the same; the CSD gives 32 GB (C_SIZE 60872)`,
      p.rdL(R + 24) === 5 && Array.from({ length: 512 }, (_, i) => p.rdB(R + 0x500 + i) === ((i * 3) & 255)).every(Boolean) && card.mem.sector(100)[1] === 3 && ((p.rdB(R + 0x707) & 0x3F) << 16 | p.rdB(R + 0x708) << 8 | p.rdB(R + 0x709)) === 60872 && !Object.keys(p.sd.wcount).length, [p.rdL(R + 24), p.sd.wcount]);
  }
  {
    const p = new P2Sim(); p.load((await compile(src.replace('long[R] := cmd(0, 0, $95)', 'long[R] := cmd(0, 0, $00)'))).binary); p.setSd('ideal'); runOn(p, 4000);
    check('sd: CMD0 with a wrong CRC gets no answer (a card in SD mode ignores it: DO undriven, no R1 $01; it stays out of SPI mode) and a note', p.rdL(R) !== 1 && !p.sd.log.some(e => e.r >= 0) && p.sd.x.st === 'off' && p.sd.wcount.crc >= 1, [p.rdL(R), p.sd.x.st, p.sd.wcount]);
  }
  // FAT32: build -> read back; image out -> image in
  {
    const big = new Uint8Array(100000).map((_, i) => i * 7 & 255);
    const files = [{ path: 'HELLO.TXT', bytes: enc('hi') }, { path: 'readme first.txt', bytes: enc('a long name') }, { path: 'data/numbers.bin', bytes: big }, { path: 'data/sub/deep file.spin2', bytes: enc('PUB go()') }, { path: 'EMPTY.DAT', bytes: new Uint8Array(0) }];
    const card = P2Sim.sdCard(P2Sim.fatBuild(files)), v = P2Sim.fatOpen(card.mem, card.sectors);
    const same = (vv, list) => list.every(x => { const f = vv.files.find(y => y.path === x.path); return f && Buffer.from(vv.read(f)).equals(Buffer.from(x.bytes)); });
    check('sd: a card built from files (long names, folders, a 100 KB file, an empty one) is FAT32 and reads every file back the same', v && v.type === 32 && v.p0 === 8192 && same(v, files) && v.files.some(f => f.dir && f.path === 'data/sub/'), v && v.files.map(f => f.path));
    const img = P2Sim.sdToImage(card), back = P2Sim.sdFromImage(img, 'x'), v2 = P2Sim.fatOpen(back.mem, card.sectors);
    check('sd: Save image (up to the last sector with data) and Load image give the same files', v2 && same(v2, files) && img.length < 20e6, img.length);
  }
  // the flash and the card fitted together, each program in turn
  for (const timing of ['ideal', 'real']) {
    const card = P2Sim.sdCard(P2Sim.fatBuild([{ path: 'HELLO.TXT', bytes: enc('Hello from the SD card!') }])), fmem = new P2Sim.PsMem(0, null);
    let p = new P2Sim(); p.load(fbin); p.setFlash(timing, fmem); p.setSd(timing, card); runOn(p);
    const flOk = p.rdL(R) === 0xEF4018 && p.rdB(R + 16) === 0xA0 && !p.sd.log.length && !p.sd.wcount.fight && !p.fl.wcount.fight;
    p = new P2Sim(); p.load(bin); p.setFlash(timing, fmem); p.setSd(timing, card); p.wrL(R - 4, 8192); runOn(p);
    check(`sd + flash (${timing}): on the same four pins, the flash program works with the card fitted and the card program with the flash fitted - neither answers the other's traffic, no contention`,
      flOk && p.rdL(R + 20) === 0 && p.rdB(R + 0x100 + 510) === 0x55 && p.rdL(R + 24) === 5 && !p.fl.log.length && !Object.keys(p.sd.wcount).length && !p.fl.wcount.fight, [flOk, p.fl.log.length, p.sd.wcount]);
  }
  if (!ctx) return;
  // the page: manage the card before a run, run, the window, a file off the card, the card kept for the next run
  const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.addInitScript(() => { try { localStorage.removeItem('spin2.tabs'); localStorage.removeItem('spin2.sd'); } catch {} });
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2);
  const e = (fn, arg) => pg.evaluate(fn, arg), txt = () => e(() => { const x = document.querySelector('.sy-sd'); return x ? x.innerText : ''; });
  // (run until the program's last command shows in the window - CMD9 - or 30 s, then pause)
  const runText = async t => {
    const was = await e(() => spin2vp2.paused && spin2vp2.paused.clock);   // (a second run: wait for its own stop, not the last run's)
    await e(x => { editor.setText(x); const d = document.getElementById('bp-debug'); if (d.checked) d.click(); }, t);
    await e(() => document.getElementById('vp2-step').click());
    for (let i = 0; i < 150 && !(await e(w => spin2vp2.paused && spin2vp2.paused.clock !== w, was)); i++) await pg.waitForTimeout(100);
    await e(() => document.getElementById('vp2-run').click());
    for (let i = 0; i < 50 && /CMD9 SEND_CSD/.test(await txt()); i++) await pg.waitForTimeout(100);   // (the last run's list goes first)
    for (let i = 0; i < 150 && !/CMD9 SEND_CSD/.test(await txt()); i++) await pg.waitForTimeout(200);
    await e(() => document.getElementById('vp2-run').click()); await pg.waitForTimeout(700);
  };
  await e(() => document.getElementById('vp2-sd').click()); await pg.waitForTimeout(1200);
  const w0 = await txt();
  check('sd window: before any run it shows the card that will be fitted (an empty FAT32 card, 32 GB)', /Not fitted/.test(w0) && /FAT32 "P2 SD CARD"/.test(w0) && /62,333,952 sectors/.test(w0) && /files on the card · 0/.test(w0), w0.slice(0, 300));
  const [fc] = await Promise.all([pg.waitForEvent('filechooser'), e(() => document.querySelector('.sy-sd [data-sd="files"]').click())]);
  await fc.setFiles([{ name: 'HELLO.TXT', mimeType: 'text/plain', buffer: Buffer.from('Hello from the SD card!') }, { name: 'notes about the p2.txt', mimeType: 'text/plain', buffer: Buffer.from('x'.repeat(70000)) }]);
  await pg.waitForTimeout(1200);
  const w1 = await txt();
  check('sd window: Add files… puts files on the card (long names too)', /files on the card · 2/.test(w1) && /HELLO\.TXT\s+23/.test(w1) && /notes about the p2\.txt\s+70,000/.test(w1), w1.slice(0, 600));
  await e(() => { const s = document.getElementById('vp2-sdn'); s.value = 'real'; s.dispatchEvent(new Event('change')); });
  await runText(src.replace('readblock(long[R - 4], R + $300)', 'readblock(8192, R + $300)'));
  await e(() => { const i = document.querySelector('.sy-sd .sy-maddr'); i.value = '100'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); }); await pg.waitForTimeout(1000);
  const w2 = await txt();
  check('sd window: after a run - ready, the commands (ACMD41 polling as one row with a count, CMD17 / CMD24 with their blocks), no notes, sector 100 as written',
    /ready · real timing/.test(w2) && /CMD55 \+ ACMD41 SD_SEND_OP_COND × \d+/.test(w2) && /CMD24 WRITE_BLOCK\s+\$00000064\s+\$00\s+1/.test(w2) && /None so far/.test(w2) && /\$000\s+00 03 06 09 0C 0F/.test(w2), w2.slice(0, 1200));
  const [dl] = await Promise.all([pg.waitForEvent('download'), e(() => document.querySelector('.sy-sd [data-sd="get"][data-path="HELLO.TXT"]').click())]);
  check('sd window: a file\'s save takes it off the card as it is', dl.suggestedFilename() === 'HELLO.TXT' && fs.readFileSync(await dl.path(), 'utf8') === 'Hello from the SD card!', dl.suggestedFilename());
  await runText(src.replace(/  long\[R \+ 24\] := writeblock\(100, R \+ \$500\)\n  bytefill\(R \+ \$500, 0, 512\)\n/, '').replace('readblock(long[R - 4], R + $300)', 'readblock(8192, R + $300)'));
  await e(() => { const i = document.querySelector('.sy-sd .sy-maddr'); i.value = '100'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' })); }); await pg.waitForTimeout(1000);
  const w3 = await txt();
  check('sd: the card stays in the socket - the next run (no write) finds block 100 as the last run left it, and the files', !/CMD24/.test(w3) && /CMD17 READ_SINGLE_BLOCK\s+\$00000064/.test(w3) && /\$000\s+00 03 06 09/.test(w3) && /HELLO\.TXT/.test(w3), w3.slice(0, 900));
  check('sd: no page errors', !errs.length, errs);
  await pg.close();
};
if (require.main === module) (async () => {
  let pass = 0, fail = 0;
  const check = (name, ok, info) => { console.log(`  ${ok ? '✓' : '✗'} ${name}`); if (!ok) { fail++; if (info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 600)); } else pass++; };
  let browser = null, ctx = null;
  if (!process.argv.includes('--no-page')) { const { chromium } = require('playwright'); browser = await chromium.launch(); ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true }); }
  const DIST = 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html');
  try { await module.exports(ctx, DIST, check); } catch (e) { console.log(e); fail++; }
  if (browser) await browser.close();
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
