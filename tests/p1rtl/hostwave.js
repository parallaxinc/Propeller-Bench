// A host's side of the P1 serial download as a waveform on P31 (RX): the line idle high from power-on, then after
// <start> clocks the booter's protocol at <cpb> clocks a bit - $F9, the 250 LFSR bits, 258 x $F9, command 1, the
// count, the image's longs - then a $F9 every <gap> clocks for the answers. Writes "clock level" lines.
//   node hostwave.js image.binary out.txt [cpb=104] [start=12000] [gap=4000] [acks=600]
const fs = require('fs');
function lfsr(n, s = 0x50) { const b = []; for (let i = 0; i < n; i++) { b.push(s & 1); let p = s & 0xB2; p ^= p >> 4; p ^= p >> 2; p ^= p >> 1; s = ((s << 1) | (p & 1)) & 255; } return b; }
function longs(vals) { const o = []; for (let v of vals) { v >>>= 0; for (let i = 0; i < 10; i++) { o.push(0x92 | (v & 1) | ((v & 2) << 2) | ((v & 4) << 4)); v >>>= 3; } o.push(0xF2 | (v & 1) | ((v & 2) << 2)); } return o; }
function wave(image, { cpb = 104, start = 12000, gap = 4000, acks = 600 } = {}) {
  const bytes = [0xF9, ...lfsr(250).map(b => 0xFE | b), ...new Array(258).fill(0xF9)];
  const n = (image.length + 3) >> 2, img = new Uint8Array(n * 4); img.set(image);
  const dv = new DataView(img.buffer); const L = [1, n]; for (let i = 0; i < n; i++) L.push(dv.getUint32(i * 4, true));
  bytes.push(...longs(L));
  const edges = [[0, 1]]; let t = start, lvl = 1;
  const put = (v, at) => { if (v !== lvl) { edges.push([Math.round(at), v]); lvl = v; } };
  const byte = b => { put(0, t); for (let k = 0; k < 8; k++) put(b >> k & 1, t + cpb * (k + 1)); put(1, t + cpb * 9); t += cpb * 10; };
  for (const b of bytes) byte(b);
  for (let k = 0; k < acks; k++) { t += gap; byte(0xF9); }
  return edges;
}
module.exports = { wave };
if (require.main === module) {
  const [img, out, cpb, start, gap, acks] = process.argv.slice(2);
  const e = wave(new Uint8Array(fs.readFileSync(img)), { cpb: +(cpb || 104), start: +(start || 12000), gap: +(gap || 4000), acks: +(acks || 600) });
  fs.writeFileSync(out, e.map(([c, v]) => c + ' ' + v).join('\n') + '\n');
}
