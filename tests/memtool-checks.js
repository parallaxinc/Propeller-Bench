// A real board's memories from the host (v183, step 2b of the plan): the P1 helper (bench/mem/p1mem.spin, in the app
// as src/memhelpers.js) and the host's side (src/memtool.js), run against the Virtual P1 through a serial port made
// of its pins (tests/lib/p1-vport.js); the embedded helper against a fresh compile; the EEPROM panel's real-board
// buttons with the serial session stood in for (a page cannot be given a serial port here: the session itself -
// download.js withP1Mem, the ROM's booter then MemTool on Web Serial - is checked by hand on a board).
// Called from run.js; also alone: node tests/memtool-checks.js
const fs = require('fs'), path = require('path');
module.exports = async function memtoolChecks(ctx, DIST, check) {
  const root = path.join(__dirname, '..');
  const gen = await require('../tools/gen-memhelpers.js')(), M = require('../src/memtool.js'), H = require('../src/memhelpers.js');
  check('memory helpers: src/memhelpers.js, tools/p1mem.binary and tools/p2mem.binary are what bench/mem/p1mem.spin and p2mem.spin2 compile to now (node tools/gen-memhelpers.js), the P1 helper one cog of code, the P2 helper a cog and some hub code',
    fs.readFileSync(path.join(root, 'src', 'memhelpers.js'), 'utf8') === gen.js && fs.readFileSync(path.join(root, 'tools', 'p1mem.binary')).equals(gen.p1) && Buffer.from(H.p1).equals(gen.p1) && gen.p1.length < 2048
    && fs.readFileSync(path.join(root, 'tools', 'p2mem.binary')).equals(gen.p2) && Buffer.from(H.p2).equals(gen.p2) && gen.p2.length < 4096, [gen.p1.length, gen.p2.length]);
  const rom = new Uint8Array(fs.readFileSync(path.join(__dirname, 'p1rtl', 'p1rom.bin')));
  const port = require('./lib/p1-vport.js')(root, rom, H.p1);
  const pat = i => (i * 13 + (i >> 8)) & 255;
  for (let i = 0; i < 32768; i++) port.p.eeprom.mem[i] = pat(i);
  const hi = await M.hello(port, 100, 5);
  const r = await M.p1Read(port, 0x100, 300);
  check('P1 helper on the Virtual P1: it answers "V" (P1, version 2, 80 MHz) and a read of 300 bytes at $100 gives the EEPROM\'s',
    hi.chip === 'P1' && hi.version === 2 && hi.clkfreq === 80e6 && r.every((x, i) => x === pat(0x100 + i)), hi);
  const data = Uint8Array.from({ length: 150 }, (_, i) => 200 - i);
  await M.p1Write(port, 0x7010, data);
  const ee = port.p.eeprom.mem; let kept = true; for (let i = 0; i < 32768; i++) if ((i < 0x7010 || i >= 0x7010 + 150) && ee[i] !== pat(i)) kept = false;
  check('P1 helper: 150 bytes written at $7010 (three pages, the first and last in part) are in the EEPROM and every other byte is as it was',
    data.every((x, i) => ee[0x7010 + i] === x) && kept);
  // a page with a wrong sum is refused and nothing is written
  const page = new Uint8Array(64).fill(0x11); await port.write(Uint8Array.of(0x57, 0, 0x60, 0, 0, ...page, 0x40)); const ans = await port.read(1, 300);      // (the page's own sum, without the address's bytes: an address that arrived wrong is caught the same way)
  await port.write(Uint8Array.of(0x57, 0, 0x60, 0, 0x80, ...page, 0x20)); const dry = await port.read(1, 300);
  check('P1 helper: a page whose sum is wrong (it must cover the address) is answered "E" and not written; with bit 31 of the address and the right sum it is answered "K" and writes nothing', ans[0] === 0x45 && dry[0] === 0x4B && ee[0x6000] === pat(0x6000) && ee[0x603F] === pat(0x603F), [ans[0], dry[0]]);
  // the fastest rate that proves itself: 3 Mbaud is 27 clocks a bit (not tried: under 34), 2 Mbaud holds
  const notes = [], starts0 = port.starts;
  const s = await M.p1Open(port, async () => port.restart(), { note: (b, ok) => notes.push(b + ':' + ok) });
  await M.p1Write(port, 0x7100, data.subarray(0, 64), undefined, s.baud);
  const q = await M.p1Read(port, 0x7000, 512, undefined, s.baud);      // (read through the helper: the EEPROM's write cycle is over by then)
  check('P1 helper, rates: 3 Mbaud is not tried at 80 MHz (27 clocks a bit), 2 M proves itself at the first go and is used - one load - a read and a write at it are right, and the proof wrote nothing',
    s.baud === 2000000 && notes.join(' ') === '2000000:true' && port.starts === starts0 + 1 && port.baud === 2000000 && q[0x10] === 200 && q[0x0F] === pat(0x700F) && q[0xFF] === pat(0x70FF) && q[0x140] === pat(0x7140)
    && data.subarray(0, 64).every((x, i) => q[0x100 + i] === x) && port.p.eeprom.mem[0x7FC0] === pat(0x7FC0), { baud: s.baud, notes, starts: port.starts - starts0, pb: port.baud, q10: q[0x10] });
  // a rate remembered is the only one tried; 115200 remembered: none is
  const s2 = await M.p1Open(port, async () => port.restart(), { prefer: 115200 }), s3 = await M.p1Open(port, async () => port.restart(), { prefer: 1000000 });
  await M.exit(port);
  check('P1 helper: with a remembered rate only that one is tried (115,200: none; 1 M: used); "X" is answered', s2.baud === 115200 && s3.baud === 1000000 && port.baud === 1000000, [s2.baud, s3.baud]);
  // ── the P2's helper on the Virtual P2: its simulated W25Q128 on P58..P61, real timing ──
  {
    const img = M.p2Image(H.p2, 2000000), raw = M.p2Image(H.p2, 1000000);
    const v = require('./lib/p2-vport.js')(root, img), fp = i => (i * 7 + 3) & 255;
    for (let i = 0; i < 9000; i++) v.mem.set(i, fp(i));
    const h2 = await M.hello(v, 100, 5), id = await M.p2Id(v), rd = await M.p2Read(v, 0x100, 600);
    check('P2 helper on the Virtual P2: it answers "V" (P2, 200 MHz), gives the flash\'s ID (EF 40 18: 16 MB) and a read of 600 bytes at $100 gives the flash\'s; the image carries the host\'s rate in its one long of 2,000,000',
      h2.chip === 'P2' && h2.clkfreq === 200e6 && id.id.join() === '239,64,24' && id.bytes === 1 << 24 && rd.every((x, i) => x === fp(0x100 + i)) && img.length === H.p2.length && M.firstDiff(img, H.p2) < 0 && [...raw].filter((x, i) => x !== H.p2[i]).length > 0, { h2, id });
    const d2 = Uint8Array.from({ length: 700 }, (_, i) => (i * 5 + 1) & 255);
    const w1 = await M.p2Write(v, 0x1F80, d2), back = await M.p2Read(v, 0x1000, 0x2000);
    let kept = true; for (let i = 0; i < 0x2000; i++) { const a = 0x1000 + i, want = a >= 0x1F80 && a < 0x1F80 + 700 ? d2[a - 0x1F80] : a < 9000 ? fp(a) : 0xFF; if (back[i] !== want) kept = false; }
    const w2 = await M.p2Write(v, 0x1F80, d2), w3 = await M.p2Write(v, 0x100000, d2.subarray(0, 300)), b3 = await M.p2Read(v, 0x100000, 300);
    check('P2 helper, writing: 700 bytes across two sectors that hold data - both erased, their pages programmed, every other byte of them as it was; the same bytes again touch nothing; into a blank part nothing is erased',
      w1.erased === 2 && w1.programmed > 2 && kept && w2.erased === 0 && w2.programmed === 0 && w2.same === 2 && w3.erased === 0 && w3.programmed === 2 && b3.every((x, i) => x === d2[i]), { w1, w2, w3, kept });
    // a page with a wrong sum, a rehearsal, an erase with a wrong sum: nothing is done
    const pg256 = new Uint8Array(256).fill(0x22), s8 = b => b.reduce((t, x) => t + x, 0) & 255;
    await v.write(Uint8Array.of(0x57, 0, 0, 0x20, 0, ...pg256, s8(pg256))); const e1 = await v.read(1, 300);                          // (the sum without the address's $20)
    await v.write(Uint8Array.of(0x57, 0, 0, 0x20, 0x80, ...pg256, (s8(pg256) + 0xA0) & 255)); const e2 = await v.read(1, 300);       // a rehearsal
    await v.write(Uint8Array.of(0x45, 0, 0x10, 0, 0, 0x20, 0x31)); const e3 = await v.read(1, 300);                                  // an erase of sector 1, sum wrong
    const still = await M.p2Read(v, 0x1000, 16), blank = await M.p2Read(v, 0x200000, 16); await M.exit(v);
    check('P2 helper: a page whose sum is wrong is answered "E", a rehearsal (bit 31 of the address) "K", an erase whose sum is wrong "E" - and none of them changes the flash',
      e1[0] === 0x45 && e2[0] === 0x4B && e3[0] === 0x45 && still.every((x, i) => x === fp(0x1000 + i)) && blank.every(x => x === 0xFF), [e1[0], e2[0], e3[0]]);
  }
  // ── the panel ──
  const pg = await ctx.newPage(); const perr = []; pg.on('pageerror', e => perr.push(e.message));
  await pg.goto(DIST); await pg.waitForFunction(() => window.editor && window.spin2vp2 && window.spin2eeprom && window.spin2download && window.spin2download.mem && window.MemTool && window.MemHelpers);
  const e = (fn, arg) => pg.evaluate(fn, arg);
  const info = () => e(() => document.getElementById('vp2-ee-real-info').textContent);
  // the tools are reached from the toolbar with no simulation started (v187)
  const where = await e(() => { const $ = id => document.getElementById(id), vis = el => !!el && el.getClientRects().length > 0; const o = { bar: vis($('vp2')), before: vis($('vp2-fl-rd')) };
    $('tb-boardmem').click(); o.fl = vis($('vp2-fl-rd')) && vis($('vp2-fl-wr')) && vis($('vp2-fl-vf')) && vis($('vp2-fl-pull')) && vis($('vp2-fl-push')); o.ee = vis($('vp2-ee-rd')) && vis($('vp2-ee-wr')) && vis($('vp2-ee-vf')) && vis($('vp2-ee-pull')) && vis($('vp2-ee-push'));
    o.inSim = !!$('vp2-chips-pop').querySelector('#vp2-fl-rd') || !!$('vp2-eeprom-pop') || !!document.querySelector('#sy-eeprom #vp2-ee-rd'); o.w = $('mem-pop').offsetWidth; return o; });
  check('Board memory: the real boards\' tools open from the toolbar\'s "Board memory..." button with no simulation started (the Virtual P2 bar is not showing) - the P2 flash\'s four buttons and the P1 EEPROM\'s five; they are no longer inside the simulator\'s Chips and EEPROM panels',
    !where.bar && !where.before && where.fl && where.ee && !where.inSim && where.w <= 650, where);
  const out = await e(async () => {
    const wait = ms => new Promise(r => setTimeout(r, ms)), $ = id => document.getElementById(id), o = {};
    window.__saved = []; window.spin2saveFile = (name, bytes) => window.__saved.push([name, bytes.length, bytes[5]]);
    const board = new Uint8Array(65536).fill(0xFF); for (let i = 0; i < 40000; i++) board[i] = (i * 7) & 255;
    const calls = []; window.__calls = calls;
    const mem = { supported: true,
      p1Read: async (n, say) => { calls.push('read ' + n); say('Reading'); return { bytes: board.slice(0, n), baud: 2000000, ms: 420, clkfreq: 80e6 }; },
      p1Write: async (b, say, opt = {}) => { calls.push((opt.write === false ? 'compare ' : 'write ') + b.length); let diff = -1, count = 0;
        if (opt.write !== false) board.set(b); else for (let i = 0; i < b.length; i++) if (board[i] !== b[i]) { if (diff < 0) diff = i; count++; }
        return { baud: 2000000, ms: 900, diff, count, has: diff >= 0 ? board[diff] : 0, clkfreq: 80e6 }; } };
    Object.defineProperty(window.spin2download, 'mem', { value: mem, configurable: true });
    o.helper = window.MemHelpers.p1.length;
    $('vp2-ee-size').value = '65536'; $('vp2-ee-rd').click(); await wait(200); o.rd = [window.__saved[0], $('vp2-ee-real-info').textContent];
    $('vp2-ee-pull').click(); await wait(600); o.pull = $('vp2-ee-real-info').textContent; const v = await window.spin2eeprom.read(); o.v = [v.length, v[5], v[32767]];
    const mine = new Uint8Array(32768).fill(0xFF); mine.set([1, 2, 3, 4, 5, 6]); window.spin2eeprom.put(mine); await wait(300);
    $('vp2-ee-push').click(); await wait(600); o.push = [$('vp2-ee-real-info').textContent, board[5], board[32767], board[32768]];
    o.calls = calls.slice(); o.err = $('vp2-ee-real-info').classList.contains('err');
    return o; });
  check('EEPROM panel, a real P1: Read to a file saves what the board gave (64 KB chosen: eeprom-board.bin, 65,536 bytes) and says how long at what rate; Board -> Virtual P1 puts the board\'s 32 KB into the simulated EEPROM; Virtual P1 -> board writes the simulated one and reports the comparison',
    out.helper === gen.p1.length && out.rd[0] && out.rd[0][0] === 'eeprom-board.bin' && out.rd[0][1] === 65536 && out.rd[0][2] === 35 && /Read 65,536 bytes into eeprom-board\.bin \(0\.4 s at 2,000,000 baud\)/.test(out.rd[1])
    && /now in the Virtual P1/.test(out.pull) && out.v[0] === 32768 && out.v[1] === 35 && out.v[2] === ((32767 * 7) & 255)
    && /holds the same 32,768 bytes/.test(out.push[0]) && out.push[1] === 6 && out.push[2] === 0xFF && out.push[3] === ((32768 * 7) & 255) && out.calls.join(',') === 'read 65536,read 32768,write 32768' && !out.err && !perr.length, { out, perr });
  // a file: written, and compared (a difference is said with its place)
  const pick = async (id, bytes, name) => { const [fc] = await Promise.all([pg.waitForEvent('filechooser'), pg.evaluate(i => document.getElementById(i).click(), id)]); await fc.setFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) }); await pg.waitForTimeout(500); };
  await e(() => { document.getElementById('vp2-eeprom').click(); });
  await pick('vp2-ee-wr', Uint8Array.from({ length: 1000 }, (_, i) => 255 - (i & 127)), 'prog.eeprom'); const w = await info();
  const other = Uint8Array.from({ length: 1000 }, (_, i) => 255 - (i & 127)); other[700] = 0; other[701] = 0;
  await pick('vp2-ee-vf', other, 'other.bin'); const c = await info(), cerr = await e(() => document.getElementById('vp2-ee-real-info').classList.contains('err'));
  await pick('vp2-ee-vf', new Uint8Array(70000), 'big.bin'); const big = await info();
  check('EEPROM panel, a real P1: Write a file writes its bytes and reports the read-back; Compare with a file names how many bytes differ and where the first is; a file over 64 KB is refused',
    /prog\.eeprom written: the board's EEPROM holds the same 1,000 bytes/.test(w) && /other\.bin: the board's EEPROM DIFFERS in 2 bytes, first at \$02BC \(it has \$C3\)/.test(c) && cerr && /over 64 KB/.test(big) && !perr.length, { w, c, big, perr });
  // ── the Chips panel's real-P2 row, the serial session stood in for ──
  const f2 = await e(async () => {
    const wait = ms => new Promise(r => setTimeout(r, ms)), $ = id => document.getElementById(id), o = {};
    window.__saved = []; window.spin2saveFile = (name, bytes) => window.__saved.push([name, bytes.length, bytes[5]]);
    const board = new Uint8Array(1 << 24).fill(0xFF); for (let i = 0; i < 70000; i++) board[i] = (i * 3) & 255;
    const calls = [], flash = { id: [0xEF, 0x70, 0x18], bytes: 1 << 24, sr1: 0 };
    const mem = { supported: true,
      p2Read: async (n, say) => { calls.push('read ' + n); say('Reading'); return { bytes: board.slice(0, n || board.length), baud: 2000000, ms: 5300, flash }; },
      p2Write: async (b, say, opt = {}) => { calls.push((opt.write === false ? 'compare ' : 'write ') + b.length); let diff = -1, count = 0;
        if (opt.write !== false) board.set(b); else for (let i = 0; i < b.length; i++) if (board[i] !== b[i]) { if (diff < 0) diff = i; count++; }
        return { baud: 2000000, ms: 900, diff, count, has: diff >= 0 ? board[diff] : 0, did: opt.write === false ? null : { erased: 1, programmed: 4, same: 0 }, flash }; } };
    Object.defineProperty(window.spin2download, 'mem', { value: mem, configurable: true });
    o.helper = window.MemHelpers.p2.length; o.sizes = [...$('vp2-fl-size').options].map(x => x.value).join();
    $('vp2-fl-size').value = '65536'; $('vp2-fl-rd').click(); await wait(200); o.rd = [window.__saved[0], $('vp2-fl-real-info').textContent];
    $('vp2-fl-pull').click(); await wait(300); o.pull = $('vp2-fl-real-info').textContent;
    board.fill(0xFF); $('vp2-fl-push').click(); for (let k = 0; k < 40 && !/simulated flash's/.test($('vp2-fl-real-info').textContent); k++) await wait(100);
    o.push = [$('vp2-fl-real-info').textContent, board[5], board[65535], board[65536]]; o.calls = calls.slice(); return o; });
  await e(() => { window.__saved = []; spin2flash.save(false); }); await pg.waitForFunction(() => window.__saved.length >= 1, null, { timeout: 20000 }).catch(() => {});
  const virt = await e(() => window.__saved[0]);
  await pick('vp2-fl-wr', Uint8Array.from({ length: 1000 }, (_, i) => 255 - (i & 127)), 'boot.bin'); const fw = await e(() => document.getElementById('vp2-fl-real-info').textContent);
  const oth = Uint8Array.from({ length: 1000 }, (_, i) => 255 - (i & 127)); oth[300] = 1;
  await pick('vp2-fl-vf', oth, 'other.bin'); const fc = await e(() => document.getElementById('vp2-fl-real-info').textContent);
  check('Chips panel, a real P2\'s flash: Read to a file saves what the board gave (64 KB: flash-board.bin) and says the time, the rate and the chip; Board -> Virtual P2 makes it the simulated flash (Save image then gives those 65,536 bytes) and Virtual P2 -> board writes the simulated flash to the board; Write a file reports sectors erased, pages programmed and the read-back; Compare names the first difference',
    f2.helper === gen.p2.length && f2.sizes === '65536,131072,262144,524288,1048576,2097152,4194304,8388608,16777216,0' && f2.rd[0] && f2.rd[0][0] === 'flash-board.bin' && f2.rd[0][1] === 65536 && f2.rd[0][2] === 15 && /Read 65,536 bytes into flash-board\.bin \(5\.3 s at 2,000,000 baud, a 16 MB chip\)/.test(f2.rd[1])
    && /now the simulated flash/.test(f2.pull) && virt && virt[1] === 65536 && virt[2] === 15 && f2.calls.join() === 'read 65536,read 65536,write 65536' && /The simulated flash's 65,536 bytes written .*holds the same 65,536 bytes/.test(f2.push[0]) && f2.push[1] === 15 && f2.push[2] === ((65535 * 3) & 255) && f2.push[3] === 0xFF
    && /boot\.bin written \(1 sector erased, 4 pages programmed, 0 sectors already the same\): the board's flash holds the same 1,000 bytes/.test(fw) && /other\.bin: the board's flash DIFFERS in 1 byte, first at \$00012C \(it has \$D3\)/.test(fc) && !perr.length, { f2, virt, fw, fc, perr });
  await pg.close();
};
if (require.main === module) (async () => {
  const { chromium } = require('playwright'); const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1500, height: 950 } });
  let n = 0, bad = 0; const check = (name, ok, got) => { n++; if (!ok) bad++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '\n     got ' + JSON.stringify(got))); };
  try { await module.exports(ctx, 'file://' + path.join(__dirname, '..', 'dist', 'p2-bench.html'), check); } finally { await b.close(); }
  console.log(`${n - bad} of ${n}`); process.exit(bad ? 1 : 0);
})();
