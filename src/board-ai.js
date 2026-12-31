// ─────────────────────────────────────────────────────────────────────────────
//  (v226-pre11) A REAL BOARD FOR AN AI: the real_board tool's work (src/assistant.js t_real_board; so also
//  PropellerBench.tool('real_board', ...) for an assistant driving the page from outside).
//  Chip, 29 Nov 2026: an AI must be able to debug real projects - a Propeller wired to I/O expanders, Ethernet
//  chips and the like, which no simulator has - so it needs the silicon: load its program into RAM, read what it
//  prints, type to it, and work the real-P1 debugger (breakpoints, steps, values, the pins and their capture).
//  THE PERSON DECIDES: nothing here touches the board until they have said so - the top bar's AI board button, the
//  Terminal bar's box "AI may use the board", or Allow on the question that the first request raises. The leave holds
//  for the serial port it was given for, is kept for it when the page is opened again (v230), and is theirs to take back.
//  RAM, and (v256-pre3) the board's own memory with load { to: 'flash' | 'eeprom' } - covered by the person's leave (v256-pre5).
//  (v243) A P2 (.spin2) PROGRAM TOO, THROUGH ITS DEBUG: load with DEBUG into RAM, read what its debug() lines print,
//  wait, stop (no type: P63 is the debugger's) - no debugger actions (the P2's protocol is read-only; the real work comes later).
//  window.spin2board = { tool(args, assistant), allowed, summary() }
// ─────────────────────────────────────────────────────────────────────────────
(() => {
  const $ = id => document.getElementById(id);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const hex = (v, n = 8) => '$' + (v >>> 0).toString(16).toUpperCase().padStart(n, '0');
  const ACTIONS = ['state', 'load', 'stop', 'text', 'type', 'wait', 'breakpoints', 'continue', 'pause', 'step', 'where', 'value', 'values', 'set', 'watch', 'unwatch', 'hub', 'memory', 'restart', 'pins', 'pin_map', 'capture', 'end_debug'];      // (v234: pin_map was in the schema, the notes and the switch, not in this list - the tool refused it; found on the QuickStart)
  function install() {
    const dl = window.spin2download, build = window.spin2build, ed = window.editor, proj = () => window.spin2project, dbg = () => window.spin2p1dbg;
    const serial = dl.serial, box = $('term-ai'), askEl = $('term-ai-ask');
    const scale = () => window.__p1dbgTimeout ? 14 : 1;      // (the checks' simulated chip runs slower than time)

    // ── the person's leave ──
    // (v230, Chip, 1 Dec 2026: "To allow you to use the app, I must open the port and click "allow AI". Is that correct? Is there anything
    // we can do to make it more straightforward, maybe with a button on top? And some way to get the user to pick a port, if it will
    // be needed?" - and of the leave: "Kept across reloads, I think.")
    //  THE BUTTON ON THE TOP BAR (#tb-aib, "AI board: off / asks / on") shows the state and turns it with a click.
    //  THE QUESTION is at the top of the page (#term-ai-ask), not over the Terminal, and names the port.
    //  THE PORT IS PART OF Allow: with no port chosen the question is still asked, and the click on Allow (or on the button, or the
    //  box) opens the browser's list - only a person's click can - so nobody has to find Port... first.
    //  THE LEAVE IS KEPT (localStorage 'spin2.aiLeave': the port's kind - its USB vendor and product numbers; a serial port has no
    //  name of its own): a page opened again has it while the browser remembers EXACTLY ONE port of that kind (two boards of one kind
    //  cannot be told apart: then it is asked again). The button, the box, or taking the port away takes it back.
    let grant = null, refusedAt = 0; const askers = new Set();      // grant: { port } (null: the port chosen next)
    // (v256-pre3; Chip, 18 Dec 2026, 14:22: "The AI needs to be able to download to Flash/EEPROM.") load { to: 'flash' | 'eeprom' } WRITES THE
    // BOARD'S OWN MEMORY - the P2's flash, the P1's EEPROM - through the same Load Flash / Load EEPROM the person's F11 does. (v256-pre5; 19 Dec,
    // 00:49: "The way Propellers get used, overwriting their EEPROM/Flash is not a big deal and often necessary for what the user is building.
    // You don't need to ask them permission to do this.") NO QUESTION OF ITS OWN: the person's leave to use the board covers it, as Load RAM.
    const topBtn = $('tb-aib'), topState = $('tb-aib-state'), askWhat = $('term-ai-what'), KEY = 'spin2.aiLeave';
    const kindOf = p => { const i = p && p.getInfo ? p.getInfo() : {}; return i && i.usbVendorId !== undefined ? { v: i.usbVendorId, p: i.usbProductId } : null; };
    const kept = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } };
    const keep = port => { const k = kindOf(port); try { if (k) localStorage.setItem(KEY, JSON.stringify(k)); else localStorage.removeItem(KEY); } catch (e) {} };
    const forget = () => { try { localStorage.removeItem(KEY); } catch (e) {} };
    const allowed = () => { if (!grant) return false; if (grant.port === null && serial.port) { grant.port = serial.port; keep(serial.port); } return grant.port === null || !serial.port || grant.port === serial.port; };      // (!serial.port: a kept leave whose port the page has not taken up yet - the tool does, when it first needs it)
    const show = () => { const on = allowed(), asks = !!askEl && !askEl.hidden; if (!on) grant = null; if (box) box.checked = on; document.body.classList.toggle('ai-board', on);
      if (topBtn) { topBtn.classList.toggle('on', on); topBtn.classList.toggle('asks', asks && !on); if (topState) topState.textContent = on ? ': on' : asks ? ': asks' : ': off'; }
      if (askWhat) askWhat.textContent = serial.port ? ' on ' + serial.describe() : ' - no serial port is chosen yet (Allow opens the list to pick the board\'s)'; };
    const tell = v => { for (const f of [...askers]) f(v); askers.clear(); };
    // a person's click says yes: the port first, if none is chosen (the browser's list), then the leave - kept for that port
    async function allow() {
      if (!serial.port) { let ok = false; try { ok = await serial.ensurePort(true); } catch (e) {} if (dl.showPort) dl.showPort();
        if (!ok || !serial.port) { build.setStatus('No serial port was chosen: an AI assistant has no board to use yet.', 'err'); show(); return false; } }
      grant = { port: serial.port }; keep(serial.port); refusedAt = 0; if (askEl) askEl.hidden = true; show(); tell(true);
      build.setStatus('An AI assistant may now use the board on ' + serial.describe() + ': load programs into its RAM, run and debug them, read its pins. It is kept for this port; AI Access on the top bar (The real board) takes it back.', 'ok');
      return true;
    }
    function revoke() { grant = null; forget(); if (askEl) askEl.hidden = true; show(); tell(false); build.setStatus('An AI assistant may no longer use the board.', 'ok'); }
    const answer = v => { if (v) return allow(); if (askEl) askEl.hidden = true; if (v === false) { grant = null; refusedAt = Date.now(); } show(); tell(v); };
    // the kept leave, for the one port of its kind that the browser remembers -> true: it holds again
    async function restore() {
      const k = kept(); if (!k || grant || !navigator.serial || !navigator.serial.getPorts) return false;
      let ports = []; try { ports = await navigator.serial.getPorts(); } catch (e) { return false; }
      const m = ports.filter(p => { const i = kindOf(p); return i && i.v === k.v && i.p === k.p; });
      if (m.length !== 1 || (serial.port && serial.port !== m[0])) return false;
      grant = { port: m[0], kept: true }; show(); return true;
    }
    if (box) box.addEventListener('change', () => { if (box.checked) allow(); else revoke(); });
    if (topBtn) topBtn.addEventListener('click', () => { if (allowed()) revoke(); else allow(); });
    setInterval(() => { if (grant && !allowed()) show(); }, 500);      // (the port changed or went: the leave went with it)
    if (askEl) { $('term-ai-yes').addEventListener('click', () => { allow(); }); $('term-ai-no').addEventListener('click', () => answer(false)); }
    restore().then(show, show);
    // -> null when the board may be used, else what to tell the assistant
    async function leave() {
      if (allowed() || (await restore())) return null;
      if (Date.now() - refusedAt < (window.__boardRefuseMs || 60000)) return { error: 'The person answered "Not now" to using the board. Do not ask again by yourself: tell them what you wanted to do, and that AI Access on the top bar (its tick "The real board") lets you.', allowed: false };
      if (!askEl) return { error: 'this page cannot ask the person', allowed: false };
      askEl.hidden = false; show();      // (v230: at the top of the page - the person's view is left as it is)
      const ms = window.__boardAskMs || 45000;
      const ans = await new Promise(res => { let done = false; const fin = v => { if (done) return; done = true; askers.delete(fin); res(v); }; askers.add(fin); setTimeout(() => fin(null), ms); });
      if (ans === null) return { error: 'The page is asking the person whether you may use their board ("Allow" / "Not now" at the top of the page' + (serial.port ? '' : '; no serial port is chosen yet - their Allow opens the list to pick it') + ') and they have not answered yet. Tell them, then call again: the question stays up.', allowed: false, waiting: true };
      if (!ans) return { error: 'The person answered "Not now": the board was not touched. Tell them what you wanted to do; AI Access on the top bar (its tick "The real board") lets you later.', allowed: false };
      return null;
    }

    // ── helpers ──
    const status = () => (($('bp-status') || {}).textContent || '').trim();
    // (pre25; seen on Chip's P2, 10 Dec: a program that asks for a key every loop sends hundreds of `mon PC_KEY lines a second,
    // and its own debug() lines were buried under them in what an AI read.) A line that is only a window's PC_KEY / PC_MOUSE
    // request is left out of what an AI reads; the person's Terminal shows them as before.
    // (pre8; seen in Chip's demonstration, 10 Dec: the lines a program FEEDS A DEBUG DISPLAY - `wave 45, 170 a second - came back
    // in text and wait by the hundred and buried its debug() lines.) A backtick line that does not OPEN a display (its first
    // word is not a display's kind) is a feed or a request to one: LEFT OUT of what an AI reads, and counted (fedOut). The
    // lines that open displays stay; show_display shows a display itself. The person's Terminal is as before.
    const FEED = /^`(?!(?:term|scope|scope_xy|plot|logic|fft|spectro|bitmap|midi)\b)[^\n]*(?:\n|$)/gim;
    const raw = t => String(t).replace(/[\x00-\x08\x0b-\x1f]/g, '');
    const clean = t => raw(t).replace(FEED, '');
    const fedOut = t => (raw(t).match(FEED) || []).length;
    // (text: where the last read ended; wait: where it looks for its text from. v230: both are places in ALL the text that has come since the
    // page began - dl.textStart is how much of it has left the Terminal's front - not places in what the Terminal holds now: past 400,000
    // characters the Terminal drops its oldest 100,000, and a place kept in what was left pointed at the END - what had come since the last
    // read was lost (the QuickStart, 1 Dec 2026: 430 lines once))
    let mark = 0, seek = 0;
    const gone = () => dl.textStart || 0;
    const isP1 = () => document.body.dataset.chip === 'p1';
    const dstate = () => { const d = dbg(), s = d && d.state(); if (!s) return null;
      const W = d.session.pasm ? d.session.pwatches.map(ps => ({ cog: ps.cog, line: ps.probe.line, registers: ps.probe.regs.map(r => r.name) })) : [];
      return { cog_not_started: s.cog_not_started || undefined, running: s.running && !s.stops.length, stepping: s.stepping || undefined, pasm: !!d.session.pasm, watched: W.length ? W : undefined, stopped: s.stops.map(x => ({ cog: x.cog, kind: x.pasm ? 'PASM' : 'Spin', file: x.file || undefined, line: x.line || undefined, register: x.pasm ? hex(x.pc, 3) : undefined, stack: x.pasm ? undefined : x.stack })) }; };
    const untilTrue = async (fn, ms) => { const end = performance.now() + ms; for (;;) { const v = fn(); if (v) return v; if (performance.now() > end) return null; await sleep(25); } };
    const stopsKey = () => { const d = dbg(), s = d && d.state(); return s ? s.seq : -1; };
    const needDebug = () => dbg() && dbg().active ? null : { error: 'no debugging session: action load with debug: true starts one (the program in RAM with the debugger beside it)' };
    const pickCog = a => { const d = dbg(), s = d.state(); if (a.cog !== undefined && a.cog !== null) return s.stops.some(x => x.cog === (a.cog | 0)) ? a.cog | 0 : -1; if (s.stops.some(x => x.cog === s.sel)) return s.sel; return s.stops.length ? s.stops[0].cog : -1; };
    const notStopped = a => ({ error: a.cog !== undefined ? `cog ${a.cog} is not stopped` : 'no cog is stopped', debug: dstate(), note: 'a cog stops at a breakpoint (action breakpoints), or all Spin cogs with action pause' });
    // a stop's whole picture: where, the call stack, the method's values, the object's VAR - or a PASM cog's registers
    const solveSay = cog => { const s = dbg().solving && dbg().solving(cog); return s ? { line: s.file + ' line ' + (s.line + 1), reads: s.says.trim(), next: s.next || null, changed: s.now || undefined, ...(s.next ? {} : { note: 'all worked out: the next press goes on' }) } : undefined; };
    async function picture(cog, depth = 0) {
      const d = dbg(), S = d.session, st = S.stopOf(cog); if (!st) return null;
      if (st.pasm) {
        let v; try { v = await S.pview(cog); } catch (e) { if (e.message === 'BUSY') return { cog, kind: 'PASM', busy: 'it does not answer: it is inside an instruction that waits (WAITPEQ, WAITPNE, WAITVID), or the program stopped it (COGSTOP)' }; throw e; }
        return { cog, kind: 'PASM', file: st.file || undefined, line: st.line || undefined, breakpoint: st.bp || undefined, at: hex(v.pc, 3), label: v.label, C: v.c ? 1 : 0, Z: v.z ? 1 : 0,
          registers: v.regs.map(r => ({ name: r.name, register: hex(r.addr, 3), count: r.count > 1 ? r.count : undefined, value: r.count === 1 ? r.values[0] | 0 : undefined, hex: r.count === 1 ? hex(r.values[0]) : undefined, values: r.count > 1 ? r.values.map(x => x | 0) : undefined })),
          cog_registers: Object.fromEntries(v.spr.map(([n, x]) => [n, hex(x)])) };
      }
      const f = st.frames[depth] || st.frames[0];
      const locals = f ? await S.locals(st, st.frames.indexOf(f)) : [], vars = f ? await S.vars(st, st.frames.indexOf(f)) : [];
      return { cog, kind: 'Spin', file: st.file, line: st.line, at_breakpoint: S.userAt(st.at, st.cog) || undefined, breakpoint: st.bp || undefined,
        solve: solveSay(cog), stack: st.frames.map((x, i) => ({ depth: i, method: x.name, file: x.file, line: x.line })), depth: f ? st.frames.indexOf(f) : 0,
        method: f ? f.name : undefined, values: locals.map(l => ({ name: l.name, value: l.value, hex: hex(l.value) })),
        var: vars.map(v => ({ name: v.name, type: ['', 'byte', 'word', '', 'long'][v.size], count: v.count > 1 ? v.count : undefined, value: v.count === 1 ? v.values[0] : undefined, values: v.count > 1 ? v.values : undefined, hub: hex(v.addr, 4) })) };
    }
    // every tab's breakpoints as the compiler names the files
    const cogsOf = k => { const o = []; for (let c = 0; c < 8; c++) if (k >> c & 1) o.push(c); return o; }, maskOf = L => (Array.isArray(L) ? L : [L]).reduce((m, c) => (c | 0) >= 0 && (c | 0) < 8 ? m | 1 << (c | 0) : m, 0);
    const allBps = () => proj() ? proj().breakpoints().map(([f, l, k, every, when]) => ({ file: f, line: l, cogs: k ? cogsOf(k) : undefined, when: when || undefined, every: every > 1 ? every : undefined })) : [...ed.breakpoints].map(l => ({ line: l + 1 }));
    function setBps(file, lines, forCogs, rules) {      // (v228-pre2) forCogs: [{ line, cogs: [n, ...] }] - those lines' breakpoints stop only those cogs; (v228-pre4) rules: [{ line, when, every }]
      const p = proj(), d = file ? p && p.byName(file) : p ? p.active : null;
      if (file && !d) return { error: file + ' is not open (open: ' + p.docs.map(x => x.name).join(', ') + ')' };
      const was = p ? p.active : null; if (p && d && d !== was) p.activate(d);
      const bad = [];
      if (lines) for (const l of [...ed.breakpoints]) ed.toggleBreakpoint(l);
      for (const x of forCogs || []) { const k = ((x && x.line) | 0) - 1, m = maskOf(x && x.cogs); if (k >= 0 && k < ed.buf.lineCount && m) ed.setBreakpointCogs(k, m); else bad.push(x && x.line); }
      for (const l of lines || []) { const k = (l | 0) - 1; if (k >= 0 && k < ed.buf.lineCount) { if (!ed.breakpoints.has(k)) ed.toggleBreakpoint(k); } else bad.push(l); }
      const badRules = [];
      for (const x of rules || []) { const k = ((x && x.line) | 0) - 1, r = ed.setBreakpointRule(k, { when: x && x.when, every: x && x.every }); if (typeof r === 'string') badRules.push('line ' + (k + 1) + ': ' + r); }
      if (p && was && d !== was) p.activate(was);
      return bad.length || badRules.length ? { note: [bad.length ? 'not lines of the file: ' + bad.join(', ') : '', badRules.length ? 'rules not set - ' + badRules.join('; ') : ''].filter(Boolean).join(' · ') } : {};
    }
    let lastEnd = 0;                                                  // (a stop and a start back to back can stick the adapter's driver: 1.5 s between)
    const settle = async () => { const w = lastEnd + 1500 - Date.now(); if (w > 0) await sleep(w); };

    // (pre22: no type. Tried on Chip's P2, 10 Dec: a program that set P63 up as its own receiver stopped at its next debug() -
    // with DEBUG, P63's smart pin registers hold the debugger's copy of the clock setting between debug interrupts, and it is
    // an async receiver only inside one. Chip: "the only way DEBUG data goes from the host back to the P2 is with the PC_KEY
    // and PC_MOUSE commands that DEBUG offers.")
    const P2_ACTIONS = ['state', 'load', 'stop', 'text', 'type', 'wait'];
    async function tool(a, assistant, opt) {      // (v256-pre8) opt.addon: an add-on's window asks (Bench.board) - the person is NOT asked (Chip, 19 Dec 2026: run control and the board's load "NOT ASKED"); a port must be chosen
      a = a || {}; const act = String(a.action || 'state');
      if (!ACTIONS.includes(act)) return { error: 'no action "' + act + '": one of ' + ACTIONS.join(', ') };
      if (act === 'state') return { ...summary(), status: status(), note: allowed() ? undefined : 'the first action that touches the board asks the person at the top of the page (Allow / Not now - with no port chosen their Allow also opens the list to pick it); they can also press the AI board button on the top bar. Their yes is kept for the port' };
      // a program of the assistant's own goes into the editor first (a new tab, the top file), as PropellerBench.open does
      if (act === 'load' && a.source) {
        const name = a.file || (a.chip ? (/2/.test(String(a.chip)) ? 'ai_board.spin2' : 'ai_board.spin') : isP1() ? 'ai_board.spin' : 'ai_board.spin2'); if (!/\.spin2?$/i.test(name)) return { error: 'the file name must end in .spin (a P1 program) or .spin2 (a P2 program)' };
        try { window.PropellerBench.open(name, String(a.source), { top: true }); } catch (e) { return { error: e.message }; }
        await sleep(60);
      } else if (act === 'load' && a.file) { const p = proj(), d = p && p.byName(a.file); if (!d) return { error: a.file + ' is not open' }; p.setTop(d); if (p.active !== d) p.activate(d); await sleep(60); }
      // (v243-pre21; Chip: "Could you do P2 hardware work using the existing DEBUG, before we add the real stuff?" ... "your most
      // efficient approach is to read serial data coming back from DEBUG() statements") A P2 PROGRAM: load (RAM, with DEBUG so
      // the port stays open for what it prints), stop, text, type, wait - no debugger actions: the P2's are the person's
      const p2 = !isP1();
      // (pre23) type ON A P2 = THE ANSWERS TO ITS PC_KEY REQUESTS. Tried on Chip's P2, 10 Dec: a `window PC_KEY request and its
      // answer take 1.77 ms; his keys came through one a request. The text's characters, or value / values as whole longs,
      // are queued; each PC_KEY the program sends takes the next. Nothing is sent to P63 by itself (it is the debugger's).
      if (p2 && act === 'type') {
        const set = dl.displays; if (!set) return { error: 'this page has no DEBUG windows' };
        // (v244-pre1) AN ANSWER IS A WHOLE LONG. Until v243 only 0..$FFF arrived as sent (the debugger wrote the key through
        // the mouse-x field) and a long went in three pieces; Chip changed the debugger (tools/debugger-pckey.js) and the
        // compiler here carries it, so every program loaded from the Bench takes all 32 bits. value may hold SEVERAL,
        // separated by spaces or commas ("$6D6F6E03 $1930 0"), so that a command and its arguments go in ONE call and
        // the program reads them one after the other without waiting (0 could not be told from "no key" otherwise).
        const num = v => { if (typeof v === 'number') return v; const t = String(v).trim().replace(/^long[\s:]+/i, '').replace(/_/g, ''); return /^\$[0-9a-f]+$/i.test(t) ? parseInt(t.slice(1), 16) : /^0x[0-9a-f]+$/i.test(t) ? parseInt(t.slice(2), 16) : /^%[01]+$/.test(t) ? parseInt(t.slice(1), 2) : /^0b[01]+$/i.test(t) ? parseInt(t.slice(2), 2) : /^-?\d+$/.test(t) ? +t : NaN; };      // (lane 5, comfort K: 0x1F and 0b1010 are numbers here too - lane 4's finding)
        const list = v => typeof v === 'string' && !/^\s*long[\s:]/i.test(v) ? v.split(/[\s,]+/).filter(Boolean) : [v];
        const has = v => v !== undefined && v !== null && v !== '';
        const vals = [...(Array.isArray(a.values) ? a.values.flatMap(list) : has(a.value) ? list(a.value) : []), ...(Array.isArray(a.longs) ? a.longs : [])];
        const longs = vals.length ? vals.map(num) : [...String(a.text ?? '')].map(c => c.charCodeAt(0));
        if (!longs.length || longs.some(v => !Number.isFinite(v) || v < -0x80000000 || v > 0xFFFFFFFF)) return { error: 'type on a P2 takes text (each character is one answer) or value / values: whole 32-bit longs (a number, "$1F", "%1010"; several in one value, separated by spaces)' };
        if (!set.aiKeys) set.aiKeys = []; if (set.aiKeys.length + longs.length > 4096) return { error: 'too many answers are waiting (' + set.aiKeys.length + '): the program is not asking - does it send `name PC_KEY to a DEBUG window it has opened?' };
        for (const v of longs) set.aiKeys.push(v >>> 0);
        const met = set.answerHeld ? set.answerHeld() : 0;      // (pre8) a program standing at an AIWAIT request gets its answer now
        return { queued: longs.length, waiting: set.aiKeys.length, answered_so_far: set.aiAnswered || 0, was_waiting_for_you: met ? true : undefined, windows: [...set.wins.keys()],
          note: 'each answers one PC_KEY request of the program, in order, as a whole long; with none waiting the person\'s keyboard answers (0 = no key)' };      // (pre10: AIWAIT and AIPOLL need no window - the warning that none was open is gone)
      }
      if (p2 && !P2_ACTIONS.includes(act)) return { error: 'for a real P2 the actions are ' + P2_ACTIONS.join(', ') + ': there is no debugger to work from here yet. Put debug() lines with the values you want into the program, load, and read them with text / wait' };
      if (!serial.supported) return { error: 'this browser, or this viewer, has no serial ports: the person must open the app\'s HTML file in Chrome or Edge' };
      if (!serial.port && !grant) await restore();
      if (!serial.port && grant && grant.port) { serial.port = grant.port; if (dl.showPort) dl.showPort(); }      // (a kept leave's port, taken up)
      if (!serial.port) { try { await serial.ensurePort(false); if (dl.showPort) dl.showPort(); } catch (e) {} }
      if (serial.stuck) return { error: 'the serial adapter is not responding (its driver is stuck): ask the person to unplug it and plug it in again' };
      if (opt && opt.addon) { if (a.source) return { error: 'an add-on loads the program in the editor as it is: it gives no source' }; } else { const no = await leave(); if (no) return no; }      // (with no port chosen it is asked all the same: the person's Allow opens the list)
      if (!serial.port) return { error: 'no serial port is chosen: ask the person to press Allow at the top of the page, or Port… in the Terminal, and choose their board\'s (only a person\'s click can)', port: null };
      const d = dbg();
      switch (act) {
        case 'load': {
          if (dl.loading || (d && d.starting)) return { error: 'a load is under way: wait for it' };
          // (v256-pre3) WHERE TO: RAM (as before), or the board's own memory - 'flash' and 'eeprom' both mean it, whichever chip it is
          const to = a.to == null || a.to === '' ? 'ram' : String(a.to).toLowerCase();
          if (!['ram', 'flash', 'eeprom'].includes(to)) return { error: 'to is "ram" (the default), "flash" (a P2) or "eeprom" (a P1)' };
          const keep = to !== 'ram', what = p2 ? 'P2\'s flash' : 'P1\'s EEPROM';
          if (keep && !p2 && a.debug) return { error: 'the real-P1 debugger loads into RAM only: load with to: "eeprom" and no debug, or with debug and no to' };
          if (keep && (a.breakpoints || a.watches || a.paused || a.pasm)) return { error: 'breakpoints, watches, paused and pasm are for a RAM load with the debugger: not with to: "' + to + '"' };
          await settle();
          if (p2) {
            // DEBUG on unless debug: false (the app lets the port go after a load without DEBUG: nothing could be read)
            const want = a.debug !== false, box = document.getElementById('bp-debug'); if (box && box.checked !== want) { box.click(); await sleep(80); }
            mark = 0; seek = 0; if (dl.displays) { dl.displays.aiKeys = []; dl.displays.aiAnswered = 0; dl.displays.aiHeld = []; }
            if (keep) await dl.loadFlash(); else await dl.loadRam();
            const st = status(), ok = keep ? /loaded into flash/.test(st) : /loaded into RAM/.test(st);
            if (keep) return { loaded: ok, chip: 'P2', to: 'flash', debug: want, status: st, note: !ok ? undefined : 'it is in the P2\'s flash and running; it runs again at every reset and power-up (when the board boots from flash). ' + (want ? 'Compiled with DEBUG: text reads its debug() lines as for a RAM load - and at a boot with no host listening, a debug() waits on nobody: the program does not stop for it.' : 'Without DEBUG the app let the port go: nothing it prints can be read here.') };
            return { loaded: ok, chip: 'P2', debug: want, status: st, ignored: a.breakpoints || a.watches || a.paused || a.pasm ? 'breakpoints, watches, paused and pasm are the real P1\'s: not for a P2' : undefined,
              note: !ok ? undefined : want ? 'it runs (RAM only), compiled with DEBUG: text reads what its debug() lines and its own serial on P62 send (at the DEBUG baud, 2,000,000 unless the program sets DEBUG_BAUD), wait { text } waits for a line. LEAVE P63 AND P62 ALONE in the program (with DEBUG they are the debugger\'s: setting P63 up for itself stops the program at its next debug()). To send it values: type queues the answers to its PC_KEY requests (debug(`aiwait `pc_key(@v)) waits for your answer, debug(`aipoll `pc_key(@v)) takes it or 0 at once - no window needed; 1.8 ms a request). A debug() with NO arguments stops its cog in the breakpoint debugger, whose window is the person\'s to work: give every debug() something to print. DEBUG displays the program opens are windows (show_display)'
                : 'loaded without DEBUG: the app has let the port go, so nothing it prints can be read - load again without debug: false to read it' };
          }
          if (Array.isArray(a.breakpoints)) { const by = new Map(); for (const b of a.breakpoints) { const f = (b && b.file) || ''; if (!by.has(f)) by.set(f, []); by.get(f).push(b); } for (const [f, L] of by) { const r = setBps(f || null, L.map(b => (b && b.line !== undefined ? b.line : b)), L.filter(b => b && Array.isArray(b.cogs) && b.cogs.length), L.filter(b => b && (b.when || b.every > 1))); if (r.error) return r; } }
          if (Array.isArray(a.watches)) for (const w of a.watches) { const r = d.markWatch((w && w.file) || null, (w && w.line !== undefined ? w.line : w) | 0, true); if (r !== true) return { error: 'watches: line ' + ((w && w.line) || w) + ' - ' + (typeof r === 'string' ? r : 'no mark') }; }
          mark = 0; seek = 0;
          if (a.debug) {
            const ok = await d.start({ paused: !!a.paused, pasm: !!a.pasm, samples: a.samples | 0 }); if (ok && d.session) d.session.byAi = true;
            if (!ok) return { loaded: false, status: status(), note: /does not answer/.test(status()) ? 'P30 must be free of the program\'s own serial driver unless it is FullDuplexSerial or Parallax Serial Terminal (or of their shape)' : undefined };
            if (a.paused) await untilTrue(() => { const s = d.state(); return s && s.stops.length; }, 8000 * scale());
            return { loaded: true, debug: dstate(), status: status(), breakpoints: allBps(), pasm_notes: d.session.pasm && d.session.pnotes().length ? d.session.pnotes() : undefined,
              note: 'the program runs (RAM only). continue / pause / step / where / value / pins / capture work on it; wait waits for a stop or for text. WHEN YOU ARE DONE WITH THE DEBUGGER: end_debug - do not leave the person a cog standing at a stop' };
          }
          if (keep) { await dl.loadFlash(); const st = status(), ok = /loaded into the P1's EEPROM/.test(st);
            return { loaded: ok, chip: 'P1', to: 'eeprom', status: st, note: ok ? 'it is in the P1\'s EEPROM (programmed and verified) and running; it runs again at every reset and power-up. text reads what it prints (P30), type sends keys to P31, as for a RAM load' : undefined }; }
          await dl.loadRam();
          const st = status(), ok = /loaded into the P1's RAM/.test(st);
          return { loaded: ok, status: st, note: ok ? 'it runs; text reads what it prints (P30, at the Terminal\'s baud: 115,200 unless the bar says otherwise), type sends keys to P31. No debugger in this load: debug: true for breakpoints, values and the pins' : undefined };
        }
        case 'stop': { await dl.stop(); lastEnd = Date.now(); return { stopped: true, status: status(), note: /idling in RCSLOW|its clock stopped/.test(String(status())) ? 'the ' + (p2 ? 'P2' : 'P1') + ' was reset and put to rest: an idle program in its RAM (' + (p2 ? 'HUBSET #3 stops the chip\'s clock: nothing runs, no pin driven' : 'RCSLOW, every cog stopped, no pin driven') + '), so what is stored in its ' + (p2 ? 'flash or SD card' : 'EEPROM') + ' does NOT run until the next reset or power-up; the port released' : p2 ? 'the P2 was reset (a RAM program is gone; it did not take the idle program, so it boots from its flash or SD card if one holds a program) and the port released' : 'the P1 was reset (a RAM program is gone; it did not take the idle program, so it boots from its EEPROM if that holds one) and the port released' }; }
        case 'text': { const t = clean(dl.text), g = gone(), lost = a.new && mark > 0 && mark < g ? g - mark : 0, from = a.from !== undefined ? Math.max(0, a.from | 0) : a.new ? Math.min(Math.max(0, mark - g), t.length) : Math.max(0, t.length - (a.max | 0 || 4000)); const out = t.slice(from, from + Math.min(20000, a.max | 0 || 20000)); mark = g + from + out.length;
          return { text: out, from, next: from + out.length, total: t.length, more: a.new && from + out.length < t.length ? t.length - from - out.length : undefined, skipped: lost || undefined, display_lines_left_out: (p2 && fedOut(dl.text)) || undefined,
            note: !t.length ? 'nothing printed yet (or the port is released: load keeps it open - for a P2 only with DEBUG)' : lost ? lost + ' characters left the Terminal before they were read (it keeps its last 300,000, or it was cleared)' : a.new && from + out.length < t.length ? 'more has come than one call gives: call again until `more` is gone' : undefined }; }
        case 'type': { if (!serial.isOpen) return { error: 'the port is not open: load a program first' }; seek = gone() + clean(dl.text).length; const n = await dl.type(String(a.text ?? '')); return { typed: n, note: 'sent to ' + (p2 ? 'P63' : 'P31') + ' as the Terminal\'s keys are (Enter is "\\r")' }; }
        case 'wait': {
          // text is looked for from where the last wait found its text, or the last type, or the load - not from this call: what the
          // program answered between a type and the wait that follows it has already arrived
          const ms = Math.min(60000, Math.max(0, a.ms === undefined ? 5000 : a.ms | 0)) * (window.__p1dbgTimeout ? 4 : 1), t0 = performance.now(), key = stopsKey(), want = a.text !== undefined && a.text !== '' ? String(a.text) : null;
          const len0 = gone() + clean(dl.text).length, from = Math.min(want !== null ? seek : len0, len0), wantStop = a.stop !== undefined ? !!a.stop : want === null;      // (a place in all that has come)
          let why = null;
          await untilTrue(() => { if (want !== null) { const g = gone(), i = clean(dl.text).indexOf(want, Math.max(0, from - g)); if (i >= 0) { seek = g + i + want.length; return (why = 'text'); } } if (wantStop && d && d.active) { const s = d.state(); if (s.stops.length && !s.stepping && (!a.next || s.seq !== key)) return (why = 'stop'); } return null; }, ms);
          const t = clean(dl.text).slice(Math.max(0, from - gone()));
          return { ended: why || 'time', waited_ms: Math.round(performance.now() - t0), new_text: t.slice(-8000), debug: dstate() || undefined, where: why === 'stop' ? await picture(pickCog({})) : undefined };
        }
        case 'values': { const no = needDebug(); if (no) return no; return window.spin2values ? window.spin2values.ai(a) : { error: 'the Values mode is not in this page' }; }      // (v228-pre6)
        case 'breakpoints': {
          let setNote = '';
          if (Array.isArray(a.lines) || Array.isArray(a.for_cogs) || Array.isArray(a.rules)) { const r = setBps(a.file || null, Array.isArray(a.lines) ? a.lines : null, a.for_cogs, a.rules); if (r.error) return r; setNote = r.note || ''; await sleep(120 * scale()); }
          const notes = d && d.active && d.session.pasm ? d.session.pnotes() : [];
          return { breakpoints: allBps(), notes: notes.length ? notes : undefined, not_set: setNote || undefined, note: 'lines: [] for a file clears its breakpoints. Set while it runs, a Spin breakpoint is in at once; a PASM one goes in when that cog next stops (set the first before load)' };
        }
        case 'continue': case 'pause': case 'step': case 'where': case 'value': case 'set': case 'watch': case 'unwatch': case 'hub': case 'memory': case 'restart': case 'pins': case 'pin_map': case 'capture': case 'end_debug': {
          const no = needDebug(); if (no) return no;
          // (v260-pre2) RESTART: the debugger bar's Restart - the top file loaded again with the debugger, from reset, the breakpoints kept
          if (act === 'restart') return tool({ action: 'load', debug: true, pasm: !!d.session.pasm, paused: !!a.paused, ms: a.ms }, assistant, opt);
          // MEMORY: what the Memory window shows, as data - hub longs by address (RAM, then the ROM), or the registers of a PASM cog stopped in its monitor;
          // with value: that long (hub: size 1 / 2 / 4 bytes) is written first
          if (act === 'memory') { const s = d.session, space = a.space === 'cog' ? 'cog' : 'hub', cog = a.cog | 0, at = a.addr | 0, n = Math.min(128, Math.max(1, a.count | 0 || 16)), top = space === 'cog' ? 0x200 : 0x10000;
            if (at < 0 || at >= top) return { error: space === 'cog' ? 'addr 0..$1FF (a cog\'s registers)' : 'addr 0..$FFFF (RAM to $7FFF, then the ROM)' };
            if (a.value !== undefined) { const t = String(a.value).replace(/_/g, '').trim(), neg = t[0] === '-', u = neg ? t.slice(1) : t, val = (neg ? -1 : 1) * (u[0] === '$' ? parseInt(u.slice(1), 16) : u[0] === '%' ? parseInt(u.slice(1), 2) : Number(u)); if (!Number.isFinite(val)) return { error: 'value: a number, or text like "-5", "$1F", "%1010"' };
              try { if (space === 'hub') { if (at >= 0x8000) return { error: 'the ROM cannot be written' }; await s.setHub(at, [1, 2, 4].includes(a.size | 0) ? a.size | 0 : 4, val); } else if (s.pstopped.get(cog)) await s.pwrite(cog, at, val); else await s.pliveWrite(cog, at, val); } catch (e) { return { error: String((e && e.message) || e) }; } }
            const base = space === 'hub' ? Math.max(0, Math.min(0x10000 - 512, at & ~3)) : Math.max(0, Math.min(0x200 - 128, at)), v = await d.memView({ cog, mem: { space, addr: base } }); if (!v) return { error: 'no debug session' }; if (v.error) return { error: v.error };
            const i0 = space === 'hub' ? (at - base) >> 2 : at - base, L = v.longs.slice(i0, i0 + n), out = { space, cog: space === 'cog' ? cog : undefined, addr: hex(space === 'hub' ? at & ~3 : at, space === 'hub' ? 4 : 3), longs: L.map((x, i) => v.unread && v.unread[at + i] ? null : hex(x >>> 0, 8)), wrote: a.value !== undefined ? true : undefined };
            // (v267-pre13) a WATCHED cog that runs: its registers read by the cog itself as it passes its watch - null: not read (PAR, CNT, INA, INB, a counting PHSA / PHSB, or not yet)
            if (space === 'cog' && v.live) { out.live = { watched_on_line: v.live.line, read_now: v.live.read, passed_its_watch: v.live.passed }; const nm = {}; for (let i = 0; i < L.length; i++) if (v.names && v.names[at + i]) nm[hex(at + i, 3)] = v.names[at + i]; if (Object.keys(nm).length) out.names = nm;
              out.note = 'a running watched cog: each register is read by the cog as it passes its watch, sixteen a turn - null is not read (PAR, CNT, INA, INB, a counting PHSA / PHSB) or not read yet: ask again. A cog that passes its watch seldom fills the answer over several calls. value writes the same way.'; return out; }
            if (space === 'cog') { out.pc = hex(v.pc, 3); const nm = {}; for (let i = 0; i < L.length; i++) if (v.names && v.names[at + i]) nm[hex(at + i, 3)] = v.names[at + i]; if (Object.keys(nm).length) out.names = nm; }
            out.note = space === 'hub' ? 'longs, low byte first in memory; hub reads work while the program runs' : 'the registers of a PASM cog stopped at a breakpoint; $1F0..$1F2 as the cog reads them'; return out; }
          const S = d.session, wait = Math.min(60000, Math.max(0, a.ms === undefined ? (act === 'continue' ? 0 : 10000) : a.ms | 0)) * (window.__p1dbgTimeout ? 4 : 1);
          if (act === 'end_debug') { await d.end(); lastEnd = Date.now(); return { ended: true, status: status(), note: 'the breakpoints are out and the program runs on, the port still open: text and type still work' }; }
          if (act === 'continue') {
            if (!d.state().stops.length) return { running: true, note: 'nothing was stopped' };
            await d.runPause();
            if (!wait) return { running: true, debug: dstate(), note: 'wait (or continue with ms) waits for the next stop' };
            await untilTrue(() => { const s = d.state(); return s && s.stops.length && !s.stepping; }, wait);
            const c = d.state().stops.length ? pickCog({}) : -1;
            return c < 0 ? { running: true, note: 'no stop within the time' } : { stopped: true, debug: dstate(), where: await picture(c) };
          }
          if (act === 'pause') {
            // (cog given: that cog is waited for - a watched PASM cog stops as it next passes its watch, a Spin cog at its next statement)
            const has = () => { const s = d.state(); return s && !s.stepping && (a.cog !== undefined && a.cog !== null ? s.stops.some(x => x.cog === (a.cog | 0)) : s.stops.length > 0); };
            // (v268; item 12 of the list of 31 Dec 2026) A COG NAMED: THAT COG ALONE IS PAUSED, as a press on its number does it (Session.pauseCog) - the
            // others are left as they are, running or stopped. It paused every cog and waited for the named one.
            if (a.cog !== undefined && a.cog !== null && !has() && typeof S.pauseCog === 'function') { const c = a.cog | 0; let r = 'late'; try { r = await S.pauseCog(c, Math.max(500, Math.min(wait || 2000, 8000))); } catch (e) { r = 'late'; } await untilTrue(() => { const s = d.state(); return s && !s.stepping; }, 400);
              if (r === true || has()) { try { d.select(c); } catch (e) {} return { stopped: true, debug: dstate(), where: await picture(c), note: 'that cog alone was paused; the other cogs are as they were' }; }
              return { stopped: false, debug: dstate(), note: r === 'pasm' ? 'cog ' + c + ' runs PASM with no watch: it stops only at a breakpoint, or at a watch (watch)' : r === 'busy' ? 'a step is under way: wait for it, or pause without a cog' : 'cog ' + c + ' did not stop in that time: it runs no Spin (not started, or PASM loaded without the PASM box), or it waits longer (inside a long WAITCNT: when that ends); the other cogs run on' }; }
            // (v234) with cogs stopped already and no cog named: the REST are paused too - every Spin cog stops at its next statement (it returned at once, the running cog left running)
            if (has() && (a.cog === undefined || a.cog === null) && !S.pausing && S.running !== undefined) { const n0 = d.state().stops.length; try { for (const ps of S.pasm ? S.pwatches : []) if (!S.pstopped.has(ps.cog)) await S.ppause(ps.cog); await S.pause(); } catch (e) {} await untilTrue(() => { const s = d.state(); return s && s.stops.length > n0; }, Math.min(wait || 1500, 1500)); await untilTrue(() => { const s = d.state(); return s && !s.stepping; }, 300); if (S.step && S.step.kind === 'pause') { S.step = null; S.pausing = true; } return { stopped: true, debug: dstate(), where: await picture(pickCog(a)), note: 'the cogs still running stop as each comes to its next statement (state shows them)' }; }
            if (has()) return { stopped: true, debug: dstate(), where: await picture(pickCog(a)) };
            if (d.state().stops.length) { for (const ps of S.pasm ? S.pwatches : []) await S.ppause(ps.cog); if (![...(S.pasm ? S.pwatches : [])].length || !S.pasm) await S.pause().catch(() => {}); } else await d.runPause();
            await untilTrue(has, wait || 10000);
            if (!has()) return { stopped: false, debug: dstate(), note: 'not stopped yet: a Spin cog stops at its next statement (inside a long WAITCNT: when that ends); a PASM cog can be paused only if it is watched (watch), and stops when it next passes its watch' };
            return { stopped: true, debug: dstate(), where: await picture(pickCog(a)) };
          }
          if (act === 'step') {
            const c = pickCog(a); if (c < 0) return notStopped(a);
            const kind = ['into', 'over', 'out', 'solve', 'stepsolve'].includes(a.kind) ? a.kind : 'into', st = S.stopOf(c); if (st.pasm && kind === 'out') return { error: 'there is no Out for a PASM cog: step, over, or a breakpoint and continue' };
            const all = /solve/.test(kind) && a.count === 0, stages = [], line0 = st.line, n = all ? 60 : Math.min(200, Math.max(1, a.count | 0 || 1)); let done = 0, lines = [];
            for (; done < n; done++) {
              d.select(c); const key = stopsKey(); await d.step(kind);
              const ok = await untilTrue(() => { const s = d.state(); return s && !s.stepping && s.seq > key && s.stops.some(x => x.cog === c); }, wait);
              if (!ok) return { stepped: done, stages: stages.length ? stages : undefined, running: !d.state().stops.some(x => x.cog === c), debug: dstate(), note: `cog ${c} has not stopped again within the time (a wait, or it left its methods): wait, or pause` };
              const x = d.state().stops.find(x => x.cog === c); lines.push(x.line);
              if (/solve/.test(kind) && !st.pasm) { { const P = d.solving && d.solving(c); if (P && P.wait) await P.wait; } const s = solveSay(c); stages.push(s || { line: x.file + ' line ' + x.line, note: 'no operations on this line' }); if (all && (!s || !s.next || (done > 0 && x.line !== line0))) { done++; break; } }
            }
            return { stepped: done, stages: stages.length ? stages : undefined, lines: n > 1 && !stages.length ? lines : undefined, where: await picture(c) };
          }
          if (act === 'where') { const c = pickCog(a); if (c < 0) return { running: true, debug: dstate(), note: a.cog !== undefined ? `cog ${a.cog} is not stopped` : 'nothing is stopped' }; d.select(c, a.depth | 0); return { debug: dstate(), where: await picture(c, a.depth | 0) }; }
          if (act === 'value') {
            const names = (Array.isArray(a.names) ? a.names : [a.name]).filter(x => x !== undefined && x !== null).map(String).slice(0, 40); if (!names.length) return { error: 'names: the names to read (a VAR, a DAT label, a local of the stopped method, INA, CNT; "buf[3]" for an element)' };
            const c = pickCog(a), st = c >= 0 ? S.stopOf(c) : null, top = S.map.files[0], out = {};
            const fr = st && !st.pasm ? (st.frames[a.depth | 0] || st.frames[0]) : null;
            const file = a.file || (fr && fr.file) || (st && st.file) || (proj() && proj().top && proj().top.name) || top, line = a.line | 0 || (fr && fr.line) || (st && st.line) || 1;
            for (const nm of names) {
              const m = /^\s*([A-Za-z_]\w*)\s*(.*)$/.exec(nm); if (!m) { out[nm] = 'not a name'; continue; }
              const U = m[1].toUpperCase();
              try {
                if (U === 'INA' || U === 'CNT') { const p = await S.pins(); out[nm] = hex(U === 'INA' ? p.ina : p.cnt); continue; }
                if (!(st && st.pasm) && S.pasm && S.pwatches.length && /^(OUTA|DIRA|CTRA|CTRB|FRQA|FRQB|PHSA|PHSB|VCFG|VSCL)$/.test(U)) { const A = { OUTA: 0x1F4, DIRA: 0x1F6, CTRA: 0x1F8, CTRB: 0x1F9, FRQA: 0x1FA, FRQB: 0x1FB, PHSA: 0x1FC, PHSB: 0x1FD, VCFG: 0x1FE, VSCL: 0x1FF }[U], ps = S.pwatches.find(x => a.cog === undefined || x.cog === (a.cog | 0)) || S.pwatches[0], v = await S.pread(ps.cog, A);
                  out[nm] = v === null ? `cog ${ps.cog} has not passed its watch on line ${ps.probe.line}` : { value: v | 0, hex: hex(v), cog: ps.cog, live: 'as it passed its watch just now' }; continue; }
                if (st && st.pasm) { const r = await S.pname(c, m[1]); if (r) { out[nm] = { value: r.value | 0, hex: hex(r.value), register: hex(r.addr, 3) }; continue; } }      // (else a Spin name: a VAR or DAT, read from hub)
                const r = await S.lookup(snap => { try { return P1DebugView.hover(snap, S.map, file, line, m[1], n => build.fileText(n), st && st.pasm ? -1 : c, m[2]); } catch (e) { return null; } });
                const r1 = r ? await S.pdecorate(r, file, m[1], m[2]) : r;
                out[nm] = r1 ? [r1.title].concat(r1.detail || []).join(' | ') : 'no value: not a VAR, DAT or CON name of ' + file + ', nor a local of the method at line ' + line + ' (give file and line, or stop a cog there)';
              } catch (e) { out[nm] = 'error: ' + e.message; }
            }
            return { values: out, read: st ? `cog ${c} stopped` : 'live, while it runs (a local needs a stopped cog)' };
          }
          if (act === 'set') {
            const nm = String(a.name ?? ''), m = /^\s*([A-Za-z_]\w*)\s*(.*)$/.exec(nm), v = P1Debug.Session.num(a.value);
            if (!m) return { error: 'name: the variable to change (a VAR, a DAT value, a local of a stopped method, "buf[3]"; with a PASM cog stopped: a register of its program, OUTA, DIRA, FRQA...)' };
            if (Number.isNaN(v)) return { error: 'value: a number, or text as it is typed - "-5", "$1F", "%1010"' };
            const c = pickCog(a), st = c >= 0 ? S.stopOf(c) : null, fr = st && !st.pasm ? (st.frames[a.depth | 0] || st.frames[0]) : null;
            const file = a.file || (fr && fr.file) || (st && st.file) || (proj() && proj().top && proj().top.name) || S.map.files[0], line = a.line | 0 || (fr && fr.line) || (st && st.line) || 1;
            if (st && st.pasm) { const r = await S.pname(c, m[1]); if (r) { const ix = /^\[\s*(\d+)\s*\]$/.exec(m[2]), at = r.addr + (ix ? +ix[1] : 0); try { await S.pwrite(c, at, v); } catch (e) { return { error: e.message }; } d.select(c); const now = await S.preg(c, at).catch(() => null);
              return { set: nm, register: hex(at, 3), cog: c, now: now === null ? undefined : now | 0, hex: now === null ? undefined : hex(now), note: r.kind === 'ins' ? 'that register is an instruction of the program: it now runs what you wrote' : undefined }; } }
            const look = () => S.lookup(snap => { try { return P1DebugView.hover(snap, S.map, file, line, m[1], n => build.fileText(n), st && st.pasm ? -1 : c, m[2]); } catch (e) { return null; } });
            const r = await look(); if (!r) return { error: nm + ' is not a VAR or DAT name of ' + file + ', nor a local of the method at line ' + line + ' in a stopped cog (a local can be changed only while its cog is stopped there)' };
            const D = (r.detail || []).join(' | ');
            if (/\[0\.\.\d+\]/.test(r.title)) return { error: nm + ' is an array: name one element, "' + m[1] + '[0]"' };
            const h = /hub(?: copy)? \$([0-9A-F]{4})/.exec(D); if (!h) return { error: nm + ' has no place in hub memory to write (a constant, or a RES register): ' + r.title };
            const size = /\b(?:VAR|DAT) byte\b/.test(D) ? 1 : /\b(?:VAR|DAT) word\b/.test(D) ? 2 : 4, at = parseInt(h[1], 16);
            await S.setHub(at, size, v); if (d.state().stops.length) d.select(d.sel);
            const r2 = await look();
            return { set: nm, hub: hex(at, 4), size: ['', 'byte', 'word', '', 'long'][size], now: r2 ? r2.title : undefined, note: /^DAT /.test(D) ? 'this is the hub copy of the DAT value: a cog already running that code has its own copy in its registers (stop it under pasm: true and set its register)' : st ? undefined : 'written while the program runs: it may write the variable again itself' };
          }
          if (act === 'watch') {
            if (!S.pasm) return { error: 'a watch is for a PASM cog: load with debug: true, pasm: true' };
            const c = pickCog(a), st = c >= 0 ? S.stopOf(c) : null;
            const read = async () => { const out = []; for (const ps of S.pwatches) { const V = await S.pwatched(ps.cog); out.push({ cog: ps.cog, line: ps.probe.line, clocks_a_pass: ps.probe.clocks, stale: V.stale ? true : undefined, values: Object.fromEntries(V.map(x => [x.name, x.value | 0])), hex: Object.fromEntries(V.map(x => [x.name, hex(x.value)])) }); } return out; };
            if (a.line !== undefined && a.line !== null) {      // the mark of a line: set (or with off: true cleared) at any time - a cog already watched moves at once, one starting gets it from its start
              const r = d.markWatch(a.file || null, a.line | 0, !a.off); if (typeof r === 'string') return { error: r }; await d.marks; await sleep(120 * scale());
              return { mark: { file: a.file || undefined, line: a.line | 0, on: r === true }, debug: dstate(), watched: await read(), notes: S.pnotes().length ? S.pnotes() : undefined, status: /watch/i.test(status()) ? status() : undefined }; }
            if (!st || !st.pasm) { const W = await read(); return W.length ? { watched: W, note: 'each cog\'s registers as it passed its watch just now, all of one pass (stale: true = it has not passed since: its last); it runs on. pause stops a watched cog at its watch' } : { error: 'no PASM cog is stopped, and none is watched: a watch is set where a PASM cog stands at a breakpoint (breakpoints, load or continue, then watch)', debug: dstate() }; }
            d.select(c); const ok = await d.watch(Array.isArray(a.names) && a.names.length ? a.names.map(String) : []);
            if (!ok) return { error: status() };
            await sleep(150 * scale());
            return { watching: true, debug: dstate(), watched: await read(), note: 'the breakpoint on that line was taken out; the cog runs and gives these registers as it passes that line. watch (with nothing stopped) or value reads them live; pause stops the cog at its watch; watch again there ends it (or unwatch)' };
          }
          if (act === 'unwatch') { const c = pickCog(a), st = c >= 0 ? S.stopOf(c) : null; if (!st || !st.pasm || !st.probe) return { error: 'unwatch is for a watched PASM cog that is stopped: pause first (a watched cog stops at its watch)', debug: dstate() }; d.select(c); await d.watch(); return { unwatched: c, debug: dstate() }; }
          if (act === 'hub') { const at = a.addr | 0, n = Math.min(256, Math.max(1, a.len | 0 || 16)); if (at < 0 || at + n > 0x8000) return { error: 'addr 0..$7FFF (the P1\'s RAM)' }; const b = await S.rd(at, n); const rows = []; for (let i = 0; i < n; i += 16) rows.push(hex(at + i, 4) + ': ' + [...b.slice(i, i + 16)].map(x => x.toString(16).toUpperCase().padStart(2, '0')).join(' ')); return { addr: hex(at, 4), len: n, bytes: rows }; }
          if (act === 'pin_map') { const v = await d.pinmap(true); if (!v) return { error: 'no debug session' }; if (window.spin2sys && a.show !== false) { window.spin2sys.open('pinmap'); { const w = document.getElementById('sy-pinmap'); if (w) w.dataset.side = 'real'; } window.spin2sys.take({ kind: 'pinmap', view: v, running: !(S.stopped.size || S.pstopped.size) }); } return SysWin.pinmapBrief(v); }
          if (act === 'pins') { const p = await S.pins(), high = []; for (let i = 0; i < 32; i++) if (p.ina >>> i & 1) high.push(i); return { ina: hex(p.ina), high_pins: high, cnt: hex(p.cnt), note: 'INA as the debugger\'s cog reads it: the real levels of P0..P31, whoever drives them' }; }
          if (act === 'capture') {
            const f = S.link.clkfreq; let clocks = a.clocks | 0; if (!clocks) clocks = Math.round((+a.us || 100) * 1e-6 * f); if (clocks < 24) return { error: `too fast: the least is 24 clocks a sample (${(24e6 / f).toFixed(2)} us at this clock)` };
            let tg = { mask: 0, want: 0, change: 0 }; if (a.trigger) { try { tg = P1Debug.Session.trigger(a.trigger); } catch (e) { return { error: e.message }; } }
            const c = await d.capture(clocks, tg.mask, tg.mask ? tg.want : undefined, tg.change, a.samples | 0), s = c.samples;
            let moved = 0; for (let i = 1; i < s.length; i++) moved |= s[i] ^ s[0]; moved >>>= 0;
            const pins = Array.isArray(a.pins) && a.pins.length ? a.pins.map(p => p | 0).filter(p => p >= 0 && p < 32) : [...Array(32).keys()].filter(p => moved >>> p & 1);
            const waves = {}, edges = {}; for (const p of pins) { let w = '', e = []; for (let i = 0; i < s.length; i++) { const v = s[i] >>> p & 1; w += v ? '#' : '_'; if (i && v !== (s[i - 1] >>> p & 1)) e.push(i); } waves['P' + p] = w; edges['P' + p] = e; }
            return { samples: s.length, room: c.limit, fast: c.fast || undefined, clocks_per_sample: c.clocks, us_per_sample: +(c.seconds * 1e6).toFixed(4), span_us: +(c.seconds * 1e6 * s.length).toFixed(2), trigger: a.trigger || 'at once', trigger_came: tg.mask ? !c.waited : undefined,
              waves, edges_at_sample: edges, steady: { high: hex(s[0] & ~moved), note: 'the pins not listed stayed as they were: this is which of them were high' },
              note: (c.waited ? 'THE TRIGGER DID NOT COME in 2 s: this is the pins as they were then. ' : '') + (c.fast ? `under ${S.fastUnder} clocks a sample the samples are kept in the debugger's own cog: ${c.limit} at the most. ` : (a.samples | 0) > c.limit ? `this download has room for ${c.limit} samples: load again with samples: N for more. ` : '') + 'waves: one character a sample, # high, _ low, the first sample first' + (pins.length ? '' : '. No pin changed in this span: give pins: [...] to see chosen ones, or a slower rate') };
          }
        }
      }
      return { error: 'not done' };
    }
    function summary() {
      const d = dbg();
      return { chip: isP1() ? 'P1' : 'P2', for_this_program: true, tools: isP1() ? undefined : 'P2: load (RAM, with DEBUG), stop, text, wait - read what debug() lines print; type queues the answers to the program\'s PC_KEY requests; no debugger actions yet', pc_key_answers_waiting: isP1() || !dl.displays || !dl.displays.aiKeys ? undefined : dl.displays.aiKeys.length, waiting_for_your_answer: !isP1() && dl.displays && dl.displays.aiHeld && dl.displays.aiHeld.length ? 'the program stands at a PC_KEY request to its AIWAIT window: type answers it' : undefined, port: serial.port ? serial.describe() + (serial.isOpen ? ', open at ' + serial.baud + ' baud' : ', not open') : 'none chosen (the person presses Port… in the Terminal)', allowed: allowed(),
        program_running: !!dl.running && dl.chip === (isP1() ? 'P1' : 'P2'), debugging: !!(d && d.active), debug: dstate() || undefined };
    }
    window.spin2board = { tool, get allowed() { return allowed(); }, summary, ACTIONS };
  }
  const wait = () => { if (window.editor && window.editor.buf && window.spin2build && window.spin2download && window.spin2p1dbg) install(); else setTimeout(wait, 50); };
  wait();
})();
