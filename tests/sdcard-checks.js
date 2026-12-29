// A real P2 board's SD card from the host (v188): the card's files (src/fatfs.js) on images in memory, checked by the
// simulator's own FAT reader; the P2 helper's card commands ("S", "D", "U") and the files through them on the
// Virtual P2's simulated card; the Board memory panel's SD section with the serial session stood in for.
// Called from run.js; also alone: node tests/sdcard-checks.js
const path = require('path');
module.exports = async function sdcardChecks(ctx, DIST, check) {
  const root = path.join(__dirname, '..');
  const F = require('../src/fatfs.js'), M = require('../src/memtool.js'), H = require('../src/memhelpers.js'), P2 = require('../src/p2sim.js');
  const te = s => new TextEncoder().encode(s), td = b => new TextDecoder().decode(b), eq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  const ioOf = (mem, n = { r: 0, w: 0 }) => ({ n, async read(s, c) { n.r += c; const o = new Uint8Array(c * 512); for (let i = 0; i < c; i++) o.set(mem.sector(s + i), i * 512); return o; },
    async write(s, b) { for (let i = 0; i * 512 < b.length; i++) { n.w++; mem.write(s + i, b.subarray(i * 512, i * 512 + 512)); } } });
  // ── FAT32 (a 32 GB card as the simulator builds it: a partition table, 32 KB clusters) ──
  {
    const mem = P2.fatBuild([{ path: 'HELLO.TXT', bytes: te('hi there') }, { path: 'logs/Run One.txt', bytes: te('first') }]), io = ioOf(mem), fs = await F.open(io), free0 = fs.info.free;
    const l0 = await fs.list(''), l1 = await fs.list('LOGS'), r0 = td(await fs.readFile('logs/run one.txt'));
    check('SD files, reading: a FAT32 card\'s folders are listed (folders first, a folder by any case of its name), a file is read by its long name, and only a few sectors of a 32 GB card are touched',
      fs.info.type === 32 && l0.map(e => e.name + (e.dir ? '/' : '')).join() === 'logs/,HELLO.TXT' && l0[1].size === 8 && l1.length === 1 && l1[0].name === 'Run One.txt' && r0 === 'first' && io.n.r < 400, { l0, l1, r0, n: io.n });
    const big = Uint8Array.from({ length: 100000 }, (_, i) => (i * 7 + 1) & 255);
    const w1 = await fs.writeFile('DATA.BIN', big), w2 = await fs.writeFile('new dir/sub/My long file name.spin2', te('x'.repeat(70))), w3 = await fs.writeFile('hello.txt', te('replaced, and longer than before'));
    for (let i = 0; i < 40; i++) await fs.writeFile('many/file number ' + i + '.txt', te('n' + i));
    await fs.writeFile('EMPTY.TXT', new Uint8Array(0));
    const v = P2.fatOpen(mem), by = Object.fromEntries(v.files.map(f => [f.path, f]));
    check('SD files, writing: a 100,000-byte file, a long name in folders that did not exist, a file replaced in place (found by another case of its name), 40 long-named files in one folder and an empty file - the simulator\'s own reader finds every one with its bytes, and the free count went down by the clusters used',
      w1.clusters === 4 && !w1.replaced && w3.replaced && eq(v.read(by['DATA.BIN']), big) && td(v.read(by['HELLO.TXT'])) === 'replaced, and longer than before' && td(v.read(by['new dir/sub/My long file name.spin2'])) === 'x'.repeat(70)
      && v.files.filter(f => /^many\/file number \d+\.txt$/.test(f.path)).length === 40 && td(v.read(by['many/file number 39.txt'])) === 'n39' && by['EMPTY.TXT'].size === 0 && by['logs/Run One.txt'] && fs.info.free === free0 - (4 + 2 + 1 + 1 + 40), { w1, w3, free: [free0, fs.info.free], files: v.files.length });
    await fs.remove('logs/Run One.txt'); await fs.remove('logs'); await fs.remove('many/file number 3.txt'); await fs.writeFile('many/x.t', te('reuse'));
    let e1 = '', e2 = ''; try { await fs.remove('new dir'); } catch (e) { e1 = e.message; } try { await fs.readFile('nothing.txt'); } catch (e) { e2 = e.message; }
    const v2 = P2.fatOpen(mem), fs2 = await F.open(ioOf(mem)), lm = await fs2.list('many');
    check('SD files, deleting: a file and then its emptied folder go, their clusters come back, a freed entry is used again; a folder that is not empty is refused, a file that is not there is said; the card opened afresh shows the same',
      !v2.files.some(f => /^logs/.test(f.path)) && !v2.files.some(f => f.path === 'many/file number 3.txt') && v2.files.some(f => f.path === 'many/x.t') && /not empty/.test(e1) && /no file/.test(e2) && lm.length === 40 && fs2.info.free === free0 - 48 + 3 - 1, { e1, e2, lm: lm.length, free: [free0, fs2.info.free] });
  }
  // ── FAT16 with no partition table (made here: 32 MB, 2 KB clusters, a fixed root of 512 entries) ──
  {
    const mem = new P2.SdMem(), tot = 65536, spc = 4, rsv = 1, fsz = 64, bs = new Uint8Array(512), dv = new DataView(bs.buffer);
    bs.set([0xEB, 0x3C, 0x90]); bs.set(te('MSDOS5.0'), 3); dv.setUint16(11, 512, true); bs[13] = spc; dv.setUint16(14, rsv, true); bs[16] = 2; dv.setUint16(17, 512, true); dv.setUint16(19, 0, true); bs[21] = 0xF8; dv.setUint16(22, fsz, true); dv.setUint32(32, tot, true);
    bs[38] = 0x29; bs.set(te('SMALL CARD '), 43); bs.set(te('FAT16   '), 54); bs[510] = 0x55; bs[511] = 0xAA; mem.write(0, bs);
    for (const f of [rsv, rsv + fsz]) { const b = new Uint8Array(512); b.set([0xF8, 0xFF, 0xFF, 0xFF]); mem.write(f, b); }
    const fs = await F.open(ioOf(mem)), data = Uint8Array.from({ length: 5000 }, (_, i) => (i * 3) & 255);
    await fs.writeFile('A.BIN', data); await fs.writeFile('Notes/second note.txt', te('two')); await fs.writeFile('A.BIN', data.subarray(0, 100));
    const v = P2.fatOpen(mem), by = Object.fromEntries(v.files.map(f => [f.path, f])), back = await fs.readFile('a.bin');
    const f2 = (mem.sector(rsv + fsz)), f1 = mem.sector(rsv);
    check('SD files, FAT16: on a card without a partition table - a file in the fixed root, a long name in a new folder, a file made shorter - read back right by both readers, and the two copies of the FAT are the same',
      fs.info.type === 16 && fs.info.label === 'SMALL CARD' && v && v.type === 16 && eq(v.read(by['A.BIN']), data.subarray(0, 100)) && td(v.read(by['Notes/second note.txt'])) === 'two' && eq(back, data.subarray(0, 100)) && eq(f1, f2) && f1.subarray(4).some(x => x), { type: fs.info.type, files: v && v.files.map(f => f.path) });
    const ex = new P2.SdMem(), xb = new Uint8Array(512); xb.set(te('EXFAT   '), 3); xb[510] = 0x55; xb[511] = 0xAA; ex.write(0, xb);
    let m1 = '', m2 = ''; try { await F.open(ioOf(ex)); } catch (e) { m1 = e.message; } try { await F.open(ioOf(new P2.SdMem())); } catch (e) { m2 = e.message; }
    check('SD files: an exFAT card and a card with no file system are each said to be so', /exFAT/.test(m1) && /No FAT volume/.test(m2), [m1, m2]);
  }
  // ── the helper's card commands on the Virtual P2 (its simulated 32 GB card, real timing), the flash beside it ──
  {
    const card = P2.sdCard(P2.fatBuild([{ path: 'HELLO.TXT', bytes: te('hi there') }]), undefined, 't');
    const v = require('./lib/p2-vport.js')(root, M.p2Image(H.p2, 2000000), 'real', card);
    await M.hello(v, 100, 5); const id0 = await M.p2Id(v), c = await M.sdInit(v), mbr = await M.sdRead(v, 0, 2), far = await M.sdRead(v, 8190, 40);
    const blk = Uint8Array.from({ length: 1024 }, (_, k) => (k * 9 + 1) & 255); await M.sdWrite(v, 5000, blk);
    const back = await M.sdRead(v, 5000, 2), id1 = await M.p2Id(v), fl = await M.p2Read(v, 0, 16), again = await M.sdRead(v, 5000, 2);
    check('P2 helper, the SD card on the Virtual P2: "S" starts it (SDHC, 62,333,952 sectors from its CSD), sectors are read (40 in two requests) and two written and read back; the flash still answers after the card was used, and the card after the flash',
      c.kind === 2 && c.sectors === 62333952 && mbr[510] === 0x55 && mbr[450] === 0x0C && eq(far.subarray(1024, 1536), card.mem.sector(8192)) && eq(card.mem.sector(5000), blk.subarray(0, 512)) && eq(card.mem.sector(5001), blk.subarray(512))
      && eq(back, blk) && id0.id.join() === id1.id.join() && id1.bytes === 1 << 24 && fl.every(x => x === 0xFF) && eq(again, blk), { c: [c.kind, c.sectors], id1 });
    // a sector with a wrong sum is refused; a read past the card's end comes back failed
    await v.write(Uint8Array.of(0x55, 0x88, 0x13, 0, 0, ...new Uint8Array(512).fill(3), 0)); const e1 = await v.read(1, 300);
    let e2 = ''; try { await M.sdRead(v, 62333952, 1); } catch (e) { e2 = e.message; }
    const fs = await F.open({ read: (s, n) => M.sdRead(v, s, n), write: (s, b) => M.sdWrite(v, s, b) });
    await fs.writeFile('From Host/note.txt', te('written through the helper')); const l = await fs.list('From Host'), rb = td(await fs.readFile('HELLO.TXT'));
    const seen = P2.fatOpen(card.mem), f = seen.files.find(x => x.path === 'From Host/note.txt'); await M.exit(v);
    check('P2 helper, the SD card: a sector whose sum is wrong is answered "E" and not written, a read past the card\'s end fails; a file written through the helper into a new folder is on the simulated card, and a file is read off it',
      e1[0] === 0x45 && eq(card.mem.sector(5000), blk.subarray(0, 512)) && /failed three times/.test(e2) && l.length === 1 && l[0].size === 26 && rb === 'hi there' && f && td(seen.read(f)) === 'written through the helper', { e1: e1[0], e2, l });
  }
  // ── the panel's SD section, the serial session stood in for (an image in the page, the real FatFs over it) ──
  const pg = await ctx.newPage(); const perr = []; pg.on('pageerror', e => perr.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2download && window.spin2download.mem && window.FatFs && window.MemTool);
  const img = P2.fatBuild([{ path: 'README.TXT', bytes: te('read me') }, { path: 'Logs/day 1.txt', bytes: te('monday') }]);
  const pages = [...img.pages].map(([k, p]) => [k, Array.from(p.b)]);
  const e = (fn, arg) => pg.evaluate(fn, arg), info = () => e(() => document.getElementById('mem-sd-info').textContent), rows = () => e(() => [...document.querySelectorAll('#mem-sd-dir .sdr')].map(r => r.querySelector('.sdn') ? r.querySelector('.sdn').textContent + (r.querySelector('.sds') ? r.querySelector('.sds').textContent : '') + (r.querySelector('.sdg') ? '[' + r.querySelector('.sdg').textContent + ']' : '') : r.textContent));
  await e(pages => { const store = new Map(pages.map(([k, b]) => [k, Uint8Array.from(b)])); window.__sdstore = store; window.__saved = []; window.spin2saveFile = (name, bytes) => window.__saved.push([name, bytes.length, new TextDecoder().decode(bytes.subarray(0, 40))]);
    const sec = s => { const p = store.get(Math.floor(s / 8)); return p ? p.subarray((s % 8) * 512, (s % 8) * 512 + 512) : new Uint8Array(512); };
    const read = async (s, n) => { const o = new Uint8Array(n * 512); for (let i = 0; i < n; i++) o.set(sec(s + i), i * 512); return o; };
    const write = async (s, b) => { for (let i = 0; i * 512 < b.length; i++) { const k = Math.floor((s + i) / 8); if (!store.has(k)) store.set(k, new Uint8Array(4096)); store.get(k).set(b.subarray(i * 512, i * 512 + 512), ((s + i) % 8) * 512); } };
    const mem = { supported: true, sd: async (say, fn) => { say('Starting'); return fn({ card: { kind: 2, sectors: 62333952 }, baud: 2000000, read, write, fs: () => FatFs.open({ read, write }) }); } };
    Object.defineProperty(window.spin2download, 'mem', { value: mem, configurable: true }); document.getElementById('tb-boardmem').click(); }, pages);
  await e(() => document.getElementById('mem-sd-list').click()); await pg.waitForFunction(() => document.querySelectorAll('#mem-sd-dir .sdr').length >= 2);
  const r0 = await rows(), i0 = await info();
  await e(() => document.querySelector('#mem-sd-dir .sdr[data-n="Logs"] .sdn').click()); await pg.waitForFunction(() => document.getElementById('mem-sd-path').value === '/Logs');
  const r1 = await rows();
  await e(() => document.querySelector('#mem-sd-dir .sdr[data-n="day 1.txt"] .sdg').click()); await pg.waitForFunction(() => window.__saved.length === 1);
  const saved = await e(() => window.__saved[0]);
  check('Board memory, the SD card\'s files: Show files lists the root (folders first, sizes) and says the card\'s size, format and free space; a folder opens when clicked (with ".." above); a file\'s "Save to this computer..." button copies it off the card (v191: the button says so; a click on the name did and does)',
    r0.length === 2 && /Logs\//.test(r0[0]) && /README\.TXT7 B\[Save to this computer…\]/.test(r0[1]) && /\[Open\]/.test(r0[0]) && /\/: 2 entries · 29\.72 GB card, FAT32 "P2 SD CARD", .* free/.test(i0) && r1.length === 2 && /\.\./.test(r1[0]) && /day 1\.txt.*6 B/.test(r1[1]) && saved[0] === 'day 1.txt' && saved[2] === 'monday' && !perr.length, { r0, i0, r1, saved, perr });
  const [fc] = await Promise.all([pg.waitForEvent('filechooser'), e(() => document.getElementById('mem-sd-put').click())]);
  await fc.setFiles([{ name: 'New capture.csv', mimeType: 'text/plain', buffer: Buffer.from('a,b,c\n1,2,3\n') }, { name: 'B.BIN', mimeType: 'application/octet-stream', buffer: Buffer.alloc(40000, 5) }]);
  await pg.waitForFunction(() => /2 files/.test(document.getElementById('mem-sd-info').textContent), null, { timeout: 15000 });
  const r2 = await rows(), i2 = await info();
  await e(() => document.querySelector('#mem-sd-dir .sdr[data-n="day 1.txt"] .sdx').click()); await pg.waitForFunction(() => /deleted/.test(document.getElementById('mem-sd-info').textContent));
  const r3 = await rows(), i3 = await info();
  const after = await e(() => [...window.__sdstore].map(([k, b]) => [k, Array.from(b)]));
  const m2 = new P2.SdMem(); for (const [k, b] of after) m2.pages.set(k, { b: Uint8Array.from(b), o: m2.own }); const v3 = P2.fatOpen(m2), paths = v3.files.map(f => f.path).sort().join();
  check('Board memory, the SD card\'s files: Put files writes the chosen files into the folder shown (the list then has them); a file\'s x deletes it; the card afterwards holds exactly what it should',
    r2.length === 4 && /2 files \(40,012 bytes\) written to \/Logs/.test(i2) && r3.length === 3 && /\/Logs\/day 1\.txt deleted/.test(i3) && paths === 'Logs/,Logs/B.BIN,Logs/New capture.csv,README.TXT' && td(v3.read(v3.files.find(f => f.path === 'Logs/New capture.csv'))) === 'a,b,c\n1,2,3\n' && !perr.length, { r2, i2, r3, i3, paths, perr });
  // sectors
  await e(() => { window.__saved = []; document.getElementById('mem-sd-from').value = '8192'; document.getElementById('mem-sd-count').value = '3'; document.getElementById('mem-sd-rd').click(); });
  await pg.waitForFunction(() => window.__saved.length === 1); const sv = await e(() => window.__saved[0]), i4 = await info();
  await e(() => { document.getElementById('mem-sd-from').value = '4000'; });
  const [fc2] = await Promise.all([pg.waitForEvent('filechooser'), e(() => document.getElementById('mem-sd-wr').click())]);
  await fc2.setFiles({ name: 'raw.bin', mimeType: 'application/octet-stream', buffer: Buffer.alloc(700, 9) });
  await pg.waitForFunction(() => /raw\.bin/.test(document.getElementById('mem-sd-info').textContent)); const i5 = await info();
  const at = await e(() => { const p = window.__sdstore.get(500); return [p[0], p[699], p[700], p[1023]]; });
  check('Board memory, the SD card\'s sectors: Read to a file saves the sectors asked for (3 from 8192: sd-sectors.img, 1,536 bytes); Write a file there writes whole sectors from the one given (700 bytes: two sectors, the rest zeros) and reports the read-back',
    sv[0] === 'sd-sectors.img' && sv[1] === 1536 && /Sectors 8,192 \.\. 8,194 read into sd-sectors\.img/.test(i4) && /raw\.bin written to sectors 4,000 \.\. 4,001 and read back the same/.test(i5) && at.join() === '9,9,0,0' && !perr.length, { sv, i4, i5, at, perr });
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1500, height: 950 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got).slice(0, 1500))); };
  try { await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); } finally { await b.close(); }
  console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
})();
