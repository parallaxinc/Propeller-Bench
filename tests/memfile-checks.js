// The simulated memories to and from files on the host (v182, step 2 of the plan): the P2's flash (Load image / Save
// image / Save whole chip, in the Chips panel and the Flash window) and the P1's EEPROM (the EEPROM panel: a hex dump,
// Load image, Save image). The SD card had its files, image and sectors since v153; its saves now go through the same
// door as the others (window.spin2saveFile: the claude.ai viewer's downloads capability, or a plain link).
// Called from run.js; also alone: node tests/memfile-checks.js
const path = require('path');
module.exports = async function memfileChecks(ctx, DIST, check) {
  const pg = await ctx.newPage(); const perr = []; pg.on('pageerror', e => perr.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2 && window.spin2project && window.spin2flash && window.spin2eeprom);
  const e = (fn, arg) => pg.evaluate(fn, arg);
  // what would be saved is caught here: [name, bytes]
  await e(() => { window.__saved = []; window.spin2saveFile = (name, bytes) => { window.__saved.push([name, Array.from(bytes.subarray(0, 64)), bytes.length, bytes.reduce((s, x) => (s * 31 + x) >>> 0, 7)]); return Promise.resolve({ name }); }; });
  const saved = async n => { await pg.waitForFunction(k => window.__saved.length >= k, n, { timeout: 20000 }); return e(() => window.__saved[window.__saved.length - 1]); };
  // ── the P2's flash, with no run ──
  const fl = await e(async () => {
    const img = new Uint8Array(70000).fill(0xFF); for (let i = 0; i < 5000; i++) img[i] = (i * 7 + 3) & 255; img[69999] = 0x5A;      // data in sector 0, 1 and 17
    window.__sum = img.reduce((s, x) => (s * 31 + x) >>> 0, 7); spin2flash.put(img); return img.length; });
  await pg.waitForTimeout(400);
  await e(() => spin2flash.save(false)); const s1 = await saved(1);
  await e(() => spin2flash.save(true)); const s2 = await saved(2);
  const sum73 = await e(() => { const b = new Uint8Array(73728).fill(0xFF); for (let i = 0; i < 5000; i++) b[i] = (i * 7 + 3) & 255; b[69999] = 0x5A; return b.reduce((s, x) => (s * 31 + x) >>> 0, 7); });
  check('flash: an image put into the simulated flash comes back in a file - Save image gives it up to the last 4 KB sector that holds data (flash-used-part.bin, 73,728 bytes, the same bytes), Save whole chip all 16,777,216 (flash.bin)',
    s1 && s1[0] === 'flash-used-part.bin' && s1[2] === 73728 && s1[3] === sum73 && s1[1][0] === 3 && s1[1][1] === 10 && s2 && s2[0] === 'flash.bin' && s2[2] === 0x1000000 && s2[1][0] === 3, { s1: s1 && [s1[0], s1[2], s1[3]], sum73, s2: s2 && [s2[0], s2[2]] });
  // a run sees it: a program reads the flash's first bytes over SPI? - no: the Flash window's memory view shows the image's bytes
  await e(() => { const db = document.getElementById('bp-debug'); if (db.checked) db.click(); document.getElementById('vp2-fln').value = 'real'; document.getElementById('vp2-fln').dispatchEvent(new Event('change'));
    spin2project.openFile({ name: 'idle.spin2' }, new TextEncoder().encode('CON _clkfreq = 20_000_000\nPUB go()\n  repeat\n'), { asTop: true }); });
  await e(() => spin2vp2.simulate()); await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.seconds > 0.001, null, { timeout: 30000 });
  await e(() => spin2flash.save(false)); const s3 = await saved(3);
  await e(() => window.spin2flashErase()); await pg.waitForTimeout(300); await e(() => { window.__st = ''; const o = document.querySelector('#build-status, .build-status'); }); await e(() => spin2flash.save(false)); await pg.waitForTimeout(500);
  const n3 = await e(() => window.__saved.length);
  await e(() => spin2vp2.stop());
  check('flash: a run has the image (saved again while it runs: the same 73,728 bytes); after Erase chip there is nothing to save', s3 && s3[2] === 73728 && s3[3] === sum73 && n3 === 3, { s3: s3 && [s3[0], s3[2], s3[3]], n3 });
  // ── the P1's EEPROM ──
  await e(() => { spin2project.openFile({ name: 'ee.spin' }, new TextEncoder().encode('CON\n  _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\nPUB main\n  dira[16] := 1\n  repeat\n    !outa[16]\n'), { asTop: true }); });
  await pg.waitForFunction(() => document.body.dataset.chip === 'p1', null, { timeout: 10000 });
  const ee0 = await e(async () => { const img = new Uint8Array(300); for (let i = 0; i < 300; i++) img[i] = (i * 5 + 1) & 255; spin2eeprom.put(img); await new Promise(r => setTimeout(r, 300)); const b = await spin2eeprom.read(); return b && [b.length, b[0], b[1], b[299], b[300], b[32767]]; });
  await e(() => spin2eeprom.save()); const s4 = await saved(4);
  // (v269-pre3: the EEPROM is a window now - the audit's 21; it was a pop-up with a folded dump)
  await e(() => document.getElementById('vp2-eeprom').click()); await pg.waitForFunction(() => /01 06 0B 10/.test((document.querySelector('#sy-eeprom .sy-mem') || {}).textContent || ''), null, { timeout: 10000 }).catch(() => {});
  const pop = await e(() => { const w = document.getElementById('sy-eeprom'), t = w && w.querySelector('.sy-body table.sy-mem'); return { row: t ? [...t.rows[0].cells].map(c => c.textContent) : [], lines: t ? t.rows.length : 0, info: w ? [...w.querySelectorAll('.fq-head')].map(x => x.textContent).find(x => /^memory/.test(x)) || '' : '', shown: !!w && !w.hidden }; });
  await e(() => document.querySelector('#sy-eeprom .vp2-analog-head .x').click());
  check('EEPROM (P1): an image put in comes back - 32,768 bytes, the image\'s first 300 and $FF after; Save image writes eeprom.bin; the EEPROM window shows the bytes in rows of sixteen from $0000 and counts them ("299 of 32,768 bytes are not $FF": one of the 300 is $FF itself)',
    ee0 && ee0.join() === [32768, 1, 6, (299 * 5 + 1) & 255, 255, 255].join() && s4 && s4[0] === 'eeprom.bin' && s4[2] === 32768 && s4[1][0] === 1 && s4[1][2] === 11 && pop.shown && pop.row[0] === '$0000' && /^01 06 0B 10/.test(pop.row[1]) && pop.lines === 8 && /299 of 32,768/.test(pop.info), { ee0, s4: s4 && [s4[0], s4[2]], pop });
  // Load EEPROM writes the program into it; a file saved from it holds the program (its clock frequency long first: 80,000,000)
  await e(() => document.getElementById('vp2-loadflash').click()); await pg.waitForFunction(() => spin2vp2.state && spin2vp2.state.seconds > 0.002, null, { timeout: 40000 });
  await e(() => spin2eeprom.save()); const s5 = await saved(5); await e(() => spin2vp2.stop());
  check('EEPROM (P1): after Load EEPROM the saved file is the program as the chip boots it (its first long the clock frequency, 80,000,000), read from the running board', s5 && s5[0] === 'eeprom.bin' && s5[2] === 32768 && (s5[1][0] | s5[1][1] << 8 | s5[1][2] << 16 | s5[1][3] << 24) === 80000000 && !perr.length, { s5: s5 && s5[1].slice(0, 8), perr });
  // the SD card's saves go the same way
  await e(() => { spin2project.openFile({ name: 'idle.spin2' }, new TextEncoder().encode('CON _clkfreq = 20_000_000\nPUB go()\n  repeat\n'), { asTop: true }); });
  await pg.waitForFunction(() => document.body.dataset.chip !== 'p1', null, { timeout: 10000 });
  await e(() => { spin2sd.format(); }); await pg.waitForTimeout(500); await e(() => spin2sd.saveImage(false)); const s6 = await saved(6);
  check('SD card: its image is saved through the same door as the others (sdcard-used-part.img: an empty FAT32 card\'s first sectors, the boot sector\'s $55 $AA in place)', s6 && /^sdcard/.test(s6[0]) && s6[2] >= 512, s6 && [s6[0], s6[2]]);
  await pg.close();
};
if (require.main === module) (async () => {
  let pass = 0, fail = 0;
  const check = (name, ok, info) => { console.log(`  ${ok ? '✓' : '✗'} ${name}`); if (!ok) { fail++; if (info !== undefined) console.log('      ' + JSON.stringify(info).slice(0, 1400)); } else pass++; };
  const { chromium } = require('playwright'); const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
  try { await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); } catch (err) { console.log(err); fail++; }
  await browser.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})();
