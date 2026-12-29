// Stand-in for Node's Buffer in the browser build of PNut-TS: a Uint8Array with the few methods the compiler uses.
const enc = new TextEncoder();
class Buffer extends Uint8Array {
  static from(v, encoding) {
    if (typeof v === 'string') {
      if (encoding === 'hex') {
        const b = new Buffer(v.length >> 1);
        for (let i = 0; i < b.length; i++) b[i] = parseInt(v.substr(i * 2, 2), 16);
        return b;
      }
      if (encoding === 'base64') {
        const s = atob(v), b = new Buffer(s.length);
        for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
        return b;
      }
      if (encoding === 'latin1' || encoding === 'binary') {
        const b = new Buffer(v.length);
        for (let i = 0; i < v.length; i++) b[i] = v.charCodeAt(i) & 255;
        return b;
      }
      const u = enc.encode(v), b = new Buffer(u.length);
      b.set(u);
      return b;
    }
    if (v instanceof ArrayBuffer) return new Buffer(v);
    const b = new Buffer(v.length);
    b.set(v);
    return b;
  }
  static alloc(n, fill = 0) { const b = new Buffer(n); if (fill) b.fill(fill); return b; }
  static isBuffer(v) { return v instanceof Buffer; }
  static concat(list) {
    let n = 0;
    for (const b of list) n += b.length;
    const r = new Buffer(n);
    let o = 0;
    for (const b of list) { r.set(b, o); o += b.length; }
    return r;
  }
  toString(encoding = 'utf8', start = 0, end = this.length) {
    const v = this.subarray(start, end);
    if (encoding === 'hex') {
      let s = '';
      for (const x of v) s += (x < 16 ? '0' : '') + x.toString(16);
      return s;
    }
    if (encoding === 'latin1' || encoding === 'binary' || encoding === 'ascii') {
      let s = '';
      for (let i = 0; i < v.length; i += 8192) s += String.fromCharCode.apply(null, v.subarray(i, i + 8192));
      return s;
    }
    if (encoding === 'base64') return btoa(new Buffer(v).toString('latin1'));
    if (encoding === 'utf16le' || encoding === 'ucs2') return new TextDecoder('utf-16le').decode(v);
    return new TextDecoder().decode(v);
  }
  write(s, offset = 0) { const u = enc.encode(s); this.set(u, offset); return u.length; }
}
module.exports = { Buffer };
