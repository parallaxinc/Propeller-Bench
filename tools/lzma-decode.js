// Small LZMA decoder (".lzma" / LZMA-alone format, as written by Python's lzma FORMAT_ALONE),
// following the structure of the LZMA SDK's reference decoder (LzmaSpec.cpp).
// lzmaDecode(src: Uint8Array, outSize: number) -> Uint8Array
function lzmaDecode(src, outSize) {
  let p = 0;
  const props = src[p++], lc = props % 9, lp = ((props / 9) | 0) % 5, pb = (props / 45) | 0;
  p += 4 + 8;                                            // dictionary size, uncompressed size (we are given outSize)
  const out = new Uint8Array(outSize);
  let range = 0xFFFFFFFF, code = 0;
  p++;                                                   // first range-coder byte is always 0
  for (let i = 0; i < 4; i++) code = ((code << 8) | src[p++]) >>> 0;
  const P = n => new Uint16Array(n).fill(1024);          // probabilities start at 1/2 (of 2048)
  const bit = (pr, i) => {
    const v = pr[i], bound = (range >>> 11) * v;
    let b;
    if (code < bound) { range = bound; pr[i] = v + ((2048 - v) >>> 5); b = 0; }
    else { range -= bound; code -= bound; pr[i] = v - (v >>> 5); b = 1; }
    if (range < 0x1000000) { range = (range * 256) >>> 0; code = ((code << 8) | src[p++]) >>> 0; }
    return b;
  };
  const tree = (pr, off, n) => { let m = 1; for (let i = 0; i < n; i++) m = (m << 1) + bit(pr, off + m); return m - (1 << n); };
  const rtree = (pr, off, n) => { let m = 1, s = 0; for (let i = 0; i < n; i++) { const b = bit(pr, off + m); m = (m << 1) + b; s |= b << i; } return s; };
  const direct = n => {
    let r = 0;
    while (n--) {
      range >>>= 1; code = (code - range) >>> 0;
      const t = (code >>> 31) ? 0xFFFFFFFF : 0;
      code = (code + (range & t)) >>> 0;
      if (range < 0x1000000) { range = (range * 256) >>> 0; code = ((code << 8) | src[p++]) >>> 0; }
      r = ((r << 1) + (t ? 0 : 1)) >>> 0;
    }
    return r;
  };
  const lenDec = () => ({ c: P(2), low: P(16 << 3), mid: P(16 << 3), high: P(256) });
  const len = (L, ps) => !bit(L.c, 0) ? tree(L.low, ps << 3, 3) : !bit(L.c, 1) ? 8 + tree(L.mid, ps << 3, 3) : 16 + tree(L.high, 0, 8);
  const lit = P(0x300 << (lc + lp)), isMatch = P(192), isRep = P(12), g0 = P(12), g1 = P(12), g2 = P(12), rep0Long = P(192);
  const slot = P(4 << 6), posDec = P(115), align = P(16), LEN = lenDec(), REPLEN = lenDec();
  let state = 0, r0 = 0, r1 = 0, r2 = 0, r3 = 0, o = 0;
  const pbMask = (1 << pb) - 1, lpMask = (1 << lp) - 1;
  while (o < outSize) {
    const ps = o & pbMask;
    if (!bit(isMatch, (state << 4) + ps)) {               // literal
      const prev = o ? out[o - 1] : 0, base = 0x300 * (((o & lpMask) << lc) + (prev >> (8 - lc)));
      let s = 1;
      if (state >= 7) {
        let mb = out[o - r0 - 1];
        do { const m = (mb >> 7) & 1; mb <<= 1; const b = bit(lit, base + ((1 + m) << 8) + s); s = (s << 1) | b; if (m !== b) break; } while (s < 0x100);
      }
      while (s < 0x100) s = (s << 1) | bit(lit, base + s);
      out[o++] = s - 0x100;
      state = state < 4 ? 0 : state < 10 ? state - 3 : state - 6;
      continue;
    }
    let n;
    if (bit(isRep, state)) {
      if (!bit(g0, state)) {
        if (!bit(rep0Long, (state << 4) + ps)) { state = state < 7 ? 9 : 11; out[o] = out[o - r0 - 1]; o++; continue; }
      } else {
        let d;
        if (!bit(g1, state)) d = r1;
        else { if (!bit(g2, state)) d = r2; else { d = r3; r3 = r2; } r2 = r1; }
        r1 = r0; r0 = d;
      }
      n = len(REPLEN, ps); state = state < 7 ? 8 : 11;
    } else {
      r3 = r2; r2 = r1; r1 = r0;
      n = len(LEN, ps); state = state < 7 ? 7 : 10;
      const sl = tree(slot, (n < 3 ? n : 3) << 6, 6);
      if (sl < 4) r0 = sl;
      else {
        const nb = (sl >> 1) - 1;
        let d = ((2 | (sl & 1)) << nb) >>> 0;
        if (sl < 14) d = (d + rtree(posDec, d - sl, nb)) >>> 0;
        else { d = (d + ((direct(nb - 4) << 4) >>> 0)) >>> 0; d = (d + rtree(align, 0, 4)) >>> 0; }
        r0 = d;
      }
      if (r0 === 0xFFFFFFFF) break;                      // end marker
    }
    n += 2;
    for (let k = 0; k < n && o < outSize; k++, o++) out[o] = out[o - r0 - 1];
  }
  return out;
}
if (typeof module !== 'undefined') module.exports = lzmaDecode;
