// Stand-in for Node's `crypto` in the browser build of PNut-TS: createHash() as SHA-256, whatever name is asked for.
const { Buffer } = require('./buffer');
const K = new Uint32Array([1116352408, 1899447441, 3049323471, 3921009573, 961987163, 1508970993, 2453635748, 2870763221, 3624381080, 310598401, 607225278, 1426881987, 1925078388, 2162078206, 2614888103, 3248222580, 3835390401, 4022224774, 264347078, 604807628, 770255983, 1249150122, 1555081692, 1996064986, 2554220882, 2821834349, 2952996808, 3210313671, 3336571891, 3584528711, 113926993, 338241895, 666307205, 773529912, 1294757372, 1396182291, 1695183700, 1986661051, 2177026350, 2456956037, 2730485921, 2820302411, 3259730800, 3345764771, 3516065817, 3600352804, 4094571909, 275423344, 430227734, 506948616, 659060556, 883997877, 958139571, 1322822218, 1537002063, 1747873779, 1955562222, 2024104815, 2227730452, 2361852424, 2428436474, 2756734187, 3204031479, 3329325298]);
function sha256(data) {
  const n = data.length, size = ((n + 9 + 63) >> 6) << 6, m = new Uint8Array(size);
  m.set(data);
  m[n] = 128;
  const dv = new DataView(m.buffer);
  dv.setUint32(size - 4, n * 8);
  dv.setUint32(size - 8, Math.floor(n / 536870912));
  const h = new Uint32Array([1779033703, 3144134277, 1013904242, 2773480762, 1359893119, 2600822924, 528734635, 1541459225]);
  const w = new Uint32Array(64), rot = (x, r) => (x >>> r) | (x << (32 - r));
  for (let p = 0; p < size; p += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(p + i * 4);
    for (let i = 16; i < 64; i++) w[i] = w[i - 16] + (rot(w[i - 15], 7) ^ rot(w[i - 15], 18) ^ (w[i - 15] >>> 3)) + w[i - 7] + (rot(w[i - 2], 17) ^ rot(w[i - 2], 19) ^ (w[i - 2] >>> 10));
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rot(e, 6) ^ rot(e, 11) ^ rot(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) >>> 0;
      const t2 = ((rot(a, 2) ^ rot(a, 13) ^ rot(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
  }
  const r = new Buffer(32), rv = new DataView(r.buffer);
  h.forEach((x, i) => rv.setUint32(i * 4, x));
  return r;
}
module.exports = {
  createHash() {
    const parts = [];
    return {
      update(d) { parts.push(typeof d === 'string' ? Buffer.from(d) : d); return this; },
      digest(encoding) { const r = sha256(Buffer.concat(parts)); return encoding ? r.toString(encoding) : r; }
    };
  }
};
