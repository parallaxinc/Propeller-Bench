// ─────────────────────────────────────────────────────────────
//  THE BENCH WITHOUT A PAGE (v235): the compilers, the private simulated chips and the Knowledge Bases in Node, for
//  the helper an outside AI talks to (tools/bench-mcp.js) and the command line (tools/bench-cli.js).
//  ONE COPY OF THE TOOLS: this loads the page's own files - src/bench-core.js (class BenchCore: the tools),
//  src/compile.js (the P1 compiler's client, gather, the listing), src/assistant.js (the catalog's texts, the news),
//  the simulators' workers as the page starts them - into a sandbox that has the few things of a page they ask for,
//  and gives BenchCore a folder on the disk where the page gives it the editor.
//    const bench = require('./bench-headless').create({ dir });   await bench.tool('test_program', { file: 'x.spin2' })
//  In the built helper (dist/bench-mcp.js) the files are inside it (global.BENCH_FILES); here they are read from the
//  repository.
// ─────────────────────────────────────────────────────────────
const fs = require('fs'), path = require('path'), vm = require('vm'), { Worker } = require('worker_threads');
const ROOT = path.join(__dirname, '..');
const EMB = global.BENCH_FILES || null;
const src = rel => { if (EMB) { if (!(rel in EMB)) throw new Error('not in this build: ' + rel); return EMB[rel]; } return fs.readFileSync(path.join(ROOT, rel), 'utf8'); };

// the files of each simulator's thread, in the page's order (src/vp2.js newWorker)
const WORKER_FILES = {
  p2: ['src/p2ops.js', 'src/bbparts.js', 'src/addons.js', 'src/p2sim.js', 'src/p2sim-worker.js'],
  p1: ['src/p1rom.js', 'src/addons.js', 'src/p1sim.js', 'src/bbparts.js', 'src/p1circuit.js', 'src/p1mon.js', 'src/p1sim-worker.js'],
};
// what the sandbox loads, in the page's order (index.html) as far as it matters
const PAGE_FILES = ['vendor/pnut-ts.browser.js', 'vendor/openspin.browser.js', 'src/lint.js', 'src/decoders.js', 'src/schematic.js', 'src/breadboard.js',
  'src/kb-extra.js', 'src/kb-gen.js', 'src/kb-findings.js', 'src/kb-examples.js', 'src/debugview.js', 'src/p1debugview.js', 'src/download.js', 'src/compile.js', 'src/addons.js', 'src/addon-guide.js', 'src/vboard.js', 'src/bench-core.js', 'src/assistant.js'];
// the tools that need the page (the person's windows, their editor, their board): asked of the helper with no page
// connected they say so
const PAGE_ONLY = ['live_p2', 'real_board', 'propose_edits', 'show_display', 'show_file', 'look', 'press', 'arrange'];

// a simulator's thread, as the page's Worker: postMessage(m), onmessage = e => e.data, terminate()
function newWorker(kind) {
  // (v242-pre10) the board's thread: both simulators' libraries, the two thread files as text, the board (src/vboard-worker.js)
  const code = kind === 'board'
    ? ['src/p2ops.js', 'src/bbparts.js', 'src/addons.js', 'src/p2sim.js', 'src/p1rom.js', 'src/p1sim.js', 'src/p1circuit.js', 'src/p1mon.js', 'src/vboard.js'].map(f => src(f) + '\n').join('')
      + 'self.BOARD_SRC = ' + JSON.stringify({ p1: src('src/p1sim-worker.js'), p2: src('src/p2sim-worker.js') }) + ';\n' + src('src/vboard-worker.js')
    : WORKER_FILES[kind === 'p1' ? 'p1' : 'p2'].map(f => src(f) + '\n').join('');
  const boot = `const { parentPort, workerData } = require('worker_threads'), vm = require('vm');
    globalThis.self = globalThis; globalThis.importScripts = () => {};
    globalThis.postMessage = m => parentPort.postMessage(m);
    console.log = console.info = console.debug = (...a) => process.stderr.write(a.join(' ') + '\\n');
    vm.runInThisContext(workerData.code, { filename: 'bench-sim-${kind === 'p1' ? 'p1' : kind === 'board' ? 'board' : 'p2'}.js' });
    parentPort.on('message', d => { if (typeof onmessage === 'function') onmessage({ data: d }); });`;
  const w = new Worker(boot, { eval: true, workerData: { code }, stdout: false, stderr: false });
  const o = { onmessage: null, postMessage: m => w.postMessage(m), terminate: () => w.terminate() };
  w.on('message', d => { if (o.onmessage) o.onmessage({ data: d }); });
  w.on('error', e => { process.stderr.write('[bench] the simulator thread failed: ' + (e && e.stack || e) + '\n'); });
  w.unref();                       // (a thread that waits for work does not keep the program alive)
  return o;
}

function create({ dir = process.cwd(), notesFile = null } = {}) {
  const store = new Map();
  const packs = { 'p2kb-pack': null, 'p1kb-pack': null };
  const packOf = id => { if (packs[id] == null) { try { packs[id] = src(id === 'p2kb-pack' ? 'vendor/p2kb.b64' : 'vendor/p1kb.b64'); } catch { packs[id] = ''; } } return packs[id]; };
  const log = (...a) => process.stderr.write(a.map(x => typeof x === 'string' ? x : require('util').inspect(x)).join(' ') + '\n');
  const S = {
    console: { log, info: log, warn: log, error: log, debug: () => {} },      // (stdout is the protocol's: nothing of the page's may print there)
    TextEncoder, TextDecoder, atob, btoa, performance, queueMicrotask, setTimeout, clearTimeout, setInterval, clearInterval, URL,
    fetch: (...a) => fetch(...a), AbortController, Blob, Response, DecompressionStream, CompressionStream, WebAssembly, crypto: globalThis.crypto,
    Uint8Array, Uint16Array, Uint32Array, Int8Array, Int16Array, Int32Array, Float32Array, Float64Array, ArrayBuffer, DataView, BigInt64Array, BigUint64Array,
    location: { protocol: 'file:', href: 'file:///bench-headless', search: '', hash: '' }, navigator: { userAgent: 'Propeller Bench helper (Node ' + process.version + ')' },
    localStorage: { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => { store.set(k, String(v)); if (k === 'spin2.aiNotes' && notesFile) { try { fs.writeFileSync(notesFile, String(v)); } catch {} } }, removeItem: k => { store.delete(k); } },
    document: { getElementById: id => id in packs ? { textContent: packOf(id) } : null, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {}, createElement: () => ({ style: {}, setAttribute() {}, append() {}, appendChild() {}, addEventListener() {} }), head: { appendChild() {} }, body: { appendChild() {}, append() {} } },
    addEventListener: () => {}, removeEventListener: () => {},
  };
  if (notesFile) { try { store.set('spin2.aiNotes', fs.readFileSync(notesFile, 'utf8')); } catch {} }
  S.window = S.self = S.globalThis = S;
  vm.createContext(S);
  // (v239) THE SIMULATOR'S PARSER AND THE PARTS, FOR THIS SIDE: a P1 program's { breadboard } block is parsed here (the P1's
  // thread has no parser of its own) - without this a P1 run through the helper had NO BREADBOARD, and said nothing - and
  // part_check works parts out here. The simulator's file is run in a context of its own (its top-level names would
  // collide with the page's files) and only these two things are handed over.
  { const X = vm.createContext({ console: S.console, Uint8Array, Uint16Array, Uint32Array, Int8Array, Int16Array, Int32Array, Float32Array, Float64Array, ArrayBuffer, DataView, BigInt64Array, BigUint64Array, TextEncoder, TextDecoder, performance, setTimeout, clearTimeout });
    try { for (const f of ['src/p2ops.js', 'src/bbparts.js', 'src/p2sim.js']) vm.runInContext(src(f), X, { filename: path.basename(f) });
      const got = vm.runInContext('({ P2Sim: typeof P2Sim !== "undefined" ? P2Sim : typeof P2 !== "undefined" ? P2 : null, BBParts: globalThis.BBParts })', X);
      if (got.P2Sim) S.P2Sim = got.P2Sim; if (got.BBParts) S.BBParts = got.BBParts;
    } catch (e) { log('[bench] the breadboard parser did not load here: ' + (e && e.message)); } }
  for (const f of PAGE_FILES) vm.runInContext(src(f), S, { filename: path.basename(f) });
  // (the page's const and function declarations are the sandbox's, not properties of S: handed over here)
  vm.runInContext('window.spin2flashImage = flashImage;', S);                 // (the page sets it in setupDownload)
  const G = vm.runInContext('({ chipOfName, benchGather, benchParseOutput, OpenSpinClient, benchNote, benchNotes, get PNutTS() { return globalThis.PNutTS; }, get VBoard() { return globalThis.VBoard; } })', S);

  // ── the folder in place of the editor: a top file (a path on the disk, or a text with a name), its folder for OBJ / FILE ──
  // (helper 19) libs: LIBRARY FOLDERS (--lib FOLDER, as any compiler's library paths) - looked in after the top file's folder
  const W = { dir: path.resolve(dir), name: 'untitled.spin2', text: '', onDisk: false, overlay: new Map(), libs: [] };
  const lc = s => String(s).toLowerCase();
  const findOnDisk = name => {      // -> a path, by the name as given, then without regard to case in the top file's folder
    const p = path.isAbsolute(name) ? name : path.join(W.dir, name);
    if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
    try { const base = lc(path.basename(name)), d = path.dirname(p); const hit = fs.readdirSync(d).find(x => lc(x) === base); if (hit) return path.join(d, hit); } catch {}
    if (!path.isAbsolute(name)) for (const L of W.libs) {
      const q = path.join(L, name); try { if (fs.existsSync(q) && fs.statSync(q).isFile()) return q; } catch {}
      try { const base = lc(path.basename(name)), d = path.dirname(q); const hit = fs.readdirSync(d).find(x => lc(x) === base); if (hit) return path.join(d, hit); } catch {}
    }
    return null;
  };
  const readText = p => fs.readFileSync(p, 'latin1').replace(/\r\n/g, '\n');
  const findFile = async name => { const p = findOnDisk(name); return p ? new Uint8Array(fs.readFileSync(p)) : null; };
  const setTop = a => {             // a: the tool's arguments - file (a path), source (a text), chip ('p1' | 'p2' with a text and no file)
    if (a && typeof a.file === 'string' && a.file && a.file !== '@last_test' && a.source == null) {
      const p = findOnDisk(a.file); if (!p) throw new Error('no such file: ' + a.file + ' (looked in ' + W.dir + ')');
      W.dir = path.dirname(p); W.name = path.basename(p); W.text = readText(p); W.onDisk = true; return;
    }
    if (a && typeof a.file === 'string' && a.file && a.source != null) { const p = path.isAbsolute(a.file) ? a.file : path.join(W.dir, a.file); W.dir = path.dirname(p); W.name = path.basename(p); W.text = String(a.source); W.onDisk = false; return; }
    if (a && a.source != null) { const chip = a.chip === 'p1' || a.chip === 'p2' ? a.chip : G.chipOfName(W.name); W.name = W.onDisk || /\.spin2?$/i.test(W.name) && G.chipOfName(W.name) === chip && W.name !== 'untitled.spin2' && W.name !== 'untitled.spin' ? (G.chipOfName(W.name) === chip ? W.name : 'untitled' + (chip === 'p1' ? '.spin' : '.spin2')) : 'untitled' + (chip === 'p1' ? '.spin' : '.spin2'); W.text = String(a.source); W.onDisk = false; return; }
    if (W.onDisk) { const p = findOnDisk(W.name); if (p) W.text = readText(p); }      // (the file may have been edited since: read again)
  };
  const top = () => ({ name: W.name, buf: { text: W.text } });
  const project = () => {
    const t = top(), others = () => { try { return fs.readdirSync(W.dir).filter(n => /\.(spin2?|txt)$/i.test(n) && lc(n) !== lc(W.name)).slice(0, 200); } catch { return []; } };
    const byName = n => { if (!n || lc(path.basename(n)) === lc(W.name)) return t; const p = findOnDisk(n); return p ? { name: path.basename(p), buf: { get text() { return readText(p); } } } : null; };
    return { top: t, active: t, get docs() { return [t, ...others().map(n => ({ name: n, buf: { get text() { return readText(path.join(W.dir, n)); } } }))]; },
      byName: n => byName(n) || { name: n }, textOf: n => { const d = byName(n); return d ? d.buf.text : null; } };
  };
  const wantsDebug = t => /\bdebug\s*\(/i.test(String(t || '').replace(/'[^\n]*/g, ''));
  const build = {
    last: null,
    // as the page's (src/compile.js compileText): the top file with its OBJ / FILE files gathered from its folder
    async compileText(text, { debug, files: over } = {}) {
      const topName = W.name, chip = G.chipOfName(topName), t = text ?? W.text;
      const dbg = debug ?? (chip === 'p2' && wantsDebug(t));
      const { sources, missing } = await G.benchGather(topName, new TextEncoder().encode(String(t).replace(/\r?\n/g, '\r\n')), over, findFile);
      const t0 = performance.now();
      const r = chip === 'p1' ? await G.OpenSpinClient.compile(sources, topName, {}) : await G.PNutTS.compile(sources, topName, { debug: dbg });
      r.ms = r.ms ?? Math.round(performance.now() - t0);
      const rows = (r.rows || G.benchParseOutput(r.output || '')).filter(x => x.severity !== 'info');
      const out = { ok: r.ok, binary: r.ok ? r.binary : null, lineMap: r.lineMap, map: r.map || null, listing: r.listing, flashLoader: r.flashLoader || null, errors: rows, missing, top: topName, chip, debug: dbg, compiler: r.compiler };
      build.last = out; return out;
    },
    // (v242-pre10) a file compiled under its own name, P1 or P2 by it, whatever the open file is: a board's chips' programs
    // (v245) defines, memo: as the page's (the symbols a system gives the chip; a file compiled with the same ones found again)
    async compileAs(name, text, { debug, files: over, defines, memo } = {}) {
      const chip = G.chipOfName(name), dbg = debug ?? (chip === 'p2' && wantsDebug(text));
      const { sources, missing } = await G.benchGather(name, new TextEncoder().encode(String(text).replace(/\r?\n/g, '\r\n')), over, findFile);
      const used = G.VBoard ? G.VBoard.usedDefines(sources, defines) : [], key = name.toLowerCase() + '|' + used.join(',');
      if (memo && memo[key]) return memo[key];
      const r = chip === 'p1' ? await G.OpenSpinClient.compile(sources, name, used.length ? { defines: used } : {}) : await G.PNutTS.compile(sources, name, used.length ? { debug: dbg, defines: used } : { debug: dbg });
      const rows = (r.rows || G.benchParseOutput(r.output || '')).filter(x => x.severity !== 'info');
      const out = { ok: r.ok, binary: r.ok ? r.binary : null, lineMap: r.lineMap, map: r.map || null, errors: rows, missing, top: name, chip, debug: dbg, defines: used };
      if (memo) memo[key] = out; return out;
    },
    fileText: n => { const p = findOnDisk(n); return p ? readText(p) : null; },
  };
  // (v239-pre5) THE PERSON'S ADD-ONS WITH NO PAGE: the working folder's NAME.addon.txt files (v239-pre10; the older NAME.addon.js too) (src/bench-core.js _addonLib)
  { const AX = /\.addon\.(?:txt|js)$/i, files = () => { try { return fs.readdirSync(W.dir).filter(n => AX.test(n)); } catch { return []; } }, fileOf = n => files().find(x => lc(x.replace(AX, '')) === lc(n));
    S.spin2addons = {
      list: () => files().map(n => { const t = readText(path.join(W.dir, n)), V = S.VAddons; return { name: n.replace(AX, ''), describes: V.aboutSays(t), pins: V.pinNames(t) || [], settings: [], window: /\bwindow\s*:/.test(t) }; }),
      get: n => { const x = fileOf(n); return x ? readText(path.join(W.dir, x)) : null; },
      put: (n, text) => { const x = fileOf(n), p = path.join(W.dir, x || n + '.addon.txt'); try { if (x) fs.writeFileSync(p + '.previous', fs.readFileSync(p)); fs.writeFileSync(p, String(text)); return { name: n, replaced: !!x }; } catch (e) { return { error: 'could not write ' + p + ': ' + e.message }; } },
      remove: n => { const x = fileOf(n); if (!x) return false; try { fs.unlinkSync(path.join(W.dir, x)); return true; } catch { return false; } },
    }; }
  // (v252) test_program run_file: a Share run file on the disk, read with the page's own src/sharerun.js (Node's zlib)
  const readRun = async name => { if (name === '@open') throw new Error('"@open" is the run open in a Bench page: with no page, give the .benchrun file\'s path'); const p = findOnDisk(name); if (!p) return null; const m = { exports: {} }; new Function('module', 'require', 'Buffer', src('src/sharerun.js'))(m, require, Buffer); return m.exports.decode(new Uint8Array(fs.readFileSync(p))); };
  S.__host = { newWorker, project, build, W, PAGE_ONLY, readRun };
  vm.runInContext(`
    class HeadlessBench extends BenchCore {
      constructor(h) { super(); this.h = h; this.build = h.build; this.vp2 = { newWorker: h.newWorker }; this.wreq = new Map(); this.wid = 0; this.runInfo = null; this.lastTest = null; this.lastListing = null;
        const W = h.W; this.ed = { get text() { return W.text; } }; }
      _proj() { return this.h.project(); }
      _readRun(name) { return this.h.readRun(name); }
      _shownName() { return this.h.W.name; }
      _chip() { return chipOfName(this.h.W.name); }
      has(name) { return typeof this['t_' + name] === 'function'; }
      call(name, a) { return this['t_' + name](a); }
      end() { for (const k of ['worker', 'worker1']) if (this[k]) { try { this[k].terminate(); } catch (e) {} this[k] = null; } }
    }
    globalThis.__bench = new HeadlessBench(__host);
    globalThis.__texts = () => ({ AI_SYSTEM, AI_GENERIC: typeof AI_GENERIC === 'string' ? AI_GENERIC : '', AI_TOOL_NOTES, AI_TOOL_NOTES_MORE, AI_TOOL_NOTES_P1: typeof AI_TOOL_NOTES_P1 === 'string' ? AI_TOOL_NOTES_P1 : '',
      AI_SYSTEM_P1: typeof AI_SYSTEM_P1 === 'string' ? AI_SYSTEM_P1 : '', BENCH_NEWS: typeof BENCH_NEWS !== 'undefined' ? BENCH_NEWS : [], AI_TOOLS, CODES });
  `, S, { filename: 'bench-headless-class.js' });
  const B = S.__bench, T = S.__texts();

  // the catalog as the helper gives it: the page's own, with the folder's two arguments on the tools that take a program
  const FILE_ARG = { file: { type: 'string', description: 'WITH NO BENCH PAGE CONNECTED: the program as a file on the disk (a path; relative paths are in the working folder). It becomes the top file; its OBJ and FILE files are read from its folder. A .spin file is a P1 program, a .spin2 file a P2 program.' },
    chip: { type: 'string', enum: ['p1', 'p2'], description: "WITH NO BENCH PAGE CONNECTED and source given as text with no file: which chip the text is for (default p2, or the chip of the last file)." } };
  const tools = () => T.AI_TOOLS.map(t => {
    const s = JSON.parse(JSON.stringify(t.inputSchema || { type: 'object', properties: {} }));
    if (t.name === 'compile' || t.name === 'test_program') s.properties = { ...s.properties, ...FILE_ARG };
    return { name: t.name, description: t.description, inputSchema: s, needsPage: PAGE_ONLY.includes(t.name) };
  });
  const version = (() => { try { const m = /class="brand-ver"[^>]*>([^<]+)</.exec(src('index.html')); return m ? m[1].trim() : ''; } catch { return ''; } })();

  async function tool(name, a = {}) {
    if (!T.AI_TOOLS.some(t => t.name === name)) return { error: 'no tool "' + name + '"' };
    if (PAGE_ONLY.includes(name)) return { error: NEEDS_PAGE(name) };
    try {
      if (name === 'compile' || name === 'test_program') setTop(a);
      else if (name === 'get_source' && a.file && a.file !== '@last_test' && !W.onDisk && !W.text) setTop({ file: a.file });
      if (name === 'bench_state') return state();
      if (name === 'note_problem') return G.benchNote(a, 'an assistant through the helper (note_problem)');
      if (name === 'get_source' && a.file && a.file !== '@last_test') {       // (any file of the folder, not only an open one)
        const p = findOnDisk(a.file); if (!p) return { error: 'no such file: ' + a.file + ' (looked in ' + W.dir + ')' };
        // (88) for READING, a file that is UTF-8 is shown as its characters (it showed each byte: a diagram character came as three)
        let text = readText(p); try { text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.from(text, 'latin1')).replace(/^\uFEFF/, ''); } catch (e) {}
        return { file: path.basename(p), folder: path.dirname(p), top: W.name, lines: text.split('\n').length, text: B._numbered(text, a.from_line || 1, a.to_line) };
      }
      const r = await B.call(name, a);
      return r;
    } catch (e) { if (process.env.BENCH_TRACE) process.stderr.write(String(e && e.stack) + '\n'); return { error: (e && e.message) || String(e) }; }
  }
  const NEEDS_PAGE = name => name + ' works on what the person sees - their ' + (name === 'real_board' ? 'real board' : name === 'live_p2' ? 'visible simulator and its windows' : name === 'propose_edits' ? 'editor (with no page, change the file on the disk yourself)' : 'page') +
    ': open Propeller Bench (Propeller_Bench.html) in a browser on this computer and click AI Access on its top bar and tick "This page", then call again.';
  function state() {
    const I = B.runInfo, L = B.lastTest;
    return { app: 'Propeller Bench ' + version + ' (the helper, no page connected)', page: 'not connected: the tools ' + PAGE_ONLY.join(', ') + ' need the Bench page open with AI Access > This page ticked; the others work here',
      chip: G.chipOfName(W.name) === 'p1' ? 'P1 (the top file is a .spin program)' : 'P2', folder: W.dir, top: W.text ? W.name : null, topOnDisk: W.onDisk,
      files: (() => { try { return fs.readdirSync(W.dir).filter(n => /\.spin2?$/i.test(n)).slice(0, 100); } catch { return []; } })(),
      privateRun: I ? { chip: I.chip, compiled: !!(L && L.ok), secondsAgo: L ? Math.round((Date.now() - L.at) / 1000) : undefined, note: 'the last test_program run: inspect_run, check_run, decode and continue_run go to it' } : null,
      notesLeft: G.benchNotes().length, whatIsNew: (T.BENCH_NEWS || []).slice(0, 6) };
  }
  // a program on the disk with every file it uses (OBJ, FILE, #include, from its folder): for the command line's send
  const gatherFile = async file => { const p = findOnDisk(file); if (!p) throw new Error('no such file: ' + file); W.dir = path.dirname(p);
    const g = await G.benchGather(path.basename(p), new Uint8Array(fs.readFileSync(p)), null, findFile); return { top: path.basename(p), sources: g.sources, missing: g.missing }; };
  // (helper 19) a file by the name a source gives it ("jm_serial", "jm_serial.spin2", "data/table.bin"), for a page that is missing it:
  // the folder given (the last program sent), then the working folder, then the library folders; the chip's ending is tried too
  const findNamed = (name, from, forFile) => { const was = W.dir, ext = /\.spin$/i.test(forFile || '') ? ['.spin'] : ['.spin2', '.spin'];
    try { for (const d of [from, was].filter(Boolean)) { W.dir = d; for (const n of [name, ...(/\.[A-Za-z0-9]+$/.test(name) ? [] : ext.map(e => name + e))]) { if (path.isAbsolute(n)) continue; const p = findOnDisk(n); if (p) return p; } } } finally { W.dir = was; }
    return null; };
  return { tool, tools, version, texts: T, state, gatherFile, findNamed, get libs() { return W.libs; }, setLibs: L => { W.libs = (L || []).map(d => path.resolve(d)); }, end: () => B.end(), sandbox: S, PAGE_ONLY, get folder() { return W.dir; }, setFolder: d => { W.dir = path.resolve(d); } };
}
module.exports = { create, PAGE_ONLY, newWorker };
