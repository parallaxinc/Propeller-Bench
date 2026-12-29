// node tools/spasm/behave.js ROOT [LIBRARY] [clocks] > behave.json: every .spin program under ROOT run twice in the
// P1 simulator, as bytecode (the ROM's interpreter) and compiled to PASM, and what each does at its pins compared.
// (13 Dec 2026: the Propeller Tool's Library / Examples.) Nothing is connected to the pins, so a program that waits
// for a button or a sensor waits in both. The times differ by design (the PASM is faster), so what is compared is
//   - the bytes sent on each pin that carries serial data (the bit time is found from the pin's shortest pulse),
//   - the ORDER of the changes of the slow pins (a pin with a counter or video on it is left out),
//   - which pins are outputs at the end.
// One program at a time in a child (node behave.js -one FILE LIBRARY CLOCKS), so a hang is a result.
const fs = require('fs'), path = require('path'), cp = require('child_process');
function tree(d, out) { for (const n of fs.readdirSync(d).sort()) { const f = path.join(d, n); if (fs.statSync(f).isDirectory()) tree(f, out); else if (/\.spin$/i.test(n)) out.push(f); } return out; }
function trace(H, bin, clocks) {
  const p = new H.P1(); p.setRom(H.rom); H.start(p, bin);
  const ev = []; let lo = -1, ld = -1, n = 0; const per = new Array(32).fill(0);
  p.onPins = (clk, o, d) => { o = (o & d) >>> 0; d >>>= 0; if (o === lo && d === ld) return; const ch = ((o ^ lo) | (d ^ ld)) >>> 0; for (let k = 0; k < 32; k++) if (ch >>> k & 1) per[k]++; lo = o; ld = d; n++; if (ev.length < 400000) ev.push([clk, o, d]); };
  p._lastOut = -1; const t0 = Date.now(); let crashed = null;
  try { while (p.clk < clocks && Date.now() - t0 < +(process.env.MS || 10000)) p.run(400000); } catch (e) { crashed = String(e.message).slice(0, 120); }
  return { ev, per, n, clk: p.clk, dir: ld >>> 0, out: lo >>> 0, crashed, cogs: p.cogs.map(g => g.run ? 1 : 0).join('') };
}
// one pin's level over time (an input pin reads high: idle for serial)
function pinEdges(ev, k) { const e = []; let last = 1; for (const [clk, o, d] of ev) { const v = (d >>> k & 1) ? (o >>> k & 1) : 1; if (v !== last) { e.push([clk, v]); last = v; } } return e; }
function serial(ed, BIT) {
  const bytes = []; let k = 0; const lvl = t => { while (k + 1 < ed.length && ed[k + 1][0] <= t) k++; return ed[k][0] <= t ? ed[k][1] : 1; };
  let i = 0; while (i < ed.length) { if (ed[i][1] !== 0) { i++; continue; } const t0 = ed[i][0]; k = i; let b = 0; for (let n = 0; n < 8; n++) b |= lvl(t0 + BIT * (n + 1) + BIT / 2) << n; if (lvl(t0 + BIT * 9 + BIT / 2) === 1) bytes.push(b); else bytes.push(-1); const endT = t0 + BIT * 9 + BIT / 2; while (i < ed.length && ed[i][0] < endT) i++; }
  return bytes;
}
function one(f, lib, clocks) {
  const H = require('./harness.js'), { compile } = require('./gen.js');
  const bytes = {}, text = {};
  for (const dir of [lib, path.dirname(f)]) if (dir && fs.existsSync(dir)) for (const n of fs.readdirSync(dir)) { const g = path.join(dir, n); if (g === f || !fs.statSync(g).isFile()) continue; bytes[n] = fs.readFileSync(g); if (/\.spin$/i.test(n)) text[n] = H.readText(g); }
  const r = { file: f }, src = H.readText(f), name = path.basename(f);
  const os = (files, top) => { const o = H.OpenSpin.compile(files, top, {}); if (!o.binary) throw new Error(o.error ? o.error.line + ':' + o.error.column + ' ' + o.error.message : o.text); return o.binary; };
  let b1, b2, out;
  try { b1 = os(Object.assign({}, bytes, { [name]: fs.readFileSync(f) }), name); } catch (e) { r.skip = 'original: ' + e.message; return r; }
  try { out = compile(src, name, { files: text }); } catch (e) { r.skip = 'refused: ' + String(e.message).slice(0, 150); return r; }
  try { const wide = /[^\x00-\xff]/.test(out.text); b2 = os(Object.assign(Object.fromEntries(Object.entries(bytes).filter(([n]) => !/\.spin$/i.test(n))), { 'o.spin': wide ? Buffer.concat([Buffer.from([0xFF, 0xFE]), Buffer.from(out.text, 'utf16le')]) : Buffer.from(out.text, 'latin1') }), 'o.spin'); } catch (e) { r.skip = 'assemble: ' + String(e.message).slice(0, 150); return r; }
  const a = trace(H, b1, clocks), b = trace(H, b2, clocks);
  r.clk = [a.clk, b.clk]; r.changes = [a.n, b.n]; r.cogs = [a.cogs, b.cogs]; r.crashed = a.crashed || b.crashed || undefined; r.diff = [];
  // fast pins (a counter, video, a clock): more changes than a program makes by hand, or cut off by the event limit
  const full = a.n > a.ev.length || b.n > b.ev.length, fast = []; for (let k = 0; k < 32; k++) if (a.per[k] > 20000 || b.per[k] > 20000) fast.push(k);
  r.fast = fast; let fm = 0; for (const k of fast) fm |= 1 << k; const slow = ~fm >>> 0;
  // serial: a pin whose pulses are whole multiples of its shortest one, with enough of them
  r.serial = [];
  for (let k = 0; k < 32; k++) {
    if (fast.includes(k)) continue; const ea = pinEdges(a.ev, k), eb = pinEdges(b.ev, k); if (ea.length < 16 || eb.length < 16) continue;
    // the bit time: the mean of the pin's short pulses (a software UART's bits are not all alike), the same in both runs
    const bit = e => { let m = Infinity; const w = []; for (let i = 1; i < e.length; i++) { const x = e[i][0] - e[i - 1][0]; w.push(x); m = Math.min(m, x); } const sh = w.filter(x => x < m * 1.4); return sh.reduce((x, y) => x + y, 0) / sh.length; }, b1 = bit(ea), b2 = bit(eb);
    if (Math.abs(b1 - b2) > b1 * 0.04 || b1 < 16 || b1 > 80e6 / 100) continue; const ba = (b1 + b2) / 2;
    const sa = serial(ea, ba), sb = serial(eb, ba); sa.pop(); sb.pop(); const n = Math.min(sa.length, sb.length); let d = -1;       /* (a run's last byte may be cut off by its end) */ for (let i = 0; i < n; i++) if (sa[i] !== sb[i]) { d = i; break; }
    const bad = x => x.filter(v => v < 0).length / Math.max(1, x.length); if (bad(sa) > 0.05 || bad(sb) > 0.05 || n < 2) continue;      // (not serial: the stop bits are not there)
    r.serial.push({ pin: k, bit: Math.round(ba), bytes: [sa.length, sb.length], same: d < 0, at: d < 0 ? undefined : d, text: String.fromCharCode(...sb.slice(0, 40).filter(x => x >= 32 && x < 127)) });
    if (d >= 0) r.diff.push(`serial on P${k}: byte ${d} is ${sa.slice(Math.max(0, d - 2), d + 3)} as bytecode, ${sb.slice(Math.max(0, d - 2), d + 3)} compiled`);
    if (!sa.length !== !sb.length) r.diff.push(`serial on P${k}: ${sa.length} bytes as bytecode, ${sb.length} compiled`);
  }
  const ser = r.serial.map(s => s.pin); let sm = 0; for (const k of ser) sm |= 1 << k; const ord = (slow & ~sm) >>> 0;
  // the order of the slow pins' changes (serial pins apart: their bytes were compared)
  const seq = t => { const s = []; let lo = -1, ld = -1; for (const [, o, d] of t.ev) { const x = (o & ord) >>> 0, y = (d & ord) >>> 0; if (x !== lo || y !== ld) { s.push(x, y); lo = x; ld = y; } } return s; };
  const qa = seq(a), qb = seq(b), n = Math.min(qa.length, qb.length); let d = -1; for (let i = 0; i < n; i++) if (qa[i] !== qb[i]) { d = i; break; }
  r.steps = [qa.length / 2, qb.length / 2];
  if (d >= 0) r.diff.push(`pin change ${d >> 1}: out/dir ${qa[d & ~1].toString(16)}/${qa[d | 1].toString(16)} as bytecode, ${qb[d & ~1].toString(16)}/${qb[d | 1].toString(16)} compiled`);
  else if (!full && (qa.length === 0) !== (qb.length === 0)) r.diff.push(`pins: ${qa.length / 2} changes as bytecode, ${qb.length / 2} compiled`);
  if (a.cogs !== b.cogs) r.note = `cogs running at the end: ${a.cogs} as bytecode, ${b.cogs} compiled`;
  return r;
}
if (process.argv[2] === '-one') { let r; try { r = one(process.argv[3], process.argv[4], +process.argv[5]); } catch (e) { r = { file: process.argv[3], skip: 'behave: ' + e.message + String(e.stack).split('\n')[1] }; } process.stdout.write(JSON.stringify(r)); }
else {
  const root = process.argv[2], lib = process.argv[3] || '', clocks = process.argv[4] || '160000000', all = [], only = process.argv[5] ? new RegExp(process.argv[5]) : null;
  const list = process.env.LIST ? new Set(fs.readFileSync(process.env.LIST, 'utf8').split('\n').filter(Boolean)) : null;
  for (const f of tree(root, [])) {
    if (only && !only.test(f)) continue; if (list && !list.has(path.relative(root, f))) continue;
    const p = cp.spawnSync(process.execPath, [__filename, '-one', f, lib, clocks], { timeout: 200000, maxBuffer: 1 << 26 });
    let r; try { r = JSON.parse(p.stdout.toString()); } catch (e) { r = { file: f, skip: p.error ? 'timeout' : 'died: ' + p.stderr.toString().slice(-300) }; }
    r.file = path.relative(root, f); all.push(r);
    process.stderr.write(r.skip ? 's' : r.diff.length ? 'D' : '.');
  }
  process.stderr.write('\n'); process.stdout.write(JSON.stringify(all, null, 1));
}
