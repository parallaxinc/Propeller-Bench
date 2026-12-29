// (v242-pre10) A BOARD OF SEVERAL CHIPS, EACH IN A CONTEXT OF ITS OWN: the reference the tests hold the board's thread against
// (src/vboard-worker.js shares the simulator classes between its chips; here nothing is shared). Stepped by src/vboard.js.
//   const B = require('./board-headless.js'); const b = await B.make(boardText, { 'master.spin2': source, ... });
//   b.run(seconds); b.state(); b.chip('A').text(); b.uart('BUS', 2400)
const fs = require('fs'), path = require('path'), vm = require('vm');
const ROOT = path.join(__dirname, '..'), src = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const VBoard = require(path.join(ROOT, 'src', 'vboard.js'));
const FILES = { p2: ['src/p2ops.js', 'src/bbparts.js', 'src/addons.js', 'src/p2sim.js', 'src/p2sim-worker.js'], p1: ['src/p1rom.js', 'src/addons.js', 'src/p1sim.js', 'src/bbparts.js', 'src/p1circuit.js', 'src/p1mon.js', 'src/p1sim-worker.js'] };
const TEXT = {}; const code = kind => TEXT[kind] || (TEXT[kind] = FILES[kind].map(f => ({ f, t: src(f) })));
// one chip: its thread's code in a context of its own, started as a private run with its program
function chipOf(kind, image) {
  const S = { console, setTimeout, clearTimeout, performance, atob: s => Buffer.from(s, 'base64').toString('binary'), importScripts() { }, postMessage(m) { S.__last = m; }, TextEncoder, TextDecoder };
  S.self = S.globalThis = S; vm.createContext(S);
  for (const { f, t } of code(kind)) vm.runInContext(t, S, { filename: path.basename(f) });
  S.onmessage({ data: { type: 'ai-run', id: 1, image: kind === 'p2' ? new Uint8Array(image) : image.buffer.slice(image.byteOffset, image.byteOffset + image.byteLength), clocks: 1, maxMs: 15000, baud: 115200 } });
  const r = S.__last && S.__last.result; if (r && r.error) throw new Error(r.error);
  return S.boardChip;
}
async function compileP2(name, text, defines) { const { compile } = require(path.join(ROOT, 'tests', 'simrun.js')); const r = await compile(text, defines && defines.length ? { defines } : {}); if (!r.binary) throw new Error(name + ' did not compile: ' + (r.error || r.text || '')); return new Uint8Array(r.binary); }
function compileP1(name, text, defines) { const OpenSpin = require(path.join(ROOT, 'vendor', 'openspin.browser.js')); const r = OpenSpin.compile({ [name]: Buffer.from(text) }, name, defines && defines.length ? { defines } : {}); if (!r.binary) throw new Error(name + ' did not compile: ' + (r.text || '')); return new Uint8Array(r.binary); }
async function make(boardText, files) {
  const D = VBoard.parse(boardText); if (D.errors.length) return { errors: D.errors };
  const chips = {}, img = {};
  for (const c of D.chips) { const t = files[c.file]; if (t == null) return { errors: [{ line: c.line, msg: 'there is no file ' + c.file }] };
    // (v245) with the chip's symbols (those its program names), as the app's compileAs
    const used = VBoard.usedDefines({ [c.file]: t }, c.defines), k = c.file + '|' + used.join(',');
    if (!img[k]) img[k] = c.kind === 'p2' ? await compileP2(c.file, t, used) : compileP1(c.file, t, used);
    chips[c.name] = chipOf(c.kind, img[k]); }
  const B = new VBoard.Board(D, chips);
  return { board: B, desc: D, run: (s, ms) => B.run(s, ms), state: () => B.state(), chip: n => chips[n], uart: (w, baud) => B.uart(w, baud), said: (w, baud) => B.said(w, baud) };
}
module.exports = { make, chipOf, compileP1, compileP2 };
