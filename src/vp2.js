// ─────────────────────────────────────────────────────────────────────────────
//  Virtual P2 view: runs the compiled program on the simulator (src/p2sim.js,
//  on a background thread) and shows the 64 pins, a logic trace of the pins
//  that change, the eight cogs, and any async-serial output.
// ─────────────────────────────────────────────────────────────────────────────
function setupVirtualP2({ ed, build, $, displays }) {
  const root = $('vp2'), pinCv = $('vp2-pins'), trCv = $('vp2-trace'), statusEl = $('vp2-status');
  const cogEl = $('vp2-cogs'), serialEl = $('vp2-serial'), runBtn = $('vp2-run');
  let serialView = null;
  let worker = null, st = null, events = [], busy = [], serialText = '', hover = -1, termOn = false;
  let termPasteFn = null;          // (lane 3, for lane 6's Terminal menu) the Terminal's own paste, given out as spin2vp2.termPaste
  const pst = new DebugDisplays.Pst();      // (v243) the Parallax Serial Terminal's cursor, for a P1's text
  let splitter = new DebugDisplays.LineSplitter(displays), shownKey = '', dbgPin = 62, other = {}, link = null;
  let windowSec = 0, lastSpan = 0, dacEvents = [];
  let srcCache = null, srcTraceKey = '';                                        // analog sources' waveforms for the trace's window, from the worker (p2.srcWave)
  // pins shown as three rows - OUT, the pin's voltage, IN (click a pin's name in the trace) - and their columns from
  // the worker (p2.pinRows)
  const expanded = new Set(); let rowsCache = null, rowsKey = '', traceRows = [];
  try { for (const p of JSON.parse(localStorage.getItem('spin2.pinRows') || '[]')) if (p >= 0 && p < 64) expanded.add(p); } catch {}
  let compReq = 0, compCache = null, compTraceKey = '';                        // composite DAC pins' waveform (chroma included) for the window, from the worker
  let hdmiReq = 0, hdmiSeq = 0, hdmiCache = null;          // HDMI pin bits for the trace window (asked of the worker when zoomed in)
  const CLOCK_VIEW = 100;                                  // (the automatic trace after a Clock step: this many clocks)
  const ROW_LOGIC = 14, ROW_VOLT = 40, ROWS_H = 2 + ROW_LOGIC + 2 + ROW_VOLT + 2 + ROW_LOGIC + 4;   // (a pin as OUT / pin / IN rows)
  const HDMI_BITS_SPAN = 60e-6;                          // (windows up to this long show every TMDS bit; longer ones a band)
  // ── source-level debugger ──
  const dbgEl = $('vp2-debug');
  let selCog = 0, paused = null, prevVals = {}, simTop = null, simText = null, simBuild = null;   // (simBuild, v227-pre23: the build that RUNS - the build panel's own last build is forgotten when another file becomes the top)
  const proj = () => window.spin2project;
  const bpList = () => !simTop ? [] : proj() ? proj().breakpoints(simBuild && (simBuild.lineMap || simBuild.map || {}).files) : [...ed.breakpoints].map(l => Spin2Editor.bpEntry(simTop, l, ed));
  // a raw binary image loaded with "Load binary…" ({ name, bytes }): the run is of it, not of the source in the tabs
  let raw = null;
  const current = () => raw ? true : !!simTop && build.sourceKey(simTop) === simText;          // (the run is of the code in the tabs now)
  ed.on('breakpoints', () => { if (worker && st) worker.postMessage({ type: 'breakpoints', list: bpList() }); });
  // (v263) THE WRITE-WATCH (src/writes.js): the page's list goes to the run's chip at its start and whenever it changes; the source underlines the watched names
  const wwFor = chip => (window.spin2writes ? window.spin2writes.forWorker(chip) : []);
  let wwVer = 0, wwMemo = { key: '', map: null };
  ed.writeNamesOf = () => { if (!window.spin2writes) return null; const f = proj() && proj().activeName ? proj().activeName() : simTop, key = f + '|' + wwVer + '|' + build.chip(); if (wwMemo.key !== key) wwMemo = { key, map: f ? window.spin2writes.names(f, build.chip()) : null }; return wwMemo.map; };
  const wwNames = () => { wwVer++; ed.requestDraw(); };
  if (window.spin2writes) window.spin2writes.on(() => { if (worker && st) worker.postMessage({ type: 'writes', list: wwFor(workerKind) }); wwNames(); if (paused) drawPanel(paused); });
  // A WATCH SET ON A NAME FINDS ITS ADDRESS AGAIN IN EACH RUN (the program may have been edited since): a little after the run's start and at every stop, each
  // named watch of the file in front is read where its name stands - the line it was set on if the name is still there, else the name's first place in the
  // file. Until then it watches the address it had. A watch on a Memory cell or a register is an address and stays one. (A watch whose file is not in front
  // is looked at when that file comes to the front and the run stops.)
  let firstStop = null;      // (v263-pre7) true: a run was begun stopped (Step) and its first stop is awaited; then that stop's clock; null: none
  let wwFinding = false;
  async function wwFind() {
    if (wwFinding || !window.spin2writes || !window.spin2values || !window.spin2values.placeAt || !worker || !st) return; wwFinding = true;
    try { const f = proj() && proj().activeName ? proj().activeName() : simTop, low = f && f.toLowerCase();
      for (const w of window.spin2writes.list()) { if (w.chip !== workerKind || w.space !== 'hub' || !w.name || w.line === null || !w.file || w.file.toLowerCase() !== low) continue;
        const nm = w.name.toLowerCase(), has = (l, c) => { const t = ed.buf.lines[l]; return !!t && t.slice(c, c + nm.length).toLowerCase() === nm && !/\w/.test(t[c + nm.length] || '') && !/\w/.test(t[c - 1] || ''); };
        let line = w.line, ch = w.ch; if (!has(line, ch)) { line = -1; for (let l = 0; l < ed.buf.lineCount && line < 0; l++) { const t = ed.buf.lines[l].toLowerCase(); for (let c = t.indexOf(nm); c >= 0; c = t.indexOf(nm, c + 1)) if (has(l, c)) { line = l; ch = c; break; } } }
        if (line < 0) continue;
        const p = await window.spin2values.placeAt(line, ch); if (!p) continue;
        if (p.addr !== w.addr || p.len !== w.len || p.unit !== w.unit || line !== w.line || ch !== w.ch) window.spin2writes.update(w.id, { addr: p.addr, len: p.len, unit: p.unit, line, ch }); } }
    catch (e) {} finally { wwFinding = false; }
  }
  // the two lists in the debugger's panel, under the line it stands at - the same for both chips
  function wwLists(d) {
    if (!window.spin2writes) return; for (const o of dbgEl.querySelectorAll('.ww-lists')) o.remove();
    const at = dbgEl.querySelector('.dbg-src'); if (!at || !d || !d.ww) return;
    const nm = new Map(); for (const w of window.spin2writes.list()) if (w.space === 'hub' && w.name && w.chip === (d.chip || 'p2')) nm.set(w.addr & ~3, w.name);
    const L = ed.valueMarks && ed.valueMarks.lines; if (L) for (const [ln, ks] of L) for (const k of ks) if (k.hub && k.hub.addr >= 0 && !nm.has(k.hub.addr & ~3)) { const t = (ed.buf.lines[ln] || '').slice(k.s, k.e); if (/^[A-Za-z_]\w*$/.test(t)) nm.set(k.hub.addr & ~3, t); }
    const top = d.chip === 'p1' ? (d.cog.spin ? d.cog.spin.dcurr & 0xFFFC : null) : (d.cog.spin && d.cog.regs ? (d.cog.regs[0x1F8] & 0xFFFFC) >>> 0 : null);
    const h = window.spin2writes.panel(d, { names: a => nm.get(a), top, files: !!(d.files && d.files.length > 1) });
    // (Watched writes under the line - it is there only once a watch has counted; Hub recently written at the panel's END, by "Recently changed": at the top it
    // pushed the cog's pointers, locals and variables down at every stop - lane 3's checks of the panel's rows failed on it)
    if (h[0]) { const box = document.createElement('div'); box.className = 'ww-lists'; box.innerHTML = h[0]; at.after(box); }
    if (h[1]) { const box = document.createElement('div'); box.className = 'ww-lists'; box.innerHTML = h[1]; (at.parentElement || dbgEl).appendChild(box); }
  }
  // ── the breadboard (src/breadboard.js): parts on the pins, from the program's { breadboard … } block ──
  const topText = () => proj() && proj().top ? proj().top.buf.text : ed.text;
  function editTop(text) {                  // (only what changed, through the editor: it can be undone)
    const P = proj(); if (P && P.top && P.active !== P.top) P.activate(P.top);
    const old = ed.text; if (old === text) return;
    let a = 0; while (a < old.length && a < text.length && old[a] === text[a]) a++;
    let b = 0; while (b < old.length - a && b < text.length - a && old[old.length - 1 - b] === text[text.length - 1 - b]) b++;
    const pos = k => { const before = old.slice(0, k), line = before.split('\n').length - 1; return { line, ch: k - (before.lastIndexOf('\n') + 1) }; };
    ed.setSelection(pos(a), pos(old.length - b));
    const mid = text.slice(a, text.length - b);
    if (mid) ed.insertText(mid, null); else ed.deleteRange(pos(a), pos(old.length - b));
  }
  const bb = Breadboard.create({
    post: m => { if (!worker || !st) return; if (workerKind === 'p1' && m.type === 'circuit') { p1Block = m.text || ''; m = { type: 'circuit', parts: p1Parts(m.text) || [] }; } worker.postMessage(m); },
    topText, setTopText: editTop,
    openExample(ex) {
      const P = proj();
      if (P) P.openFile({ name: ex.file }, new TextEncoder().encode(ex.text), { asTop: true, reload: true }); else ed.setText(ex.text);      // (a tab of that name with edits: the example again, as one undo step)
      bb.refresh(); simulate({ keepRaw: true });
    },
    focusBlock() {
      const P = proj(); if (P && P.top && P.active !== P.top) P.activate(P.top);
      const S = Breadboard.sim(), b = S && S.findBreadboard(ed.text);
      if (!b) { build.setStatus('No { breadboard … } block in this program yet: “Add part” starts one', 'ok'); return; }
      const before = ed.text.slice(0, b.index), line = before.split('\n').length - 1, n = ed.text.slice(b.index, b.index + b.length).split('\n').length - 1;
      ed.setSelection({ line, ch: 0 }, { line: line + n, ch: ed.buf.lines[line + n].length }); ed.focus && ed.focus();
    },
  });
  let bbTimer = 0;
  ed.on('change', () => { clearTimeout(bbTimer); bbTimer = setTimeout(() => bb.edited(!!(worker && st && !halted)), 250); });
  if (proj()) proj().on('top', () => bb.refresh());
  $('vp2-breadboard').addEventListener('click', () => bb.open());
  window.spin2breadboard = bb;
  // ── the Scope window (src/scope.js): triggered captures made by the worker ──
  const scope = Scope.create({ send: m => { if (worker) worker.postMessage(m); }, active: () => [...ACTIVE].sort((a, b) => a - b),
    nodes: () => st && st.circ ? Object.keys(st.circ.nodes).filter(n => !/^P\d+$/.test(n)) : [],
    topText, setTopText: editTop,
    focusBlock() {
      const P = proj(); if (P && P.top && P.active !== P.top) P.activate(P.top);
      const b = Scope.findBlock(ed.text); if (!b) return;
      const before = ed.text.slice(0, b.index), line = before.split('\n').length - 1, n = ed.text.slice(b.index, b.index + b.length).split('\n').length - 1;
      ed.setSelection({ line, ch: 0 }, { line: line + n, ch: ed.buf.lines[line + n].length }); ed.focus && ed.focus();
    } });
  // the program's { scope } block (v185) sets the Scope: when the program is run (the window opens with it) and
  // when the block is edited; what is wrong in it is said
  let scShownFor = null;
  function scopeFromSource(src, show) {
    const r = scope.fromSource(src); if (!r) return;
    // (v224-pre6; Kaio, 27 Nov: "On each start of the Virtual P2 the Scope opens.") The block opens the Scope the first
    // time the program is run with it; closed by the person, it stays closed on the next runs - until the block changes
    // (v243: the block's window line is not part of that - the Scope itself writes its size and place there)
    if (show) { const b = Scope.findBlock(src === undefined ? ed.text : src), key = b ? b.text.replace(/^[ \t]*win(dow)?\b.*$/im, '') : ''; if (!scope.open_ && scShownFor !== key) scope.open(); scShownFor = key; }
    // the block's place for the window (docked / floating / detached): at a run; while editing too, but a browser window
    // of its own is only opened at a run (the browser wants a click behind a new window)
    // (a moment later: a window that has just opened is first put where the dock keeps its kind)
    if (r.win && r.win.place && (show || r.win.place !== 'detached')) { const want = r.win.place; setTimeout(() => { if (scope.open_ && scope.placed !== want) scope.place(want); }, 0); }
    if (r.errors.length) build.setStatus('{ scope } block: ' + r.errors.join('; '), 'err');
  }
  let scTimer = 0;
  ed.on('change', () => { clearTimeout(scTimer); scTimer = setTimeout(() => { const P = proj(); if (!P || !P.top || P.active === P.top) scopeFromSource(undefined, false); }, 300); });
  $('vp2-scope').addEventListener('click', () => scope.open());
  window.spin2scope = scope;
  // ── the Smart pin window (src/pinstate.js): a pin's registers by their Verilog names, replayed by the worker ──
  const pinWin = PinState.create({ send: m => { if (worker) worker.postMessage(m); } });
  $('vp2-pinstate').addEventListener('click', () => pinWin.openAnother(st && st.smart));   // (another window each click)
  window.spin2pinstate = pinWin;
  // ── the Streamer window (src/xfrwin.js): a cog's streamer register by register (cog_xfr.sv), replayed by the worker ──
  const xfrWin = XfrWin.create({ send: m => { if (worker) worker.postMessage(m); } });
  $('vp2-streamer').addEventListener('click', () => xfrWin.openAnother(st && st.cogs));
  window.spin2xfr = xfrWin;
  // ── the Colour converter window (src/cscwin.js): a cog's colour-space converter (cog_csc.sv), replayed by the worker ──
  const cscWin = CscWin.create({ send: m => { if (worker) worker.postMessage(m); } });
  $('vp2-csc').addEventListener('click', () => cscWin.openAnother(st && st.cogs));
  window.spin2csc = cscWin;
  // ── the system windows (src/syswin.js): FIFO, events and interrupts, CORDIC, hub, executor - the simulator's state as a picture ──
  // (v259) a window the REAL side opened (data-side="real": the real P1's Pin map and Memory, src/p1debug-ui.js) is the board's while its debugger is on:
  // the Virtual chip's views are not taken there, a value typed into the Memory window goes to the board, and a change of its cog or address is read at once
  const realSide = k => { const e = document.getElementById('sy-' + k), d = window.spin2p1dbg; return !!e && e.dataset.side === 'real' && !!(d && d.active); };
  const sysWin = SysWin.create({ send: m => { if (m.type === 'memPoke' && realSide('p1mem')) { window.spin2p1dbg.memPoke(m); return; } if (m.type === 'sysState' && realSide('p1mem')) setTimeout(() => { if (window.spin2p1dbg && window.spin2p1dbg.memFeed) window.spin2p1dbg.memFeed(); }, 0); if (worker) worker.postMessage(m); } });
  for (const k of sysWin.kinds) $('vp2-' + k).addEventListener('click', () => sysWin.open(k));
  window.spin2sys = sysWin;
  // ── add-ons (v239-pre5; src/addonwin.js): the person's library, the program's { addon } blocks, a window an add-on ──
  const addonWin = AddonWin.create({ send: m => { if (worker) worker.postMessage(m); }, rewatch: () => sysWin.rewatch(), topText: () => topText(), editTop: t => editTop(t), status: (t, k) => { try { build.setStatus(t, k); } catch {} },
    isLive: () => !!worker && !!st, newWorker: () => newWorker('p2') });
  window.spin2addons = addonWin;
  { let aoT = 0; ed.on('change', () => { clearTimeout(aoT); aoT = setTimeout(() => addonWin.textChanged(), 500); }); }
  { const b = $('vp2-addons'); if (b) b.addEventListener('click', () => addonWin.openList()); }
  // the line (0-based) of the PUB / PRI that declares the method line `line` of `file` is in; -1: none. Comments in { } are passed over
  // (a "PUB" at a line's start inside one declares nothing). One reading of a file's text is kept until the text changes.
  const declOf = new Map();
  function declLine(file, line) {
    if (!file || line == null || line < 0) return -1;
    let text = ''; try { text = build.fileText(file) || ''; } catch {}
    let e = declOf.get(file);
    if (!e || e.text !== text) { const L = text.split(/\r?\n/), at = new Int32Array(L.length); let depth = 0, cur = -1;
      for (let i = 0; i < L.length; i++) { const t = L[i]; if (!depth && /^(?:PUB|PRI)\b/i.test(t)) cur = i; else if (!depth && /^(?:CON|VAR|OBJ|DAT)\b/i.test(t)) cur = -1; at[i] = cur;
        for (let j = 0, q = false; j < t.length; j++) { const ch = t[j]; if (depth) { if (ch === '{') depth++; else if (ch === '}') depth--; } else if (q) { if (ch === '"') q = false; } else if (ch === '"') q = true; else if (ch === "'") break; else if (ch === '{') depth++; } }
      declOf.set(file, e = { text, at }); if (declOf.size > 64) declOf.delete(declOf.keys().next().value); }
    return line < e.at.length ? e.at[line] : -1;
  }
  // (v259-pre4) SOLVE (src/solve.js in the chip's thread, src/solveview.js, src/editor.js solveView): the line the cog stands in as far as its
  // expressions are worked out, laid out for the editor; null: nothing of it to show
  // (v259-pre8) the real P1's debugger is the one being worked: the keys, the marked line and the call path are its (src/p1debug-ui.js); toMe: this chip's again
  // (v262-pre1, lane 3: THE DEBUG KEYS FOLLOW THE DEBUGGER IN FRONT - window.spinPanel.front(), src/debugview.js) toMe: this chip is worked, so its panel is the one in
  // front; frontSay: a run has begun or ended, so the mark on the tab is set again (asked at every report, said only when "alive" turns)
  const away = () => !!(window.spin2p1dbg && window.spin2p1dbg.front), toMe = () => { if (window.spinPanel && window.spinPanel.toFront) window.spinPanel.toFront('virtual'); };
  // (when this run ends and a real P1's session is alive, the keys are the board's again - as since v259-pre8; choosing this chip's tab gives them back)
  let liveSaid = false; const frontSay = () => { const a = !!(st && !st.halted); if (a === liveSaid) return; liveSaid = a; const Q = window.spinPanel; if (!Q || !Q.frontChanged) return; if (!a && window.spin2p1dbg && window.spin2p1dbg.active) Q.toFront('real'); else Q.frontChanged(); };
  // THE WORDS FOR A KEY THAT CANNOT ACT HERE NOW (spinPanel.keyWords): '' when it will act - with no run a step starts one, stopped at its first line
  const keyWords = what => { if (!worker || !st || st.halted || what === 'run') return ''; return st.running ? 'The Virtual ' + (st.chip === 'p1' ? 'P1' : 'P2') + ' is running: Pause it first - F5' : ''; };
  let solveNow = null, callPick = null;      // (callPick: v259-pre8 - the caller looked at from the call path: { cog, db })
  // a cog with no calls to show (PASM): where it is, by the label over its line
  function pasmNote(d, loc) {
    if (!d.cog.on && d.chip === 'p1') return 'stopped'; if (!loc) return 'PASM with no source line';
    let L = []; try { L = (build.fileText(loc.file) || '').split(/\r?\n/); } catch (e) {}
    for (let i = loc.line - 1; i >= 0; i--) { const m = /^(?:DAT\s+)?([A-Za-z_]\w*)/i.exec(L[i] || ''); if (/^\s*(?:PUB|PRI)\b/i.test(L[i] || '')) return `${loc.file} : ${loc.line}`; if (/^\s*DAT\s*(?:'.*)?$/i.test(L[i] || '')) break; if (m && !/^(?:org|orgh|orgf|fit|res|long|word|byte|dat|end)$/i.test(m[1])) return `PASM · ${m[1]} · ${loc.file} : ${loc.line}`; }
    return `PASM · ${loc.file} : ${loc.line}`;
  }
  function solveOf(d, loc) {
    const s = d.chip === 'p1' ? d.cog.spin && d.cog.spin.solve : d.cog.solve; if (!s || !loc || !simTop) return null;
    let text = ''; try { text = build.fileText(loc.file) || ''; } catch {} if (!text) return null;
    const p = SolveView.plan(text.split(/\r?\n/), loc.line - 1, s, d.chip === 'p1' ? 'p1' : 'p2'); if (!p) return null;
    loc.line = p.line + 1; return { ...p, file: loc.file };
  }
  ed.solveView = () => { if (!solveNow || !paused || ed.debugLine !== solveNow.line) return null; const here = (proj() && proj().activeName()) || simTop; return String(here).toLowerCase() === String(solveNow.file).toLowerCase() ? solveNow : null; };
  // the panel (window.spinPanel's pieces, src/debugview.js). (v260-pre29) A CALLER PRESSED ON THE CALL PATH: its line, its pointers, its locals and its object's
  // VAR, read out of the hub as it stands - as the real P1's panel has shown them since v259-pre8; only the stack's top stays the cog's.
  // (v260-pre33) THE MARKS OF WHAT CHANGED LAST AS LONG AS THE STOP: the panel is drawn again for a value written, a caller looked at and left, a tick of "Into" -
  // each drawing took the one before for "the last stop", so the yellow went out at the first of them. `since`: the values before this stop of this cog.
  // AND ITS VALUES ARE SET AS THE REAL P1'S ARE (his rule: the three accept the same things in the same way): a click on a value that has a place in hub memory.
  let panelSeq = 0, since = null, sinceKey = '', panelEdit = false, pokeSeen = null;
  // a byte, word or long written into the chip's hub memory (the Values mode's writing, the panel's, an add-on's): false when nothing runs
  const pokeHub = async (addr, size, v) => { if (!(worker && st && current())) return false; const bytes = []; for (let k = 0; k < size; k++) bytes.push(v >>> (8 * k) & 255); worker.postMessage({ type: 'poke', addr, bytes, cog: paused ? paused.cog.id : undefined }); return true; };
  function drawPanel(d) {
    if (panelEdit) return Promise.resolve();      // (a value is being typed into it: drawn when that ends)
    const seq = ++panelSeq, onSelect = cog => { toMe(); if (worker) worker.postMessage({ type: 'inspect', cog }); }, source = n => build.fileText(n);
    const key = d.cog.id + '|' + d.clock + '|' + d.chip; if (key !== sinceKey) { sinceKey = key; since = prevVals; }
    const render0 = d => d.chip === 'p1' ? P1DebugView.render(dbgEl, d, { prev: since, map: simBuild && simBuild.map, source, interp: intoBox.interp.checked, onSelect })
      : DebugView.render(dbgEl, d, { source, lineMap: simBuild && simBuild.lineMap, prev: since, interp: intoBox.interp.checked, onSelect });
    const render = d => { const r = render0(d); wwLists(d); return r; };      // (v263: the watched writes and the hub's last writes, under the line)
    const pick = callPick && callPick.cog === d.cog.id ? callPick : null;
    if (!pick) { prevVals = render(d); return Promise.resolve(); }
    return peekLive().then(snap => { if (!snap || !snap.hub || seq !== panelSeq || paused !== d) return;
      const H = snap.hub, M = d.chip === 'p1' ? 0xFFFF : 0xFFFFF, c = pick.call, cut = (a, n) => H.slice(a & M, (a & M) + n), loc = { file: c.file, line: c.line };
      const up = d.chip === 'p1' ? { loc, pbase: c.pb, vbase: c.vb, dbase: c.db, pc: c.pc, mline: c.mline, stack: cut(c.db, 256), vars: cut(c.vb, 1024) } : { loc, pbase: c.pb, dbase: c.db, vbase: c.vb, pc: c.pc, frame: cut(c.db, 2048), vars: cut(c.vb, Math.max(1024, d.cog.vars.length)) };
      render(d.chip === 'p1' ? { ...d, cog: { ...d.cog, spin: { ...d.cog.spin, up } } } : { ...d, cog: { ...d.cog, up } }); });
  }
  // (v261, his word Q1: a value of the panel opens on a DOUBLE click, one click flips it hex / decimal, a right click is its menu - the gestures are the panel's own, the same
  // on the three chips: window.spinPanel.valueWire, src/debugview.js. It opened on the press.)
  window.spinPanel.valueWire(dbgEl, { open: key => { if (!paused || !worker || (st && st.running)) { build.setStatus('A value is changed while the program is paused.', 'err'); return; } panelOpen(key); }, write: (key, v, name) => panelSet(key, v, name), say: t => build.setStatus(t, 'err') });
  // (a press on a value while another is open: that one is left, the panel drawn, and this one opened in the new drawing)
  // (the worker answers a write with the stop again, the value in it: the panel is drawn from that)
  const panelSet = async (key, v, name) => { const Q = window.spinPanel; const [, a, n] = key.split(':').map(Number), got = new Promise(res => { pokeSeen = res; setTimeout(res, 800); });
    // (v261, Chip 24 Dec: "Yes, do the 3rd") 'p:cog:register' - a cog's own register, as the real P1's panel writes one: the simulator takes it while the chip stands (pokeReg)
    if (key[0] === 'p') { if (!(worker && st && current()) || st.running) { build.setStatus(name + ' was not written: a cog\'s register is written while the program is paused.', 'err'); return; } worker.postMessage({ type: 'pokeReg', cog: a, reg: n, value: v | 0 }); await got; build.setStatus(`${name} set to ${v | 0} (${Q.hex(v >>> 0, 8)}) in cog ${a}.`, 'ok'); return; }
        if (!(await pokeHub(a, n, v))) { build.setStatus(name + ' was not written: nothing is running.', 'err'); return; }
        await got; const u = (v & (n === 1 ? 0xFF : n === 2 ? 0xFFFF : 0xFFFFFFFF)) >>> 0; build.setStatus(`${name} set to ${n === 4 ? v | 0 : u} (${Q.hex(u, n * 2)}).`, 'ok'); };
  let panelDrawn = null; const panelOpen = async key => { if (panelEdit) { const f = dbgEl.querySelector('input.p1d-set'); if (f) f.blur(); if (panelEdit) return; } await panelDrawn;
    const td = [...dbgEl.querySelectorAll('td.val[data-set]')].find(x => x.dataset.set === key); if (!td || panelEdit || !paused) return;
    const Q = window.spinPanel; panelEdit = true;
    Q.edit(dbgEl, td, { num: Q.num, say: t => build.setStatus(t, 'err'),
      // (the worker answers a write with the stop again, the value in it: the panel is drawn from that, never from what it had - no old number comes back)
      set: (key, v, name) => panelSet(key, v, name),
      done: () => { panelEdit = false; pokeSeen = null; return panelDrawn = paused ? drawPanel(paused) : null; } }); };
  // (v260-pre33) THE RUN ROW'S BUTTON KEEPS ITS PLACE AND ITS WIDTH: Run, or Pause - and, paused, Pause dimmed: going on is Continue's, the first of the steps
  // under it (the audit's 27: Continue stood in both rows). pre29 took the button away while paused, and Speed, Trace and the row's label jumped by its width at
  // every stop (his rule of 9 Dec: controls do not move). Dimmed it takes no click of a person's; Continue, F5 and the tools still work through it.
  // (v261, lane 3 - the robot's finding, comfort G: A PART IS WRITTEN ONLY WHEN WHAT IT SAYS HAS CHANGED) while a program ran, the run's buttons, the panel's class and the
  // serial pane's "hidden" were written again at every frame - some 2,000 writes in five seconds with nothing a person reads changing. Each is compared first now.
  function runLook() { const S = window.spin2still, idle = !!paused && !!st && !st.running; S.text(runBtn, (st && st.running) || idle ? 'Pause' : 'Run'); S.tog(runBtn, 'na', idle); S.attr(runBtn, 'aria-disabled', String(idle)); if (runBtn.tabIndex !== (idle ? -1 : 0)) runBtn.tabIndex = idle ? -1 : 0; }
  function showDebug(d) {
    const stay = !!d.poke && !!paused && paused.cog.id === d.cog.id;      // (v260-pre22: the same stop, sent again because a value was written - the editor stays where it is, on the caller picked or the line typed on; it went back to the stopped line at each write)
    if (firstStop === true) firstStop = d.why === 'step' ? d.clock : null;      // (v263-pre7: the stop a run begun by Step starts at)
    delete d.poke; paused = d; selCog = d.cog.id; stepping = false; if (!stay) { callPick = null; panelEdit = false; }
    dbgEl.hidden = false; dbgEl.classList.remove('busy');
    drawPanel(d); if (stay && pokeSeen) pokeSeen(); wwFind();
    const loc = d.cog.loc;
    solveNow = solveOf(d, loc);      // (v259-pre4: the working line over this one; a REPEAT's TO or a CASE's arm is shown on its own line)
    // (v255-pre5) the cog's calls go with the line, where the debugger knows them (a Spin cog of the Virtual P1): a return through several levels is shown level by level (src/project.js setDebugLine)
    // (v255-pre6) and a Spin2 cog of the Virtual P2: its frames are read out of the hub at the stop (src/p2sim-worker.js spinCalls); the line a
    // frame's method is declared on is the PUB / PRI line over the frame's line in that file's text (declLine - Spin2 has no method in a method)
    const calls = d.chip === 'p1' ? (d.cog.spin && Array.isArray(d.cog.spin.calls) ? d.cog.spin.calls.map(f => ({ file: f.file, line: (f.line || 0) - 1, mline: (f.mline || 0) - 1, id: d.cog.id + '|' + f.id, as: f.as, inst: f.inst, way: f.way })) : null)
      : Array.isArray(d.cog.calls) ? d.cog.calls.map(f => ({ file: f.file, line: (f.line || 0) - 1, mline: declLine(f.file, (f.line || 0) - 1), id: d.cog.id + '|' + f.id, as: f.as, inst: f.inst, way: f.way })) : null;
    // (v259-pre8) the strip over the code: who called whom (src/callpath.js)
    { const raw = d.chip === 'p1' ? d.cog.spin && d.cog.spin.calls : d.cog.calls, ok = calls && calls.length && calls.every(c => c.file);
      if (window.spin2calls && simTop && !away() && !stay) spin2calls.stop({ from: 'virtual', cog: d.cog.id, calls: ok ? calls : null, note: ok ? '' : pasmNote(d, loc),
        // (v259-pre15) for the app map (src/appmap.js): where every cog is, and a cog's number pressed
        cogs: (d.cogs || []).map((c, i) => c.on && c.loc ? { cog: i, file: c.loc.file, line: c.loc.line - 1, way: c.way, pasm: d.chip === 'p1' ? !!c.loc.pasm : c.loc.kind !== 'spin' } : null).filter(Boolean), toCog: cog => { toMe(); if (worker && cog !== d.cog.id) worker.postMessage({ type: 'inspect', cog }); },
        select: i => { const c = calls[i], own = i === 0; callPick = own ? null : { cog: d.cog.id, db: raw[i].db, call: raw[i] }; if (paused && paused.cog.id === d.cog.id) drawPanel(paused);      /* (paused: the same stop, sent again after a value was written) */ if (proj()) proj().showCall(own && loc ? loc.file : c.file, own && loc ? loc.line - 1 : c.line, own); if (window.spin2values && spin2values.on) spin2values.refresh(); } }); }
    if (away() || stay) { /* (the real P1's line stays; a write moves nothing) */ }
    else if (proj()) proj().setDebugLine(loc && simTop ? loc.file : null, loc ? loc.line - 1 : null, calls);
    else ed.setDebugLine(loc && simTop && loc.file.toLowerCase() === simTop.toLowerCase() ? loc.line - 1 : null);
    // (v259-pre13) what the line has changed on the way (y++): read from the chip as it stands, said behind the working line
    if (solveNow && solveNow.fx.length && worker) { const P = solveNow, id = ++peekId; P.wait = new Promise(res => { peeks.set(id, snap => { SolveView.said(P, f => { const p1 = snap.chip === 'p1', at = SolveView.place(f.name); if (at) return at.a + at.n <= snap.hub.length ? SolveView.hubValue(snap.hub, at.a, at.n) : null; return SolveView.valueOf(lookupIn(snap, P.line, p1 ? f.word : f.name, p1 ? { e: 0, kind: '', rest: f.rest } : undefined, P.file, d.cog.id)); }).then(() => { if (solveNow === P) ed.requestDraw(); res(); }); }); worker.postMessage({ type: 'peek', id }); setTimeout(() => { peeks.delete(id); res(); }, 600); }); }
    runLook();
    // (v260-pre29) THE PLACE IS SAID ONCE, IN THE BADGE (runState): the title keeps the program's name - or says why a breakpoint's condition could not be worked out (v228-pre4)
    const bad = d.why === 'breakpoint' && d.bp && d.bp.err;
    if (!stay) build.setStatus('⏸ ' + (bad ? BpCond.stopText(d.bp).replace(/^[\s—·,:-]+/, '') : simTop || 'the loaded program'), bad ? 'err' : 'busy');
  }
  // (v228-pre4) A BREAKPOINT'S CONDITION (src/bpcond.js), asked by the worker when a cog comes to the line: each name is read
  // out of the snapshot it sent, as a hover over that name at that line would read it for that cog - so what stops the
  // chip is what the Values boxes show. The answer: ok (true: it counts as a pass), or err (a name that cannot be read).
  function bpAsk(m) {
    const w = worker, line = (m.line | 0) - 1, file = m.file || simTop;
    const get = (name, ix) => { let r = null; try { r = lookupIn(m.snap, line, name, m.snap.chip === 'p1' ? { e: 0, kind: '', rest: ix == null ? '' : '[' + ix + ']' } : undefined, file, m.cog); } catch (err) { r = null; }
      return BpCond.valueOf(r, m.snap.chip === 'p1' && r && /\[\d+\] = /.test(r.title || '') ? null : ix, name); };
    const answer = a => { if (worker === w) w.postMessage({ type: 'bpAnswer', id: m.id, ...a }); };
    BpCond.test(m.when, get).then(ok => answer({ ok }), err => answer({ err: String((err && err.message) || err) }));
  }
  // hovering a name in the editor shows its value, while stopped or running: the worker sends a snapshot of
  // the whole chip (answered between frames when running), and DebugView reads the name's value out of it
  let peekId = 0;
  const peeks = new Map();
  // (v227) one name's value read out of a snapshot - the hover's answer, and the Values mode's (src/values.js) for every name on screen
  function lookupIn(snap, line, word, at, here, selOver) {
    if (!snap) return null;
    here = here || (proj() && proj().activeName()) || simTop; snap.callPick = callPick && !snap.running ? callPick : null;
    // (v227) a local label (.name / :name): the chips' own lookups do not know them - src/values.js does; it is asked too for
    // an ordinary DAT name they have nothing for (a RES named by an instruction, in the HDMI spiral)
    const local = () => ((/^[.:][A-Za-z_]/.test(word || '') || (at && at.instr && /^(?:dat(?:Decl|Ref)_|label$|labelRef$)/.test(at.kind || ''))) && window.spin2values && window.spin2values.local ? window.spin2values.local(snap, line, word, here) : null);   // (and a DAT name in an instruction that the chip's lookup has nothing for)
    if (snap.chip === 'p1') { const r = P1DebugView.hover(snap, simBuild && simBuild.map, here, line + 1, word, n => build.fileText(n), selOver !== undefined ? selOver : paused ? paused.cog.id : -1, at && at.e !== undefined && !/Decl_/.test(at.kind || '') ? (at.rest !== undefined ? at.rest : (ed.buf.lines[line] || '').slice(at.e)) : ''); const r1 = r && / = /.test(r.title || '') ? r : (local() || r); return r1 && { ...r1, live: snap.running }; }
    const ctx = { source: n => build.fileText(n), lineMap: simBuild && simBuild.lineMap };
    snap.sel = selOver !== undefined ? selOver : paused ? paused.cog.id : -1;
    // (v228-pre10) a hover over a structure's member - the b or the x of sg.b.x: the chain up to it, looked up as one word
    if (at && at.kind === 'structMember' && at.s !== undefined && DebugView.chainOf) { const co = DebugView.chainOf(ed.buf.lines[line] || '', at.s, at.e); if (co) { word = co.chain; at = { ...at, ch: undefined, kind: undefined }; } }
    const r0 = DebugView.liveLookup(snap, ctx, here, line + 1, at ? at.ch : undefined, word, at && at.kind, at && at.instr), r = r0 && / = /.test(r0.title || '') ? r0 : (local() || r0); return r && { ...r, live: snap.running };   // (a name it knows but has no value for - a RES in the HDMI spiral: values.js reads it by its line)
  }
  // (v227-pre29) A NAME THAT EACH COG HAS ITS OWN OF - a method's local, a register, a DAT name in an instruction (a cog's
  // register) - asked of every running cog in turn: [{ cog, r }] for those that have it; null = the name is not of that kind
  // (VAR, a DAT name in Spin: one value, in hub). Each cog is asked on the snapshot with the OTHER cogs off, so the chip's
  // own lookup can only answer for that one; an answer that came from hub after all (no cog register) is not the cog's.
  function inMethod(one, c, id, line, here) {
    let h = line; while (h >= 0 && !/^\s*(?:PUB|PRI)\b/i.test(ed.buf.lines[h] || '')) { if (/^\s*(?:CON|VAR|OBJ|DAT)\b/i.test(ed.buf.lines[h] || '')) return false; h--; } if (h < 0) return false;
    let name = 'result';
    if (one.chip !== 'p1') { const head = (ed.buf.lines[h] || '').replace(/'.*$/, '').replace(/\{[^}]*\}/g, ''), m = /\(([^)]*)\)\s*(?::([^|]*))?(?:\|(.*))?$/.exec(head), ids = m ? [m[1], m[2], m[3]].join(',').split(',').map(x => (/([A-Za-z_]\w*)\s*(?:\[[^\]]*\])?\s*$/.exec(x.trim().replace(/^(?:byte|word|long|\^\w+)\s+/i, '')) || [])[1]).filter(Boolean) : [];
      if (!ids.length) { const L = c.loc, a = L && ed.lex[L.line - 1], b = ed.lex[line]; return !!(L && L.kind === 'spin' && a && b && a.block === b.block && a.methodIndex === b.methodIndex && String(L.file || '').toLowerCase() === String(here || '').toLowerCase()); }
      name = ids[0]; }
    let r = null; try { r = lookupIn(one, h + 1 < ed.buf.lineCount ? Math.max(h + 1, line) : line, name, { kind: 'localVar', e: 0, rest: '' }, here, id); } catch (err) { r = null; }
    if (!r || !/ = /.test(r.title || '')) return false;
    return one.chip === 'p1' ? new RegExp('^cog ' + id + '\\b').test(String(r.note || '')) : true;
  }
  function perCog(snap, line, word, at, here) {
    const kind = (at && at.kind) || '', U = String(word).toUpperCase();
    const per = /^local/.test(kind) || (kind === 'register' && !/^(?:INA|INB|CNT)$/.test(U)) || (at && at.instr && /^(?:dat(?:Decl|Ref)_|label$|labelRef$)/.test(kind));
    if (!per) return null;
    const out = [];
    snap.cogs.forEach((c, j) => {
      if (!c || !c.on) return; const id = c.id !== undefined ? c.id : j;
      const one = { ...snap, cogs: snap.cogs.map((x, k) => (k === j ? x : { ...x, on: false })) };
      let r = null; try { r = lookupIn(one, line, word, at, here, id); } catch (err) { r = null; }
      if (!r || !/ = /.test(r.title || '')) return;
      const d = (r.detail || []).join('\n'), note = String(r.note || '');
      let own;
      if (snap.chip === 'p1') own = kind === 'register' ? new RegExp('^cog ' + id + ' \\(', 'm').test(d) : /^local/.test(kind) ? new RegExp('^cog ' + id + '\\b').test(note) : new RegExp('^cog ' + id + ' register', 'm').test(d);
      else own = /^local/.test(kind) || kind === 'register' ? true : /cog register/.test(d) || /as cog \d holds it/.test(note);
      // (v232-pre9) A COG'S OWN REGISTER OVER A LINE OF SPIN IS THAT OF THE SPIN COGS THAT ARE IN THAT METHOD (the random walk, tests/fuzz/virtual-fuzz.js:
      // "dira := 1 << (8 + k)" in a method one cog runs wore every Spin cog's DIRA - main's $00000001 among them - and so did "dira := 1" in main).
      // A cog is in the method when a local of the method reads as that cog's own (the same test the locals' boxes pass): a P1 method always has
      // RESULT; a Spin2 method its first parameter, result or local - one with none: the cog whose place is in it now.
      if (own && kind === 'register' && at && at.instr === false) { const sp = snap.chip === 'p1' ? !!c.spin : !!(c.loc && c.loc.kind === 'spin'); if (!sp || !inMethod(one, c, id, line, here)) return; }
      if (own) out.push({ cog: id, r, spin: snap.chip === 'p1' ? !!c.spin : !!(c.loc && c.loc.kind === 'spin') });
    });
    return out;
  }
  ed.debugValue = (line, word, at) => {
    if (!worker || !st || !current()) return null;
    const here = (proj() && proj().activeName()) || simTop;
    const id = ++peekId;
    return new Promise(res => {
      peeks.set(id, snap => { try { res(lookupIn(snap, line, word, at, here)); } catch (err) { console.warn(err); res(null); } });
      worker.postMessage({ type: 'peek', id });
      setTimeout(() => { if (peeks.delete(id)) res(null); }, 600);
    });
  };
  let stepping = false;                                // a Step / Over / Out sent, its stop not back yet
  function hideDebug() {
    stepping = false; window.spin2still.tog(dbgEl, 'busy', false);
    if (!paused) return;
    paused = null; solveNow = null; callPick = null; if (window.spin2calls) spin2calls.running('virtual'); dbgEl.hidden = true; if (away()) { /* its line stays */ } else if (proj()) proj().setDebugLine(null); else ed.setDebugLine(null);
  }
  // the step-into switches (v142): Step goes into the Spin2 interpreter's PASM and / or the DEBUG interrupt; remembered
  const intoBox = { interp: $('vp2-into-interp'), isr: $('vp2-into-isr') };
  for (const [k, b] of Object.entries(intoBox)) {
    try { b.checked = localStorage.getItem('spin2.stepInto.' + k) === '1'; } catch {}
    b.addEventListener('change', () => { try { localStorage.setItem('spin2.stepInto.' + k, b.checked ? '1' : '0'); } catch {} if (paused && paused.chip === 'p1') showDebug(paused); });
  }
  const stepOpts = () => ({ interp: intoBox.interp.checked, isr: intoBox.isr.checked });
  function debugStep(kind) {      // ('stepsolve': Solve that goes into the methods called - v259-pre10)
    const into = kind === 'stepsolve'; if (into) kind = 'solve';
    toMe();
    if (!worker || !st || st.halted || !current()) return simulate({ step: true, keepRaw: true });   // (re)start on the code in the editor
    if (st.running) return;
    stepping = !!paused; worker.postMessage({ type: 'step', cog: selCog, kind, opts: into ? { ...stepOpts(), into: true } : stepOpts() });
  }
  $('vp2-step').addEventListener('click', () => debugStep('into'));
  $('vp2-over').addEventListener('click', () => debugStep('over'));
  $('vp2-solve').addEventListener('click', () => debugStep('solve')); $('vp2-stepsolve').addEventListener('click', () => debugStep('stepsolve'));
  $('vp2-out').addEventListener('click', () => debugStep('out'));                        // 0 = automatic
  // Clock: exactly N system clocks (the box beside it; remembered), from a stop
  const clockN = $('vp2-clock-n');
  // (v261, lane 3 - the robot's batch 4, comfort K) THE CLOCK STEP'S COUNT READS EVERY FORM OF A NUMBER: it was the browser's number box, where $10 was 10 and %101 was 101 and
  // nothing said so. It is the app's small number field now (window.spin2still.numField, src/syswin.js): 16, $10, 0x10, %1_0000; one that cannot be read or is out of range
  // marks the field and says why; the arrows step it; left, it says the count a Clock step will take (v260-pre33).
  let clockVal = 1; try { const v = Math.floor(+localStorage.getItem('spin2.clockN')); if (v >= 1) clockVal = Math.min(10000000, v); } catch (e) {} clockN.value = String(clockVal);
  window.spin2still.numField(clockN, { lo: 1, hi: 10000000, what: 'Clocks per Clock step', cur: () => clockVal,
    set: (n, typing) => { clockVal = n; try { localStorage.setItem('spin2.clockN', String(n)); } catch (e) {} if (!typing) clockN.value = String(n); } });
  const clockCount = () => { const n = window.spin2still.num(clockN.value); return n !== null && n >= 1 ? Math.min(10000000, n) : clockVal; };      // (a count put into the field by a script is read too)
  function clockStep(n) { toMe();
    if (!worker || !st || st.halted || !current()) return simulate({ step: true, keepRaw: true });   // (start stopped at the first line)
    if (st.running) return;
    worker.postMessage({ type: 'clock', cog: selCog, n: n || clockCount() });
  }
  $('vp2-clock').addEventListener('click', () => clockStep());
  const ACTIVE = new Set();                 // pins that have been driven or changed (shown in the trace)

  // kind: 'p2' (src/p2sim-worker.js), or 'p1' (src/p1sim-worker.js, the Virtual P1 - v164: it speaks the part of the
  // P2 worker's protocol this view needs). A worker of the other kind is ended first.
  let workerKind = 'p2';
  function startWorker(kind = 'p2') {
    if (worker && workerKind === kind) return worker;
    if (worker) { worker.terminate(); worker = null; st = null; }
    workerKind = kind;
    const parts = (kind === 'p1' ? ['p1rom-src', 'addons-src', 'p1sim-src', 'bbparts-src', 'p1circuit-src', 'p1mon-src', 'solve-src', 'p1sim-worker-src'] : ['p2ops-src', 'bbparts-src', 'addons-src', 'p2sim-src', 'solve-src', 'p2sim-worker-src']).map(id => document.getElementById(id));
    try {
      if (parts.every(p => p && p.textContent.trim())) {
        const url = URL.createObjectURL(new Blob(parts.map(p => p.textContent + '\n'), { type: 'text/javascript' }));
        worker = new Worker(url);
      } else worker = new Worker(kind === 'p1' ? 'src/p1sim-worker.js' : 'src/p2sim-worker.js');
    } catch (e) { worker = null; throw e; }
    worker.onmessage = e => {
      if (e.data.type === 'state') take(e.data);
      else if (e.data.type === 'monitor') showFrame(e.data);
      else if (e.data.type === 'runSaved') { const f = rsWant.get(e.data.id); if (f) { rsWant.delete(e.data.id); f(e.data.error ? null : e.data); } }
      else if (e.data.type === 'compWave') { const f = peeks.get('c' + e.data.id); if (f) { peeks.delete('c' + e.data.id); f(e.data); return; } if (e.data.id === compReq) { compReq = 0; if (st && st.running) return; compCache = e.data.none ? null : e.data; draw(); } }
      else if (e.data.type === 'hdmiBits') { const f = peeks.get('h' + e.data.id); if (f) { peeks.delete('h' + e.data.id); f(e.data); return; } if (e.data.id === hdmiReq) { hdmiReq = 0; hdmiCache = e.data.none || e.data.wide ? null : e.data; draw(); } }
      else if (e.data.type === 'listen') { const f = peeks.get('l' + e.data.id); if (f) { peeks.delete('l' + e.data.id); f(e.data); } }
      else if (e.data.type === 'bpAsk') bpAsk(e.data);
      else if (e.data.type === 'scope') { if (e.data.run === runId) scope.take(e.data); }
      else if (e.data.type === 'pinState') { if (e.data.run === runId) pinWin.take(e.data); }
      else if (e.data.type === 'xfrState') { if (e.data.run === runId) xfrWin.take(e.data); }
      else if (e.data.type === 'cscState') { if (e.data.run === runId) cscWin.take(e.data); }
      else if (e.data.type === 'sysState') { if (e.data.run === runId) { if (e.data.kind === 'addons') addonWin.take(e.data); else if (!realSide(e.data.kind)) sysWin.take(e.data); } }
      else if (e.data.type === 'addonActed') addonWin.acted(e.data);
      else if (e.data.type === 'sdCard') { sysWin.take({ kind: 'sd', view: e.data.view, running: !!(st && st.running) }); sdListWant.splice(0).forEach(f => f(e.data.view)); }
      else if (e.data.type === 'sdFile' && sdFileWant.length) sdFileWant.splice(0).forEach(f => f(e.data.missing ? null : new Uint8Array(e.data.bytes)));      // (asked for by code, not to be saved: v201)
      else if (e.data.type === 'sdFile') { if (!e.data.missing) sdSave(new Uint8Array(e.data.bytes), e.data.path.split('/').pop()); }
      else if (e.data.type === 'sdImageOut') sdSave(new Uint8Array(e.data.bytes), e.data.full ? 'sdcard.img' : 'sdcard-used-part.img');
      else if (e.data.type === 'flashImageOut' && e.data.hyper) { const b = new Uint8Array(e.data.bytes); if (hyWant.length) hyWant.splice(0).forEach(f => f(b)); else if (!b.length) build.setStatus('HyperFlash: it is empty (erased) - nothing to save', 'err'); else { sdSave(b, 'hyperflash-used-part.bin'); build.setStatus(`HyperFlash: ${b.length.toLocaleString()} bytes saved (${e.data.sectors} of 8192 pages hold data)`, 'ok'); } }
      else if (e.data.type === 'flashLoaded' && e.data.hyper) build.setStatus(`HyperFlash: image loaded - ${Math.min(e.data.bytes, 0x2000000).toLocaleString()} bytes, ${e.data.sectors} pages with data${e.data.over ? ' (the file is longer than the 32 MB chip: the rest was left out)' : ''}`, 'ok');
      else if (e.data.type === 'flashImageOut' && flWant.length) { const b = new Uint8Array(e.data.bytes); flWant.splice(0).forEach(f => f(b)); }
      else if (e.data.type === 'flashImageOut') { const b = new Uint8Array(e.data.bytes); if (!b.length) build.setStatus('Flash: it is empty (erased) - nothing to save; "whole chip" saves 16 MB of $FF', 'err'); else { sdSave(b, e.data.full ? 'flash.bin' : 'flash-used-part.bin'); build.setStatus(`Flash: ${b.length.toLocaleString()} bytes saved (${e.data.sectors} of 4096 sectors hold data)`, 'ok'); } }
      else if (e.data.type === 'flashLoaded') build.setStatus(`Flash: image loaded - ${Math.min(e.data.bytes, 0x1000000).toLocaleString()} bytes, ${e.data.sectors} sectors with data${e.data.over ? ' (the file is longer than the 16 MB chip: the rest was left out)' : ''}`, 'ok');
      else if (e.data.type === 'p1eeprom') eeTake(e.data);
      else if (e.data.type === 'srcWave') { if (e.data.run === runId) { srcCache = e.data; draw(); } }
      else if (e.data.type === 'pinRows') { if (e.data.run === runId) { rowsCache = e.data; draw(); } }
      else if (e.data.type === 'peek') { const f = peeks.get(e.data.id); if (f) { peeks.delete(e.data.id); try { f(e.data.snap); } catch (err) { console.warn(err); } } }
    };
    return worker;
  }

  // (v252) THE TERMINAL NOTICES A BAUD MISMATCH (src/baudcheck.js): the Virtual P2's worker reads the program's receiver
  // on P63, its transmitter on P62 and its clock record, and says when they and the Terminal (or the chip) differ; the
  // Virtual P1's Terminal decodes P30 at the bar's rate, so its text is looked at, as a real board's is
  const B = window.BaudCheck;
  const fmtB = b => B.fmt(Math.round(b)), fmtM = f => (f % 1e6 ? (f / 1e6).toFixed(2).replace(/0+$/, '').replace(/\.$/, '') : String(f / 1e6)) + ' MHz';
  const shareAct = () => window.spin2shareRun && window.spin2shareRun.can() ? ' · Something wrong? ' + B.act('Share this run', () => window.spin2shareRun.save(), 'Save this run as a file anyone can open to replay exactly what you saw') : '';
  const matchAct = baud => B.act(`Match it: ${fmtB(baud)} baud`, () => { B.pick($('vp2-baud'), Math.round(baud)); build.setStatus(`Terminal: ${fmtB(baud)} baud`, 'ok'); }, 'Set the Terminal (the baud list on its bar) to the program\'s rate');
  let clockNote = null, frameErrSeen = 0;
  const tip = (text, why) => `<span title="${why.replace(/"/g, '&quot;')}">${text}</span>`;
  const NOTE_RANK = { reset: -1, clock: 0, rx: 1, tx: 2 };
  function showNotes(notes) {
    // (the most telling one: a clock that is off explains a receiver that is off; one status line, one note)
    for (const n of notes.slice().sort((a, b) => NOTE_RANK[a.kind] - NOTE_RANK[b.kind]).slice(0, 1)) {
      if (n.kind === 'reset') { build.setStatus(tip('The program reset the chip (HUBSET): the boot ROM runs again.', n.text), 'err'); continue; }      // (v260-pre3)
      if (n.kind === 'clock') {
        clockNote = n;
        const why = n.xtal === 'setting' ? 'the crystal chosen in Chips… → Crystal' : n.xtal === 'compiler' ? 'the crystal the compiler built it for' : 'a 20 MHz crystal, as none was named';
        build.setStatus(tip(`Clock: the program expects ${fmtM(n.want)}, the chip runs at ${fmtM(n.have)}.`,
          `The program's clock record says ${fmtM(n.want)}, but with ${why} the chip runs at ${fmtM(n.have)}: all its timing, serial rates included, is off by ${Math.round(Math.abs(n.have / n.want - 1) * 100)}%. Chips… → Crystal sets the board's crystal (auto: as the program says).`) + ' ' +
          B.act('Crystal…', () => { const b = $('vp2-chips'); if (b) b.click(); }, 'Chips… → Crystal: the board\'s crystal') + shareAct(), 'err');
      } else if (n.kind === 'rx') {
        const clk = clockNote ? ` The chip runs at ${fmtM(clockNote.have)}, not the ${fmtM(clockNote.want)} the program expects: that is the likely cause, so the crystal is the thing to fix.` : '';
        build.setStatus(tip(`Baud: P63's receiver is at ${fmtB(n.prog)}, the Terminal sends ${fmtB(n.term)}: typing arrives garbled.`,
          `The program's async receiver on P63 is set up for ${fmtB(n.prog)} baud (its bit period at the chip's clock), but the Terminal sends at ${fmtB(n.term)}, so each key you type reaches the program as other bytes.${clk}`) + ' ' + (clockNote ? '' : matchAct(n.prog)) + shareAct(), 'err');
      } else if (n.kind === 'tx' && workerKind !== 'p1') {
        build.setStatus(tip(`Baud: the program sends at ${fmtB(n.prog)}, the Terminal is set for ${fmtB(n.term)}.`,
          `The program's transmitter on P62 runs at ${fmtB(n.prog)} baud. Here its text reads right all the same (the Virtual P2 hands over P62's bytes exactly), but on a real board a Terminal at ${fmtB(n.term)} would show garbage, and what you type goes out at ${fmtB(n.term)}.`) + ' ' + matchAct(n.prog), 'ok');
      }
    }
  }
  const vGarble = B ? B.watch({ onGarble: info => {
    const prog = B.guess(simBuild && simBuild.source), cur = +$('vp2-baud').value || 115200;
    build.setStatus(tip(B.shortText(cur, prog), B.garbleText(cur, prog, info.frames >= 4 ? info.frames + ' framing errors' : '') + ' The Virtual P1\'s Terminal reads P30 at its own rate, as a real one does.') + ' ' + (prog && prog !== cur ? matchAct(prog) : '') + shareAct(), 'err');
  } }) : null;
  let halted = false;                       // stopped from here: drop any state still on its way from the worker
  let runId = 0;
  function take(s) {
    if (halted || (s.run !== undefined && s.run !== runId)) return;     // (or left over from the program before)
    st = s; showSimButton(); frontSay();
    // (a step in flight keeps the panel up, dimmed: hiding it widened the trace for a moment and the trace then drew
    // over the panel when it came back - Chip, v147)
    if (s.debug) showDebug(s.debug); else if (s.running) { if (stepping) dbgEl.classList.add('busy'); else hideDebug(); }
    if (s.profile !== undefined) showProfile(s.profile);
    if (s.monitors) found = s.monitors;
    if (s.resendFrom != null) while (events.length && events[events.length - 1].s >= s.resendFrom) events.pop();   // (the worker rebuilt these)
    for (const c of s.changes) events.push(c);
    if (s.compWave !== undefined) compCache = s.compWave.none ? null : s.compWave;
    bb.update(s.circ || null); if (s.circ) for (const p of Object.keys(s.circ.pins)) ACTIVE.add(+p);
    if (s.srcWave !== undefined) { srcCache = s.srcWave; for (const p of Object.keys(s.srcWave.pins)) ACTIVE.add(+p); }   // (running: the waveform for this report's window)
    if (s.pinRows !== undefined) rowsCache = s.pinRows;
    if (s.dacChanges) for (const d of s.dacChanges) { dacEvents.push(d); ACTIVE.add(d[1]); }
    if (dacEvents.length > 200000) dacEvents.splice(0, dacEvents.length - 150000);
    if (s.busy) busy.push(s.busy);
    // (smart pins' outputs with too many edges to keep: a stretch that carries on the one before becomes one)
    if (s.busyW) for (const z of s.busyW) { const l = busy[busy.length - 1]; if (l && l.wave && l.m0 === z.m0 && l.m1 === z.m1 && z.from <= l.to + 1e-9) l.to = Math.max(l.to, z.to); else busy.push({ ...z, wave: true }); }
    if (events.length > 60000) { const cut = events.length - 40000; if (decoders.length) decSync = P2Decoders.syncAfter(events, decoders, s.seconds, { busy, sync: decSync }, events[cut].s); events.splice(0, cut); }
    if (busy.length > 200) busy.splice(0, busy.length - 100);
    for (let w = 0; w < 2; w++) for (let i = 0; i < 32; i++) if ((s.dir[w] >>> i) & 1) ACTIVE.add(w * 32 + i);
    for (const z of s.busy ? [s.busy, ...(s.busyW || [])] : s.busyW || []) for (let i = 0; i < 32; i++) { if ((z.m0 >>> i) & 1) ACTIVE.add(i); if ((z.m1 >>> i) & 1) ACTIVE.add(32 + i); }
    if (s.notes) showNotes(s.notes);
    if (replaying && !replaying.done && window.spin2shareRun) { if (s.replayed) { replaying.done = true; window.spin2shareRun.replayed(s); if (worker) worker.postMessage({ type: 'breakpoints', list: bpList() }); } else if (s.replaying) window.spin2shareRun.progress(s); }
    if (vGarble && workerKind === 'p1' && s.frameErr > frameErrSeen) { vGarble.framing(s.frameErr - frameErrSeen); frameErrSeen = s.frameErr; }
    if (s.serial.length && vGarble && workerKind === 'p1') { const b = []; for (const [pin, byte] of s.serial) if (pin === dbgPin) b.push(byte); if (b.length) vGarble.feed(b, true); }
    if (s.serial.length) feedSerial(s.serial);
    if (s.serial.length) serialEl.dataset.title = s.chip === 'p1' ? 'Serial output on P30' : 'DEBUG / serial output';
    { const n0 = serialText.length; serialText = DebugDisplays.trim(serialText, 60000); if (serialText.length < n0) pst.cut(n0 - serialText.length); }
    draw();
  }
  // the chip's serial bytes -> the DEBUG text, the DEBUG windows, the other pins' lines
  function feedSerial(list) {
    {
      // the DEBUG pin's bytes go through the DEBUG display splitter; other pins' serial output is
      // listed on lines of their own ("P25: …"), so it can't break up a DEBUG line
      // breakpoint messages (a cog number 0..7 first) go to that cog's debugger window, not the text
      let raw = [];
      // (v158: a backspace from the P2 rubs out the character before it on that line, as a terminal does - TAQOZ echoes BS SPACE BS)
      const rubBS = t => { if (t.indexOf('\b') < 0) return t; let o = ''; for (const ch of t) { if (ch === '\b') { const c = o[o.length - 1]; if (c !== undefined && c !== '\n' && c > '\x04') o = o.slice(0, -1); } else o += ch; } return o; };
      const flushRaw = () => { if (raw.length) {
        if (workerKind === 'p1') { serialText = pst.apply(serialText, splitter.feed(pst.code(raw))); raw = []; return; }      // (v243) a P1's bytes below 32 move the Parallax Serial Terminal's cursor
        const t = link ? link.feed(raw) : raw; serialText = rubBS(serialText + splitter.feed(String.fromCharCode(...t))); raw = []; } };
      for (const [pin, byte] of list) {
        if (pin === dbgPin) { raw.push(byte); if (raw.length >= 4096) flushRaw(); continue; }
        flushRaw();
        const line = (other[pin] || '') + (byte === 13 || byte === 10 ? '\n' : byte >= 32 && byte < 127 ? String.fromCharCode(byte) : '\u2039$' + byte.toString(16).toUpperCase().padStart(2, '0') + '\u203A');
        if (line.endsWith('\n') || line.length > 96) { if (line.trim()) serialText += `\x03P${pin}: ` + line.replace(/\n$/, '') + '\x04\n'; other[pin] = ''; }
        else other[pin] = line;
      }
      flushRaw();                                  // DEBUG display commands go to their windows
    }
  }
  let linkRx = 63;
  // PC_KEY / PC_MOUSE replies from this P2's DEBUG windows (v155): back into the DEBUG RX pin
  if (displays) displays.reply = bytes => { if (worker) worker.postMessage({ type: 'serialIn', pin: linkRx, bytes: Array.from(bytes) }); };
  const newLink = () => DebugDisplays.DebuggerLink.available() ? new DebugDisplays.DebuggerLink(displays, bytes => { if (worker) worker.postMessage({ type: 'serialIn', pin: linkRx, bytes: Array.from(bytes) }); }) : null;

  let startMode = 'load';
  let startStep = false;      // (v264; Chip, 27 Dec 2026: "Restart should restart the simulator how the virtual P1/P2 was initially started, either in Run or Step mode")
  // the board's pull resistors on the boot pins (v154; v155 the Boot from… panel): P61 10k up (the flash switch), P60 up
  // (a card's own pull-up on CS: always with a card fitted), P59 none / up / down; a pin with none keeps the level it was
  // last driven to - as a floating pin holds it through the ROM's 150-clock check
  // (v252-pre3; Christof Eb., the forum #572) the board's crystal on XI: 'auto' - the program says (the compiler's XINFREQ, or
  // its own clock record), else 20 MHz as on the P2 Edge - or a fixed frequency in MHz
  const xtalSetting = () => { const v = $('vp2-xtal').value; if (v === 'auto') return 0; if (v === 'other') { const f = window.spin2still ? window.spin2still.real($('vp2-xtal-mhz').value) : parseFloat($('vp2-xtal-mhz').value); return f > 0 && f <= 64 ? Math.round(f * 1e6) : 0; } return Math.round(+v * 1e6); };
  { const sel = $('vp2-xtal'), mhz = $('vp2-xtal-mhz');
    try { const v = localStorage.getItem('spin2.xtal'); if (v) sel.value = v; const f = localStorage.getItem('spin2.xtalMHz'); if (f) mhz.value = f; } catch {}
    if (!sel.value) sel.value = 'auto';
    const show = () => { mhz.hidden = sel.value !== 'other'; };
    const save = () => { show(); const good = mhzOk(), n = good && mhz.value.trim() ? window.spin2still.real(mhz.value) : null;      // (the figure as it was read: "$14" is said as 20 MHz; one that cannot be read is not kept)
      try { localStorage.setItem('spin2.xtal', sel.value); if (good) localStorage.setItem('spin2.xtalMHz', mhz.value); } catch {} build.setStatus('Crystal: ' + (sel.value === 'auto' ? 'as the program says, else 20 MHz' : sel.value === 'other' ? (n === null ? '?' : n) + ' MHz' : sel.value + ' MHz') + ' (from the next run: Restart)', 'ok'); };
    // (lane 4, K) the crystal's own figure is a text field read by the app's reader (12.5, 20, $14): out of 1 to 64 MHz, or no number, its edge is red, it says
    // why, and it is not kept until it is mended (the browser's number box dropped what it could not read without a word)
    const mhzOk = () => { const S = window.spin2still, t = mhz.value.trim(), n = S.real(t), ok = t === '' || (n !== null && n >= 1 && n <= 64); S.bad(mhz, ok ? '' : n === null ? S.NOTNUM + ' A crystal: 1 to 64 MHz (12.5).' : 'A crystal: 1 to 64 MHz'); return ok; };
    mhz.addEventListener('input', mhzOk); mhz.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); if (mhzOk()) save(); } });
    sel.addEventListener('change', save); mhz.addEventListener('change', () => { if (mhzOk()) save(); }); show();
    setTimeout(() => { if (window.spin2still) mhzOk(); }, 0);      // (a figure kept by an earlier build that cannot be a crystal - 500 - is marked when it is shown)
  }
  // (v260-pre6) the card is in the P2 Edge's socket (it then shares P58..P61 with the flash and pulls P60 up), or on a six-line breakout elsewhere
  const sdSock = () => $('vp2-sdn').value !== 'none' && (!$('vp2-sdw') || $('vp2-sdw').value === 'socket'), sdBase = () => $('vp2-sdn').value !== 'none' && $('vp2-sdw') && $('vp2-sdw').value !== 'socket' ? +$('vp2-sdw').value : null;
  const bootPin = () => ({ p61: $('vp2-p61').value, p60: sdSock() ? 'up' : $('vp2-p60').value, p59: $('vp2-p59').value });
  function bootPulls() { const b = bootPin(), v = { up: 1, down: -1 }; return { 61: v[b.p61] || 2, 60: v[b.p60] || 2, 59: v[b.p59] || 2 }; }
  // what the ROM does with them (all 27 combinations run through the real ROM, v155): P59 up - serial only; else P61 up -
  // the flash (P59 down: no serial window; else 100 ms first), the card after it if P60 is up and the flash fails; else
  // P60 up - the SD card; else serial, 60 s. A pull-down on P61 or P60 reads as none
  function bootModeOf(b = bootPin()) { return b.p59 === 'up' ? 'serial' : b.p61 === 'up' ? (b.p59 === 'down' ? 'flashnow' : 'flash') : b.p60 === 'up' ? 'sd' : 'serial60'; }
  const BOOT_SHORT = { serial60: 'serial (60 s)', serial: 'serial only', flash: 'flash', flashnow: 'flash, no wait', sd: 'SD card' };
  function bootSummary() {
    const b = bootPin(), m = bootModeOf(b), f = $('vp2-fln').value !== 'none', c = sdSock();
    if (m === 'serial') return 'P59 pulled up: the ROM waits for a serial load only - it does not look at the flash or the card.';
    if (m === 'serial60') return 'No pull-ups: the ROM waits 60 s for a serial load.';
    if (m === 'sd') return c ? 'The ROM reads the SD card\'s FAT32 and boots _BOOT_P2.BIX, else _BOOT_P2.BIY; with neither it waits for a serial load.' : 'P60 pulled up with no card fitted: the ROM tries the SD card, gets no answer, and waits for a serial load.';
    const w = m === 'flash' ? 'checks the flash, waits 100 ms for a serial load, then boots from the flash' : 'boots from the flash at once, with no serial window';
    return 'The ROM ' + w + '.' + (f ? '' : ' No flash is fitted: the check fails' + (b.p60 === 'up' ? ', and it tries the SD card.' : ', and it waits for a serial load.')) + (f && b.p60 === 'up' ? ' If the flash holds no valid image, it tries the SD card next.' : '');
  }
  let aoNote = '';      // (v250-pre13) what the running status line adds when an add-on was loaded from the person's folder for this run
  // (v252) SHARE RUN (src/sharerun.js): what a run started from is kept (lastRun: the load message, the program, the
  // Chips… and board settings), and a replay starts as an ordinary run with the shared run's own start put in: its
  // image (the one that ran, even if this version compiles the files differently), its settings, its memories and
  // its inputs at their clocks; breakpoints wait until it has paused where it was saved.
  let lastRun = null, replaying = null;
  const START_KEYS = { p2: ['xtal', 'xtalHint', 'rndBoot', 'image', 'boot', 'mapLate', 'pulls', 'debugBuild', 'circuit', 'adcSpread', 'adcSeed', 'ideal', 'psram', 'psTiming', 'flash', 'sd', 'usbKbd', 'hyper', 'hyTiming', 'addons', 'termBaud'],
    p1: ['image', 'mode', 'baud', 'circuit', 'addons'] };
  function replayInto(msg, R, r) {
    const chip = R.chip === 'p1' ? 'p1' : 'p2', same = r && r.binary && R.start.image && r.binary.length === R.start.image.length && r.binary.every((b, i) => b === R.start.image[i]);
    for (const k of START_KEYS[chip]) if (k in R.start) msg[k] = R.start[k];
    if (!same) { if (chip === 'p2') msg.lineMap = null; else msg.map = null; }       // (its image ran: the files here compile differently, so no source lines)
    msg.breakpoints = []; msg.step = false;
    msg.replay = chip === 'p2' ? { events: R.events, until: R.at.clock, flash: R.mem.flash, sd: R.mem.sd, hyper: R.mem.hyper || [] } : { inputs: R.events, until: R.at.clock, eeprom: R.mem.eeprom };
    replaying = { R, same, done: false };
    return same ? '' : 'the files compile to a different image here, so its own image runs, without source lines';
  }
  // the board's settings as the panels have them (Chips…, Boot from…, the bar): kept with a run, put back by Keep its settings
  const UI_IDS = ['vp2-xtal', 'vp2-xtal-mhz', 'vp2-psn', 'vp2-pstiming', 'vp2-fln', 'vp2-sdn', 'vp2-sdw', 'vp2-usbk', 'vp2-hyn', 'vp2-hytiming', 'vp2-p61', 'vp2-p60', 'vp2-p59', 'vp2-spread', 'vp2-timing', 'vp2-baud', 'vp2-speed'];
  function uiSettings() { const o = {}; for (const id of UI_IDS) { const e = $(id); if (e) o[id] = e.value; } if (o['vp2-hyn'] === 'pins') o.hyChips = window.spin2hyper.chips(); return o; }
  function uiApply(o) { if (o && Array.isArray(o.hyChips)) window.spin2hyper.set({ chips: o.hyChips.map(c => c.kind === 'none' ? null : c) }); for (const id of UI_IDS) { const e = $(id); if (e && o && o[id] != null && e.value !== o[id]) { if (e.tagName === 'SELECT') B.pick(e, o[id]); else { e.value = o[id]; e.dispatchEvent(new Event('change', { bubbles: true })); } } } }
  let rsN = 0; const rsWant = new Map();
  function runRecord() {
    if (!worker || !st || !lastRun) return Promise.resolve(null);
    return new Promise(res => { const id = ++rsN; rsWant.set(id, res); worker.postMessage({ type: 'runSave', id }); setTimeout(() => { if (rsWant.has(id)) { rsWant.delete(id); res(null); } }, 8000); });
  }
  async function simulate(opts = {}) {
    toMe();
    if (opts.raw) raw = opts.raw; else if (!opts.keepRaw) { raw = null; if (window.spin2raw) window.spin2raw.clear(); }   // (the editor's program: a held binary image is let go)
    // (a raw image: hub RAM from $00000, cog 0 started there - no source, no line map, no settings block)
    // (v219: a P1 image - its header says so - runs on the Virtual P1, as the booter leaves it after a serial load)
    const r = raw ? (isP1Image(raw.bytes, raw.name) ? { chip: 'p1', binary: raw.bytes, top: raw.name, source: '', map: null, raw: true } : { binary: raw.bytes, lineMap: null, top: null, source: '', debug: false }) : await build.ensureCompiled({ p1: true });
    if (!r) return;
    aoNote = ''; if (r.source && addonWin.ensure) { try { const g = await addonWin.ensure(r.source); if (g.length) aoNote = ` · add-on${g.length > 1 ? 's' : ''} loaded for it: ${g.map(x => x.name + ' (' + x.from + ')').join(', ')}`; } catch {} }      // (v250-pre13: an add-on a block names, not among theirs, from their folder)
    if (r.chip === 'p1') return simulateP1(r, opts);
    // how it starts (v154): 'load' - the program put in hub RAM, cog 0 started at $00000 (as the ROM's serial load leaves it);
    // 'flash' - Load flash: the compiler's flash loader + the program, loaded the same way, which write the program into the
    // flash and run it; 'boot' - power-on through the boot ROM, which looks at P61 / P60 / P59 and boots from the flash,
    // the SD card, or waits for a serial load
    const mode = opts.mode || 'load';
    startMode = mode;
    const fitted = id => $(id).value !== 'none';
    let image = r.binary;
    if (mode === 'flash') {
      if (!fitted('vp2-fln')) { build.setStatus('Load flash needs the flash fitted: Chips… → Flash.', 'err'); return; }
      const fl = r.flashLoader || (raw && build.last && build.last.flashLoader) || (raw && (await build.ensureCompiled() || {}).flashLoader);
      if (!fl || !window.spin2flashImage) { build.setStatus('Load flash needs the compiler\'s flash loader: have a program in the editor that compiles, then try again.', 'err'); return; }
      const ps = typeof programSettings === 'function' ? programSettings(r.source) : {};
      image = window.spin2flashImage(r.binary, fl, { debug: !!r.debug, debugPinTx: ps.debugPinTx ?? 62 });
    }
    if (!opts.replay && replaying) { replaying = null; if (window.spin2shareRun) window.spin2shareRun.ended(); }
    closedRun = new Set(); monChip(false); clockNote = null; frameErrSeen = 0; if (vGarble) vGarble.reset();
    hideDebug(); prevVals = {}; sinceKey = ''; editedNow = false; simTop = r.top; simText = build.sourceKey(); simBuild = r && (r.lineMap || r.map) ? r : build.last; selCog = 0; halted = false; if (window.spin2calls && spin2calls.live && simTop && !away()) spin2calls.live('virtual');      /* (lane 3, G: the call path's room is there from the run's start - src/callpath.js) */
    build.setView('vp2');
    events = []; decSync = new Map(); dacEvents = []; hdmiCache = null; hdmiReq = 0; compCache = null; compReq = 0; compTraceKey = ''; srcCache = null; srcTraceKey = ''; rowsCache = null; rowsKey = ''; busy = []; serialText = ''; ACTIVE.clear(); st = null;
    for (const d of decoders) for (const p of P2Decoders.pinsOf(d)) ACTIVE.add(p);
    displays.closeAll(); splitter = new DebugDisplays.LineSplitter(displays); other = {};
    const set = typeof programSettings === 'function' ? programSettings(r.source) : {};
    dbgPin = set.debugPinTx ?? 62;
    linkRx = set.debugPinRx ?? 63;
    if (link) link.dispose();
    link = newLink();
    try { startWorker(); }
    catch { build.setStatus('This viewer does not allow background threads, which the virtual P2 needs. Open the HTML file directly.', 'err'); return; }
    const aoRun = addonWin.forRun(r.source);                    // (the program's { addon } blocks: each add-on's text from the person's add-ons)
    if (aoRun.errors.length) build.setStatus('Add-ons: ' + aoRun.errors.join('; '), 'err');
    const circuit = bb.startText(r.source);
    { const bad = bb.drawnTrouble(r.source); if (bad) build.setStatus('Breadboard: ' + bad, 'err'); }      // (v256-pre11: { breadboard from NAME } - its schematic is read at each Run)
    const spread = $('vp2-spread').value;
    // (v243-pre15) the hub's random generator starts each Run from fresh random bits, as a chip's boot noise leaves it
    // (a page driven by a test program: from the same start every time, unless it sets window.__rndBoot)
    let rndBoot = null; if (!navigator.webdriver || window.__rndBoot) { try { rndBoot = Array.from(crypto.getRandomValues(new Uint32Array(4))); } catch { rndBoot = [1, 2, 3, 4].map(() => (Math.random() * 0x100000000) >>> 0); } }
    // (v252-pre3) the crystal: Chips…'s choice (0: from the program), and the crystal the compiler built it for (a raw image: none)
    const xtalHint = r.raw ? 0 : window.xinfreqOf(r);      // (bench-core.js: the listing's XINFREQ, in whatever language's digits grouping)
    const loadMsg = { type: 'load', xtal: xtalSetting(), xtalHint, rndBoot, run: ++runId, image, boot: mode === 'boot', mapLate: mode === 'flash', pulls: bootPulls(), lineMap: SolveView.mark(r.lineMap, n => build.fileText(n), false), debugBuild: !!r.debug, breakpoints: bpList(), writes: wwFor('p2'), step: !!opts.step, profile: profBox.checked, monitors: monCfgs.filter(c => !isP1Cfg(c)), circuit, adcSpread: spread === 'off' ? null : spread, adcSeed: 1, ideal: $('vp2-timing').value === 'ideal', psram: +$('vp2-psn').value, psTiming: $('vp2-pstiming').value, termBaud: +$('vp2-baud').value || 115200, flash: $('vp2-fln').value === 'none' ? null : $('vp2-fln').value, sd: $('vp2-sdn').value === 'none' ? null : $('vp2-sdn').value, sdBase: sdBase(), usbKbd: $('vp2-usbk').value === 'none' ? null : +$('vp2-usbk').value, hyper: window.spin2hyper.config(), hyTiming: $('vp2-hytiming').value, addons: aoRun.addons, pinWatch: pinWin.watching(), xfrWatch: xfrWin.watching(), cscWatch: cscWin.watching() };
    if (opts.replay) replayInto(loadMsg, opts.replay, r);      // (v252: Share run - the run's own start, inputs and memories)
    lastRun = { chip: 'p2', msg: { ...loadMsg }, top: r.top || (raw && raw.name) || 'program', sources: r.raw ? null : (r.sources || (build.last && build.last.sources) || null), raw: raw ? { name: raw.name, bytes: raw.bytes } : null, ui: uiSettings(), mode };
    firstStop = opts.step ? true : null; startStep = !!opts.step; worker.postMessage(loadMsg); setTimeout(wwFind, 250);      // (v263: the watched names' addresses in this run)
    scopeFromSource(r.source, true);
    bb.afterLoad(); scope.afterLoad(); pinWin.afterLoad(); xfrWin.afterLoad(); cscWin.afterLoad(); sysWin.afterLoad();
    if (aoRun.addons.length) addonWin.open();                    // (each add-on on the board shows its window, as the LEDs and the motor do)
    worker.postMessage({ type: 'speed', speed: +$('vp2-speed').value });
    sendWavs(); for (const [pin, spec] of analogSet) worker.postMessage({ type: 'source', pin, spec });
    runBtn.textContent = 'Pause';
    if (mode === 'boot') {
      build.setStatus(`⏻ Power-on through the boot ROM (boot from: ${BOOT_SHORT[bootModeOf()]}): ${bootSummary()}`, 'ok');
    } else if (mode === 'flash') build.setStatus(`▶ Load flash: ${r.top || (raw && raw.name)} written into the simulated flash by the flash loader, then run (Boot runs it from the flash)`, 'ok');
    else build.setStatus(raw ? `▶ ${raw.name} (raw image, ${raw.bytes.length.toLocaleString()} bytes at $00000) running on the virtual P2` : `▶ ${r.top} running on the virtual P2${r.debug ? ' with DEBUG' : ''}${aoNote}`, 'ok');
    if (aoRun.errors.length) build.setStatus('Add-ons: ' + aoRun.errors.join('; ') + ' · the program is running all the same', 'err');      // (v250-pre20: the running line used to replace this at once - a missing add-on was never seen)
  }

  // ── the Virtual P1 (v164): a .spin program on src/p1sim.js, in this view ──
  // Run / Restart: the program in hub RAM as the P1's booter leaves it after a serial load, then run; Load EEPROM: the
  // program written into the board's 24LC256, then power-on - the ROM's booter reads it and starts it (as a real P1
  // with nothing on its serial port); Boot: power-on with the EEPROM as it is. The terminal: P30 (TX) read and P31 (RX)
  // typed into, 8N1 at the bar's baud.
  function simulateP1(r, opts) {
    const mode = opts.mode === 'flash' ? 'eeprom' : opts.mode === 'boot' ? 'boot' : 'launch';
    startMode = opts.mode || 'load';
    if (!opts.replay && replaying) { replaying = null; if (window.spin2shareRun) window.spin2shareRun.ended(); }
    closedRun = new Set(); monChip(true); clockNote = null; frameErrSeen = 0; if (vGarble) vGarble.reset();
    hideDebug(); prevVals = {}; sinceKey = ''; editedNow = false; simTop = r.top; simText = build.sourceKey(); simBuild = r && (r.lineMap || r.map) ? r : build.last; selCog = 0; halted = false; if (window.spin2calls && spin2calls.live && simTop && !away()) spin2calls.live('virtual');      /* (lane 3, G: the call path's room is there from the run's start - src/callpath.js) */
    build.setView('vp2');
    events = []; decSync = new Map(); dacEvents = []; hdmiCache = null; hdmiReq = 0; compCache = null; compReq = 0; compTraceKey = ''; srcCache = null; srcTraceKey = ''; rowsCache = null; rowsKey = ''; busy = []; serialText = ''; ACTIVE.clear(); st = null;
    for (const d of decoders) for (const p of P2Decoders.pinsOf(d)) ACTIVE.add(p);
    displays.closeAll(); splitter = new DebugDisplays.LineSplitter(displays); other = {};
    dbgPin = 30; linkRx = 31;
    if (link) link.dispose();
    link = null; pst.start(0);
    try { startWorker('p1'); }
    catch { build.setStatus('This viewer does not allow background threads, which the virtual P1 needs. Open the HTML file directly.', 'err'); return; }
    const aoRun = addonWin.forRun(r.source);                    // (v239-pre14: the P1 has add-ons too - the program's { addon } blocks)
    if (aoRun.errors.length) build.setStatus('Add-ons: ' + aoRun.errors.join('; '), 'err');
    const btext = bb.startText(r.source), circuit = p1Parts(btext); p1Block = btext || '';
    { const bad = bb.drawnTrouble(r.source); if (bad) build.setStatus('Breadboard: ' + bad, 'err'); }
    const loadMsg = { type: 'load', run: ++runId, image: r.binary, mode, baud: +$('vp2-baud').value || 115200, circuit, step: !!opts.step, map: SolveView.mark(r.map, n => build.fileText(n), true) || null, breakpoints: bpList(), writes: wwFor('p1'), opts: stepOpts(), monitors: monCfgs.filter(isP1Cfg), addons: aoRun.addons, profile: profBox.checked };
    if (opts.replay) replayInto(loadMsg, opts.replay, r);      // (v252: Share run)
    lastRun = { chip: 'p1', msg: { ...loadMsg }, top: r.top || 'program', sources: r.raw ? null : (r.sources || (build.last && build.last.sources) || null), raw: r.raw ? { name: r.top, bytes: r.binary } : null, ui: uiSettings(), mode: opts.mode || 'load' };
    firstStop = opts.step ? true : null; startStep = !!opts.step; worker.postMessage(loadMsg); setTimeout(wwFind, 250);      // (v263: the watched names' addresses in this run)
    if (aoRun.addons.length) addonWin.open();                    // (each add-on on the board shows its window)
    scopeFromSource(r.source, true);
    bb.afterLoad(); scope.afterLoad(); sysWin.afterLoad();
    worker.postMessage({ type: 'speed', speed: +$('vp2-speed').value });
    runBtn.textContent = 'Pause';
    build.setStatus(mode === 'eeprom' ? `▶ ${r.top} written into the virtual P1's EEPROM; power-on: the ROM's booter reads it (32 KB over I2C) and starts it`
      : mode === 'boot' ? '⏻ Power-on of the virtual P1: the ROM\'s booter looks for a host on P31, then boots from the EEPROM'
      : r.raw ? `▶ ${r.top} (a P1 image, ${r.binary.length.toLocaleString()} bytes) running on the virtual P1: no source lines - step by instruction`
      : `▶ ${r.top} running on the virtual P1 (from its Verilog)${aoNote}`, 'ok');
    if (aoRun.errors.length) build.setStatus('Add-ons: ' + aoRun.errors.join('; ') + ' · the program is running all the same', 'err');      // (v250-pre20: the running line used to replace this at once - a missing add-on was never seen)
  }

  window.addEventListener('spin2-show-commands', () => draw());
  // "Show serial data from other pins" (off at first)
  const othersBox = $('vp2-others');
  othersBox.checked = DebugDisplays.showOthers = (() => { try { return localStorage.getItem('spin2.showOtherPins') === '1'; } catch { return false; } })();
  othersBox.addEventListener('change', () => {
    DebugDisplays.showOthers = othersBox.checked;
    try { localStorage.setItem('spin2.showOtherPins', othersBox.checked ? '1' : '0'); } catch {}
    draw();
  });
  runBtn.addEventListener('click', () => { toMe();
    if (!worker || !st) return simulate({ keepRaw: true });
    if (st.running) worker.postMessage({ type: 'pause', cog: selCog });
    else { hideDebug(); worker.postMessage({ type: 'run', from: selCog }); runBtn.textContent = 'Pause'; runBtn.classList.remove('na'); }
  });
  $('vp2-restart').addEventListener('click', () => simulate({ keepRaw: true, mode: startMode, step: startStep }));
  $('vp2-loadflash').addEventListener('click', () => simulate({ keepRaw: true, mode: 'flash' }));
  $('vp2-boot').addEventListener('click', () => simulate({ keepRaw: true, mode: 'boot' }));
  // "Load binary…": a raw image file, run from $00000 (hub RAM is 512 KB: a longer file is cut there)
  // A P1 image (v219): a .eeprom file, or a .binary whose header is a Spin program's - PBASE $0010 at byte 6, then
  // VBASE, DBASE, PCURR, DCURR in order - and whose bytes add up as the booter checks them (to 0 with the two stack
  // marks the loader adds, $EC in all; a 32 KB EEPROM image has them in it). Anything else is a P2 image.
  function isP1Image(b, name) {
    if (/\.eeprom$/i.test(name || '')) return true;
    if (!b || b.length < 24 || b.length > 32768) return false;
    const w = a => b[a] | b[a + 1] << 8, vbase = w(8), dbase = w(10), pcurr = w(12), dcurr = w(14);
    if (w(6) !== 0x0010 || vbase < 0x18 || dbase < vbase + 8 || pcurr < 0x18 || pcurr >= vbase || dcurr < dbase) return false;
    let sum = 0; for (let i = 0; i < b.length; i++) sum += b[i];
    return (sum & 255) === 0 || ((sum + 0xEC) & 255) === 0;
  }
  const loadBinary = (bytes, name) => { const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes); if (!b.length) { build.setStatus('That file is empty.', 'err'); return Promise.resolve(); } const im = window.spin2raw ? window.spin2raw.set(b, name) : { name: name || 'image.binary', bytes: b.slice(0, 0x80000) }; return simulate({ raw: im }); };   // (held for Load RAM / Load Flash too: the toolbar's chip)
  $('vp2-loadbin').addEventListener('click', () => { $('vp2-binfile').value = ''; $('vp2-binfile').click(); });
  $('vp2-binfile').addEventListener('change', async e => { const f = e.target.files && e.target.files[0]; if (!f) return; try { await loadBinary(new Uint8Array(await f.arrayBuffer()), f.name); } catch (err) { build.setStatus('Could not read ' + f.name + ': ' + (err && err.message || err), 'err'); } });
  // protocol decoders on the trace (src/decoders.js): kept in this browser
  let decoders = [], decSync = new Map();   // (decSync: where each decoder starts in the trace that is kept: P2Decoders.syncAfter)
  try { decoders = JSON.parse(localStorage.getItem('spin2.decoders') || '[]'); } catch {}
  const saveDecoders = () => { try { localStorage.setItem('spin2.decoders', JSON.stringify(decoders)); } catch {} };
  let decPop = null;
  const closeDecode = () => { if (decPop) { decPop.remove(); decPop = null; } };
  $('vp2-decode').addEventListener('click', e => {
    if (decPop) return closeDecode();
    decPop = document.createElement('div'); decPop.className = 'vp2-analog vp2-decode';
    const list = () => decoders.map((d, i) => `<div class="vp2-analog-row"><span>${P2Decoders.describe(d)}</span><span class="grow"></span><button data-del="${i}" title="Remove">✕</button></div>`).join('') || '<div class="dim">No decoders yet.</div>';
    // (lane 4, STYLE-GUIDE 11 K) a pin, a baud rate and a mode are read as any number is - 12, $C, 0xC, %1100 (the browser's number box took digits alone);
    // one that cannot be read or is out of range turns its field's edge red at Add, with the reason in its hover, and nothing is added
    const num = (id, v, w = 46) => `<input id="${id}" type="text" inputmode="numeric" spellcheck="false" autocomplete="off" value="${v}" style="width:${w}px">`;
    decPop.innerHTML = `<div class="vp2-analog-head">Decode pins <button class="x" title="Close">✕</button></div>
      <div class="dec-list">${list()}</div>
      <div class="vp2-analog-row"><select id="dec-kind"><option value="uart">Async serial (UART)</option><option value="spi">SPI</option><option value="i2c">I2C</option></select></div>
      <div class="vp2-analog-row dec-f dec-uart">Pin ${num('dec-pin', 0)} Baud ${num('dec-baud', 115200, 90)} <label><input id="dec-inv" type="checkbox"> inverted</label></div>
      <div class="vp2-analog-row dec-f dec-spi" hidden>SCK ${num('dec-sck', 0)} MOSI ${num('dec-mosi', 1)} MISO ${num('dec-miso', -1)} CS ${num('dec-cs', -1)} Mode ${num('dec-mode', 0, 38)}</div>
      <div class="vp2-analog-row dec-f dec-i2c" hidden>SCL ${num('dec-scl', 28)} SDA ${num('dec-sda', 29)}</div>
      <div class="vp2-analog-row"><button class="add" title="Add this decoder: its bytes are shown over the pins' traces while the program runs">Add</button><span class="dim">(-1 = not used) Bytes appear over the trace.</span></div>`;
    document.body.append(decPop);
    const r = $('vp2-decode').getBoundingClientRect(), pr = decPop.getBoundingClientRect();
    decPop.style.left = Math.max(8, Math.min(window.innerWidth - pr.width - 8, r.left)) + 'px'; decPop.style.top = Math.max(8, r.top - pr.height - 6) + 'px';
    const q = id => decPop.querySelector('#' + id), kind = q('dec-kind');
    kind.onchange = () => decPop.querySelectorAll('.dec-f').forEach(f => { f.hidden = !f.classList.contains('dec-' + kind.value); });
    decPop.querySelector('.x').onclick = closeDecode;
    decPop.addEventListener('input', ev => { if (ev.target.matches && ev.target.matches('input[type="text"]')) window.spin2still.bad(ev.target, ''); });
    decPop.onclick = ev => { const d = ev.target.dataset && ev.target.dataset.del; if (d !== undefined) { decoders.splice(+d, 1); saveDecoders(); decPop.querySelector('.dec-list').innerHTML = list(); draw(); } };
    // (lane 4, J and K: "a dialog's main button answers Enter") Enter in one of its fields is Add - what cannot be read is marked there and stays
    decPop.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches && e.target.matches('input[type="text"]') && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); decPop.querySelector('.add').click(); } });
    decPop.querySelector('.add').onclick = () => {
      const k = kind.value, S = window.spin2still; let ok = true;
      const n = (id, lo, hi, what) => { const i = q(id), v = S.num(i.value), good = v !== null && v >= lo && v <= hi; S.bad(i, good ? '' : v === null ? S.NOTNUM : `${what}: ${lo} to ${hi}`); if (!good) ok = false; return good ? v : 0; };
      const d = k === 'uart' ? { kind: k, pin: n('dec-pin', 0, 63, 'A pin'), baud: n('dec-baud', 1, 100000000, 'A baud rate'), invert: q('dec-inv').checked }
        : k === 'spi' ? { kind: k, sck: n('dec-sck', 0, 63, 'A pin'), mosi: n('dec-mosi', -1, 63, 'A pin, or -1 for none'), miso: n('dec-miso', -1, 63, 'A pin, or -1 for none'), cs: n('dec-cs', -1, 63, 'A pin, or -1 for none'), mode: n('dec-mode', 0, 3, 'The SPI mode') }
        : { kind: k, scl: n('dec-scl', 0, 63, 'A pin'), sda: n('dec-sda', 0, 63, 'A pin') };
      if (!ok) return;
      decoders.push(d); saveDecoders(); for (const p of P2Decoders.pinsOf(d)) ACTIVE.add(p);
      decPop.querySelector('.dec-list').innerHTML = list(); draw();
    };
  });
  document.addEventListener('mousedown', e => { if (decPop && !decPop.contains(e.target) && e.target !== $('vp2-decode')) closeDecode(); });

  // LISTEN (v242: ONE RECORDER - Chip, 9 Dec 2026: "The Listener module seems like it's full of caveats. Is there a way
  // to generalize its approach for I/O pins?"). Whatever sets a voltage - a plain pin, a smart pin, a DAC, a breadboard
  // node - reports it to the simulator thread's recorder (BBParts.listenRec), which keeps each one's mean voltage in
  // 1/48000 s boxes. The page asks for what has moved and plays one source's boxes at their real speed (the simulator
  // usually runs slower than real time, so this is a replay), AC-coupled as a speaker is. Both chips alike; an HDMI
  // monitor's decoded sound is a source of its own (it is data, not a voltage).
  let lisPop = null, audio = null;
  const closeListen = () => { if (lisPop) { lisPop.remove(); lisPop = null; } };
  let lisId = 0;
  const askListen = m => new Promise(res => { if (!worker) return res(null); const id = ++lisId; peeks.set('l' + id, r => res(r)); worker.postMessage({ type: 'listen', id, ...m }); setTimeout(() => { if (peeks.delete('l' + id)) res(null); }, 3000); });
  const chg = n => n >= 1e6 ? (n / 1e6).toFixed(1) + ' M' : n >= 1e3 ? Math.round(n / 1e3) + ' k' : n;
  const lisName = k => typeof k === 'number' ? 'P' + k : String(k).replace(/^n:/, '');
  // what can be heard: [{ key, name, n (changes), what }] busiest first - a pin that is on the breadboard is heard at
  // its node (what the pin really is at); not the pins an HDMI monitor reads (their levels are the TMDS bits)
  async function lisSources() {
    const r = await askListen({}), all = (r && r.pins) || [];
    const hdP = [...wins].map(([, W]) => W.hdPins).filter(Boolean), hd = p => hdP.some(q => p >= q[0] && p <= q[1]);
    const onBB = new Set(all.filter(([k]) => /^n:P\d+$/.test(k)).map(([k]) => +String(k).slice(3)));
    return all.filter(([k]) => typeof k === 'number' ? !onBB.has(k) && !hd(k) : !(/^n:P\d+$/.test(k) && hd(+k.slice(3))))
      .map(([k, n, w]) => ({ key: k, name: lisName(k), n, what: typeof k === 'number' ? (w === 'dac' ? 'DAC' : '') : /^n:P\d+$/.test(k) ? 'on the breadboard' : 'node' }))
      .sort((a, b) => (b.what === 'DAC') - (a.what === 'DAC') || b.n - a.n);      // (a DAC first: it is the likeliest sound; then the busiest)
  }
  // one source's last seconds as sound: { buf (-1..1, its mean taken out), rate, seconds, lo, hi (volts), gain }.
  // 3.3 V of swing is full scale; a node that swings more is brought down to fit.
  async function heard(key, seconds) {
    const a = await askListen({ pin: key, seconds });
    if (!a || !a.buf || a.buf.length < 48) return null;
    const buf = a.buf; let mean = 0, lo = Infinity, hi = -Infinity; for (const v of buf) { mean += v; if (v < lo) lo = v; if (v > hi) hi = v; } mean /= buf.length;
    let g = 2 / 3.3; const pk = Math.max(hi - mean, mean - lo); if (pk * g > 1) g = 1 / pk;
    for (let i = 0; i < buf.length; i++) buf[i] = (buf[i] - mean) * g;
    return { buf, rate: a.rate, seconds: a.seconds, lo, hi, mean, gain: g };
  }
  const renderDac = (pin, seconds) => heard(pin, seconds);      // (the name the tests and the assistant know)
  async function playAvg(pop, key, sec) {
    const note = pop.querySelector('.lis-note'), a = await heard(key, sec), nm = lisName(key);
    if (!a) { note.textContent = 'Not enough recorded there yet.'; return; }
    if (a.hi - a.lo < 3e-4) { note.textContent = `${nm} was steady over that time (${a.mean.toFixed(2)} V): nothing to hear.`; return; }
    const err = await playBufs(pop, [a.buf], a.rate);
    note.textContent = err ? 'This browser would not play sound here: ' + err : `Playing ${a.seconds.toFixed(3)} s of ${nm}: ${a.lo.toFixed(2)} V to ${a.hi.toFixed(2)} V.`;
  }
  $('vp2-listen').addEventListener('click', async () => {
    if (lisPop) return closeListen();
    const pop = lisPop = document.createElement('div'); lisPop.className = 'vp2-analog vp2-decode'; document.body.append(lisPop);
    const place = () => { const r = $('vp2-listen').getBoundingClientRect(), pr = pop.getBoundingClientRect(); pop.style.left = Math.max(8, Math.min(window.innerWidth - pr.width - 8, r.left)) + 'px'; pop.style.top = Math.max(8, r.top - pr.height - 6) + 'px'; };
    const build = srcs => {
      const hdmis = [...wins].filter(([, W]) => W.au && W.au.n).map(([id, W]) => [id, W.el.querySelector('.mon-title').textContent.replace(/\s+/g, ' ')]);   // (HDMI monitors that decoded sound)
      pop.innerHTML = `<div class="vp2-analog-head">Listen <button class="x" title="Close">✕</button></div>` + (srcs === null ? `<div class="dim">Looking…</div>` : srcs.length || hdmis.length
        ? `<div class="vp2-analog-row">Source <select id="lis-pin">${hdmis.map(([id, t]) => `<option value="h:${id}">${esc(t)}</option>`).join('')}${srcs.map((s, i) => `<option value="${i}">${esc(s.name)}${s.what ? ' · ' + s.what : ''} · ${chg(s.n)} changes</option>`).join('')}</select> last <select id="lis-sec"><option value="0.5">0.5 s</option><option value="2" selected>2 s</option><option value="10">10 s</option></select> <button class="play">▶ Play</button><button class="stop">■</button></div><div class="vp2-analog-row dim lis-note">Any pin or breadboard node, as a speaker would make of its voltage: a DAC's levels, or a switching pin averaged (PWM, duty mode).</div>`
        : `<div class="dim">Nothing to hear yet: run a program that drives a DAC pin, or switches a pin fast (PWM).</div>`);
      place();
      pop.querySelector('.x').onclick = closeListen;
      const play = pop.querySelector('.play'); if (!play) return;
      play.onclick = async () => {
        const note = pop.querySelector('.lis-note'), which = pop.querySelector('#lis-pin').value, sec = +pop.querySelector('#lis-sec').value;
        if (which.startsWith('h:')) {                  // an HDMI monitor's decoded sound (stereo, at its own rate)
          const a = hdmiAudio(which.slice(2), sec); if (!a) { note.textContent = 'No sound decoded there yet.'; return; }
          const err = await playBufs(pop, [a.L, a.R], a.rate);
          note.textContent = err ? 'This browser would not play sound here: ' + err : `Playing ${a.seconds.toFixed(3)} s of the HDMI sound (${a.rate} Hz, stereo).`;
          return;
        }
        return playAvg(pop, srcs[+which].key, sec);
      };
      pop.querySelector('.stop').onclick = () => { if (pop._src) try { pop._src.stop(); } catch {} };
    };
    build(null);                                     // (there at once; the thread's answer fills it a moment later)
    const srcs = await lisSources(); if (lisPop === pop) build(srcs);
  });
  document.addEventListener('mousedown', e => { if (lisPop && !lisPop.contains(e.target) && e.target !== $('vp2-listen')) closeListen(); });

  // VGA monitor: the worker builds frames from the R/G/B and sync pins; shown in a floating window
  // ── video monitors: several at once, a window each. HDMI and the colour-space converter's VGA / component video
  // are found by themselves; others (VGA from pins: DACs or digital, component from DACs) are set up by hand in
  // Monitor… and kept between visits.
  let monCfgs = [];
  try { monCfgs = JSON.parse(localStorage.getItem('spin2.monitors') || 'null') || []; const old = JSON.parse(localStorage.getItem('spin2.monitor') || 'null'); if (!monCfgs.length && old) monCfgs = [{ ...old, id: 'hand0' }]; } catch { monCfgs = []; }
  // (v219) the P1 has its own kinds, made from its video generator's pins (src/p1mon.js): 'p1vga' - V, H and two bits each
  // of blue, green, red; 'p1comp' - composite on three pins. One list holds both chips' setups; each worker gets its own.
  const isP1Cfg = c => c.kind === 'p1vga' || c.kind === 'p1comp';
  const monP1 = () => (st && !st.halted ? st.chip === 'p1' : document.body.dataset.chip === 'p1');      // (the run's chip while one is on, else the top file's)
  const P1_AUTO = /^p1(vga|comp)\d$/;
  // a run starting for the other chip: its monitors' windows go (the setups stay for its next run)
  function monChip(p1) { for (const [id, W] of [...wins]) { const c = monCfgs.find(c => c.id === id); if (c ? isP1Cfg(c) !== p1 : P1_AUTO.test(id) !== p1) { W.el.remove(); wins.delete(id); } } }
  const wins = new Map();                      // id -> { el, cv, info, zoom, wantW }
  let closedRun = new Set();                   // monitors found by themselves and closed in this run
  let found = [];                              // the monitors the worker has, for Monitor… (from the state reports)
  // the picture's size: 0 = fit the window, 1-4 = that many screen (device) pixels per picture pixel, exactly. Until
  // the person picks one (kept between visits) a picture starts at 1× if that leaves most of the screen free.
  let monChoice = null;
  try { const z = localStorage.getItem('spin2.monitorZoomChoice'); if (z !== null) monChoice = +z; } catch {}
  function choose(k) { monChoice = k; try { localStorage.setItem('spin2.monitorZoomChoice', String(k)); } catch {} }
  // Crop: show only the picture, not the blanking (porches, syncs and a TV's borders); kept between visits
  let monCrop = false;
  try { monCrop = localStorage.getItem('spin2.monitorCrop') === '1'; } catch {}
  let monZ = 40;
  function monitorWindow(id) {
    let W = wins.get(id);
    if (W) return W;
    const el = document.createElement('div'); el.className = 'vp2-monwin';
    el.innerHTML = `<div class="vp2-analog-head"><span class="mon-title">Monitor</span><span class="dim mon-info"></span>` +
      `<span class="mon-zoom"><button class="mon-crop" title="Crop: show only the picture, without the blanking around it (the porches and syncs; for NTSC and PAL, the standard's active picture)">Crop</button>${[1, 2, 3, 4].map(k => `<button data-k="${k}" title="${k} screen pixel${k > 1 ? 's' : ''} per picture pixel (resizing the window by hand goes back to fitting)">${k}×</button>`).join('')}</span>` +
      `<button class="x" title="Close this monitor">✕</button></div><div class="mon-view"><canvas width="640" height="480"></canvas><div class="mon-nosig" hidden></div></div>` +
      `<div class="mon-audio" hidden><span class="mon-au-text"></span><span class="grow"></span><select class="mon-au-sec" title="How much of the decoded sound to play (the newest)"><option value="0.5">0.5 s</option><option value="2" selected>2 s</option><option value="10">10 s</option><option value="60">all</option></select><button class="mon-au-play" title="Play the sound decoded from the HDMI data islands, at its real speed">▶ Play</button><button class="mon-au-stop" title="Stop">■</button></div>`;
    const n = wins.size; el.style.top = (70 + 34 * n) + 'px'; el.style.right = (24 + 34 * n) + 'px';   // (each new one a step down and left)
    document.body.append(el);
    W = { id, el, cv: el.querySelector('canvas'), view: el.querySelector('.mon-view'), info: el.querySelector('.mon-info'), zoom: monChoice ?? 0, wantW: 0, crop: monCrop, last: null, seen: null };
    wins.set(id, W);
    window.spin2front(el);
    el.querySelector('.mon-crop').classList.toggle('on', W.crop);
    el.querySelector('.mon-zoom').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.classList.contains('mon-crop')) { W.crop = !W.crop; monCrop = W.crop; try { localStorage.setItem('spin2.monitorCrop', W.crop ? '1' : '0'); } catch {} b.classList.toggle('on', W.crop); render(W); return; }
      const k = +b.dataset.k; W.zoom = W.zoom === k ? 0 : k; choose(W.zoom); applyZoom(W);
    });
    // a drag of the window's corner cancels the exact 1×-4× size (its size also changes with the title or picture: those don't count)
    let handDrag = false;
    el.addEventListener('pointerdown', e => { const r = el.getBoundingClientRect(); handDrag = e.clientX > r.right - 20 && e.clientY > r.bottom - 20; });
    window.addEventListener('pointerup', () => setTimeout(() => { handDrag = false; }, 50));
    if (window.ResizeObserver) new ResizeObserver(() => {
      if (!W.zoom || !handDrag) return;
      if (Math.abs(el.offsetWidth - W.wantW) > 3) { W.zoom = 0; W.wantW = 0; choose(0); applyZoom(W); }   // (keeps the size the hand gave it)
    }).observe(el);
    el.querySelector('.x').onclick = () => closeMonitor(id);
    el.querySelector('.mon-au-play').onclick = async () => {
      const a = hdmiAudio(id, +el.querySelector('.mon-au-sec').value); if (!a) return;
      const err = await playBufs(W, [a.L, a.R], a.rate);
      W.auNote = err ? 'This browser would not play sound here: ' + err : `playing ${a.seconds.toFixed(2)} s`; renderAudio(W);
    };
    el.querySelector('.mon-au-stop').onclick = () => { if (W._src) try { W._src.stop(); } catch {} W.auNote = ''; renderAudio(W); };
    // a left drag anywhere on the window moves it (not on its buttons, its scroll bars or the resize corner); some of
    // it always stays on screen to grab
    let dx = 0, dy = 0, drag = false;
    el.addEventListener('mousedown', e => {
      window.spin2front(el);
      if (e.button !== 0 || e.target.closest('button') || e.target.closest('select')) return;
      const r = el.getBoundingClientRect();
      if (e.clientX > r.right - 20 && e.clientY > r.bottom - 20) return;
      const v = W.view, vr = v.getBoundingClientRect();
      if (v.contains(e.target) && (e.clientX >= vr.left + v.clientWidth || e.clientY >= vr.top + v.clientHeight)) return;
      drag = true; dx = e.clientX - r.left; dy = e.clientY - r.top; e.preventDefault();
    });
    window.addEventListener('mousemove', e => {
      if (!drag) return;
      const w = el.offsetWidth, h = el.offsetHeight;
      el.style.left = Math.max(60 - w, Math.min(window.innerWidth - 60, e.clientX - dx)) + 'px';
      el.style.top = Math.max(40 - h, Math.min(window.innerHeight - 40, e.clientY - dy)) + 'px'; el.style.right = 'auto';
    });
    window.addEventListener('mouseup', () => { drag = false; });
    applyZoom(W);
    return W;
  }
  function closeMonitor(id) {
    const W = wins.get(id); if (W) { W.el.remove(); wins.delete(id); }
    const hand = monCfgs.findIndex(c => c.id === id);
    if (hand >= 0) setMonitors(monCfgs.filter(c => c.id !== id)); else closedRun.add(id);
  }
  function applyZoom(W) {
    const { el, cv } = W, dpr = window.devicePixelRatio || 1;
    for (const b of el.querySelectorAll('.mon-zoom button[data-k]')) b.classList.toggle('on', +b.dataset.k === W.zoom);
    if (!W.zoom) { cv.style.width = ''; cv.style.height = ''; el.classList.remove('exact'); if (W.wantW) { el.style.width = ''; W.wantW = 0; } return; }
    cv.style.width = cv.width * W.zoom / dpr + 'px'; cv.style.height = cv.height * W.zoom / dpr + 'px';
    el.classList.add('exact'); el.style.width = 'min-content';      /* (v221-pre1) as wide as the picture: the title bar wraps to fit it (it was 'auto', so a long title bar set the width) */
    W.wantW = el.offsetWidth;
  }
  function setMonitors(list) {
    monCfgs = list.map((c, i) => ({ ...c, id: c.id || 'hand' + Date.now().toString(36) + i }));
    try { localStorage.setItem('spin2.monitors', JSON.stringify(monCfgs)); localStorage.removeItem('spin2.monitor'); } catch {}
    if (worker && st && !st.halted) worker.postMessage({ type: 'monitor', cfgs: monCfgs.filter(c => isP1Cfg(c) === (workerKind === 'p1')) });
    for (const [id, W] of wins) if (id.startsWith('hand') && !monCfgs.some(c => c.id === id)) { W.el.remove(); wins.delete(id); }
    for (const c of monCfgs) { if (isP1Cfg(c) !== monP1()) continue; const W = monitorWindow(c.id); if (!W.cv.dataset.shown) { W.el.querySelector('.mon-title').textContent = handTitle(c); W.info.textContent = 'waiting for V sync…'; } }
  }
  const handTitle = c => c.kind === 'p1vga' ? `VGA monitor  (V P${c.v}, H P${c.h}, B P${c.b0} P${c.b1}, G P${c.g0} P${c.g1}, R P${c.r0} P${c.r1})` : c.kind === 'p1comp' ? `${(c.std || 'auto') === 'auto' ? 'Composite' : c.std.toUpperCase()} monitor  (P${c.p0} P${c.p1} P${c.p2}${c.p3 !== undefined ? ' P' + c.p3 + ', composite on a 4-bit DAC' : ', composite'})` : c.kind === 'composite' ? `${(c.std || 'auto') === 'auto' ? 'Composite' : c.std.toUpperCase()} monitor  (P${c.pin}, composite)` : c.kind === 'ypbpr' ? `Component monitor  (Y P${c.y} Pb P${c.pb} Pr P${c.pr})` : `VGA monitor  (H P${c.h} V P${c.v}, R G B P${c.r} P${c.g} P${c.b})`;
  function showFrame(m) {
    const id = m.id || 'hand0';
    if (closedRun.has(id) || (!m.auto && !monCfgs.some(c => c.id === id))) return;
    const W = monitorWindow(id), { el } = W;
    el.dataset.kind = m.hdmi ? 'hdmi' : m.auto ? 'auto' : '';
    if (m.title) el.querySelector('.mon-title').textContent = m.title;
    el.querySelector('.mon-crop').hidden = !!m.hdmi;              // (HDMI pictures have no blanking in them)
    if (!W.last || W.last.w !== m.w || W.last.h !== m.h) W.seen = null;
    if (!m.hdmi && !m.active) W.seen = litBox(m.img, m.w, m.h, W.seen);
    W.last = m;
    if (m.hdmi) { W.hdPins = m.pins || null; addAudio(W, m.audio); }
    render(W);
  }
  // HDMI sound (v122): the worker's monitor decodes the data islands (p2sim-worker.js hdRaw / hdPacket) and sends each
  // frame's samples; a window keeps the last minute of them (W.au.chunks: { at: seconds of the first, L, R }) and what
  // is known of the stream (W.au.info). A run started again begins its times again: the
  // chunks kept from after a new one's time are dropped.
  function addAudio(W, a) {
    if (!a) { if (W.au && !W.last.nosig) return; W.au = null; renderAudio(W); return; }
    const au = W.au || (W.au = { chunks: [], n: 0, info: null });
    if (a.L.length) {
      while (au.chunks.length && au.chunks[au.chunks.length - 1].at >= a.at) au.n -= au.chunks.pop().L.length;
      au.chunks.push({ at: a.at, L: a.L, R: a.R }); au.n += a.L.length;
      while (au.chunks.length > 1 && au.n - au.chunks[0].L.length >= 60 * (a.rate || 48000)) au.n -= au.chunks.shift().L.length;
    }
    au.info = a;
    renderAudio(W);
  }
  function renderAudio(W) {
    const row = W.el.querySelector('.mon-audio'), au = W.au, a = au && au.info;
    row.hidden = !a; if (!a) return;
    const bad = Object.values(a.bad).reduce((x, y) => x + y, 0), pk = a.packets, nPk = Object.values(pk).reduce((x, y) => x + y, 0);
    const has = pk.audio > 0, khz = a.rate ? (a.rate / 1000).toFixed(a.rate % 1000 ? 1 : 0) + ' kHz' : 'rate unknown';
    const off = a.acrRate && a.measured && Math.abs(a.measured / a.acrRate - 1) > 0.01;
    const parts = has ? [`♪ ${khz}`, `${a.bits ? a.bits + '-bit ' : ''}${a.layout ? '8-channel layout (front pair)' : 'stereo'}${a.pcm ? ' PCM' : ' (not PCM)'}`, a.N ? `N ${a.N}, CTS ${a.CTS}` : 'no audio clock packet', `${(au.n / (a.rate || 48000)).toFixed(2)} s decoded`]
      : [`data islands: ${nPk} packet${nPk === 1 ? '' : 's'}, no audio samples`];
    if (off) parts.push(`⚠ samples arrive at ${(a.measured / 1000).toFixed(2)} kHz`);
    if (bad) parts.push(`⚠ ${bad} bad`);
    if (W.auNote) parts.push(W.auNote);
    const t = row.querySelector('.mon-au-text'); t.textContent = parts.join(' · '); t.classList.toggle('warn', !!(bad || off));
    row.title = `HDMI data islands: ${a.islands}\nPackets: ${pk.audio} audio sample, ${pk.acr} audio clock (N / CTS), ${pk.avi} AVI InfoFrame, ${pk.aif} Audio InfoFrame, ${pk.gcp} general control, ${pk.nul} null, ${pk.other} other` +
      `\nSample rate: ${a.acrRate ? a.acrRate.toFixed(1) + ' Hz from N / CTS' : 'no N / CTS'}; ${a.fsCs ? a.fsCs + ' Hz in the channel status' : 'no channel status yet'}; ${a.measured ? a.measured.toFixed(1) + ' Hz counted' : 'not counted yet'}` +
      (a.vic !== null ? `\nAVI InfoFrame: video code ${a.vic}` : '') + (a.channels ? `\nAudio InfoFrame: ${a.channels} channels` : '') +
      `\nErrors: ${a.bad.header} header check, ${a.bad.sub} subpacket check, ${a.bad.parity} sample parity, ${a.bad.symbol} not a TERC4 symbol, ${a.bad.frame} island cut short, ${a.bad.preamble} without its preamble`;
    for (const b of row.querySelectorAll('button, select')) b.hidden = !has || !au.n;
  }
  // the newest `seconds` of a monitor's decoded sound: { L, R, rate, seconds } or null
  function hdmiAudio(id, seconds) {
    const W = wins.get(id), au = W && W.au; if (!au || !au.n || !au.info) return null;
    const rate = au.info.rate || 48000, n = Math.min(au.n, Math.max(1, Math.round(seconds * rate))), L = new Float32Array(n), R = new Float32Array(n);
    let o = n;
    for (let k = au.chunks.length - 1; k >= 0 && o > 0; k--) { const c = au.chunks[k], take = Math.min(o, c.L.length); L.set(c.L.subarray(c.L.length - take), o - take); R.set(c.R.subarray(c.R.length - take), o - take); o -= take; }
    return { L, R, rate, seconds: n / rate };
  }
  // play channels at a rate (the Listen window and the HDMI monitors); the source is kept on `holder` to stop it. → an error's text, or ''
  async function playBufs(holder, chans, rate) {
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') await audio.resume();
      const ab = audio.createBuffer(chans.length, chans[0].length, rate); chans.forEach((c, i) => ab.copyToChannel(c, i));
      if (holder._src) try { holder._src.stop(); } catch {}
      const src = audio.createBufferSource(); src.buffer = ab; const g = audio.createGain(); g.gain.value = 0.5; src.connect(g); g.connect(audio.destination); src.start();
      holder._src = src; return '';
    } catch (e) { return String(e && e.message || e); }
  }
  // the part of the frames that has shown anything but black so far (the blanking around a VGA or component picture is black):
  // { x, y, w, h }, grown from `box`, or null
  function litBox(img, w, h, box) {
    let x0 = box ? box.x : w, x1 = box ? box.x + box.w - 1 : -1, y0 = box ? box.y : h, y1 = box ? box.y + box.h - 1 : -1;
    const lit = (x, y) => { const o = (y * w + x) * 4; return img[o] + img[o + 1] + img[o + 2] > 30; };
    for (let y = 0; y < h; y++) {
      let a = -1; for (let x = 0; x < w; x++) if (lit(x, y)) { a = x; break; }
      if (a < 0) continue;
      let b = a; for (let x = w - 1; x > Math.max(a, x1); x--) if (lit(x, y)) { b = x; break; }
      x0 = Math.min(x0, a); x1 = Math.max(x1, b); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  }
  // draw a window's last frame, whole or cropped
  function render(W) {
    const m = W.last; if (!m) return;
    const { cv } = W, full = { x: 0, y: 0, w: m.w, h: m.h };
    const r = W.crop && !m.hdmi ? m.active || W.seen || full : full;
    if (cv.width !== r.w || cv.height !== r.h) {
      cv.width = r.w; cv.height = r.h;
      if (monChoice === null) { const dpr = window.devicePixelRatio || 1; W.zoom = cv.width / dpr <= window.innerWidth * 0.75 && cv.height / dpr <= window.innerHeight * 0.75 ? 1 : 0; }
      applyZoom(W);
    }
    cv.dataset.shown = '1';
    cv.getContext('2d').putImageData(new ImageData(m.img, m.w, m.h), -r.x, -r.y, r.x, r.y, r.w, r.h);
    W.info.textContent = `frame ${m.frames} · ${r === full ? `${m.w} × ${m.h}` : `${r.w} × ${r.h} of ${m.w} × ${m.h}`} · ${m.seconds.toFixed(3)} s`;
    // (v128) HDMI characters that were not 10 clocks long: a real display loses the character, and its clock a beat
    if (m.hdmi && m.mistimed) {
      const mt = m.mistimed, txt = `${mt.n} character${mt.n > 1 ? 's' : ''} not 10 clocks long (the first ${mt.dt} clocks, at ${mt.at.toFixed(3)} s)`;
      W.info.textContent += ` · ⚠ ${txt}`; W.info.title = 'The HDMI encoder sends 10 bits a sample, one a clock. A driver that sends only XCONT lets the streamer\'s phase drift until a sample comes a clock early: begin each line with XZERO.';
      if (!W.mist) { W.mist = true; build.setStatus(`⚠ HDMI monitor: ${txt}. Begin each scan line with XZERO: XCONT alone lets the streamer's phase drift.`, 'err'); }
    } else if (m.hdmi) { W.mist = false; W.info.title = ''; }
    // HDMI streaming to pins that can't carry it (p2sim.js hdmiPinsProblem): "No signal" and why, once in the status bar too
    const ns = W.el.querySelector('.mon-nosig');
    ns.hidden = !m.nosig; W.view.classList.toggle('nosig', !!m.nosig);
    if (m.nosig) {
      ns.innerHTML = `<b>No signal</b><span>The streamer is sending HDMI, but the pins can't carry it:</span><span>${esc(m.nosig)}</span>`;
      if (W.nosig !== m.nosig) build.setStatus(`⚠ HDMI monitor: no signal. ${m.nosig}`, 'err');
    }
    W.nosig = m.nosig || null;
    lastCanvas = cv;
  }
  let lastCanvas = null;
  // (v261, lanes 3 and 4 both mended this box - the robot's finding, rules A, C and M; lane 1 merged them) ONE MONITORS BOX: lane 4's toggle and number reader, lane 3's place
  // (beside the button when there is no room above it).
  $('vp2-monitor').addEventListener('click', () => {
    if (decPop) closeDecode();
    // (lane 4, STYLE-GUIDE 11 A and M) a second press on Monitor… shuts its list, as it does Decode's and Listen's - each press had laid another list over the last
    { const old = document.querySelector('.vp2-monpop'); if (old) { old.remove(); return; } }
    const p1 = monP1();
    const box = document.createElement('div'); box.className = 'vp2-analog vp2-decode vp2-monpop';
    const num = (id, v) => `<input id="${id}" type="text" inputmode="numeric" spellcheck="false" autocomplete="off" value="${v}" style="width:46px">`;      // (lane 4, K: as Decode's - 12, $C, 0xC, %1100)
    const list = () => {
      const auto = found.filter(f => f.auto && P1_AUTO.test(f.id) === p1), rows = [];
      for (const f of auto) rows.push(`<div class="vp2-analog-row"><span>${esc(f.title)}</span><span class="grow"></span><button data-show="${f.id}">${closedRun.has(f.id) ? 'Show' : wins.has(f.id) ? 'Shown' : 'Show'}</button></div>`);
      if (!auto.length) rows.push(p1 ? '<div class="dim">None found yet: a cog whose video generator is on (VCFG\'s VMode: VGA or composite) with its pins as outputs shows up here by itself while the program runs - VGA as the Demo Board wires the pin group, composite on the three baseband pins. A TV signal the program makes itself on a 4-bit DAC (four pins in VGA mode, one cog or several taking turns) is told from the signal, about a frame after it starts.</div>'
        : '<div class="dim">None found yet: HDMI (SETCMOD #$100) and a colour-space converter\'s VGA, component, NTSC or PAL video (SETCMOD %01 / %10 / %11) show up here by themselves while the program runs.</div>');
      const hand = monCfgs.filter(c => isP1Cfg(c) === p1).map(c => `<div class="vp2-analog-row"><span>${esc(handTitle(c))}${c.digital ? ', digital' : ''}</span><span class="grow"></span><button data-del="${c.id}" title="Remove">✕</button></div>`).join('');
      return `<div class="vp2-mon-sub">Found by themselves</div>${rows.join('')}<div class="vp2-mon-sub">Set up by hand</div>${hand || '<div class="dim">None.</div>'}`;
    };
    box.innerHTML = `<div class="vp2-analog-head">Monitors <button class="x" title="Close">✕</button></div><div class="mon-list"></div>
      <div class="vp2-mon-sub">Add a monitor</div>` + (p1 ? `
      <div class="vp2-analog-row"><select id="mon-kind"><option value="p1vga">VGA: V and H sync, two bits each of blue, green, red</option><option value="p1comp">TV: composite on three pins (a 3-bit DAC)</option><option value="p1dac">TV: composite on four pins (a 4-bit DAC)</option></select></div>
      <div class="vp2-analog-row mon-p1vga">V ${num('mon-v', 16)} H ${num('mon-h', 17)} B ${num('mon-b0', 18)}${num('mon-b1', 19)} G ${num('mon-g0', 20)}${num('mon-g1', 21)} R ${num('mon-r0', 22)}${num('mon-r1', 23)}</div>
      <div class="vp2-analog-row mon-p1vga"><span class="dim">As the Demo Board wires them: a colour byte %RRGGBBHV on P16..P23 (each colour's low bit first here).</span></div>
      <div class="vp2-analog-row mon-p1comp" hidden>pins ${num('mon-p0', 12)}${num('mon-p1', 13)}${num('mon-p2', 14)} standard <select id="mon-std"><option value="auto">auto</option><option value="ntsc">NTSC</option><option value="pal">PAL</option><option value="pal-m">PAL-M</option><option value="ntsc-4.43">NTSC-4.43</option></select></div>
      <div class="vp2-analog-row mon-p1comp" hidden><span class="dim">Lowest bit first: the Demo Board's P12..P14 through 1.1 k, 560 and 270 ohm. auto: the subcarrier is the video generator's (PLLA / 16).</span></div>
      <div class="vp2-analog-row mon-p1dac" hidden>pins ${num('mon-d0', 0)}${num('mon-d1', 1)}${num('mon-d2', 2)}${num('mon-d3', 3)} standard <select id="mon-dstd"><option value="auto">auto</option><option value="ntsc">NTSC</option><option value="pal">PAL</option><option value="pal-m">PAL-M</option><option value="ntsc-4.43">NTSC-4.43</option></select></div>
      <div class="vp2-analog-row mon-p1dac" hidden><span class="dim">Lowest bit first, through 2.2 k, 1.1 k, 560 and 270 ohm: level 0 is sync, 4 black, 14 white. The program makes the whole signal, colour included (VGA mode, one cog or several taking turns). auto: NTSC or PAL from the burst's own frequency.</span></div>` : `
      <div class="vp2-analog-row"><select id="mon-kind"><option value="vga">VGA: R G B on DACs, H V sync</option><option value="vgad">VGA: R G B digital pins, H V sync</option><option value="ypbpr">Component: Y Pb Pr on DACs, sync on Y</option><option value="composite">Composite: NTSC / PAL on a DAC pin</option></select></div>
      <div class="vp2-analog-row mon-vga">R ${num('mon-r', 0)} G ${num('mon-g', 1)} B ${num('mon-b', 2)} H ${num('mon-h', 4)} V ${num('mon-v', 3)}</div>
      <div class="vp2-analog-row mon-ypbpr" hidden>Y ${num('mon-y', 3)} Pb ${num('mon-pb', 2)} Pr ${num('mon-pr', 1)}</div>
      <div class="vp2-analog-row mon-comp" hidden>pin ${num('mon-pin', 0)} standard <select id="mon-std"><option value="auto">auto</option><option value="ntsc">NTSC</option><option value="pal">PAL</option><option value="pal-m">PAL-M</option><option value="ntsc-4.43">NTSC-4.43</option></select>
        <span class="dim">auto: from the colour-space converter's subcarrier, or the line count</span></div>`) + `
      <div class="vp2-analog-row"><button class="add" title="Add a monitor on these pins: it opens a window of its own">Add</button><span class="dim">Each opens its own window; lines run sync to sync, blanking included.</span></div>`;
    document.body.append(box);
    const redraw = () => { box.querySelector('.mon-list').innerHTML = list(); };
    redraw();
    // (lane 3: above its button when there is room - else BESIDE it. Pushed down from the page's top it lay over the very button that opened it: a P1's box is the taller one)
    const r = $('vp2-monitor').getBoundingClientRect(), pr = box.getBoundingClientRect(), above = r.top - pr.height - 6 >= 8;
    box.style.left = Math.max(8, Math.min(window.innerWidth - pr.width - 8, above ? r.left : r.right + 6)) + 'px'; box.style.top = (above ? r.top - pr.height - 6 : Math.max(8, Math.min(window.innerHeight - pr.height - 8, r.top))) + 'px';
    let ok = true;      // (lane 4, K: a pin that cannot be read, or is none of the chip's, marks its field at Add and no monitor is added - it was taken as 0, or as the last pin)
    const close = () => box.remove(), q = id => { const S = window.spin2still, top = p1 ? 31 : 63, i = box.querySelector('#' + id), v = S.num(i.value), good = v !== null && v >= 0 && v <= top;
      S.bad(i, good ? '' : v === null ? S.NOTNUM : `A pin: 0 to ${top}`); if (!good) ok = false; return good ? v : 0; };
    box.addEventListener('input', ev => { if (ev.target.matches && ev.target.matches('input[type="text"]')) window.spin2still.bad(ev.target, ''); });
    box.querySelector('.x').onclick = close;
    const kindSel = box.querySelector('#mon-kind');
    kindSel.onchange = () => { const k = kindSel.value;
      if (p1) { for (const el of box.querySelectorAll('.mon-p1vga')) el.hidden = k !== 'p1vga'; for (const el of box.querySelectorAll('.mon-p1comp')) el.hidden = k !== 'p1comp'; for (const el of box.querySelectorAll('.mon-p1dac')) el.hidden = k !== 'p1dac'; return; }
      box.querySelector('.mon-vga').hidden = k === 'ypbpr' || k === 'composite'; box.querySelector('.mon-ypbpr').hidden = k !== 'ypbpr'; box.querySelector('.mon-comp').hidden = k !== 'composite'; };
    box.querySelector('.mon-list').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.del) { closeMonitor(b.dataset.del); redraw(); }
      if (b.dataset.show) { closedRun.delete(b.dataset.show); redraw(); }
    });
    box.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches && e.target.matches('input[type="text"]') && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); box.querySelector('.add').click(); } });      // (lane 4, J and K: Enter in a field is Add, as in Decode)
    box.querySelector('.add').onclick = () => {
      const k = kindSel.value; ok = true;
      const cfg = k === 'p1vga' ? { kind: 'p1vga', v: q('mon-v'), h: q('mon-h'), b0: q('mon-b0'), b1: q('mon-b1'), g0: q('mon-g0'), g1: q('mon-g1'), r0: q('mon-r0'), r1: q('mon-r1') }
        : k === 'p1comp' ? { kind: 'p1comp', p0: q('mon-p0'), p1: q('mon-p1'), p2: q('mon-p2'), std: box.querySelector('#mon-std').value }
        : k === 'p1dac' ? { kind: 'p1comp', p0: q('mon-d0'), p1: q('mon-d1'), p2: q('mon-d2'), p3: q('mon-d3'), std: box.querySelector('#mon-dstd').value }
        : k === 'composite' ? { kind: 'composite', pin: q('mon-pin'), std: box.querySelector('#mon-std').value } : k === 'ypbpr' ? { kind: 'ypbpr', y: q('mon-y'), pb: q('mon-pb'), pr: q('mon-pr') } : { r: q('mon-r'), g: q('mon-g'), b: q('mon-b'), h: q('mon-h'), v: q('mon-v'), digital: k === 'vgad' };
      if (!ok) return;
      setMonitors(monCfgs.concat([cfg])); redraw();
    };
  });
  const esc = t => String(t).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

  // profiling: clocks per source line, drawn beside the code
  const profBox = $('vp2-prof'), profReset = $('vp2-prof-reset');
  profBox.addEventListener('change', () => { profReset.hidden = !profBox.checked; if (worker && st) worker.postMessage({ type: 'profile', on: profBox.checked }); if (!profBox.checked) { setProfiles(null); if (window.spin2map && window.spin2map.profile) window.spin2map.profile(null); } });
  profReset.addEventListener('click', () => { if (worker && st) worker.postMessage({ type: 'profileReset' }); });
  const kfmt = n => n >= 1e9 ? (n / 1e9).toFixed(2) + 'G' : n >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : n >= 1e4 ? (n / 1e3).toFixed(1) + 'k' : String(Math.round(n));
  const tfmt = t => t >= 1 ? t.toFixed(t >= 100 ? 0 : t >= 10 ? 1 : 2) + ' s' : t >= 1e-3 ? (t * 1e3).toPrecision(3) + ' ms' : t >= 1e-6 ? (t * 1e6).toPrecision(3) + ' \u00b5s' : Math.round(t * 1e9) + ' ns';
  // the text of a file of the profile, as it stands in its tab (the blocks' totals go by its indentation)
  const profText = file => { if (proj()) { const d = proj().docs.find(d => proj().compileName(d) === file); return d ? d.buf.lines : null; } return file === simTop ? ed.buf.lines : null; };
  let profOpsSet = null; const profOps2 = () => profOpsSet || (profOpsSet = new Set((typeof P2_OPCODES !== 'undefined' ? P2_OPCODES : []).map(o => String(o.name || o[0] || '').toUpperCase())));
  // (v248: the P1's instructions - a DAT line that begins with one at the left edge is not a label)
  const P1_OPS = new Set('ABS ABSNEG ADD ADDABS ADDS ADDSX ADDX AND ANDN CALL CLKSET CMP CMPS CMPSUB CMPSX CMPX COGID COGINIT COGSTOP DJNZ HUBOP JMP JMPRET LOCKCLR LOCKNEW LOCKRET LOCKSET MAX MAXS MIN MINS MOV MOVD MOVI MOVS MUXC MUXNC MUXNZ MUXZ NEG NEGC NEGNC NEGNZ NEGZ NOP OR RCL RCR RDBYTE RDLONG RDWORD RET REV ROL ROR SAR SHL SHR SUB SUBABS SUBS SUBSX SUBX SUMC SUMNC SUMNZ SUMZ TEST TESTN TJNZ TJZ WAITCNT WAITPEQ WAITPNE WAITVID WRBYTE WRLONG WRWORD XOR'.split(' '));
  const profOps = () => (st && st.chip === 'p1' ? P1_OPS : profOps2());
  let lastProf = null;
  function showProfile(pr) {
    lastProf = pr;
    if (window.spin2map && window.spin2map.profile) window.spin2map.profile(profBox.checked && pr && current() ? pr : null);      // (v260-pre5: the app map's figures)
    if (!profBox.checked || !pr || !current()) { setProfiles(null); return; }
    let total = 0; for (const l of pr.lines) total += l[2];      // share of the clocks spent on the program's own lines (not boot / ROM)
    const byFile = new Map(), freq = pr.freq || 0;
    const pc = p => (p < 10 ? p.toFixed(1) : Math.round(p)) + '%';
    for (const [file, line, clk, n, wait, hits] of pr.lines) {
      const m = byFile.get(file) || byFile.set(file, new Map()).get(file);
      const pct = total ? 100 * clk / total : 0;
      // (v247) the time the clocks are at the chip's clock frequency, and the hits - the times the line was come to - where it said "instr"
      m.set(line - 1, { pct, clocks: clk, instrs: n, wait, hits: hits || 0, label: `${pc(pct)} \u00b7 ${freq ? tfmt(clk / freq) + ' \u00b7 ' : ''}${kfmt(clk)} clk \u00b7 ${kfmt(hits || 0)} ${hits === 1 ? 'hit' : 'hits'}` });
    }
    // (v247; Macca, Parallax forum, 11 Dec 2026: "repeat counts 2838 clocks but the inner loop takes much more, I think it
    // should aggregate the counters inside a block (same for methods)" - and for assembly, "a way to aggregate") THE
    // BLOCK'S TOTAL, after the line's own numbers: a line with lines indented under it (REPEAT, IF, CASE ...) has the
    // total of itself and those lines, a PUB / PRI line the total of its method, and in DAT a label that starts at the
    // left edge the total down to the next such label. By the text as it stands: a method called from inside a block
    // is counted where it is written, not where it is called.
    for (const [file, m] of byFile) {
      const L = profText(file); if (!L || !m) continue;
      const n = L.length, own = new Float64Array(n + 1), ind = new Int32Array(n), sec = new Uint8Array(n);      // sec: 1 a method's line, 2 DAT, 0 other
      let cur = 0;
      for (let i = 0; i < n; i++) { const t = L[i], b = /^\s*(?:'|$)/.test(t), h = /^(pub|pri|dat|con|var|obj)\b/i.exec(t);
        if (h) cur = /^p/i.test(h[1]) ? 1 : /^dat/i.test(h[1]) ? 2 : 0;
        sec[i] = cur | (h ? 4 : 0); ind[i] = b ? -1 : t.replace(/\t/g, '        ').search(/\S/);
        own[i + 1] = own[i] + (m.has(i) ? m.get(i).clocks : 0); }
      const sum = (a, b) => own[b + 1] - own[a], put = (i, end, what) => { if (end <= i || sum(i + 1, end) <= 0) return; const c = sum(i, end), e = m.get(i) || m.set(i, { pct: 0, clocks: 0, instrs: 0, wait: 0, hits: 0, label: '' }).get(i);
        e.block = { clocks: c, pct: total ? 100 * c / total : 0, to: end }; e.blockLabel = `${what} ${pc(e.block.pct)} \u00b7 ${freq ? tfmt(c / freq) + ' \u00b7 ' : ''}${kfmt(c)} clk`; };
      const label = t => { const x = /^([A-Za-z_]\w*)\b/.exec(t); return !!x && !/^(if_|_ret_$|org[hf]?$|fit$|res$|long$|word$|byte$|alignl$|alignw$|file$|dat$)/i.test(x[1]) && !profOps().has(x[1].toUpperCase()); };
      for (let i = 0; i < n; i++) {
        if (ind[i] < 0) continue;
        let end = i;
        if ((sec[i] & 3) === 1 && (sec[i] & 4)) { while (end + 1 < n && !(sec[end + 1] & 4)) end++; put(i, end, 'method'); }
        else if ((sec[i] & 3) === 1) { for (let k = i + 1; k < n && !(sec[k] & 4); k++) { if (ind[k] < 0) continue; if (ind[k] > ind[i]) end = k; else break; } put(i, end, 'block'); }
        else if ((sec[i] & 3) === 2 && !(sec[i] & 4) && label(L[i])) { for (let k = i + 1; k < n && !(sec[k] & 4) && !(ind[k] >= 0 && label(L[k])); k++) if (ind[k] >= 0) end = k; put(i, end, 'to next label'); }
      }
    }
    if (proj()) { for (const d of proj().docs) { const k = proj().compileName(d); if (!byFile.has(k)) byFile.set(k, null); } proj().setProfiles(byFile); }
    else ed.setProfile(byFile.get(simTop) || null);
  }
  function setProfiles(v) { if (proj()) proj().setProfiles(new Map(proj().docs.map(d => [proj().compileName(d), v]))); else ed.setProfile(v); }
  // each pin's ADC as on a real chip (P2.setAdcSpread), remembered; applies from the next run
  try { const v = localStorage.getItem('spin2.adcSpread'); if (v === 'chip' || v === 'random') $('vp2-spread').value = v; } catch {}
  $('vp2-spread').addEventListener('change', e => { try { localStorage.setItem('spin2.adcSpread', e.target.value); } catch {} build.setStatus('Pin ADC spread: ' + e.target.selectedOptions[0].textContent + ' (from the next run)', 'ok'); });
  try { if (localStorage.getItem('spin2.timing') === 'ideal') $('vp2-timing').value = 'ideal'; } catch {}
  $('vp2-timing').addEventListener('change', e => { try { localStorage.setItem('spin2.timing', e.target.value); } catch {} build.setStatus('Pin timing: ' + e.target.value + (e.target.value === 'ideal' ? ' (no analog delays)' : ' (as on silicon)') + ', from the next run (Restart)', 'ok'); });
  // the W25Q128JV flash on P61..P58 (v150), remembered; from the next run. Its contents stay from run to run (the worker)
  try { const v = localStorage.getItem('spin2.flash'); if (v === 'real' || v === 'ideal') $('vp2-fln').value = v; } catch {}
  $('vp2-fln').addEventListener('change', e => { try { localStorage.setItem('spin2.flash', e.target.value); } catch {} build.setStatus('Flash: ' + e.target.selectedOptions[0].textContent + ' (from the next run: Restart)', 'ok'); });
  window.spin2flashErase = () => { if (worker) worker.postMessage({ type: 'flashErase' }); };
  // the flash's and the P1 EEPROM's contents to and from files (v182); with or without a run
  const flWant = [], hyWant = [];                       // (read(): the next flashImageOut goes to these, not to a file)
  window.spin2flash = {
    read: () => new Promise(res => { flWant.push(res); sdPost({ type: 'flashGet', full: false }); }),      // the simulated flash up to its last 4 KB page in use
    erase: () => sdPost({ type: 'flashErase' }),
    save: full => sdPost({ type: 'flashGet', full: !!full }),
    load: () => sdPick({ accept: '.bin,.img,.binary,*' }, async list => { const f = list[0]; if (f) sdPost({ type: 'flashImage', bytes: await f.arrayBuffer() }); }),
    put: bytes => sdPost({ type: 'flashImage', bytes: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }),      // (tests, the real-chip tools)
  };
  const eePost = m => { try { if (workerKind !== 'p1' && st && !st.halted) return false; startWorker('p1'); } catch { return false; } worker.postMessage(m, m.bytes ? [m.bytes] : []); return true; };
  let eeWant = null;                                  // (who asked for the contents: a function)
  function eeTake(d) {
    const b = new Uint8Array(d.bytes);
    if (d.loaded) build.setStatus(`EEPROM: image loaded - ${Math.min(d.loaded, 32768).toLocaleString()} bytes${d.loaded > 32768 ? ' (the file is longer than the 32 KB EEPROM: the rest was left out)' : ''}`, 'ok');
    if (d.save) { sdSave(b, 'eeprom.bin'); build.setStatus('EEPROM: 32,768 bytes saved', 'ok'); }
    if (eeWant) { const f = eeWant; eeWant = null; f(b); }
    if (d.loaded && window.spin2eeprom.show && !$('vp2-eeprom-pop').hidden) setTimeout(window.spin2eeprom.show, 0);      // (the open panel follows)
  }
  window.spin2eeprom = {
    save: () => eePost({ type: 'eeprom', save: true }),
    load: () => sdPick({ accept: '.bin,.eeprom,.binary,*' }, async list => { const f = list[0]; if (f) eePost({ type: 'eeprom', bytes: await f.arrayBuffer() }); }),
    put: bytes => eePost({ type: 'eeprom', bytes: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }),
    read: () => new Promise(res => { eeWant = res; if (!eePost({ type: 'eeprom' })) { eeWant = null; res(null); } }),
  };
  // the SD card (v153): what is on it is managed here with or without a run; the worker keeps the card
  try { const v = localStorage.getItem('spin2.sd'); if (v === 'real' || v === 'ideal') $('vp2-sdn').value = v; } catch {}
  try { const v = localStorage.getItem('spin2.sdw'); if (v && [...$('vp2-sdw').options].some(o => o.value === v)) $('vp2-sdw').value = v; } catch {}
  $('vp2-sdw').addEventListener('change', e => { try { localStorage.setItem('spin2.sdw', e.target.value); } catch {} build.setStatus('SD card: ' + e.target.selectedOptions[0].textContent + ' - for the next run.', 'ok'); });
  $('vp2-sdn').addEventListener('change', e => { try { localStorage.setItem('spin2.sd', e.target.value); } catch {} build.setStatus('SD card: ' + e.target.selectedOptions[0].textContent + ' (from the next run: Restart)', 'ok'); });
  // (v258-pre3) A USB KEYBOARD ON A PIN PAIR (RossH: Catalina's VGA HMI reads one). Chips…'s line says which pair, for the next run;
  // its keys go to the simulator as HID usages ('usbKey': one key down / up, typed text, plugged / unplugged)
  try { const v = localStorage.getItem('spin2.usbkbd'); if (v && [...$('vp2-usbk').options].some(o => o.value === v)) $('vp2-usbk').value = v; } catch {}
  $('vp2-usbk').addEventListener('change', e => { try { localStorage.setItem('spin2.usbkbd', e.target.value); } catch {} build.setStatus('USB: ' + e.target.selectedOptions[0].textContent + ' (from the next run: Restart)', 'ok'); });
  // (v258-pre5) THE HYPERRAM / HYPERFLASH BOARD on a pin group (RossH), remembered; from the next run. Its flash's contents to and from files as the boot flash's
  try { const v = localStorage.getItem('spin2.hyper'); if (v && [...$('vp2-hyn').options].some(o => o.value === v)) $('vp2-hyn').value = v; if (localStorage.getItem('spin2.hyTiming') === 'ideal') $('vp2-hytiming').value = 'ideal'; } catch {}
  for (const id of ['vp2-hyn', 'vp2-hytiming']) $(id).addEventListener('change', () => { try { localStorage.setItem('spin2.hyper', $('vp2-hyn').value); localStorage.setItem('spin2.hyTiming', $('vp2-hytiming').value); } catch {}
    build.setStatus('HyperRAM: ' + $('vp2-hyn').selectedOptions[0].textContent + ($('vp2-hyn').value !== 'none' ? ', ' + $('vp2-hytiming').value + ' timing' : '') + ' (from the next run: Restart)', 'ok'); });
  // (v258-pre6) ONE OR TWO HYPERBUS CHIPS ON PINS OF THE PERSON'S CHOOSING: each chip RAM or flash (or none), its own DQ0..7,
  // CK, RWDS, CS#, RESET#. A board choice fills the grid with the board's pins; a change in the grid makes it "pins you choose"
  const HY_KINDS = [['none', 'none'], ['ram', 'HyperRAM 16 MB'], ['flash', 'HyperFlash 32 MB']];
  const hyBoard = b => [{ kind: 'ram', dq: b, ck: b + 8, rwds: b + 10, cs: b + 12, rst: b + 15 }, { kind: 'flash', dq: b, ck: b + 9, rwds: b + 11, cs: b + 13, rst: b + 15 }];
  let hyChips = hyBoard(16);
  try { const v = JSON.parse(localStorage.getItem('spin2.hyChips') || 'null'); if (Array.isArray(v) && v.length === 2) hyChips = v; } catch {}
  const hyQ = (n, f) => document.querySelector(`#vp2-hygrid select[data-hy="${n}"][data-f="${f}"]`);
  function hyFill() {
    for (let n = 0; n < 2; n++) {
      const o = (sel, list) => { if (!sel.options.length) sel.innerHTML = list.map(([v, t]) => `<option value="${v}">${t}</option>`).join(''); };
      o(hyQ(n, 'kind'), HY_KINDS);
      o(hyQ(n, 'dq'), Array.from({ length: 57 }, (_, i) => [i, `P${i}..P${i + 7}`]));
      for (const f of ['ck', 'rwds', 'cs']) o(hyQ(n, f), Array.from({ length: 64 }, (_, i) => [i, 'P' + i]));
      o(hyQ(n, 'rst'), [['-1', 'none']].concat(Array.from({ length: 64 }, (_, i) => [i, 'P' + i])));
      const c = hyChips[n]; for (const f of ['kind', 'dq', 'ck', 'rwds', 'cs', 'rst']) { const e = hyQ(n, f); e.value = String(c[f]); if (f !== 'kind') e.disabled = c.kind === 'none'; }
    }
    hyCheck();
  }
  // what the two chips' pins say: one bus or two, and what cannot be
  function hyCheck() {
    const on = hyChips.map((c, n) => c.kind !== 'none' ? n : -1).filter(n => n >= 0), bad = [], say = [];
    document.querySelectorAll('#vp2-hygrid select').forEach(e => e.classList.remove('vp2-hybad'));
    const mark = (n, f) => hyQ(n, f).classList.add('vp2-hybad');
    for (const n of on) {
      const c = hyChips[n], dq = new Set(Array.from({ length: 8 }, (_, i) => c.dq + i));
      for (const f of ['ck', 'rwds', 'cs', 'rst']) if (dq.has(+c[f])) { mark(n, f); bad.push(`chip ${n + 1}'s ${f === 'rst' ? 'RESET#' : f.toUpperCase().replace('CS', 'CS#')} is one of its DQ pins`); }
      const own = ['ck', 'rwds', 'cs'].map(f => +c[f]); if (new Set(own).size < 3) { mark(n, 'ck'); bad.push(`chip ${n + 1}'s CK, RWDS and CS# must be three pins`); }
      if (c.dq % 8) say.push(`chip ${n + 1}'s DQ0..7 are not on an 8-pin boundary (most drivers want P0, P8, P16 ...)`);
    }
    if (on.length === 2) {
      const [a, b] = hyChips;
      if (+a.cs === +b.cs) { mark(1, 'cs'); bad.push('the chips need a CS# each'); }
      if (+a.dq === +b.dq) say.unshift(`one shared bus on P${a.dq}..P${+a.dq + 7}: CS# P${a.cs} selects chip 1, CS# P${b.cs} chip 2`);
      else if (Math.abs(a.dq - b.dq) < 8) { mark(1, 'dq'); bad.push('the two buses overlap: the same DQ pins for one bus, or eight apart for two'); }
      else say.unshift(`two buses: chip 1 on P${a.dq}..P${+a.dq + 7}, chip 2 on P${b.dq}..P${+b.dq + 7}`);
      const sh = ['ck', 'rwds', 'rst'].filter(f => +a[f] === +b[f] && +a[f] >= 0).map(f => f === 'rst' ? 'RESET#' : f.toUpperCase());
      if (sh.length) say.push('shared: ' + sh.join(', '));
    } else if (on.length === 1) say.unshift(`one chip, on its own bus P${hyChips[on[0]].dq}..P${+hyChips[on[0]].dq + 7}`);
    else say.unshift('no chip fitted');
    $('vp2-hybus').innerHTML = bad.map(t => `<b style="color:#e07a5f">${t}</b>`).concat(say).join(' · ');
    return !bad.length;
  }
  $('vp2-hygrid').addEventListener('change', e => {
    const n = +e.target.dataset.hy, f = e.target.dataset.f; if (!(n >= 0)) return;
    hyChips[n] = { ...hyChips[n], [f]: f === 'kind' ? e.target.value : +e.target.value };
    if ($('vp2-hyn').value !== 'pins') { $('vp2-hyn').value = 'pins'; }
    try { localStorage.setItem('spin2.hyChips', JSON.stringify(hyChips)); localStorage.setItem('spin2.hyper', 'pins'); } catch {}
    hyFill(); $('vp2-hyn').dispatchEvent(new Event('change', { bubbles: true }));
  });
  const hyShow = () => { const v = $('vp2-hyn').value; $('vp2-hygrid').hidden = v === 'none'; if (/^\d+$/.test(v)) { hyChips = hyBoard(+v); try { localStorage.setItem('spin2.hyChips', JSON.stringify(hyChips)); } catch {} } hyFill(); };
  $('vp2-hyn').addEventListener('change', hyShow); hyShow();
  // (slot: which chip, 0 or 1; left out: the first flash fitted)
  window.spin2hyper = { base: () => /^\d+$/.test($('vp2-hyn').value) ? +$('vp2-hyn').value : -1,
    chips: () => hyChips.map(c => ({ ...c })),
    // what a run is given: null, a board's base, or { chips } (a chip of kind none: null) - null too when the pins cannot be so
    config: () => { const v = $('vp2-hyn').value; if (v === 'none') return null; if (v !== 'pins') return +v; if (!hyCheck()) { build.setStatus('HyperRAM: ' + $('vp2-hybus').innerText.split(' · ')[0] + ' - no chip fitted (Chips…)', 'err'); return null; } const L = hyChips.map(c => c.kind === 'none' ? null : { ...c }); return L.some(Boolean) ? { chips: L } : null; },
    // set from a description (the AI's live_p2 board): a base, -1 / none, or { chips } / [chip, chip]
    set: cfg => { const S = $('vp2-hyn'); if (cfg === null || cfg === undefined || cfg === false || cfg === -1 || cfg === 'none') { S.value = 'none'; }
      else if (typeof cfg === 'number' || /^\d+$/.test(String(cfg))) { if (![0, 16, 32, 48].includes(+cfg)) return 'the board\'s base pin is 0, 16, 32 or 48'; S.value = String(+cfg); }
      else { const L = Array.isArray(cfg) ? cfg : cfg.chips; if (!Array.isArray(L)) return 'chips: a list of one or two { kind, dq, ck, rwds, cs, rst }';
        const n = v => v === undefined || v === null || +v < 0 ? -1 : +v, old = hyChips.map(c => ({ ...c }));
        hyChips = [0, 1].map(i => { const c = L[i]; return c && /^(ram|flash)$/.test(c.kind) ? { kind: c.kind, dq: n(c.dq), ck: n(c.ck), rwds: n(c.rwds), cs: n(c.cs), rst: n(c.rst !== undefined ? c.rst : c.reset) } : { ...old[i], kind: 'none' }; });
        S.value = 'pins'; hyFill(); if (!hyCheck()) { const why = $('vp2-hybus').innerText.split(' · ')[0]; hyChips = old; hyFill(); return why; } }
      S.dispatchEvent(new Event('change', { bubbles: true })); try { localStorage.setItem('spin2.hyChips', JSON.stringify(hyChips)); } catch {} return null; },
    read: slot => new Promise(res => { hyWant.push(res); sdPost({ type: 'flashGet', full: false, hyper: true, slot }); }),
    erase: slot => sdPost({ type: 'flashErase', hyper: true, slot }), save: (full, slot) => sdPost({ type: 'flashGet', full: !!full, hyper: true, slot }),
    load: slot => sdPick({ accept: '.bin,.img,.binary,*' }, async list => { const f = list[0]; if (f) sdPost({ type: 'flashImage', hyper: true, slot, bytes: await f.arrayBuffer() }); }),
    put: (bytes, slot) => sdPost({ type: 'flashImage', hyper: true, slot, bytes: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }) };
  window.spin2usbkbd = { key: (usage, down) => { if (worker) worker.postMessage({ type: 'usbKey', usage: usage | 0, down: !!down }); }, type: text => { if (worker) worker.postMessage({ type: 'usbKey', text: String(text) }); },
    plug: on => { if (worker) worker.postMessage({ type: 'usbKey', plug: !!on }); }, pin: () => $('vp2-usbk').value === 'none' ? -1 : +$('vp2-usbk').value };
  function sdSave(bytes, name) { if (window.spin2saveFile) { window.spin2saveFile(name, bytes); return; } const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes])); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
  const sdPost = m => { try { if (workerKind !== 'p2' && st && !st.halted) return; startWorker('p2'); } catch { return; } worker.postMessage(m, m.files ? m.files.map(f => f.bytes) : m.bytes ? [m.bytes] : []); };
  const sdPick = (opts, then) => { const inp = window.pickerInput(opts); inp.onchange = () => { const got = [...inp.files]; inp.remove(); then(got); }; inp.click(); };
  const sdListWant = [], sdFileWant = [], sdAsk = (L, m) => new Promise(res => { L.push(res); sdPost(m); setTimeout(() => { const i = L.indexOf(res); if (i >= 0) { L.splice(i, 1); res(null); } }, 4000); });
  window.spin2sd = {
    // (v201, for the assistant) the card as it is now: { card: { label, fs: { files: [{ path, size, dir }] } } }; a file's bytes; files put on it
    view: () => sdAsk(sdListWant, { type: 'sdState', sector: 0 }),
    read: path => sdAsk(sdFileWant, { type: 'sdGet', path }),
    put: files => sdPost({ type: 'sdFiles', files: files.map(f => ({ path: f.path, bytes: f.bytes.buffer.slice(f.bytes.byteOffset, f.bytes.byteOffset + f.bytes.byteLength) })) }),
    refresh: sector => sdPost({ type: 'sdState', sector }),
    addFiles: async folder => { if (folder && window.benchFolderAsk && !(await window.benchFolderAsk('Its files are copied onto the simulated card.'))) return;      // (v268-pre10: the app's word before the browser's "Upload N files to this site?")
      return sdPick(folder ? { webkitdirectory: true } : { multiple: true }, async list => {
      if (!list.length) return;
      const files = await Promise.all(list.map(async f => ({ path: (folder && f.webkitRelativePath) ? f.webkitRelativePath : f.name, bytes: await f.arrayBuffer() })));
      sdPost({ type: 'sdFiles', files }); build.setStatus(`SD card: ${files.length} file${files.length === 1 ? '' : 's'} added`, 'ok'); }); },
    loadImage: () => sdPick({ accept: '.img,.bin,.ima,.dsk,*' }, async list => { const f = list[0]; if (!f) return;
      if (f.size > 2 ** 31) { build.setStatus('SD card: that image is over 2 GB - too big to load in a browser', 'err'); return; }
      sdPost({ type: 'sdImage', bytes: await f.arrayBuffer(), name: f.name }); build.setStatus('SD card: image ' + f.name + ' loaded', 'ok'); }),
    saveImage: full => sdPost({ type: 'sdGetImage', full: !!full }),
    format: () => sdPost({ type: 'sdFormat' }),
    get: path => sdPost({ type: 'sdGet', path }),
    del: path => sdPost({ type: 'sdDelete', path }),
  };
  // the flash's files from the Chips panel, and the P1's EEPROM panel (v182): its bytes as a hex dump (rows that
  // are all $FF folded), Load image / Save image
  $('vp2-fl-load').addEventListener('click', () => window.spin2flash.load());
  $('vp2-fl-save').addEventListener('click', () => window.spin2flash.save(false));
  $('vp2-fl-full').addEventListener('click', () => window.spin2flash.save(true));
  // THE BOARD MEMORY PANEL (v187): the real boards' tools, reached from the toolbar's "Board memory..." with or without
  // a simulation (in v183 - v186 they sat in the Virtual P2 bar's Chips... and EEPROM... panels, which only show once a
  // simulation has been started). The rows keep their ids; their handlers are below and in the EEPROM panel's block.
  // (lane 4, J and A; from lane 5: "opened, the focus stays on the page; Esc does not give it back to the Board button") THE DROP PANELS OF THE BARS -
  // Chips…, Boot from…, the P1 board's EEPROM…, the REAL board's memory - TAKE THE KEYBOARD AND GIVE IT BACK. Opened, the first thing in the panel that can be set has the keyboard
  // (it stayed on a menu entry that was no longer shown: Tab went on from nowhere); Esc closes the panel and the keyboard is on what opened it - the
  // menu's button when it was an entry of a menu. A press elsewhere closes it as before and leaves the keyboard where that press put it.
  const panelKeys = (btn, pop) => { const from = () => { const m = btn.closest('.tb-menu'), mb = m && m.querySelector('.tb-menu-btn'); return btn.offsetParent ? btn : mb || btn; };
    return { in() { const f = [...pop.querySelectorAll('select, input, button, textarea, [tabindex="0"]')].find(x => !x.disabled && x.offsetParent && x.type !== 'hidden'); if (f) f.focus({ preventScroll: true }); },
      esc(e) { if (e.key !== 'Escape' || pop.hidden) return; const mine = pop.contains(document.activeElement) || document.activeElement === document.body || document.activeElement === btn; pop.hidden = true; if (mine) from().focus({ preventScroll: true }); } }; };
  { const btn = $('tb-boardmem'), pop = $('mem-pop');
    // (lane 4; from lane 6, stage 5: "it lies over the Board menu's last row, Terminal") placed as Chips… and Boot from… are: the menu its entry is in is shut and
    // the panel hangs under the menu's button. It hung under its own entry while the menu had not shut yet.
    const place = () => { const r = menuAnchor(btn); pop.style.left = Math.max(4, Math.min(window.innerWidth - pop.offsetWidth - 4, r.left)) + 'px'; pop.style.top = (r.bottom + 4) + 'px'; };
    const keys = panelKeys(btn, pop);
    btn.addEventListener('click', e => { e.stopPropagation(); pop.hidden = !pop.hidden; if (!pop.hidden) { place(); keys.in(); } });
    document.addEventListener('mousedown', e => { if (!pop.hidden && !pop.contains(e.target) && e.target !== btn) pop.hidden = true; });
    document.addEventListener('keydown', keys.esc);
  }
  // a real P2 board's SD card (v188): files (FatFs over the helper's sector commands) and sectors
  { const info = $('mem-sd-info'), say = (t, bad) => { info.textContent = t; info.classList.toggle('err', !!bad); };
    const box = $('mem-sd-dir'), pathEl = $('mem-sd-path'), secs = ms => (ms / 1000).toFixed(1) + ' s';
    const size = n => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : n < 1073741824 ? (n / 1048576).toFixed(1) + ' MB' : (n / 1073741824).toFixed(2) + ' GB';
    const norm = p => '/' + String(p || '').split(/[\\/]/).filter(Boolean).join('/'), join = (d, n) => (norm(d) === '/' ? '' : norm(d)) + '/' + n;
    const cardSays = (card, fs) => `${size(card.sectors * 512)} card, ${fs ? 'FAT' + fs.info.type + (fs.info.label ? ' "' + fs.info.label + '"' : '') + (fs.info.free !== null ? ', ' + size(fs.info.free * fs.info.clusterBytes) + ' free' : '') : ''}`;
    let busy = false;
    const go = async fn => { const m = window.spin2download && window.spin2download.mem;
      if (!m || !m.supported) { say('This browser has no serial-port support (use Chrome or Edge).', true); return; }
      if (busy) return; busy = true;
      try { await fn(m); } catch (e) { say(e.message, true); } finally { busy = false; } };
    const esc = t => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const show = (dir, list) => { pathEl.value = dir; box.hidden = false;
      box.innerHTML = (dir !== '/' ? `<div class="sdr" data-up="1" title="The folder above"><span class="sdn">▸ ..</span></div>` : '') +
        (list.length ? list.map(e => `<div class="sdr" data-n="${esc(e.name)}" data-d="${e.dir ? 1 : 0}" title="${e.dir ? 'Open this folder' : 'Copy this file to this computer'}"><span class="sdn">${e.dir ? '▸ ' : ''}${esc(e.name)}${e.dir ? '/' : ''}</span><span class="sds">${e.dir ? '' : size(e.size)}</span><button class="sdg" title="${e.dir ? 'Show what is in this folder' : 'Read this file off the card and save it on this computer'}">${e.dir ? 'Open' : 'Save to this computer…'}</button><button class="sdx" title="Delete ${e.dir ? 'this folder (it must be empty)' : 'this file'} from the card">×</button></div>`).join('') : '<div class="sdr dim">(nothing in this folder)</div>') + '<div class="sdh dim">A file: "Save to this computer…" copies it off the card (or click its name). A folder: Open. × deletes.</div>'; };
    const list = dir => go(async m => { const t = performance.now(); dir = norm(dir);
      const r = await m.sd(say, async c => { const fs = await c.fs(); return { l: await fs.list(dir), fs, card: c.card }; });
      show(dir, r.l); say(`${dir}: ${r.l.length} entr${r.l.length === 1 ? 'y' : 'ies'} · ${cardSays(r.card, r.fs)} (${secs(performance.now() - t)})`); });
    $('mem-sd-list').addEventListener('click', () => list(pathEl.value));
    pathEl.addEventListener('keydown', e => { if (e.key === 'Enter') list(pathEl.value); });
    box.addEventListener('click', e => { const row = e.target.closest('.sdr'); if (!row) return; const dir = norm(pathEl.value);
      if (row.dataset.up) { list(dir.split('/').slice(0, -1).join('/') || '/'); return; }
      const name = row.dataset.n; if (!name) return; const full = join(dir, name);
      if (e.target.classList.contains('sdx')) { go(async m => { const t = performance.now();
        const l = await m.sd(say, async c => { const fs = await c.fs(); await fs.remove(full); return fs.list(dir); });
        show(dir, l); say(`${full} deleted (${secs(performance.now() - t)})`); }); return; }
      if (row.dataset.d === '1') { list(full); return; }
      go(async m => { const t = performance.now();
        const b = await m.sd(say, async c => (await c.fs()).readFile(full, (d, n) => say(`Reading ${name}… ${Math.round(100 * d / n)} %`)));
        sdSave(b, name); say(`${full}: ${b.length.toLocaleString()} bytes copied to this computer (${secs(performance.now() - t)})`); }); });
    $('mem-sd-put').addEventListener('click', () => sdPick({ multiple: true }, files => { if (!files.length) return; go(async m => { const t = performance.now(), dir = norm(pathEl.value); let total = 0;
      const datas = []; for (const f of files) datas.push([f.name, new Uint8Array(await f.arrayBuffer())]);
      const l = await m.sd(say, async c => { const fs = await c.fs();
        for (const [name, b] of datas) { await fs.writeFile(join(dir, name), b, (d, n) => say(`Writing ${name}… ${n ? Math.round(100 * d / n) : 100} %`)); total += b.length; }
        return fs.list(dir); });
      show(dir, l); say(`${datas.length} file${datas.length === 1 ? '' : 's'} (${total.toLocaleString()} bytes) written to ${dir} (${secs(performance.now() - t)})`); }); }));
    // (lane 4, K) the sectors are text fields read by the app's reader (2048, $800, %1000_0000_0000). What cannot be read marks its box and NOTHING IS DONE:
    // it was taken for 0 - and "Write a file to the sectors" then wrote at sector 0.
    const num = id => { const S = window.spin2still, el = $(id), n = S.num(el.value); if (n === null || n < 0) { S.bad(el, S.NOTNUM); el.focus(); throw new Error('The sector ' + (id === 'mem-sd-count' ? 'count' : 'number') + ' cannot be read: ' + S.NOTNUM); } S.bad(el, ''); return Math.floor(n); };
    for (const id of ['mem-sd-from', 'mem-sd-count']) $(id).addEventListener('input', () => window.spin2still.bad($(id), ''));
    $('mem-sd-rd').addEventListener('click', () => go(async m => { const t = performance.now(), from = num('mem-sd-from'), n = Math.max(1, num('mem-sd-count'));
      const r = await m.sd(say, async c => { if (c.card.sectors && from + n > c.card.sectors) throw new Error(`The card has ${c.card.sectors.toLocaleString()} sectors.`);
        return { b: await c.read(from, n, (d, k) => say(`Reading sectors… ${Math.round(100 * d / k)} %`)), card: c.card }; });
      sdSave(r.b, 'sd-sectors.img'); say(`Sectors ${from.toLocaleString()} .. ${(from + n - 1).toLocaleString()} read into sd-sectors.img (${secs(performance.now() - t)}; a ${size(r.card.sectors * 512)} card)`); }));
    $('mem-sd-wr').addEventListener('click', () => { try { num('mem-sd-from'); } catch (e) { say(e.message, true); return; }    // (said before a file is asked for, not after)
      sdPick({}, files => { const f = files[0]; if (!f) return; go(async m => { const t = performance.now(), from = num('mem-sd-from');
      const raw = new Uint8Array(await f.arrayBuffer()); if (!raw.length) throw new Error(f.name + ' is empty'); const b = new Uint8Array(Math.ceil(raw.length / 512) * 512); b.set(raw);
      const diff = await m.sd(say, async c => { if (c.card.sectors && from + b.length / 512 > c.card.sectors) throw new Error(`${f.name} would run past the card's ${c.card.sectors.toLocaleString()} sectors.`);
        await c.write(from, b, (d, k) => say(`Writing sectors… ${Math.round(100 * d / k)} %`));
        const back = await c.read(from, b.length / 512, (d, k) => say(`Reading back… ${Math.round(100 * d / k)} %`)); return MemTool.firstDiff(back, b); });
      say(diff < 0 ? `${f.name} written to sectors ${from.toLocaleString()} .. ${(from + b.length / 512 - 1).toLocaleString()} and read back the same (${secs(performance.now() - t)})` : `${f.name} written, but the card DIFFERS first at sector ${(from + Math.floor(diff / 512)).toLocaleString()}, byte ${diff % 512}`, diff >= 0); }); }); });
  }
  // a real P2's boot flash (v186): the downloader's serial port and the helper (download.js mem, memtool.js)
  { const info = $('vp2-fl-real-info'), say = (t, bad) => { info.textContent = t; info.classList.toggle('err', !!bad); };
    const secs = ms => (ms / 1000).toFixed(1) + ' s', H = n => '$' + n.toString(16).toUpperCase().padStart(6, '0');
    let busy = false;
    const go = async fn => { const m = window.spin2download && window.spin2download.mem;
      if (!m || !m.supported) { say('This browser has no serial-port support (use Chrome or Edge).', true); return; }
      if (busy) return; busy = true;
      try { await fn(m); } catch (e) { say(e.message, true); } finally { busy = false; } };
    const chipOf = r => `${r.flash.bytes >> 20} MB chip`, tail = r => ` (${secs(r.ms)} at ${r.baud.toLocaleString()} baud, a ${chipOf(r)})`;
    const told = (r, n) => r.diff < 0 ? `the board's flash holds the same ${n.toLocaleString()} bytes` : `the board's flash DIFFERS in ${r.count.toLocaleString()} byte${r.count === 1 ? '' : 's'}, first at ${H(r.diff)} (it has $${r.has.toString(16).toUpperCase().padStart(2, '0')})`;
    const file = then => sdPick({ accept: '.bin,.img,.binary,*' }, async list => { const f = list[0]; if (!f) return;
      if (f.size > 1 << 24) { say(`${f.name} is ${f.size.toLocaleString()} bytes: over 16 MB`, true); return; } if (!f.size) { say(f.name + ' is empty', true); return; } then(new Uint8Array(await f.arrayBuffer()), f.name); });
    $('vp2-fl-rd').addEventListener('click', () => go(async m => { const r = await m.p2Read(+$('vp2-fl-size').value, say);
      sdSave(r.bytes, 'flash-board.bin'); say(`Read ${r.bytes.length.toLocaleString()} bytes into flash-board.bin` + tail(r)); }));
    $('vp2-fl-wr').addEventListener('click', () => file((b, name) => go(async m => { const r = await m.p2Write(b, say);
      say(`${name} written (${r.did.erased} sector${r.did.erased === 1 ? '' : 's'} erased, ${r.did.programmed} page${r.did.programmed === 1 ? '' : 's'} programmed, ${r.did.same} sector${r.did.same === 1 ? '' : 's'} already the same): ` + told(r, b.length) + tail(r), r.diff >= 0); })));
    $('vp2-fl-vf').addEventListener('click', () => file((b, name) => go(async m => { const r = await m.p2Write(b, say, { write: false });
      say(`${name}: ` + told(r, b.length) + tail(r), r.diff >= 0); })));
    $('vp2-fl-push').addEventListener('click', () => go(async m => { const b = await window.spin2flash.read();
      if (!b.length) { say('The simulated flash is empty (erased): there is nothing to write.', true); return; }
      const r = await m.p2Write(b, say);
      say(`The simulated flash's ${b.length.toLocaleString()} bytes written (${r.did.erased} sector${r.did.erased === 1 ? '' : 's'} erased, ${r.did.programmed} page${r.did.programmed === 1 ? '' : 's'} programmed, ${r.did.same} sector${r.did.same === 1 ? '' : 's'} already the same): ` + told(r, b.length) + tail(r), r.diff >= 0); }));
    $('vp2-fl-pull').addEventListener('click', () => go(async m => { const r = await m.p2Read(+$('vp2-fl-size').value, say);
      window.spin2flash.put(r.bytes); say(`The board's first ${r.bytes.length.toLocaleString()} bytes are now the simulated flash` + tail(r)); }));
  }
  { const btn = $('vp2-eeprom'), pop = $('vp2-eeprom-pop');
    const hex = b => { const out = []; let gap = 0;
      for (let a = 0; a < b.length; a += 16) { const r = b.subarray(a, a + 16); if (r.every(x => x === 0xFF)) { gap++; continue; }
        if (gap) { out.push(`      … ${(gap * 16).toLocaleString()} bytes of $FF`); gap = 0; }
        out.push(a.toString(16).toUpperCase().padStart(4, '0') + '  ' + [...r].map(x => x.toString(16).toUpperCase().padStart(2, '0')).join(' ') + '  ' + [...r].map(x => x >= 32 && x < 127 ? String.fromCharCode(x) : '.').join('')); }
      if (gap) out.push(`      … ${(gap * 16).toLocaleString()} bytes of $FF`);
      return out.join('\n'); };
    const show = async () => { const b = await window.spin2eeprom.read(); if (!b) { $('vp2-ee-hex').textContent = '(a Virtual P2 run is going: stop it to look at the P1 board\'s EEPROM)'; return; }
      let used = 0; for (const x of b) if (x !== 0xFF) used++;
      $('vp2-ee-info').textContent = used ? `${used.toLocaleString()} of 32,768 bytes are not $FF` : 'empty (all $FF)'; $('vp2-ee-hex').textContent = used ? hex(b) : ''; };
    const place = () => { const r = btn.getBoundingClientRect(); pop.style.left = Math.max(4, Math.min(window.innerWidth - pop.offsetWidth - 4, r.left)) + 'px'; pop.style.top = (r.bottom + 4) + 'px'; };
    const keys = panelKeys(btn, pop);
    btn.addEventListener('click', e => { e.stopPropagation(); pop.hidden = !pop.hidden; if (!pop.hidden) { place(); show(); keys.in(); } });
    document.addEventListener('mousedown', e => { if (!pop.hidden && !pop.contains(e.target) && e.target !== btn) pop.hidden = true; });
    document.addEventListener('keydown', keys.esc);
    $('vp2-ee-load').addEventListener('click', () => window.spin2eeprom.load());
    $('vp2-ee-save').addEventListener('click', () => window.spin2eeprom.save());
    $('vp2-ee-erase').addEventListener('click', () => { window.spin2eeprom.put(new Uint8Array(32768).fill(0xFF)); setTimeout(() => build.setStatus('EEPROM erased: every byte $FF', 'ok'), 150); });      // (v219: it is kept between visits now - a way back to an empty one)
    window.spin2eeprom.show = show;
    // a real P1's EEPROM (v183): the downloader's serial port and the helper (download.js mem, memtool.js)
    { const info = $('vp2-ee-real-info'), say = (t, bad) => { info.textContent = t; info.classList.toggle('err', !!bad); };
      const H = n => '$' + n.toString(16).toUpperCase().padStart(4, '0'), secs = ms => (ms / 1000).toFixed(1) + ' s';
      let busy = false;
      const go = async fn => { const m = window.spin2download && window.spin2download.mem;
        if (!m || !m.supported) { say('This browser has no serial-port support (use Chrome or Edge).', true); return; }
        if (busy) return; busy = true;
        try { await fn(m); } catch (e) { say(e.message, true); } finally { busy = false; } };
      const told = (r, n) => r.diff < 0 ? `the board's EEPROM holds the same ${n.toLocaleString()} bytes` : `the board's EEPROM DIFFERS in ${r.count.toLocaleString()} byte${r.count === 1 ? '' : 's'}, first at ${H(r.diff)} (it has $${r.has.toString(16).toUpperCase().padStart(2, '0')})`;
      const tail = r => ` (${secs(r.ms)} at ${r.baud.toLocaleString()} baud)`;
      const file = then => sdPick({ accept: '.bin,.eeprom,.binary,*' }, async list => { const f = list[0]; if (!f) return; const b = new Uint8Array(await f.arrayBuffer());
        if (b.length > 65536) { say(`${f.name} is ${b.length.toLocaleString()} bytes: over 64 KB`, true); return; } if (!b.length) { say(f.name + ' is empty', true); return; } then(b, f.name); });
      $('vp2-ee-rd').addEventListener('click', () => go(async m => { const n = +$('vp2-ee-size').value, r = await m.p1Read(n, say);
        sdSave(r.bytes, 'eeprom-board.bin'); say(`Read ${n.toLocaleString()} bytes into eeprom-board.bin` + tail(r)); }));
      $('vp2-ee-wr').addEventListener('click', () => file((b, name) => go(async m => { const r = await m.p1Write(b, say);
        say(`${name} written: ` + told(r, b.length) + tail(r), r.diff >= 0); })));
      $('vp2-ee-vf').addEventListener('click', () => file((b, name) => go(async m => { const r = await m.p1Write(b, say, { write: false });
        say(`${name}: ` + told(r, b.length) + tail(r), r.diff >= 0); })));
      $('vp2-ee-pull').addEventListener('click', () => go(async m => { const r = await m.p1Read(32768, say);
        if (!window.spin2eeprom.put(r.bytes)) { say('A Virtual P2 run is going: stop it first (nothing was changed).', true); return; }
        say('The board\'s 32,768 bytes are now in the Virtual P1\'s EEPROM' + tail(r)); }));
      $('vp2-ee-push').addEventListener('click', () => go(async m => { const b = await window.spin2eeprom.read();
        if (!b) { say('A Virtual P2 run is going: stop it first.', true); return; }
        const r = await m.p1Write(b, say); say('Written: ' + told(r, b.length) + tail(r), r.diff >= 0); }));
    }
  }
  // the board's chips (v152): a panel under Chips…, not in the run settings; the button says what is fitted
  // (v225) Chips... and Boot from... are in the top bar's Board menu: their panels open under that menu's button (the
  // menu itself shuts when one of them is pressed)
  const menuAnchor = btn => { const m = btn.closest('.tb-menu'); if (!m) return btn.getBoundingClientRect(); const mb = m.querySelector('.tb-menu-btn'); m.querySelector('.tb-menu-pop').hidden = true; mb.setAttribute('aria-expanded', 'false'); return mb.getBoundingClientRect(); };
  { const btn = $('vp2-chips'), pop = $('vp2-chips-pop');
    const label = () => { const n = +$('vp2-psn').value, f = $('vp2-fln').value, c = $('vp2-sdn').value; const parts = [n ? n + ' PSRAM' + ($('vp2-pstiming').value === 'ideal' ? ' (ideal)' : '') : '', f !== 'none' ? 'flash' + (f === 'ideal' ? ' (ideal)' : '') : '', c !== 'none' ? 'SD' + (sdBase() !== null ? ' P' + sdBase() : '') + (c === 'ideal' ? ' (ideal)' : '') : '', $('vp2-usbk').value !== 'none' ? 'USB keyboard P' + $('vp2-usbk').value : '', $('vp2-hyn').value !== 'none' ? ($('vp2-hyn').value === 'pins' ? 'HyperBus ' + window.spin2hyper.chips().filter(c => c.kind !== 'none').map(c => c.kind === 'ram' ? 'RAM' : 'flash').join(' + ') : 'HyperRAM P' + $('vp2-hyn').value) + ($('vp2-hytiming').value === 'ideal' ? ' (ideal)' : '') : ''].filter(Boolean);
      { const x = xtalSetting(); if (x) parts.push('XI ' + (x / 1e6) + ' MHz'); }
      btn.textContent = parts.length ? 'Chips: ' + parts.join(' · ') : 'Chips…'; };
    const place = () => { const r = menuAnchor(btn); pop.style.left = Math.max(4, Math.min(window.innerWidth - pop.offsetWidth - 4, r.left)) + 'px'; pop.style.top = (r.bottom + 4) + 'px'; };
    const keys = panelKeys(btn, pop);
    btn.addEventListener('click', e => { e.stopPropagation(); pop.hidden = !pop.hidden; place(); if (!pop.hidden) keys.in(); });
    document.addEventListener('mousedown', e => { if (!pop.hidden && !pop.contains(e.target) && e.target !== btn) pop.hidden = true; });
    document.addEventListener('keydown', keys.esc);
    window.addEventListener('resize', () => { if (!pop.hidden) place(); });
    for (const id of ['vp2-psn', 'vp2-pstiming', 'vp2-fln', 'vp2-sdn', 'vp2-sdw', 'vp2-usbk', 'vp2-hyn', 'vp2-hytiming', 'vp2-xtal', 'vp2-xtal-mhz']) $(id).addEventListener('change', label);
    label();
  }
  // (v239-pre24) THE BUILT-IN LED STRINGS AND MOTOR ARE GONE FROM THE PAGE. Chip, 7 Dec 2026, with both running as add-ons:
  // "Let's remove all the stuff in the Virtual tools that are now addons." Board > LEDs... and Board > Motor..., their
  // popovers, the layout designer (src/leddesign.js) and the Tools list's LEDs... and Motor... are out of index.html and
  // of here. A string is the leds add-on, a motor the motor add-on (tests/addons). (v239: their engines - src/leds.js,
  // src/plant.js, the simulators' strips and plants - are gone too: nothing in the app is a motor or an LED string.)
  // the terminal (v155): typing in the serial pane goes into P63 as a real 8N1 waveform at the chosen baud (lineSend in
  // the worker) - the boot ROM's autobaud, its Monitor and TAQOZ, a program's smart pin or bit-banged receiver all take
  // it as from a Prop Plug. Enter = CR, Esc = $1B, Ctrl-letter = its control code, paste = the text (newlines as CR).
  { const btn = $('vp2-term'), bar = $('vp2-termbar'), typed = $('vp2-typed');
    // (v158) the typed line under the pane: what went into P63 since the last Enter, and the line before it, control
    // keys as symbols - the ROM and TAQOZ echo, but the loader and many programs don't
    let tCur = [], tPrev = null;
    const glyph = b => b === 13 ? 'CR' : b === 27 ? 'ESC' : b === 9 ? 'TAB' : b === 8 ? 'BS' : b < 32 ? '^' + String.fromCharCode(b + 64) : b === 127 ? 'DEL' : String.fromCharCode(b);
    const tHtml = arr => arr.map(b => b < 32 || b === 127 ? `<span class="t-ctl">${glyph(b)}</span>` : DebugDisplays.esc ? DebugDisplays.esc(glyph(b)) : glyph(b).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])).join('');
    const tShow = () => { typed.querySelector('.t-prev').innerHTML = tPrev ? tHtml(tPrev) + '<span class="t-ctl">CR</span>  ' : ''; typed.querySelector('.t-cur').innerHTML = tHtml(tCur); };
    const tNote = bytes => { for (const b of bytes) { if (b === 13) { tPrev = tCur; tCur = []; } else if (b === 8) { if (tCur.length && tCur[tCur.length - 1] >= 32) tCur.pop(); else tCur.push(8); } else tCur.push(b); if (tCur.length > 200) tCur.splice(0, tCur.length - 200); } tShow(); };
    const send = bytes => { if (!bytes.length) return; if (!worker || !st) { build.setStatus('Terminal: start the Virtual P2 first (Boot, or Run)', 'err'); return; } worker.postMessage({ type: 'lineIn', pin: 63, bytes, baud: +$('vp2-baud').value || 115200 }); if (workerKind === 'p1') ACTIVE.add(31); tNote(bytes); };      // (a P1: the trace shows its RX line once something is typed)
    const setOn = on => { termOn = on; btn.classList.toggle('on', on); bar.hidden = !on; typed.hidden = !on; serialEl.tabIndex = on ? 0 : -1; serialEl.classList.toggle('term', on);
      serialEl.hidden = !serialText && !on; if (on) serialEl.focus(); try { localStorage.setItem('spin2.term', on ? '1' : '0'); } catch {} };
    btn.addEventListener('click', () => setOn(!termOn));
    // Clear (v159): the pane's text and the typed line start again; the run, the DEBUG windows and P63 are untouched
    $('vp2-termclear').addEventListener('click', () => {
      serialText = ''; pst.start(0); shownKey = ''; serialEl.textContent = '';
      tCur = []; tPrev = null; tShow(); if (termOn) serialEl.focus();
    });
    typed.addEventListener('mousedown', e => { e.preventDefault(); serialEl.focus(); });   // (a click on the typed line types into the pane)
    serialEl.addEventListener('mousedown', () => { if (termOn) setTimeout(() => { if (!window.getSelection().toString()) serialEl.focus(); }); });
    serialEl.addEventListener('keydown', e => {
      if (!termOn || e.metaKey || e.altKey) return;
      if (e.ctrlKey && (e.key === 'v' || e.key === 'V')) return;                                   // (paste: the paste event sends it)
      if (e.ctrlKey && (e.key === 'c' || e.key === 'C') && window.getSelection().toString()) return; // (copy a selection)
      let b = null;
      if (e.key === 'Enter') b = [13]; else if (e.key === 'Escape') b = [27]; else if (e.key === 'Backspace') b = [8]; else if (e.key === 'Tab') b = [9];
      else if (e.ctrlKey && e.key.length === 1 && /[a-z@[\\\]^_]/i.test(e.key)) b = [e.key.toUpperCase().charCodeAt(0) & 31];
      else if (e.key.length === 1 && !e.ctrlKey) b = [e.key.charCodeAt(0) & 255];
      if (b) { e.preventDefault(); e.stopPropagation(); send(b); }
    });
    // (lane 3, his word on the Terminal's menu - lane 6 makes the menu and asks for this) ONE PASTE: the text goes to the chip as if it were typed, a line end is Enter. true when it
    // was sent; false with the Terminal off, nothing to send or no chip running (send says "start the Virtual P2 first" in the status line then, as for a key).
    termPasteFn = text => { if (!termOn) return false; const t = String(text == null ? '' : text).replace(/\r?\n/g, '\r'); if (!t.length) return false; const ok = !!(worker && st); send(Array.from(t, ch => ch.charCodeAt(0) & 255)); if (ok) serialEl.focus(); return ok; };
    serialEl.addEventListener('paste', e => { if (!termOn) return; e.preventDefault(); termPasteFn(e.clipboardData.getData('text') || ''); });
    try { if (localStorage.getItem('spin2.term') === '1') setOn(true); const b = localStorage.getItem('spin2.baud'); if (b) $('vp2-baud').value = b; } catch {}
    $('vp2-baud').addEventListener('change', () => { try { localStorage.setItem('spin2.baud', $('vp2-baud').value); } catch {} if (worker) worker.postMessage({ type: 'termBaud', baud: +$('vp2-baud').value }); if (vGarble) vGarble.reset(); });
    // (idle, v201: the line put on the RX pin, high, before anything is typed - as a Prop Plug holds it. Until the first
    // key the virtual P63 floats low, and a receiver that has run on that takes the first character wrong)
    window.spin2term = { send: str => send(Array.from(str, ch => ch.charCodeAt(0) & 255)), on: setOn, idle: () => { if (worker && st) worker.postMessage({ type: 'lineIn', pin: workerKind === 'p1' ? 31 : 63, bytes: [], baud: +$('vp2-baud').value || 115200 }); } };
  }
  // Boot from… (v155): the boot mode and the three pull resistors. Picking a mode sets its pulls; fitting the flash or a
  // card in Chips… sets the pulls it needs. A conflict (both chips fitted - they share P58..P61 -, a mode whose chip is
  // not fitted, a pull that keeps the fitted chip from booting) is put as a question in the panel, with a button that
  // fixes it and one that leaves things as they are
  { const btn = $('vp2-bootcfg'), pop = $('vp2-boot-pop'), cpop = $('vp2-chips-pop');
    const save = () => { try { localStorage.setItem('spin2.p61', $('vp2-p61').value === 'up' ? '1' : '0'); localStorage.setItem('spin2.p60', $('vp2-p60').value); localStorage.setItem('spin2.p59', $('vp2-p59').value); } catch {} };
    const show = () => {
      const c = sdSock(), m = bootModeOf();
      $('vp2-p60').disabled = c; $('vp2-p60-note').textContent = c ? 'a card is fitted: its own pull-up (take it out in Chips… to change P60)' : '';
      if (c) $('vp2-p60').value = 'up';
      for (const r of document.querySelectorAll('input[name="vp2-bootmode"]')) r.checked = r.value === m;
      $('vp2-boot-sum').textContent = bootSummary();
      btn.textContent = 'Boot from: ' + BOOT_SHORT[m] + '…';
    };
    let quiet = false;
    const chip = (id, v) => { quiet = true; $(id).value = v; $(id).dispatchEvent(new Event('change')); quiet = false; };
    const pull = (id, v) => { $(id).value = v; };
    const ask = (where, issues) => {
      for (const el of [$('vp2-boot-ask'), $('vp2-chips-ask')]) { el.hidden = true; el.textContent = ''; }
      if (!issues.length) return;
      const el = $(where === 'chips' ? 'vp2-chips-ask' : 'vp2-boot-ask');
      const t = document.createElement('div'); t.textContent = issues.map(i => i.text).join(' '); el.append(t);
      const bar = document.createElement('div'); bar.className = 'vp2-ask-b';
      const b1 = document.createElement('button'); b1.textContent = issues.map(i => i.fix).join(', '); b1.dataset.ask = 'fix';
      b1.addEventListener('click', () => { for (const i of issues) i.go(); save(); show(); el.hidden = true; el.textContent = ''; build.setStatus('Boot from: ' + bootSummary() + ' (from the next Boot)', 'ok'); });
      const b2 = document.createElement('button'); b2.textContent = 'Leave it'; b2.dataset.ask = 'leave';
      b2.addEventListener('click', () => { el.hidden = true; el.textContent = ''; });
      bar.append(b1, b2); el.append(bar); el.hidden = false;
    };
    const last = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
    const fitFlash = () => chip('vp2-fln', last('spin2.flashLast', 'real')), fitCard = () => chip('vp2-sdn', last('spin2.sdLast', 'real'));
    // a mode picked: its pulls, then what the chips lack
    const setMode = m => {
      const f = $('vp2-fln').value !== 'none', c = sdSock(), issues = [];
      if (m === 'serial') pull('vp2-p59', 'up');
      else if (m === 'serial60') { pull('vp2-p61', 'none'); pull('vp2-p59', 'none'); if (!c) pull('vp2-p60', 'none');
        else issues.push({ text: 'A card is in the socket, and its own pull-up on P60 makes the ROM boot from it.', fix: 'Take the card out', go: () => chip('vp2-sdn', 'none') }); }
      else if (m === 'flash' || m === 'flashnow') { pull('vp2-p61', 'up'); pull('vp2-p59', m === 'flash' ? 'none' : 'down');
        if (!f) issues.push({ text: 'No flash is fitted.', fix: 'Fit the flash', go: fitFlash });
        if (c) issues.push({ text: 'The SD card is fitted: it shares P58..P61 with the flash, and a board has one or the other.', fix: 'take the card out', go: () => chip('vp2-sdn', 'none') }); }
      else if (m === 'sd') { pull('vp2-p61', 'none'); if ($('vp2-p59').value === 'up') pull('vp2-p59', 'none'); if (!c) pull('vp2-p60', 'up');
        if (!c) issues.push({ text: 'No SD card is fitted.', fix: 'Fit the card', go: fitCard });
        if (f) issues.push({ text: 'The flash is fitted: it shares P58..P61 with the card, and a board has one or the other.', fix: 'take the flash out', go: () => chip('vp2-fln', 'none') }); }
      if (issues.length) issues[0].fix = issues[0].fix[0].toUpperCase() + issues[0].fix.slice(1);
      save(); show(); ask('boot', issues);
      build.setStatus('Boot from: ' + bootSummary() + ' (from the next Boot)', 'ok');
    };
    for (const r of document.querySelectorAll('input[name="vp2-bootmode"]')) r.addEventListener('change', () => { if (r.checked) setMode(r.value); });
    for (const id of ['vp2-p61', 'vp2-p60', 'vp2-p59']) $(id).addEventListener('change', () => { save(); show(); ask('boot', []); build.setStatus('Boot from: ' + bootSummary() + ' (from the next Boot)', 'ok'); });
    // a chip fitted in Chips…: the pulls it needs to boot, and what stands in the way
    const chipChanged = which => {
      if (quiet) { show(); return; }
      const f = $('vp2-fln').value !== 'none', c = sdSock(), issues = [], set = [];
      try { if (f) localStorage.setItem('spin2.flashLast', $('vp2-fln').value); if (c) localStorage.setItem('spin2.sdLast', $('vp2-sdn').value); } catch {}
      if (which === 'flash' && f) {
        if ($('vp2-p61').value !== 'up') { pull('vp2-p61', 'up'); set.push('P61 10k pull-up'); }
        if (c) issues.push({ text: 'The SD card is fitted too: the two share P58..P61, and a board has one or the other.', fix: 'Take the card out', go: () => chip('vp2-sdn', 'none') });
        if ($('vp2-p59').value === 'up') issues.push({ text: 'P59 is pulled up, so the ROM will wait for a serial load and not boot from the flash.', fix: issues.length ? 'remove P59\'s pull-up' : 'Remove P59\'s pull-up', go: () => pull('vp2-p59', 'none') });
      }
      if (which === 'sd' && c) {
        set.push('P60 pull-up (the card\'s own)');
        if (f) issues.push({ text: 'The flash is fitted too: the two share P58..P61, and a board has one or the other.', fix: 'Take the flash out', go: () => chip('vp2-fln', 'none') });
        if ($('vp2-p61').value === 'up') issues.push({ text: 'P61 is pulled up (the flash switch), so the ROM tries the flash first and the card only after it fails.', fix: issues.length ? 'remove P61\'s pull-up' : 'Remove P61\'s pull-up', go: () => pull('vp2-p61', 'none') });
        if ($('vp2-p59').value === 'up') issues.push({ text: 'P59 is pulled up, so the ROM will wait for a serial load and not boot from the card.', fix: issues.length ? 'remove P59\'s pull-up' : 'Remove P59\'s pull-up', go: () => pull('vp2-p59', 'none') });
      }
      save(); show(); ask('chips', issues);
      if (set.length) build.setStatus('Boot from: set ' + set.join(', ') + ' - ' + bootSummary(), 'ok');
    };
    $('vp2-fln').addEventListener('change', () => chipChanged('flash'));
    $('vp2-sdn').addEventListener('change', () => chipChanged('sd')); $('vp2-sdw').addEventListener('change', () => chipChanged('sd'));
    try { const a = localStorage.getItem('spin2.p61'); if (a === '0') $('vp2-p61').value = 'none'; const z = localStorage.getItem('spin2.p60'); if (z === 'up') $('vp2-p60').value = 'up'; const b = localStorage.getItem('spin2.p59'); if (b === 'up' || b === 'down') $('vp2-p59').value = b; } catch {}
    const place = () => { const r = menuAnchor(btn); pop.style.left = Math.max(4, Math.min(window.innerWidth - pop.offsetWidth - 4, r.left)) + 'px'; pop.style.top = (r.bottom + 4) + 'px'; };
    const keys = panelKeys(btn, pop);
    btn.addEventListener('click', e => { e.stopPropagation(); cpop.hidden = true; pop.hidden = !pop.hidden; if (!pop.hidden) show(); place(); if (!pop.hidden) keys.in(); });
    document.addEventListener('mousedown', e => { if (!pop.hidden && !pop.contains(e.target) && e.target !== btn) pop.hidden = true; });
    document.addEventListener('keydown', keys.esc);
    window.addEventListener('resize', () => { if (!pop.hidden) place(); });
    show();
    window.spin2boot = { mode: () => bootModeOf(), pulls: bootPulls, summary: bootSummary };
  }
  // PSRAMs on P57 (CSn) / P56 (CLK) / P55 down (v149): how many and their timing, remembered; from the next run
  try { const v = localStorage.getItem('spin2.psram'); if (['0', '1', '2', '4', '8'].includes(v)) $('vp2-psn').value = v; if (localStorage.getItem('spin2.psTiming') === 'ideal') $('vp2-pstiming').value = 'ideal'; } catch {}
  // (v257-pre10; RossH, the forum, 19 Dec 2026: "Could you add entries to the Virtual Board menu for PSRAM settings that match
  // Parallax's hardware? ... a menu entry for the P2_EC32MB (which would set the PSRAM pins automatically since they are not
  // configurable)") THE BOARD BY ITS NAME: P2 Edge - no PSRAM; P2 Edge 32MB - the four chips on P40..P55 / P56 / P57. It is
  // another way to say the PSRAM line: choosing one sets that line; the line set by hand says which board it makes (or "your own").
  { const kind = $('vp2-boardkind'), psn = $('vp2-psn'), show = () => { kind.value = psn.value === '0' ? 'ec' : psn.value === '4' ? 'ec32' : 'own'; };
    if (kind) { show(); psn.addEventListener('change', show);
      kind.addEventListener('change', () => { const want = kind.value === 'ec' ? '0' : kind.value === 'ec32' ? '4' : null; if (want === null) return void (psn.value === '0' || psn.value === '4' ? (psn.focus(), show()) : 0);
        if (psn.value !== want) { psn.value = want; psn.dispatchEvent(new Event('change')); } }); } }
  for (const id of ['vp2-psn', 'vp2-pstiming']) $(id).addEventListener('change', () => { try { localStorage.setItem('spin2.psram', $('vp2-psn').value); localStorage.setItem('spin2.psTiming', $('vp2-pstiming').value); } catch {}
    build.setStatus('PSRAM: ' + $('vp2-psn').selectedOptions[0].textContent + ($('vp2-psn').value !== '0' ? ', ' + $('vp2-pstiming').value + ' timing' : '') + ' (from the next run: Restart)', 'ok'); });
  $('vp2-speed').addEventListener('change', e => worker && worker.postMessage({ type: 'speed', speed: +e.target.value }));
  $('vp2-window').addEventListener('change', e => { windowSec = +e.target.value; draw(); });
  // the scroll wheel over the trace steps the trace's length through the timed lengths (up = longer, down = shorter);
  // it never lands on auto (index 0: chosen from the list). From auto it starts at the timed length nearest auto's span.
  trCv.addEventListener('wheel', e => {
    if (!e.deltaY) return; e.preventDefault();
    const s = $('vp2-window'), up = e.deltaY < 0;
    let i = s.selectedIndex;
    if (i <= 0) {
      let best = 1, bd = Infinity;
      for (let k = 1; k < s.options.length; k++) { const d = Math.abs(Math.log(+s.options[k].value / (lastSpan || 1e-5))); if (d < bd) { bd = d; best = k; } }
      i = best;
    } else i += up ? -1 : 1;                    // (v212: forward = zoom in, a shorter trace; it was forward = longer)
    i = Math.max(1, Math.min(s.options.length - 1, i));
    if (i !== s.selectedIndex) { s.selectedIndex = i; s.dispatchEvent(new Event('change')); }
  }, { passive: false });

  // ── pins: two rows of 32 (P0-P31 above P32-P63) ──
  // (lane 4, v262-pre5: the newcomer's stopper 8, lane 1's cure) IN A PANE TOO NARROW FOR 32 CIRCLES OF THE LEAST SIZE THE ROWS WRAP. Paused, with windows docked,
  // the pins' pane can be 247 px: the rows showed P0..P14 and P32..P46 and the rest were cut - no scroll, no wrap, and the pin that blinks (P56) not there.
  // Under 424 px (34 for the row's name + 32 x 12, the least circle) a row holds 16 pins - a P2 has four rows, a P1 two - and under 232 px it holds 8.
  // Where 32 fit, nothing is changed: two rows as he chose them (24 Dec: "we can keep the pin strips the ways they are").
  let traceAxis = null;      // (what the trace's time axis did at its last drawing - read by the checks through spin2vp2.pinGeom())
  const geom = () => {
    const w = pinCv.clientWidth, per = w >= 424 || w <= 0 ? 32 : w >= 232 ? 16 : 8, cell = Math.max(12, Math.min(20, (w - 40) / per));   // (v210: circles two thirds the size - Chip; they were up to 30)
    return { cell, x0: 34, y0: 6, rowH: cell + 15, per };
  };
  function pinAt(px, py) {
    const g = geom(); const col = Math.floor((px - g.x0) / g.cell), row = Math.floor((py - g.y0) / g.rowH);
    if (col < 0 || col >= g.per || row < 0 || row * g.per + col > 63) return -1;
    return row * g.per + col;
  }
  // the trace: a click on a pin's name shows it as OUT / pin voltage / IN rows (again: one row)
  trCv.addEventListener('click', e => {
    const r = trCv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (x > 46) return;
    const row = traceRows.find(q => y >= q.y0 && y < q.y1); if (!row) return;
    if (expanded.has(row.p)) expanded.delete(row.p); else expanded.add(row.p);
    try { localStorage.setItem('spin2.pinRows', JSON.stringify([...expanded])); } catch {}
    draw();
  });
  trCv.addEventListener('mousemove', e => { const r = trCv.getBoundingClientRect(); trCv.style.cursor = e.clientX - r.left <= 46 && traceRows.some(q => e.clientY - r.top >= q.y0 && e.clientY - r.top < q.y1) ? 'pointer' : ''; });
  // (lane 4, STYLE-GUIDE 11 E: the pointer tells the truth) the hand is shown over a pin that a press would drive - not over the row's name at the left, the
  // room past the last pin, a P1's missing second row, or any of it while no program is loaded (the whole canvas had the hand, always)
  pinCv.addEventListener('mousemove', e => { const r = pinCv.getBoundingClientRect(); const h = pinAt(e.clientX - r.left, e.clientY - r.top);
    const can = h >= 0 && !!worker && !!st && !(st.chip === 'p1' && h > 31), cur = can ? 'pointer' : 'default'; if (pinCv.style.cursor !== cur) pinCv.style.cursor = cur;
    if (h !== hover) { hover = h; draw(); } });
  pinCv.addEventListener('mouseleave', () => { hover = -1; draw(); });
  // clicking a pin drives it from outside (like a button to 3.3 V); click again to release it
  pinCv.addEventListener('click', e => {
    if (!worker || !st) return;
    const r = pinCv.getBoundingClientRect(), pin = pinAt(e.clientX - r.left, e.clientY - r.top);
    if (pin < 0 || (st.chip === 'p1' && pin > 31)) return;
    const level = ((st.ext[pin >> 5] >>> (pin & 31)) & 1) ^ 1;
    worker.postMessage({ type: 'input', pin, level });
    ACTIVE.add(pin);
  });

  // right-clicking a pin puts an analog source on it (what an ADC pin or a DAC-mode pin's ADC reads, when nothing
  // drives the pin): a steady voltage, a waveform, a sweep, noise or a WAV recording; the settings are kept for the
  // next run. analogSet: pin -> source spec (P2.setSource); wavs: recordings the sources play, sent to each worker.
  const analogSet = new Map(), wavs = new Map();
  // (v250-pre4; Chip asked on 12 Dec what the two simulators do not share: "analog sources on pins" was the one gap
  // the P1's hardware does not force.) AN ANALOG SOURCE ON A P1 PIN. A P1 pin is a logic input (high above about half of
  // 3.3 V), and the Virtual P1 knows voltages through its breadboard's solver alone - so a source set on a pin (the same
  // right-click and the same window as the P2's) IS A SIGNAL GENERATOR ON THAT PIN'S NODE, through 50 ohms, added to the
  // parts the worker is given: not written into the program's { breadboard } block. All the P2's kinds but a recording.
  const p1SrcLines = () => { let t = ''; for (const [pin, sp] of analogSet) { if (pin > 31 || !sp || sp.kind === 'wav') continue;
    const n = v => +(+v || 0).toPrecision(9); t += `\ngen P${pin} GND ${sp.kind || 'dc'} ${n(sp.v)} ${n(sp.kind === 'dc' ? 0 : sp.amp)} ${n(sp.f ?? 1000)} duty=${n(sp.duty ?? 0.5)} phase=${n(sp.phase)} rms=${n(sp.rms)} f0=${n(sp.f0 ?? 100)} f1=${n(sp.f1 ?? 10000)} dur=${n(sp.dur ?? 0.01)}${sp.log ? ' log' : ''} r=50`; } return t; };
  // (v258-pre18) the P1's circuit is built afresh when a pin source changes: the parts keep what was set on them while running
  // (a pot's position, a switch, a button, a light, a generator's settings) - they had gone back to the block's (the pot to 50%)
  const p1Parts = btext => { const t = (btext || '') + p1SrcLines(); if (!t.trim()) return null; const ps = Breadboard.parse(t).parts, ov = bb.liveSettings ? bb.liveSettings() : null;
    if (ov) for (const p of ps) { const o = ov.get(p.id); if (o) Object.assign(p, o); } return ps; };
  let anaPop = null;
  function closeAnalog() { if (anaPop) { anaPop.remove(); anaPop = null; } }
  function sendAnalog(pin) { if (!worker || !st) return; if (workerKind === 'p1') { if (pin < 32) worker.postMessage({ type: 'circuit', parts: p1Parts(bb.blockNow ? bb.blockNow() : p1Block) || [] }); return; } worker.postMessage({ type: 'source', pin, spec: analogSet.get(pin) || null }); }
  let p1Block = '';                // (the { breadboard } block's text as the Virtual P1 last had it)
  function sendWavs() { if (worker) for (const [id, w] of wavs) worker.postMessage({ type: 'wav', id, rate: w.rate, data: w.data }); }
  const hz = f => f >= 1e6 ? +(f / 1e6).toPrecision(4) + ' MHz' : f >= 1e3 ? +(f / 1e3).toPrecision(4) + ' kHz' : +(+f).toPrecision(4) + ' Hz';
  function describeSource(s) {
    if (!s) return '';
    const n = s.rms ? ` + ${+(s.rms * 1000).toPrecision(3)} mV rms noise` : '', pm = `${(+s.v).toFixed(2)} ± ${(+s.amp).toFixed(2)} V`;
    switch (s.kind) {
      case 'dc': return `${(+s.v).toFixed(2)} V` + n;
      case 'noise': return `${(+s.v).toFixed(2)} V, ${+(s.rms * 1000).toPrecision(3)} mV rms noise`;
      case 'sweep': return `sweep ${pm} ${hz(s.f0)} → ${hz(s.f1)} in ${s.dur} s${s.log ? ' (log)' : ''}` + n;
      case 'wav': return `${s.wav} ${pm}${s.loop === false ? '' : ', looped'}` + n;
      default: return `${s.kind} ${pm} ${hz(s.f)}` + n;
    }
  }
  // a WAV file's first channel as -1 .. 1 (PCM 8 / 16 / 24 / 32-bit or 32-bit float); else what the browser decodes
  async function readWav(file) {
    const buf = await file.arrayBuffer(), dv = new DataView(buf);
    const tag = o => String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));
    if (buf.byteLength > 44 && tag(0) === 'RIFF' && tag(8) === 'WAVE') {
      let o = 12, fmt = null;
      while (o + 8 <= buf.byteLength) {
        const id = tag(o), len = dv.getUint32(o + 4, true), b = o + 8;
        if (id === 'fmt ') fmt = { code: dv.getUint16(b, true) === 0xFFFE && len >= 26 ? dv.getUint16(b + 24, true) : dv.getUint16(b, true), ch: dv.getUint16(b + 2, true), rate: dv.getUint32(b + 4, true), bits: dv.getUint16(b + 14, true) };
        else if (id === 'data' && fmt) {
          const step = fmt.ch * fmt.bits / 8, n = Math.floor(Math.min(len, buf.byteLength - b) / step), out = new Float32Array(n), fl = fmt.code === 3;
          for (let k = 0; k < n; k++) {
            const q = b + k * step;
            out[k] = fl ? dv.getFloat32(q, true) : fmt.bits === 8 ? (dv.getUint8(q) - 128) / 128 : fmt.bits === 16 ? dv.getInt16(q, true) / 32768
              : fmt.bits === 24 ? ((dv.getUint8(q) | (dv.getUint8(q + 1) << 8) | (dv.getInt8(q + 2) << 16))) / 8388608 : dv.getInt32(q, true) / 2147483648;
          }
          if ((fmt.code === 1 && [8, 16, 24, 32].includes(fmt.bits)) || (fmt.code === 3 && fmt.bits === 32)) return { rate: fmt.rate, data: out };
        }
        o = b + len + (len & 1);
      }
    }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) throw new Error('not a PCM WAV file');
    const ac = new AC(), ab = await ac.decodeAudioData(buf.slice(0)); try { ac.close(); } catch {}
    return { rate: ab.sampleRate, data: ab.getChannelData(0).slice() };
  }
  pinCv.addEventListener('contextmenu', e => {
    const r = pinCv.getBoundingClientRect(), pin = pinAt(e.clientX - r.left, e.clientY - r.top);
    if (pin < 0) return;
    e.preventDefault(); closeAnalog();
    const s0 = Object.assign({ kind: 'dc', v: 1.65, amp: 0.5, f: 1000, phase: 0, duty: 0.5, f0: 100, f1: 10000, dur: 0.01, log: false, rms: 0, wav: '', loop: true }, analogSet.get(pin) || {});
    const opt = (v, t) => `<option value="${v}"${s0.kind === v ? ' selected' : ''}>${t}</option>`;
    const SRC_BOX = 110; // every number box the size of the sweep's period box (Chip, 10 Nov)
    // (lane 4, K: "in any field that takes a number") the box's eight figures - volts, hertz, percent, seconds - are text fields read by the app's reader
    // (window.spin2still.real: 1.65, 2.5e3, .5 - and $FF, 0x10, %101): they were the browser's number boxes, where a $ could not be typed at all.
    const nm = (id, v) => `<input id="${id}" type="text" inputmode="decimal" spellcheck="false" autocomplete="off" value="${v}" style="width:${SRC_BOX}px">`;
    anaPop = document.createElement('div'); anaPop.className = 'vp2-analog vp2-source';
    const onP1 = workerKind === 'p1';
    // (lane 4, C and B; from lane 5) its title bar as every window's: the name, then the buttons in the one order - detach, close - with the close mark at the
    // corner. Close was inside a group with "Smart pin state…", so the detach button came AFTER it, alone at the corner where every other window closes, and
    // the mark was 25 x 18 (the title bars' rule is for a mark that is the bar's own child).
    anaPop.innerHTML = `<div class="vp2-analog-head"><span class="src-title">P${pin} analog source</span>${onP1 ? '' : `<button class="ps-open" title="P${pin}'s smart pin registers by their Verilog names">Smart pin state…</button>`}<button class="x" title="Close">✕</button></div>
      <div class="vp2-analog-row"><select id="src-kind">${opt('dc', 'Steady voltage')}${opt('sine', 'Sine')}${opt('square', 'Square')}${opt('triangle', 'Triangle')}${opt('saw', 'Sawtooth')}${opt('sweep', 'Sine sweep')}${opt('noise', 'Noise')}${onP1 ? '' : opt('wav', 'WAV recording')}</select>${onP1 ? '<div class="dim" style="margin-top:4px;max-width:250px;white-space:normal">A P1 pin reads high above about 1.65 V. The source is on the pin through 50 Ω.</div>' : ''}</div>
      <div class="vp2-analog-row"><span class="src-vl">Level</span><input id="src-rng" type="range" min="0" max="3.3" step="0.01" value="${s0.v}">${nm('src-v', (+s0.v).toFixed(2), 58)} V</div>
      <div class="vp2-analog-row src-f src-amp">± ${nm('src-amp', s0.amp, 58)} V</div>
      <div class="vp2-analog-row src-f src-wave">at ${nm('src-f', s0.f, 80)} Hz <span class="src-f src-duty">duty ${nm('src-duty', Math.round(s0.duty * 100), 44)} %</span></div>
      <div class="vp2-analog-row src-f src-sweep">${nm('src-f0', s0.f0, 70)} → ${nm('src-f1', s0.f1, 80)} Hz in ${nm('src-dur', s0.dur, 110)} s <label><input id="src-log" type="checkbox"${s0.log ? ' checked' : ''}> log</label></div>
      <div class="vp2-analog-row src-f src-wav"><input id="src-file" type="file" accept=".wav,audio/*" style="width:180px"><label><input id="src-loop" type="checkbox"${s0.loop !== false ? ' checked' : ''}> loop</label></div>
      <div class="vp2-analog-row src-f src-wav dim src-wavname">${s0.wav ? esc(s0.wav) : 'No recording yet: its samples (-1 .. 1) are scaled by ±.'}</div>
      <div class="vp2-analog-row">noise ${nm('src-rms', +(s0.rms * 1000).toFixed(3), 58)} mV rms</div>
      <div class="vp2-analog-row"><button class="clr">Remove</button><span class="dim">Read by ADC pins (P_ADC_…) and a DAC pin's own ADC. Times run from when it is set.</span></div>`;
    document.body.append(anaPop);
    const q = id => anaPop.querySelector('#' + id), kind = q('src-kind');
    const place = () => { const pr = anaPop.getBoundingClientRect(); anaPop.style.left = Math.max(8, Math.min(window.innerWidth - pr.width - 8, e.clientX + 6)) + 'px'; anaPop.style.top = Math.max(8, e.clientY - pr.height - 8) + 'px'; };
    const show = () => {
      const k = kind.value;
      for (const el of anaPop.querySelectorAll('.src-f')) el.hidden = true;
      const on = c => { for (const el of anaPop.querySelectorAll('.' + c)) el.hidden = false; };
      if (k !== 'dc' && k !== 'noise') on('src-amp');
      if (['sine', 'square', 'triangle', 'saw'].includes(k)) { on('src-wave'); if (k === 'square') on('src-duty'); }
      if (k === 'sweep') on('src-sweep');
      if (k === 'wav') on('src-wav');
      anaPop.querySelector('.src-vl').textContent = k === 'dc' || k === 'noise' ? 'Level' : 'Centre';
      place();
    };
    let wavId = s0.wav;
    const SRC_NUMS = ['src-v', 'src-amp', 'src-f', 'src-duty', 'src-f0', 'src-f1', 'src-dur', 'src-rms'];
    const set = () => {
      const f = id => { const n = window.spin2still.real(q(id).value); return n === null ? 0 : n; }, v = Math.max(-0.3, Math.min(3.6, f('src-v')));
      const spec = { kind: kind.value, v, rms: Math.max(0, f('src-rms')) / 1000 };
      if (spec.kind !== 'dc' && spec.kind !== 'noise') spec.amp = Math.abs(f('src-amp'));
      if (['sine', 'square', 'triangle', 'saw'].includes(spec.kind)) { spec.f = Math.max(0, f('src-f')); spec.phase = 0; if (spec.kind === 'square') spec.duty = Math.max(0, Math.min(1, f('src-duty') / 100)); }
      if (spec.kind === 'sweep') Object.assign(spec, { f0: Math.max(0.001, f('src-f0')), f1: Math.max(0.001, f('src-f1')), dur: Math.max(1e-6, f('src-dur')), log: q('src-log').checked });
      if (spec.kind === 'wav') { spec.wav = wavId; spec.loop = q('src-loop').checked; }
      q('src-rng').value = v;
      analogSet.set(pin, spec); sendAnalog(pin); ACTIVE.add(pin); draw();
    };
    kind.addEventListener('change', () => { show(); set(); });
    q('src-rng').addEventListener('input', () => { q('src-v').value = (+q('src-rng').value).toFixed(2); set(); });
    // a value takes effect as it is typed (no Tab / click away needed); a half-typed number ("", "1e", "-") waits
    // (what cannot be read turns its box's edge red and says why, and nothing is set until it can - it is not thrown away; a beginning - "-", "1.", "$" - waits unmarked)
    const SRC_PART = /^[-+]?(\$|0[xb]|%{1,2}|\.|\d+\.|\d*\.?\d+e[-+]?)?$/i;
    const live = () => { const S = window.spin2still; let ok = true; for (const id of SRC_NUMS) { const el = q(id); if (el.closest('[hidden]')) continue; const t = el.value.trim(), n = S.real(t);
      if (n === null || !isFinite(n)) { ok = false; S.bad(el, SRC_PART.test(t) ? '' : S.NOTNUM + ' A figure with a fraction is read too: 1.65, 2.5e3.'); } else S.bad(el, ''); } if (ok) set(); };
    for (const id of SRC_NUMS) { q(id).addEventListener('input', live); q(id).addEventListener('change', live); }
    for (const id of ['src-log', 'src-loop']) q(id).addEventListener('change', set);
    q('src-file').addEventListener('change', async () => {
      const file = q('src-file').files[0]; if (!file) return;
      const nameEl = anaPop.querySelector('.src-wavname');
      try {
        const w = await readWav(file); wavs.set(file.name, w); wavId = file.name;
        if (worker) worker.postMessage({ type: 'wav', id: file.name, rate: w.rate, data: w.data });
        nameEl.textContent = `${file.name}: ${(w.data.length / w.rate).toFixed(2)} s at ${w.rate} Hz`;
        set();
      } catch (err) { nameEl.textContent = 'Could not read it: ' + (err && err.message || err); }
    });
    anaPop.querySelector('.x').onclick = closeAnalog;
    anaPop.querySelector('.clr').onclick = () => { analogSet.delete(pin); sendAnalog(pin); closeAnalog(); draw(); };
    { const po = anaPop.querySelector('.ps-open'); if (po) po.onclick = () => { closeAnalog(); pinWin.open(pin); }; }
    // (v258-pre18; Chip, 21 Dec 2026: "After removing the uninvited voltage source, I got to change the pot value and the voltage
    // source on P0 reappears. When I go to remove it, it's always at 1.65V and ... the pot is set back to 50%!") OPENING THE
    // WINDOW SETS NOTHING: it had applied its first settings at once (1.65 V steady), so a right-click to look - or to reach
    // Remove - put a source on the pin. A source is set when something in the window is changed.
    show();
  });
  document.addEventListener('mousedown', e => { if (anaPop && !anaPop.contains(e.target)) closeAnalog(); });
  // (lane 4, STYLE-GUIDE 11 A and J) Esc LEAVES THESE POP-UPS TOO - a pin's analog source, Decode, Listen, Monitors - as it leaves Chips…, Boot from… and the
  // memory's; and the focus goes back to the button that opened the pop-up. (Not when the key was a program's: the terminal's, a DEBUG display's, the USB
  // keyboard's box take Esc for themselves and say so.)
  document.addEventListener('keydown', e => { if (e.key !== 'Escape' || e.defaultPrevented) return; const mon = document.querySelector('.vp2-monpop');
    if (anaPop) closeAnalog(); else if (decPop) { closeDecode(); $('vp2-decode').focus(); } else if (lisPop) { closeListen(); $('vp2-listen').focus(); } else if (mon) { mon.remove(); $('vp2-monitor').focus(); } });

  function fitCanvas(cv, h) {
    const dpr = window.devicePixelRatio || 1, w = cv.clientWidth;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.height = h + 'px'; }
    const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); return ctx;
  }
  const bit = (arr, p) => (arr[p >> 5] >>> (p & 31)) & 1;
  const fmtT = s => s >= 0.9995 ? s.toFixed(3) + ' s' : s >= 0.9995e-3 ? (s * 1e3).toFixed(3) + ' ms' : (s * 1e6).toFixed(2) + ' µs';
  // short form for axis labels: 2 s, 400 ms, 50 µs
  const fmtAxis = s => { const t = (v, u) => (+v.toPrecision(3)) + ' ' + u; return s >= 0.9995 ? t(s, 's') : s >= 0.9995e-3 ? t(s * 1e3, 'ms') : t(s * 1e6, 'µs'); };

  let pinSig = '';
  function drawPins() {
    // (v233-pre28) Chip, of a Virtual P1 with one row of pins: "Why so much vertical gap here?" - the canvas kept the
    // height of a P2's two rows; a P1's is one row high
    const nPins = st && st.chip === 'p1' ? 32 : 64;                 // (a P1 has 32)
    // (lane 4, G: a canvas is drawn again only when its data changed) the pins were drawn at every report of a running chip - 24 times a second, about 500
    // drawing calls each - though no pin had changed. Everything the picture is made of is in this line; the same line, the same picture, nothing drawn.
    { const sig = JSON.stringify([nPins, st && [st.dir, st.out, st.inp, st.ext, st.smart, st.dac], hover, pinCv.clientWidth, window.devicePixelRatio, [...analogSet].map(([p, sp]) => [p, sp.v, sp.kind, sp.rms, p === hover ? describeSource(sp) : 0]), !!(document.fonts && document.fonts.check('10px Spin2Mono'))]);
      if (sig === pinSig && pinCv.width) return; pinSig = sig; }
    const g = geom(), ctx = fitCanvas(pinCv, g.y0 + g.rowH * Math.ceil(nPins / g.per) + 2);
    ctx.clearRect(0, 0, pinCv.clientWidth, pinCv.height);
    ctx.font = '10px "Spin2Mono", monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    ctx.fillStyle = '#6b7280'; ctx.textAlign = 'right';
    for (let r = 0; r * g.per < nPins; r++) ctx.fillText('P' + r * g.per, g.x0 - 6, g.y0 + r * g.rowH + g.cell / 2 - 5);      // (each row's first pin at its left: P0, P32 - or P0, P16, P32, P48)
    ctx.textAlign = 'center';
    for (let p = 0; p < nPins; p++) {
      const row = Math.floor(p / g.per), col = p % g.per, x = g.x0 + col * g.cell + g.cell / 2, y = g.y0 + row * g.rowH + g.cell / 2, r = g.cell * 0.36;
      const dir = st ? bit(st.dir, p) : 0, out = st ? bit(st.out, p) : 0, inp = st ? bit(st.inp, p) : 0, ext = st ? bit(st.ext, p) : 0, smart = st ? st.smart[p] : 0;
      const dacv = st && st.dac ? st.dac[p] : null;
      if (dacv) {                                   // DAC output: an amber gauge filled to the level
        const [lv, fs] = dacv, frac = lv < 0 ? 0.5 : Math.max(0, Math.min(1, lv / 255));
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = '#2a2116'; ctx.fill();
        ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
        ctx.fillStyle = lv < 0 ? '#f0a84a88' : '#f0a84a'; ctx.fillRect(x - r, y + r - 2 * r * frac, 2 * r, 2 * r * frac); ctx.restore();
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.strokeStyle = '#f0a84a'; ctx.lineWidth = 1.2; ctx.stroke();
        if (p === hover) { ctx.fillStyle = '#f0c27a'; ctx.fillText(lv < 0 ? 'noise' : (fs * lv / 255).toFixed(2) + ' V', x, y - r - 13); }
        if (p === hover) { ctx.beginPath(); ctx.arc(x, y, r + 5, 0, Math.PI * 2); ctx.strokeStyle = '#ffffff55'; ctx.stroke(); }
        if (col % 4 === 0 || p === hover) { ctx.fillStyle = p === hover ? '#e6e9ef' : '#6b7280'; ctx.fillText(String(p), x, y + r + 3); }
        continue;
      }
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
      if (dir && out) {                             // driven high
        ctx.save(); ctx.shadowColor = '#7CFFB0'; ctx.shadowBlur = 10; ctx.fillStyle = '#5CF59A'; ctx.fill(); ctx.restore();
      } else if (dir) {                             // driven low
        ctx.fillStyle = '#1d3a2a'; ctx.fill(); ctx.strokeStyle = '#3f8f63'; ctx.lineWidth = 1.2; ctx.stroke();
      } else if (ext) {                             // input, pulled high from outside (you clicked it)
        ctx.fillStyle = '#4aa3ff'; ctx.fill();
      } else {                                      // input, floating/low
        ctx.strokeStyle = inp ? '#4aa3ff' : '#3a404c'; ctx.lineWidth = 1.2; ctx.stroke();
      }
      if (smart) { ctx.beginPath(); ctx.arc(x, y, r + 3, 0, Math.PI * 2); ctx.strokeStyle = '#c792ea'; ctx.lineWidth = 1; ctx.stroke(); }
      if (analogSet.has(p)) {                       // an analog source set from here: a cyan arc for its (centre) level,
        const sp = analogSet.get(p), f = Math.max(0, Math.min(1, sp.v / 3.3));   // dashed when it varies
        ctx.beginPath(); ctx.arc(x, y, r + 1.5, Math.PI / 2, Math.PI / 2 + f * Math.PI * 2); ctx.strokeStyle = '#5ee0e6'; ctx.lineWidth = 2;
        if (sp.kind !== 'dc' || sp.rms) ctx.setLineDash([3, 2]);
        ctx.stroke(); ctx.setLineDash([]);
        if (p === hover) { ctx.fillStyle = '#9feff2'; ctx.fillText(describeSource(sp) + ' in', x, y - r - 13); }
      }
      if (p === hover) { ctx.beginPath(); ctx.arc(x, y, r + 5, 0, Math.PI * 2); ctx.strokeStyle = '#ffffff55'; ctx.stroke(); }
      if (col % 4 === 0 || p === hover) { ctx.fillStyle = p === hover ? '#e6e9ef' : '#6b7280'; ctx.fillText(String(p), x, y + r + 3); }
    }
  }

  function drawTrace() {
    const pins = [...ACTIVE].sort((a, b) => a - b).slice(0, 24);
    // DAC pins get taller rows, so their analog level reads as a waveform
    const dacPins = new Set(); if (st && st.dac) st.dac.forEach((d, p) => { if (d) dacPins.add(p); }); for (const d of dacEvents) dacPins.add(d[1]);
    // pins with an analog source (now, or within what the worker sent) get them too: the source's voltage in cyan
    const srcPins = new Set(analogSet.keys()); if (srcCache) for (const p of Object.keys(srcCache.pins)) srcPins.add(+p);
    if (st && st.circ) for (const p of Object.keys(st.circ.pins)) srcPins.add(+p);     // (breadboard pins: their nodes' voltages)
    const rowOf = pins.map(p => expanded.has(p) ? ROWS_H : dacPins.has(p) || srcPins.has(p) ? 46 : 20), rowTop = [];      /* (lane 4, B: a pin's name at the left is pressed to open its three rows - 46 x 18 it was, 20 high now: a row is its own target, with no room between) */ { let y = 4; for (const r of rowOf) { rowTop.push(y); y += r; } }
    traceRows = pins.map((p, i) => ({ p, y0: rowTop[i], y1: rowTop[i] + rowOf[i] }));
    const rowH = 18, top = 4, totalH = rowOf.reduce((a, b) => a + b, 0), h = Math.max(46, top + totalH + 20);
    const ctx = fitCanvas(trCv, h), W = trCv.clientWidth, x0 = 46;
    ctx.clearRect(0, 0, W, h);
    // (lane 4; the newcomer: "its pins." - the sentence was drawn with the alignment the last trace's figures left behind, ending at x0: two words of it showed)
    if (!st || !pins.length) { ctx.fillStyle = '#6b7280'; ctx.font = '12px Bench UI, system-ui'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillText(st ? 'No pins have been driven yet.' : `Run a program on the Virtual ${build.chip() === 'p1' ? 'P1' : 'P2'} to see its pins.`, 10, 26); return; }
    const now = st.seconds;
    let span = windowSec;
    if (!span) {                                    // automatic: wide enough for the last few dozen edges, never more than has run
      const recent = events.slice(-40);
      const firstT = recent.length > 1 ? recent[0].s : 0;
      const steps = [1e-5, 2e-5, 5e-5, 1e-4, 2e-4, 5e-4, 1e-3, 2e-3, 5e-3, 1e-2, 2e-2, 5e-2, 0.1, 0.2, 0.5, 1, 2, 5, 10];
      const want = Math.max(1e-5, Math.min(10, (now - firstT) * 1.15));
      span = steps.find(v => v >= want) || 10;
      span = Math.min(span, Math.max(now, 1e-5));
      if (paused && paused.why === 'clock' && st.freq) span = Math.min(span, CLOCK_VIEW / st.freq);   // (stepping by clocks: a window the clocks show in)
    }
    lastSpan = span;
    const t0 = now - span, sx = t => x0 + (t - t0) / span * (W - x0 - 8);
    // time grid
    ctx.strokeStyle = '#1f242c'; ctx.fillStyle = '#6b7280'; ctx.font = '10px "Spin2Mono", monospace'; ctx.textAlign = 'center';
    // (lane 4) IN A NARROW PANE THE TIMES DO NOT RUN INTO ONE ANOTHER: a time at every second line where they have room (as it was), at every fourth, or at the
    // two ends only - in the 249 px pane of a paused, narrow panel they read "-3.64 s-2.91 s-2.18 s-1.46 s-728 ms now" as one word
    const axT = i => i === 10 ? 'now' : '−' + fmtAxis(span * (1 - i / 10)), axGap = (W - x0 - 8) / 10, axW = Math.max(...[0, 2, 4, 6, 8].map(i => ctx.measureText(axT(i)).width)) + 8, axN = axGap * 2 >= axW ? 2 : axGap * 4 >= axW ? 4 : 10;
    for (let i = 0; i <= 10; i++) {
      const x = x0 + i / 10 * (W - x0 - 8); ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, top + totalH); ctx.stroke();
      if ((10 - i) % axN === 0) ctx.fillText(axT(i), x, top + totalH + 4);
    }
    traceAxis = { every: axN, gap: axGap, need: axW };
    // short windows: a tick at every system clock (each 10th taller), so clock steps can be counted
    if (st.freq && span * st.freq <= 400) {
      const c1 = Math.round(now * st.freq), c0 = Math.ceil(t0 * st.freq);
      ctx.strokeStyle = '#3a4150'; ctx.beginPath();
      for (let c = c0; c <= c1; c++) { const x = Math.round(sx(c / st.freq)) + 0.5, l = (c1 - c) % 10 === 0 ? 5 : 2; ctx.moveTo(x, top + totalH); ctx.lineTo(x, top + totalH - l); }
      ctx.stroke();
    }
    ctx.textAlign = 'right';
    { const key = srcPins.size && worker ? span + ':' + Math.max(1, Math.round(W - x0 - 8)) : ''; if (worker && key !== srcTraceKey) { srcTraceKey = key; worker.postMessage({ type: 'srcTrace', span: key ? span : 0, cols: key ? Math.max(1, Math.round(W - x0 - 8)) : 0 }); } }
    {   // pins shown as OUT / pin / IN rows: ask the worker for their columns over this window (with each report while running)
      const ex = pins.filter(p => expanded.has(p)), cols = Math.max(1, Math.round(W - x0 - 8));
      const key = ex.length && worker ? ex.join(',') + ':' + span + ':' + cols : '';
      if (worker && key !== rowsKey) { rowsKey = key; if (!key) rowsCache = null; worker.postMessage({ type: 'pinRows', pins: ex, span: key ? span : 0, cols: key ? cols : 0 }); }
    }
    const firstIdx = (() => { let lo = 0, hi = events.length; while (lo < hi) { const m = (lo + hi) >> 1; if (events[m].s < t0) lo = m + 1; else hi = m; } return lo; })();
    const dacIdx = (() => { let lo = 0, hi = dacEvents.length; while (lo < hi) { const m = (lo + hi) >> 1; if (dacEvents[m][0] < t0) lo = m + 1; else hi = m; } return lo; })();
    // HDMI pins: their bits come from the worker for short windows (generated from the streamer's samples)
    const H = st.hdmi, hdmiPins = new Set(), shown0 = new Set(pins);
    if (H && H.to >= t0) for (const b of H.bases) for (let j = 0; j < 8; j++) hdmiPins.add(b + j);
    if (hdmiPins.size && span <= HDMI_BITS_SPAN && worker && !hdmiReq) {
      const from = Math.max(t0, H.from), to = Math.min(now, H.to + 20 / st.freq);
      if (!hdmiCache || Math.abs(hdmiCache.from - from) > span * 0.01 || Math.abs(hdmiCache.to - to) > span * 0.01) { hdmiReq = ++hdmiSeq; worker.postMessage({ type: 'hdmiBits', id: hdmiReq, from, to }); }
    }
    const firstHdmiRow = pins.findIndex(p => hdmiPins.has(p));
    // composite DAC pins (a colour-space converter in NTSC / PAL mode): the waveform with its chroma comes from the
    // worker, a pixel column at a time; the pin log holds the luma steps with each one's chroma swing (drawn as a band)
    const C = st.comp, compShown = C && C.to >= t0 && C.pins.some(p => shown0.has(p));
    const compCols = Math.max(1, Math.round(W - x0 - 8));
    // while running, the worker sends the waveform with each report (for this window); paused, it's asked for here
    { const key = compShown && worker ? span + ':' + compCols : ''; if (worker && key !== compTraceKey) { compTraceKey = key; worker.postMessage({ type: 'compTrace', span: key ? span : 0, cols: compCols }); } }
    if (compShown && worker && !compReq && !st.running) {
      const cols = compCols;
      if (!compCache || compCache.cols !== cols || Math.abs(compCache.from - t0) > span * 0.002 || Math.abs(compCache.to - now) > span * 0.002) { compReq = ++hdmiSeq; worker.postMessage({ type: 'compWave', id: compReq, from: t0, to: now, cols }); }
    }
    // DAC levels in the window, summed up per pixel column and pin: { x[], first[], mn[], mx[], last[] } (one pass)
    const dacCols = new Map(), shown = shown0;
    for (let k = dacIdx; k < dacEvents.length; k++) {
      const d = dacEvents[k], p = d[1]; if (d[0] > now) break; if (!shown.has(p)) continue;   // (past now: a level on its way to the pin, drawn when the run gets there)
      let c = dacCols.get(p); if (!c) dacCols.set(p, c = { x: [], first: [], mn: [], mx: [], last: [], band: [] });
      // (a converter pin in NTSC / PAL mode carries its chroma swing as d[4], d[5]: the column spans it)
      const x = Math.round(sx(d[0])), v = d[2], lo = v === null ? Infinity : d[4] ?? v, hi = v === null ? -Infinity : d[5] ?? v, n = c.x.length - 1;
      const bd = v !== null && d[4] !== undefined ? [d[4], d[5]] : null;     // (the swing the column's last level keeps up)
      if (n < 0 || c.x[n] !== x) { c.x.push(x); c.first.push(v); c.mn.push(lo); c.mx.push(hi); c.last.push(v); c.band.push(bd); continue; }
      if (v !== null) { if (c.first[n] === null) c.first[n] = v; if (lo < c.mn[n]) c.mn[n] = lo; if (hi > c.mx[n]) c.mx[n] = hi; }
      c.last[n] = v; c.band[n] = bd;
    }
    pins.forEach((p, i) => {
      const yHi = rowTop[i] + 3, yLo = rowTop[i] + rowOf[i] - 4;
      if (expanded.has(p)) { drawRows(p, rowTop[i]); return; }
      if (hdmiPins.has(p)) { drawHdmiPin(p, i === firstHdmiRow, yHi, yLo); return; }
      ctx.fillStyle = '#8b93a3'; ctx.fillText('P' + p, x0 - 8, yHi + 2);
      const srcRow = srcPins.has(p);
      if (srcRow) drawSource(p, yHi, yLo);
      // a DAC pin (now, or within the window): its analog level as an amber line, full scale at the top
      const dc = dacCols.get(p), isDac = (st.dac && st.dac[p]) || dc;
      if (isDac) {
        // drawn a pixel column at a time (each column's lowest to highest level), however many changes there are
        let lv = null, band = null;
        for (let k = dacIdx - 1; k >= 0; k--) if (dacEvents[k][1] === p) { const e = dacEvents[k]; lv = e[2]; band = lv !== null && e[4] !== undefined ? [e[4], e[5]] : null; break; }
        const yv = v => yLo - (v < 0 ? 0.5 : v / 255) * (yLo - yHi);
        ctx.strokeStyle = '#f0a84a'; ctx.lineWidth = 1.4; ctx.beginPath();
        let drawing = lv !== null, bx = Math.max(x0, Math.round(sx(0)));
        // a level with a chroma swing holds its band up to the next change (a stroke per pixel column)
        const hold = to => { if (band && drawing) { for (let xx = bx + 1; xx < to; xx++) { ctx.moveTo(xx, yv(band[0])); ctx.lineTo(xx, yv(band[1])); } ctx.moveTo(to, yv(lv)); } };
        if (drawing) ctx.moveTo(bx, yv(lv));
        if (dc) for (let j = 0; j < dc.x.length; j++) {
          const x = dc.x[j];
          hold(x);
          if (drawing) ctx.lineTo(x, yv(lv));
          if (dc.mn[j] <= dc.mx[j]) {
            if (!drawing) { ctx.moveTo(x, yv(dc.first[j])); drawing = true; }
            ctx.lineTo(x, yv(dc.mn[j])); ctx.lineTo(x, yv(dc.mx[j]));
          }
          lv = dc.last[j]; band = dc.band[j]; bx = x;
          if (lv === null) drawing = false; else if (drawing) ctx.lineTo(x, yv(lv));
        }
        hold(Math.round(W - 8));
        if (drawing) ctx.lineTo(W - 8, yv(lv));
        const cw = compCache && compCache.pins && compCache.pins[p];
        if (cw) {                                  // the composite waveform over the stretch it covers (the luma line elsewhere)
          const [mn, mx] = cw, n = mn.length, cx = j => sx(compCache.from + (compCache.to - compCache.from) * (j + 0.5) / n);
          let ja = mn.findIndex(v => v !== null), jb = n - 1; while (jb >= 0 && mn[jb] === null) jb--;
          if (ja >= 0) {
            // the luma line where the waveform has nothing: before and after its stretch and in any gap (a Path2D clip,
            // so the luma path being stroked is kept)
            const half = (sx(compCache.to) - sx(compCache.from)) / n / 2 + 0.5, keep = new Path2D();
            keep.rect(0, 0, Math.max(0, cx(ja) - half), h); keep.rect(cx(jb) + half, 0, W, h);
            for (let j = ja; j <= jb; j++) if (mn[j] === null) { let e = j; while (e + 1 <= jb && mn[e + 1] === null) e++; keep.rect(cx(j) - half, 0, cx(e) - cx(j) + 2 * half, h); j = e; }
            ctx.save(); ctx.clip(keep); ctx.stroke(); ctx.restore();
            ctx.beginPath(); let on = false;
            for (let j = ja; j <= jb; j++) {
              if (mn[j] === null) { on = false; continue; }
              const x = cx(j);
              if (!on) { ctx.moveTo(x, yv(mn[j])); on = true; } else ctx.lineTo(x, yv(mn[j]));
              if (mx[j] !== mn[j]) { ctx.lineTo(x, yv(mx[j])); ctx.moveTo(x, yv(mn[j])); }
            }
            ctx.lineWidth = 1; ctx.stroke();
          } else ctx.stroke();
        } else ctx.stroke();
        if (st.dac && st.dac[p]) { const [v, fs, lo, hi] = st.dac[p]; ctx.fillStyle = '#f0c27a'; ctx.textAlign = 'right'; ctx.fillText(v < 0 ? 'noise' : lo !== undefined && hi > lo ? (fs * lo / 255).toFixed(2) + '–' + (fs * hi / 255).toFixed(2) + 'V' : (fs * v / 255).toFixed(2) + 'V', W - 10, yHi + 2); }
        return;
      }
      const w = p >> 5, b = p & 31;
      // level and drive just before the window
      const before = events[firstIdx - 1];
      let lvl = before ? (((w ? before.o1 : before.o0) >>> b) & 1) : 0, drv = before ? (((w ? before.d1 : before.d0) >>> b) & 1) : 0;
      if (!before && events[firstIdx]) { const e = events[firstIdx]; lvl = ((w ? e.o1 : e.o0) >>> b) & 1; drv = ((w ? e.d1 : e.d0) >>> b) & 1; }
      // stretches where too many edges arrived to send them all
      const busyBands = () => { for (const bz of busy) if ((((w ? bz.m1 : bz.m0) >>> b) & 1) && bz.to > t0) {
        ctx.fillStyle = '#5CF59A55'; ctx.fillRect(Math.max(x0, sx(bz.from)), yHi, Math.max(2, sx(bz.to) - Math.max(x0, sx(bz.from))), yLo - yHi);
      } };
      ctx.strokeStyle = '#5CF59A'; ctx.lineWidth = 1.4; ctx.beginPath();
      let x = Math.max(x0, sx(0)), lastX = -1, dense = 0, band = false;
      const y = () => !drv ? (yHi + yLo) / 2 : lvl ? yHi : yLo;
      if (srcRow) {                                 // under a source's waveform: the digital level only where the pin is driven
        ctx.lineWidth = 1.2; let k = firstIdx, xd = x;
        const seg = xe => { if (drv) { ctx.moveTo(xd, y()); ctx.lineTo(xe, y()); } xd = xe; };
        for (; k < events.length; k++) { const e = events[k]; if (e.s > now) break; const nl = ((w ? e.o1 : e.o0) >>> b) & 1, nd = ((w ? e.d1 : e.d0) >>> b) & 1; if (nl === lvl && nd === drv) continue; const ex = sx(e.s); seg(ex); if (drv && nd) { ctx.moveTo(ex, y()); lvl = nl; ctx.lineTo(ex, y()); } lvl = nl; drv = nd; }
        seg(W - 8); ctx.stroke(); busyBands(); return;
      }
      ctx.moveTo(x, y());
      for (let k = firstIdx; k < events.length; k++) {
        const e = events[k]; if (e.s > now) break;     // (past now: a change on its way to the pin - an output's lag - is drawn when the run gets there)
        const nl = ((w ? e.o1 : e.o0) >>> b) & 1, nd = ((w ? e.d1 : e.d0) >>> b) & 1;
        if (nl === lvl && nd === drv) continue;
        const ex = sx(e.s), px = Math.round(ex);
        if (px === lastX) {                           // more edges in the same pixel: one full-height stroke for them all
          lvl = nl; drv = nd;
          if (!band) { ctx.lineTo(px, yHi); ctx.lineTo(px, yLo); band = true; dense++; }
          ctx.moveTo(px, y()); continue;
        }
        band = false;
        ctx.lineTo(ex, y()); lvl = nl; drv = nd; ctx.lineTo(ex, y()); lastX = px;
      }
      ctx.lineTo(W - 8, y()); ctx.stroke();
      busyBands();
    });
    // a pin as three rows on the trace's time axis: OUT (what drives the pad; mid line: not driving), the pin's voltage
    // (0 .. 3.3 V, the logic threshold dashed), IN (as a cog reads it); a pixel column each, from the worker
    function drawRows(p, top) {
      const R = rowsCache && rowsCache.pins && rowsCache.pins[p], n = R ? R.out[0].length : 0;
      const cx = j => sx(rowsCache.from + (rowsCache.to - rowsCache.from) * (j + 0.5) / n);
      const lanes = [['OUT', top + 2, ROW_LOGIC], ['pin', top + 2 + ROW_LOGIC + 2, ROW_VOLT], ['IN', top + 2 + ROW_LOGIC + 2 + ROW_VOLT + 2, ROW_LOGIC]];
      ctx.save(); ctx.textAlign = 'right'; ctx.font = '10px "Spin2Mono", monospace';
      // (labels: OUT and IN beside their rows; the pin's name and "pin" in the voltage row)
      ctx.fillStyle = '#6b7280'; ctx.fillText('OUT', x0 - 8, lanes[0][1] + 10); ctx.fillText('IN', x0 - 8, lanes[2][1] + 10); ctx.fillText('pin', x0 - 8, lanes[1][1] + 24);
      ctx.fillStyle = '#c8cdd8'; ctx.fillText('P' + p, x0 - 8, lanes[1][1] + 11);
      ctx.strokeStyle = '#1f242c'; ctx.beginPath(); ctx.moveTo(x0 - 40, top + ROWS_H - 1); ctx.lineTo(W - 8, top + ROWS_H - 1); ctx.stroke();
      const logic = (A, y0, hh, col) => {                 // A: [mn, mx] per column; -1 = not driving
        const yv = v => v < 0 ? y0 + hh / 2 : v ? y0 + 1 : y0 + hh - 1;
        ctx.strokeStyle = col; ctx.lineWidth = 1.3; ctx.beginPath(); let prev = null;
        for (let j = 0; j < n; j++) {
          const a = A[0][j], b = A[1][j]; if (a === null) { prev = null; continue; }
          const x = cx(j); if (x < x0) continue;
          // (a column holding both levels: a full stroke; the line goes on from its higher one)
          if (prev === null) ctx.moveTo(x, yv(a)); else { ctx.lineTo(x, yv(prev)); ctx.lineTo(x, yv(a)); }
          if (a !== b) { ctx.lineTo(x, yv(b)); }
          prev = b;
        }
        if (prev !== null) ctx.lineTo(W - 8, yv(prev));
        ctx.stroke();
      };
      if (R) {
        logic(R.out, lanes[0][1], ROW_LOGIC, '#f5d742');
        { const [, y0, hh] = lanes[1], yv = v => y0 + hh - 1 - Math.max(0, Math.min(1, v / 3.3)) * (hh - 2);
          const vt = rowsCache.vt ? rowsCache.vt[Object.keys(rowsCache.pins).map(Number).indexOf(p)] || 1.545 : 1.545;
          ctx.strokeStyle = '#5ee0e633'; ctx.setLineDash([2, 3]); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x0, yv(vt)); ctx.lineTo(W - 8, yv(vt)); ctx.stroke(); ctx.setLineDash([]);
          ctx.strokeStyle = '#5ee0e6'; ctx.lineWidth = 1.3; ctx.beginPath(); let on = false;
          for (let j = 0; j < n; j++) { const a = R.v[0][j], b = R.v[1][j]; if (a === null) { on = false; continue; } const x = cx(j); if (x < x0) continue;
            if (!on) { ctx.moveTo(x, yv(a)); on = true; } else ctx.lineTo(x, yv(a)); if (b !== a) { ctx.lineTo(x, yv(b)); ctx.moveTo(x, yv(a)); } }
          ctx.stroke(); }
        logic(R.in, lanes[2][1], ROW_LOGIC, '#5CF59A');
        const L = R.lag;
        if (L) {                                         // (in the voltage row's top right, on a dark box so the curve doesn't hide it)
          const tx = (L.ideal ? 'ideal' : 'real') + ' timing: OUT → pin ' + L.outPin + ' clocks, pin → IN ' + L.pinIn, tw = ctx.measureText(tx).width, ty = lanes[1][1] + 9;
          ctx.fillStyle = '#0f1217d0'; ctx.fillRect(W - 14 - tw, ty - 9, tw + 6, 12); ctx.textAlign = 'right'; ctx.fillStyle = '#9aa3b2'; ctx.fillText(tx, W - 10, ty);
        }
      } else { ctx.fillStyle = '#6b7280'; ctx.textAlign = 'left'; ctx.fillText('…', x0 + 6, top + 30); }
      ctx.restore();
    }
    // an analog source's voltage on its pin's row (0 .. 3.3 V bottom to top), a pixel column at a time from the worker
    function drawSource(p, yHi, yLo) {
      const yv = v => yLo - Math.max(0, Math.min(1, v / 3.3)) * (yLo - yHi), c = srcCache && srcCache.pins[p];
      ctx.save();
      ctx.strokeStyle = '#5ee0e622'; ctx.lineWidth = 1; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(x0, yv(1.65)); ctx.lineTo(W - 8, yv(1.65)); ctx.stroke(); ctx.setLineDash([]);
      if (c) {
        const [mn, mx] = c, n = mn.length, cx = j => sx(srcCache.from + (srcCache.to - srcCache.from) * (j + 0.5) / n);
        ctx.strokeStyle = '#5ee0e6'; ctx.lineWidth = 1.3; ctx.beginPath(); let on = false;
        for (let j = 0; j < n; j++) {
          if (mn[j] === null) { on = false; continue; }
          const x = cx(j); if (x < x0) continue;
          if (!on) { ctx.moveTo(x, yv(mn[j])); on = true; } else ctx.lineTo(x, yv(mn[j]));
          if (mx[j] !== mn[j]) { ctx.lineTo(x, yv(mx[j])); ctx.moveTo(x, yv(mn[j])); }
        }
        ctx.stroke();
      }
      const sp = analogSet.get(p) || (st && st.circ && st.circ.pins[p] !== undefined ? { breadboard: true, pad: st.circ.pads && st.circ.pads[p] } : null);
      if (sp) { const tx = sp.breadboard ? (sp.pad ? sp.pad.mode : st.circ.user ? 'breadboard' : 'pin') : describeSource(sp), tw = ctx.measureText(tx).width; ctx.fillStyle = '#0f121740'; ctx.fillRect(W - 14 - tw, yHi - 3, tw + 6, 13); ctx.textAlign = 'right'; ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = '#0f1217c0'; ctx.strokeText(tx, W - 10, yHi + 2); ctx.fillStyle = '#c8f7f9'; ctx.fillText(tx, W - 10, yHi + 2); }
      ctx.restore();
    }
    function drawHdmiPin(p, label, yHi, yLo) {
      ctx.fillStyle = '#8b93a3'; ctx.fillText('P' + p, x0 - 8, yHi + 2);
      const xa = Math.max(x0, sx(Math.max(t0, H.from))), xb = Math.min(W - 8, sx(Math.min(now, H.to)));
      // before the HDMI samples: the pin's ordinary trace level (low: driven, not yet streaming)
      ctx.strokeStyle = '#5CF59A'; ctx.lineWidth = 1.4;
      if (xa > x0) { ctx.beginPath(); ctx.moveTo(x0, yLo); ctx.lineTo(xa, yLo); ctx.stroke(); }
      const c = hdmiCache && hdmiCache.pins && hdmiCache.pins[p];
      let bx0 = xb, bx1 = xb;
      if (c && span <= HDMI_BITS_SPAN) {
        bx0 = Math.max(xa, sx(hdmiCache.from)); bx1 = Math.min(xb, sx(hdmiCache.to));
        let lv = c[0];
        ctx.beginPath(); ctx.moveTo(bx0, lv ? yHi : yLo);
        for (let k = 1; k < c.length; k++) { const x = sx(c[k]); if (x < bx0) { lv ^= 1; continue; } if (x > bx1) break; ctx.lineTo(x, lv ? yHi : yLo); lv ^= 1; ctx.lineTo(x, lv ? yHi : yLo); }
        ctx.lineTo(bx1, lv ? yHi : yLo); ctx.stroke();
      }
      // the rest of the HDMI stretch: a band (zoom in to 60 µs or less for the bits)
      ctx.fillStyle = '#5CF59A30';
      if (bx0 > xa) ctx.fillRect(xa, yHi, bx0 - xa, yLo - yHi);
      if (xb > bx1) ctx.fillRect(bx1, yHi, xb - bx1, yLo - yHi);
      if (label && (bx0 - xa > 120 || xb - bx1 > 120)) { ctx.save(); ctx.fillStyle = '#9fe8bd'; ctx.textAlign = 'left'; ctx.fillText(span <= HDMI_BITS_SPAN ? 'HDMI (TMDS bits loading…)' : 'HDMI: zoom the trace to 60 µs or less to see the TMDS bits', (bx0 - xa > 120 ? xa : bx1) + 6, yHi + 2); ctx.restore(); }
    }
    // decoded bytes over their rows
    if (decoders.length) {
      const anns = P2Decoders.run(events, decoders, st ? st.seconds : Infinity, { busy, sync: decSync });
      ctx.font = '10px "Spin2Mono", monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const an of anns) {
        const i = pins.indexOf(an.pin); if (i < 0 || an.t1 < t0) continue;
        const xa = Math.max(x0, sx(an.t0)), xb = Math.max(xa + 1, sx(an.t1)), yA = rowTop[i] + 1, hA = rowOf[i] - 2;
        if (an.mark) { ctx.fillStyle = '#ffd65c'; ctx.fillText(an.label, xa, yA + hA / 2); continue; }
        ctx.fillStyle = an.error ? 'rgba(255, 90, 100, 0.30)' : 'rgba(90, 160, 255, 0.28)'; ctx.fillRect(xa, yA, xb - xa, hA);
        ctx.strokeStyle = an.error ? '#ff7a85' : '#7fb6ff'; ctx.lineWidth = 1; ctx.strokeRect(xa + 0.5, yA + 0.5, xb - xa - 1, hA - 1);
        if (xb - xa > ctx.measureText(an.label).width + 4) { ctx.fillStyle = '#eaf2ff'; ctx.fillText(an.label, (xa + xb) / 2, yA + hA / 2 + 1); }
      }
      ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'right';
    }
  }

  const cogSaid = [];          // (lane 3) what each cog's box said last and when: see drawCogs
  function drawCogs() {
    // (lane 4, G) the cogs' chips were made anew at every report of a running chip - 24 times a second: a hover's hint never came up over them. Now they are
    // mended in place (window.spin2still, src/syswin.js): a chip is the same element, only its address and its hint are written when they change.
    const put = window.spin2still.put;
    if (!st) { put(cogEl, ''); return; }
    put(cogEl, st.cogs.map((c, i) => {
      // (lane 4; from lane 3, stage 2: "wraps to two rows with eight cogs at 1366 px"; his rule of 23 Dec: "The drop hints tell it all. These text descriptions
      // need be very limited.") a running cog's box says its address alone - five digits are the hub's, three the cog's own ($000..$1FF) or the LUT's
      // ($200..$3FF) - a stopped one "off", a waiting one "wait", and the hover says all of it in words: eight cogs are one row at 1366 and at 1280 whatever
      // they do (at most 8 x 62 px; "hub $01234" made a box 86 px and "stopped" 60: seven stopped cogs and one running were two rows)
      const hub = c.pc >= 0x400, at = '$' + c.pc.toString(16).toUpperCase().padStart(hub ? 5 : 3, '0');
      // (lane 4; the newcomer, FINDINGS-9: "off" in the box and "stopped" in its hover were two words for one state; and neither cog nor LUT was said anywhere)
      const p1c = workerKind === 'p1', place = (hub ? 'in hub memory (which all the cogs share)' : c.pc >= 0x200 && !p1c ? 'in its lookup RAM (the LUT, $200 to $3FF)' : 'in its own memory') + ' at ' + at;      // (it begins "cog n: " and ends with the address: lane 3's check of these boxes reads both)
      let where = !c.on ? 'off' : c.wait ? 'wait' : at, tip = 'one of the chip\'s eight processors - ' + (!c.on ? 'off: nothing runs in it' : (c.wait ? 'waiting ' : 'running ') + place);
      // (lane 3, the robot's batch on pre4, rule G: "the cog chips ... are written 244 times a second while running") AN ADDRESS NOBODY CAN READ IS NOT WRITTEN: while the chip
      // runs a running cog's address moves at every report, 24 to 30 times a second - eight boxes, their words and their hovers, 4,832 writes in ten seconds, and a hover's hint
      // over a box was taken down as often. Running, a box's word (its address, or "wait" - a cog in a timed loop goes between the two at every report) is written four times a second at most, and its hover is
      // left alone while the pointer rests on the box; a cog that starts or stops shows it at once, and at a pause every box says exactly where its cog is (as before).
      { const was = cogSaid[i], now = performance.now(), el = st.running && was && was.on === !!c.on && c.on ? cogEl.children[i] : null;
        if (el && now - was.t < 250) { where = was.where; tip = was.tip; }
        else { if (el && el.matches(':hover')) tip = was.tip; cogSaid[i] = { on: !!c.on, where, tip, t: now }; } }
      return `<span class="vp2-cog ${c.on ? 'on' : ''}" title="cog ${i}: ${tip}">${i}<small>${where}</small></span>`;
    }).join(''), true);
  }

  // (v227-pre25) THE STATE, for the badge over the bar (src/runstate.js): what the run is doing and what can be done now
  const stateRow = $('vp2-state');
  // (v262, lane 3; his word of 25 Dec 22:39, reading 6: src/runstate.js) THE RUN'S CODE WAS EDITED: asked a moment after each change of the text (not at every frame: the
  // answer reads every file of the build), said in the state's row while the run is alive. Nothing is restarted by it.
  var editedNow = false, editedT = 0;      // (var: draw() may ask for the state before this line is reached)
  const editedAsk = () => { const e = !!(worker && st && !st.halted && !current()); if (e === editedNow) return; editedNow = e; if (!root.hidden) window.spin2runstate.set(stateRow, runState()); };
  ed.on('change', () => { clearTimeout(editedT); editedT = setTimeout(editedAsk, 300); });
  function runState() { const r = runState0(); if (editedNow && st && worker && !st.halted) { r.note = window.spin2runstate.EDITED; r.noteTip = window.spin2runstate.editedTip('Restart (or Stop, then Run ' + ((st ? workerKind : build.chip()) === 'p1' ? 'P1' : 'P2') + ' - F9)'); } return r; }
  function runState0() {
    const p1 = (st ? workerKind : build.chip()) === 'p1', name = p1 ? 'Virtual P1' : 'Virtual P2';
    if (!st || !worker) return { kind: 'idle', label: 'NOT RUNNING', hint: `Press Run (F9) to compile and start, or Step (F7) to start stopped at the first line. A click on a line's number sets a breakpoint first.` };      // (lane 4; the newcomer's stopper 9: it said "Press Virtual P2 (or Run)" - the button reads Run P2, and nothing is called Run)
    if (st.running && stepping) return { kind: 'busy', label: 'STEPPING', hint: 'Running to the next line. Pause (F5) stops it where it is.' };
    if (st.running) return { kind: 'running', label: 'RUNNING', where: st.realtime ? 'in real time' : 'slower than real time',
      hint: 'Pause (F5) · click a line\'s number for a breakpoint: the run stops there · hover a name for its value · Values shows them all' };
    if (st.halted) return { kind: 'ended', label: 'ENDED', where: String(st.halted), hint: 'Restart runs it again from reset.' };
    if (!paused) return { kind: 'paused', label: 'PAUSED' };
    // (v260-pre29) the place is said once, here; the buttons and their keys are in each button's hover, not told again. After the place: what Solve does next
    const can = solveNow && solveNow.next ? `next: ${solveNow.next}${solveNow.call ? ' (Step & Solve goes into it)' : ''}` : '';
    const loc = paused.cog && paused.cog.loc, at = 'cog ' + paused.cog.id + (loc ? ` · ${loc.file} line ${loc.line}` : paused.chip === 'p1' && paused.cog.on && paused.cog.run ? ' · cog RAM $' + paused.cog.pc.toString(16).toUpperCase().padStart(3, '0') : paused.chip === 'p1' && paused.cog.on ? ' · loading' : paused.chip === 'p1' ? ' · stopped' : '');
    if (paused.why === 'write' && paused.write) { const e = paused.write, by = 'cog ' + e.cog + ' wrote ' + (window.spin2writes ? window.spin2writes.said(e) : 'a watched place') + (e.loc ? ` \u00b7 ${e.loc.file} line ${e.loc.line}` : '');      // (v263: a watched write that stops - who wrote, and where its instruction is)
      return { kind: 'break', label: 'AT A WRITE', where: by, hint: can }; }
    if (paused.why === 'breakpoint') return { kind: 'break', label: 'AT A BREAKPOINT', where: at + (paused.bp && paused.bp.err ? '' : BpCond.stopText(paused.bp)), hint: can };
    const after = paused.why === 'step' && firstStop !== null && paused.clock === firstStop ? 'at its first line' /* (v263-pre7: started by Step - nothing has run yet) */ : { step: 'after a step', clock: 'after a clock step' }[paused.why];
    return { kind: 'paused', label: 'PAUSED', where: at + (after ? ' · ' + after : ''), hint: can };
  }
  function draw() {
    if (root.hidden) return;
    window.spin2runstate.set(stateRow, runState());
    if (window.spin2shareRun) window.spin2shareRun.button(stateRow, !!(st && worker && lastRun) && !(replaying && !replaying.done));      // (v252: Share run, at the row's end)
    drawPins(); drawTrace(); drawCogs();
    if (st) {
      const mhz = (st.freq / 1e6).toFixed(st.freq % 1e6 ? 2 : 0);
      const said = `${st.running ? (st.realtime ? 'running in real time' : 'running (slower than real time)') : st.halted ? 'stopped: ' + st.halted : 'paused'} · ${fmtT(st.seconds)}${paused && paused.clock !== undefined && !st.running ? ` · clock ${paused.clock.toLocaleString('en-US')}` : ''} · ${mhz} MHz · ${st.instructions.toLocaleString()} instructions${st.resets ? ` · reset by the program${st.resets > 1 ? ' ' + st.resets + ' times' : ''}` : ''}`;
      if (statusEl._said !== said) { statusEl._said = said; const fig = st.halted && !st.running ? said : said.slice(said.indexOf(' · ') + 3); statusEl.textContent = fig; statusEl.title = fig; }      // (v264-pre4: the badge beside it says running / paused; the figures do not say it again)
           // (lane 3: written only when it changed; the bar cuts it with dots when there is no room - its hover has it whole)
      runLook();
    }
    window.spin2still.hide(serialEl, !serialText && !termOn);
    const key = serialText.length + '/' + pst.n + (DebugDisplays.showCommands ? '+' : '-') + (DebugDisplays.showOthers ? '+' : '-') + serialText.slice(-40);
    if (serialText && key !== shownKey) { shownKey = key; (serialView || (serialView = new DebugDisplays.TermView(serialEl, { far: false }))).update(serialText, DebugDisplays.showCommands, DebugDisplays.showOthers); serialEl.scrollTop = serialEl.scrollHeight; }      // (v230: in blocks, only the open one written - as the Terminal)
  }
  { const ro = new ResizeObserver(() => draw()); ro.observe(root); ro.observe(root.querySelector('.vp2-main')); }   // (the side panel coming / going changes the trace's width, not root's)

  // the toolbar's Virtual P2 button: lit, reading "Stop P2", while a program is loaded on the simulator
  // (running, or stopped at a breakpoint); pressing it then ends the run
  const simBtn = document.querySelector('#toolbar .tb-sim');
  let simBtnOn = null;
  // the stepping buttons: greyed while the chip runs (they act only from a stop); with nothing loaded, Step / Over /
  // Out / Clock start the run stopped at the first line
  const STEP_IDS = ['vp2-step', 'vp2-over', 'vp2-solve', 'vp2-stepsolve', 'vp2-out', 'vp2-clock'];
  function showStepButtons() {
    const loaded = !!(st && !st.halted), running = loaded && !!st.running;
    for (const id of STEP_IDS) { const b = $(id); if (b && b.disabled !== running) b.disabled = running; }
  }
  showStepButtons();
  function showSimButton() {
    showStepButtons();
    const on = !!(st && !st.halted);
    const key = on + ':' + (st && st.chip) + ':' + document.body.dataset.chip;
    if (!simBtn || key === simBtnOn) return;
    simBtnOn = key;
    // (v263-pre7; Chip, 27 Dec 2026, in pictures: "there needs to be some obvious way to start a virtual P1/P2 in Step mode, rather than knowing about the
    // obscure F7 technique") THE VIRTUAL GROUP HAS Run AND Step; PRESSING EITHER REPLACES BOTH WITH ONE Stop OF THEIR COMBINED WIDTH ("That will stop
    // everything from jumping around") - Step leaves the flow (it "goes away": the stepping is the debugger bar's) and this button is given the width the
    // two had. The chip is named once, by the badge under the app's name; only a run of the OTHER chip than the top file's is named here ("Stop P2").
    const c = (on ? st.chip === 'p1' : document.body.dataset.chip === 'p1') ? 'P1' : 'P2', other = on && (st.chip === 'p1') !== (document.body.dataset.chip === 'p1');
    const go = simBtn.closest('.tb-vgo'), stepBtn = go && go.querySelector('.tb-vstep');
    if (go && stepBtn) { if (on) { simWide(go, stepBtn); go.classList.add('on'); } else { go.classList.remove('on'); simBtn.style.width = ''; } }
    simBtn.classList.toggle('running', on);
    simBtn.textContent = on ? 'Stop' + (other ? ' ' + c : '') : 'Run';
    simBtn.title = on ? `Stop the program on the Virtual ${c} (F9)` : `Run (F9): compile and run on the Virtual ${c}, showing its pins`;
    if (stepBtn) stepBtn.title = `Step (F7): compile and start the Virtual ${c} STOPPED AT ITS FIRST LINE, with the debugger open - Step, Over, Out and the rest are then in the bar under the editor`;
  }
  // the width Run and Step have together, as they stand now (the bar's spacing changes with the window's width): measured with both in the flow saying Run
  // and Step - at a resize during a run they are put so for the measuring alone, within one task, so nothing of it is drawn
  function simWide(go, stepBtn) {
    const was = go.classList.contains('on'), t = simBtn.textContent, run = simBtn.classList.contains('running');
    if (was) { go.classList.remove('on'); simBtn.classList.remove('running'); simBtn.textContent = 'Run'; } simBtn.style.width = '';
    const w = stepBtn.getBoundingClientRect().right - simBtn.getBoundingClientRect().left;
    if (was) { go.classList.add('on'); simBtn.classList.toggle('running', run); simBtn.textContent = t; }
    simBtn.style.width = Math.round(w * 100) / 100 + 'px';
  }
  addEventListener('resize', () => { const go = simBtn && simBtn.closest('.tb-vgo'); if (go && go.classList.contains('on')) simWide(go, go.querySelector('.tb-vstep')); });
  function stop() {
    if (worker) worker.postMessage({ type: 'stop' });
    halted = true; if (window.spin2calls) spin2calls.end('virtual');
    if (link) link.dispose();
    displays.closeAll();                     // the DEBUG windows go with the run, leaving the editor clear
    hideDebug(); if (away()) { /* its line stays */ } else if (proj()) proj().setDebugLine(null); else ed.setDebugLine(null); setProfiles(null);
    // (lane 4; the newcomer's stopper 9) under NOT RUNNING the line still read "running in real time · 56.004 s · ...": the last thing written while it ran
    if (st && statusEl._said) { const parts = statusEl._said.split(' · '); if (parts.length > 1 && !/^stopped/.test(parts[0])) { const said = 'stopped after ' + parts.slice(1).join(' · '); statusEl._said = said; statusEl.textContent = said; statusEl.title = said; } }
    st = null; frontSay(); if (window.spin2p1dbg && window.spin2p1dbg.active) window.spin2p1dbg.repaint(); draw(); showSimButton(); bb.update(null);
    try { addonWin.afterStop(); } catch {}
    // (lane 4) the chip windows keep the run's last moment and say "stopped", not "live" (a Restart stops and runs at once: the word is left for a run that stays stopped; a real P1 being debugged draws its own)
    setTimeout(() => { try { if (halted && !st && !(window.spin2p1dbg && window.spin2p1dbg.active)) window.spin2still.stopped(); } catch {} }, 350);
    build.setStatus(workerKind === 'p1' ? 'Virtual P1 stopped' : 'Virtual P2 stopped', 'ok');
  }
  // for the assistant: a raw snapshot of the running chip (hub, cogs, IN), a fresh simulator thread of its own,
  // analog pin voltages, and the DEBUG / serial text so far
  function peekLive() {
    if (!worker || !st) return Promise.resolve(null);
    const id = ++peekId;
    return new Promise(res => { peeks.set(id, snap => res(snap)); worker.postMessage({ type: 'peek', id }); setTimeout(() => { if (peeks.delete(id)) res(null); }, 1500); });
  }
  function newWorker(kind) {      // (kind 'p1': the Virtual P1's worker - the assistant's private runs of a .spin program, v194)
    if (kind === 'board') {       // (v242-pre10: several chips in one thread - both simulators' libraries, the two thread files as text, the board)
      const T = id => { const e = document.getElementById(id); return e && e.textContent.trim() ? e.textContent : null; };
      const libs = ['p2ops-src', 'bbparts-src', 'addons-src', 'p2sim-src', 'p1rom-src', 'p1sim-src', 'p1circuit-src', 'p1mon-src', 'vboard-src'].map(T), w1 = T('p1sim-worker-src'), w2 = T('p2sim-worker-src'), bw = T('vboard-worker-src');
      if (libs.every(x => x) && w1 && w2 && bw)
        return new Worker(URL.createObjectURL(new Blob([...libs.map(x => x + '\n'), 'self.BOARD_SRC = ' + JSON.stringify({ p1: w1, p2: w2 }) + ';\n', bw], { type: 'text/javascript' })));
      const boot = `importScripts(${['p2ops', 'bbparts', 'addons', 'p2sim', 'p1rom', 'p1sim', 'p1circuit', 'p1mon', 'vboard'].map(n => JSON.stringify(new URL('src/' + n + '.js', location.href).href)).join(', ')});
        const get = u => { const x = new XMLHttpRequest(); x.open('GET', u, false); x.send(); return x.responseText; };
        self.BOARD_SRC = { p1: get(${JSON.stringify(new URL('src/p1sim-worker.js', location.href).href)}), p2: get(${JSON.stringify(new URL('src/p2sim-worker.js', location.href).href)}) };
        importScripts(${JSON.stringify(new URL('src/vboard-worker.js', location.href).href)});`;
      return new Worker(URL.createObjectURL(new Blob([boot], { type: 'text/javascript' })));
    }
    const parts = (kind === 'p1' ? ['p1rom-src', 'addons-src', 'p1sim-src', 'bbparts-src', 'p1circuit-src', 'p1mon-src', 'p1sim-worker-src'] : ['p2ops-src', 'bbparts-src', 'addons-src', 'p2sim-src', 'p2sim-worker-src']).map(id => document.getElementById(id));
    if (parts.every(p => p && p.textContent.trim()))
      return new Worker(URL.createObjectURL(new Blob(parts.map(p => p.textContent + '\n'), { type: 'text/javascript' })));
    return new Worker(kind === 'p1' ? 'src/p1sim-worker.js' : 'src/p2sim-worker.js');
  }
  return {
    peekLive, newWorker,
    share: { record: runRecord, last: () => lastRun, replaying: () => replaying, stopReplay: () => { replaying = null; }, ui: uiSettings, uiApply, running: () => !!(worker && st) },
    // (v227) for the Values mode: a snapshot is good for every name on screen; null when the editor's text is not what runs
    // (v231-pre1) write: a variable's bytes put into the running chip's hub memory (the worker's 'poke') - the Values mode's writing, as on the real P1
    values: { perCog, top: () => simTop /* (v255-pre2) the file that runs: an add-on's names are its, unless they say a file */, write: pokeHub, read: async fn => { const snap = worker && st && current() ? await peekLive() : null; return snap ? fn(snap) : null; }, last: () => simBuild /* the build that runs: its map (P1) / lineMap (P2) place a DAT line's data */, peek: () => (worker && st && current() ? peekLive() : Promise.resolve(null)), lookup: lookupIn, names: (snap, cog) => { try { return snap.chip === 'p1' ? P1DebugView.names(snap, simBuild && simBuild.map, cog, n => build.fileText(n)) : DebugView.names(snap, { source: n => build.fileText(n) }, cog); } catch (e) { return []; } }, regNames: (snap, cog) => { try { if (snap.chip === 'p1') { const c = snap.cogs[cog]; if (!c || !c.names || c.spin) return null; const names = {}; if (Array.isArray(c.labels) && c.labels.length) { for (const [org, nm] of c.labels) { const r = org >> 2; names[r] = names[r] === undefined ? nm : names[r] + ', ' + nm; } } else Object.assign(names, c.names); return { names, file: c.file }; }      /* (v269-pre1: every name of a register - the map's places are rounded, so org >> 2 is the register) */      /* (v268, items 3 and 7: the names of a PASM cog's registers - the Memory window writes each in its symbol's colour and names it in its hover) */
        const c = (snap.cogs || []).find(x => x && x.id === cog); if (!c || !c.loc || c.loc.kind !== 'pasm') return null; const L = DebugView.labelsFor((build.fileText(c.loc.file) || '').split(/\r?\n/), c.loc.file, { source: n => build.fileText(n), lineMap: simBuild && simBuild.lineMap }, c), names = {};
        for (const l of L) if (l.reg !== undefined && l.reg >= 0 && l.reg < 0x1F0 && names[l.reg] === undefined) names[l.reg] = l.name; return { names, file: c.loc.file }; } catch (e) { return null; } },
    memOpen: (cog, addr, n, space, ink, sub) => { sysWin.open(workerKind === 'p1' ? 'p1mem' : 'mem', cog >= 0 ? cog : 0, { space: space === 'cog' || (space === 'lut' && workerKind !== 'p1') ? space : 'hub', addr, seek: true, n, ink, sub }); return true; }, sel: () => (paused ? paused.cog.id : -1), file: () => (proj() && proj().activeName()) || simTop, kind: () => workerKind },
    // what Listen can play, as samples, for the assistant: each HDMI monitor's decoded sound and the eight busiest pins /
    // nodes that moved (v242: from the one recorder - any pin, either chip) - [{ source, rate, chans: [Float32Array] }]
    async sound(seconds = 2) {
      const out = [];
      for (const [id, W] of wins) { if (!W.au || !W.au.n) continue; const a = hdmiAudio(id, seconds); if (a) out.push({ source: 'HDMI sound: ' + W.el.querySelector('.mon-title').textContent.replace(/\s+/g, ' ').trim().slice(0, 60), rate: a.rate, chans: [a.L, a.R] }); }
      for (const s of (await lisSources()).slice(0, 8)) { const r = await heard(s.key, seconds); if (r && r.hi - r.lo >= 3e-4) out.push({ source: s.name + (s.what ? ' (' + s.what + ')' : ''), rate: r.rate, volts: [+r.lo.toFixed(3), +r.hi.toFixed(3)], chans: [r.buf] }); }
      return out;
    },
    chipChanged: () => showSimButton(),          // (the top file became a .spin or a .spin2: the toolbar button's chip)
    termPaste: text => (termPasteFn ? termPasteFn(text) : false),          // (lane 3, for the Terminal's menu: true when the text was sent to the chip)
    get profile() { return lastProf; },
    get decoders() { return decoders; },
    // one monitor set up by hand (null: none), or several
    // (v219: for the chip in hand - the other chip's setups stay as they are)
    setMonitor(cfg) { const p1 = monP1(); setMonitors(monCfgs.filter(c => isP1Cfg(c) !== p1).concat(cfg ? (Array.isArray(cfg) ? cfg : [cfg]) : [])); },
    get monitorCanvas() { const h = [...wins.values()].find(W => W.id.startsWith('hand')); return (h || [...wins.values()][0] || {}).cv || null; },
    get monitors() { return found; },
    renderDac(pin, seconds) { return renderDac(pin, seconds); },
    decode() { return P2Decoders.run(events, decoders, st ? st.seconds : Infinity, { busy, sync: decSync }); },
    addDecoder(d) { decoders.push(d); saveDecoders(); for (const p of P2Decoders.pinsOf(d)) ACTIVE.add(p); draw(); },
    clearDecoders() { decoders = []; saveDecoders(); draw(); },
    setProfiling(on) { if (profBox.checked !== !!on) { profBox.checked = !!on; profBox.dispatchEvent(new Event('change')); } },
    setAnalog(pin, volts) { if (Number.isNaN(+volts)) analogSet.delete(pin); else analogSet.set(pin, { kind: 'dc', v: +volts }); ACTIVE.add(pin); sendAnalog(pin); draw(); },
    // an analog source on a pin (null: none); see P2.setSource for the kinds. A 'wav' source names a recording
    // given here first: addWav(id, rate, samples -1 .. 1)
    setSource(pin, spec) { if (spec) analogSet.set(pin, { ...spec }); else analogSet.delete(pin); ACTIVE.add(pin); sendAnalog(pin); draw(); },
    addWav(id, rate, data) { const w = { rate: +rate, data: Float32Array.from(data) }; wavs.set(String(id), w); if (worker) worker.postMessage({ type: 'wav', id: String(id), rate: w.rate, data: w.data }); },
    get sources() { return new Map(analogSet); },
    describeSource,
    get serialText() { return serialText; },
    get simText() { return simText; },
    simulate, loadBinary, isP1Image, rawImage: () => raw && { name: raw.name, length: raw.bytes.length },
    step: debugStep,
    clock: clockStep,
    repaint: () => { if (paused) showDebug(paused); },
    runPause: () => runBtn.click(),
    keyWords,
    get paused() { return paused; },
    stop,
    get active() { return !!(st && !st.halted); },
    get state() { return st; },
    listen: m => askListen(m || {}),      // (v242-pre11: the P1's pins as sound - the pins that changed, or one pin's averaged boxes)
    pinLevel(p) { return st ? { dir: bit(st.dir, p), out: bit(st.out, p) } : null; },
    // (lane 4) where the pins stand in the strip now - how many a row (32, or 16 or 8 in a narrow pane), a circle's cell, the first circle's corner, a row's
    // height - and what the trace's time axis did: for the checks and the robots, which had the formula written out each
    pinGeom() { const g = geom(); return { per: g.per, cell: g.cell, x0: g.x0, y0: g.y0, rowH: g.rowH, axis: traceAxis }; },
    // (v201, for the assistant) a pin driven from outside as a click on it does (level 0 / 1); the stop the stepper shows; the worker's kind
    setInput(pin, level) { if (!worker || !st) return false; worker.postMessage({ type: 'input', pin, level: level ? 1 : 0 }); ACTIVE.add(pin); return true; },
    get debug() { return paused; },
    get solving() { return paused ? solveNow : null; },      // (v259-pre6: the working line as it stands, for the assistant)
    get chip() { return workerKind; },
    get events() { return events; },
    // where the trace's rows are on its canvas, for the audits (tests/audit/a9.js): the pixels against the run
    get traceView() { return { rows: traceRows, span: lastSpan, x0: 46, w: trCv.clientWidth, now: st ? st.seconds : 0, busy, rowsCache, expanded: [...expanded] }; },
    // the HDMI pins' bits from..to (seconds), as the trace gets them: { pins: { P: [initial level, toggle times…] } }
    compWave(from, to, cols) { if (!worker) return Promise.resolve(null); const id = ++hdmiSeq; return new Promise(res => { peeks.set('c' + id, res); worker.postMessage({ type: 'compWave', id, from, to, cols }); }); },
    hdmiBits(from, to) { if (!worker) return Promise.resolve(null); const id = ++hdmiSeq; return new Promise(res => { peeks.set('h' + id, res); worker.postMessage({ type: 'hdmiBits', id, from, to }); }); },
    // an HDMI monitor's decoded sound (id: 'hdmi' + cog): { info: what the worker says of the stream, n: samples kept }, and its newest seconds
    hdmiAudioInfo(id) { const W = wins.get(id); return W && W.au ? { info: { ...W.au.info, L: null, R: null }, n: W.au.n, text: W.el.querySelector('.mon-au-text').textContent } : null; },
    hdmiAudio,
    get dacEvents() { return dacEvents; },
    get compCache() { return compCache; },
    get srcCache() { return srcCache; },
    draw,
  };
}
