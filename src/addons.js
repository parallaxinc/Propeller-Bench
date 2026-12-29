// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
//  ADD-ONS THAT ARE CODE (v239; docs/ADDONS-DESIGN.md "Kind 2"): the text of an add-on made into the object the
//  simulators run, the fence round it, its check, and the { addons } block that puts add-ons on a program's pins.
//  No page in here: the simulators' threads, the helper and the tests load it; the page loads it for the block only.
//
//  AN ADD-ON IS A TEXT that calls addon({ ... }) once:
//    addon({
//      about:    { name: '74HC595', describes: '8-bit shift register with output latches', from: 'the sheet it was read from' },
//      pins:     [{ name: 'SER', dir: 'in' }, { name: 'Q0', dir: 'out' }, { name: 'SDA', dir: 'io', drive: 'open-drain', idle: 1 }],
//      settings: [{ name: 'ms', default: 2, min: 0.1, max: 1000, unit: 'ms', says: 'the pulse length' }],
//      make(settings) { return { ... } },              // its state: PLAIN DATA (numbers, strings, arrays, objects)
//      edge(s, t, pin, level, more) { ... },           // a watched pin changed at t seconds; may return [{ pin, level: 0 | 1 | null }]
//      advance(s, t) { ... },                          // its own doings on to t seconds; may return the same
//      wake(s) { return t or null },                   // when it must be run next with no edge
//      view(s) { return { ... } },                     // what its window and an AI read
//      signals(s) { return [{ name, unit, value }] },
//      actions:  [{ name: 'press', args: { key: 'number' }, says: 'presses a key' }],
//      act(s, action, args) { ... },                   // a click in its window, or an AI; may return { ..., drive: [...] }
//      window:   '<!doctype html>...'                  // its own window: a self-contained page (see src/addonwin.js)
//    });
//  THE FENCE: the text is run as a function's body with the thread's doors named and empty (fetch, WebSocket,
//  importScripts, postMessage, self, globalThis, Function, eval ...), `import` refused, and - in a simulator's thread -
//  the way from any function to the Function constructor closed. It can compute; it cannot reach the network, the
//  page, the files or the serial port. (Chip, 6 Dec 2026: no network-fed add-ons - live data is a pattern the person
//  sets or a control clicked in the add-on's window.) It CAN loop for ever: that hangs its simulator's thread.
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
(function (root) {
  'use strict';
  const DOORS = ['self', 'globalThis', 'window', 'global', 'fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'WebTransport', 'RTCPeerConnection', 'importScripts', 'postMessage', 'onmessage',
    'indexedDB', 'caches', 'navigator', 'location', 'Worker', 'SharedWorker', 'BroadcastChannel', 'MessageChannel', 'Function', 'eval', 'setTimeout', 'setInterval', 'setImmediate', 'queueMicrotask',
    'require', 'process', 'module', 'exports', 'Buffer', 'console', 'P2Sim', 'P2', 'P1Sim', 'VAddons', 'BBParts', 'document', 'localStorage', 'sessionStorage', 'crypto', 'WebAssembly',
    'Atomics', 'SharedArrayBuffer', 'Proxy', 'Reflect', 'close', 'name', 'performance', 'Date'];
  // (Date and performance: a model's time is the chip's - t in seconds - so that a run is the same run every time)
  let fenced = false;
  function fence() {
    if (fenced) return; fenced = true;
    // in a simulator's thread (or where the host says so) no function leads to the Function constructor any more
    if (!(typeof importScripts === 'function' || root.ADDON_FENCE)) return;
    try {
      for (const f of [function () {}, function* () {}, async function () {}, async function* () {}]) {
        const P = Object.getPrototypeOf(f);
        try { Object.defineProperty(P, 'constructor', { value: undefined, writable: false, configurable: false }); } catch (e) {}
      }
    } catch (e) {}
  }
  const NAME_OK = /^[A-Za-z0-9][A-Za-z0-9_.+-]{0,39}$/;
  const cache = new Map();
  // the text of an add-on -> { def } or { error }
  function compile(text) {
    text = String(text == null ? '' : text);
    if (cache.has(text)) return cache.get(text);
    const out = compile0(text);
    if (cache.size > 64) cache.clear();
    cache.set(text, out); return out;
  }
  function compile0(text) {
    if (!text.trim()) return { error: 'the add-on has no text' };
    if (text.length > 400000) return { error: 'the add-on is over 400,000 characters' };
    if (/\bimport\b/.test(text)) return { error: 'an add-on may not use the word import (not even in a comment): everything it needs is in its own text' };
    fence();
    let got = null, calls = 0, fn;
    try { fn = new Function('addon', ...DOORS, 'return (function () { "use strict";\n' + text + '\n}).call(undefined);'); }
    catch (e) { return { error: 'it does not parse: ' + (e && e.message || e) }; }
    try { fn(d => { calls++; got = d; }); }
    catch (e) { return { error: 'it threw while being read: ' + (e && e.message || e) }; }
    if (calls !== 1) return { error: calls ? 'it calls addon(...) ' + calls + ' times: once, with one object' : 'it never calls addon({ ... }): the text must call addon once with the add-on\'s object' };
    if (got && typeof got === 'object' && (got.editor !== undefined || got.memory !== undefined || got.uses !== undefined) && got.circuit === undefined) { if (got.make === undefined) got.make = () => ({}); if (got.pins === undefined) got.pins = []; }      // (v249: an add-on that only works with the editor has no state and no pins)
    const bad = shape(got);
    if (bad) return { error: bad };
    // (v241-pre8) an add-on that is a circuit: its sub's nodes are its pins (each on a node OR a chip pin: net), its values its settings
    if (typeof got.circuit === 'string') { const H = circuitHead(got.circuit); got.pins = H.nodes.map(n => ({ name: n, node: true, net: true })); got.settings = H.params.map(q => ({ name: q.name, default: q.def })); got.make = () => ({}); }
    return { def: got };
  }
  // ── (v241-pre8) A SUB-CIRCUIT AS AN ADD-ON FILE (docs/ADDONS-DESIGN.md "Kind 3") ──
  // Chip, 7 Dec 2026: "Let's do the rest of these changes" (of: a sub-circuit as its own add-on file). The file is an
  // add-on with NO CODE: about, and circuit - the breadboard lines of ONE sub, in backticks:
  //    addon({
  //      about: { name: 'HALFBRIDGE', describes: 'an N and a P MOSFET with a gate resistor', from: '...', use: '...' },
  //      circuit: `
  //        sub HALFBRIDGE in out vm r=100
  //          r    in g $r
  //          nmos out g GND AO3400A
  //          pmos out g vm AO3401A
  //        end`,
  //    });
  // A program uses it as any add-on: { addon HALFBRIDGE U1 in=P3 out=m1 vm=vmot r=47 } - a node on a chip pin or on a
  // node by name, a value by its name. It never reaches a simulator as an add-on: circuits() makes breadboard lines of
  // it (the sub, and "U1: HALFBRIDGE P3 m1 vmot r=47"), which go after the program's own block (Breadboard.blockOf) -
  // so both chips' solvers, the window, the scope and an AI's runs have it as they have any sub-circuit.
  // The circuit is READ FROM THE TEXT, never by running the add-on (the page does not run add-on code).
  const circuitOf = text => { const m = /\bcircuit\s*:\s*`([^`]*)`/.exec(String(text == null ? '' : text)); return m ? m[1] : null; };
  function circuitHead(c) {
    for (const raw of String(c).split(/\r?\n/)) {
      const m = /^sub\s+(.*)$/i.exec(raw.replace(/('|\/\/).*$/, '').trim()); if (!m) continue;
      const t = m[1].split(/[\s,]+/).filter(Boolean), name = t.shift() || '', nodes = [], params = [];
      for (const w of t) { const kv = /^([A-Za-z_]\w*)=(.+)$/.exec(w); if (kv) params.push({ name: kv[1], def: kv[2] }); else nodes.push(w); }
      return name && nodes.length ? { name, nodes, params } : null;
    }
    return null;
  }
  // the breadboard lines a program's { addon } blocks make: { text, errors, uses: [{ name, type, sub }] }; get(type) -> an add-on's text
  function circuits(src, get) {
    const out = { text: '', errors: [], uses: [] }, defs = [], seen = new Set(), lines = [];
    for (const a of findBlocks(src)) {
      if (!a.type) continue;
      const text = get(a.type), c = text == null ? null : circuitOf(text); if (c == null) continue;
      const H = circuitHead(c), who = `{ addon ${a.type}${a.named ? ' ' + a.name : ''} }`;
      if (!H) { out.errors.push(`${who}: its circuit has no "sub NAME node ..." line`); continue; }
      if (!seen.has(a.type.toLowerCase())) { seen.add(a.type.toLowerCase()); defs.push(c.replace(/^[ \t]*\n/, '').replace(/\s+$/, '')); }
      const given = {}; for (const k in a.pins) given[k.toLowerCase()] = 'P' + a.pins[k]; for (const k in a.settings) if (k !== 'text') given[k.toLowerCase()] = String(a.settings[k]);
      const known = new Set(H.nodes.concat(H.params.map(q => q.name)).map(x => x.toLowerCase())), unk = Object.keys(given).filter(k => !known.has(k));
      if (unk.length) out.errors.push(`${who}: it has no ${unk.join(', ')} (its nodes: ${H.nodes.join(' ')}${H.params.length ? '; its values: ' + H.params.map(q => q.name + '=' + q.def).join(' ') : ''})`);
      const miss = H.nodes.filter(n => given[n.toLowerCase()] === undefined || /\?/.test(given[n.toLowerCase()]));
      if (miss.length) { out.errors.push(`${who}: ${miss.join(', ')} ${miss.length > 1 ? 'are' : 'is'} on nothing yet - each of its nodes goes on a pin or a node (${miss[0]}=P8, ${miss[0]}=some_name)`); continue; }
      lines.push(`${a.name.replace(/\W/g, '_')}: ${H.name} ${H.nodes.map(n => given[n.toLowerCase()]).join(' ')}${H.params.filter(q => given[q.name.toLowerCase()] !== undefined).map(q => ' ' + q.name + '=' + given[q.name.toLowerCase()].replace(/\s+/g, '')).join('')}`);
      out.uses.push({ name: a.name.replace(/\W/g, '_'), type: a.type, sub: H.name });
    }
    if (lines.length) out.text = defs.concat(lines).join('\n');
    return out;
  }
  function shape(d) {
    if (!d || typeof d !== 'object') return 'addon(...) was not given an object';
    if (d.circuit !== undefined) {
      if (typeof d.circuit !== 'string') return 'circuit must be a text: the breadboard lines of one sub, in backticks';
      if (!circuitHead(d.circuit)) return 'its circuit has no "sub NAME node ..." line with a node (sub HALFBRIDGE in out vm ... end)';
      for (const k of ['make', 'edge', 'advance', 'wake', 'act', 'window']) if (d[k] !== undefined) return 'an add-on that is a circuit has no ' + k + ': it is its circuit and nothing else (a device with code is another add-on)';
      if (d.pins !== undefined && !(Array.isArray(d.pins) && !d.pins.length)) return 'an add-on that is a circuit has no pins list: its sub\'s nodes are its pins';
      return null;
    }
    if (typeof d.make !== 'function') return 'it has no make(settings) function (the state it starts from)';
    if (!Array.isArray(d.pins)) return 'it has no pins: a list of { name, dir: "in" | "out" | "io" } (an empty list for none)';
    const seen = new Set();
    for (const p of d.pins) {
      if (!p || typeof p.name !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]{0,23}$/.test(p.name)) return 'a pin needs a name of letters, digits and _ (got ' + JSON.stringify(p && p.name) + ')';
      if (seen.has(p.name.toUpperCase())) return 'two pins are called ' + p.name; seen.add(p.name.toUpperCase());
      if (p.node) { if (p.dir !== undefined || p.drive !== undefined || p.idle !== undefined || p.pull !== undefined) return 'pin ' + p.name + ' is a node (node: true): it has volts, so no dir, drive, idle or pull'; continue; }      // (v239-pre15: a pin that carries volts - on a breadboard node, not a chip pin)
      if (!['in', 'out', 'io'].includes(p.dir)) return 'pin ' + p.name + ': dir must be "in", "out" or "io" (or node: true for a pin that carries volts)';
      if (p.drive !== undefined && p.drive !== 'push-pull' && p.drive !== 'open-drain') return 'pin ' + p.name + ': drive is "push-pull" (the default) or "open-drain"';
      if (p.pull !== undefined && p.pull !== null && p.pull !== 'up') return 'pin ' + p.name + ': pull is "up" or left out';
      // (17 Dec 2026, v254; ctwardell's 64006C LED matrix, Charlieplexed: "an add-on input only sees 0 or 1 ... the add-on could not
      // tell floating from driven" - his first suggestion, a tri-state input) float: true ON AN INPUT: its edge's level is
      // 0 or 1 while the Propeller DRIVES the pin and null while it does not (the pin floats). On a chip pin only: on a
      // breadboard node a logic pin reads the node's volts against its threshold, as ever.
      if (p.float !== undefined && p.float !== true && p.float !== false) return 'pin ' + p.name + ': float is true or left out';
      if (p.float && p.dir !== 'in') return 'pin ' + p.name + ': float: true is for an input (dir: "in"): its edge then gets null while the Propeller does not drive the pin';
      if (p.float && p.idle) return 'pin ' + p.name + ': float: true and idle: 1 do not go together (a floating input has no idle level: it is told null)';
      if (p.float && p.pull) return 'pin ' + p.name + ': float: true and pull: "up" do not go together (a pull-up would hold the pin high: it would never float)';      // (v255-pre8, ctwardell: it was taken and the pull dropped without a word)
    }
    if (d.pins.some(p => !p.node && p.dir !== 'out') && typeof d.edge !== 'function') return 'it has input pins but no edge(state, t, pin, level) function';
    for (const k of ['edge', 'advance', 'wake', 'view', 'signals', 'act']) if (d[k] !== undefined && typeof d[k] !== 'function') return k + ' must be a function';
    if (d.window !== undefined && typeof d.window !== 'string') return 'window must be a text: a self-contained HTML page';
    if (d.actions !== undefined && (!Array.isArray(d.actions) || d.actions.some(a => !a || typeof a.name !== 'string'))) return 'actions is a list of { name, args, says }';
    if (d.actions && d.actions.length && typeof d.act !== 'function') return 'it lists actions but has no act(state, action, args) function';
    if (d.settings !== undefined && (!Array.isArray(d.settings) || d.settings.some(a => !a || typeof a.name !== 'string'))) return 'settings is a list of { name, default, min, max, unit, says }';
    { const sb = statusBad(d); if (sb) return sb; }      // (v242-pre8: its declared internal state)
    { const eb = editorShape(d); if (eb) return eb; }    // (v249: its editor part)
    return null;
  }
  // ── (v249-pre2) THE EDITOR PART: AN ADD-ON THAT WORKS WITH THE EDITOR, THE PROJECT'S FILES AND THE CLIPBOARD ──
  // R Baggett, the forum, 12 Dec 2026: "Would it be possible to add a 'plugin' for extensions?" - his JSON object maker
  // in the app: read the file for structs and directives, write an object, open it in a tab, prompt to save, add it to
  // OBJ, fill the clipboard with an example. Chip: "It's kind of like an add-on but instead of working with the
  // simulator, it works with the editor and clipboard?" - "Would there be any sense in just expanding the definition of
  // an 'add-on' to include other functions, like these?" So it is ONE MORE OPTIONAL PART of an add-on, beside its
  // model, its circuit and its window:
  //   editor: {
  //     commands: [{ name: 'make', says: 'Make the table object', menu: true }],      // menu: also in a tab's right-click menu
  //     run(command, args, project, tools) { return { open, edit, copy, view, say }; }
  //   }
  // run IS A PLAIN FUNCTION, called inside the fence like every function of an add-on (a simulator's thread, never the
  // page). It is GIVEN the project - { file (the one in front), top, chip: 'p2' | 'p1', files: { name: text }, cursor:
  // { file, line, ch }, selection, settings (its block's, the defaults in), text (its block's own lines) } - and it
  // ANSWERS WHAT IT WANTS DONE; the app does it:
  //   open: [{ name, text }]     a file made: into a tab (the person is asked to save it)
  //   edit: [{ file, text }]     a file of the project as it should now read: ONE edit in the editor, undone by Ctrl+Z
  //   copy: 'text'               onto the clipboard
  //   view: any plain data       for its window (Bench.run's answer)
  //   say:  'one line'           shown in the status line
  // So an add-on never reaches the editor: it says, the app does. A press in its window (or a menu entry) does it at
  // once; a run that no press began is asked about first (Chip: "agree, but also provide an option to not ask in the
  // future"). tools: addObj(text, name, file) -> the text with  name : "file"  in its OBJ section (made if there is none).
  function editorShape(d) {
    const e = d.editor; if (e === undefined) return null;
    if (!e || typeof e !== 'object' || Array.isArray(e)) return 'editor must be an object: { commands: [{ name, says }], run(command, args, project, tools) { ... } }';
    if (typeof e.run !== 'function') return 'its editor part has no run(command, args, project, tools) function';
    if (!Array.isArray(e.commands) || !e.commands.length) return 'its editor part has no commands: a list of { name, says } - what the person can ask of it';
    const seen = new Set();
    for (const c of e.commands) {
      if (!c || typeof c.name !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]{0,23}$/.test(c.name)) return 'an editor command needs a name of letters, digits and _ (got ' + JSON.stringify(c && c.name) + ')';
      if (seen.has(c.name.toLowerCase())) return 'two editor commands are called ' + c.name; seen.add(c.name.toLowerCase());
      if (c.says !== undefined && typeof c.says !== 'string') return 'editor command ' + c.name + ': says is a line of text';
    }
    return null;
  }
  const hasEditor = d => !!(d && d.editor && typeof d.editor === 'object' && typeof d.editor.run === 'function');
  const editorDecl = d => hasEditor(d) ? d.editor.commands.map(c => ({ name: c.name, says: c.says || '', menu: !!c.menu, args: c.args })) : [];
  // (read from the text, for the page - which does not run add-on code: has it an editor part; is it nothing else)
  const editorIn = text => /\beditor\s*:\s*\{/.test(String(text || ''));
  // (v255-pre2) THE MEMORY PART: memory: { } - its window reads and writes the running program's variables by name - or
  // memory: { anywhere: true } - hard locations too. Read from the text, without running it (the page runs no add-on code).
  const hasMemory = d => !!(d && d.memory && typeof d.memory === 'object');
  const noWin = text => String(text || '').replace(/\bwindow\s*:\s*`[\s\S]*?`/, '');
  const memoryIn = text => /(?:^|[\s,{])memory\s*:\s*\{/.test(noWin(text));
  const memoryAnywhere = text => /(?:^|[\s,{])memory\s*:\s*\{[^}]*\banywhere\s*:\s*true\b/.test(noWin(text));
  // (v255-pre4; RossH: his debugger, compiled, is far over the 400,000 characters an add-on's text may have) THE WINDOW'S PARTS:
  // parts: ['blackbox.js', 'blackbox.wasm'] - files that go WITH the add-on and are not in its text. The page keeps them (its
  // own store, not the add-on library) and gives one to the add-on's window when it asks: Bench.part(name) -> { name, bytes },
  // Bench.script(name) runs one as a script of the window's page. Read from the text without running it; 8 at most.
  const PART_OK = /^[A-Za-z0-9_][A-Za-z0-9_ .+-]{0,79}$/, PARTS_MAX = 8, PART_BYTES = 16 * 1024 * 1024;
  const partsIn = text => { const m = /(?:^|[\s,{])parts\s*:\s*\[([^\]]*)\]/.exec(noWin(text)); if (!m) return []; const out = []; m[1].replace(/'([^'\n]*)'|"([^"\n]*)"/g, (x, a, b) => { out.push(a !== undefined ? a : b); return x; }); return out; };
  // (v256-pre8) WHAT OF THE APP ITS WINDOW USES. Chip, 19 Dec 2026, of an add-on given "much of the app" through a fixed Bench.* set:
  // run control, the debugger, the Terminal, the Scope, the breadboard, the project's files, the editor, messages, results, the
  // profiler - "That is all correct." An add-on STATES what it uses -  uses: ['run', 'terminal']  - read from the text without
  // running it, and shown in the Add-ons window when it is added (information, not a question). A call into a part it did not
  // state is refused with the line to add. The calls themselves are the page's (src/addonuse.js): never the app's insides.
  const USES = Object.freeze({
    run: 'compiles, starts, pauses, steps and stops the program on the Virtual chip',
    board: 'loads the program into the real board (RAM, flash or EEPROM), reads what it prints, stops it',
    debug: 'sets breakpoints, reads where a stopped program is, its calls and its values by name',
    terminal: 'types into the Terminal and reads what the program prints',
    scope: 'sets the Scope and reads what it captured',
    breadboard: 'reads the breadboard\'s volts and works its knobs, buttons and switches',
    files: 'reads and writes files in the folder you chose (that folder only)',
    editor: 'shows a file and a line in the editor, and puts notes beside lines',
    messages: 'sends messages to your other add-ons',
    results: 'reports what passed and what failed',
    profile: 'turns the profiler on and reads its numbers',
    build: 'runs the one build command you gave the helper on this computer (bench link --build "...") and reads what it printed',
  });
  const usesIn = text => { const m = /(?:^|[\s,{])uses\s*:\s*\[([^\]]*)\]/.exec(noWin(text)); if (!m) return []; const out = []; m[1].replace(/'([^'\n]*)'|"([^"\n]*)"/g, (x, a, b) => { out.push(a !== undefined ? a : b); return x; }); return out; };
  const FILE_OK = /^[A-Za-z0-9_][A-Za-z0-9_ .+-]{0,79}\.(?:spin2|spin|txt|md|p2asm)$/i;
  // the OBJ section of a Spin / Spin2 text gets  name : "file"  (nothing if that object is there already, by its file)
  function addObj(text, name, file) {
    text = String(text == null ? '' : text); name = String(name); file = String(file).replace(/\.(spin2?|SPIN2?)$/, '');
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error('addObj: ' + JSON.stringify(name) + ' is not a name for an object');
    const nl = /\r\n/.test(text) ? '\r\n' : '\n', lines = text.split(/\r?\n/), sec = /^(CON|VAR|OBJ|PUB|PRI|DAT)\b/i;
    const esc = file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    let depth = 0, obj = -1, end = -1, firstCode = -1, lastHead = -1;
    for (let i = 0; i < lines.length; i++) {
      const L = lines[i]; let code = '';
      for (let k = 0; k < L.length; k++) { const ch = L[k]; if (depth) { if (ch === '{') depth++; else if (ch === '}') depth--; continue; } if (ch === '{') { depth++; continue; } if (ch === "'") break; if (ch === '"') { const q = L.indexOf('"', k + 1); const e2 = q < 0 ? L.length : q + 1; code += L.slice(k, e2); k = e2 - 1; continue; } code += ch; }
      const m = sec.exec(code);
      if (m) { const w = m[1].toUpperCase(); if (firstCode < 0 && (w === 'PUB' || w === 'PRI' || w === 'DAT')) firstCode = i; if (obj >= 0 && end < 0 && w !== 'OBJ') end = i; if (w === 'OBJ') { if (obj < 0 || end >= 0) { obj = i; end = -1; } } if (w === 'CON' || w === 'VAR' || w === 'OBJ') lastHead = i; }
      if (new RegExp('"' + esc + '(?:\\.spin2?)?"', 'i').test(code) && obj >= 0 && end < 0) return text;      // (it is there already)
    }
    const line = '  ' + name + ' : "' + file + '"';
    if (obj >= 0) { let at = end < 0 ? lines.length : end; while (at > obj + 1 && /^\s*('.*)?$/.test(lines[at - 1])) at--; lines.splice(at, 0, line); }      // (after its last object: blank lines and the next section's own comment lines stay below)
    else { let at = firstCode < 0 ? lines.length : firstCode; while (at > 0 && /^\s*('.*)?$/.test(lines[at - 1]) && lines[at - 1].trim()) at--;      // (a method's own comment lines above it stay with it)
      const pre = at > 0 && lines[at - 1].trim() ? [''] : []; lines.splice(at, 0, ...pre, 'OBJ', line, ''); }
    return lines.join(nl);
  }
  // (v250-pre6; Chip, 12 Dec 2026, of "More helpers for add-on writers (only addObj today)": "Let's do these.") THE REST OF tools:
  // what an add-on's editor part would else write for itself, and get wrong at a comment or a string.
  //   code(text)                   -> the text's lines with every comment blanked (spaces: columns stay) - { lines, bare } where
  //                                   bare has the insides of "strings" blanked too. Search these, change the text.
  //   sections(text)               -> [{ kind: 'CON'|'VAR'|'OBJ'|'PUB'|'PRI'|'DAT', line, end, name }]  (lines from 0; end: the line after it)
  //   methods(text)                -> [{ name, pub, line, end, params: [..], results: [..], locals: [..], doc: 'its comment lines' }]
  //   objects(text)                -> [{ name, file, count, line }]
  //   rename(text, from, to)       -> the text with the NAME from changed to to wherever it is code (not in a comment or a string,
  //                                   not after a dot: another object's method of that name is another thing)
  //   block(text, name, lines, o)  -> { text, again }: lines between the marker lines  ' {name}  and  ' {end name} - put anew if
  //                                   the markers are there (again: true), else at the end of the last o.section ('DAT'; made if none)
  //   dataLines(values, o)         -> DAT lines of them: o.size 'byte'|'word'|'long', o.per a line (8), o.radix 'hex'|'dec'|'bin',
  //                                   o.label on the first line, o.indent (2)
  function scan(text) {
    const src = String(text == null ? '' : text).split(/\r?\n/), lines = [], bare = []; let depth = 0;
    for (const L of src) {
      let c = '', b = '';
      for (let k = 0; k < L.length; k++) {
        const ch = L[k];
        if (depth) { if (ch === '{') depth++; else if (ch === '}') depth--; c += ' '; b += ' '; continue; }
        if (ch === '{') { depth++; c += ' '; b += ' '; continue; }
        if (ch === "'") { const pad = ' '.repeat(L.length - k); c += pad; b += pad; break; }
        if (ch === '"') { const q = L.indexOf('"', k + 1), e = q < 0 ? L.length : q + 1; c += L.slice(k, e); b += '"' + ' '.repeat(Math.max(0, e - k - 2)) + (e - k > 1 ? '"' : ''); k = e - 1; continue; }
        c += ch; b += ch;
      }
      lines.push(c); bare.push(b);
    }
    return { src, lines, bare };
  }
  const SEC = /^(CON|VAR|OBJ|PUB|PRI|DAT)\b/i, IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
  const code = text => { const s = scan(text); return { lines: s.lines, bare: s.bare }; };
  function sections(text, s) {
    s = s || scan(text); const out = [];
    for (let i = 0; i < s.lines.length; i++) { const m = SEC.exec(s.lines[i]); if (!m) continue;
      const kind = m[1].toUpperCase(), n = /^(?:PUB|PRI)\s+([A-Za-z_]\w*)/i.exec(s.lines[i]);
      if (out.length) out[out.length - 1].end = i; out.push({ kind, line: i, end: s.lines.length, name: n ? n[1] : '' }); }
    return out;
  }
  function methods(text) {
    const s = scan(text), list = w => String(w || '').split(',').map(x => x.trim()).filter(Boolean);
    return sections(text, s).filter(x => x.kind === 'PUB' || x.kind === 'PRI').map(x => {
      const m = /^(PUB|PRI)\s+([A-Za-z_]\w*)\s*(?:\(([^)]*)\))?\s*(?::([^|]*))?(?:\|(.*))?$/i.exec(s.lines[x.line].replace(/\s+$/, '')) || [];
      const doc = []; for (let i = x.line + 1; i < x.end; i++) { const t = s.src[i].trim(); if (!t.startsWith("'")) break; doc.push(t.replace(/^'+\s?/, '')); }
      const own = /'+\s?(.*)$/.exec(s.src[x.line].slice(s.lines[x.line].replace(/\s+$/, '').length)); if (own && own[1].trim()) doc.unshift(own[1].trim());
      return { name: x.name, pub: x.kind === 'PUB', line: x.line, end: x.end, params: list(m[3]), results: list(m[4]), locals: list(m[5]), doc: doc.join('\n') };
    });
  }
  function objects(text) {
    const s = scan(text), out = [];
    for (const x of sections(text, s)) if (x.kind === 'OBJ') for (let i = x.line; i < x.end; i++) {
      const m = /^(?:OBJ\b)?\s*([A-Za-z_]\w*)\s*(?:\[([^\]]*)\])?\s*:\s*"([^"]+)"/i.exec(s.lines[i]);
      if (m) out.push({ name: m[1], file: m[3], count: m[2] !== undefined ? m[2].trim() : '', line: i });
    }
    return out;
  }
  function rename(text, from, to) {
    from = String(from); to = String(to);
    if (!IDENT.test(from) || !IDENT.test(to)) throw new Error('rename: ' + JSON.stringify(!IDENT.test(from) ? from : to) + ' is not a name');
    text = String(text == null ? '' : text); const nl = /\r\n/.test(text) ? '\r\n' : '\n', s = scan(text), re = new RegExp('(?<![A-Za-z0-9_.$%])' + from + '(?![A-Za-z0-9_])', 'gi');
    return s.src.map((L, i) => { let out = '', at = 0, m; re.lastIndex = 0; while ((m = re.exec(s.bare[i]))) { out += L.slice(at, m.index) + to; at = m.index + from.length; } return out + L.slice(at); }).join(nl);
  }
  function block(text, name, lines, o) {
    name = String(name).trim(); if (!/^[A-Za-z0-9_][A-Za-z0-9_ .-]{0,59}$/.test(name)) throw new Error('block: ' + JSON.stringify(name) + ' is not a name for a block (letters, digits, _ . - and spaces)');
    const sec = String(o && o.section || 'DAT').toUpperCase(); if (!/^(CON|VAR|OBJ|DAT)$/.test(sec)) throw new Error('block: section is CON, VAR, OBJ or DAT');
    text = String(text == null ? '' : text); const nl = /\r\n/.test(text) ? '\r\n' : '\n', src = text.split(/\r?\n/);
    const body = (Array.isArray(lines) ? lines : String(lines == null ? '' : lines).split(/\r?\n/)).map(String);
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ +/g, '\\s+'), re = new RegExp("^\\s*'\\s*\\{" + esc + '\\}', 'i'), re2 = new RegExp("^\\s*'\\s*\\{end\\s+" + esc + '\\}', 'i');
    const made = ["' {" + name + '}' + (o && o.note ? '  ' + String(o.note).replace(/[\r\n]+/g, ' ') : ''), ...body, "' {end " + name + '}'];
    let a = -1, b = -1; for (let i = 0; i < src.length; i++) { if (a < 0 && re.test(src[i])) a = i; else if (a >= 0 && re2.test(src[i])) { b = i; break; } }
    if (a >= 0 && b > a) { src.splice(a, b - a + 1, ...made); return { text: src.join(nl), again: true }; }
    const secs = sections(text).filter(x => x.kind === sec), last = secs[secs.length - 1];
    if (last) { let at = last.end; while (at > last.line + 1 && !src[at - 1].trim()) at--; src.splice(at, 0, ...(at > last.line + 1 ? [''] : []), ...made, ...(at < src.length && src[at] !== undefined && src[at].trim() ? [''] : [])); }
    else { while (src.length && !src[src.length - 1].trim()) src.pop(); src.push(...(src.length ? [''] : []), sec, ...made, ''); }
    return { text: src.join(nl), again: false };
  }
  function dataLines(values, o) {
    o = o || {}; const size = /^(byte|word|long)$/i.test(o.size || '') ? o.size.toLowerCase() : 'long', bits = size === 'byte' ? 8 : size === 'word' ? 16 : 32;
    const per = Math.max(1, Math.min(64, o.per | 0 || 8)), radix = /^(hex|dec|bin)$/.test(o.radix || '') ? o.radix : 'hex', ind = ' '.repeat(Math.max(0, Math.min(40, o.indent === undefined ? 2 : o.indent | 0)));
    const label = o.label ? String(o.label) : ''; if (label && !IDENT.test(label)) throw new Error('dataLines: ' + JSON.stringify(label) + ' is not a name for a label');
    const vals = Array.from(values || [], v => { v = Math.round(Number(v)); if (!Number.isFinite(v)) throw new Error('dataLines: a value is not a number'); return v; });
    const mask = v => bits === 32 ? v >>> 0 : v & ((1 << bits) - 1);
    const fmt = v => radix === 'dec' ? String(v) : radix === 'bin' ? '%' + mask(v).toString(2).padStart(bits, '0') : '$' + mask(v).toString(16).toUpperCase().padStart(bits / 4, '0');
    const head = label ? label.padEnd(Math.max(label.length + 2, ind.length)) : ind, pad = ' '.repeat(head.length), out = [];
    for (let i = 0; i < vals.length; i += per) out.push((i ? pad : head) + size + '    ' + vals.slice(i, i + per).map(fmt).join(', '));
    if (!vals.length && label) out.push(label);
    return out;
  }
  const TOOLS = Object.freeze({ addObj, code, sections, methods, objects, rename, block, dataLines });
  // what run answered, made plain and checked -> { result } or { error }
  function editorResult(r, project) {
    if (r === undefined || r === null) return { result: {} };
    if (typeof r !== 'object' || Array.isArray(r)) return { error: 'editor.run answered ' + (Array.isArray(r) ? 'a list' : typeof r) + ': it answers an object { open, edit, copy, view, say } (any of them), or nothing' };
    const out = {}, names = new Set(Object.keys(project.files || {}).map(n => n.toLowerCase()));
    for (const k of Object.keys(r)) if (!['open', 'edit', 'copy', 'view', 'say'].includes(k)) return { error: 'editor.run answered a ' + JSON.stringify(k) + ': what it may answer is open, edit, copy, view and say' };
    const filesOf = (k, key) => {
      if (r[k] === undefined || r[k] === null) return null;
      if (!Array.isArray(r[k])) return k + ' is a list of { ' + key + ', text }';
      if (r[k].length > 12) return k + ' has ' + r[k].length + ' files: 12 at most';
      const list = [], seen = new Set();
      for (const f of r[k]) {
        if (!f || typeof f[key] !== 'string' || typeof f.text !== 'string') return 'each of ' + k + ' is { ' + key + ': "a file\'s name", text: "its whole text" }';
        if (!FILE_OK.test(f[key])) return k + ': ' + JSON.stringify(f[key]) + ' is not a file name the editor takes (a plain name ending in .spin2 or .spin; no folders)';
        if (f.text.length > 400000) return k + ': ' + f[key] + ' is over 400,000 characters';
        if (seen.has(f[key].toLowerCase())) return k + ' names ' + f[key] + ' twice'; seen.add(f[key].toLowerCase());
        if (k === 'edit' && !names.has(f[key].toLowerCase())) return 'edit: ' + f[key] + ' is not a file of the project (edit changes a file it was given; open makes a new one)';
        // (v250-pre16) a made file may say top: true (it becomes the top file, in front) and quiet: true (the person is not asked to save it)
        list.push(k === 'open' ? { [key]: f[key], text: f.text, ...(f.top === true ? { top: true } : {}), ...(f.quiet === true ? { quiet: true } : {}) } : { [key]: f[key], text: f.text });
      }
      if (list.length) out[k] = list; return null;
    };
    const b1 = filesOf('open', 'name'); if (b1) return { error: 'editor.run: ' + b1 };
    const b2 = filesOf('edit', 'file'); if (b2) return { error: 'editor.run: ' + b2 };
    if (out.edit) out.edit = out.edit.filter(f => { const n = Object.keys(project.files).find(x => x.toLowerCase() === f.file.toLowerCase()); f.file = n; return project.files[n] !== f.text; });      // (a file that reads as before is no edit)
    if (out.edit && !out.edit.length) delete out.edit;
    if (r.copy !== undefined && r.copy !== null) { if (typeof r.copy !== 'string') return { error: 'editor.run: copy is a text' }; if (r.copy.length > 400000) return { error: 'editor.run: copy is over 400,000 characters' }; if (r.copy) out.copy = r.copy; }
    if (r.say !== undefined && r.say !== null) out.say = String(r.say).slice(0, 300);
    if (r.view !== undefined) { try { const j = JSON.stringify(r.view); if (j !== undefined) { if (j.length > 2000000) return { error: 'editor.run: view is ' + j.length + ' characters: keep it small' }; out.view = JSON.parse(j); } } catch (e) { return { error: 'editor.run: view must be plain data (' + (e && e.message || e) + ')' }; } }
    return { result: out };
  }
  function projectOf(def, p) {
    p = p && typeof p === 'object' ? p : {};
    const files = {}; for (const [n, t] of Object.entries(p.files && typeof p.files === 'object' ? p.files : {})) if (typeof t === 'string') files[n] = t;
    const names = Object.keys(files), file = typeof p.file === 'string' && names.includes(p.file) ? p.file : names[0] || '', top = typeof p.top === 'string' && names.includes(p.top) ? p.top : file;
    const chip = p.chip === 'p1' || p.chip === 'p2' ? p.chip : /\.spin$/i.test(top) ? 'p1' : 'p2';
    const c = p.cursor && typeof p.cursor === 'object' ? p.cursor : {};
    const given = p.settings && typeof p.settings === 'object' ? p.settings : {};
    const unopened = (Array.isArray(p.unopened) ? p.unopened : []).filter(n => typeof n === 'string' && names.includes(n));      // (v250-pre6: files of the project that are in no tab - given as text all the same)
    const pos = q => ({ line: (q && q.line) | 0, ch: (q && q.ch) | 0 }), rg = p.range && typeof p.range === 'object' ? { from: pos(p.range.from), to: pos(p.range.to) } : { from: pos(c), to: pos(c) };
    return { file, top, chip, files, unopened, range: rg, clipboard: typeof p.clipboard === 'string' ? p.clipboard.slice(0, 400000) : null, cursor: { file: typeof c.file === 'string' ? c.file : file, line: c.line | 0, ch: c.ch | 0 }, selection: typeof p.selection === 'string' ? p.selection.slice(0, 400000) : '',
      settings: settingsOf(def, given), text: typeof given.text === 'string' ? given.text : typeof p.text === 'string' ? p.text : '' };
  }
  // one command of an add-on's editor part, on a project -> { result: { open, edit, copy, view, say } } or { error }
  function editorRun(text, command, args, project) {
    const c = compile(text); if (c.error) return { error: c.error };
    const d = c.def; if (!hasEditor(d)) return { error: 'this add-on has no editor part' };
    const cmd = d.editor.commands.find(x => x.name.toLowerCase() === String(command).toLowerCase());
    if (!cmd) return { error: 'it has no editor command called ' + JSON.stringify(String(command)) + ' (it has: ' + d.editor.commands.map(x => x.name).join(', ') + ')' };
    const P = projectOf(d, project); let r;
    try { r = d.editor.run(cmd.name, args && typeof args === 'object' ? JSON.parse(JSON.stringify(args)) : {}, P, TOOLS); }
    catch (e) { return { error: 'its editor.run("' + cmd.name + '") threw: ' + (e && e.message || e) }; }
    if (r && typeof r.then === 'function') return { error: 'editor.run answered a promise: it answers at once (it has nothing to wait for)' };
    return editorResult(r, P);
  }
  // the settings a state is made from: the add-on's defaults under what the board gives
  function settingsOf(def, given) {
    const o = {};
    for (const s of def.settings || []) if (s.default !== undefined) o[s.name] = s.default;
    for (const k in given || {}) {
      const s = (def.settings || []).find(x => x.name.toLowerCase() === k.toLowerCase()); let v = given[k];
      if (s && typeof v === 'number') { if (typeof s.min === 'number' && v < s.min) v = s.min; if (typeof s.max === 'number' && v > s.max) v = s.max; }
      o[s ? s.name : k] = v;
    }
    return o;
  }
  const plain = (v, path, seen, out, depth) => {
    if (out.length > 4) return;
    if (v === null || v === undefined || typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') return;
    if (typeof v === 'function') { out.push(path + ' is a function'); return; }
    if (typeof v !== 'object') { out.push(path + ' is a ' + typeof v); return; }
    if (seen.has(v)) return; seen.add(v);
    if (ArrayBuffer.isView(v)) return;
    if (depth > 12) return;
    const tag = Object.prototype.toString.call(v);
    if (Array.isArray(v)) { for (let i = 0; i < Math.min(v.length, 2000); i++) plain(v[i], path + '[' + i + ']', seen, out, depth + 1); return; }
    if (tag !== '[object Object]') { out.push(path + ' is a ' + tag.slice(8, -1) + ' (keep to numbers, strings, arrays, plain objects and typed arrays)'); return; }
    for (const k of Object.keys(v)) plain(v[k], path + '.' + k, seen, out, depth + 1);
  };
  const outsBad = (def, r, where) => {
    if (r === undefined || r === null) return null;
    if (!Array.isArray(r)) return where + ' answered ' + (typeof r) + ': it answers nothing, or a list of { pin, level }';
    for (const o of r) {
      if (o && o.note !== undefined && o.pin === undefined) { if (typeof o.note !== 'string' || !o.note) return where + ' answered a note that is not text: { note: "what was ignored or refused, and why" }'; continue; }      // (v242-pre8: a note for the log)
      if (!o || typeof o.pin !== 'string') return where + ' answered an entry with no pin name';
      const p = def.pins.find(x => x.name === o.pin); if (!p) return where + ' drives ' + o.pin + ', which is not one of its pins';
      if (p.node) { if ('level' in o) return where + ' gives ' + o.pin + ' a level, but it is a node: { pin, volts, ohms } (volts: null to let go)';
        if (!(o.volts === null || o.volts === undefined || (typeof o.volts === 'number' && o.volts === o.volts && Math.abs(o.volts) <= 400))) return where + ' gives ' + o.pin + ' volts ' + JSON.stringify(o.volts) + ': a number to +-400, or null to let go';
        if (!(o.ohms === undefined || (typeof o.ohms === 'number' && o.ohms >= 0))) return where + ' gives ' + o.pin + ' ohms ' + JSON.stringify(o.ohms) + ': the resistance its volts are behind, 0 or more';
        continue; }
      if ('volts' in o) return where + ' gives ' + o.pin + ' volts, but it is a logic pin: { pin, level } (a pin that carries volts is declared node: true)';
      if (p.dir === 'in') return where + ' drives ' + o.pin + ', which is an input (dir "in")';
      if (!(o.level === 0 || o.level === 1 || o.level === null || o.level === undefined)) return where + ' gives ' + o.pin + ' level ' + JSON.stringify(o.level) + ': 0, 1, or null to let go';
    }
    return null;
  };
  // an add-on's text looked over without a chip: does it read, is it shaped right, does a first use of each function
  // throw, is its state plain data. -> { ok, problems, warnings, about, pins, settings, actions, has }
  // (v239-pre12) the labels of an add-on's text: lines  // == PINS ==  or  // == BEHAVIOUR: the SPI frames ==  (<!-- == .. == --> in
  // its window's markup). -> [{ text, part (the words before a colon), line (from 1), at (the line's place in the text) }]
  function labels(text) {
    const out = [], re = /^[ \t]*(?:\/\/|<!--)[ \t]*==[ \t]*(.+?)[ \t]*==/gm; let m, line = 1, from = 0; text = String(text || '');
    while ((m = re.exec(text)) && out.length < 200) { for (let i = from; i < m.index; i++) if (text.charCodeAt(i) === 10) line++; from = m.index;
      out.push({ text: m[1], part: m[1].split(':')[0].trim().toUpperCase(), line, at: m.index }); }
    return out;
  }
  function check(text) {
    const c = compile(text);
    if (c.error) return { ok: false, problems: [c.error] };
    const d = c.def, problems = [], warnings = [];
    const info = { about: d.about || null, pins: d.pins.map(p => p.node ? { name: p.name, node: true } : { name: p.name, dir: p.dir, drive: p.drive, idle: p.idle, float: p.float || undefined }), settings: d.settings || [], actions: (d.actions || []).map(a => ({ name: a.name, args: a.args, says: a.says })),
      has: { edge: !!d.edge, advance: !!d.advance, wake: !!d.wake, view: !!d.view, signals: !!d.signals, act: !!d.act, window: !!d.window, status: hasStatus(d), editor: hasEditor(d), memory: hasMemory(d) }, memory: hasMemory(d) ? { anywhere: d.memory.anywhere === true, reaches: d.memory.anywhere === true ? 'any location in hub memory, and the program\'s variables by name' : 'the program\'s variables, by name' } : undefined, status: hasStatus(d) ? statusDecl(d) : undefined, editor: hasEditor(d) ? editorDecl(d) : undefined };
    // (v249) an add-on that is its editor part and nothing of a device: no pins, nothing the simulator calls
    const toolOnly = (hasEditor(d) || hasMemory(d) || Array.isArray(d.uses)) && !d.pins.length && !d.edge && !d.advance && !d.view && !d.act && !hasStatus(d);
    if (d.parts !== undefined) {       // (v255-pre4)
      const P = d.parts, T = partsIn(text);
      if (!Array.isArray(P) || !P.length || P.some(n => typeof n !== 'string')) problems.push('parts is a list of file names: parts: [\'NAME.js\'] (the files that go with the add-on; its window gets one with Bench.part or Bench.script)');
      else { if (P.length > PARTS_MAX) problems.push('parts: ' + PARTS_MAX + ' files at most');
        for (const n of P) if (!PART_OK.test(n)) problems.push('parts: "' + n + '" is not a plain file name (letters, digits, _ . + - and spaces; no folders)');
        if (new Set(P.map(n => n.toLowerCase())).size !== P.length) problems.push('parts: a file name is there twice');
        if (T.length !== P.length || T.some((n, i) => n !== P[i])) problems.push('write its parts plainly -  parts: [\'a.js\', \'b.wasm\']  - the app reads the names from the text without running the add-on');
        if (!d.window) problems.push('it has parts but no window: the window is what uses them (Bench.part, Bench.script)');
        info.parts = P.slice(); } }
    if (d.uses !== undefined) {        // (v256-pre8)
      const U = d.uses, T = usesIn(text), all = Object.keys(USES);
      if (!Array.isArray(U) || !U.length || U.some(n => typeof n !== 'string')) problems.push('uses is a list of the parts of the app its window uses: uses: [\'run\', \'terminal\'] - of ' + all.join(', '));
      else { for (const n of U) if (!all.includes(n)) problems.push('uses: "' + n + '" is not a part of the app an add-on can use (' + all.join(', ') + ')');
        if (new Set(U).size !== U.length) problems.push('uses: a name is there twice');
        if (T.length !== U.length || T.some((n, i) => n !== U[i])) problems.push('write its uses plainly -  uses: [\'run\', \'terminal\']  - the app reads the names from the text without running the add-on, and shows the person what the add-on uses');
        if (!d.window) problems.push('it has uses but no window: the window is what calls the app (Bench.chip, Bench.terminal ...)');
        info.uses = U.slice(); } }
    if (d.memory !== undefined) {      // (v255-pre2)
      if (!hasMemory(d)) problems.push('memory must be { } (the program\'s variables, by name) or { anywhere: true } (hard locations too)');
      else { if (d.memory.anywhere !== undefined && typeof d.memory.anywhere !== 'boolean') problems.push('memory.anywhere is true or false');
        if (!memoryIn(text) || (d.memory.anywhere === true) !== memoryAnywhere(text)) problems.push('write its memory part plainly -  memory: { }  or  memory: { anywhere: true }  - the app reads it from the text without running the add-on, and shows the person what the add-on reaches');
        if (!d.window && !(d.memory.anywhere === true && (d.edge || d.advance || d.act))) problems.push('it has a memory part but no window: the window is what asks (Bench.read, Bench.write) - or, with anywhere: true, its model does (io.hub.read, io.hub.write in edge / advance / act)'); } }
    if (!d.about || typeof d.about.name !== 'string' || !NAME_OK.test(d.about.name)) problems.push('about.name is missing or not a plain name (letters, digits, _ . + -; no spaces): it is the name the { addons } block uses');
    if (!d.about || !d.about.describes) warnings.push('about.describes is empty: one line saying what the add-on is');
    // (v240) about.use: the add-on's own notes on how a program uses it - what an AI reads (addon use) before writing for it. The app carries no such text for any add-on.
    if (typeof d.circuit === 'string') {
      // (v241-pre8) a circuit: read as the breadboard reads it - one sub, nothing outside it, every line good
      info.kind = 'circuit'; info.has = { circuit: true };
      const H = circuitHead(d.circuit), PB = (typeof P2Sim !== 'undefined' && P2Sim && P2Sim.parseBreadboard) ? P2Sim : (typeof P2 !== 'undefined' && P2 && P2.parseBreadboard) ? P2 : null;
      if (circuitOf(text) == null) problems.push('its circuit must be written in backticks with no ${...} in it (circuit: `sub NAME ... end`): the app reads it from the text without running the add-on');
      if (PB) { const r = PB.parseBreadboard(d.circuit + '\nX_: ' + H.name + ' ' + H.nodes.map((n, i) => 'n_' + i).join(' '));
        for (const e of r.errors) problems.push('circuit, line ' + e.line + ': ' + e.msg);
        if ((r.subs || []).length !== 1) problems.push('its circuit has ' + (r.subs || []).length + ' subs: one file is one sub-circuit (a sub it uses is another add-on - or written inside it as parts)');
        if (r.parts.some(q => !q.sub)) problems.push('its circuit has parts outside its sub: every line belongs between "sub ..." and "end"');
        if (!r.errors.length && !r.parts.length) problems.push('its sub has no parts'); }
      if (d.about && d.about.name && H && d.about.name.toLowerCase() !== H.name.toLowerCase()) warnings.push('about.name is ' + d.about.name + ' and its sub is called ' + H.name + ': one name for both is plainer');
      if (d.about && d.about.chip != null && !aboutChipOf(d.about.chip)) problems.push("about.chip must be 'p1' or 'p2' (or 'spin' / 'spin2'): the one chip the add-on is for; leave it out for an add-on that serves both");
      if (d.about && d.about.use != null && typeof d.about.use !== 'string') problems.push('about.use must be text');
      else if (d.about && !d.about.use) warnings.push('about.use is empty: say there how a program uses it - its { addon } block with an example, what each node is, each value');
      return { ok: !problems.length, problems, warnings, ...info };
    }
    if (d.about && d.about.chip != null && !aboutChipOf(d.about.chip)) problems.push("about.chip must be 'p1' or 'p2' (or 'spin' / 'spin2'): the one chip the add-on is for; leave it out for an add-on that serves both");
    if (d.about && d.about.use != null && typeof d.about.use !== 'string') problems.push('about.use must be text: how a program uses the add-on (its block, its settings, what its view reports)');
    else if (d.about && !d.about.use) warnings.push('about.use is empty: say there how a program uses it - its { addon } block with an example, each setting, what its view reports, what to watch for. An AI reads it (addon use) before it writes a program for the add-on; nothing else tells it');
    if (!d.view && !toolOnly) warnings.push('no view(state): its window and an AI will have nothing to read');
    if (!d.window) warnings.push(hasMemory(d) ? 'no window' : toolOnly ? 'no window: the person can run its commands only from a tab\'s right-click menu and the Add-ons window' : 'no window: the app will show its view as a plain table');
    // (v242-pre8) STATUS: not required (Chip: "I don't think we need to make them a requirement, but any new add-on is going to have them") - so its absence is said, as a warning
    if (!hasStatus(d) && !toolOnly) warnings.push('no status: declare its internal state - status: { phase: { is: "where it is in a transfer", values: ["idle", "busy"] }, ... } - so an AI writing a program for it can see what state it is in before any pin shows it (the recipe\'s STATUS), and answer { note: "..." } from edge / advance when it ignores or refuses something');
    else { for (const q of statusDecl(d)) if (!q.is) warnings.push('status.' + q.name + ' has no is: one line saying what the variable means'); }
    { // (v239-pre12) THE PARTS ARE LABELLED: a line  // == PINS ==  ahead of each (the recipe's LABEL THE PARTS) - the person reads the code in its window and jumps by them
      const have = new Set(labels(text).map(l => l.part)), want = toolOnly ? ['WHAT IT IS'] : ['WHAT IT IS', 'PINS', 'POWER-ON STATE']; if (hasEditor(d)) want.push('EDITOR'); if (hasMemory(d)) want.push('MEMORY'); if (Array.isArray(d.uses)) want.push('USES');
      if ((d.settings || []).length) want.push('SETTINGS'); if (d.edge || d.advance) want.push('SIMULATOR INTERFACE'); if (d.view || d.signals) want.push('WHAT IT SHOWS'); if ((d.actions || []).length) want.push('CONTROLS'); if (d.window) want.push('WINDOW');
      const miss = want.filter(w => !have.has(w));
      if (miss.length) warnings.push('its parts are not all labelled: put a line  // == ' + miss[0] + ' ==  ahead of each (missing: ' + miss.join(', ') + ') - the recipe\'s LABEL THE PARTS');
      else if (d.window && (d.settings || []).length && !labels(text).some(l => l.part === 'WINDOW' && /SETUP FACE/.test(l.text))) warnings.push('label the window\'s faces inside its script:  // == WINDOW: SETUP FACE ==  and  // == WINDOW: LIVE FACE ==  where each one\'s code is'); }
    const tryCall = (where, f) => { try { return { v: f() }; } catch (e) { problems.push(where + ' threw: ' + (e && e.message || e)); return { threw: true }; } };
    const st = tryCall('make(settings)', () => d.make(settingsOf(d, {}), {}));
    if (st.threw) return { ok: false, problems, warnings, ...info };
    const s = st.v;
    if (!s || typeof s !== 'object') problems.push('make(settings) answered ' + (s === null ? 'null' : typeof s) + ': it answers the state, an object');
    else {
      const np = []; plain(s, 'state', new Set(), np, 0); for (const x of np) problems.push('the state must be plain data, but ' + x);
      // a first use of everything, on this scratch state: each input up and down, time on a little, each action
      let t = 0;
      const outs = (where, r) => { const b = outsBad(d, r, where); if (b) problems.push(b); };
      const io0 = {}; for (const p of d.pins) if (p.node) io0[p.name] = { volts: 0, amps: 0 };
      if (hasMemory(d) && d.memory.anywhere === true) io0.hub = { length: 0x8000, read: (addr, size, count) => count === undefined ? 0 : new Array(Math.max(0, Math.min(65536, count | 0))).fill(0), write: (addr, size, v) => Array.isArray(v) ? v.length : 1 };      // (v255-pre4: the model's io.hub, as a first call finds it - a memory of zeros that takes any address: this dry run has no chip)      // (its nodes as a first call finds them: nothing on them)
      if (d.edge) for (const p of d.pins) if (!p.node && p.dir !== 'out') for (const lv of (p.float ? [1, 0, null] : [p.idle ? 0 : 1, p.idle ? 1 : 0])) { t += 1e-6; const r = tryCall(`edge(state, t, "${p.name}", ${lv})`, () => d.edge(s, t, p.name, lv, false, io0)); if (!r.threw) outs('edge', r.v); }
      if (d.wake) { const r = tryCall('wake(state)', () => d.wake(s)); if (!r.threw && !(r.v === null || r.v === undefined || typeof r.v === 'number')) problems.push('wake(state) answered ' + typeof r.v + ': a time in seconds, or null');
        if (!r.threw && typeof r.v === 'number' && !d.advance) problems.push('it has wake but no advance(state, t): advance is what is called at the time wake gives'); }
      if (d.advance) { t += 1e-3; const r = tryCall('advance(state, t)', () => d.advance(s, t, io0)); if (!r.threw) outs('advance', r.v); }
      if (d.view) { const r = tryCall('view(state)', () => d.view(s)); if (!r.threw) { try { const j = JSON.stringify(r.v); if (j === undefined) problems.push('view(state) answered nothing'); else if (j.length > 200000) warnings.push('view(state) is ' + j.length + ' characters: keep it small, it is sent many times a second'); else info.view = JSON.parse(j); } catch (e) { problems.push('view(state) cannot be sent (' + (e && e.message) + '): plain data only'); } } }
      if (d.signals) { const r = tryCall('signals(state)', () => d.signals(s)); if (!r.threw && !Array.isArray(r.v)) problems.push('signals(state) answers a list of { name, unit, value }'); }
      if (d.act) for (const a of d.actions || []) { const r = tryCall(`act(state, "${a.name}", {})`, () => d.act(s, a.name, {}, io0, t)); if (!r.threw && r.v && r.v.drive) outs('act', r.v.drive); }
      if (hasStatus(d)) for (const k of Object.keys(d.status)) { const q = d.status[k];      // (each variable read on the scratch state: does its get throw, is its value one a log can hold, is it one of those declared)
        const r = tryCall('status.' + k + (typeof q.get === 'function' ? '.get(state)' : ' (the state\'s field ' + k + ')'), () => typeof q.get === 'function' ? q.get(s) : s[k]); if (r.threw) continue;
        if (r.v === undefined && typeof q.get !== 'function') problems.push('status.' + k + ' has no get(state) and the state has no field called ' + k);
        else if (r.v !== null && r.v !== undefined && !['number', 'string', 'boolean'].includes(typeof r.v)) problems.push('status.' + k + ' is ' + (Array.isArray(r.v) ? 'a list' : 'an ' + typeof r.v) + ': a status variable is a number, a text, true / false or null (several values are several variables)');
        else if (Array.isArray(q.values) && r.v !== null && r.v !== undefined && !q.values.includes(r.v)) warnings.push('status.' + k + ' is ' + JSON.stringify(r.v) + ' after a first use of everything, which is not among its values ' + JSON.stringify(q.values)); }
      { const np2 = []; plain(s, 'state', new Set(), np2, 0); if (np2.length && !np.length) problems.push('after its functions ran the state is no longer plain data: ' + np2[0]); }
    }
    if (hasEditor(d)) {
      // a first use of each command, on a scratch project of one small file for each chip: does it throw, is what it answers shaped right
      for (const chip of ['p2', 'p1']) { const nm = chip === 'p1' ? 'main.spin' : 'main.spin2', src = chip === 'p1' ? 'CON\n  _clkmode = xtal1 + pll16x\n  _xinfreq = 5_000_000\n\nPUB main\n  repeat\n' : 'CON\n  _clkfreq = 200_000_000\n\nPUB main()\n  repeat\n';
        for (const c of d.editor.commands) { const r = editorRun(text, c.name, {}, { file: nm, top: nm, chip, files: { [nm]: src }, cursor: { file: nm, line: 0, ch: 0 }, selection: '', settings: {} }); if (r.error) problems.push((/^its editor\.run/.test(r.error) ? '' : 'editor: ') + r.error + ' (a first use, on a ' + chip.toUpperCase() + ' program of a few lines, with no args)'); } }
      if (d.window && !/Bench\.run\b/.test(d.window)) warnings.push('it has an editor part but its window never calls Bench.run(command, args): the person can run its commands only from a tab\'s right-click menu');
      if (!d.editor.commands.some(c => c.says)) warnings.push('its editor commands have no says: one line each, what the command does (it is the menu entry\'s text)');
    }
    if (d.window) {
      if (d.window.length > 300000) problems.push('window is over 300,000 characters');
      if (/\b(?:src|href)\s*=\s*["']?\s*(?:https?:)?\/\//i.test(d.window) || /\bfetch\s*\(|XMLHttpRequest|WebSocket/.test(d.window)) warnings.push('the window names something on the network: it runs with no network, so that will not load (put everything in the page itself)');
      if ((d.settings || []).length && !/Bench\.set\b/.test(d.window)) warnings.push('it has settings but its window never calls Bench.set(name, value): the person can set them only by typing in the { addons } block (give the window a setup face: data.mode === "setup")');
      if (!/Bench\.(on|act|run)\b/.test(d.window) && !Array.isArray(d.uses)) warnings.push('the window never uses Bench.on(fn) or Bench.act(...): it will not show the add-on\'s live data');
    }
    return { ok: !problems.length, problems, warnings, ...info };
  }

  // ── AN ADD-ON ON THE BOARD: ITS OWN BLOCK IN THE PROGRAM (v239-pre13) ──
  // Chip, 6 Dec 2026: "I think all addons should have an '{ addon name_of_addon }' sort of instantiation in source files.
  // We already have {scope} and {breadboard} ... I want to make addons very generic and not load up the name namespace."
  // ONE WORD IS THE APP'S - addon - and everything after it is the add-on's:
  //   { addon 74HC595 U1                           ' the add-on, then (if wanted) this one's own name on the board
  //     SER=P8 SRCLK=P9 RCLK=P10 OE=P11            ' PIN=Pn; Q0..Q7=P16 gives eight pins from P16 up (Q7..Q0=P16: the other way)
  //     Q0..Q7=P16  start=$3C                      ' key=value that is not a pin is a setting
  //   }
  // A line that is not all KEY=VALUE is THE ADD-ON'S OWN (an LED string's rings, a pattern): those lines reach its make()
  // as settings.text, one a line. With no name of its own an add-on on the board is called by its add-on's name.
  // (pre5..pre12 had ONE block, { addons }, a line an add-on: never released, and read no more - it is said so.)
  const TOK = /(?:[^\s"]+|"[^"]*")+/g, isKV = x => /^[^=\s]+=/.test(x);
  // KEY=VALUE into a block's pins and settings. A RUN OF PINS HAS BOTH ITS ENDS WRITTEN (v239-pre15; Chip: "To say
  // OUT1..OUT8=m1 looks like OUT1..OUT8 are all shorted to m1"): Q0..Q7=P16..P23, OUT1..OUT8=m1..m8. THE SHORT FORM IS READ
  // TOO, for both (v239-pre16): Q0..Q7=P16, OUT1..OUT8=m1 - the first place named, the rest counted up from it. A value that is not a P number is kept as written: whether its key is a setting or one of the
  // add-on's NODES (a pin that carries volts, on a breadboard node by that name) is the add-on's to say - connect().
  const RUN = /^([A-Za-z_][A-Za-z_]*?)(\d+)\.\.(?:\1)?(\d+)$/;
  function kvInto(a, x) {
    const m = /^([^=]+)=(.*)$/.exec(x), k = m[1], v = m[2], pm = /^P(\d{1,2})$/i.exec(v), rg = RUN.exec(k);
    if (rg) {
      const lo = +rg[2], hi = +rg[3], n = Math.abs(hi - lo) + 1, key = i => rg[1] + (lo + (hi >= lo ? i : -i)), vr = /^(.*?)(\d+)\.\.(?:\1)?(\d+)$/.exec(v);
      if (vr) {
        const vlo = +vr[2], vhi = +vr[3], vn = Math.abs(vhi - vlo) + 1, isP = /^p$/i.test(vr[1]);
        if (vn !== n) { a.errors.push(`${k}=${v}: ${n} pins and ${vn} places - the two runs must be as long as each other`); return; }
        for (let i = 0; i < n; i++) { const q = vlo + (vhi >= vlo ? i : -i); if (isP) a.pins[key(i)] = q; else a.settings[key(i)] = vr[1] + q; }
      } else if (pm) for (let i = 0; i < n; i++) a.pins[key(i)] = +pm[1] + i;
      else if (/^[A-Za-z_][\w.]*?\d+$/.test(v)) { const vm = /^(.*?)(\d+)$/.exec(v); for (let i = 0; i < n; i++) a.settings[key(i)] = vm[1] + (+vm[2] + i); }      // (v239-pre16) the short form for nodes too, as for chip pins: OUT1..OUT8=m1 is m1..m8 (Chip: "Let's go back to supporting shorthand")
      else a.errors.push(`${k}=${v}: a run of pins is given a run of places - ${k}=${v}${lo}..${v}${hi}, or the first of them (${k}=${v}${lo})`);
      return;
    }
    if (pm) a.pins[k] = +pm[1];
    else if (/^"(.*)"$/.test(v)) a.settings[k] = v.slice(1, -1);
    else if (v !== '' && Number.isFinite(+v.replace(/_/g, ''))) a.settings[k] = +v.replace(/_/g, '');
    else if (/^\$[0-9A-Fa-f_]+$/.test(v)) a.settings[k] = parseInt(v.slice(1).replace(/_/g, ''), 16);
    else if (/^(true|false)$/i.test(v)) a.settings[k] = /^true$/i.test(v);
    else a.settings[k] = v;
  }
  // WHICH OF A BLOCK'S KEYS ARE THE ADD-ON'S PINS (the simulator's, which has the add-on): a logic pin is on a chip pin
  // (PIN=Pn), a NODE on a breadboard / scope node by its name (OUT1=m1a; GND and 3V3 too) and never on a chip pin.
  // -> { pins: { NAME: chip pin }, nodes: { NAME: net }, settings: the rest, errors }
  const NET = /^[A-Za-z_][\w.]*$/;
  function connect(def, a) {
    const pins = {}, nodes = {}, lnodes = {}, settings = { ...(a.settings || {}) }, errors = [], given = {}, setKey = {};
    for (const k in a.pins || {}) given[k.toLowerCase()] = a.pins[k];
    for (const k in settings) if (setKey[k.toLowerCase()] === undefined) setKey[k.toLowerCase()] = k;
    for (const q of (def && def.pins) || []) {
      const lc = q.name.toLowerCase(), sk = q.name in settings ? q.name : setKey[lc], sv = sk !== undefined ? settings[sk] : undefined;      // (its name as written first: a setting vs beside a pin VS stays a setting)
      if (sk !== undefined) delete settings[sk];           // (a pin's name is never a setting)
      if (q.node) {
        // (v242) ANY PIN ON ANY PIN OR NODE (Chip, 7 Dec 2026: "Yep, we need that to work"; 6 Dec: a chip pin has
        // "instantaneous and clocked output modes through internal resistors" - it is a node too). A pin that carries
        // volts on a chip pin: the chip pin is a net of the breadboard (Pn), and the add-on's volts meet the pin's own
        // drive there. A logic pin on a node (below): lnodes - the simulators give it levels from the node's volts.
        if (given[lc] !== undefined) nodes[q.name] = 'P' + given[lc];
        else if (typeof sv === 'string' && (NET.test(sv) || /^3v3$/i.test(sv)) && !/^P\d/i.test(sv)) nodes[q.name] = /^(gnd|vss|0v)$/i.test(sv) ? 'GND' : /^(3v3|vio|vdd|vcc)$/i.test(sv) ? '3V3' : sv;
        else if (sv !== undefined && !/\?/.test(String(sv))) errors.push(`${q.name}=${sv}: a node's name is letters, digits and _ (or GND, 3V3)`);
      } else {
        if (given[lc] !== undefined) pins[q.name] = given[lc];
        else if (typeof sv === 'string' && (NET.test(sv) || /^3v3$/i.test(sv)) && !/^P\d/i.test(sv)) lnodes[q.name] = /^(gnd|vss|0v)$/i.test(sv) ? 'GND' : /^(3v3|vio|vdd|vcc)$/i.test(sv) ? '3V3' : sv;      // (a logic pin on a breadboard node)
        else if (sv !== undefined && !/\?/.test(String(sv))) errors.push(`${q.name}=${sv}: ${q.name} goes on a chip pin (${q.name}=P8) or on a breadboard node by its name (${q.name}=some_name; letters, digits and _, or GND, 3V3)`);
      }
    }
    const lcs = ((def && def.pins) || []).map(q => q.name.toLowerCase()), unk = Object.keys(a.pins || {}).filter(k => !lcs.includes(k.toLowerCase()));
    if (unk.length) errors.push('it has no pin ' + unk.join(', ') + ' (its pins: ' + (((def && def.pins) || []).map(q => q.name).join(', ') || 'none') + ')');
    return { pins, nodes, lnodes, settings, errors };
  }
  // an add-on's pins read from its text without running it: [{ name, node }] (as pinNames, with which are nodes)
  function pinList(text) {
    { const c = circuitOf(text), H = c == null ? null : circuitHead(c); if (H) return H.nodes.map(n => ({ name: n, node: true, optional: false })); }      // (a circuit's nodes)
    const m = /\bpins\s*:\s*\[/.exec(String(text)); if (!m) return null;
    let depth = 1, i = m.index + m[0].length; const start = i;
    for (; i < text.length && depth; i++) { const ch = text[i]; if (ch === '[') depth++; else if (ch === ']') depth--; }
    const body = text.slice(start, i - 1), out = []; const re = /\{[^{}]*\}/g; let x;
    while ((x = re.exec(body))) { const nm = /\bname\s*:\s*(['"`])([A-Za-z_][A-Za-z0-9_]*)\1/.exec(x[0]); if (nm) out.push({ name: nm[2], node: /\bnode\s*:\s*true\b/.test(x[0]), optional: /\boptional\s*:\s*true\b/.test(x[0]) }); }
    return out.length || /^\s*$/.test(body) ? out : null;
  }
  // every { addon ... } block of a text: [{ from, to, type, name, named, pins, settings, errors }]
  function findBlocks(src) {
    src = String(src || ''); const out = [], re = /\{[ \t]*add-?on[ \t]+([^}]*)\}/gi; let m;
    while ((m = re.exec(src)) && out.length < 200) {
      const lines = m[1].split(/\r?\n/).map(l => l.replace(/'.*$/, '').trim()), head = lines[0].match(TOK) || [], own = [];
      const a = { from: m.index, to: m.index + m[0].length, type: '', name: '', named: false, pins: {}, settings: {}, errors: [] };
      if (!head.length || isKV(head[0])) { a.errors.push('{ addon }: the add-on\'s name comes first - { addon NAME ... }'); out.push(a); continue; }
      a.type = head[0]; let k = 1; if (head[1] !== undefined && !isKV(head[1])) { a.name = head[1]; a.named = true; k = 2; } else a.name = a.type;
      for (const x of head.slice(k)) { if (isKV(x)) kvInto(a, x); else a.errors.push(`${a.name}: "${x}" on its first line is not PIN=Pn or setting=value`); }
      for (const l of lines.slice(1)) { if (!l) continue; const w = l.match(TOK) || []; if (w.every(isKV)) w.forEach(x => kvInto(a, x)); else own.push(l); }
      if (own.length) a.settings.text = own.join('\n');
      for (const kk in a.pins) if (a.pins[kk] > 63) a.errors.push(`${a.name}: ${kk}=P${a.pins[kk]} - pins are P0..P63`);
      out.push(a);
    }
    return out;
  }
  const findBlock = src => findBlocks(src)[0] || null;
  function parseBlock(src) {
    const B = findBlocks(src), list = [], errors = [], used = new Set(), old = /\{[ \t]*add-?ons\b/i.test(String(src || ''));
    if (old) errors.push('{ addons } is the old form and is not read: each add-on has a block of its own now - { addon NAME  PIN=Pn ... }');
    for (const a of B) {
      errors.push(...a.errors); if (!a.type) continue;
      if (used.has(a.name.toLowerCase())) { errors.push(`two add-ons are called ${a.name}: give one a name of its own - { addon ${a.type} ${a.type}_2 ... }`); continue; } used.add(a.name.toLowerCase());
      list.push({ name: a.name, type: a.type, pins: a.pins, settings: a.settings });
    }
    return { list, errors, block: B.length > 0 || old };
  }
  const blockOf = (src, inst) => findBlocks(src).find(a => a.type && a.name.toLowerCase() === String(inst).toLowerCase()) || null;
  // a setting of one add-on written into its block (v239-pre6: Bench.set from its window): key=value put in place of the
  // one there, or added - at the end of its last line of KEY=VALUEs while that is short, else on a line of its own.
  // -> the new text, or null (no such add-on)
  // (raw, v239-pre19: the value as it is - a pin, P5, or a node's name, m1 - for a pin set from the add-on's window)
  function setInBlock(src, inst, key, value, raw) {
    const b = blockOf(src, inst); if (!b) return null;
    const val = raw ? String(value) : typeof value === 'string' ? (/^[^\s"'=}]+$/.test(value) && !/^P\d{1,2}$/i.test(value) && !Number.isFinite(+value) ? value : '"' + value.replace(/["}]/g, '') + '"') : typeof value === 'boolean' ? String(value) : String(+value);
    const lines = src.slice(b.from, b.to).split('\n'), re = new RegExp('(^|\\s)' + String(key).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '=(?:"[^"]*"|[^\\s}]*)', 'i');
    const parts = l => { const cm = /'.*$/.exec(l); return [l.slice(0, cm ? cm.index : l.length), cm ? cm[0] : '']; };
    const done = () => { const now = src.slice(0, b.from) + lines.join('\n') + src.slice(b.to); return now; };
    for (let i = 0; i < lines.length; i++) { const [code, tail] = parts(lines[i]); if (re.test(code)) { lines[i] = code.replace(re, (x, sp) => sp + key + '=' + val) + tail; return done(); } }
    for (let i = lines.length - 1; i >= 1; i--) {
      const [code, tail] = parts(lines[i]), w = code.replace(/\}\s*$/, '').match(TOK) || [];
      if (w.length && w.every(isKV) && !/\}/.test(code) && code.replace(/\s+$/, '').length < 84) { lines[i] = code.replace(/\s*$/, '') + ' ' + key + '=' + val + (tail ? '   ' + tail : ''); return done(); }
    }
    const last = lines.length - 1;
    if (last > 0 && lines[last].trim() === '}') lines.splice(last, 0, '  ' + key + '=' + val);
    else lines[last] = lines[last].replace(/\s*\}\s*$/, '') + ' ' + key + '=' + val + ' }';
    return done();
  }
  // an add-on's OWN LINES written into its block (v239-pre17: Bench.text from its window - the leds add-on's designer): the
  // lines of the block that are not KEY=VALUE are taken out and these put in their place, one a line, before the closing
  // brace; the KEY=VALUE lines and the comments stay. -> the new text, or null (no such add-on)
  // (v239-pre22) a key taken out of an instance's block (an optional pin unwired in the window's pin row)
  function unsetInBlock(src, inst, key) {
    const b = blockOf(src, inst); if (!b) return null;
    const re = new RegExp('(^|[ \\t])' + String(key).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '=(?:"[^"]*"|[^\\s}]*)', 'i');
    const lines = src.slice(b.from, b.to).split('\n');
    for (let i = 0; i < lines.length; i++) { const cm = /'.*$/.exec(lines[i]), code = lines[i].slice(0, cm ? cm.index : lines[i].length), tail = cm ? cm[0] : '';
      if (re.test(code)) { const c2 = code.replace(re, '$1').replace(/[ \t]+$/, ''); if (!c2.trim() && !tail && i > 0 && i < lines.length - 1) lines.splice(i, 1); else lines[i] = c2 + (tail ? '   ' + tail : ''); break; } }
    return src.slice(0, b.from) + lines.join('\n') + src.slice(b.to);
  }
  function setTextInBlock(src, inst, text) {
    const b = blockOf(src, inst); if (!b) return null;
    const lines = src.slice(b.from, b.to).replace(/\}\s*$/, '').split('\n'), keep = [lines[0].replace(/\s+$/, '')];
    for (let i = 1; i < lines.length; i++) { const code = lines[i].replace(/'.*$/, '').trim(), w = code.match(TOK) || []; if (!code ? lines[i].trim() : w.every(isKV)) keep.push(lines[i].replace(/\s+$/, '')); }
    const own = String(text == null ? '' : text).split(/\r?\n/).map(l => l.replace(/[{}]/g, '').trim()).filter(Boolean).map(l => '  ' + l);
    const now = keep.concat(own).join('\n') + '\n}';
    return now === src.slice(b.from, b.to) ? src : src.slice(0, b.from) + now + src.slice(b.to);
  }
  // one add-on taken off the board (v239-pre7: Remove on its row of the Add-ons window): its block out of the text.
  // -> the new text, or null (no such add-on)
  function removeFromBlock(src, inst) {
    const b = blockOf(src, inst); if (!b) return null;
    let to = b.to; if (src[to] === '\r') to++; if (src[to] === '\n') to++;
    return src.slice(0, b.from) + src.slice(to);
  }
  // a block's text: the add-on, this one's name if it has one, then its pins and settings on lines of a readable length
  function newBlock(type, name, items) {
    const rows = []; let row = ' ';
    for (const x of items || []) { if (row.length + x.length > 96 && row.trim()) { rows.push(row); row = ' '; } row += ' ' + x; }
    if (row.trim()) rows.push(row);
    return '{ addon ' + type + (name && String(name).toLowerCase() !== String(type).toLowerCase() ? ' ' + name : '') + '\n' + rows.map(r => r + '\n').join('') + '}';
  }
  function blockText(list) {
    return (list || []).map(a => newBlock(a.type, a.name, [...Object.entries(a.pins || {}).map(([k, p]) => `${k}=P${p}`),
      ...Object.entries(a.settings || {}).filter(([k]) => k !== 'text').map(([k, v]) => `${k}=${typeof v === 'string' && /\s/.test(v) ? '"' + v + '"' : v}`)])).join('\n');
  }
  // a block's list with each add-on's text found (get: name -> text or null) and its pin names checked against the
  // text's own: -> { addons: [{ name, type, text, pins, settings }], errors }
  function resolve(list, get) {
    const addons = [], errors = [];
    for (const a of list || []) {
      const text = get(a.type);
      if (text == null) { errors.push(`${a.name === a.type ? '{ addon ' + a.type + ' }' : a.name}: there is no add-on called ${a.type} (Tools, Add-ons… lists the ones there are)`); continue; }
      if (circuitOf(text) != null) continue;      // (v241-pre8: a circuit is the breadboard's - circuits() - and no device of the simulator's)
      const pins = { ...a.pins };        // (matched to the add-on's own pin names in the simulator, which has read the text: P2 setAddons)
      addons.push({ name: a.name, type: a.type, text, pins, settings: a.settings || {} });
    }
    return { addons, errors };
  }
  // an add-on's pin names read from its text without running it (the page must not run add-on code): the name: '...'
  // entries of its pins list; null when they cannot be read this way
  function pinNames(text) {
    { const c = circuitOf(text), H = c == null ? null : circuitHead(c); if (H) return H.nodes.slice(); }
    const m = /\bpins\s*:\s*\[/.exec(String(text)); if (!m) return null;
    let depth = 1, i = m.index + m[0].length; const start = i;
    for (; i < text.length && depth; i++) { const ch = text[i]; if (ch === '[') depth++; else if (ch === ']') depth--; }
    const body = text.slice(start, i - 1), out = []; const re = /\bname\s*:\s*(['"`])([A-Za-z_][A-Za-z0-9_]*)\1/g; let x;
    while ((x = re.exec(body))) out.push(x[2]);
    return out.length || /^\s*$/.test(body) ? out : null;
  }
  // (v250-pre15) about.chip: the ONE chip an add-on is for - 'p1' (or 'spin') / 'p2' (or 'spin2'); not given: both. Chip, 14 Dec 2026:
  // "The addons will be able to declare if they are exclusively for spin or spin2." A file tab's menu leaves out the add-ons of the other chip.
  const aboutChipOf = v => { const s = String(v == null ? '' : v).trim().toLowerCase(); return s === 'p1' || s === 'spin' ? 'p1' : s === 'p2' || s === 'spin2' ? 'p2' : ''; };
  const aboutChip = text => { const m = /\babout\s*:\s*\{[^}]*?\bchip\s*:\s*(['"`])([^'"`]*)\1/.exec(String(text)); return m ? aboutChipOf(m[2]) : ''; };
  const aboutName = text => { const m = /\babout\s*:\s*\{[^}]*?\bname\s*:\s*(['"`])([^'"`]+)\1/.exec(String(text)); return m ? m[2] : null; };
  // (lane 5, the guide's Add-ons topic walked: the memory add-on's line in the Add-ons window read "Watch and change the running program\" and stopped - its
  // describes has an apostrophe, written \' in the file, and the text was cut at the first quote mark, escaped or not) an escaped character is part of the
  // text, and is given without its backslash
  const aboutSays = text => { const m = /\babout\s*:\s*\{[^}]*?\bdescribes\s*:\s*(['"`])((?:\\[\s\S]|(?!\1)[^\\])*)\1/.exec(String(text)); return m ? m[2].replace(/\\([\s\S])/g, (x, c) => c === 'n' || c === 't' || c === '\n' ? ' ' : c) : ''; };

  // ── STATUS: AN ADD-ON'S INTERNAL STATE, NAMED AND FOLLOWED (v242-pre8) ──
  // Chip, 8 Dec 2026: "Add-ons need to carry internal state variables, so that the AI writing code for the P1/P2 can know
  // whether the attached add-on is in the state it should be in, long before some eventual progress would be indicated
  // over an I/O pin response from the add-on." And of making them required: "I don't think we need to make them a
  // requirement, but any new add-on is going to have them."
  //   status: { phase:   { is: 'where it is in a transfer', values: ['idle', 'address', 'data'] },
  //             pointer: { is: 'the register the next byte goes to', get(s) { return s.ptr; } } }
  // One entry a variable: is (what it means), values (the ones it can have, if they are few) or unit, and get(state) for
  // its value now - left out, it is the state's field of that name. A value is a number, a text, true / false or null.
  // AFTER EVERY CALL INTO THE ADD-ON the simulator reads them (track, below) and logs each that changed with its time; an
  // entry { note: 'text' } among what edge / advance / act answer is logged too - what it ignored or refused, and why.
  // The add-on's author writes no logging. The log (Log) is what the AI's tools read: the status at any time of the run,
  // the changes between two times, the notes. It is kept to LOG_CAP entries, the oldest folded into where it starts; a
  // copy of the chip shares it (cowClone).
  const STATUS_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,31}$/, LOG_CAP = 20000;
  const hasStatus = d => !!(d && d.status && typeof d.status === 'object' && !Array.isArray(d.status));
  const statusDecl = d => hasStatus(d) ? Object.keys(d.status).map(k => { const q = d.status[k] || {}; return { name: k, is: typeof q.is === 'string' ? q.is : '', values: Array.isArray(q.values) ? q.values.slice() : undefined, unit: typeof q.unit === 'string' ? q.unit : undefined }; }) : [];
  function statusBad(d) {
    if (d.status === undefined || typeof d.status === 'function') return null;      // (a function called status is the add-on's own helper, as the NCV7724B's was before v242: not a declaration)
    if (!d.status || typeof d.status !== 'object' || Array.isArray(d.status)) return 'status is an object: one entry a variable - status: { phase: { is: "where it is in a transfer", values: ["idle", "busy"] } }';
    for (const k of Object.keys(d.status)) { const q = d.status[k];
      if (!STATUS_NAME.test(k)) return 'status: ' + JSON.stringify(k) + ' is not a name of letters, digits and _';
      if (!q || typeof q !== 'object') return 'status.' + k + ' is an object: { is: "what it means", values: [...] or unit: "...", get(state) { ... } }';
      if (q.get !== undefined && typeof q.get !== 'function') return 'status.' + k + '.get must be a function of the state';
      if (q.values !== undefined && (!Array.isArray(q.values) || q.values.some(v => !(v === null || ['number', 'string', 'boolean'].includes(typeof v))))) return 'status.' + k + '.values is a list of the values it can have (numbers, texts, true / false)';
      if (q.is !== undefined && typeof q.is !== 'string') return 'status.' + k + '.is must be text: what the variable means'; }
    return null;
  }
  const scalar = v => v === undefined || v === null ? null : typeof v === 'number' ? (v === v && Math.abs(v) !== Infinity ? v : null) : typeof v === 'boolean' ? v : typeof v === 'string' ? (v.length > 120 ? v.slice(0, 120) : v) : (() => { try { const j = JSON.stringify(v); return j === undefined ? null : j.length > 120 ? j.slice(0, 120) : j; } catch (e) { return null; } })();
  // the variables' values now: { name: value } (null: the add-on declares none)
  function statusNow(def, st) {
    if (!hasStatus(def)) return null; const o = {};
    for (const k in def.status) { const q = def.status[k]; let v; try { v = q && typeof q.get === 'function' ? q.get(st) : st ? st[k] : undefined; } catch (e) { v = '(its get threw: ' + String(e && e.message || e).slice(0, 80) + ')'; } o[k] = scalar(v); }
    return o;
  }
  // the log: [t, name, to, from] for a change, [t, null, text] for a note; base = the variables as they were before the
  // first entry kept; cur = as they are now
  function Log(cur) { this.items = []; this.n = 0; this.dropped = 0; this.base = cur ? { ...cur } : {}; this.cur = cur ? { ...cur } : {}; this.changes = 0; this.notes = 0; }
  Log.prototype.push = function (e) {
    if (this.items.length !== this.n) this.items = this.items.slice(0, this.n);      // (a copy shares the list: the one that writes past what it had takes its own)
    if (this.n >= LOG_CAP) { const k = LOG_CAP >> 1; for (let i = 0; i < k; i++) { const x = this.items[i]; if (x[1] !== null) this.base[x[1]] = x[2]; } this.items = this.items.slice(k); this.n = this.items.length; this.dropped += k; }
    this.items.push(e); this.n++;
  };
  Log.prototype.cowClone = function () { const o = new Log(null); o.items = this.items; o.n = this.n; o.dropped = this.dropped; o.base = { ...this.base }; o.cur = { ...this.cur }; o.changes = this.changes; o.notes = this.notes; o.lastNote = this.lastNote; o.again = this.again; return o; };
  // a simulator's record of an add-on (d.ao the add-on, d.st its state) gets its log; then, after every call into it at t seconds:
  function statusStart(d) { d.slog = new Log(statusNow(d.ao, d.st)); }
  function track(d, t, outs) {
    const L = d.slog; if (!L) return;
    if (outs && outs.length) for (const o of outs) if (o && typeof o.note === 'string' && o.note) { const tx = o.note.length > 300 ? o.note.slice(0, 300) : o.note; if (tx === L.lastNote) { L.again = (L.again | 0) + 1; continue; }      // (the same note straight after itself is logged once: a program that repeats a mistake does not fill the log)
      L.lastNote = tx; L.push([t, null, tx]); L.notes++; }
    if (!hasStatus(d.ao)) return;
    const now = statusNow(d.ao, d.st); for (const k in now) if (now[k] !== L.cur[k]) { L.push([t, k, now[k], L.cur[k]]); L.cur[k] = now[k]; L.changes++; }
  }
  // the variables as they were at t seconds (the last change at or before t), and the log between two times
  function statusAt(d, t) { const L = d.slog; if (!L) return null; if (t === undefined || t === null) return { ...L.cur }; const o = { ...L.base }; for (let i = 0; i < L.n; i++) { const x = L.items[i]; if (x[0] > t) break; if (x[1] !== null) o[x[1]] = x[2]; } return o; }
  function history(d, from, to, max) {
    const L = d.slog; if (!L) return { entries: [], changes: 0, notes: 0 }; const out = []; let more = 0; const lim = max > 0 ? max : 200;
    for (let i = 0; i < L.n; i++) { const x = L.items[i]; if (from !== undefined && from !== null && x[0] < from) continue; if (to !== undefined && to !== null && x[0] > to) break;
      if (out.length >= lim) { more++; continue; } out.push(x[1] === null ? { t: +x[0].toFixed(9), note: x[2] } : { t: +x[0].toFixed(9), name: x[1], to: x[2], from: x[3] }); }
    return { entries: out, more: more || undefined, changes: L.changes, notes: L.notes, notKept: L.dropped || undefined, keptFrom: L.dropped && L.n ? +L.items[0][0].toFixed(9) : undefined };
  }
  const lastNotes = (d, n) => { const L = d.slog, out = []; if (L) for (let i = L.n - 1; i >= 0 && out.length < n; i--) if (L.items[i][1] === null) out.unshift({ t: +L.items[i][0].toFixed(9), note: L.items[i][2] }); return out; };
  // what addonsNow adds for an add-on: its declaration (once is enough, but it is small), the values now, the newest notes, the log's size
  function statusFace(d) { const L = d.slog, H = hasStatus(d.ao); if (!L || (!H && !L.notes)) return {};
    return { status: H ? statusNow(d.ao, d.st) : undefined, statusIs: H ? statusDecl(d.ao) : undefined, notes: L.notes ? lastNotes(d, 5) : undefined, history: { changes: L.changes, notes: L.notes, notKept: L.dropped || undefined } }; }

  const api = { USES, usesIn, editorRun, editorIn, hasMemory, memoryIn, memoryAnywhere, partsIn, PART_BYTES, addObj, editorTools: TOOLS, hasEditor, editorDecl, circuitOf, circuitHead, circuits, compile, check, labels, settingsOf, connect, pinList, findBlock, findBlocks, parseBlock, blockText, newBlock, setInBlock, unsetInBlock, setTextInBlock, removeFromBlock, resolve, pinNames, aboutName, aboutChip, aboutSays, NAME_OK, DOORS, statusDecl, statusNow, statusStart, track, statusAt, history, lastNotes, statusFace, hasStatus, Log, LOG_CAP };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.VAddons = api;
})(typeof self !== 'undefined' ? self : this);
