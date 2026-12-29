// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
//  AN ADD-ON'S WINDOW USES THE APP (v256-pre8).
//  Chip, 19 Dec 2026, 00:57: "Let's queue up a few more things" - add-ons given much of the app - and of the list (run
//  control, the debugger, the Terminal, Scope captures, the breadboard, project files, the editor, add-on to add-on
//  messages, pass / fail results, profiler numbers): "That is all correct."
//  IT IS A FIXED SET OF CALLS, each a promise with a time limit, and nothing else: an add-on never gets the app's
//  insides, its page's elements, its windows, menus or look, the person's settings or AI Access, the keyboard or the
//  clipboard outside its own window, and it changes no source text by itself (that is its editor part, on a press).
//  The window asks - Bench.chip.start(), Bench.terminal.read() ... (the frame's Bench: src/addonwin.js) - and THE PAGE
//  DOES IT HERE, the way a person's press or an AI's tool does it (the same functions: src/assistant.js t_live_p2,
//  src/board-ai.js). The add-on STATES what it uses -  uses: ['run', 'terminal']  (src/addons.js USES) - and a call
//  into a part it did not state is refused with the line to add.
//  RUN CONTROL AND THE REAL BOARD'S LOAD (RAM, flash, EEPROM) ARE NOT ASKED ABOUT - his rule (00:49: "overwriting their
//  EEPROM/Flash is not a big deal and often necessary ... You don't need to ask them permission").
//    area        uses         calls
//    chip        run          state compile start restart run pause stop step load (a binary: pre9)
//    board       board        state load stop text type
//    debug       debug        breakpoints where values
//    terminal    terminal     send read baud
//    scope       scope        set read
//    breadboard  breadboard   read set
//    files       files        list read write stat          (the chosen folder only; watch: src/addonwin.js, pre9)
//    editor      editor       where show note clear
//    profile     profile      on off read
//    results     results      report list clear
//    messages    messages     send                          (to another add-on's window: Bench.onMessage there)
//    app         -            say                           (the status line)
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const AddonUse = (() => {
  const AREA_USE = { chip: 'run', board: 'board', debug: 'debug', terminal: 'terminal', scope: 'scope', breadboard: 'breadboard', files: 'files', editor: 'editor', profile: 'profile', results: 'results', messages: 'messages', build: 'build', app: null };
  const SLOW = { 'build.run': 1260000, 'chip.load': 60000, 'chip.compile': 60000, 'chip.start': 60000, 'chip.restart': 60000, 'board.load': 120000, 'files.write': 60000, 'files.read': 30000, 'files.list': 30000 };
  const A = () => window.spin2assistant || null, V = () => window.spin2vp2 || null, B = () => window.spin2build || null, P = () => window.spin2project || null;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const live = (action, a) => { const x = A(); return x ? x.t_live_p2({ ...(a || {}), action }) : { error: 'the app is not ready yet' }; };
  const chipKind = () => { const x = A(); return x ? x._chip() : 'p2'; };
  const num = (v, lo, hi, d) => { v = +v; return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };
  const TEXT = /\.(spin2?|txt|md|p2asm|json|csv|ini|cfg|log|h|c|cpp|py|js|html|xml|yaml|yml|lst|map|sym|dbg)$/i;
  // what is kept between calls: the results reported, the notes beside lines
  const results = [], notes = new Map();      // notes: file name (lower case) -> Map(line from 0 -> { text, kind, by })
  const noteHook = () => { const ed = window.editor; if (!ed || ed.addonNotes) return; ed.addonNotes = () => { const p = P(), n = p && p.active ? p.active.name : ''; return notes.get(String(n).toLowerCase()) || null; }; };
  const redraw = () => { try { window.editor.requestDraw(); } catch (e) {} };
  const say = (t, k) => { try { B().setStatus(String(t).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])), k || ''); } catch (e) {} };

  const OPS = {
    // ── RUN CONTROL: the program in the editor on the Virtual chip ──
    'chip.state': async () => { const v = V(), st = v && v.state, d = v && v.debug; return { chip: chipKind(), top: (P() && (P().top || P().active) || {}).name || '', active: !!(v && v.active), running: !!(st && st.running), seconds: st ? st.seconds : 0,
      stopped: d && st && !st.running ? { why: d.why, cog: d.cog.id, file: d.cog.loc ? d.cog.loc.file : null, line: d.cog.loc ? d.cog.loc.line : null } : null, real: !!(window.spin2p1dbg && window.spin2p1dbg.active) ? 'the real P1 under its debugger' : null }; },
    'chip.compile': async () => { const x = A(); const r = await x.t_compile({}); return r && typeof r === 'object' ? { ok: !!r.ok, chip: r.chip, bytes: r.bytes || 0, errors: r.errors || [], missing: r.missing && r.missing.length ? r.missing : undefined } : r; },
    'chip.start': () => live('start'), 'chip.restart': () => live('restart'), 'chip.run': () => live('run'), 'chip.pause': () => live('pause'), 'chip.stop': () => live('stop'),
    // (v256-pre9; RossH's build hook: his own compiler's .bin, run when it changes) A BINARY, NOT THE EDITOR'S PROGRAM: bytes the
    // window gives, or a file of the chosen folder by name (that needs 'files' stated too) - hub RAM from 0, cog 0 started there, as
    // File > Open of a .bin runs one; a P1 image (its header says so) runs on the Virtual P1. No source, so no lines to stop on.
    'chip.load': async (a, who) => { const v = V(); if (!v || !a || typeof a !== 'object') return { error: 'give { bytes, name } or { file: "a file of the chosen folder" }' };
      let bytes = a.bytes instanceof Uint8Array ? a.bytes : a.bytes instanceof ArrayBuffer ? new Uint8Array(a.bytes) : Array.isArray(a.bytes) ? Uint8Array.from(a.bytes) : null, name = String(a.name || a.file || 'addon.bin').split(/[\\/]/).pop().slice(0, 80);
      if (!bytes && a.file) { if (!VAddons.usesIn(who.text).includes('files')) return { error: 'loading a file of the folder needs "files" stated as well: uses: [\'run\', \'files\']' }; const F = folder(); if (F.error) return F; const n = nameOf(a.file); if (n.error) return n; const f = await F.read(n); if (!f) return { error: n + ' is not in the folder ' + F.name }; bytes = f.bytes; }
      if (!bytes || !bytes.length) return { error: 'no bytes to load' }; if (bytes.length > 16 * 1024 * 1024) return { error: 'that is ' + bytes.length + ' bytes: 16 MB at most' };
      if (v.state) { v.stop(); await sleep(60); }
      await v.simulate({ raw: { bytes: bytes.slice(), name } }); for (let i = 0; i < 250 && !v.active; i++) await sleep(40);
      return { loaded: name, bytes: bytes.length, chip: v.values && v.values.kind && v.values.kind() === 'p1' ? 'p1' : 'p2', started: !!v.active, ...(v.active ? {} : { note: 'it did not start: is it a Propeller binary?' }) }; },
    'chip.step': a => live('step', typeof a === 'string' ? { kind: a } : a && a.clocks ? { clocks: num(a.clocks, 1, 1e9, 1) | 0 } : { kind: a && a.kind }),
    // ── THE REAL BOARD: not asked (his rule); a port must have been chosen by the person ──
    'board.state': () => window.spin2board.tool({ action: 'state' }, A(), { addon: true }),
    'board.load': a => window.spin2board.tool({ action: 'load', to: a && /^(flash|eeprom)$/i.test(a.to || '') ? String(a.to).toLowerCase() : 'ram', debug: a && a.debug === true ? true : undefined, paused: a && a.paused === true ? true : undefined }, A(), { addon: true }),
    'board.stop': () => window.spin2board.tool({ action: 'stop' }, A(), { addon: true }),
    'board.text': a => window.spin2board.tool({ action: 'text', from: a && a.from != null ? a.from | 0 : undefined, new: a && a.new === true ? true : undefined, max: a && a.max ? a.max | 0 : undefined }, A(), { addon: true }),
    'board.type': a => window.spin2board.tool({ action: 'type', text: a && a.text != null ? String(a.text) : undefined, values: a && Array.isArray(a.values) ? a.values : undefined }, A(), { addon: true }),
    // ── THE DEBUGGER ──
    'debug.breakpoints': a => live('breakpoints', Array.isArray(a) ? { lines: a } : a && Array.isArray(a.lines) ? { lines: a.lines, rules: a.rules, for_cogs: a.for_cogs } : {}),
    'debug.where': async () => { const v = V(), st = v && v.state, d = v && v.debug; if (!v || !v.active) return { error: 'no program is running on the Virtual chip' }; if (st.running || !d) return { running: true, stopped: null };
      const c = d.cog, calls = (c.spin && Array.isArray(c.spin.calls) ? c.spin.calls : Array.isArray(c.calls) ? c.calls : []).map(f => ({ file: f.file, line: f.line || null, method: f.name || f.method || undefined }));
      return { running: false, stopped: { why: d.why, breakpoint: d.why === 'breakpoint' && d.bp ? d.bp : undefined, cog: c.id, pc: c.pc >>> 0, c: c.c, z: c.z, file: c.loc ? c.loc.file : null, line: c.loc ? c.loc.line : null }, calls,
        cogs: (d.cogs || []).map((x, k) => x && x.on ? { cog: k, file: x.loc ? x.loc.file : null, line: x.loc ? x.loc.line : null } : null).filter(Boolean), seconds: st.seconds }; },
    'debug.values': a => AddonMem.read(Array.isArray(a) ? a : a && Array.isArray(a.names) ? a.names : [a && a.name !== undefined ? a.name : a], { anywhere: false }),
    // ── THE TERMINAL: what the program prints (DEBUG and the terminal's pin), and typing to it ──
    'terminal.read': async a => { const v = V(), t = String(v && v.serialText || '').replace(/[\x00-\x08\x0b-\x1f]/g, ''), from = a && a.from != null ? Math.max(0, Math.min(t.length, a.from | 0)) : Math.max(0, t.length - 12000), text = t.slice(from, from + 100000);
      return { text, from, next: from + text.length, lines: text.split('\n'), running: !!(v && v.active) }; },
    'terminal.send': a => live('type', { text: String(typeof a === 'string' ? a : a && a.text != null ? a.text : '') }),
    'terminal.baud': async a => { const e = document.getElementById('vp2-baud'); if (!e) return { error: 'no Terminal here' }; const want = typeof a === 'number' ? a : a && a.baud; if (want) { const b = Math.round(num(want, 110, 8000000, 115200)); if (window.BaudCheck && window.BaudCheck.pick) window.BaudCheck.pick(e, b); else e.value = String(b); e.dispatchEvent(new Event('change', { bubbles: true })); } return { baud: +e.value || 115200 }; },
    // ── THE SCOPE: set it, and what it captured as samples ──
    'scope.set': a => live('scope_set', a && typeof a === 'object' ? { channels: a.channels, time_div: a.time_div, volts_div: a.volts_div, trigger: a.trigger, mode: a.mode } : {}),
    'scope.read': async a => { const S = window.spin2scope, c = S && S.capture; if (!c) return { error: 'the Scope has captured nothing: set it (Bench.scope.set) while the program runs' };
      const max = Math.round(num(a && a.points, 16, 4000, 1000)), pick = arr => { const n = arr.length, k = Math.max(1, Math.ceil(n / max)), out = []; for (let i = 0; i < n; i += k) { const y = arr[i]; out.push(y === y ? +(+y).toFixed(4) : null); } return out; };
      return { state: S.state, triggered: c.trig !== null, from: c.from, to: c.to, seconds: c.to - c.from, period: c.meas && c.meas.period || null, time_div: S.config.tdiv,
        channels: c.ch.map((x, i) => x ? { channel: i + 1, what: typeof x.pin === 'number' ? 'P' + x.pin : x.pin, min: pick(x.mn), max: pick(x.mx) } : null).filter(Boolean) }; },
    // ── THE BREADBOARD: its volts, and its knobs, buttons, switches ──
    'breadboard.read': () => live('breadboard'),
    'breadboard.set': a => live('part', a && typeof a === 'object' ? { id: a.id, pos: a.pos, pressed: a.pressed, on: a.on, light: a.light } : {}),
    // ── THE PROJECT'S FILES: the chosen folder, and nothing outside it ──
    'files.list': async a => { const F = folder(); if (F.error) return F; const L = await F.list(a && a.folder); return { folder: F.name, files: L || [] }; },
    'files.stat': async a => { const F = folder(); if (F.error) return F; const n = nameOf(a); if (n.error) return n; return (await F.stat(n)) || { error: n + ' is not in the folder' }; },
    'files.read': async a => { const F = folder(); if (F.error) return F; const n = nameOf(a); if (n.error) return n; const f = await F.read(n); if (!f) return { error: n + ' is not in the folder ' + F.name };
      if (f.bytes.length > 16 * 1024 * 1024) return { error: f.name + ' is ' + f.bytes.length + ' bytes: 16 MB at most' };
      if (a && a.bytes === true || !(TEXT.test(f.name) || (a && a.text === true))) return { name: f.name, bytes: f.bytes.slice(), at: f.at };
      let text; try { text = typeof Codec !== 'undefined' ? Codec.decode(f.bytes).text : new TextDecoder().decode(f.bytes); } catch (e) { text = new TextDecoder().decode(f.bytes); } return { name: f.name, text, at: f.at }; },
    'files.write': async (a, who) => { const F = folder(); if (F.error) return F; const n = nameOf(a); if (n.error) return n;
      const data = a.bytes instanceof Uint8Array ? a.bytes : a.bytes instanceof ArrayBuffer ? new Uint8Array(a.bytes) : typeof a.text === 'string' ? new TextEncoder().encode(a.text) : null; if (!data) return { error: 'give text (a string) or bytes (a Uint8Array)' };
      if (data.length > 16 * 1024 * 1024) return { error: 'that is ' + data.length + ' bytes: 16 MB at most' };
      const base = n.split(/[\\/]/).pop(), p = P(), tab = p && p.byName && p.byName(base);
      if (tab && p.docs.includes(tab)) return { error: base + ' is open in the editor: an add-on does not write over a file the person has open (its editor part changes an open file, as one edit they can undo)' };
      if (/\.spin2?$/i.test(base) && (await F.stat(n))) return { error: base + ' is a source file that is there already: an add-on does not write over source by itself (its editor part changes source, on the person\'s press); another name is fine' };
      try { const r = await F.write(n, data); say(who.name + ' wrote ' + r.name + ' (' + r.bytes.toLocaleString('en-US') + ' bytes) in ' + F.name, 'ok'); return { written: r.name, bytes: r.bytes, made: r.made }; } catch (e) { return { error: String(e && e.message || e) }; } },
    // ── THE EDITOR: where the person is, a file and line shown, notes beside lines. No text is changed here. ──
    'editor.where': async () => { const p = P(), ed = window.editor; if (!p || !ed) return { error: 'no editor here' }; return { file: p.active ? p.active.name : '', top: (p.top || p.active || {}).name || '', line: ed.sel.head.line + 1, ch: ed.sel.head.ch, files: p.docs.map(d => d.name), lines: ed.buf.lines.length }; },
    'editor.show': async a => { const x = A(), p = P(); const file = a && a.file ? String(a.file) : p && p.active ? p.active.name : ''; return x.t_show_file({ file, line: a && a.line ? a.line | 0 : undefined }); },
    'editor.note': async (a, who) => { noteHook(); const p = P(); if (!p || !a || typeof a !== 'object') return { error: 'give { file, line, text }' }; const d = a.file ? p.byName(String(a.file)) : p.active; if (!d) return { error: (a.file || 'that file') + ' is not open' };
      const line = (a.line | 0) - 1; if (line < 0 || line >= d.buf.lines.length) return { error: 'line ' + a.line + ' is not in ' + d.name + ' (1..' + d.buf.lines.length + ')' };
      const k = d.name.toLowerCase(); let M = notes.get(k); const text = String(a.text == null ? '' : a.text).replace(/\s+/g, ' ').trim().slice(0, 160);
      if (!text) { if (M) { const n = M.get(line); if (n && n.by === who.name) M.delete(line); if (!M.size) notes.delete(k); } redraw(); return { cleared: d.name + ' line ' + (line + 1) }; }
      if (!M) notes.set(k, M = new Map()); if (M.size >= 500 && !M.has(line)) return { error: '500 notes are in ' + d.name + ' already' };
      M.set(line, { text, kind: a.kind === 'ok' || a.kind === 'bad' ? a.kind : 'note', by: who.name }); redraw(); return { noted: d.name + ' line ' + (line + 1) }; },
    'editor.clear': async (a, who) => { let n = 0; const only = a && a.file ? String(a.file).toLowerCase() : null; for (const [k, M] of [...notes]) { if (only && k !== only) continue; for (const [l, x] of [...M]) if (x.by === who.name) { M.delete(l); n++; } if (!M.size) notes.delete(k); } redraw(); return { cleared: n }; },
    // ── THE PROFILER ──
    'profile.on': () => live('profile_on'), 'profile.off': () => live('profile_off'), 'profile.read': () => live('profile'),
    // ── RESULTS: what passed and what failed, for the person and their AI ──
    'results.report': async (a, who) => { if (!a || typeof a !== 'object' || typeof a.name !== 'string' || !a.name.trim()) return { error: 'give { name, pass: true | false, detail }' };
      const r = { from: who.name, addon: who.type, name: a.name.trim().slice(0, 120), pass: !!a.pass, detail: a.detail == null ? undefined : String(a.detail).slice(0, 600), at: Date.now() };
      const i = results.findIndex(x => x.from === r.from && x.name === r.name); if (i >= 0) results.splice(i, 1); results.push(r); if (results.length > 400) results.shift();
      const mine = results.filter(x => x.from === r.from), bad = mine.filter(x => !x.pass).length;
      say(who.name + ': ' + (r.pass ? 'passed' : 'FAILED') + ' - ' + r.name + (r.detail ? ' (' + r.detail.slice(0, 120) + ')' : '') + ' · ' + (mine.length - bad) + ' passed, ' + bad + ' failed', r.pass && !bad ? 'ok' : 'err'); return { passed: mine.length - bad, failed: bad }; },
    'results.list': async (a, who) => ({ results: results.filter(x => !(a && a.mine) || x.from === who.name).map(x => ({ ...x })) }),
    'results.clear': async (a, who) => { let n = 0; for (let i = results.length - 1; i >= 0; i--) if (results[i].from === who.name) { results.splice(i, 1); n++; } return { cleared: n }; },
    // ── (v257-pre12; RossH: "A build hook: let an add-on ask the Bench to rebuild the program on the host ... a per-project build command
    // setting that the Bench runs on the host, with its output shown in the Bench. Add-ons would get Bench.build(), a promise that
    // resolves with the exit code and output") THE PERSON'S OWN BUILD COMMAND, RUN BY THE HELPER. A page cannot run a program of the
    // computer; the helper can, and runs ONE command: the one the person gave it (bench link --build "..."). An add-on gives no command
    // and no arguments - it can only ask for that one to be run. src/ailink.js build, tools/bench-mcp.js ──
    'build.state': async () => { const L = window.spin2ailink; return L && L.buildState ? L.buildState() : { ready: false, why: 'this page has no AI Access' }; },
    'build.run': async (a, who) => { const L = window.spin2ailink, st = L && L.buildState ? L.buildState() : { ready: false, why: 'this page has no AI Access' };
      if (!st.ready) return { error: 'no build command is here: ' + st.why };
      say(who.name + ': building - ' + st.command, ''); const r = await L.build();
      if (r && !r.error) say(who.name + ': the build ' + (r.code === 0 ? 'is done' : 'FAILED (exit code ' + r.code + ')') + ' in ' + r.seconds + ' s - ' + st.command, r.code === 0 ? 'ok' : 'err');
      return r; },
    // ── TO ANOTHER ADD-ON ──
    'messages.send': async (a, who) => { if (!a || typeof a.to !== 'string') return { error: 'give { to: "an add-on\'s name", data }' }; let j; try { j = JSON.stringify(a.data === undefined ? null : a.data); } catch (e) { return { error: 'data must be plain data' }; }
      if (j.length > 200000) return { error: 'data is ' + j.length + ' characters: 200,000 at most' }; const n = who.deliver(a.to, { from: who.name, addon: who.type, data: JSON.parse(j) });
      return n ? { delivered: n } : { delivered: 0, note: 'no open window of an add-on called ' + a.to + ' (a message reaches an add-on whose window is open)' }; },
    // ── THE STATUS LINE ──
    'app.say': async (a, who) => { const t = String(typeof a === 'string' ? a : a && a.text != null ? a.text : '').replace(/\s+/g, ' ').trim().slice(0, 300); if (!t) return { error: 'nothing to say' }; say(who.name + ': ' + t, a && (a.kind === 'ok' || a.kind === 'err') ? a.kind : ''); return { said: true }; },
  };
  function folder() { const b = B(), F = b && b.folder; if (!F) return { error: 'no folder here' }; if (!F.ready) return { error: F.asleep ? 'the folder ' + F.name + ' is remembered but the browser wants the person\'s leave again: "Allow folder" in the Build panel' : 'no folder is chosen: Choose folder… in the Build panel (File menu) gives the add-on that folder, and nothing else' }; return F; }
  function nameOf(a) { const n = String(typeof a === 'string' ? a : a && a.name != null ? a.name : '').trim(); if (!n || n.length > 240 || /(^|[\\/])\.\.([\\/]|$)/.test(n) || /^[\\/]|^[A-Za-z]:/.test(n) || /[<>:"|?*\x00-\x1f]/.test(n)) return { error: JSON.stringify(n) + ' is not a file name in the chosen folder (a plain name, or sub/name; no .., no drive)' }; return n; }

  // ONE CALL. who: { name (the instance), type (the add-on), text (its code), deliver(to, msg) }.
  async function call(who, area, op, args) {
    area = String(area); op = String(op); const key = area + '.' + op, f = Object.prototype.hasOwnProperty.call(OPS, key) ? OPS[key] : null;
    if (!f) return { error: 'the app has no ' + key + ' for an add-on (it has: ' + Object.keys(OPS).join(', ') + ')' };
    const need = AREA_USE[area];
    if (need && !VAddons.usesIn(who.text).includes(need)) return { error: 'this add-on does not state that it uses "' + need + '": put  uses: [\'' + [...VAddons.usesIn(who.text), need].join('\', \'') + '\']  in it (the Add-ons window shows the person what an add-on uses)' };
    if (!A()) return { error: 'the app is not ready yet: ask again in a moment' };
    const ms = SLOW[key] || 20000; let timer;
    try { const r = await Promise.race([Promise.resolve().then(() => f(args, who)), new Promise(res => { timer = setTimeout(() => res({ error: key + ' did not answer in ' + ms / 1000 + ' s' }), ms); })]); return r === undefined ? null : r; }
    catch (e) { return { error: String(e && e.message || e) }; }
    finally { clearTimeout(timer); }
  }
  const saysOf = text => { const U = typeof VAddons !== 'undefined' && VAddons.usesIn ? VAddons.usesIn(text) : []; return U.filter(n => VAddons.USES[n]).map(n => ({ name: n, says: VAddons.USES[n] })); };
  return { call, saysOf, results: () => results.map(x => ({ ...x })), notes: () => [...notes].map(([file, M]) => ({ file, notes: [...M].map(([l, n]) => ({ line: l + 1, ...n })) })), OPS: Object.keys(OPS), AREA_USE };
})();
if (typeof window !== 'undefined') window.AddonUse = AddonUse;
