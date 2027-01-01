#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────
//  PROPELLER BENCH FOR ANY AI (v235; Chip, 5 Dec 2026: "maximize the interoperability of our app with any AI").
//  ONE TOOL CATALOG, SEVERAL DOORS. This file is two of the doors:
//    node bench-mcp.js [--dir FOLDER]        an MCP server on stdin / stdout: what Claude Desktop, Claude Code, Cursor,
//                                            VS Code and the rest start as a local program and talk to
//    node bench-mcp.js compile|run|do|kb|guide|tools ...     the same tools from a command line (see `help`)
//  The tools are the page's own (src/bench-core.js AI_TOOLS), run with no page by tools/bench-headless.js:
//  an AI in a terminal writes Spin2 or Spin, compiles it, runs it on the clock-exact simulator and reads the pins.
//  WITH A BENCH PAGE OPEN and AI Access > This page ticked (src/ailink.js; until v237 "Connect to AI") the page dials this helper, and the
//  calls go to the page: the AI then works on what the person sees - their editor, the visible simulator and its
//  windows, and (with the board's own leave) the real board.
//  SAFETY: the helper listens on this computer only (127.0.0.1), takes a page's connection only when the Origin the
//  browser set is a file or this computer (never a web site), and does nothing on the real board that the page's
//  leave (AI Access > The real board) does not allow.
//  In the built form (dist/bench-mcp.js, tools/build-helper.js) everything is in the one file.
// ─────────────────────────────────────────────────────────────
const fs = require('fs'), path = require('path'), os = require('os');
const { create, PAGE_ONLY } = require('./bench-headless.js');
const PORTS = [47810, 47811, 47812, 47813, 47814];
const HELPER_VERSION = '92';      // (269.0.92: v269 - the Virtual P2 the helper runs by itself stops its clock at HUBSET %SS = 11 with the PLL off, and test_program says halted_why; the guides tell of memory windows dragged for more rows, the P1's EEPROM window and the stopped clock; no tool is new; 268.0.91: v268 - real_board pause with a cog pauses that cog alone; the guides tell of the Memory window's names and colours, the one-cog pause, Stop on a real P2 (its clock stopped); 268.0.90: v268-pre2 - the P2 pack the helper carries no longer gives a one-clock effect for a WRPIN with DIR high, nothing else; 267.0.89: v267 - press and arrange (an AI works the page as a person does), real_board memory on a running watched cog; 267.0.88: v267-pre10 - codes: true, bench_open { path }; 267.0.87: v267-pre5 - look (the page's map, faults, words, the real pixels as an image), live_p2 write_watch / writes; 266.0.86: v266; 264.0.84: v264, the release - its news; the four panes, the real P1 laid out as the Virtual chips, the port button's menu, the never-wait guide; 264.0.83: v264-pre3 - its news; the two-line control row, the run's bar gone; 264.0.82: v264-pre2 - its news; the stopped cog's column beside the code; 264.0.81: v264-pre1 - its news; 'USB...', Share run in the Details, the X; 263.0.80: v263, the release - its news; Fly in the control row, the Tools list headed VIRTUAL P2 / VIRTUAL P1, IN THE CHIP; 263.0.79: v263-pre9, a test build - the guides tell of the control row and Details; 263.0.78: the news of v263-pre8, a test build - the P1's Scope on a fast-switched circuit; 263.0.77: v263-pre7, a test build - the guides tell of Run / Step / Stop, the chip badge, Load RAM | + Debug and the debug( ) box; 263.0.76: v263-pre6, a test build - lane 11's XBYTE guide and its programs in the Knowledge Base; the start text names it; 263.0.75: v263-pre5, a test build - the guides tell of the write-watch; 263.0.74: v263-pre4, a test build - the WCH adapter line in the guides; 263.0.73: v263-pre3, a test build; 263.0.72: v263-pre2, a test build; 263.0.71: v263-pre1, a test build; 262.0.70: v262, the release; 262.0.69: the news of v262-pre11; 262.0.68: the news of v262-pre10; 262.0.67: the news of v262-pre9; 262.0.66: the news of v262-pre8; 262.0.65: the news of v262-pre7; 262.0.64: the news of v262-pre6; 262.0.63: the news of v262-pre5; 262.0.62: the news of v262-pre4; 262.0.61: the news of v262-pre3; 262.0.60: the news of v262-pre2; 262.0.59: the news of v262-pre1 - the debug keys follow the debugger in front; 261.0.58: v261, the release - its news; 261.0.57: the news of v261-pre7, the release candidate, and lane 8's guides; 261.0.56: the news of v261-pre6 and the guides as lane 8 made them true; 261.0.55: the news and the guide of v261-pre5 - the typing boxes' own menu, the chip windows' values, registers written; 261.0.54: the news and the guide of v261-pre4 - the panel's values by click / double click / right click, the code's menu; 261.0.53: the news and the guide of v261-pre3 - the shortcuts everywhere, Ctrl+B, Ctrl+M, the chip windows' number fields; 261.0.52: the news and the guide of v261-pre2 - by keyboard alone, a number's forms; 261.0.51: the news and the guide of v261-pre1 - the wheel's page; 260.0.50: the news and the guides of pre41 - the View menu's ticks, the dots; 260.0.49: the news of pre40; 260.0.48: the add-on recipe's THE LOOK IS THE APP'S, Bench.fit, Bench.look; 260.0.47: the news and the guides tell of the chip windows' "?"; 260.0.46: the same for the Memory window's box; 260.0.45: the news tells that a press outside leaves a value's field; 260.0.44: the news tells of the right click on a value's box; 260.0.43: no underscore in a hex number shown; 260.0.42: the guides tell of the panel's values set by a click on the Virtual chips; 260.0.41: the hex button of an array's pane; 260.0.40: Tab in the fields over a value; 260.0.39: the guides tell of the one debugger panel; 260.0.38: the guides tell of a detached window's own zoom; 260.0.37: the guides tell of Propeller_Bench.bat and the detached windows; 260.0.36: the guides tell of the divider at the debugger's panel; 260.0.35: the news tells of the change bar's panel; 260.0.34: the install list's description says the helper's number; 260.0.33: the guides tell of the panel's name links and the refresh after a write; 260.0.32: values set writes a method's locals; the guides tell of the name menu and the Memory window's names; 260.0.31: the SD card's own bus, live chips sd_base; 260.0.30: real_board has memory and restart; the guides tell of the map's filter and calls pane; 259.0.29: the guides tell of the app map and of Memory... / Restart on a real P1; 259.0.28: live_p2 step has solve; 259.0.27: live_p2 has no step back; 26: the P2 Knowledge Base it carries says what LUT sharing does to the paired cog's streamer)
// was '25':      // (258.0.25: test_program board hyper { chips } - one or two HyperBus chips on pins of their own; 258.0.24: the HyperRAM / HyperFlash board - test_program board hyper, inspect_run hyper, live_p2 board hyper and open hyper; 258.0.23: a USB keyboard on the board - test_program board usb_keyboard / usb_type, continue_run usb_type, inspect_run usb_keyboard, live_p2 usb_type; 258.0.22: the op-amp, the comparators and the regulator - breadboard parts, drawn as boxes, in read_drawing and part_check; 258.0.21: the drawing's new parts - the toggle, the upright diode and LED, the LDR, the phototransistor, a generator's box, a model's name beside any part (part lines for c, l, r, led, ldr, asw) - in read_drawing and part_check; 257.0.20: --build "COMMAND" - a build command an add-on may ask to be run (Bench.build()); 257.0.19: FOR ANOTHER EDITOR, BOTH WAYS (Macca, Spin Tools IDE) - bench read / files / watch, --lib FOLDER, a linked helper gives the page the files it is missing, send --link, unlink, --text; 256.0.18: read_drawing { name }; a run takes its circuit from the schematic the block names - { breadboard from NAME }; 255.0.17: addon results - what add-ons that use the app reported; the recipe's ITS WINDOW USES THE APP; 255.0.16: flash / eeprom writes not asked; 255.0.15: real_board load to: flash / eeprom; 255.0.14: the recipe - a float input's start, float drives, two inputs on one chip pin; 255.0.13: the recipe - act's time, Bench.act's answer, Bench.store / load, parts, io.hub; 255.0.12: add-ons' memory part in the recipe, the check and the list; 255.0.11: 255.0.11: the tool read_drawing - a drawn schematic read back as a circuit; 249.0.8: the addon tool's run action - a command of an add-on's editor part; 246.0.7: the command line's send - a program from another editor into the open Bench page; 240.0.6: the addon tool's use action - an add-on's own notes on its use; 239.0.5: no motor or LED strings of the app's own - board.motor / board.leds and the leds / motor actions are gone, add-ons instead; 239.0.4: add-ons as NAME.addon.txt, .addon.js still read; 239.0.3: the addon tool - add-ons an AI writes; 239.0.2: a P1 run with no page has its breadboard; part_check)

const HOME = path.join(os.homedir(), '.propeller-bench');
const notesFile = (() => { try { fs.mkdirSync(HOME, { recursive: true }); return path.join(HOME, 'notes.json'); } catch { return null; } })();
const argv = process.argv.slice(2);
const opt = name => { const i = argv.indexOf('--' + name); if (i < 0) return undefined; const v = argv[i + 1]; argv.splice(i, 2); return v; };
// THE WORKING FOLDER (v239; Chip, 6 Dec 2026, of the helper found working in C:\\WINDOWS\\system32: "It should always be the
// folder the app was launched in, right?"): 1. while a Bench page opened from a file is connected, THAT PAGE'S FOLDER;
// 2. else the folder given (--dir, the extension's Working folder setting, BENCH_DIR); 3. else the person's home - never
// the folder this process happened to be started in (an AI program's own, on Windows often system32).
const givenDir = opt('dir') || process.env.BENCH_DIR || '';
const startDir = givenDir && fs.existsSync(givenDir) ? givenDir : os.homedir();
let folderFrom = givenDir && fs.existsSync(givenDir) ? 'the Working folder given to the helper' : givenDir ? 'your home folder (the Working folder given, ' + givenDir + ', was not found)' : 'your home folder (no Working folder was given)';
const baseFolderFrom = folderFrom;

// (helper 19) LIBRARY FOLDERS: --lib FOLDER, as often as needed (or BENCH_LIB, folders with the system's path separator between them)
const libDirs = (() => { const L = []; let v; while ((v = opt('lib')) !== undefined) L.push(v); for (const d of String(process.env.BENCH_LIB || '').split(path.delimiter)) if (d) L.push(d); return L.filter(d => { try { return fs.statSync(d).isDirectory(); } catch { return false; } }).map(d => path.resolve(d)); })();
let bench = null;
const B = () => { if (!bench) { bench = create({ dir: startDir, notesFile }); bench.setLibs(libDirs); } return bench; };
// (helper 19) another editor's helper (bench link / send / read / watch) GIVES THE PAGE THE FILES IT IS MISSING: from the folder of
// the last program sent, the working folder and the library folders. An AI program's helper (serve) does not: its page has its own folder.
let servesFiles = false, lastDir = '';
// (helper 20; RossH) THE BUILD COMMAND: --build "COMMAND" (or BENCH_BUILD) - the person's own, run by the system's shell in the folder of
// the last program sent, else the working folder (--dir), when the page asks (an add-on's Bench.build()). The page gives no command.
const buildCmd = opt('build') || process.env.BENCH_BUILD || '', buildSecs = Math.max(1, +(opt('build-timeout') || 600));
let buildRuns = false;
const buildDir = () => lastDir || startDir;
const runBuild = () => new Promise(res => {
  if (!buildCmd) return res({ error: 'this helper was given no build command (--build "COMMAND")' });
  if (buildRuns) return res({ error: 'a build is running already' });
  buildRuns = true; const t0 = Date.now(), cwd = buildDir(); log('building in ' + cwd + ': ' + buildCmd);
  let out = '', cut = false; const add = d => { if (out.length < 1 << 20) out += d; else cut = true; };
  let c; try { c = require('child_process').spawn(buildCmd, { cwd, shell: true, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { buildRuns = false; return res({ error: 'the build command could not be started: ' + (e.message || e), command: buildCmd, folder: cwd }); }
  let over = false; const t = setTimeout(() => { over = true; try { c.kill(); } catch {} }, buildSecs * 1000);
  c.stdout.on('data', add); c.stderr.on('data', add);
  c.on('error', e => { clearTimeout(t); buildRuns = false; res({ error: 'the build command could not be started: ' + (e.message || e), command: buildCmd, folder: cwd }); });
  c.on('close', code => { clearTimeout(t); if (!buildRuns) return; buildRuns = false; const secs = Math.round((Date.now() - t0) / 100) / 10; log('the build ended with code ' + code + ' in ' + secs + ' s');
    res({ code: over ? -1 : code === null ? -1 : code, output: String(out).replace(/\r\n/g, '\n') + (cut ? '\n... (cut at 1 MB)' : ''), seconds: secs, command: buildCmd, folder: cwd, note: over ? 'stopped: it ran past ' + buildSecs + ' s (--build-timeout SECONDS)' : undefined }); });
});
const watchers = new Set();
const giveFile = (name, forFile) => { try { const p = B().findNamed(String(name), lastDir, forFile); if (!p) return null; const st = fs.statSync(p); return st.size > 16 << 20 ? null : fs.readFileSync(p).toString('base64'); } catch { return null; } };

// ── the guide: every door gives the same one (the page's PropellerBench.guide() is its long form) ──────────────
const GUIDE_START = v => `# Propeller Bench ${v} - the helper for an AI

Propeller Bench is an editor, compilers and CLOCK-EXACT simulators for the Parallax Propeller 2 (.spin2: Spin2 and
PASM2, compiled by PNut-TS) and Propeller 1 (.spin: Spin and PASM, compiled by OpenSpin). The simulators are held
to the silicon: a clock count from them can be given as what the chip takes. Through this helper you can write a
program, compile it, run it for a number of clocks, and measure what its pins, serial output, registers and memory
did - with no board, and with no window open.

## Two ways of working
1. WITH NO PAGE (always there). Programs are FILES ON THE DISK or texts you send:
   test_program { file: "C:/work/blink.spin2", clocks: 20000000, expect: [...] }     (a path; OBJ and FILE files
   are read from the file's folder; .spin = P1, .spin2 = P2) or test_program { source: "...", chip: "p2" }.
   Change a file with your own file tools, then run it again. compile, get_listing, test_program, continue_run,
   check_run, inspect_run, decode, kb_search, kb_read, get_source, bench_state and note_problem all work here.
2. WITH THE PERSON'S BENCH PAGE CONNECTED (they open Propeller_Bench.html, click AI Access on its
   top bar and tick "This page"; bench_state says whether one is). The same tools then work on THE PROGRAM IN THEIR EDITOR, and four more
   work on what they see: live_p2 (their visible simulator: start, pause, step, breakpoints, the Scope, the Terminal,
   breadboard parts, windows), propose_edits (a diff they accept or reject), show_display, real_board (their real
   P1, only once they allow it in the page). bench_open puts a program in their editor under a name; bench_edit
   changes an open file by edits. bench_open { path } puts a FILE ON THIS COMPUTER in their editor, read by the helper.
   ANY CHARACTER, WHATEVER YOUR PROGRAM DROPS: add codes: true to any call and write a character by its code as
   \\u{F017} in any text you send; the result then writes the diagram characters the same way, so you can read a
   drawing back (get_source { codes: true }). If read_drawing finds wires but no parts in what you drew, your
   program dropped the diagram characters: send the drawing again with codes: true. A call that names a file on the disk (file: a path) or a chip with a text still
   runs here in the helper, page or no page; the follow-up calls (inspect_run, check_run, continue_run, decode,
   get_listing) go to wherever the last test_program or compile ran.

## How to work
1. LOOK THINGS UP BEFORE WRITING. kb_search / kb_read hold the P2 and P1 Knowledge Bases (every instruction with
   encoding, flags and clocks; every Spin2 / Spin method; smart pins, the streamer, events) and this app's own guides
   and silicon findings. For a P2 program read kb_read "guides/pitfalls.md" first: mistakes the compiler or the chip
   punishes, each one measured. Reserved words (STEP, END, FIELD ...) cannot be names; the compiler's message for
   that does not say so. What you remember of Spin2 and PASM2 is outranked by these pages. For an interpreter, a
   tokeniser or any stream of small operations on the P2, read guides/xbyte-engine-design.md before choosing a design.
2. WRITE, THEN test_program UNTIL IT COMPILES AND DOES WHAT WAS ASKED. Say what should be true and let the Bench
   check it: expect: [{ pin: 16, freq: 1000 }, { serial: "Ready" }] comes back passed / failed with what was
   measured - cheaper and surer than reading edges yourself. Stop a run where it matters with
   until: [{ line: 120 }] or [{ pin: 4, edge: "rising" }] and read the state there with inspect_run.
   bench_guide { part: "tools" } has EXPECT, UNTIL, the edits, the board and the breadboard parts in full.
3. A run is as fast as the simulator goes (roughly 1 to 7 million clocks a second) and stops at 20 seconds of real
   time; when that cuts it short the result says so in "ranShort" near its top, and continue_run carries on.
4. SAY WHAT WAS VERIFIED AND HOW: looked up, compiled, run in the simulator, or (by the person) run on hardware.
   What the simulators do not model is in kb_read "guides/propeller-bench.md"; say so when an answer leans on it.

## House rules
- NEVER touch a real board except through real_board, which the person allows in the page. Its EEPROM or flash with load to: "eeprom" / "flash" (an ordinary thing on a Propeller: not asked again).
- Never overwrite the person's file in their editor without their say: a new name (bench_open), or propose_edits.
- WHENEVER YOU PUT A DRAWING IN A COMMENT - a schematic, a waveform or timing diagram, a flow chart, a box, a table -
  whether asked for or your own idea, DRAW IT WITH THE DIAGRAM CHARACTERS (the Parallax font's schematic parts, wires
  and waveforms; the Propeller Tool shows them too), never with - | + text. Their parts take one to three characters
  in a fixed order: kb_read "guides/diagram-characters.md" first, and use its recipes as they are.
  AFTER DRAWING A SCHEMATIC call read_drawing: it reads the drawing back as a circuit (each part, the node on each
  of its ends, what does not join - you cannot see these characters yourself) and gives its { breadboard } lines.
- Keep the columns: PASM / DAT lines are set in columns (label, instruction, operands, comment). When a symbol is
  renamed or a word changes length, re-pad that line so what follows stays in its neighbours' columns.
- When the Bench misled you, failed or lacked something, leave its makers a note: note_problem.
- A person who writes in another editor can send the file they are working on into the open Bench page:
  node bench-mcp.js send FILE --run (AI-HELPER.md, "From another editor"; kb_read "guides/propeller-bench.md").

## More of this guide
bench_guide { part: "language", chip: "p2" | "p1" }   the rules of the chip's languages as the Bench's own assistant is told them
bench_guide { part: "tools", chip }                   the tools' long notes: EXPECT, UNTIL, edits, live_p2's actions, the board
kb_read "guides/propeller-bench.md"                   this app: every window and control, what the board has, what is not modelled
bench_state                                           where you are: page connected or not, the files, the last run, what is new
look                                                  what the person SEES: the page's map (windows, places, what is in front) and its faults; a window's words; the real pixels on their leave
press                                                 your HANDS on the page: a control by the name it shows (a button, a menu and its entry, a tick, a tab), a part of the circuit held or clicked, a drag, the wheel, a key
arrange                                               the WINDOWS: one moved, sized, brought forward, docked, floated or closed; tidy: all of them on the page, none over another
`;

// ── the pages that have dialled in ───────────────────────────────────────
const pages = new Set(); let wss = null, port = 0, clientName = '';
const servers = new Set();                     // (v239) the MCP sessions, told when the catalog changes (a page came or went)
const changed = () => { for (const s of servers) { try { if (s.sendToolListChanged) s.sendToolListChanged(); } catch (e) {} } };
// the folder follows the page (above); a page that is not a file, or whose folder is not on this disk, leaves it be
const same = (a, b) => { try { return path.resolve(a) === path.resolve(b); } catch (e) { return false; } };
const whence = () => { const p = page(), f = p && p.hello && p.hello.folder, now = B().folder; return f && same(now, f) ? 'the connected Bench page\'s own folder' : same(now, startDir) ? baseFolderFrom : 'the folder of the last file you named (a call with file: works from that file\'s folder)'; };
const follow = () => { const p = page(), f = p && p.hello && typeof p.hello.folder === 'string' ? p.hello.folder : '';
  try { if (f && fs.existsSync(f) && fs.statSync(f).isDirectory()) { B().setFolder(f); folderFrom = 'the connected Bench page\'s own folder'; } else { B().setFolder(startDir); folderFrom = baseFolderFrom; } } catch (e) {} };
const page = () => { let last = null; for (const p of pages) if (p.hello) last = p; return last; };
const originOk = o => !o || o === 'null' || /^file:/i.test(o) || /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(o);
function listen() {
  let WebSocketServer; try { ({ WebSocketServer } = require('ws')); } catch { return; }
  const tryPort = i => {
    if (i >= PORTS.length) { log('no port free for a Bench page (' + PORTS.join(', ') + '): the tools work without one'); return; }
    const s = new WebSocketServer({ host: '127.0.0.1', port: PORTS[i], maxPayload: 64 << 20, verifyClient: info => originOk(info.origin) && /^\/propeller-bench\b/.test(info.req.url || '') });
    s.on('error', e => { log('port ' + PORTS[i] + ': ' + (e && e.code || e)); try { s.close(); } catch {} tryPort(i + 1); });
    s.on('listening', () => { wss = s; port = PORTS[i]; s.removeAllListeners('error'); s.on('error', () => {}); log('listening for a Bench page on 127.0.0.1:' + port); });
    s.on('connection', (ws, req) => {
      // (v246) A SENDER, not a page: another copy of this helper started as  bench send FILE  that found this one already
      // linked to the page, and hands its program over so the send need not wait for the page to dial (it looks every 4 s).
      // Never a browser: a browser sets an Origin on every socket, and a sender has none.
      if (/^\/propeller-bench-send\b/.test(req.url || '')) {
        if (req.headers.origin) { try { ws.close(); } catch {} return; }
        try { ws.send(JSON.stringify({ hello: 'propeller-bench-relay', page: !!page() })); } catch {}
        ws.on('message', async d => { let m; try { m = JSON.parse(String(d)); } catch { return; } if (!m) return;
          const p = page(), back = o => { try { ws.send(JSON.stringify({ sent: true, version: p && p.hello.version, ...o })); } catch {} };
          if (m.quit) { back({ result: { stopped: true } }); setTimeout(() => process.exit(0), 50); return; }          // (bench unlink)
          if (m.watch) { watchers.add(ws); if (p) watchPage(p); back({ result: { watching: !!p } }); return; }              // (bench watch: the page's changes, as they come)
          if (m.send) { if (m.dir) lastDir = m.dir; const r = p ? await ask(p, { call: 'send', files: m.send.files, opts: m.send.opts }) : { error: 'no page' }; back({ error: r.error, result: r.result }); return; }
          if (m.page && READS.includes(m.page.call)) { const r = p ? await ask(p, m.page) : { error: 'no page' }; back({ error: r.error, result: r.result }); } });
        ws.on('close', () => watchers.delete(ws)); ws.on('error', () => watchers.delete(ws)); return;
      }
      const p = { ws, hello: null, wait: new Map(), n: 0 }; pages.add(p);
      ws.on('message', d => { let m; try { m = JSON.parse(String(d)); } catch { return; }
        if (m && m.hello === 'propeller-bench') { p.hello = m; try { ws.send(JSON.stringify({ hello: 'propeller-bench-helper', version: HELPER_VERSION, client: clientName || 'an AI program', files: servesFiles, build: buildCmd || undefined, buildDir: buildCmd ? buildDir() : undefined })); } catch {} if (watchers.size || watchOut) watchPage(p); log('a Bench page connected (' + (m.version || '?') + ')'); follow(); changed(); return; }
        if (m && m.event) { const line = JSON.stringify(m); if (watchOut) watchOut(m); for (const w of watchers) { try { w.send(line); } catch {} } return; }      // (a change in the page: to those watching)
        if (m && m.ask === 'build') { runBuild().then(r => { try { ws.send(JSON.stringify({ answer: m.n, build: r })); } catch {} }); return; }
        if (m && m.ask === 'file') { const b64 = servesFiles ? giveFile(m.name, m.forFile) : null; try { ws.send(JSON.stringify({ answer: m.n, b64 })); } catch {} if (b64) log('gave the page ' + m.name); return; }
        const w = m && p.wait.get(m.id); if (w) { p.wait.delete(m.id); clearTimeout(w.t); w.res(m); } });
      const gone = () => { const had = pages.delete(p); if (had) { follow(); changed(); } for (const w of p.wait.values()) { clearTimeout(w.t); w.res({ error: 'the Bench page went away' }); } p.wait.clear(); };
      ws.on('close', gone); ws.on('error', gone);
    });
  };
  tryPort(0);
}
function ask(p, msg, ms = 120000) {
  return new Promise(res => { const id = ++p.n; const t = setTimeout(() => { p.wait.delete(id); res({ error: 'the Bench page did not answer in ' + ms / 1000 + ' s' }); }, ms); p.wait.set(id, { res, t });
    try { p.ws.send(JSON.stringify({ id, ...msg })); } catch (e) { clearTimeout(t); p.wait.delete(id); res({ error: 'the Bench page went away' }); } });
}
// what another editor may ask of the page through a linked helper, and the page's changes for those watching
const READS = ['read', 'files', 'ping', 'where'];
let watchOut = null;
const watchPage = p => { if (p.watching) return; p.watching = true; ask(p, { call: 'watch' }).then(r => { if (r.error !== undefined) { p.watching = false; const e = { event: 'error', error: /does not know "watch"/.test(r.error) ? 'the Bench page is older than v257 and does not tell of its changes: use the newer Propeller_Bench.html' : r.error }; if (watchOut) watchOut(e); for (const w of watchers) { try { w.send(JSON.stringify(e)); } catch {} } } }); };
const fromPage = async (p, msg) => { const m = await ask(p, msg); return m.error !== undefined ? { error: m.error } : m.result; };
const log = (...a) => { process.stderr.write('[propeller-bench] ' + a.join(' ') + '\n'); if (process.env.BENCH_LOG) { try { fs.appendFileSync(process.env.BENCH_LOG, new Date().toISOString() + ' ' + process.pid + ' ' + argv.join(' ').slice(0, 60) + ' | ' + a.join(' ') + '\n'); } catch {} } };      // (BENCH_LOG=FILE: the same lines into a file - a link left running has no terminal)

// a program handed to a helper that is already linked to the page (above): -> its answer, or null where no port has one
function relay(files, opts, dir) { return relayMsg({ send: { files, opts }, dir }); }
// msg: { send } | { page: { call, ... } } | { quit } | { watch } -> the linked helper's answer ({ sent, error, result, version }), or null where
// none is linked to a page (any: also one with no page - for quit). onEvent: with { watch }, the socket stays open and each change is handed over
function relayMsg(msg, { any = false, onEvent = null } = {}) {
  let WebSocket; try { WebSocket = require('ws'); } catch { return Promise.resolve(null); }
  const one = port => new Promise(res => {
    let ws, done = false; const end = v => { if (done) return; done = true; clearTimeout(t); try { ws.close(); } catch {} res(v); };
    const t = setTimeout(() => end(null), 600);
    try { ws = new WebSocket('ws://127.0.0.1:' + port + '/propeller-bench-send'); } catch { return end(null); }
    let kept = false;
    ws.on('error', () => end(null)); ws.on('close', () => { if (kept && onEvent) onEvent({ event: 'end' }); end(null); });
    ws.on('message', d => { let m; try { m = JSON.parse(String(d)); } catch { return; }
      if (m.hello === 'propeller-bench-relay') { if (!m.page && !any) return end(null); clearTimeout(t); try { ws.send(JSON.stringify(msg)); } catch { end(null); } }
      else if (m.event) { if (onEvent) onEvent(m); }
      else if (m.sent) { if (msg.watch && onEvent) { kept = true; done = true; clearTimeout(t); res(m); } else end(m); } });
  });
  return Promise.all(PORTS.map(one)).then(L => L.find(Boolean) || null);
}

// ── the catalog as this door gives it ────────────────────────────────────
const EXTRA = [
  { name: 'bench_guide', description: 'READ THIS FIRST: how to work with Propeller Bench (the two ways of working, the house rules, where the knowledge is). part: "start" (default), "language" (the chip\'s language rules as the Bench\'s own assistant is told them) or "tools" (EXPECT, UNTIL, edits, live_p2\'s actions, the board); chip: "p2" (default) or "p1".',
    inputSchema: { type: 'object', properties: { part: { type: 'string', enum: ['start', 'language', 'tools'] }, chip: { type: 'string', enum: ['p1', 'p2'] } } } },
  { name: 'bench_open', description: 'NEEDS THE BENCH PAGE CONNECTED. Put a program in the person\'s editor as a file (a new tab, or the tab of that name) and, by default, make it the top file - the one that compiles and runs. Refused over a file with the person\'s unsaved edits unless replace is true (only if they said so). Use a NEW name unless they asked for their file to be changed.',
    inputSchema: { type: 'object', properties: { name: { type: 'string', description: 'file name ending in .spin2 (P2) or .spin (P1)' }, text: { type: 'string' }, path: { type: 'string', description: 'INSTEAD OF text: a file on this computer (a full path, or one under the working folder), read by the helper - nothing of it passes through you; name defaults to the file\'s own' }, top: { type: 'boolean' }, replace: { type: 'boolean' } }, required: [] } },
  { name: 'bench_edit', description: 'NEEDS THE BENCH PAGE CONNECTED. Change a file that is open in the person\'s editor by edits, instead of sending it whole again: each edit is { find, replace } (find must occur exactly once) or { from_line, to_line, replace }. With a v239 page the change goes in as propose_edits\' does: marked in the editor, with Keep and Undo for the person (an older page writes it at once, and refuses a file with unsaved edits unless replace is true).',
    inputSchema: { type: 'object', properties: { name: { type: 'string' }, edits: { type: 'array', items: { type: 'object' } }, replace: { type: 'boolean' } }, required: ['name', 'edits'] } },
];
// (v239) THE CONNECTED PAGE GIVES ITS OWN CATALOG (in its hello): a page newer than this helper brings its tools with it - a tool
// the helper does not know is listed and sent on to the page; a tool both know is described in the page's words (the
// helper's schema kept, with the page's arguments added). Seen 6 Dec 2026: every new tool needed a new helper installed.
const NEEDS = ' NEEDS THE BENCH PAGE CONNECTED (the person clicks AI Access on its top bar and ticks "This page").';
const pageTools = p => (p && p.hello && Array.isArray(p.hello.tools) ? p.hello.tools : []).filter(t => t && typeof t.name === 'string' && /^[a-z][a-z0-9_]{1,40}$/.test(t.name));
const catalog = () => {
  const local = B().tools(), pt = pageTools(page()), by = new Map(pt.map(t => [t.name, t]));
  const out = [...EXTRA, ...local.map(t => { const q = by.get(t.name), sch = q && q.inputSchema && q.inputSchema.properties ? { ...t.inputSchema, properties: { ...q.inputSchema.properties, ...(t.inputSchema.properties || {}) } } : t.inputSchema;
    return { name: t.name, description: (q && typeof q.description === 'string' ? q.description : t.description) + (t.needsPage ? NEEDS : ''), inputSchema: sch }; })];
  for (const t of pt) if (!out.some(o => o.name === t.name)) out.push({ name: t.name, description: String(t.description || t.name) + ' (A tool of the connected Bench page.)', inputSchema: t.inputSchema && typeof t.inputSchema === 'object' ? t.inputSchema : { type: 'object', properties: {} } });
  for (const t of out) if (t.name !== 'bench_guide') t.inputSchema = { ...(t.inputSchema || { type: 'object' }), properties: { ...((t.inputSchema || {}).properties || {}), codes: B().texts.CODES.prop } };      // (88)
  return out;
};

// where a call goes: the page when one is connected - but a call that names a file on the disk or a chip is the
// helper's, and the follow-ups go to wherever the last program ran
let lastRun = 'helper';
const FOLLOW = ['continue_run', 'check_run', 'inspect_run', 'decode', 'get_listing'];
const onDisk = a => a && (typeof a.file === 'string' && a.file && a.file !== '@last_test' && (/[\\/]/.test(a.file) || fs.existsSync(path.resolve(B().folder, a.file))) || a.chip === 'p1' || a.chip === 'p2');
async function guide(a = {}) {
  const b = B(), T = b.texts, chip = a.chip === 'p1' ? 'p1' : 'p2', p = page();
  if (a.part === 'language') return chip === 'p1' ? T.AI_SYSTEM_P1 : T.AI_SYSTEM;
  if (a.part === 'tools') return (T.AI_TOOL_NOTES + T.AI_TOOL_NOTES_MORE + (chip === 'p1' ? T.AI_TOOL_NOTES_P1 : (T.AI_TOOL_NOTES_P2 || ''))).trim();
  return GUIDE_START(b.version) + '\n## Now\n' + (p ? 'A Bench page IS connected (' + (p.hello.version || '') + (p.hello.chip ? ', the top file is a ' + (p.hello.chip === 'p1' ? 'P1' : 'P2') + ' program' : '') + '): calls without a file path go to it.' : 'No Bench page is connected: the tools work on files and texts here; ' + PAGE_ONLY.join(', ') + ', bench_open and bench_edit need the page.') +
    '\nThe working folder for relative paths: ' + b.folder + '\n\n## What is new\n' + (T.BENCH_NEWS || []).slice(0, 3).map(x => '- ' + x).join('\n') + '\n';
}
const NO_PAGE = name => ({ error: name + ' needs the person\'s Bench page: ask them to open Propeller Bench (Propeller_Bench.html) in a browser on this computer and click AI Access on its top bar and tick "This page", then call again. Without the page, work on files: test_program { file } and your own file tools.' });
async function call(name, a = {}) {
  a = a || {};
  if (a.codes === true) { const C = B().texts.CODES, { codes, ...rest } = C.into(a); return C.out(await call(name, rest)); }      // (88) characters by their code, in and out
  if (name === 'bench_guide') return guide(a);
  const p = page();
  if (name === 'bench_open') {
    let text = a.text;
    if (typeof a.path === 'string' && a.path) {        // (88) a file on this computer, read here: nothing of it passes through the AI
      const f = path.resolve(B().folder, a.path);
      try { const st = fs.statSync(f); if (!st.isFile()) return { error: 'not a file: ' + f }; if (st.size > 4 << 20) return { error: 'the file is over 4 MB: ' + f }; text = fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''); }
      catch (e) { return { error: 'the file could not be read: ' + f + ' (' + (e.code || e.message) + ')' }; }
      if (!a.name) a = { ...a, name: path.basename(f) };
    }
    if (typeof text !== 'string') return { error: 'bench_open needs text (the program) or path (a file on this computer)' };
    return p ? fromPage(p, { call: 'open', name: a.name, text, opts: { top: a.top !== false, replace: !!a.replace } }) : NO_PAGE(name);
  }
  if (name === 'bench_edit') return p ? fromPage(p, { call: 'edit', name: a.name, edits: a.edits, opts: { replace: !!a.replace } }) : NO_PAGE(name);
  if (!B().tools().some(t => t.name === name)) return p && pageTools(p).some(t => t.name === name) ? fromPage(p, { call: 'tool', name, args: a }) : { error: 'no tool "' + name + '"' + (p ? '' : ' (if it is a tool of the Bench page: no page is connected - AI Access > This page)') };
  if (PAGE_ONLY.includes(name)) return p ? fromPage(p, { call: 'tool', name, args: a }) : NO_PAGE(name);
  if (name === 'bench_state') {
    const h = B().state();
    if (!p) return h;
    const w = await fromPage(p, { call: 'where' });
    return { ...w, helper: { page: 'connected' + (pages.size > 1 ? ' (' + pages.size + ' pages: the one that connected last is used)' : ''), folder: B().folder, folderFrom: whence(), note: 'calls go to this page; a call with file: a path on the disk, or chip with a source text, runs in the helper without it', lastProgramRanIn: lastRun === 'page' ? 'the page' : 'the helper' } };
  }
  let where = p ? 'page' : 'helper';
  if (name === 'compile' || name === 'test_program') { if (onDisk(a)) where = 'helper'; lastRun = where; }
  else if (FOLLOW.includes(name)) where = lastRun === 'page' && p ? 'page' : lastRun === 'page' ? 'gone' : 'helper';
  else if (name === 'get_source' && onDisk(a)) where = 'helper';
  if (where === 'gone') return { error: 'the last program ran in the Bench page, which is no longer connected: run it again (test_program)' };
  if (where === 'page') { const { chip, ...rest } = a; return fromPage(p, { call: 'tool', name, args: name === 'kb_search' || name === 'kb_read' ? a : rest }); }
  return B().tool(name, a);
}
const asText = r => typeof r === 'string' ? r : JSON.stringify(r, (k, v) => ArrayBuffer.isView(v) ? Array.from(v) : v);

// ── door 1: MCP on stdin / stdout ────────────────────────────────────────
let busy = 0, ended = false;
function serve() {
  const { Server } = require('@modelcontextprotocol/server'), { serveStdio } = require('@modelcontextprotocol/server/stdio');
  listen();
  serveStdio(() => {
    const s = new Server({ name: 'propeller-bench', title: 'Propeller Bench', version: ((/\d+/.exec(B().version || '') || ['0'])[0]) + '.0.' + HELPER_VERSION },
      { capabilities: { tools: { listChanged: true } }, instructions: 'Propeller Bench: compile Spin2 / PASM2 (Propeller 2) and Spin / PASM (Propeller 1) programs and run them on clock-exact simulators, with the P2 and P1 Knowledge Bases to look things up in. Call bench_guide first.' });
    servers.add(s);
    s.setRequestHandler('tools/list', async () => ({ tools: catalog() }));
    s.setRequestHandler('tools/call', async req => {
      try { const c = s.getClientVersion && s.getClientVersion(); if (c && c.name && !clientName) clientName = c.title || c.name; } catch {}
      const name = req.params.name; busy++;
      let r; try { r = await call(name, req.params.arguments || {}); } finally { busy--; setTimeout(() => { if (ended && !busy) process.exit(0); }, 50); }
      // (86: look's picture) a result that carries image: { mime, base64 } goes to the AI as a picture, the rest of it as the words beside it
      if (r && typeof r === 'object' && r.image && r.image.base64) { const { image, ...rest } = r; return { content: [{ type: 'text', text: asText(rest) }, { type: 'image', data: image.base64, mimeType: image.mime || 'image/jpeg' }] }; }
      return { content: [{ type: 'text', text: asText(r) }], isError: !!(r && typeof r === 'object' && r.error !== undefined && Object.keys(r).length === 1) };
    });
    return s;
  }, { onerror: e => log(String(e && e.message || e)) });
  process.stdin.on('end', () => { ended = true; if (!busy) setTimeout(() => process.exit(0), 50); });      // (the AI program closed the pipe: finish what is running, then go)
}

// ── door 2: the command line ─────────────────────────────────────────────
const HELP = `Propeller Bench from the command line (the Bench's tools, no browser)
  bench compile FILE [--debug]                      compile a .spin2 (P2) or .spin (P1) file: errors, warnings, size
  bench run FILE [--clocks N] [--expect JSON] [--pins 8,9] [--debug]
                                                    compile and run on the simulator for N clocks (default 20,000,000);
                                                    --expect '[{"pin":8,"freq":500}]' is checked; --pins lists edges
  bench do JSON | bench do -                        several tool calls in one go, one after the other (so that
                                                    inspect_run sees test_program's run): '[{"tool":"test_program",
                                                    "args":{"file":"x.spin2"}},{"tool":"inspect_run","args":{...}}]'
                                                    ("-": the JSON is read from stdin)
  bench send FILE [--run] [--debug] [--replace] [--link] [--lib FOLDER]... [--from NAME] [--wait SECONDS]
                                                    FROM ANOTHER EDITOR: put the file (with the OBJ and FILE files it
                                                    uses, from its folder and the --lib folders) into the Bench page that is open in the
                                                    browser, compile it there and, with --run, start it on the virtual
                                                    chip. The page must have AI Access > This page ticked. --replace:
                                                    also over a tab with edits not saved in the Bench; --from: the
                                                    sender's name as the page shows it; --wait: how long to wait for
                                                    the page (10 s; it looks for a sender every 4 s)
                                                    --link: leave  bench link  running behind it (the next send, read
                                                    or watch is then immediate; bench unlink stops it)
  bench link [--lib FOLDER]...                      stay linked to the Bench page until stopped (Ctrl+C, bench unlink):
                                                    while this runs, or an AI program's helper is linked, a send is
                                                    immediate - AND THE PAGE ASKS IT FOR A FILE IT IS MISSING at a
                                                    compile (an OBJ added in the Bench): looked for in the folder of
                                                    the last program sent and the --lib folders
  bench link --dir FOLDER --build "COMMAND"         A BUILD COMMAND FOR THE BENCH: an add-on's window may ask for it
                                                    to be run (Bench.build(); the add-on states uses: ['build']) and
                                                    gets its exit code and what it printed. It is run by the system's
                                                    shell in FOLDER (or the folder of the last program sent). The
                                                    page gives no command of its own: only this one is ever run.
                                                    --build-timeout SECONDS (600) stops one that hangs.
  bench read [NAME] [--out FILE]                    BACK FROM THE BENCH: a tab's text as it is now in the page (no
                                                    NAME: the tab in front) - the text itself on stdout, or written to
                                                    FILE; --json: { name, text, top, shown, unsaved }
  bench files                                       the page's tabs: [{ name, top, shown, unsaved }]
  bench watch [--to FOLDER]                         the page's changes as they are made, until stopped: a line of JSON
                                                    for each, { event: "change", file, top, unsaved, text } a quarter
                                                    second after the last key ({ event: "show", file } when another
                                                    tab comes to the front); --to FOLDER writes each changed text
                                                    there under its name and leaves the text out of the line
  bench unlink                                      stop the  bench link  that is running
  --text (compile, run, send, files)                the result as plain lines (file:line: error: ...) and not JSON
  --lib FOLDER (any command; or BENCH_LIB)          a library folder: OBJ and FILE files not in the program's own
                                                    folder are looked for there (give it once for each folder)
  bench kb QUERY [--chip p1|p2]                     search a Knowledge Base;   bench kb read PATH [--chip p1|p2]
  bench guide [start|language|tools] [--chip p1|p2] how to work;   bench tools   the tool catalog as JSON
  bench serve [--dir FOLDER]                        the MCP server (what an AI program starts; the default with no command)
Results are JSON on stdout. Exit code 1 when a compile fails or an expectation is not met.`;
// (helper 19; Macca: "the output is a json text that needs to be parser to be human readable") --text: the result as plain lines
function plain(cmd, r) {
  if (!r || typeof r !== 'object') return String(r);
  const L = [], add = s => { if (s !== undefined && s !== null && s !== '') L.push(String(s)); };
  if (Array.isArray(r)) { if (cmd === 'files') { for (const f of r) L.push(f.name + (f.top ? '  top' : '') + (f.shown ? '  shown' : '') + (f.unsaved ? '  unsaved' : '')); return L.join('\n'); } return JSON.stringify(r, null, 1); }
  if (r.compile && typeof r.compile === 'object') r = { ...r.compile, ...r, ok: undefined };      // (a send: the compile's errors are a level down)
  if (r.error) add('error: ' + r.error);
  for (const e of r.errors || []) add(typeof e === 'string' ? e : (e.file || '') + ':' + (e.line || '') + ': error: ' + (e.message || JSON.stringify(e)));
  for (const w of r.warnings || []) add(typeof w === 'string' ? w : (w.file || '') + ':' + (w.line || '') + ': warning: ' + (w.message || JSON.stringify(w)));
  for (const m of r.missing || []) add('missing: ' + (typeof m === 'string' ? m : m.name || JSON.stringify(m)));
  for (const m of r.notFound || []) add('not found on the disk: ' + m);
  const ok = r.ok !== undefined ? r.ok : r.compiled;
  if (ok !== undefined) add(ok ? 'compiled' + (r.bytes ? ': ' + r.bytes + ' bytes' : '') + (r.chip ? ' (' + String(r.chip).toUpperCase() + ')' : '') : 'did not compile');
  if (r.opened) add('in the Bench: ' + (Array.isArray(r.opened) ? r.opened.join(', ') : r.opened));
  if (r.top && cmd === 'send') add('top file: ' + r.top);
  if (r.running !== undefined) add(r.running ? 'running on the virtual chip' : 'not running');
  if (r.clocks !== undefined) add('ran ' + r.clocks + ' clocks' + (r.seconds !== undefined ? ' (' + r.seconds + ' s of the chip\'s time)' : '') + (r.halted ? ', halted' : ''));
  if (r.expect) { for (const x of r.expect.results || []) add((x.ok ? 'ok   ' : 'FAIL ') + x.expected + ': ' + x.measured); add(r.expect.failed ? r.expect.failed + ' expectation' + (r.expect.failed > 1 ? 's' : '') + ' not met' : 'every expectation met'); }
  if (r.serial) add('serial: ' + (typeof r.serial === 'string' ? r.serial : JSON.stringify(r.serial)));
  if (r.note) add(r.note);
  return L.length ? L.join('\n') : JSON.stringify(r, null, 1);
}
async function cli(cmd, rest) {
  const flag = n => { const i = rest.indexOf('--' + n); if (i < 0) return false; rest.splice(i, 1); return true; };
  const val = n => { const i = rest.indexOf('--' + n); if (i < 0) return undefined; const v = rest[i + 1]; rest.splice(i, 2); return v; };
  const asText = flag('text');
  const out = r => process.stdout.write((typeof r === 'string' ? r : asText ? plain(cmd, r) : JSON.stringify(r, (k, v) => ArrayBuffer.isView(v) ? Array.from(v) : v, 1)) + '\n');
  // one thing asked of the page: through a helper already linked to it, or by waiting for the page to dial this one
  const older = (e, what) => new RegExp('does not know "' + what + '"').test(e || '') ? 'the Bench page is older than v257 and has no "' + what + '" for another editor: use the newer Propeller_Bench.html' : e;
  const NO_PAGE = s => 'no Propeller Bench page answered in ' + s + ' s: open Propeller_Bench.html in a browser on this computer, click AI Access on its top bar and tick "This page" (it stays ticked), then try again (bench link, left running, makes this immediate)';
  const ofPage = async msg => { const wait = Math.max(1, +(val('wait') || 10)); clientName = val('from') || 'another editor';
    const via = await relayMsg({ page: msg }); if (via) return via.error !== undefined && via.error !== null ? { error: older(via.error, msg.call) } : via.result;
    listen(); const t0 = Date.now(); while (!page() && Date.now() - t0 < wait * 1000) await new Promise(r => setTimeout(r, 100));
    const p = page(); if (!p) return { error: NO_PAGE(wait) };
    const m = await ask(p, msg); return m.error !== undefined ? { error: older(m.error, msg.call) } : m.result; };
  let bad = false;
  if (cmd === 'compile') { const debug = flag('debug') || undefined, r = await call('compile', { file: path.resolve(rest[0] || ''), debug }); out(r); bad = !r.ok; }
  else if (cmd === 'run') {
    const debug = flag('debug') || undefined, clocks = +(val('clocks') || 0) || undefined, ex = val('expect'), pins = val('pins');
    const r = await call('test_program', { file: path.resolve(rest[0] || ''), clocks, debug, expect: ex ? JSON.parse(ex) : undefined });
    if (pins && r.compiled) r.edges = await call('inspect_run', { what: 'pins', pins: pins.split(',').map(Number), max: 40 });
    out(r); bad = !r.compiled || !!r.error || !!(r.expect && r.expect.failed);
  } else if (cmd === 'send') {
    const run = flag('run'), debug = flag('debug') || undefined, replace = flag('replace'), stay = flag('link'), wait = Math.max(1, +(val('wait') || 10)); clientName = val('from') || 'another editor'; servesFiles = true;
    const leave = () => { if (!stay) return; try { const a = [__filename, 'link', '--from', clientName]; for (const d of libDirs) a.push('--lib', d); if (lastDir) a.push('--near', lastDir); if (buildCmd) a.push('--build', buildCmd, '--build-timeout', String(buildSecs)); if (givenDir) a.push('--dir', givenDir); require('child_process').spawn(process.execPath, a, { detached: true, stdio: 'ignore', windowsHide: true }).unref(); } catch (e) {} };
    const file = path.resolve(rest[0] || '');
    if (!rest[0] || !fs.existsSync(file)) { out({ error: 'no such file: ' + (rest[0] || '(none given)') }); bad = true; }
    else {
      const g = await B().gatherFile(file); lastDir = path.dirname(file);
      const files = Object.entries(g.sources).map(([name, b]) => ({ name, b64: Buffer.from(b).toString('base64') })), opts = { top: g.top, run, debug, replace };
      const older = (e, v) => /does not know "send"/.test(e) ? 'the Bench page (' + (v || '?') + ') is older than v246 and cannot take a program sent to it: use the newer Propeller_Bench.html' : e;
      const via = await relay(files, opts, lastDir);          // a helper already linked to the page (an AI program's, or  bench link): at once
      if (via) { const r = via.error !== undefined && via.error !== null ? { error: older(via.error, via.version) } : via.result; if (g.missing.length && !r.error) r.notFound = g.missing; out(r); bad = !!(r.error || !r.compiled); if (bench) bench.end(); process.exit(bad ? 1 : 0); }
      listen();
      const t0 = Date.now(); while (!page() && Date.now() - t0 < wait * 1000) await new Promise(r => setTimeout(r, 100));
      const p = page();
      if (!p) { out({ error: 'no Propeller Bench page answered in ' + wait + ' s: open Propeller_Bench.html in a browser on this computer, click AI Access on its top bar and tick "This page" (it stays ticked), then send again' }); bad = true; }
      else {
        const m = await ask(p, { call: 'send', files, opts });
        const r = m.error !== undefined ? { error: older(m.error, p.hello.version) } : m.result;
        if (g.missing.length && r && !r.error) r.notFound = g.missing;
        out(r); bad = !!(r.error || !r.compiled); leave();
      }
    }
  } else if (cmd === 'read') {
    const to = val('out'), json = flag('json'), r = await ofPage({ call: 'read', name: rest.find(x => !/^--/.test(x)) || undefined });
    if (!r || r.error) { out(r || { error: 'nothing came back' }); bad = true; }
    else if (to) { fs.writeFileSync(path.resolve(to), r.text); out({ name: r.name, written: path.resolve(to), bytes: Buffer.byteLength(r.text), top: r.top, unsaved: r.unsaved }); }
    else if (json) out(r); else process.stdout.write(r.text + (/\n$/.test(r.text) ? '' : '\n'));
  } else if (cmd === 'files') { const r = await ofPage({ call: 'files' }); out(r); bad = !Array.isArray(r);
  } else if (cmd === 'unlink') { const r = await relayMsg({ quit: true }, { any: true }); out(r ? { stopped: true } : { stopped: false, note: 'no bench link was running' });
  } else if (cmd === 'watch') {
    const to = val('to'), wait = Math.max(1, +(val('wait') || 10)); clientName = val('from') || 'another editor'; if (to) fs.mkdirSync(path.resolve(to), { recursive: true });
    const tell = m => { if (m.event === 'end') { out({ event: 'end', note: 'the linked helper went away' }); process.exit(0); }
      if (to && m.event === 'change' && typeof m.text === 'string') { const f = path.join(path.resolve(to), path.basename(String(m.file))); try { fs.writeFileSync(f, m.text); m = { ...m, text: undefined, written: f }; } catch (e) { m = { ...m, text: undefined, error: String(e.message || e) }; } }
      process.stdout.write(JSON.stringify(m) + '\n'); };
    const via = await relayMsg({ watch: true }, { any: true, onEvent: tell });
    if (!via) { servesFiles = true; watchOut = tell; listen(); const t0 = Date.now(); while (!page() && Date.now() - t0 < wait * 1000) await new Promise(r => setTimeout(r, 100)); if (!page()) log('no Bench page yet (AI Access > This page): its changes are told once it links'); }
    log('watching the Bench page (Ctrl+C ends it)'); await new Promise(() => {});
  } else if (cmd === 'do') {
    const text = rest[0] === '-' || !rest[0] ? fs.readFileSync(0, 'utf8') : rest[0], list = JSON.parse(text), res = [];
    for (const c of Array.isArray(list) ? list : [list]) { const r = await call(c.tool, c.args || {}); res.push({ tool: c.tool, result: r }); if (r && (r.error || r.compiled === false || r.ok === false || r.expect && r.expect.failed)) bad = true; }
    out(res);
  } else if (cmd === 'kb') { const chip = val('chip'); out(rest[0] === 'read' ? await call('kb_read', { path: rest[1], chip: chip || 'p2' }) : await call('kb_search', { query: rest.join(' '), chip: chip || 'p2' })); }
  else if (cmd === 'guide') { const chip = val('chip'); out(await guide({ part: rest[0], chip })); }
  else if (cmd === 'tools') out(catalog());
  else { out(HELP); bad = cmd !== 'help' && cmd !== '--help' && cmd !== '-h'; }
  if (bench) bench.end();
  process.exit(bad ? 1 : 0);
}

function main() {
  const cmd = argv[0];
  if (!cmd || cmd === 'serve') serve();
  else if (cmd === 'link') { clientName = opt('from') || 'another editor'; lastDir = opt('near') || ''; servesFiles = true; listen(); log('linked to the Bench page while this runs (Ctrl+C ends it)'); setInterval(() => {}, 1 << 30); }
  else cli(cmd, argv.slice(1)).catch(e => { process.stderr.write(String(e && e.stack || e) + '\n'); process.exit(1); });
}
module.exports = { call, catalog, guide, listen, PORTS, originOk, main, EXTRA, HELPER_VERSION };
if (require.main === module) main();
