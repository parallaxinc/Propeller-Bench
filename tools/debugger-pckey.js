#!/usr/bin/env node
// (10 Dec 2026) WHOLE LONGS THROUGH PC_KEY - Chip's change to Spin2_debugger.spin2 (his file
// Changes_for_Spin2_Debugger.txt, kept as docs/Changes_for_Spin2_Debugger.txt), made in the built Spin2_debugger.obj.
// In the debugger's .pc code the key went out through the mouse-x field (13 bits, sign-extended); his change:
//         callpa #12,#.long   'write mouse x (or key)   ->  if_c callpa #12,#.long   'write mouse x
//   if_c  callpa #31,#.long   'write pixel color        ->        callpa #31,#.long   'write pixel color (or key)
// Two instructions change their condition and nothing moves, so the image is patched in place: $FB4C1808 -> $CB4C1808
// and, seven longs on, $CB4C3E01 -> $FB4C3E01. The place is found by the whole ten-instruction run, which must be
// there exactly once - or this stops (a newer debugger: look at its .pc code again, or drop this once PNut-TS
// carries his change).
//   patch(buffer) -> buffer      require()d by tools/build-pnut.js as it packs src/ext/Spin2_debugger.obj
//   node tools/debugger-pckey.js [vendor/pnut-ts.browser.js]     patches the image packed in the built compiler
const fs = require('fs'), path = require('path');
const BEFORE = [0xFB4C1808, 0xCB4C1807, 0xCB4C0206, 0xCB4C0005, 0xCB4C0004, 0xCB4C0003, 0xCDBFFEA8, 0xCB4C3E01];
const AFTER  = [0xCB4C1808, 0xCB4C1807, 0xCB4C0206, 0xCB4C0005, 0xCB4C0004, 0xCB4C0003, 0xCDBFFEA8, 0xFB4C3E01];
// the callpa's and the call are relative: only their conditions and operands are matched, the call's address is not
const same = (b, o, L) => L.every((v, k) => k === 6 ? ((b.readUInt32LE(o + 4 * k) & 0xFFF00000) >>> 0) === ((v & 0xFFF00000) >>> 0) : b.readUInt32LE(o + 4 * k) === v);
const find = (b, L) => { const at = []; for (let o = 0; o + 4 * L.length <= b.length; o += 4) if (same(b, o, L)) at.push(o); return at; };
function patch(buf) {
  const b = Buffer.from(buf);
  if (find(b, AFTER).length === 1 && find(b, BEFORE).length === 0) return { buf: b, state: 'already' };
  const at = find(b, BEFORE);
  if (at.length !== 1) throw new Error('debugger-pckey: the PC_KEY code was found ' + at.length + ' times in Spin2_debugger.obj (wanted once) - a different debugger; see tools/debugger-pckey.js');
  b.writeUInt32LE(AFTER[0], at[0]); b.writeUInt32LE(AFTER[7], at[0] + 28);
  return { buf: b, state: 'patched at byte ' + at[0] };
}
module.exports = { patch };
if (require.main === module) {
  const f = process.argv[2] || path.join(__dirname, '..', 'vendor', 'pnut-ts.browser.js');
  let s = fs.readFileSync(f, 'utf8'); const m = /("Spin2_debugger\.obj":")([A-Za-z0-9+\/=]+)(")/.exec(s);
  if (!m) { console.error('no Spin2_debugger.obj in ' + f); process.exit(1); }
  const r = patch(Buffer.from(m[2], 'base64'));
  if (r.state !== 'already') { s = s.slice(0, m.index) + m[1] + r.buf.toString('base64') + m[3] + s.slice(m.index + m[0].length); fs.writeFileSync(f, s); }
  console.log('Spin2_debugger.obj in ' + path.basename(f) + ': ' + r.state);
}
