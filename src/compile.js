// ─────────────────────────────────────────────────────────────────────────────
//  Compile: runs the PNut-TS compiler (vendor/pnut-ts.browser.js) on a
//  background thread, gathers the OBJ / FILE / #include files a program needs,
//  shows the messages in the build panel and marks error lines in the editor.
//  A top file named .spin is a P1 program: it goes to OpenSpin
//  (vendor/openspin.browser.js, the P1's compiler as WebAssembly) instead.
// ─────────────────────────────────────────────────────────────────────────────

// ── the compiler thread ─────────────────────────────────────────────────────
class CompilerClient {
  constructor() { this.worker = null; this.seq = 0; this.pending = new Map(); this.mainThread = false; }

  _start() {
    if (this.worker || this.mainThread) return;
    const lib = document.getElementById('pnut-src'), tail = document.getElementById('pnut-worker');
    try {
      if (lib && lib.textContent.trim()) {
        // single-file build: compiler and thread script are inlined as text; run them from a Blob
        const url = URL.createObjectURL(new Blob([lib.textContent, '\n', tail.textContent], { type: 'text/javascript' }));
        this.worker = new Worker(url);
      } else {
        this.worker = new Worker('vendor/pnut-worker.js');
      }
      this.worker.onmessage = e => {
        const p = this.pending.get(e.data.id); if (!p) return;
        this.pending.delete(e.data.id);
        e.data.error ? p.reject(new Error(e.data.error)) : p.resolve(e.data.result);
      };
      this.worker.onerror = e => {
        // some embedded viewers refuse background threads: fall back to running here
        e.preventDefault();
        const waiting = [...this.pending.values()]; this.pending.clear();
        this.worker.terminate(); this.worker = null; this.mainThread = true;
        for (const p of waiting) this.compile(p.args.sources, p.args.top, p.args.options).then(p.resolve, p.reject);
      };
    } catch { this.worker = null; this.mainThread = true; }
  }

  async _loadHere() {
    if (window.PNutTS) return;
    const lib = document.getElementById('pnut-src');
    const s = document.createElement('script');
    if (lib && lib.textContent.trim()) s.textContent = lib.textContent;
    else s.src = 'vendor/pnut-ts.browser.js';
    await new Promise((res, rej) => { s.onload = res; s.onerror = rej; document.head.appendChild(s); if (s.textContent) res(); });
  }

  compile(sources, top, options) {
    this._start();
    if (this.mainThread) return this._loadHere().then(async () => {
      const t = performance.now(); const r = await window.PNutTS.compile(sources, top, options);
      r.ms = Math.round(performance.now() - t); return r;
    });
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, args: { sources, top, options } });
      this.worker.postMessage({ id, sources, top, options });
    });
  }

  // stop a compile that is taking too long (the thread is restarted on the next compile)
  stop() {
    if (!this.worker) return false;
    this.worker.terminate(); this.worker = null;
    for (const p of this.pending.values()) p.reject(new Error('stopped'));
    this.pending.clear();
    return true;
  }
}

// ── the P1's compiler ───────────────────────────────────────────────────────
// Which chip a file is for goes by its name, as the tools have always had it: .spin is Spin for the P1,
// anything else is the P2's Spin2.
const chipOfName = name => /\.spin$/i.test(name || '') ? 'p1' : 'p2';
// OpenSpin compiles in a few milliseconds, so it runs here and not on a thread. The script (the compiler as
// WebAssembly, in base64) is only read on the first P1 compile.
// ── (v226) A LISTING FOR A P1 PROGRAM (Chip, 28 Nov 2026: "Can we get a listing from OpenSpin?"). OpenSpin writes none;
// this one is made here from what it does give: the binary, and the source map our build of it writes (where each Spin
// statement and each DAT line is in each object - tools/openspin-web). Every source line of every object, in the order
// the objects lie in memory, and beside the lines that made code or data: the hub address, for DAT the cog address,
// and the bytes - a DAT line's as longs when it is long-aligned, a Spin statement's bytecodes as they are.
function p1Listing(bin, map, sources, compiler) {
  const H = (v, n) => (v >>> 0).toString(16).toUpperCase().padStart(n, '0'), w16 = a => bin[a] | bin[a + 1] << 8, l32 = a => (bin[a] | bin[a + 1] << 8 | bin[a + 2] << 16 | bin[a + 3] << 24) >>> 0;
  const base = n => String(n).toLowerCase().replace(/\\/g, '/').split('/').pop().replace(/\.spin$/, '');
  const srcOf = name => { const k = Object.keys(sources).find(x => base(x) === base(name)); if (!k) return null; const b = sources[k]; return (typeof b === 'string' ? b : new TextDecoder('latin1').decode(b)).split(/\r?\n/); };
  const out = [], N = bin.length;
  out.push('Propeller 1 listing - made by Propeller Bench from ' + compiler + '\'s binary and its source map', '');
  out.push('Header   $0000  clkfreq ' + l32(0).toLocaleString('en-US') + ' Hz    clkmode $' + H(bin[4], 2) + '    checksum $' + H(bin[5], 2));
  out.push('         $0006  PBASE $' + H(w16(6), 4) + '   VBASE $' + H(w16(8), 4) + '   DBASE $' + H(w16(10), 4) + '   PCURR $' + H(w16(12), 4) + '   DCURR $' + H(w16(14), 4));
  out.push('         program ' + N.toLocaleString('en-US') + ' bytes ($0000..$' + H(N - 1, 4) + '); variables from $' + H(w16(8), 4) + ', the stack from $' + H(w16(10), 4), '');
  const objs = map.objects.slice().sort((a, b) => a.base - b.base);
  out.push('Objects, as they lie in memory');
  for (const o of objs) out.push('  $' + H(o.base, 4) + '..$' + H(o.base + o.size - 1, 4) + '  ' + map.files[o.file] + '   ' + (bin[o.base + 2] - 1) + ' method' + (bin[o.base + 2] === 2 ? '' : 's') + ', ' + bin[o.base + 3] + ' object' + (bin[o.base + 3] === 1 ? '' : 's') + '   its VAR at $' + H(o.vbase, 4));
  const bytes = (a, n, max) => { const k = Math.min(n, max), p = []; for (let i = 0; i < k; i++) p.push(H(bin[a + i], 2)); return p.join(' ') + (n > max ? ' …' : ''); };
  for (const o of objs) {
    const fi = o.file, end = o.base + o.size, L = srcOf(map.files[fi]), nm = bin[o.base + 2], no = bin[o.base + 3];
    out.push('', '═'.repeat(100), map.files[fi] + '   object at $' + H(o.base, 4) + ', ' + o.size + ' bytes', '═'.repeat(100));
    out.push('  $' + H(o.base, 4) + '  object header: size ' + w16(o.base) + ', ' + (nm - 1) + ' method' + (nm === 2 ? '' : 's') + ', ' + no + ' object' + (no === 1 ? '' : 's'));
    for (let i = 1; i < nm; i++) { const e = o.base + i * 4; out.push('  $' + H(e, 4) + '  method ' + i + ': code at $' + H(o.base + w16(e), 4) + ', ' + w16(e + 2) + ' bytes of locals'); }
    for (let i = 0; i < no; i++) { const e = o.base + (nm + i) * 4; out.push('  $' + H(e, 4) + '  object ' + (i + 1) + ': at $' + H(o.base + w16(e), 4) + ', its VAR ' + w16(e + 2) + ' bytes into this one\'s'); }
    out.push('', ' hub   cog  code                                  line  source', ' ----  ---  ------------------------------------  ----  ------');
    // what each source line made, in this object: its DAT lines and its Spin statements, each to where the next one starts
    const marks = [];
    for (const d of map.datRaw || map.dat) if (d[2] === fi && d[0] >= o.base && d[0] < end) marks.push({ a: d[0], cog: d[1], line: d[3], dat: true });
    for (const st of map.spin) if (st[1] === fi && st[0] >= o.base && st[0] < end) marks.push({ a: st[0], line: st[2], dat: false });
    marks.sort((x, y) => x.a - y.a || x.line - y.line);
    const firstMethod = nm > 1 ? o.base + w16(o.base + 4) : end, tableEnd = o.base + (nm + no) * 4;
    for (let i = 0; i < marks.length; i++) { const m = marks[i]; let nx = end; for (let j = i + 1; j < marks.length; j++) if (marks[j].a > m.a) { nx = marks[j].a; break; } if (m.dat && nx > firstMethod && m.a < firstMethod) nx = firstMethod; m.n = i + 1 < marks.length && marks[i + 1].a === m.a ? 0 : Math.max(0, nx - m.a); }      /* (lines that share an address - ORG, a plain REPEAT - made nothing themselves: the bytes are the last one's) */
    const by = new Map(); for (const m of marks) { if (!by.has(m.line)) by.set(m.line, []); by.get(m.line).push(m); }
    const row = (hub, cog, code, ln, src) => (' ' + hub.padEnd(4) + '  ' + cog.padEnd(3) + '  ' + code.padEnd(36) + '  ' + String(ln).padStart(4) + '  ' + src).replace(/\s+$/, '');
    const n = L ? L.length : Math.max(0, ...marks.map(m => m.line));
    for (let ln = 1; ln <= n; ln++) {
      const src = L ? L[ln - 1] : '', ms = by.get(ln);
      if (!ms) { out.push(row('', '', '', ln, src)); continue; }
      ms.forEach((m, k) => {
        let code;
        if (m.dat) { if (!m.n) code = ''; else if (!(m.a & 3) && !(m.n & 3)) { const q = []; for (let x = 0; x < Math.min(m.n, 16); x += 4) q.push(H(l32(m.a + x), 8)); code = q.join(' ') + (m.n > 16 ? ' …' : ''); } else code = bytes(m.a, m.n, 12); }
        else code = bytes(m.a, m.n, 12);
        out.push(row(H(m.a, 4), m.dat && m.n ? H(((m.cog >>> 0) >> 2) & 0x1FF, 3) : '', code, k ? '' : ln, k ? '' : src));
        // the rest of a long line of data: every byte, sixteen to a row
        if (m.dat && m.n > 16 && ((m.a & 3) || (m.n & 3) || m.n > 16)) for (let x = 16; x < Math.min(m.n, 256); x += 16) { const aligned = !(m.a & 3) && !(m.n & 3); let c2; if (aligned) { const q = []; for (let y = x; y < Math.min(m.n, x + 16); y += 4) q.push(H(l32(m.a + y), 8)); c2 = q.join(' '); } else c2 = bytes(m.a + x, Math.min(16, m.n - x), 16); out.push(row(H(m.a + x, 4), '', c2, '', '')); }
        if (m.dat && m.n > 256) out.push(row('', '', '… ' + (m.n - 256).toLocaleString('en-US') + ' more bytes to $' + H(m.a + m.n - 1, 4), '', ''));
      });
    }
    if (!L) out.push('  (the source of ' + map.files[fi] + ' was not at hand: addresses and bytes only)');
  }
  out.push('', 'hub: the address in the image and in hub RAM once loaded.  cog: the cog register a DAT line begins in when its code runs in a cog.',
    'code: a DAT line\'s longs (or its bytes, when it is not long-aligned); a Spin statement\'s bytecodes, up to where the next statement starts.',
    'A line that made neither has no address. The Virtual P1 steps through these same lines.');
  return out.join('\n');
}
// (v268; Chip's list of 31 Dec 2026, item 5) A P1 DAT LINE'S PLACE, ROUNDED ONCE, HERE. OpenSpin's map gives each DAT line the place it had BEFORE the
// fill that aligns it: a WORD line begins on an even byte, a LONG line, an instruction and a RES on a long. So "lg long 5" after three bytes was read a
// byte or more early by everything that asked the map - the Values box (wrong number), the Virtual P1 (no source line for that register, no name), the
// real P1's panel (a register early). Each reader had begun to round for itself; now the map is rounded once, after the listing is made (the listing
// shows the fill with the line that caused it, from the places as OpenSpin gave them: map.datRaw keeps those). A label alone on a line is not moved.
// Rounding twice changes nothing, so the readers' own rounding stays harmless.
function p1AlignDat(map, sources) {
  if (!map || !Array.isArray(map.dat) || map.datRaw) return map;
  const base = n => String(n).toLowerCase().replace(/\\/g, '/').split('/').pop().replace(/\.spin$/, ''), cache = {};
  const srcOf = fi => { if (cache[fi] !== undefined) return cache[fi]; const name = map.files[fi], k = Object.keys(sources || {}).find(x => base(x) === base(name)); if (!k) return (cache[fi] = null); const b = sources[k]; return (cache[fi] = (typeof b === 'string' ? b : new TextDecoder('latin1').decode(b)).split(/\r?\n/)); };
  map.datRaw = map.dat.map(e => e.slice());
  for (const e of map.dat) { const L = srcOf(e[2]); if (!L) continue; const al = p1DatAlignOf(L[e[3] - 1] || ''); if (al > 1) { const pad = (al - e[0] % al) % al; e[0] += pad; e[1] += pad; } }
  return map;
}
// what a P1 DAT line is aligned to: 4 a LONG line, an instruction, a RES; 2 a WORD line; 1 a BYTE line, an ORG / FIT, a label alone, an empty line
function p1DatAlignOf(text) {
  let l = String(text || '').replace(/\{[^}]*\}/g, ' ').replace(/'.*$/, '').trim(); if (/^dat\b/i.test(l)) l = l.slice(3).trim();
  const t = l.split(/\s+/).filter(Boolean); if (!t.length) return 1;
  const dir = w => { w = w.toLowerCase(); return w === 'long' || w === 'res' ? 4 : w === 'word' ? 2 : w === 'byte' ? 1 : w === 'org' || w === 'fit' ? 1 : 0; };
  let d = dir(t[0]); if (d) return d;
  if (t.length === 1) return /^(if_\w+|nop|ret)$/i.test(t[0]) ? 4 : 1;      // (one word: an instruction that needs nothing - or a label alone)
  d = dir(t[1]); if (d) return d;
  return 4;      // (an instruction, with or without its label)
}
const OpenSpinClient = {
  async load() {
    if (window.OpenSpin) return window.OpenSpin;
    const lib = document.getElementById('openspin-src');
    const s = document.createElement('script');
    if (lib && lib.textContent.trim()) s.textContent = lib.textContent;
    else s.src = 'vendor/openspin.browser.js';
    await new Promise((res, rej) => { s.onload = res; s.onerror = () => rej(new Error('vendor/openspin.browser.js did not load')); document.head.appendChild(s); if (s.textContent) res(); });
    if (!window.OpenSpin) throw new Error('the P1 compiler (OpenSpin) is not in this build');
    return window.OpenSpin;
  },
  // -> what PNutTS.compile gives, as far as a P1 build has it: { ok, binary, rows, listing, lineMap, ms, chip }
  async compile(sources, top, options) {
    const os = await this.load(); await os.init();
    const t = performance.now();
    const r = os.compile(sources, top, options || {});
    const rows = [];
    if (r.error) rows.push(r.error.line ? { file: r.error.file, line: r.error.line, severity: 'error', text: r.error.message } : { severity: 'error', text: (r.error.file ? r.error.file + ': ' : '') + r.error.message });
    // the rest of what it printed: the object tree and the size (not its banner, not the error again)
    let tree = [], skip = false;
    for (const l of r.text.split(/\r?\n/)) {
      if (/ : error : /.test(l)) { skip = true; continue; }
      if (skip || !l.trim() || /^Propeller Spin\/PASM Compiler|^Version |^Compiling\.\.\.$|^Done\.$/.test(l)) continue;
      if (/^Program size is/.test(l)) { rows.push({ severity: 'info', text: l.trim() }); continue; }
      tree.push(l);
    }
    if (tree.length > 1) rows.push({ severity: 'info', text: 'Objects: ' + tree.map(l => l.replace(/^[\s|]*\|-/, m => '  '.repeat(Math.max(0, (m.length - 2) / 2)) + '- ')).join('\n') });
    let listing = ''; if (r.ok && r.binary && r.map) { try { listing = p1Listing(r.binary, r.map, sources, 'OpenSpin ' + os.version); } catch (e) { listing = ''; } }
    if (r.ok && r.map) { try { p1AlignDat(r.map, sources); } catch (e) {} }      // (v268: after the listing, which shows the places as OpenSpin gave them)
    return { ok: r.ok, binary: r.binary, rows, output: r.text, listing, lineMap: null, map: r.map || null, ms: Math.round(performance.now() - t), chip: 'p1', compiler: 'OpenSpin ' + os.version };
  },
};

// ── which other files does a source need? ───────────────────────────────────
// OBJ child files (name : "file"), FILE "data" in DAT, and #include "file".
// (ext: what an OBJ name without an extension means - .spin2, or .spin in a P1 program)
function spin2Dependencies(text, ext = '.spin2') {
  const out = new Set();
  const withExt = n => /\.[A-Za-z0-9]+$/.test(n) ? n : n + ext;
  let block = 'con', braces = 0;
  for (const raw of text.split(/\r?\n/)) {
    // strip { } and {{ }} comments (they can span lines) and ' comments outside strings
    let line = '', inStr = false;
    for (let i = 0; i < raw.length; i++) {
      const c = raw[i];
      if (braces) { if (c === '{') braces++; else if (c === '}') braces--; continue; }
      if (inStr) { line += c; if (c === '"') inStr = false; continue; }
      if (c === '"') { inStr = true; line += c; continue; }
      if (c === '{') { braces++; continue; }
      if (c === "'") break;
      line += c;
    }
    const sec = /^(con|var|obj|pub|pri|dat)\b/i.exec(line);
    if (sec) block = sec[1].toLowerCase();
    if (block === 'obj') for (const m of line.matchAll(/:\s*"([^"]+)"/g)) out.add(withExt(m[1]));
    for (const m of line.matchAll(/\bfile\s+"([^"]+)"/gi)) out.add(m[1]);
    const inc = /^\s*#include\s+"([^"]+)"/i.exec(line);
    if (inc) out.add(withExt(inc[1]));
  }
  return [...out];
}

// ── build panel ─────────────────────────────────────────────────────────────
// (v235) gather and parseOutput were setupCompiler's own; they are out here so that the helper for an outside AI
// (tools/bench-mcp, Node, no page) compiles by the same two as the page does. findFile(name) -> bytes or null.
async function benchGather(topName, topBytes, over, findFile) {   // over: { name: text } in place of those files (the assistant's trial edits)
  const sources = { [topName]: topBytes }, missing = [];
  const queue = [[topName, topBytes]], seen = new Set([topName.toLowerCase()]);
  const overKey = over ? new Map(Object.entries(over).map(([k, v]) => [k.toLowerCase(), v])) : null;
  const ext = chipOfName(topName) === 'p1' ? '.spin' : '.spin2';
  const latin1 = b => { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return s; };
  // (v253, Tharkun) a file from the Propeller Tool can be UTF-16 with a byte-order mark: read as one byte a character
  // its OBJ and FILE lines were not seen, so what IT needs was never fetched ("Cannot find ..." with the folder chosen)
  const srcText = b => { const le = b[0] === 0xFF && b[1] === 0xFE, be = b[0] === 0xFE && b[1] === 0xFF; if (!le && !be) return latin1(b);
    let s = ''; for (let i = 2; i + 1 < b.length; i += 2) s += String.fromCharCode(le ? b[i] | b[i + 1] << 8 : b[i] << 8 | b[i + 1]); return s; };
  while (queue.length) {
    const [, bytes] = queue.shift();
    for (const dep of spin2Dependencies(srcText(bytes), ext)) {
      if (seen.has(dep.toLowerCase())) continue;
      seen.add(dep.toLowerCase());
      const o = overKey && (overKey.get(dep.toLowerCase()) ?? overKey.get(dep.split(/[\\/]/).pop().toLowerCase()));
      const b = o != null ? new TextEncoder().encode(o.replace(/\n/g, '\r\n')) : await findFile(dep);
      if (!b) { missing.push(dep); continue; }
      sources[dep] = b;
      if (/\.spin2?$/i.test(dep)) queue.push([dep, b]);
    }
  }
  return { sources, missing };
}
// turn compiler output into tidy rows: { file, line, severity, text }
function benchParseOutput(output) {
  const rows = [], seen = new Set();
  for (let l of output.split(/\r?\n/)) {
    l = l.replace(/\/work\//g, '').trim();
    if (!l) continue;
    let m = /^(.+?):(\d+):(error|warning):\s*(.*)$/i.exec(l);
    if (m) { const key = m[4].trim(); seen.add(key); rows.push({ file: m[1], line: +m[2], severity: m[3].toLowerCase(), text: key }); continue; }
    l = l.replace(/^\{notSet\}:\s*/, '');
    m = /^(ERROR|WARNING)-\s*(.*)$/.exec(l);
    if (m) { if (!seen.has(m[2].trim())) rows.push({ severity: m[1].toLowerCase(), text: m[2].trim() }); continue; }
    if (/^Wrote /.test(l)) continue;           // the virtual files aren't the user's business
    rows.push({ severity: 'info', text: l });
  }
  return rows;
}

function setupCompiler({ ed, host, getFile, project, $ }) {
  const compiler = new CompilerClient();
  window.spin2compiler = compiler;
  const panel = $('buildpanel'), body = $('bp-msgs'), listEl = $('bp-list'), statusEl = $('bp-status');
  const files = new Map();              // files added by the user: lower-case name -> { name, bytes }
  let folder = null;                    // a folder the user chose: a directory handle (browser File System Access) or, in a
                                        // browser without it, { name, picked } - the folder's files as a file input gave them
  let last = null;                      // last result: { top, binary, listing, files, ... }
  let view = 'messages';
  let busy = false, timer = 0;

  const canFolder = 'showDirectoryPicker' in window && window.self === window.top;
  // Choose folder... without the File System Access API (Firefox, Safari, a page inside another): a folder input gives the
  // folder's files for reading. Nothing can be written back there, and the button's hover text says so.
  $('bp-folder').hidden = host.isElectron;
  if (!canFolder) $('bp-folder').title = 'Open a project folder: the compiler reads OBJ and FILE files from it. This browser cannot write back into it; Chrome and Edge can. It will ask to \u201Cupload\u201D the folder: that only lets this page read it - nothing is sent anywhere';

  function show(open = true) { panel.hidden = !open; ed.resize && ed.resize(); window.dispatchEvent(new Event('resize')); }

  // (v255-pre7; Chip, 18 Dec 2026, 02:50: "what can we do about this nuisance of always having to select a folder before things work? ...
  // Can the last folder be remembered, and then we can be prompted to allow its use, rather than being given an error on a compile
  // attempt?") THE FOLDER IS REMEMBERED. Its handle is kept in the browser (window.spin2place, IndexedDB). On the next visit Chrome
  // either still allows it ("Allow on every visit": it is simply the folder again, nothing asked) or wants to be asked: then it is
  // `kept`, and the first time a Compile needs a file from the folder Chrome's own question comes up (requestPermission - it needs
  // the press of Compile / F8 behind it; a compile nobody pressed for cannot ask, and the "needs" row then offers Allow folder NAME).
  // Said no: nothing more is asked in that compile; the row offers it again. clear forgets the folder.
  let kept = null, mayAsk = 0, askedAt = -1e9;
  async function wakeFolder(ask) {
    if (folder || !kept) return !!folder;
    const h = kept;
    for (const mode of ['readwrite', 'read']) { try { let p = await h.queryPermission({ mode });
        if (p !== 'granted' && ask && mode === 'readwrite') { askedAt = performance.now(); p = await h.requestPermission({ mode }); }
        if (p === 'granted') { if (!folder) { folder = h; kept = null; } return true; } } catch (e) {} }
    return false;
  }
  if (canFolder && window.spin2place && window.spin2place.folder) window.spin2place.folder().then(async h => { if (!h || folder || !h.queryPermission) return; kept = h; if (await wakeFolder(false)) render(); }, () => {});
  async function readFromFolder(name) {
    if (!folder && kept && mayAsk && performance.now() - askedAt > 4000) await wakeFolder(true);
    if (!folder) return null;
    if (folder.picked) {
      const key = name.split(/[\\/]/).filter(p => p && p !== '.').join('/').toLowerCase();
      const f = folder.picked.get(key) || folder.picked.get(key.split('/').pop());
      try { return f ? { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) } : null; } catch { return null; }
    }
    try {
      let dir = folder; const parts = name.split(/[\\/]/).filter(p => p && p !== '.');
      for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p);
      const want = parts[parts.length - 1].toLowerCase();
      for await (const [n, h] of dir.entries()) if (h.kind === 'file' && n.toLowerCase() === want)
        return { name: parts.slice(0, -1).concat(n).join('/'), handle: h, bytes: new Uint8Array(await (await h.getFile()).arrayBuffer()) };
    } catch {}
    return null;
  }

  // a file OBJ / FILE / #include names, from (in order) an open tab, the added files, the chosen folder, or
  // (Electron) beside the top file: { name, bytes, handle? } or null
  async function locate(name) {
    const tab = project && project.byName(name);
    if (tab) return { name: tab.name, bytes: new TextEncoder().encode(tab.buf.text.replace(/\n/g, '\r\n')), tab };
    const base = name.split(/[\\/]/).pop().toLowerCase();
    const p = files.get(name.toLowerCase()) || files.get(base);
    if (p) {                // (v255-pre4) an added file that has its file (it was dropped on the page) is read again when the file is newer: a build is of the file as it is
      if (p.handle) { try { const f = await p.handle.getFile(); if (f.lastModified !== p.at) { p.bytes = new Uint8Array(await f.arrayBuffer()); p.at = f.lastModified; } } catch (e) {} }
      return { name: p.name, bytes: p.bytes }; }
    const f = await readFromFolder(name); if (f) return f;
    const file = getFile();
    if (host.readNear && file && file.path) { const b = await host.readNear(file.path, name); if (b) return { name, bytes: new Uint8Array(b) }; }
    // (v256-pre10; Macca: "Allow the javascript compiler code to ask for missing files ... using a user defined function (this should
    // allow to use the library paths)") THE HOST PROGRAM IS ASKED LAST: PropellerBench.missingFile(name, forFile) -> bytes, text or null
    { const pb = window.PropellerBench, f = pb && pb.missingFile;
      if (typeof f === 'function') { try { const b = await f(String(name), file && file.name || (project && (project.top || project.active) || {}).name || '');
        if (typeof b === 'string') return { name, bytes: new TextEncoder().encode(b.replace(/\r?\n/g, '\r\n')), given: true };
        if (b instanceof ArrayBuffer || ArrayBuffer.isView(b)) return { name, bytes: b instanceof Uint8Array ? b : new Uint8Array(b.buffer || b, b.byteOffset || 0, b.byteLength), given: true }; } catch (e) {} } }
    // (v257-pre11) and then a linked helper of another editor (bench link / send --lib FOLDER): src/ailink.js missing
    { const L = window.spin2ailink; if (L && L.missing) { try { const b = await L.missing(String(name), file && file.name || (project && (project.top || project.active) || {}).name || ''); if (b) return { name, bytes: b, given: true }; } catch (e) {} } }
    return null;
  }
  async function findFile(name) { const f = await locate(name); return f ? f.bytes : null; }

  // the open file plus everything it pulls in, recursively
  // (while files are gathered for a compile - any compile: Compile, a Run that compiles first - the kept folder may be asked for: readFromFolder)
  const gather = async (topName, topBytes, over) => { mayAsk++; try { return await benchGather(topName, topBytes, over, findFile); } finally { mayAsk--; } };

  const esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

  const parseOutput = benchParseOutput;

  let viewWas = null, errShown = '', autoMsgs = false;
  function render() {
    for (const b of panel.querySelectorAll('.bp-tab')) b.classList.toggle('on', b.dataset.view === view);
    $('bp-savebin').disabled = !(last && last.binary);      // (v264: Save .bin is in the File menu too - Chip, 28 Dec 2026: "putting the Save .bin in both places would be good")
    { const fb = $('bp-folder'); if (fb) fb.textContent = folder && folder.name ? 'Folder: ' + folder.name + '…' : 'Choose folder…'; }      // (first: render leaves early for some views)
    $('bp-listing').disabled = !(last && last.listing);
    // (v264-pre4) THE VIEW NO LONGER HIDES ANYTHING: Pins, Terminal, Messages and Listing are four panes, each shown by its own button (src/app.js,
    // window.spin2panes). The view is still what the code asks about ("is the Virtual chip's panel the one in front?") and it says which Terminal the
    // Terminal pane holds. WHEN THE VIEW CHANGES: a compile that failed shows Messages by itself (Chip: "Agreed"), the real Terminal asked for shows
    // the Terminal pane, Listing asked for shows the Listing; a Virtual run starting opens nothing its user has put away.
    body.hidden = false; listEl.hidden = false; $('bp-term').hidden = false; $('vp2').hidden = false;
    if (view !== viewWas) { const was = viewWas; viewWas = view; const P = window.spin2panes;
      if (window.spin2tools && window.spin2tools.sync) window.spin2tools.sync();      // (the Tools column came when #vp2 lost its hidden mark; it is never hidden now, so the view's change says it)
      if (P && was !== null) { if (view === 'terminal') P.show('term', true); else if (view === 'listing') P.show('list', true); } }
    { const P = window.spin2panes, bad = !!(last && ((last.rows && last.rows.some(r => r.severity === 'error')) || (last.missing && last.missing.length))), key = last ? last.stamp + ':' + bad : ''; if (P && bad && key !== errShown) { errShown = key; if (!P.state.msgs) { P.show('msgs', true); P.touched.msgs = false; autoMsgs = true; } }
      else if (!bad && key !== errShown) { errShown = key; if (P && last && autoMsgs && !P.touched.msgs && P.state.msgs) P.show('msgs', false); if (last) autoMsgs = false; } }      // (opened by the app for an error and not touched since: put away again by the compile that comes clean)
    if (view === 'vp2') { if (window.spin2vp2) window.spin2vp2.draw(); }
    if (last && last.listing) { if (listEl.dataset.for !== String(last.stamp)) { listEl.textContent = last.listing; listEl.dataset.for = last.stamp; } } else if (listEl.textContent) { listEl.textContent = ''; listEl.dataset.for = ''; }
    { const b = $('list-savebin'); if (b) b.disabled = !(last && last.binary); }
    if (!last) { body.innerHTML = `<div class="bp-hint">Press <b>Compile</b> (F8) to build the open file: a <b>.spin2</b> file for the P2 with PNut-TS, a <b>.spin</b> file for the P1 with OpenSpin.</div>`; return; }
    let h = '';
    if (last.missing && last.missing.length) {
      const them = last.missing.length > 1 ? 'them' : 'it';
      h += `<div class="bp-row warning"><span class="bp-sev">needs</span><span>${last.missing.map(esc).join(', ')} — ` +
           (kept ? `<a href="#" data-act="allow" title="Let the page read this folder again: the browser asks once, then it compiles">Allow folder ${esc(kept.name)}</a> (the one used last time). Or: ` : `a web page can only read files you give it: `) +
           `<a href="#" data-act="files" title="Give the page the files the program needs: OBJ child files and FILE data files. They are not opened in tabs">Add files…</a>` +
           (!host.isElectron ? `, <a href="#" data-act="folder" title="Open the program's folder: the compiler reads OBJ and FILE files from it, and Save writes back into it">Choose folder…</a> (the one ${esc(last.top)} is in)` : '') +
           `, or drop ${them} on the editor. It compiles again once ${last.missing.length > 1 ? 'they are' : 'it is'} added.</span></div>`;
    }
    for (const r of last.rows) {
      const where = r.file ? `${esc(r.file)}:${r.line}` : '';
      const jump = !!r.file;
      // (v261, the comfort audit, lane 6: rules D and J) a message that goes to its line says so in its hover, is a stop of Tab and answers Enter; Down / Up go along the messages
      h += `<div class="bp-row ${r.severity}${jump ? ' jump' : ''}" ${jump ? `data-file="${esc(r.file)}" data-line="${r.line - 1}" tabindex="0" role="link" title="Go to line ${r.line} of ${esc(r.file)}"` : ''}>` +
           (r.severity !== 'info' ? `<span class="bp-sev">${r.severity}</span>` : '') +
           (where ? `<span class="bp-where">${where}</span>` : '') + `<span${r.text.includes('\n') ? ' style="white-space:pre"' : ''}>${esc(r.text)}</span></div>`;
    }
    if (files.size || folder) {
      h += `<div class="bp-files">Files available to OBJ / FILE: ${folder ? `folder <b>${esc(folder.name)}</b>` : ''}` +
           `${folder && files.size ? ', ' : ''}${[...files.values()].map(p => esc(p.name)).join(', ')}` +
           ` <a href="#" data-act="clear" title="Forget these files and the folder: the compiler no longer reads them. Nothing on your disk is touched">clear</a></div>`;
    }
    // (v255-pre5; Chip, 17 Dec 2026: "I feel like these should be under File" - "you had to hit Virtual before you could even see these two actions")
    // Add files... and Choose folder... are in the File menu now (index.html; the same two buttons): the folder's item says which folder is chosen
    body.innerHTML = h || '<div class="bp-hint">No messages. A compile\'s errors and warnings are listed here; a click on one goes to its line.</div>';
  }

  // (v252) a standing notice (Share run's REPLAY line): another message shows over it for 5 s, then it comes back
  let sticky = null, stickyT = 0, overUntil = 0;
  function setStatus(html, cls = '') {
    statusEl.innerHTML = html; statusEl.className = cls;
    if (sticky && html !== sticky.html) {
      overUntil = performance.now() + 5000; clearTimeout(stickyT);
      stickyT = setTimeout(() => { overUntil = 0; if (sticky) { statusEl.innerHTML = sticky.html; statusEl.className = sticky.cls; } }, 5000);
    }
  }
  function setSticky(html, cls = '', force = false) {
    if (html == null) { sticky = null; clearTimeout(stickyT); overUntil = 0; return; }
    sticky = { html, cls };
    if (force) { clearTimeout(stickyT); overUntil = 0; }
    if (performance.now() >= overUntil) { statusEl.innerHTML = html; statusEl.className = cls; }
  }

  // DEBUG mode: the toolbar switch, for compiles, downloads and the virtual P2 alike (remembered)
  const debugBox = $('bp-debug');
  try { debugBox.checked = localStorage.getItem('spin2.debug') === '1'; } catch {}
  const debugMode = () => debugBox.checked ? 'on' : 'off';

  // the compiler for the chip the top file's name says: PNut-TS on its thread, or OpenSpin here
  // (v248-pre4; Chip, 11 Dec 2026, of a stop on the empty line after a method's last statement: "In some cases, the
  // simulator stops on empty lines, like it went too far.") NO STOP ON A LINE WITH NO CODE: the compiler's line map
  // files a method's closing return - the one it adds itself - under the line after the method's last statement, an
  // empty line or a comment (or one past the file's end). A step out of the last statement stopped there. Such a
  // place is taken out of the map, so those bytecodes belong to the statement before them and the step goes on to
  // the caller.
  const noBlankStops = (r, sources) => {
    const m = r && r.lineMap; if (!m || !m.sites || !m.files) return r;
    const texts = m.files.map(f => { const k = Object.keys(sources).find(n => n.toLowerCase() === String(f).toLowerCase() || n.toLowerCase().split(/[\\/]/).pop() === String(f).toLowerCase()); return k ? new TextDecoder('latin1').decode(sources[k]).split(/\r?\n/) : null; });
    const keep = [];
    for (let i = 0; i + 2 < m.sites.length; i += 3) { const L = texts[m.sites[i + 1]], t = L && L[m.sites[i + 2] - 1]; if (L && (t === undefined || /^\s*('.*)?$/.test(t))) continue; keep.push(m.sites[i], m.sites[i + 1], m.sites[i + 2]); }
    // (v248-pre14) AND ONE PLACE FOR A LINE'S RUN OF CODE: the compiler also marks the part of a line that comes after a
    // method call in it (ring[head] := math.limit(...) has a place at its start and another where the result is
    // stored). A step back from the method took that second place for the start of a line and stopped on the line
    // again, though nothing more was to be called from it. Of places that follow one another in the code for the same
    // line, only the first is kept (a loop's line that comes again further on, after other lines, keeps its place there).
    const tri = []; for (let i = 0; i + 2 < keep.length; i += 3) tri.push([keep[i], keep[i + 1], keep[i + 2]]);
    tri.sort((x, y) => x[0] - y[0]);
    const one = []; let pf = -1, pl = -1;
    for (const [a, fi, ln] of tri) { if (fi === pf && ln === pl) continue; one.push(a, fi, ln); pf = fi; pl = ln; }
    if (one.length !== m.sites.length) m.sites = one;
    return r;
  };
  const compileFor = (sources, top, options) => chipOfName(top) === 'p1' ? OpenSpinClient.compile(sources, top, options && options.defines ? { defines: options.defines } : {}) : Promise.resolve(compiler.compile(sources, top, options)).then(r => noBlankStops(r, sources));

  // (lane 6; the newcomer's stopper 1) THE FILE IN FRONT AND THE BUILD: other - the file in front is not the top file; note - nor is it one of the files the
  // build used (an object of the top file's is part of the build)
  const frontOf = sources => { try { const a = project && project.active, n = a ? project.compileName(a) : '', top = topName(); if (!n || n.toLowerCase() === top.toLowerCase()) return { name: n, other: false, note: false };
      return { name: n, top, other: true, note: !Object.keys(sources || {}).some(k => k.toLowerCase() === n.toLowerCase()) }; } catch (x) { return { name: '', other: false, note: false }; } };
  async function compile(keepView = false) {
    if (busy) return;
    show(true); if (!keepView) view = 'messages';
    const top = topName();
    // what this build is of, taken now: the text may change while it compiles, and the result must not
    // be filed under the newer text (a stale binary would then pass for an up-to-date one)
    const srcNow = topText(), keyAtStart = keyNow(), debugAtStart = debugBox.checked;
    const topBytes = new TextEncoder().encode(srcNow.replace(/\n/g, '\r\n'));
    busy = true; $('bp-stop').hidden = false; $('tb-compile') && $('tb-compile').classList.add('on');
    const t0 = performance.now();
    setStatus(`Compiling <b>${esc(top)}</b>…`, 'busy');
    timer = setInterval(() => setStatus(`Compiling <b>${esc(top)}</b>… ${((performance.now() - t0) / 1000).toFixed(0)} s`, 'busy'), 1000);
    try {
      const { sources, missing } = await gather(top, topBytes);
      const chip = chipOfName(top);
      const debug = debugAtStart && chip === 'p2';      // (the P1 has no DEBUG)
      const r = await compileFor(sources, top, { debug });
      const rows = r.rows || parseOutput(r.output);
      // (v261-pre6, lane 6; the newcomer's stopper 6: an empty top .spin answered "Can not find/open file" - the file is there, it is empty) AN EMPTY TOP
      // FILE IS SAID TO BE EMPTY, on the P1 as on the P2 (whose compiler says "No PUB method or DAT block found")
      const empty = !r.ok && !srcNow.trim();
      if (empty) { const said = 'This file is empty: there is no PUB method in it to run. It is the TOP file - to build another, double-click that file\'s tab.'; let hit = false;
        for (const x of rows) if (x.severity === 'error' && /can ?not find\/open file|no pub method/i.test(x.text || '')) { x.text = said; if (!x.file) x.file = top; if (!x.line) x.line = 1; hit = true; }
        if (!hit) rows.unshift({ file: top, line: 1, severity: 'error', text: said }); }
      // (v262-pre3; his word of 25 Dec 22:51, STYLE-GUIDE 11 rule 13; the newcomer's W17: a P1 program typed into a .spin2 fails with 'Expected "("' - true, and
      // no help) A P1 PROGRAM IN A .spin2 FILE: when the compile fails and the file the first error is in is a .spin2 that shows plain Spin1 - a PUB or PRI
      // with no (), dira[..], outa[..], or ~~ - that error's message gains a second line. Only on those four signs; comments and strings are not looked in.
      // the four signs of plain Spin1 in a text (rule 13): PUB / PRI name with no "(" after it; dira[ ; outa[ ; ~~  - outside comments and strings
      const looksSpin1 = text => { const t = String(text || '').replace(/\{\{[\s\S]*?\}\}|\{[\s\S]*?\}/g, ' ').replace(/"[^"\n]*"/g, '""').replace(/'[^\n]*/g, '');
        return /^[ \t]*(?:pub|pri)[ \t]+[a-z_]\w*[ \t]*(?:$|[|:])/im.test(t) || /\b(?:dira|outa)[ \t]*\[/i.test(t) || /~~/.test(t); };
      if (!r.ok && !empty && chip === 'p2') { const row1 = rows.find(x => x.severity === 'error' && x.file && /\.spin2$/i.test(x.file));
        if (row1 && !/Propeller 1 program/.test(row1.text || '')) { const same = n => n.toLowerCase().split(/[\\/]/).pop() === row1.file.toLowerCase().split(/[\\/]/).pop();
          let text = same(top) ? srcNow : ''; if (!text) { const k = Object.keys(sources).find(same), b = k ? sources[k] : null; text = b == null ? '' : typeof b === 'string' ? b : new TextDecoder('latin1').decode(b); }
          if (looksSpin1(text)) row1.text = (row1.text || '') + '\nThis looks like a Propeller 1 program: a P1 program is a .spin file.'; } }
      last = { top, missing, rows, binary: r.ok ? r.binary : null, listing: r.listing, ok: r.ok, ms: r.ms, lineMap: r.lineMap, map: r.map || null, chip, sources,      // (sources: every file it used - v252, Share run)
               debug, flashLoader: r.flashLoader, source: srcNow, key: keyAtStart, stamp: performance.now() };
      { const m = r.ok && r.lineMap && /^OBJ bytes:\s*([\d_,]+)/m.exec(r.listing || ''); if (m) r.lineMap.objBytes = +m[1].replace(/\D/g, ''); }      // (v259-pre15: the program's own size - its variables begin there: which object a cog is in, src/p2sim-worker.js setMap)
      // compiler marks in every tab they belong to (the top file's go on the top tab)
      const byFile = new Map();
      for (const x of rows) if (x.file && x.severity !== 'info') {
        const k = x.file.toLowerCase() === top.toLowerCase() ? top : x.file;
        (byFile.get(k) || byFile.set(k, []).get(k)).push({ line: x.line - 1, message: x.text, severity: x.severity });
      }
      if (project) { const all = new Map(project.docs.map(d => [project.compileName(d), []])); for (const [k, v] of byFile) all.set(k, v); project.setDiagnostics(all); }
      else ed.setDiagnostics(byFile.get(top) || []);
      const errs = rows.filter(x => x.severity === 'error').length;
      // (v261-pre6, lane 6; the newcomer's stopper 1, FINDINGS-9: "The file in front is not the one that is built - and Compile says all is well") THE
      // STATUS SAYS WHICH FILE WAS BUILT WHEN IT IS NOT THE ONE IN FRONT: the top file is named as the TOP file, and the file in front - when the build did
      // not use it (it is no object of the top file's) - is said not to have been compiled, with the way to make it the top file.
      // (v261-pre7; the newcomer on pre6: "the sentence is green, behind a green tick, and at 1366 it is cut at 'to make...'") the words about the file in
      // front are AMBER, SHORT, and BEFORE the bytes, so that they are read and not cut; frontOf() is asked again when a run or a load takes this build
      const F = frontOf(sources), isTop = F.other ? ' (the TOP file)' : '', front = F.note ? ` · <span style="color:#ffb02e"><b>${esc(F.name)}</b> in front was NOT compiled: double-click its tab to make it the top file</span>` : '';
      if (r.ok) setStatus(`✓ <b>${esc(top)}</b>${isTop}${front} — ${chip === 'p1' ? 'P1 · ' : ''}${r.binary.length.toLocaleString()} bytes${debug ? ' with DEBUG' : ''} · ${r.ms} ms`, 'ok');
      else setStatus(`✗ <b>${esc(top)}</b>${isTop} — ${empty ? 'it is empty' : (errs || 'an') + ' error' + (errs === 1 || !errs ? '' : 's')}${front}`, 'err');
      if (!r.ok) {
        view = 'messages';
        const first = rows.find(x => x.file && x.severity === 'error');
        if (first && project && !project.isActive(first.file) && !(first.file.toLowerCase() === top.toLowerCase() && project.active === project.top)) await project.reveal(first.file.toLowerCase() === top.toLowerCase() ? project.compileName(project.top) : first.file, first.line - 1);
        else { const firstErr = ed.diagnostics[0]; if (firstErr) jumpTo(firstErr.line, false); }
      }
      // (v214) the hint the compiler does not give: a name the program declares that is a word of the language
      // (`step long 0`, a local called `loc`) fails darkly where it is USED. The word lists only suspect a name
      // (src/lint.js); it is PROVED by compiling again with it renamed - if the first error moves or goes, it is said
      if (!r.ok && window.spin2lint) { try {                                    // (v218: a P1 program too, by the P1's words)
        const first = rows.find(x => x.severity === 'error'), key = x => x ? x.line + ':' + x.text : 'ok';
        for (const c of window.spin2lint.reserved(srcNow, chip).slice(0, 3)) {
          const name = /^"([^"]+)"/.exec(c.text)[1], what = (/\(([^)]+)\) and cannot/.exec(c.text) || [])[1] || 'a reserved word';
          const b2 = new TextEncoder().encode(srcNow.replace(new RegExp('\\b' + name + '\\b', 'gi'), name + '_renamed').replace(/\n/g, '\r\n'));
          const g = await gather(top, b2), r2 = await compileFor(g.sources, top, { debug }), rows2 = r2.rows || parseOutput(r2.output), f2 = rows2.find(x => x.severity === 'error');
          if (r2.ok || key(f2) !== key(first)) { rows.push({ severity: 'info', file: top, line: c.line, text: `Hint: "${name}" (declared on line ${c.line}) is a reserved word in ${chip === 'p1' ? 'Spin' : 'Spin2'} - ${what} - and cannot be used as a name. Rename it${r2.ok ? ' and the program compiles' : ''}.` }); break; }
        } } catch (e) { console.warn(e); } }
    } catch (e) {
      if (e.message === 'stopped') setStatus('Compile stopped', 'err');
      else { setStatus('The compiler failed: ' + esc(e.message), 'err'); console.error(e); }
    } finally {
      clearInterval(timer); busy = false; $('bp-stop').hidden = true;
      $('tb-compile') && $('tb-compile').classList.remove('on');
      render();
    }
  }

  // what the next compile would be built from: if nothing changed, the last result still stands
  // (the top file's text and the text of each file it pulls in, wherever that comes from: opening an object in a
  // tab doesn't change the program, editing it does)
  // (v227-pre23) of: another top than the one chosen now - the program that RUNS, when a new top was opened meanwhile
  function keyNow(of) {
    const tn = of && project && of.toLowerCase() !== topName().toLowerCase() ? of : topName(), tt = tn === topName() ? topText() : (project.textOf(tn) ?? '');
    const parts = [tn, debugMode(), tt];
    if (project) {
      const seen = new Set([tn.toLowerCase()]), q = [tt];
      const textOf = n => { const t = project.textOf(n); if (t != null) return t;
        const f = files.get(n.toLowerCase()) || files.get(n.split(/[\\/]/).pop().toLowerCase());
        return f ? new TextDecoder('latin1').decode(f.bytes).replace(/\r\n?/g, '\n') : null; };
      const ext = chipOfName(tn) === 'p1' ? '.spin' : '.spin2';
      while (q.length) for (const n of spin2Dependencies(q.shift(), ext)) {
        if (seen.has(n.toLowerCase())) continue; seen.add(n.toLowerCase());
        const t = textOf(n); if (t == null) continue;
        parts.push(n, t); if (/\.spin2?$/i.test(n)) q.push(t);
      }
    }
    return parts.join('\u0000');
  }
  // the top file: its name for the compiler (made to end in .spin2, unless it is a P1's .spin) and its text
  function topName() {
    const file = getFile();
    let top = (file ? file.name : 'Untitled.spin2').replace(/[\\/]/g, '_');
    if (!/\.spin2?$/i.test(top)) top = top.replace(/\.[^.]*$/, '') + '.spin2';
    return top;
  }
  const topText = () => project && project.top ? project.top.buf.text : ed.text;

  function jumpTo(line, focus = true) {
    const pos = { line, ch: (ed.buf.lines[line] || '').search(/\S|$/) };
    ed.setSelection(pos, pos);
    if (focus) ed.focus();
  }

  async function addFiles() {
    const inp = window.pickerInput({ multiple: true });       // (v227) in the page until it answers: Safari
    inp.onchange = async () => {
      const got = [...inp.files]; inp.remove();
      for (const f of got) files.set(f.name.toLowerCase(), { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
      render();
      if (last && last.missing && last.missing.length) compile();
    };
    inp.click();
  }
  // the folder through a file input: each file under its path inside the folder, and under its bare name (the first found,
  // the folder's own level before its subfolders). The files are read when the compiler asks for them.
  async function chooseFolderByInput() {
    if (window.benchFolderAsk && !(await window.benchFolderAsk('Propeller Bench reads a file from it only when the compiler needs it.'))) return;      // (v268-pre10: the app's word before the browser's "Upload N files to this site?")
    const inp = window.pickerInput({ webkitdirectory: true, multiple: true });
    inp.onchange = () => {
      const got = [...inp.files]; inp.remove();
      if (!got.length) return;
      const rel = f => (f.webkitRelativePath || f.name).split('/');
      const picked = new Map();
      got.sort((a, b) => rel(a).length - rel(b).length);
      for (const f of got) {
        const parts = rel(f), inside = (parts.length > 1 ? parts.slice(1) : parts).join('/').toLowerCase();
        picked.set(inside, f);
        if (!picked.has(f.name.toLowerCase())) picked.set(f.name.toLowerCase(), f);
      }
      folder = { name: rel(got[0]).length > 1 ? rel(got[0])[0] : 'folder', picked };
      render();
      if (last && last.missing && last.missing.length) compile();
    };
    inp.click();
  }
  async function chooseFolder() {
    if (!canFolder) return chooseFolderByInput();
    // (v232-pre10) it opens where the last file or folder was (window.spin2place, src/app.js), and the folder chosen is the next one's start
    const P = window.spin2place, dir = o => (P ? P.pick(x => window.showDirectoryPicker(x), o) : window.showDirectoryPicker(o));
    try { folder = await dir({ mode: 'readwrite' }); } catch (e) { if (e && e.name === 'AbortError') return; try { folder = await dir({ mode: 'read' }); } catch { return; } }
    if (P && folder) { P.seen(folder); if (P.setFolder) P.setFolder(folder); }
    kept = null; render();
    if (last && last.missing && last.missing.length) compile();
  }

  async function saveBinary() {
    if (!last || !last.binary) { const s = $('bp-status'); if (s) s.textContent = 'Save .bin: compile the program first - there is no binary yet'; return; }
    const name = last.chip === 'p1' ? last.top.replace(/\.spin$/i, '.binary') : last.top.replace(/\.spin2$/i, '.bin');
    await host.saveBinary(getFile(), name, last.binary);
  }

  body.addEventListener('keydown', e => { const row = e.target.closest && e.target.closest('.bp-row.jump'); if (!row || e.target !== row || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); row.click(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const all = [...body.querySelectorAll('.bp-row.jump')], n = all[all.indexOf(row) + (e.key === 'ArrowDown' ? 1 : -1)]; if (n) { e.preventDefault(); n.focus(); } } });
  body.addEventListener('click', e => {
    const a = e.target.closest('[data-act]');
    if (a) { e.preventDefault(); ({ files: addFiles, folder: chooseFolder, clear: () => { files.clear(); folder = null; kept = null; try { window.spin2place.setFolder(null); } catch {} render(); },
      allow: async () => { askedAt = performance.now(); if (await wakeFolder(true)) { render(); compile(); } } })[a.dataset.act](); return; }
    const row = e.target.closest('.bp-row.jump');
    if (row) {
      const f = row.dataset.file;
      if (project && last) project.reveal(f.toLowerCase() === last.top.toLowerCase() ? project.compileName(project.top) : f, +row.dataset.line);
      else jumpTo(+row.dataset.line);
    }
  });
  for (const b of panel.querySelectorAll('.bp-tab')) b.addEventListener('click', () => { view = b.dataset.view; render(); });
  $('bp-files').addEventListener('click', addFiles);
  $('bp-folder').addEventListener('click', chooseFolder);
  $('bp-savebin').addEventListener('click', saveBinary); { const b = $('list-savebin'); if (b) b.addEventListener('click', saveBinary); } { const b = $('tb-savebin'); if (b) b.addEventListener('click', saveBinary); }
  $('bp-stop').addEventListener('click', () => compiler.stop());
  $('bp-close').addEventListener('click', () => { if (window.spin2details) window.spin2details.set(false); else show(false); ed.focus(); });      // (v264; Chip agreed 27 Dec: the X shuts the Details only - the control row stays)
  debugBox.addEventListener('change', () => {
    try { localStorage.setItem('spin2.debug', debugBox.checked ? '1' : '0'); } catch {}
    // a running virtual P2 starts again with the new setting; otherwise just recompile
    if (view === 'vp2' && window.spin2vp2 && window.spin2vp2.state) window.spin2vp2.simulate({ keepRaw: true });
    else if (last) compile();
  });
  // drag the panel's top edge to resize it
  $('bp-resize').addEventListener('pointerdown', e => {
    e.preventDefault();
    const y0 = e.clientY, h0 = panel.offsetHeight;
    const move = ev => { panel.style.height = Math.max(90, Math.min(window.innerHeight - 150, h0 - (ev.clientY - y0))) + 'px'; };
    const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); if (window.spin2vp2) window.spin2vp2.draw(); };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  });

  // files can also be dropped onto the panel
  panel.addEventListener('dragover', e => { e.preventDefault(); e.stopPropagation(); });
  panel.addEventListener('drop', async e => {
    e.preventDefault(); e.stopPropagation();
    { const run = [...e.dataTransfer.files].find(f => /\.benchrun$/i.test(f.name)); if (run && window.spin2shareRun) { window.spin2shareRun.open(new Uint8Array(await run.arrayBuffer()), run.name); return; } }      // (v252: a Share run file)
    for (const f of e.dataTransfer.files) files.set(f.name.toLowerCase(), { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
    render();
    if (last && last.missing && last.missing.length) compile();
  });
  render();

  // hover (v218): another file's text by name, for a child object's constants (obj#NAME in a P1 program)
  ed.fileText = name => { const t = project && project.textOf(name); if (t != null) return t; const f = files.get(String(name).toLowerCase()); return f ? new TextDecoder('latin1').decode(f.bytes) : null; };
  // hover: a constant's value from the last good compile of exactly the text in the editor
  ed.compiledConst = word => {
    const m = last && last.ok && last.key === keyNow() && last.lineMap && last.lineMap.conSymbols;
    if (!m) return null;
    const here = (project && project.activeName()) || last.top;
    const key = Object.keys(m).find(k => k.toLowerCase() === here.toLowerCase());
    const sym = key && m[key].find(x => x[0] === word.toUpperCase());
    return sym ? [sym[1], sym[2]] : null;
  };

  // (v256-pre8) THE CHOSEN FOLDER, FOR AN ADD-ON'S WINDOW (Bench.files; src/addonuse.js): its files listed, one read, one written -
  // that folder and what is under it, nothing else. A folder given as a list of picked files (a browser with no folder picker)
  // can be read, not written. Writing asks Chrome for the folder's write permission the first time: Chrome's own question.
  const dirOf = async (name, make) => { let dir = folder; const parts = String(name).split(/[\\/]/).filter(p => p && p !== '.'); if (!parts.length || parts.some(p => p === '..')) throw new Error('not a file name in the folder: ' + name);
    for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p, make ? { create: true } : undefined); return { dir, base: parts[parts.length - 1], parts }; };
  const folderApi = {
    get name() { return folder ? folder.name || 'the chosen files' : kept ? kept.name : null; },
    get ready() { return !!folder; }, get asleep() { return !folder && !!kept; },
    wake: () => wakeFolder(true),
    async list(sub) {
      if (!folder) return null; const out = [];
      if (folder.picked) { for (const f of folder.picked.values()) { if (!out.some(x => x.name === f.name)) out.push({ name: f.name, size: f.size, at: f.lastModified }); if (out.length >= 1000) break; } return out; }
      let dir = folder; for (const p of String(sub || '').split(/[\\/]/).filter(p => p && p !== '.')) { if (p === '..') throw new Error('not a folder under the chosen one'); dir = await dir.getDirectoryHandle(p); }
      for await (const [n, h] of dir.entries()) { if (h.kind === 'file') { let f = null; try { f = await h.getFile(); } catch (e) {} out.push({ name: n, size: f ? f.size : null, at: f ? f.lastModified : null }); } else out.push({ name: n, folder: true }); if (out.length >= 1000) break; }
      return out.sort((a, b) => a.name.localeCompare(b.name));
    },
    async read(name) { const f = await readFromFolder(String(name)); if (!f) return null; let at = null; try { if (f.handle) at = (await f.handle.getFile()).lastModified; } catch (e) {} return { name: f.name, bytes: f.bytes, at }; },
    async stat(name) { try { if (!folder) return null; if (folder.picked) { const k = String(name).toLowerCase().split(/[\\/]/).pop(), f = folder.picked.get(k); return f ? { name: f.name, size: f.size, at: f.lastModified } : null; } const f = await readFromFolder(String(name)); if (!f || !f.handle) return null; const x = await f.handle.getFile(); return { name: f.name, size: x.size, at: x.lastModified }; } catch (e) { return null; } },
    async write(name, bytes) {
      if (!folder) throw new Error('no folder is chosen'); if (folder.picked) throw new Error('this browser gave the folder as a list of files: they can be read, not written');
      if (folder.requestPermission && (await folder.queryPermission({ mode: 'readwrite' })) !== 'granted' && (await folder.requestPermission({ mode: 'readwrite' })) !== 'granted') throw new Error('the browser did not let the folder be written');
      const had = await readFromFolder(String(name)), { dir, base } = await dirOf(had ? had.name : name, true);
      const h = await dir.getFileHandle(base, { create: true }), w = await h.createWritable(); await w.write(bytes); await w.close();
      return { name: had ? had.name : String(name), bytes: bytes.length, made: !had };
    },
  };
  return {
    folder: folderApi,
    compile,
    // compile some other sources (not the editor's), e.g. the Bench programs
    compileSources: (sources, top, options) => compileFor(sources, top, options),
    // (v226) the open program's files as the compiler would get them: for the real-P1 debugger's build of it
    async gatherTop() { const top = topName(); const g = await gather(top, new TextEncoder().encode(topText().replace(/\n/g, '\r\n'))); return { top, sources: g.sources, missing: g.missing, chip: chipOfName(top) }; },
    // compile some text as the open file (with the files it pulls in), without touching the editor or the panel:
    // for the assistant's trial runs. → { ok, binary, lineMap, listing, errors: [{ file, line, severity, text }], top }
    async compileText(text, { debug, files: over } = {}) {
      const top = topName();
      const { sources, missing } = await gather(top, new TextEncoder().encode((text ?? topText()).replace(/\n/g, '\r\n')), over);
      const r = await compileFor(sources, top, { debug: debug ?? debugBox.checked });
      const rows = (r.rows || parseOutput(r.output)).filter(x => x.severity !== 'info');
      return { ok: r.ok, binary: r.ok ? r.binary : null, lineMap: r.lineMap, map: r.map || null, listing: r.listing, flashLoader: r.flashLoader || null, errors: rows, missing, top, chip: chipOfName(top), debug: debug ?? debugBox.checked };
    },
    // (v242-pre10) a file compiled under its own name, P1 or P2 by it, whatever the open file is: a board's chips' programs
    // (v245) defines: the symbols a system gives this chip (NAME or NAME=value) - only those the program names are
    // given to the compiler; memo: an object in which a file compiled with the same symbols is found again
    async compileAs(name, text, { debug, files: over, defines, memo } = {}) {
      const { sources, missing } = await gather(name, new TextEncoder().encode(String(text).replace(/\r?\n/g, '\r\n')), over);
      const dbg = debug ?? (chipOfName(name) === 'p2' && /\bdebug\s*\(/i.test(String(text).replace(/'[^\n]*/g, '')));
      const used = window.VBoard ? VBoard.usedDefines(sources, defines) : [], key = name.toLowerCase() + '|' + used.join(',');
      if (memo && memo[key]) return memo[key];
      const r = await compileFor(sources, name, used.length ? { debug: dbg, defines: used } : { debug: dbg });
      const rows = (r.rows || parseOutput(r.output)).filter(x => x.severity !== 'info');
      const out = { ok: r.ok, binary: r.ok ? r.binary : null, lineMap: r.lineMap, map: r.map || null, errors: rows, missing, top: name, chip: chipOfName(name), debug: dbg, defines: used };
      if (memo) memo[key] = out; return out;
    },
    // compile only if the text, file name or DEBUG setting changed since the last good build
    // (for the loader and the Virtual P2)
    // p1: the caller can take a P1 program (the loader); the others get null and the status says why
    async ensureCompiled({ p1 = false } = {}) {
      if (!(last && last.ok && last.key === keyNow())) await compile(true);
      const r = last && last.ok && last.key === keyNow() ? last : null;
      // (v261-pre7; the newcomer on pre6: "RUN SAYS NOTHING OF IT ... and Run is what a newcomer presses, not Compile") a run or a load of a build that the
      // file in front is no part of says so in the status line, in amber, whatever the panel's head then reads
      if (r) { const F = frontOf(r.sources); if (F.note && window.benchSay) window.benchSay(`${F.name}, in front, is NOT what runs: ${F.top} is the TOP file. Double-click ${F.name}'s tab to make it the top file.`, 'warn', 10); }
      if (r && r.chip === 'p1' && !p1) { setStatus(`✓ <b>${esc(r.top)}</b> is a P1 program (${r.binary.length.toLocaleString()} bytes): <b>Load RAM</b> and <b>Load EEPROM</b> send it to a P1 and <b>Virtual P1</b> runs it here; this is for a P2 program.`, 'err'); return null; }
      return r;
    },
    setView(v) {
      // (v261-pre3, lane 6: nothing moves by itself; lane 3's finding) a panel its user has dragged to a height keeps it: the height is set here only
      // while none was chosen (the divider keeps a dragged height under 'spin2.bph' - lane 3's src/sidegrip.js; src/p1debug-ui.js asks the same)
      let dragged = false; try { dragged = localStorage.getItem('spin2.bph') != null; } catch (e) {}
      if (v === 'vp2' && panel.offsetHeight < 300 && !dragged) panel.style.height = Math.max(240, Math.min(window.innerHeight * 0.45, 380)) + 'px';      // (v260-pre38, the audit's 37: no more than 45% of the page by itself - it was 55% - so a short screen keeps its lines of code; dragged, it is as tall as it is dragged)
      view = v; show(true); render(); if (v === 'messages' && window.spin2panes) window.spin2panes.show('msgs', true);      // (asked for by name: its pane shows)
    },
    setStatus, setSticky,
    // text of a source file by name (the open file, or one added to the project), for the debugger
    fileText(name) {
      if (last && name.toLowerCase() === last.top.toLowerCase()) return topText();
      const t = project && project.textOf(name); if (t != null) return t;
      const f = files.get(name.toLowerCase());
      return f ? new TextDecoder('latin1').decode(f.bytes) : null;
    },
    get view() { return view; },
    addFile(name, bytes, handle) { files.set(name.toLowerCase(), { name, bytes, handle: handle && handle.getFile ? handle : null, at: null }); render(); },
    locate, findFile: locate,
    get canFolder() { return canFolder && !host.isElectron; },
    // the added files (for the project .zip)
    extraFiles: () => [...files.values()],
    topName, chip: () => chipOfName(topName()),
    sourceKey: of => keyNow(of),
    toggle: () => show(panel.hidden),
    get view() { return view; }, get open() { return !panel.hidden; }, hide() { show(false); }, fill() { render(); },   // (v238: the top bar's VIRTUAL / REAL captions)
    // the editor's file changed: forget the old marks and results
    reset() { last = null; if (project) project.setDiagnostics(new Map(project.docs.map(d => [project.compileName(d), []]))); else ed.setDiagnostics([]); setStatus(''); render(); },
    get busy() { return busy; },
    get last() { return last; },
    // a file given from outside (PropellerBench.send: another editor's program brings its OBJ and FILE files with it)
    addFile(name, bytes, handle) { files.set(String(name).toLowerCase(), { name: String(name), bytes, handle: handle && handle.getFile ? handle : null, at: null }); render(); },
  };
}
