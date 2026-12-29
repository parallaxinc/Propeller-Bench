// The host's side of the memory helpers (v183, step 2 of the plan): reading and writing a real board's memories
// through a small program loaded into the chip's RAM (bench/mem/p1mem.spin for the P1's EEPROM). Used by the app
// (over Web Serial, after its own loader has put the helper in) and by the tests (against the Virtual P1 running the
// same helper). The Python twin for the command line and the watchers: tools/propmem.py.
//
// A port is { write(bytes), read(n, ms) -> Uint8Array (shorter if the time ran out), setBaud(baud) }, all async.
// The helper's commands are in its source's head. Numbers are little-endian.
(function (root) {
  const le = v => [v & 255, v >>> 8 & 255, v >>> 16 & 255, v >>> 24 & 255];
  const u32 = (b, o = 0) => (b[o] | b[o + 1] << 8 | b[o + 2] << 16 | b[o + 3] << 24) >>> 0;
  const sum32 = b => { let s = 0; for (const x of b) s = (s + x) >>> 0; return s; };
  class MemError extends Error {}
  // "V": the helper is there - { version, clkfreq }
  // (asked up to `tries` times: just after the load the helper is not listening yet)
  async function hello(port, ms = 500, tries = 1) {
    let r = new Uint8Array(0);
    for (let k = 0; k < tries; k++) {
      await port.write(Uint8Array.of(0x56));
      r = await port.read(8, ms);
      if (r.length === 8 && r[0] === 0x50 && r[1] === 0x4D) break;
      if (r.length) await port.read(4096, 50);      // (something else is talking: let it pass)
    }
    if (r.length < 8 || r[0] !== 0x50 || r[1] !== 0x4D) throw new MemError('The helper did not answer' + (r.length ? ' (got ' + Array.from(r, x => x.toString(16)).join(' ') + ')' : '') + '.');
    return { chip: r[2] === 0x31 ? 'P1' : 'P2', version: r[3], clkfreq: u32(r, 4) };
  }
  // A higher baud rate: asked for, switched to, and proved with a "V" and a read of what the helper holds. The
  // rates are tried from the top; one that fails is left at the helper's reset (the caller loads it again) - so
  // `again` is called to bring the helper back at 115,200 after a failure. Returns the rate in use.
  async function setBaud(port, baud, clkfreq) {
    const ticks = Math.round(clkfreq / baud);
    await port.write(Uint8Array.of(0x42, ...le(ticks)));
    const r = await port.read(1, 500);
    if (r[0] !== 0x62) throw new MemError('No answer to the baud rate change.');
    await port.setBaud(clkfreq / ticks);
    const h = await hello(port, 300);
    if (h.clkfreq !== clkfreq) throw new MemError('The helper answered wrongly at ' + baud + ' baud.');
    return clkfreq / ticks;
  }
  // ── the P1's EEPROM ──
  // count bytes from address (chunks of 4096, each checked by its sum, tried again twice; split at 64 KB, where the next device begins)
  async function p1Read(port, address, count, progress = () => {}, baud = 115200) {
    const out = new Uint8Array(count);
    for (let done = 0; done < count;) {
      const a = address + done, n = Math.min(4096, count - done, 0x10000 - (a & 0xFFFF));
      let ok = false;
      for (let tries = 0; tries < 3 && !ok; tries++) {
        await port.write(Uint8Array.of(0x52, ...le(a), ...le(n)));
        const r = await port.read(n + 4, 1500 + (n + 4) * 11000 / baud + n * 0.05);
        ok = r.length === n + 4 && ((sum32(r.subarray(0, n)) + a + n) >>> 0) === u32(r, n);
        if (ok) out.set(r.subarray(0, n), done); else await port.read(65536, 300);      // (let anything late pass)
      }
      if (!ok) throw new MemError('Reading the EEPROM at $' + a.toString(16).toUpperCase() + ' failed three times.');
      done += n; progress(done, count);
    }
    return out;
  }
  // bytes to address, in the EEPROM's 64-byte pages; a page only partly covered keeps the rest of what it holds
  async function p1Write(port, address, bytes, progress = () => {}, baud = 115200) {
    const a0 = address & ~63, a1 = (address + bytes.length + 63) & ~63, img = new Uint8Array(a1 - a0);
    if (a0 < address) img.set(await p1Read(port, a0, 64, undefined, baud), 0);
    if (a1 > address + bytes.length && a1 - 64 > a0 - 64) img.set(await p1Read(port, a1 - 64, 64, undefined, baud), a1 - 64 - a0);
    img.set(bytes, address - a0);
    for (let o = 0; o < img.length; o += 64) {
      const page = img.subarray(o, o + 64); let ans = 0;
      for (let tries = 0; tries < 3 && ans !== 0x4B; tries++) {
        await port.write(Uint8Array.of(0x57, ...le(a0 + o), ...page, (sum32(page) + sum32(le(a0 + o))) & 255));
        const r = await port.read(1, 1500); ans = r.length ? r[0] : 0;
        if (ans === 0x4E) throw new MemError('The EEPROM did not answer at $' + (a0 + o).toString(16).toUpperCase() + ' (no chip there, or write-protected).');
      }
      if (ans !== 0x4B) throw new MemError('Writing the EEPROM at $' + (a0 + o).toString(16).toUpperCase() + ' failed three times.');
      progress(Math.min(bytes.length, o + 64), bytes.length);
    }
  }
  // the first place two byte arrays differ (-1: nowhere, up to the shorter's length)
  const firstDiff = (a, b) => { const n = Math.min(a.length, b.length); for (let i = 0; i < n; i++) if (a[i] !== b[i]) return i; return -1; };
  async function exit(port) { await port.write(Uint8Array.of(0x58)); await port.read(1, 300); }
  const BAUDS = [3000000, 2000000, 1500000, 1000000, 921600, 460800, 230400];
  // a rate proves itself: a 4 KB read equal to `ref` (read at 115,200) with no retry, and sixteen pages sent with
  // "W" and the address's bit 31 (nothing is written): bytes and addresses of every kind, each answered "K" - then one with a
  // wrong sum, answered "E"
  async function p1Prove(port, baud, ref, clkfreq) {
    await port.write(Uint8Array.of(0x52, ...le(0), ...le(ref.length)));
    const r = await port.read(ref.length + 4, 1000 + ref.length * 11000 / baud);
    if (r.length !== ref.length + 4 || firstDiff(r, ref) >= 0) return false;
    const fills = [0x00, 0xFF, 0x55, 0xAA], adrs = [0, 0x7FC0, 0x5540, 0x2A80];
    for (let k = 0; k <= 16; k++) {
      const page = Uint8Array.from({ length: 64 }, (_, i) => k < 4 ? fills[k] : (i * 37 + k * 11) & 255), a = le((adrs[k & 3] | 0x80000000) >>> 0);
      await port.write(Uint8Array.of(0x57, ...a, ...page, (sum32(page) + sum32(a) + (k === 16 ? 1 : 0)) & 255));
      const ans = await port.read(1, 500); if (ans[0] !== (k === 16 ? 0x45 : 0x4B)) return false;
    }
    try { return (await hello(port, 300)).clkfreq === clkfreq; } catch (e) { if (e instanceof MemError) return false; throw e; }
  }
  // The helper running, at the fastest rate that proves itself. start() puts the helper into the chip (again) and
  // leaves the port at 115,200. prefer: a rate that worked before (only it is tried; 115200: none is). A rate that
  // fails leaves the helper lost, so it is loaded again before the next. -> { info, baud }
  async function p1Open(port, start, { bauds = BAUDS, prefer = 0, note = () => {} } = {}) {
    const begin = async () => { await start(); return hello(port, 300, 6); };
    let info = await begin();
    // (a P1 cannot receive under about 34 clocks a bit - 2 Mbaud at 80 MHz is 40, 3 Mbaud 27: such rates are not tried)
    const list = (prefer ? (prefer === 115200 ? [] : [prefer]) : bauds).filter(b => info.clkfreq / b >= 34);
    if (!list.length) return { info, baud: 115200 };
    const ref = await p1Read(port, 0, 4096);
    for (const b of list) {
      let ok = false;
      try { await setBaud(port, b, info.clkfreq); ok = await p1Prove(port, b, ref, info.clkfreq); } catch (e) { if (!(e instanceof MemError)) throw e; }
      note(b, ok);
      if (ok) return { info, baud: b };
      info = await begin();
    }
    return { info, baud: 115200 };
  }
  // ── the P2's boot flash (bench/mem/p2mem.spin2) ──
  const H4 = a => '$' + a.toString(16).toUpperCase();
  // the helper's image with the host's rate written into its "baud" long (found by the value it is compiled with)
  function p2Image(binary, baud) {
    const b = Uint8Array.from(binary); let at = -1;
    for (let i = 0; i + 3 < b.length; i += 4) if (u32(b, i) === 2000000) { if (at >= 0) throw new MemError('The P2 helper has two longs of 2,000,000.'); at = i; }
    if (at < 0) throw new MemError('The P2 helper has no rate to set.');
    b.set(le(Math.round(baud)), at); return b;
  }
  // "I": { id: [maker, kind, size], bytes (the chip's size, 0 if the answer makes no sense), sr1 }
  async function p2Id(port) {
    await port.write(Uint8Array.of(0x49)); const r = await port.read(4, 500);
    if (r.length < 4) throw new MemError('The helper did not give the flash\'s ID.');
    const ok = r[0] !== 0 && r[0] !== 0xFF && r[2] >= 0x10 && r[2] <= 0x1C;
    return { id: [r[0], r[1], r[2]], bytes: ok ? 2 ** r[2] : 0, sr1: r[3] };
  }
  // the rate changed in place (ports that can: not a page's) - asked for, switched to, and "V" asked at it
  async function p2Baud(port, baud, clkfreq) {
    await port.write(Uint8Array.of(0x42, ...le(baud)));
    const r = await port.read(1, 500); if (r[0] !== 0x62) throw new MemError('No answer to the baud rate change.');
    await port.setBaud(baud);
    const h = await hello(port, 300, 2); if (h.clkfreq !== clkfreq) throw new MemError('The helper answered wrongly at ' + baud + ' baud.');
    return baud;
  }
  // count bytes from address (chunks of 16 KB, each checked by its sum with the address and count in it, tried three times)
  async function p2Read(port, address, count, progress = () => {}, baud = 2000000) {
    const out = new Uint8Array(count);
    for (let done = 0; done < count;) {
      const a = address + done, n = Math.min(16384, count - done);
      let ok = false;
      for (let tries = 0; tries < 3 && !ok; tries++) {
        await port.write(Uint8Array.of(0x52, ...le(a), ...le(n)));
        const r = await port.read(n + 4, 1500 + (n + 4) * 11000 / baud);
        ok = r.length === n + 4 && ((sum32(r.subarray(0, n)) + a + n) >>> 0) === u32(r, n);
        if (ok) out.set(r.subarray(0, n), done); else await port.read(1 << 20, 300);
      }
      if (!ok) throw new MemError('Reading the flash at ' + H4(a) + ' failed three times.');
      done += n; progress(done, count);
    }
    return out;
  }
  async function p2Cmd(port, bytes, ms, what) {
    let ans = 0;
    for (let tries = 0; tries < 3 && ans !== 0x4B; tries++) {
      await port.write(bytes); const r = await port.read(1, ms); ans = r.length ? r[0] : 0;
      if (ans === 0x4E) throw new MemError('The flash stayed busy ' + what + ' (no chip there, or it is write-protected).');
      if (!r.length) await port.write(new Uint8Array(262).fill(0xFF)), await port.read(1 << 16, 200);      // (a command cut short: fill it up with bytes that are no command, and let the answer pass)
    }
    if (ans !== 0x4B) throw new MemError('The helper did not confirm ' + what + '.');
  }
  // bytes to address. Sector by sector (4 KB): what the flash holds is read; a sector that already holds the bytes
  // is left alone; one that needs a bit to go from 0 to 1 is erased first; then its pages that are not all $FF and
  // differ are programmed. What lies beside the bytes in a sector is kept. -> { erased, programmed, same } (sectors, pages, sectors)
  async function p2Write(port, address, bytes, progress = () => {}, baud = 2000000) {
    const a0 = address & ~4095, a1 = (address + bytes.length + 4095) & ~4095, res = { erased: 0, programmed: 0, same: 0 };
    for (let s = a0; s < a1; s += 4096) {
      const old = await p2Read(port, s, 4096, undefined, baud), want = old.slice();
      const from = Math.max(s, address), to = Math.min(s + 4096, address + bytes.length);
      want.set(bytes.subarray(from - address, to - address), from - s);
      let cur = old;
      if (firstDiff(old, want) < 0) res.same++;
      else {
        if (old.some((x, i) => (x & want[i]) !== want[i])) {
          const cmd = [...le(s), 0x20]; await p2Cmd(port, Uint8Array.of(0x45, ...cmd, sum32(cmd) & 255), 5000, 'erasing the sector at ' + H4(s));
          cur = new Uint8Array(4096).fill(0xFF); res.erased++;
        }
        for (let o = 0; o < 4096; o += 256) {
          const page = want.subarray(o, o + 256);
          if (firstDiff(page, cur.subarray(o, o + 256)) < 0) continue;
          await p2Cmd(port, Uint8Array.of(0x57, ...le(s + o), ...page, (sum32(page) + sum32(le(s + o))) & 255), 5000, 'programming the page at ' + H4(s + o));
          res.programmed++;
        }
      }
      progress(Math.min(bytes.length, s + 4096 - address), bytes.length);
    }
    return res;
  }
  // ── the P2 board's SD card (the same helper: "S", "D", "U") ──
  const SD_STEP = ['', 'it did not answer CMD0 (no card in the socket?)', 'CMD8 failed', 'it never became ready (ACMD41)', 'CMD58 failed', 'its CSD register could not be read'];
  // the card started -> { kind (1: byte-addressed, 2: SDHC / SDXC), sectors (0: the CSD is of a version not known), csd }
  async function sdInit(port) {
    await port.write(Uint8Array.of(0x53)); const r = await port.read(1, 6000);
    if (r[0] === 0x4E) { const e = await port.read(2, 300); throw new MemError('The SD card: ' + (SD_STEP[e[0]] || 'step ' + e[0] + ' failed') + ' (its answer: $' + (e[1] === undefined ? '??' : e[1].toString(16).toUpperCase().padStart(2, '0')) + ').'); }
    if (r[0] !== 0x4B) throw new MemError('The helper did not answer about the SD card.');
    const d = await port.read(17, 500); if (d.length < 17) throw new MemError('The SD card\'s answer was cut short.');
    const c = d.subarray(1), ver = c[0] >> 6; let sectors = 0;
    if (ver === 1) sectors = ((((c[7] & 0x3F) << 16) | (c[8] << 8) | c[9]) + 1) * 1024;
    else if (ver === 0) sectors = ((((c[6] & 3) << 10) | (c[7] << 2) | (c[8] >> 6)) + 1) * 2 ** ((((c[9] & 3) << 1) | (c[10] >> 7)) + 2 + (c[5] & 15) - 9);
    return { kind: d[0], sectors, csd: c.slice() };
  }
  // count sectors from sector -> their bytes (32 sectors a request, each request checked by its sum, tried three times)
  async function sdRead(port, sector, count, progress = () => {}, baud = 2000000) {
    const out = new Uint8Array(count * 512);
    for (let done = 0; done < count;) {
      const s = sector + done, n = Math.min(32, count - done), len = n * 512;
      let ok = false;
      for (let tries = 0; tries < 3 && !ok; tries++) {
        await port.write(Uint8Array.of(0x44, ...le(s), ...le(n)));
        const r = await port.read(len + 4, 2500 + n * 500 + (len + 4) * 11000 / baud);
        ok = r.length === len + 4 && ((sum32(r.subarray(0, len)) + s + n) >>> 0) === u32(r, len);
        if (ok) out.set(r.subarray(0, len), done * 512); else await port.read(1 << 20, 300);
      }
      if (!ok) throw new MemError('Reading the SD card at sector ' + s + ' failed three times.');
      done += n; progress(done, count);
    }
    return out;
  }
  // bytes (a multiple of 512) to the card from sector
  async function sdWrite(port, sector, bytes, progress = () => {}) {
    if (bytes.length % 512) throw new MemError('The SD card is written in whole sectors of 512 bytes.');
    for (let o = 0; o < bytes.length; o += 512) {
      const s = sector + o / 512, blk = bytes.subarray(o, o + 512); let ans = 0;
      for (let tries = 0; tries < 3 && ans !== 0x4B; tries++) {
        await port.write(Uint8Array.of(0x55, ...le(s), ...blk, (sum32(blk) + sum32(le(s))) & 255));
        const r = await port.read(1, 3000); ans = r.length ? r[0] : 0;
        if (ans === 0x4E) throw new MemError('The SD card refused the write at sector ' + s + ' (write-protected, or past its end).');
        if (!r.length) await port.write(new Uint8Array(520).fill(0xFF)), await port.read(1 << 16, 200);
      }
      if (ans !== 0x4B) throw new MemError('The helper did not confirm the write at sector ' + s + '.');
      progress(o + 512, bytes.length);
    }
  }
  const MemTool = { MemError, hello, setBaud, p1Read, p1Write, p1Prove, p1Open, firstDiff, exit, BAUDS, p2Image, p2Id, p2Baud, p2Read, p2Write, sdInit, sdRead, sdWrite };
  if (typeof module !== 'undefined' && module.exports) module.exports = MemTool;
  root.MemTool = MemTool;
})(typeof self !== 'undefined' ? self : typeof globalThis !== 'undefined' ? globalThis : this);
