// The CORDIC as it was through v48: hub_cor*.sv ported with BigInt. Kept as the reference cordic-check.js holds the
// plain-number port in p2sim.js to.
const P2CORDIC = {};
(function () {
  'use strict';

  const M40 = (1n << 40n) - 1n;
  const M32 = 0xFFFFFFFFn;

  const ZH = [ // hyperbolic z deltas, index 0..31
    0x0000000000n, 0x32B803473Fn, 0x179538DEA7n, 0x0B9A2C912Fn, 0x05C73F7233n, 0x02E2E683F7n,
    0x01715C285Fn, 0x00B8AB3164n, 0x005C553C5Cn, 0x002E2A92A3n, 0x00171547E0n, 0x000B8AA3C2n,
    0x0005C551DBn, 0x0002E2A8EDn, 0x0001715476n, 0x0000B8AA3Bn, 0x00005C551En, 0x00002E2A8Fn,
    0x0000171547n, 0x00000B8AA4n, 0x000005C552n, 0x000002E2A9n, 0x0000017154n, 0x000000B8AAn,
    0x0000005C55n, 0x0000002E2Bn, 0x0000001715n, 0x0000000B8Bn, 0x00000005C5n, 0x00000002E3n,
    0x0000000171n, 0x00000000B9n];
  const ZC = [ // circular z deltas, index 0..31
    0x2000000000n, 0x12E4051D9En, 0x09FB385B5Fn, 0x051111D41En, 0x028B0D430En, 0x0145D7E159n,
    0x00A2F61E5Cn, 0x00517C5512n, 0x0028BE5347n, 0x00145F2EBBn, 0x000A2F9801n, 0x000517CC15n,
    0x00028BE60Dn, 0x000145F307n, 0x0000A2F983n, 0x0000517CC2n, 0x000028BE61n, 0x0000145F30n,
    0x00000A2F98n, 0x00000517CCn, 0x0000028BE6n, 0x00000145F3n, 0x000000A2FAn, 0x000000517Dn,
    0x00000028BEn, 0x000000145Fn, 0x0000000A30n, 0x0000000518n, 0x000000028Cn, 0x0000000146n,
    0x00000000A3n, 0x0000000051n];

  const bits = (v, hi, lo) => (v >> BigInt(lo)) & ((1n << BigInt(hi - lo + 1)) - 1n);
  const bit = (v, n) => (v >> BigInt(n)) & 1n;
  const sx40 = (v) => (v & (1n << 39n)) ? v - (1n << 40n) : v;     // 40-bit to signed
  const sar40 = (v, n) => (sx40(v) >> BigInt(n)) & M40;

  // one CORDIC section (hub_cor_sec)
  function sec(s, hyp, cir, i) {
    const fi = s.f, xi = s.x, yi = s.y, zi = s.z;
    const qmul = fi === 0, qdiv = fi === 1 || fi === 2, qsqrt = fi === 3;
    const qvector = fi === 5, qlog = fi === 6, qexp = fi === 7;
    const flin = qmul || qdiv || qsqrt;
    const fhyp = qlog || qexp;
    const bypass = fhyp ? !hyp : !cir;
    if (bypass) return s;
    let xn = xi, yn = yi, zn = zi;
    if (!flin) {
      const xd = sar40(yi, i), yd = sar40(xi, i);
      const zd = fhyp ? ZH[i] : ZC[i];
      const neg = (qvector || qlog) ? !bit(yi, 39) : !!bit(zi, 39);
      const subx = (!neg) !== fhyp, suby = neg, subz = !neg;
      xn = (subx ? xi - xd : xi + xd) & M40;
      yn = (suby ? yi - yd : yi + yd) & M40;
      zn = (subz ? zi - zd : zi + zd) & M40;
    } else if (qmul) {
      const mulv = bits(zi, 39, 8) + (bit(xi, 7) ? bits(yi, 38, 7) : 0n);       // 33 bits
      zn = (mulv >> 1n) << 8n;
      xn = ((mulv & 1n) << 38n) | (bits(xi, 38, 8) << 7n);
    } else if (qdiv) {
      const a = (bits(yi, 38, 7) << 1n) | bit(xi, 38);
      const divv = (a - bits(zi, 39, 8)) & ((1n << 33n) - 1n);
      const borrow = bit(divv, 32);
      const ny = borrow ? ((bits(yi, 37, 7) << 1n) | bit(xi, 38)) : (divv & M32);
      yn = ny << 7n;
      xn = ((bits(xi, 37, 7) << 1n) | (borrow ? 0n : 1n)) << 7n;
    } else { // qsqrt
      const sqrb = (bits(yi, 38, 7) << 32n) | bits(xi, 38, 7);                  // 65 bits
      const sq = bits(sqrb, (31 - i) * 2 + 1, (31 - i) * 2);
      const w = i + 4;
      const top = bits(sqrb, 64, 64 - i);
      const sqrd = (((bits(zi, i + 6, 6) << 2n) | sq) - ((top << 2n) | 1n)) & ((1n << BigInt(w)) - 1n);
      const nb = bit(sqrd, i + 3) ? 0n : 1n;
      const sqryx = (top << BigInt(33 - i)) | (nb << BigInt(32 - i)) | bits(sqrb, 62 - i, 31);
      yn = bits(sqryx, 32, 1) << 7n;
      zn = (bit(sqrd, i + 3) ? (((bits(zi, i + 6, 6) << 2n) | sq) << 6n)
                             : (bits(sqrd, i + 2, 0) << 6n)) & M40;
    }
    return { f: fi, t: s.t, x: xn, y: yn, z: zn };
  }

  // k-factor adjust (hub_cor_adj)
  function adj(s, i) {
    if (s.f <= 3) return s;
    return { f: s.f, t: s.t, z: s.z, x: (s.x - sar40(s.x, i)) & M40, y: (s.y - sar40(s.y, i)) & M40 };
  }

  // magnitude encoder: index of highest set bit + 1 (0 if none)
  function mag(d) { let q = 0; while (d) { q++; d >>>= 1; } return q; }

  // stage list: ['s', hyp, cir, i] or ['a', i]
  const STAGES = [
    ['s', 0, 1, 0], ['s', 1, 1, 1], ['a', 2], ['s', 1, 1, 2], ['a', 3], ['s', 1, 1, 3], ['a', 4],
    ['s', 1, 1, 4], ['s', 1, 0, 4], ['s', 1, 1, 5], ['s', 1, 1, 6], ['a', 7], ['s', 1, 1, 7], ['a', 8],
    ['s', 1, 1, 8], ['s', 1, 1, 9], ['a', 10], ['s', 1, 1, 10], ['s', 1, 1, 11], ['a', 12],
    ['s', 1, 1, 12], ['s', 1, 1, 13], ['s', 1, 0, 13], ['a', 14], ['s', 1, 1, 14], ['s', 1, 1, 15],
    ['a', 16], ['s', 1, 1, 16], ['s', 1, 1, 17], ['s', 1, 1, 18], ['a', 19], ['s', 1, 1, 19],
    ['a', 20], ['s', 1, 1, 20], ['s', 1, 1, 21], ['a', 22], ['s', 1, 1, 22], ['a', 23],
    ['s', 1, 1, 23], ['a', 24], ['s', 1, 1, 24], ['a', 25], ['s', 1, 1, 25], ['s', 1, 1, 26],
    ['s', 1, 1, 27], ['s', 1, 1, 28], ['s', 1, 1, 29], ['a', 30], ['s', 1, 1, 30], ['s', 1, 1, 31]];

  function p2cordic(f, x, y, z) {
    f &= 7; x >>>= 0; y >>>= 0; z = (z || 0) >>> 0;

    // stage a - magnitude
    const neg31 = (v) => ((v >>> 31) ? (-(v & 0x7FFFFFFF)) : (v & 0x7FFFFFFF)) & 0x7FFFFFFF;
    const na = f === 4 ? (((y >>> 31) ^ (y >>> 30)) & 1) : f === 5 ? (x >>> 31) : 0;
    const xymask = neg31(x) | (f === 5 ? neg31(y) : 0) | (f === 4 ? neg31(z) : 0);
    const pmask = (f === 6 ? (x >>> 1) : ((xymask & 0x7FFFFFFE) | 1)) >>> 0;
    const pmag = mag(pmask);
    const ta = (f === 4 || f === 5 || f === 6) ? (~pmag & 31) : f === 7 ? (~(x >>> 27) & 31) : 0;

    // stage b - initial x, y, z
    const X = BigInt(x), Y = BigInt(y), Z = BigInt(z), tb = BigInt(ta);
    const prep = (v) => ((na ? (-v) : v) << tb) & M32;
    const xbt = prep(X), ybt = prep(Y), zbt = prep(Z);
    const ext7 = (v) => (((v >> 31n) << 32n) | v) << 7n;      // {v[31], v[31:0], 7'b0}
    let xn, yn, zn;
    switch (f) {
      case 0: xn = ext7(xbt); yn = ext7(ybt); zn = 0n; break;
      case 1: xn = ext7(xbt); yn = ext7(zbt); zn = Y << 8n; break;
      case 2: xn = ext7(zbt); yn = ext7(xbt); zn = Y << 8n; break;
      case 3: xn = ext7(xbt); yn = ext7(ybt); zn = 0n; break;
      case 4: xn = ext7(xbt); yn = ext7(zbt); zn = (bit(Y, 30) << 39n) | (bits(Y, 30, 0) << 8n); break;
      case 5: xn = ext7(xbt); yn = ext7(ybt); zn = (bit(X, 31) << 39n) | 0x20n; break;
      case 6: xn = (2n << 37n) | (bits(xbt, 30, 0) << 6n); yn = bits(xbt, 30, 0) << 6n; zn = 0n; break;
      case 7: xn = 0x7F42E61C5An; yn = 0n; zn = bits(X, 26, 0) << 11n; break;
    }
    let s = { f, t: ta, x: xn, y: yn, z: zn };

    // iteration stages
    for (const st of STAGES) s = st[0] === 's' ? sec(s, st[1], st[2], st[3]) : adj(s, st[1]);

    // post-iteration shift and round
    const round = (f === 4 || f === 5) ? 0x40n : f === 7 ? 0x20n : 0n;
    const xq = (sar40(s.x, s.t) + round) & M40;
    const yq = (sar40(s.y, s.t) + round) & M40;
    const zq = s.z, tq = s.t;

    // post-iteration adjustment
    let xf, yf;
    if (f === 6) {
      const zs = sx40(zq) >> 9n;                                        // {{2{zq[39]}}, zq[39:9]}
      const logx = ((BigInt(~tq & 31) << 35n) + 0x80n + ((zs & ((1n << 33n) - 1n)) << 7n)) & M40;
      xf = (tq === 0 && !bit(logx, 39)) ? M32 : bits(logx, 39, 8);
    } else if (f === 7) {
      xf = bits((xq + yq) & M40, 38, 7);
    } else if (f === 3) {
      xf = bits(yq, 38, 7);
    } else {
      xf = bits(xq, 38, 7);
    }
    if (f === 1 || f === 2 || f === 4) yf = bits(yq, 38, 7);
    else if (f === 0 || (f === 5 && bits(xq, 38, 7) !== 0n)) yf = bits(zq, 39, 8);
    else yf = 0n;

    return { x: Number(xf), y: Number(yf) };
  }

  // results are remembered (the bit-exact model is slow, and programs such as drawing loops repeat the same
  // operands frame after frame)
  const memo = new Map();                 // f*2^32 + x -> Map(y -> result), with z = 0; else 'f,x,y,z' -> result
  let memoN = 0;
  P2CORDIC.f = (f, x, y, z) => {
    let m, k;
    if (z) { m = memo; k = f + ',' + x + ',' + y + ',' + z; }
    else { k = y; const a = (f & 7) * 4294967296 + x; m = memo.get(a); if (!m) memo.set(a, m = new Map()); }
    let r = m.get(k);
    if (!r) { r = p2cordic(f, x, y, z); if (++memoN > 1 << 20) { memo.clear(); memoN = 0; if (!z) memo.set((f & 7) * 4294967296 + x, m = new Map()); } m.set(k, r); }
    return r;
  };
  P2CORDIC.exact = p2cordic;
})();
module.exports = P2CORDIC;
