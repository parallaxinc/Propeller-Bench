// ─────────────────────────────────────────────────────────────────────────────
//  FatFs - files on a real SD card, through whatever reads and writes its sectors (v188). The app's Board memory
//  panel uses it over the P2 helper (MemTool.sdRead / sdWrite); the tests use it on an image in memory and check
//  the result with the simulator's own reader (P2.fatOpen).
//
//    const fs = await FatFs.open({ read(sector, count) -> Promise<Uint8Array>, write(sector, bytes) -> Promise });
//    fs.info                      { type: 16 | 32, label, clusterBytes, clusters, free (clusters, or null: not known) }
//    await fs.list('LOGS')        [{ name, dir, size }] of a folder ('' is the root), folders first
//    await fs.readFile('LOGS/run1.txt', progress)       -> Uint8Array
//    await fs.writeFile('LOGS/run1.txt', bytes, progress)   new or in place of the old one; missing folders are made
//    await fs.remove('LOGS/run1.txt')                   a file, or a folder that is empty
//
//  FAT32 and FAT16, with or without a partition table, long names read and written. Not exFAT (cards over 32 GB
//  come with it) and not FAT12: open() says so. Only what is needed is read: the boot sector, the folders on the
//  way, and the part of the FAT a file's chain or the search for free clusters passes through. A file's data is
//  written first, then the FAT (every copy), then its folder entry - so a write that is cut short leaves the card
//  as it was, with at worst some clusters marked used.
// ─────────────────────────────────────────────────────────────────────────────
(function (root) {
  class FatError extends Error {}
  const u16 = (b, o) => b[o] | (b[o + 1] << 8), u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
  const p16 = (b, o, v) => { b[o] = v & 255; b[o + 1] = (v >>> 8) & 255; }, p32 = (b, o, v) => { p16(b, o, v & 0xFFFF); p16(b, o + 2, v >>> 16); };
  const LFN_POS = [1, 3, 5, 7, 9, 14, 16, 18, 20, 22, 24, 28, 30];
  const SFN = "A-Z0-9!#$%&'()\\-@^_`{}~", SFN_OK = new RegExp(`^[${SFN}]{1,8}(\\.[${SFN}]{1,3})?$`), sfnClean = v => v.toUpperCase().replace(new RegExp(`[^${SFN}]`, 'g'), '_');
  const BAD_NAME = /[\x00-\x1F"*/:<>?\\|]/;
  const stamp = () => { const d = new Date(); return { date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(), time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1) }; };

  async function open(io) {
    // the sectors of the boot record, the FAT and the folders are kept (and kept in step with what is written)
    const cache = new Map();
    const rd = async (s, n = 1) => {
      let all = true; for (let i = 0; i < n && all; i++) if (!cache.has(s + i)) all = false;
      if (!all) { const b = await io.read(s, n); if (b.length !== n * 512) throw new FatError('The card gave ' + b.length + ' bytes for ' + n + ' sectors.'); for (let i = 0; i < n; i++) cache.set(s + i, b.slice(i * 512, i * 512 + 512)); }
      if (n === 1) return cache.get(s);
      const out = new Uint8Array(n * 512); for (let i = 0; i < n; i++) out.set(cache.get(s + i), i * 512); return out;
    };
    const wr = async (s, bytes) => { await io.write(s, bytes); for (let i = 0; i * 512 < bytes.length; i++) cache.set(s + i, bytes.slice(i * 512, i * 512 + 512)); };

    // ── the volume ──
    const isBoot = b => b[510] === 0x55 && b[511] === 0xAA && u16(b, 11) === 512 && b[13] && (b[13] & (b[13] - 1)) === 0 && b[16] >= 1;
    const isEx = b => String.fromCharCode(...b.subarray(3, 11)) === 'EXFAT   ';
    let p0 = 0; const s0 = await rd(0);
    if (isEx(s0)) throw new FatError('The card is formatted exFAT, which is not read here (FAT32 and FAT16 are).');
    if (!isBoot(s0)) {
      let found = false;
      if (s0[510] === 0x55 && s0[511] === 0xAA) for (let i = 0; i < 4 && !found; i++) {
        const t = s0[446 + i * 16 + 4], l = u32(s0, 446 + i * 16 + 8); if (!t || !l) continue;
        const b = await rd(l); if (isEx(b)) throw new FatError('The card is formatted exFAT, which is not read here (FAT32 and FAT16 are).');
        if (isBoot(b)) { p0 = l; found = true; }
      }
      if (!found) throw new FatError('No FAT volume was found on the card (is it formatted?).');
    }
    const bs = await rd(p0);
    const spc = bs[13], rsv = u16(bs, 14), nf = bs[16], rootEnt = u16(bs, 17), fsz = u16(bs, 22) || u32(bs, 36), tot = u16(bs, 19) || u32(bs, 32);
    const rootSecs = Math.ceil(rootEnt * 32 / 512), fatLba = p0 + rsv, rootLba = fatLba + nf * fsz, dataLba = rootLba + rootSecs, ncl = Math.floor((tot - (dataLba - p0)) / spc);
    const type = rootEnt === 0 ? 32 : ncl < 4085 ? 12 : 16, rootClus = type === 32 ? u32(bs, 44) : 0, csz = spc * 512;
    if (type === 12) throw new FatError('The card is formatted FAT12, which is not read here (FAT32 and FAT16 are).');
    const W = type === 32 ? 4 : 2, EOC = type === 32 ? 0x0FFFFFFF : 0xFFFF;
    const eoc = c => c < 2 || c >= (type === 32 ? 0x0FFFFFF8 : 0xFFF8) || c > ncl + 1;
    const lbaOf = c => dataLba + (c - 2) * spc;
    const label = String.fromCharCode(...bs.subarray(type === 32 ? 71 : 43, type === 32 ? 82 : 54)).trimEnd();
    // FSInfo (FAT32): the count of free clusters and where to look for the next
    const fsiLba = type === 32 && u16(bs, 48) ? p0 + u16(bs, 48) : 0; let fsi = null;
    if (fsiLba) { const b = await rd(fsiLba); if (u32(b, 0) === 0x41615252 && u32(b, 484) === 0x61417272) fsi = b; }
    const info = { type, label, clusterBytes: csz, clusters: ncl, free: fsi && u32(fsi, 488) <= ncl ? u32(fsi, 488) : null };

    // ── the FAT: read 32 sectors at a time as it is needed; changes wait in dirty until flushFat ──
    const dirty = new Set();
    const fatSec = async i => { if (!cache.has(fatLba + i)) { const a = i - (i % 32); await rd(fatLba + a, Math.min(32, fsz - a)); } return cache.get(fatLba + i); };
    const fatGet = async c => { const o = c * W, b = await fatSec(Math.floor(o / 512)); return type === 32 ? u32(b, o % 512) & 0x0FFFFFFF : u16(b, o % 512); };
    const fatSet = async (c, v) => { const o = c * W, i = Math.floor(o / 512), b = await fatSec(i); if (type === 32) p32(b, o % 512, ((u32(b, o % 512) & 0xF0000000) | (v & 0x0FFFFFFF)) >>> 0); else p16(b, o % 512, v); dirty.add(i); };
    const flushFat = async () => {
      const list = [...dirty].sort((a, b) => a - b); dirty.clear();
      for (let k = 0; k < nf; k++) for (const i of list) await io.write(fatLba + k * fsz + i, cache.get(fatLba + i));
    };
    const chain = async c => { const out = []; while (!eoc(c) && out.length <= ncl) { out.push(c); c = await fatGet(c); } return out; };
    const findFree = async n => {
      const out = [], from = fsi && u32(fsi, 492) >= 2 && u32(fsi, 492) <= ncl + 1 ? u32(fsi, 492) : 2;
      for (let k = 0; k < ncl && out.length < n; k++) { const c = 2 + ((from - 2 + k) % ncl); if ((await fatGet(c)) === 0) out.push(c); }
      if (out.length < n) throw new FatError('The card is full: ' + n + ' free clusters are needed and ' + out.length + ' were found.');
      return out;
    };
    const fsiNote = async (delta, next) => {
      if (!fsi) return;
      if (u32(fsi, 488) <= ncl) p32(fsi, 488, Math.max(0, u32(fsi, 488) + delta)); if (next) p32(fsi, 492, next > ncl + 1 ? 2 : next);
      info.free = u32(fsi, 488) <= ncl ? u32(fsi, 488) : null;
      await wr(fsiLba, fsi);
    };

    // ── folders. A folder is { clus } - clus 0: the root (FAT16's fixed one, or FAT32's root cluster) ──
    const dirLbas = async d => {
      if (!d.clus && type !== 32) return Array.from({ length: rootSecs }, (_, i) => rootLba + i);
      const out = []; for (const c of await chain(d.clus || rootClus)) for (let i = 0; i < spc; i++) out.push(lbaOf(c) + i); return out;
    };
    // every slot of a folder: { ents: [{ name, short, attr, dir, clus, size, slots: [[lba, off], ...] (the long-name
    // slots, then its own) }], frees: [[lba, off, its number in the folder, at or past the end mark], ...] (free
    // slots, in order), lbas, shorts }
    const readDir = async d => {
      const lbas = await dirLbas(d), ents = [], frees = [], shorts = new Set(); let lfn = [], slots = [], ended = false;
      for (let li = 0; li < lbas.length; li += spc) {
        const n = Math.min(spc, lbas.length - li), contiguous = lbas[li + n - 1] === lbas[li] + n - 1;
        const blk = contiguous ? await rd(lbas[li], n) : null;
        for (let k = 0; k < n; k++) {
          const lba = lbas[li + k], b = blk ? blk.subarray(k * 512, k * 512 + 512) : await rd(lba);
          for (let o = 0; o < 512; o += 32) {
            const idx = (li + k) * 16 + o / 32;
            if (ended || b[o] === 0) { ended = true; frees.push([lba, o, idx, true]); continue; }
            if (b[o] === 0xE5) { frees.push([lba, o, idx, false]); lfn = []; slots = []; continue; }
            const attr = b[o + 11];
            if (attr === 0x0F) { let s2 = ''; for (const p of LFN_POS) { const ch = u16(b, o + p); if (ch === 0 || ch === 0xFFFF) break; s2 += String.fromCharCode(ch); } if (b[o] & 0x40) { lfn = []; slots = []; } lfn[(b[o] & 31) - 1] = s2; slots.push([lba, o]); continue; }
            const base = String.fromCharCode(...b.subarray(o, o + 8)).trimEnd(), ext = String.fromCharCode(...b.subarray(o + 8, o + 11)).trimEnd(), short = ext ? base + '.' + ext : base;
            shorts.add(String.fromCharCode(...b.subarray(o, o + 11)));
            const shown = (b[o + 12] & 0x18) ? ((b[o + 12] & 0x08) ? base.toLowerCase() : base) + (ext ? '.' + ((b[o + 12] & 0x10) ? ext.toLowerCase() : ext) : '') : short;      // (v250: byte 12 - the name / the extension is in lower case, as Windows keeps it)
            if (!(attr & 0x08) && short !== '.' && short !== '..') ents.push({ name: lfn.length ? lfn.join('') : shown, short, attr, dir: !!(attr & 0x10), clus: ((u16(b, o + 20) << 16) | u16(b, o + 26)) >>> 0, size: u32(b, o + 28), slots: [...slots, [lba, o]] });
            lfn = []; slots = [];
          }
        }
      }
      return { ents, frees, lbas, shorts };
    };
    const same = (e, name) => e.name.toLowerCase() === name.toLowerCase() || e.short.toLowerCase() === name.toLowerCase();
    const parts = path => String(path || '').split(/[\\/]/).filter(Boolean);
    const patch = async (lba, off, fn) => { const b = (await rd(lba)).slice(); fn(b, off); await wr(lba, b); };

    // n slots in a row for a new entry: free ones, or the folder grown by a cluster
    const room = async (d, dir, n) => {
      let run = [];
      for (const s of dir.frees) { if (run.length && s[2] !== run[run.length - 1][2] + 1) run = []; run.push(s); if (run.length === n) break; }
      if (run.length === n) { const i = dir.frees.indexOf(run[n - 1]), nx = dir.frees[i + 1]; return { run, endMark: run[n - 1][3] && nx && nx[2] === run[n - 1][2] + 1 ? nx : null }; }
      if (!d.clus && type !== 32) throw new FatError('The root folder is full (a FAT16 card\'s root holds ' + rootEnt + ' entries).');
      // grow: a new cluster, zeroed, linked to the folder's last; the run starts with the free slots at the old end
      const total = dir.lbas.length * 16, tail = []; for (let i = dir.frees.length - 1; i >= 0 && dir.frees[i][2] === total - 1 - tail.length; i--) tail.unshift(dir.frees[i]);
      const [c] = await findFree(1), cl = await chain(d.clus || rootClus);
      await wr(lbaOf(c), new Uint8Array(csz)); await fatSet(cl[cl.length - 1], c); await fatSet(c, EOC); await flushFat(); await fsiNote(-1, c + 1);
      const all = [...tail, ...Array.from({ length: csz / 32 }, (_, i) => [lbaOf(c) + (i >> 4), (i & 15) * 32])];
      return { run: all.slice(0, n), endMark: null };
    };
    // the entries for a name: its 8.3 name (NAME~N.EXT if it is not a plain one, or is taken) and the long-name slots
    const entriesFor = (name, shorts, attr, clus, size) => {
      const dot = name.lastIndexOf('.'), b0 = dot > 0 ? name.slice(0, dot) : name, e0 = dot > 0 ? name.slice(dot + 1) : '';
      let sn = null; const up = name.toUpperCase();
      if (SFN_OK.test(up)) { const k = (dot > 0 ? up.slice(0, dot) : up).padEnd(8) + (dot > 0 ? up.slice(dot + 1) : '').padEnd(3); if (!shorts.has(k)) sn = k; }
      const plain = sn !== null && up === name;
      if (sn === null) { const base = sfnClean(b0.replace(/[. ]/g, '')) || '_', ext = sfnClean(e0.replace(/ /g, '')).slice(0, 3);
        for (let n = 1; n < 1000000 && sn === null; n++) { const t = '~' + n, k = (base.slice(0, 8 - t.length) + t).padEnd(8) + ext.padEnd(3); if (!shorts.has(k)) sn = k; }
      }
      const out = [], { date, time } = stamp();
      if (!plain) {
        let sum = 0; for (let i = 0; i < 11; i++) sum = (((sum & 1) << 7) + (sum >> 1) + sn.charCodeAt(i)) & 255;
        const count = Math.ceil(name.length / 13);
        for (let k = count; k >= 1; k--) { const e = new Uint8Array(32); e[0] = k | (k === count ? 0x40 : 0); e[11] = 0x0F; e[13] = sum;
          for (let i = 0; i < 13; i++) { const at = (k - 1) * 13 + i; p16(e, LFN_POS[i], at < name.length ? name.charCodeAt(at) : at === name.length ? 0 : 0xFFFF); }
          out.push(e); }
      }
      const e = new Uint8Array(32); for (let i = 0; i < 11; i++) e[i] = sn.charCodeAt(i);
      e[11] = attr; p16(e, 14, time); p16(e, 16, date); p16(e, 18, date); p16(e, 22, time); p16(e, 24, date); p16(e, 20, clus >>> 16); p16(e, 26, clus & 0xFFFF); p32(e, 28, size);
      out.push(e); return out;
    };
    const addEntry = async (d, dir, name, attr, clus, size) => {
      if (!name || name.length > 255 || BAD_NAME.test(name) || /^[. ]+$/.test(name)) throw new FatError('"' + name + '" cannot be a name on the card.');
      const ents = entriesFor(name, dir.shorts, attr, clus, size), { run, endMark } = await room(d, dir, ents.length);
      const bySec = new Map(); run.forEach(([lba, off], i) => { if (!bySec.has(lba)) bySec.set(lba, []); bySec.get(lba).push([off, ents[i]]); });
      if (endMark) { if (!bySec.has(endMark[0])) bySec.set(endMark[0], []); bySec.get(endMark[0]).push([endMark[1], null]); }      // (the end mark moves on)
      for (const [lba, list] of [...bySec].reverse()) { const b = (await rd(lba)).slice(); for (const [off, e] of list) { if (e) b.set(e, off); else b[off] = 0; } await wr(lba, b); }
    };
    const walk = async (names, make) => {
      let d = { clus: 0 };
      for (const nm of names) {
        const dir = await readDir(d), e = dir.ents.find(x => same(x, nm));
        if (e) { if (!e.dir) throw new FatError('"' + nm + '" is a file, not a folder.'); d = { clus: e.clus }; continue; }
        if (!make) throw new FatError('There is no folder "' + nm + '".');
        const [c] = await findFree(1), blk = new Uint8Array(csz), { date, time } = stamp(), up = d.clus && !(type === 32 && d.clus === rootClus) ? d.clus : 0;
        const dot = (o, name, cl) => { for (let i = 0; i < 11; i++) blk[o + i] = i < name.length ? name.charCodeAt(i) : 32; blk[o + 11] = 0x10; p16(blk, o + 14, time); p16(blk, o + 16, date); p16(blk, o + 18, date); p16(blk, o + 22, time); p16(blk, o + 24, date); p16(blk, o + 20, cl >>> 16); p16(blk, o + 26, cl & 0xFFFF); };
        dot(0, '.', c); dot(32, '..', up);
        await wr(lbaOf(c), blk); await fatSet(c, EOC); await flushFat(); await fsiNote(-1, c + 1);
        await addEntry(d, dir, nm, 0x10, c, 0);
        d = { clus: c };
      }
      return d;
    };

    return {
      info,
      async list(path = '') {
        const dir = await readDir(await walk(parts(path), false));
        return dir.ents.filter(e => !(e.attr & 0x02 && e.attr & 0x04)).map(e => ({ name: e.name, dir: e.dir, size: e.dir ? 0 : e.size }))
          .sort((a, b) => (b.dir - a.dir) || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
      },
      async readFile(path, progress = () => {}) {
        const p = parts(path); if (!p.length) throw new FatError('Which file?');
        const dir = await readDir(await walk(p.slice(0, -1), false)), e = dir.ents.find(x => same(x, p[p.length - 1]));
        if (!e) throw new FatError('There is no file "' + path + '" on the card.'); if (e.dir) throw new FatError('"' + path + '" is a folder.');
        const out = new Uint8Array(e.size), cl = e.size ? await chain(e.clus) : [];
        if (cl.length * csz < e.size) throw new FatError('"' + path + '" is damaged: its chain of clusters is shorter than its size.');
        for (let i = 0, o = 0; o < e.size;) {                    // runs of clusters that follow one another are read in one go
          let j = i; while (j + 1 < cl.length && cl[j + 1] === cl[j] + 1 && (j + 1 - i) * spc < 128 && (j + 1) * csz < e.size) j++;
          const secs = Math.min((j - i + 1) * spc, Math.ceil((e.size - o) / 512)), b = await io.read(lbaOf(cl[i]), secs);
          out.set(b.subarray(0, Math.min(b.length, e.size - o)), o); o += secs * 512; i = j + 1; progress(Math.min(o, e.size), e.size);
        }
        return out;
      },
      async writeFile(path, bytes, progress = () => {}) {
        const p = parts(path); if (!p.length) throw new FatError('Which file?');
        const name = p[p.length - 1], d = await walk(p.slice(0, -1), true), dir = await readDir(d), old = dir.ents.find(x => same(x, name));
        if (old && old.dir) throw new FatError('"' + path + '" is a folder.');
        if (bytes.length > 0xFFFFFFFF) throw new FatError('A file on a FAT card is under 4 GB.');
        const need = Math.ceil(bytes.length / csz), cl = need ? await findFree(need) : [];
        for (let i = 0; i < need;) {                             // the data, runs of clusters in one go (up to 64 KB)
          let j = i; while (j + 1 < need && cl[j + 1] === cl[j] + 1 && (j + 1 - i) * spc < 128) j++;
          const blk = new Uint8Array((j - i + 1) * csz); blk.set(bytes.subarray(i * csz, Math.min(bytes.length, (j + 1) * csz)));
          const used = Math.ceil(Math.min(blk.length, bytes.length - i * csz) / 512) * 512;
          await io.write(lbaOf(cl[i]), blk.subarray(0, used)); i = j + 1; progress(Math.min(bytes.length, i * csz), bytes.length);
        }
        for (let i = 0; i < need; i++) await fatSet(cl[i], i === need - 1 ? EOC : cl[i + 1]);
        const gone = old && old.size ? await chain(old.clus) : []; for (const c of gone) await fatSet(c, 0);
        await flushFat();
        if (old) { const [lba, off] = old.slots[old.slots.length - 1], { date, time } = stamp();
          await patch(lba, off, (b, o) => { p16(b, o + 20, (cl[0] || 0) >>> 16); p16(b, o + 26, (cl[0] || 0) & 0xFFFF); p32(b, o + 28, bytes.length); p16(b, o + 22, time); p16(b, o + 24, date); p16(b, o + 18, date); }); }
        else await addEntry(d, dir, name, 0x20, cl[0] || 0, bytes.length);
        await fsiNote(gone.length - need, need ? cl[need - 1] + 1 : 0);
        return { clusters: need, replaced: !!old };
      },
      async remove(path) {
        const p = parts(path); if (!p.length) throw new FatError('The root folder stays.');
        const dir = await readDir(await walk(p.slice(0, -1), false)), e = dir.ents.find(x => same(x, p[p.length - 1]));
        if (!e) throw new FatError('There is no "' + path + '" on the card.');
        if (e.dir && (await readDir({ clus: e.clus })).ents.length) throw new FatError('The folder "' + path + '" is not empty.');
        const bySec = new Map(); for (const [lba, off] of e.slots) { if (!bySec.has(lba)) bySec.set(lba, []); bySec.get(lba).push(off); }
        for (const [lba, offs] of bySec) { const b = (await rd(lba)).slice(); for (const o of offs) b[o] = 0xE5; await wr(lba, b); }
        const gone = e.clus >= 2 && (e.dir || e.size) ? await chain(e.clus) : []; for (const c of gone) await fatSet(c, 0);
        await flushFat(); await fsiNote(gone.length, 0);
        return { clusters: gone.length };
      },
    };
  }
  const FatFs = { open, FatError };
  if (typeof module !== 'undefined' && module.exports) module.exports = FatFs;
  root.FatFs = FatFs;
})(typeof self !== 'undefined' ? self : globalThis);
