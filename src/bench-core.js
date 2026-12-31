// ─────────────────────────────────────────────────────────────
//  THE BENCH'S TOOLS WITHOUT A PAGE (v235). The tool catalog (AI_TOOLS) and every tool that needs no window: reading
//  a file, compiling, the private simulated chip (test_program, continue_run, check_run, inspect_run, decode) and the
//  Knowledge Bases. ONE COPY, TWO USERS: the page's Assistant pane (class AssistantPanel extends BenchCore -
//  src/assistant.js) and the helper for an outside AI, which runs in Node with no browser (tools/bench-mcp).
//  A user of this class gives it: this.build (compileText, last, fileText), this.vp2.newWorker(chip), this.ed.text,
//  this._proj(), this._shownName(), this._chip(), and this.wreq = new Map(), this.wid = 0.
//  Moved here from src/assistant.js as they were; nothing in here may need a window that a page has and Node has not
//  (document and window are asked for with care: typeof, or an element that may be missing).
// ─────────────────────────────────────────────────────────────

const KB_RAW = 'https://raw.githubusercontent.com/ironsheep/P2-Knowledge-Base/main/';
// (v252-pre3) the crystal a compiled program was built for: PNut-TS's listing says XINFREQ (20 MHz when the source names none)
// (v253-pre15; Kaio, the forum, 16 Dec 2026: from v252 his programs stopped, "the system frequency is shown as zero") THE
// LISTING'S NUMBER IS WRITTEN IN THE READER'S LANGUAGE: PNut-TS formats it with toLocaleString(), so a German browser
// gives "XINFREQ:  20.000.000" (a French one spaces, a Swiss one apostrophes) and "20" was read: a 20 Hz crystal. All the
// digits up to the end of the line are taken, whatever separates them; less than 1 kHz is no crystal.
const xinfreqOf = r => { const m = r && r.listing && /XINFREQ:[ \t]*(\d[^\r\n]*)/.exec(r.listing), hz = m ? +m[1].replace(/\D/g, '') : 0; return hz >= 1000 && hz <= 1e9 ? hz : 0; };
if (typeof window !== 'undefined') window.xinfreqOf = xinfreqOf;

const AI_TOOLS = [
  { name: 'get_source', description: 'Read an open file with line numbers (default: the file shown in the editor), optionally a range of lines (1-based). Also lists the open files and which is the top file.',
    inputSchema: { type: 'object', properties: { file: { type: 'string', description: 'an open file name; omit for the one shown' }, from_line: { type: 'integer' }, to_line: { type: 'integer' } } } },
  { name: 'compile', description: 'Compile the editor text (or given text) and return errors/warnings and the binary size. Does not run it.',
    inputSchema: { type: 'object', properties: { source: { type: 'string', description: 'whole program text; omit for the editor text' }, debug: { type: 'boolean' } } } },
  { name: 'get_listing', description: 'Lines of the last compile listing (addresses and encodings) that contain a search string, or a range of lines.',
    inputSchema: { type: 'object', properties: { search: { type: 'string' }, from: { type: 'integer' }, count: { type: 'integer' } } } },
  { name: 'test_program', description: 'Compile code and run it on a private simulated chip - a P2, or for a .spin program the Virtual P1 - for a number of clocks (as fast as possible; this does not touch the editor or the visible Virtual P2). Returns compile errors, or a summary: clocks run, cogs (running, PC, source line), pins used (mode, edge counts) and the DEBUG output. The run is kept for inspect_run and continue_run.',
    inputSchema: { type: 'object', properties: {
      source: { type: 'string', description: 'a whole top-file text; omit to use the top file (with its objects from the tabs)' },
      run_file: { type: 'string', description: 'a Share run file (.benchrun) to replay exactly, in private: its name, or "@open" (see SHARED RUNS)' },
      xtal_hz: { type: 'number', description: 'P2: the crystal on XI in Hz (default: the program\'s _xtlfreq / _xinfreq, a binary\'s clock record, else 20 MHz)' },
      edits: { type: 'array', description: 'edits applied to copies of the open files first: see EDITS', items: { type: 'object', properties: { file: { type: 'string', description: 'open file (default: the one shown)' }, find: { type: 'string' }, from_line: { type: 'integer' }, to_line: { type: 'integer' }, replace: { type: 'string' } }, required: ['replace'] } },
      on_last_test: { type: 'boolean', description: 'the edits apply to the text of the last test_program run' },
      until: { type: 'array', description: 'stop when one of these happens: see UNTIL', items: { type: 'object' } },
      expect: { type: 'array', description: 'what should be true of the run, checked for you: see EXPECT', items: { type: 'object' } },
      clocks: { type: 'integer', description: 'clocks to run (default 20,000,000; up to 2,000,000,000)' },
      debug: { type: 'boolean', description: 'compile with DEBUG (default: the editor setting)' },
      analog: { type: 'array', description: 'volts or analog sources on undriven pins', items: { type: 'object', properties: { pin: { type: 'integer' }, volts: { type: 'number' }, source: { type: 'object', description: "{ kind, v, amp, f, ... }: see ANALOG SOURCE" } }, required: ['pin'] } },
      inputs: { type: 'array', description: 'logic levels on undriven pins', items: { type: 'object', properties: { pin: { type: 'integer' }, level: { type: 'integer' } }, required: ['pin', 'level'] } },
      wires: { type: 'array', description: 'pin pairs wired together, e.g. [[0,2]]', items: { type: 'array', items: { type: 'integer' } } },
      adc_spread: { type: 'string', enum: ['off', 'chip', 'random'], description: "each pin's ADC as on a real chip: see TEST_PROGRAM ADC_SPREAD" },
      parts: { type: 'array', description: "settings of the { breadboard } block's parts: pos 0..1 (pot), pressed (button), on (switch), light 0..1 (ldr)", items: { type: 'object', properties: { id: { type: 'string' }, pos: { type: 'number' }, pressed: { type: 'boolean' }, on: { type: 'boolean' }, light: { type: 'number' } }, required: ['id'] } },
      profile: { type: 'boolean', description: 'count the clocks spent on each source line' },
      baud: { type: 'integer', description: 'the terminal\'s baud: serial_in on a P2, P30 / P31 on a P1 (default 115200)' },
      serial_in: { type: 'string', description: 'text typed from the terminal (8N1 at baud: P63 on a P2, P31 on a P1)' },
      serial_in_at: { type: 'integer', description: 'when serial_in is typed (default clock 5,000,000 on a P2, 8,000,000 on a P1)' },
      boot: { type: 'string', enum: ['eeprom'], description: 'P1 only: see TEST_PROGRAM BOOT' },
      board: { type: 'object', description: "The chips fitted to the private P2 for this run, and how it boots (none unless given); on a P1 only boot. See TEST_PROGRAM BOARD in your instructions.", properties: { boot: { type: 'string', enum: ['flash', 'sd'] }, flash_data: { type: 'array', items: { type: 'object', properties: { addr: { type: 'integer' }, hex: { type: 'string' }, text: { type: 'string' } }, required: ['addr'] } }, psram: { type: 'integer' }, flash: { type: 'boolean' }, sd: { type: 'boolean' }, usb_keyboard: { type: 'integer' }, timing: { type: 'string', enum: ['real', 'ideal'] },
        files: { type: 'array', description: 'SD card files (/ makes folders)', items: { type: 'object', properties: { path: { type: 'string' }, text: { type: 'string' }, hex: { type: 'string', description: 'bytes as hex' } }, required: ['path'] } } } },
    } } },
  { name: 'continue_run', description: 'Run the last test_program run further, optionally changing analog voltages, input levels or breadboard part settings (parts, as in test_program) first.',
    inputSchema: { type: 'object', properties: { clocks: { type: 'integer' }, parts: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, pos: { type: 'number' }, pressed: { type: 'boolean' }, on: { type: 'boolean' }, light: { type: 'number' } }, required: ['id'] } }, analog: { type: 'array', items: { type: 'object', properties: { pin: { type: 'integer' }, volts: { type: 'number' }, source: { type: 'object', description: "an analog source instead of volts: { kind: 'dc'|'sine'|'square'|'triangle'|'saw'|'sweep'|'noise', v: centre volts, amp: ± volts, f: Hz, phase: degrees, duty: 0..1 (square), f0, f1, dur: seconds, log (sweep), rms: added white noise volts (one value per clock) }; time runs from when it is set" } } } }, inputs: { type: 'array', items: { type: 'object', properties: { pin: { type: 'integer' }, level: { type: 'integer' } } } }, serial_in: { type: 'string', description: 'text typed to the program from the terminal now (P63 on a P2, P31 on a P1)' }, usb_type: { type: 'string', description: 'text typed on the board\'s USB keyboard now' }, until: { type: 'array', description: 'see UNTIL', items: { type: 'object' } }, expect: { type: 'array', description: 'see EXPECT', items: { type: 'object' } } }, required: ['clocks'] } },
  { name: 'check_run', description: 'Check what should be true of the last test_program run, without running further: expect is a list as under EXPECT in your instructions (a pin\'s frequency, duty, pulse width, level or edge count; text the program sent; a UART\'s text; a value; DAC levels; a tone). Returns passed / failed and what was measured for each.',
    inputSchema: { type: 'object', properties: { expect: { type: 'array', items: { type: 'object' } } }, required: ['expect'] } },
  { name: 'inspect_run', description: "Read state from the last test_program run. what: 'regs' or 'lut' (cog, from, to: register addresses), 'hub' (addr, len bytes), 'pins' (pins: list, from/to clocks, max edges: [clock, level] edges), 'dac' (pins, from, to: DAC levels 0..255 over time), 'smart' (pin: WRPIN mode, X, Y, Z), 'serial' (DEBUG text, chars), 'sound' (pin: see SOUND), and with a board fitted 'flash' (addr, len), 'psram' (chip, addr, len), 'sd_file' (path; text or hex), 'usb_keyboard', 'hyper'. 'value' reads names as hovering them does (name or names; file if not the top file; line for a parameter or local: a line inside its method): a VAR, a DAT label (hub copy and each running cog's register), a register. 'addon' (name; at_s / from_s / to_s): its status and log (ADD-ON STATUS). A P1 run has 'regs' (cog RAM, special registers), 'hub', 'pins', 'serial' (on P30), 'sound', 'eeprom' (addr, len), 'value', 'addon'.",
    inputSchema: { type: 'object', properties: { what: { type: 'string', enum: ['regs', 'lut', 'hub', 'pins', 'dac', 'smart', 'serial', 'sound', 'flash', 'psram', 'sd_file', 'usb_keyboard', 'hyper', 'eeprom', 'value', 'addon'] }, at: { type: 'integer' }, at_s: { type: 'number' }, from_s: { type: 'number' }, to_s: { type: 'number' }, name: { type: 'string' }, names: { type: 'array', items: { type: 'string' } }, file: { type: 'string' }, line: { type: 'integer' }, path: { type: 'string' }, chip: { type: 'integer' }, cog: { type: 'integer' }, from: { type: 'integer' }, to: { type: 'integer' }, addr: { type: 'integer' }, len: { type: 'integer' }, pins: { type: 'array', items: { type: 'integer' } }, pin: { type: 'integer' }, max: { type: 'integer' }, chars: { type: 'integer' } }, required: ['what'] } },
  { name: 'test_board', description: 'Run SEVERAL chips wired together - any mix of P1 and P2, each a private simulated chip. board is text, a line each: "chip NAME p1|p2 FILE [id=N] [SYM=n]" (chips may share a file; each gets _CHIP_ID, _CHIP_<NAME>, its SYMs); "wire NAME A.P0 B.P31 ... [pullup|pulldown]" (joins two or more pins; a shared bus works); "high B.P4" / "low B.P4" (a pin tied, as an address strap); "delay 1us" (the wires\' delay; default 1us). files: { name: source } for programs not open. seconds: board time to run (default 0.05). continue: true runs the last board on. uart: [{ wire, baud }] reads a wire as 8N1, each run of bytes with the chip that sent it. Returns each chip\'s DEBUG / serial text, each wire (level, what each pin drives) and contention: pins driving opposite levels - who, from when to when. look: { chip, pins, from, to }: one chip\'s pin edges. No breadboard parts or add-ons on a board yet.',
    inputSchema: { type: 'object', properties: { board: { type: 'string' }, files: { type: 'object' }, seconds: { type: 'number' }, continue: { type: 'boolean' }, debug: { type: 'boolean' },
      uart: { type: 'array', items: { type: 'object', properties: { wire: { type: 'string' }, baud: { type: 'number' } }, required: ['wire'] } },
      look: { type: 'object', properties: { chip: { type: 'string' }, pins: { type: 'array', items: { type: 'integer' } }, from: { type: 'integer' }, to: { type: 'integer' } } } } } },
  { name: 'decode', description: "Decode a protocol from the last test_program run's pins: kind 'uart' (pin, baud, invert, bits), 'spi' (sck, mosi, miso, cs: -1 if unused, mode 0-3, lsbFirst) or 'i2c' (scl, sda). Optional from/to clocks. Returns the bytes with their clock times.",
    inputSchema: { type: 'object', properties: { kind: { type: 'string', enum: ['uart', 'spi', 'i2c'] }, pin: { type: 'integer' }, baud: { type: 'number' }, invert: { type: 'boolean' }, bits: { type: 'integer' },
      sck: { type: 'integer' }, mosi: { type: 'integer' }, miso: { type: 'integer' }, cs: { type: 'integer' }, mode: { type: 'integer' }, lsbFirst: { type: 'boolean' }, scl: { type: 'integer' }, sda: { type: 'integer' },
      from: { type: 'integer' }, to: { type: 'integer' } }, required: ['kind'] } },
  { name: 'show_file', description: "Bring an open file's tab to the front in the person's editor, without changing its text - and with top: true make it the TOP file (the one that compiles and runs; a .spin2 top file sets the app to the P2, a .spin to the P1). line: scroll to that line. Returns the file shown, the top file and the chip.",
    inputSchema: { type: 'object', properties: { file: { type: 'string', description: 'an open file name (bench_state lists them)' }, top: { type: 'boolean', description: 'make it the top file too' }, line: { type: 'integer' } }, required: ['file'] } },
  { name: 'propose_edits', description: "Change the person's file where they can see it: the edits go into their editor at once, the changed lines marked, and a bar above the code gives them Keep and Undo. Either 'edits' (each 'find' must occur exactly once in its file's current text), or a whole new text for a file: use_last_test: true (the exact text of your last test_program run) or whole_text. Returns once the change is in (bench_state's lastAiChange then says whether they kept or undid it).",
    inputSchema: { type: 'object', properties: { summary: { type: 'string' }, edits: { type: 'array', description: 'see EDITS', items: { type: 'object', properties: { file: { type: 'string', description: 'open file to edit (default: the one shown)' }, find: { type: 'string' }, from_line: { type: 'integer' }, to_line: { type: 'integer' }, replace: { type: 'string' } }, required: ['replace'] } },
      use_last_test: { type: 'boolean', description: 'replace the whole file with the program text of the last test_program run' }, whole_text: { type: 'string', description: 'replace the whole file with this text' },
      file: { type: 'string', description: 'with use_last_test / whole_text: the file to replace (default: the top file)' } }, required: ['summary'] } },
  { name: 'show_display', description: 'Render a self-contained HTML page (JS, SVG, canvas allowed; no network) in a sandboxed frame in the chat. Optional data: a list of inspect_run queries whose results are given to the page as window.P2DATA (same order).',
    inputSchema: { type: 'object', properties: { title: { type: 'string' }, html: { type: 'string' }, height: { type: 'integer', description: 'frame height in px (default 320)' }, data: { type: 'array', items: { type: 'object' } } }, required: ['title', 'html'] } },
  { name: 'kb_search', description: 'Search the knowledge base of the chip the program in the editor is for. For a .spin program the P1 Knowledge Base (every PASM instruction with encoding, flags and clocks; Spin commands and operators; registers; architecture; library objects with their real method signatures; driver techniques; worked problems; pitfalls; compiler errors - most of it run on a real P8X32A). Otherwise the P2 Knowledge Base (Parallax-verified docs: every PASM2 instruction with encoding, timing and flags; Spin2 language; architecture: cogs, hub, FIFO, streamer, smart pins, CORDIC, events, interrupts, clock; hardware boards; guides and app notes). Returns the best matching documents with a snippet each.',
    inputSchema: { type: 'object', properties: { query: { type: 'string' }, max: { type: 'integer', description: 'results (default 8)' }, chip: { type: 'string', enum: ['p1', 'p2'], description: "the other chip's knowledge base, only when the person asks about that chip (default: the editor program's)" } }, required: ['query'] } },
  { name: 'kb_read', description: 'Read a knowledge base document by the path kb_search gave (in parts: from = character offset); the same chip as kb_search.',
    inputSchema: { type: 'object', properties: { path: { type: 'string' }, from: { type: 'integer' }, chars: { type: 'integer', description: 'default 12000' }, chip: { type: 'string', enum: ['p1', 'p2'] } }, required: ['path'] } },
  { name: 'live_p2', description: "The person's VISIBLE simulator (their Virtual P2, or Virtual P1 for a .spin program), which you can operate for them and read back. action is one of: state, start, restart, run, pause, stop, debug_output, step, debugger, breakpoints, open, type, part, input, set_analog, scope_set, scope, breadboard, decoder, decoded, board, boot, load_flash, card_files, card_read, card_put, flash_read, eeprom_read, picture, sound, peek, profile_on, profile_off, profile. What each does and takes is under LIVE_P2 ACTIONS in your instructions. Returns the simulator's state or what was read. Nothing here touches a real board.",
    inputSchema: { type: 'object', properties: { action: { type: 'string', enum: ['state', 'start', 'restart', 'run', 'pause', 'stop', 'debug_output', 'step', 'debugger', 'breakpoints', 'values', 'open', 'type', 'part', 'input', 'set_analog', 'scope_set', 'scope', 'breadboard', 'decoder', 'decoded', 'board', 'usb_type', 'boot', 'load_flash', 'card_files', 'card_read', 'card_put', 'flash_read', 'eeprom_read', 'picture', 'sound', 'peek', 'profile_on', 'profile_off', 'profile', 'pin_map', 'write_watch', 'writes'] },
      kind: { type: 'string' }, clocks: { type: 'integer' }, lines: { type: 'array', items: { type: 'integer' } }, for_cogs: { type: 'array', items: { type: 'object', properties: { line: { type: 'integer' }, cogs: { type: 'array', items: { type: 'integer' } } } } }, rules: { type: 'array', items: { type: 'object', properties: { line: { type: 'integer' }, when: { type: 'string' }, every: { type: 'integer' } } } }, hide_cogs: { type: 'array', items: { type: 'integer' } }, show_cogs: { type: 'array', items: { type: 'integer' } }, flip: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, line: { type: 'integer' } } } }, window: { type: 'string' }, cols: { type: 'integer' }, text: { type: 'string' }, id: { type: 'string' }, pos: { type: 'number' }, pressed: { type: 'boolean' }, on: { type: 'boolean' }, light: { type: 'number' }, level: { type: 'integer' },
      channels: { type: 'array', items: {} }, time_div: { type: 'number' }, volts_div: { type: 'number' }, trigger: { type: 'object' }, mode: { type: 'string' },
      psram: { type: 'integer' }, flash: { type: 'boolean' }, sd: { type: 'boolean' }, sd_base: { type: 'integer' }, usb_keyboard: { type: 'integer' }, hyper: {}, boot: { type: 'string' }, path: { type: 'string' }, files: { type: 'array', items: { type: 'object' } },
      sck: { type: 'integer' }, mosi: { type: 'integer' }, miso: { type: 'integer' }, cs: { type: 'integer' }, scl: { type: 'integer' }, sda: { type: 'integer' }, baud: { type: 'number' },
      pin: { type: 'integer' }, volts: { type: 'number' }, source: { type: 'object', description: "an analog source instead of volts: { kind: 'dc'|'sine'|'square'|'triangle'|'saw'|'sweep'|'noise', v: centre volts, amp: ± volts, f: Hz, phase: degrees, duty: 0..1 (square), f0, f1, dur: seconds, log (sweep), rms: added white noise volts (one value per clock) }; time runs from when it is set" }, cog: { type: 'integer' }, addr: { type: 'integer' }, len: { type: 'integer' }, seconds: { type: 'number' } }, required: ['action'] } },
  { name: 'real_board', description: "The person's REAL Propeller on their serial port: a P1 (a .spin program) or a P2 (.spin2), for hardware no simulator has. P1: load into RAM and run, read what it prints, type to it, and work the debugger on the silicon: breakpoints, stepping, the call stack, values, pins, a capture. P2: load with DEBUG into RAM, read what its debug() lines print (only state, load, stop, text, type, wait; type answers its PC_KEY requests; the program leaves P62 / P63 alone). The person must allow it: the first call that touches the board asks them in the page. load with to: \"flash\" (a P2) or \"eeprom\" (a P1) writes the board's own memory, so the program runs at every reset (their leave covers it). action: one of the schema's list (memory and restart among them) - see REAL_BOARD ACTIONS in your instructions.",
    inputSchema: { type: 'object', properties: { action: { type: 'string', enum: ['state', 'load', 'stop', 'text', 'type', 'wait', 'breakpoints', 'values', 'continue', 'pause', 'step', 'where', 'value', 'set', 'watch', 'unwatch', 'hub', 'memory', 'restart', 'pins', 'pin_map', 'capture', 'end_debug'] }, to: { type: 'string', enum: ['ram', 'flash', 'eeprom'], description: 'load only: ram (the default), or the board\'s own memory - flash on a P2, eeprom on a P1 (either word does for either chip). Not with debug on a P1.' },
      values: { type: 'array', description: 'type on a P2: PC_KEY answers, a whole long each' },
      source: { type: 'string', description: 'load: a whole program text, put into the editor as the top file (omit: the top file as it is)' }, file: { type: 'string' }, debug: { type: 'boolean', description: 'load: with the debugger' }, pasm: { type: 'boolean', description: 'load: PASM cogs debugged too' }, paused: { type: 'boolean', description: 'load: stopped at the first statement' },
      breakpoints: { type: 'array', items: { type: 'object', properties: { file: { type: 'string' }, line: { type: 'integer' } } } }, watches: { type: 'array', items: { type: 'object', properties: { file: { type: 'string' }, line: { type: 'integer' } } } }, off: { type: 'boolean' }, lines: { type: 'array', items: { type: 'integer' } }, for_cogs: { type: 'array', items: { type: 'object', properties: { line: { type: 'integer' }, cogs: { type: 'array', items: { type: 'integer' } } } } }, rules: { type: 'array', items: { type: 'object', properties: { line: { type: 'integer' }, when: { type: 'string' }, every: { type: 'integer' } } } }, hide_cogs: { type: 'array', items: { type: 'integer' } }, show_cogs: { type: 'array', items: { type: 'integer' } }, flip: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, line: { type: 'integer' } } } }, line: { type: 'integer' },
      text: { type: 'string' }, from: { type: 'integer' }, new: { type: 'boolean' }, max: { type: 'integer' }, ms: { type: 'integer' }, stop: { type: 'boolean' }, next: { type: 'boolean' },
      cog: { type: 'integer', description: 'the cog an action is for. pause with a cog pauses THAT COG ALONE (a Spin cog at its next statement, a PASM cog at its watch) and leaves the others as they are; pause without one pauses them all' }, kind: { type: 'string', enum: ['into', 'over', 'out', 'solve', 'stepsolve'] }, count: { type: 'integer' }, depth: { type: 'integer' }, name: { type: 'string' }, names: { type: 'array', items: { type: 'string' } }, value: { description: 'set: a number, or text: "-5", "$1F", "%1010"' },
      addr: { type: 'integer' }, space: { type: 'string', enum: ['hub', 'cog'], description: 'memory: hub (the default) or a PASM cog\'s registers (stopped, or running and watched)' }, size: { type: 'integer', description: 'memory with value, hub: 1, 2 or 4 bytes (4)' }, len: { type: 'integer' }, us: { type: 'number' }, clocks: { type: 'integer' }, trigger: { type: 'string' }, pins: { type: 'array', items: { type: 'integer' } } }, required: ['action'] } },
  { name: 'look', description: "NEEDS THE BENCH PAGE CONNECTED. WHAT THE PERSON SEES. No arguments: the page's MAP (its parts; every open window with name, place and size, docked or floating, which is in front, how much another covers; where the keyboard is; a menu or field that is open) and its FAULTS, worked out from the browser's own answers (a field or menu open but UNDER something, a title bar out of reach, a sideways scroll, a control cut off, words cut short, a small press target). text: 'Memory' gives what a window or part says. picture: true gives THE REAL PIXELS (the page, or window: 'Memory') - only if the person ticked \"The AI may see this tab\" in AI Access, and at many times the map's cost: not as routine. See LOOK in your instructions.",
    inputSchema: { type: 'object', properties: { text: { type: 'string', description: "a window's name (or part of it) or a part of the page: its words. '' or 'page': the whole page's" }, max: { type: 'integer', description: 'text: at most this many characters (4000; up to 12000)' }, picture: { type: 'boolean', description: 'the real pixels (the person must have allowed it in AI Access)' }, window: { type: 'string', description: 'picture: of this window or part only' }, max_px: { type: 'integer', description: 'picture: its longer side at most (1400; 200..2000)' }, faults: { type: 'boolean', description: 'false: the map without the faults' } } } },
  { name: 'press', description: "NEEDS THE BENCH PAGE CONNECTED. WORK THE PAGE AS A PERSON DOES: press a control by the name it shows - a button, a menu's button and then its entry, a tick, a tab, any words on the page - with the events a mouse makes at its place, so the app answers as it does to a hand. in: a window or a part of the page when a name stands twice. how: double, right, hover (its hint), hold (ms: that long; none: until release: true). part: 'BTN1' is a part in the Breadboard window or the live drawing. at: { x, y } a place of the page; to / by: a drag; wheel: notches; type / choose / key for a field, a list, the keyboard. list: true names what can be pressed. The answer says what changed. Not yours: the person's leaves (AI Access), Reset, Comment's Send. See PRESS in your instructions.",
    inputSchema: { type: 'object', properties: { name: { type: 'string', description: 'the words the control shows (or its hover\'s first words, or #id)' }, in: { type: 'string', description: "where: a window's name, a part of the page (the top bar, the tabs, the bottom panel ...), 'menu', 'box'" }, nth: { type: 'integer', description: 'which, when several have the name (1: the first)' },
      how: { type: 'string', enum: ['click', 'double', 'right', 'hover', 'hold'] }, ms: { type: 'integer', description: 'hold: for this long (20..30000); none: until release' }, release: { type: 'boolean', description: 'let go what is held' },
      part: { type: 'string', description: 'a part by its name (BTN1, SW1, R3, POT1): in the Breadboard window, or the live drawing of the file shown' }, where: { type: 'string', enum: ['breadboard', 'drawing'] }, side: { type: 'string', enum: ['left', 'right'], description: 'part: which half of it (a drawn pot or generator steps down / up)' },
      at: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } }, description: 'a place of the page in CSS pixels (look gives them)' }, to: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } }, description: 'drag to this place' }, by: { type: 'object', properties: { dx: { type: 'number' }, dy: { type: 'number' } }, description: 'drag by so many pixels' },
      wheel: { type: 'number', description: 'turn the wheel there: notches (+ down, - up)' }, type: { type: 'string', description: 'text into the field named (or the one that has the keyboard)' }, enter: { type: 'boolean', description: 'type: then Enter' }, choose: { type: 'string', description: 'an entry of the list named' }, key: { type: 'string', description: "a key: 'Escape', 'Enter', 'F5', 'Ctrl+B', 'ArrowDown'" },
      shift: { type: 'boolean' }, ctrl: { type: 'boolean' }, alt: { type: 'boolean' }, list: { type: 'boolean', description: 'name what can be pressed (in: where)' }, settle: { type: 'integer', description: 'ms to wait before saying what changed (220)' } } } },
  { name: 'arrange', description: "NEEDS THE BENCH PAGE CONNECTED. THE WINDOWS, PLACED FOR THE PERSON. No arguments: every open window with its place, and the room there is. window: 'Scope' with x, y moves it by its title bar (as a drag: its place is kept as the person's own); w, h size a window that has a size of its own (the Scope, the Knowledge Base); front: true brings it forward; dock: true / false puts it in the column beside the code or floats it; close: true. tidy: true places every floating window on the page side by side, none over another while there is room. Use look first (what covers what), arrange, then look again. Leave a layout the person made alone unless they asked or something of theirs is hidden.",
    inputSchema: { type: 'object', properties: { window: { type: 'string', description: "the window's name, or part of it" }, x: { type: 'number' }, y: { type: 'number' }, w: { type: 'number' }, h: { type: 'number' }, front: { type: 'boolean' }, dock: { type: 'boolean' }, close: { type: 'boolean' }, tidy: { type: 'boolean', description: 'every floating window on the page, none over another while there is room' }, dock_width: { type: 'number', description: "the docked column's width in pixels (0: its own)" } } } },
  { name: 'bench_state', description: 'Where you are: the open files (which is the top file, which is shown, which have unsaved edits), the chip, the last private run, the visible simulator, the windows that are open, the app version and what is new in it. Cheap: call it first when you are not sure.',
    inputSchema: { type: 'object', properties: {} } },
  { name: 'part_check', description: "PARTS BY NUMBER for the breadboard (MOSFETs, transistors, diodes). With line - a part's line as it goes into a { breadboard } block after the word part: NAME KIND key=value ... (the figures of its data sheet) - the model worked out from those figures, each RDS(on) given beside what the model makes of it (fit), and notes on what was assumed; NOTHING IS CHANGED, so check a part before you put it in a program. With name: that part as the app or the top file's block has it. With neither: the parts known. See PARTS BY NUMBER in your instructions.",
    inputSchema: { type: 'object', properties: { line: { type: 'string', description: "e.g. AO3400A nmos vth=1.05 rds=0.018@10 rds=0.024@2.5 gfs=33@5.7 ciss=630p coss=75p crss=50p vsd=0.7@1 ' the sheet it is from" }, name: { type: 'string' } } } },
  { name: 'read_drawing', description: "CHECK A SCHEMATIC DRAWN IN A COMMENT with the diagram characters - yours or the person's - BY READING IT BACK AS A CIRCUIT: every part with where it is and the node on each of its ends, every node with all that is on it, WHAT DOES NOT JOIN (a wire one cell off, a piece that is no part, an end left open, a part with no value) with line and column, and the { breadboard } lines the drawing makes. A tool's result does not show you these characters, so CALL THIS AFTER EVERY SCHEMATIC YOU DRAW and mend what it lists. file (default: the file shown), from / to (lines) - or text: a drawing alone, not yet in a file. Nothing is changed. How a drawing is read: kb_read guides/diagram-characters.md, its part 'A schematic that is the circuit'.",
    inputSchema: { type: 'object', properties: { file: { type: 'string' }, from: { type: 'integer', description: 'first line (from 1)' }, to: { type: 'integer' }, name: { type: 'string', description: 'only the schematic of this name (its comment opens { schematic NAME - the one a { breadboard from NAME } block runs)' }, text: { type: 'string', description: 'a drawing by itself (every character counts, comment or not)' } } } },
  { name: 'addon', description: "ADD-ONS: parts and devices that are not built into the app, which YOU write on the person's request - a chip, a keypad, a display, a sensor - each a model the simulator runs on the chip's pins (Virtual P2 and P1 alike), with a window that you design. An add-on may ALSO or ONLY work with the EDITOR (a code generator, a table maker): its editor part reads the project's files and asks for a file to be made or changed, or the clipboard filled. FIRST call { action: 'guide' } and follow it: the whole recipe. Then: put (check its text and keep it), check, list, get, remove, read (the add-ons now), act (an action, as a click in its window), run (an editor command: what it would do; apply: true does it), window; asks / wait / answer (a window asking YOU). TO WRITE A PROGRAM FOR ONE: use (its own notes) first. test_program runs a program's { addon } blocks and gives each one's view and error.",
    inputSchema: { type: 'object', properties: { action: { type: 'string', enum: ['guide', 'put', 'check', 'list', 'use', 'get', 'remove', 'read', 'act', 'run', 'window', 'asks', 'wait', 'answer', 'results'] }, source: { type: 'string', description: "put / check: the add-on's whole text - one call of addon({ ... })" },
      name: { type: 'string', description: 'put: keep it under this name (default: its about.name); use / get / remove: the add-on; read / act / window: its name on the board (U1)' }, do: { type: 'string', description: "act: the action's name; run: the editor command's name" }, args: { type: 'object', description: "act / run: the arguments" },
      apply: { type: 'boolean', description: 'run: do in the person\'s editor what the command asks (a made file into a tab, a changed file as one edit). Without it the answer is what it would do' }, files: { type: 'object', description: 'run: files to give the command besides the open tabs - { "name.spin2": "text" }' }, file: { type: 'string', description: 'run: the file to take as the one in front (default: the tab in front)' }, id: { type: 'integer', description: 'answer: the question' }, text: { type: 'string', description: 'answer: your answer' }, seconds: { type: 'integer', description: 'wait: at most 50' },
      on: { type: 'string', enum: ['board', 'test'], description: "read / act: the person's visible simulator (board) or the last test_program run (test)" } }, required: ['action'] } },
  { name: 'note_problem', description: 'Leave a short note for the makers of this app when something in the app misled you, failed, or was missing (see WHERE YOU ARE, AND TROUBLE in your instructions). Not for problems in the person\'s program.',
    inputSchema: { type: 'object', properties: { text: { type: 'string', description: 'what you did, what you expected, what happened' }, kind: { type: 'string', enum: ['wrong', 'confusing', 'missing', 'slow', 'wish'] }, tool: { type: 'string', description: 'the tool or part of the app it is about' } }, required: ['text'] } },
];

// (v267-pre10) CHARACTERS BY THEIR CODE. Seen 30 Dec 2026: an AI in a chat program could not send the Parallax font's diagram characters
// (U+F000..) through a tool call - they were dropped on the way, so a schematic arrived as wires with no parts - and a result did not show
// them either. With codes: true in a call, every text IN may write any character as \u{F017}, and every character a model may not see in
// the RESULT (the private-use ones and the controls) comes back written that way. Nothing is touched without codes: true.
const CODES = {
  into(v) { return typeof v === 'string' ? v.replace(/\\u\{([0-9a-fA-F]{1,6})\}/g, (m, h) => { const n = parseInt(h, 16); return n <= 0x10FFFF && !(n >= 0xD800 && n <= 0xDFFF) ? String.fromCodePoint(n) : m; })
    : Array.isArray(v) ? v.map(CODES.into) : v && typeof v === 'object' && !ArrayBuffer.isView(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, CODES.into(x)])) : v; },
  out(v) { return typeof v === 'string' ? v.replace(/[\uE000-\uF8FF]/g, c => '\\u{' + c.codePointAt(0).toString(16).toUpperCase() + '}')
    : Array.isArray(v) ? v.map(CODES.out) : v && typeof v === 'object' && !ArrayBuffer.isView(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'image' ? x : CODES.out(x)])) : v; },
  prop: { type: 'boolean', description: 'true: any text you send may write a character by its code as \\u{F017} (the diagram characters of a schematic MUST be sent so if your program drops them), and the result writes those characters the same way so you can read them' },
};
class BenchCore {
  _numbered(text, a = 1, b) {
    const L = text.split('\n'); b = Math.min(L.length, b || L.length);
    let out = '', n = 0;
    for (let i = Math.max(1, a); i <= b; i++) { out += `${String(i).padStart(4)}| ${L[i - 1]}\n`; if (out.length > 90000) { out += `… (stopped at line ${i} of ${L.length})\n`; break; } n++; }
    return out;
  }
  _textOf(file) {
    const p = this._proj();
    if (!file || !p) return this.ed.text;
    const t = p.textOf(file); if (t == null) throw new Error(`${file} is not open (open files: ${p.docs.map(d => d.name).join(', ')})`);
    return t;
  }
  t_get_source(a) {
    if (a.file === '@last_test') {
      const L = this.lastTest; if (!L) return { error: 'no test_program run yet in this conversation' };
      return { file: '@last_test', compiled: L.ok, lines: L.text.split('\n').length, text: this._numbered(L.text, a.from_line || 1, a.to_line) };
    }
    let text; try { text = this._textOf(a.file); } catch (e) { return { error: e.message }; }
    const p = this._proj(), name = a.file ? p.byName(a.file).name : this._shownName();
    return { file: name, top: p && p.top ? p.top.name : name, open_files: p ? p.docs.map(d => d.name) : [name], lines: text.split('\n').length, text: this._numbered(text, a.from_line || 1, a.to_line) };
  }
  // edits grouped by file: Map(name -> text after the edits); throws if one doesn't match
  _editFiles(edits, onLast) {
    const out = new Map(), shown = this._shownName(), p = this._proj(), topName = p && p.top ? p.top.name : shown, groups = new Map();
    for (const e of edits || []) {
      const d = p ? p.byName(e.file || (onLast ? topName : shown)) : null, name = d ? d.name : (e.file || (onLast ? topName : shown));
      if (!groups.has(name)) groups.set(name, { d, list: [] }); groups.get(name).list.push(e);
    }
    for (const [name, g] of groups) {
      // (v224-pre6) on_last_test: the top file's edits are made to the text of the last test_program run
      const last = onLast && name.toLowerCase() === topName.toLowerCase();
      if (last && !this.lastTest) throw new Error('no test_program run yet: on_last_test needs one (send source the first time)');
      out.set(name, this._applyEdits(last ? this.lastTest.text : this._textOf(g.d ? g.d.name : null), g.list).replace(/^/, ''));
    }
    return out;
  }
  // (v224-pre6) an edit is { find, replace } or { from_line, to_line, replace }. The line edits are made first, from the
  // bottom up, so every line number is one of the text as it was; then the finds, in order
  _applyEdits(text, edits) {
    const byLine = (edits || []).filter(e => e.find == null && e.from_line != null), finds = (edits || []).filter(e => e.find != null);
    for (const e of edits || []) if (e.find == null && e.from_line == null) throw new Error('an edit needs find, or from_line (and to_line), with replace');
    if (byLine.length) {
      const L = text.split('\n'), eol = /\r$/.test(L[0] || '') ? '\r' : '';
      const S = byLine.map(e => ({ a: e.from_line | 0, b: e.to_line == null ? e.from_line | 0 : e.to_line | 0, r: String(e.replace ?? '') })).sort((x, y) => y.a - x.a);
      let lim = Infinity;
      for (const e of S) {
        if (e.a < 1 || e.a > L.length + 1 || e.b < e.a - 1 || e.b > L.length) throw new Error(`lines ${e.a}..${e.b} are not in the text (it has ${L.length} lines)`);
        if (e.b >= lim) throw new Error(`line edits overlap at line ${e.b}`);
        lim = e.a;
        const ins = e.r === '' && e.b >= e.a ? [] : e.r.replace(/\r?\n$/, '').split(/\r?\n/).map(x => x + eol);
        L.splice(e.a - 1, e.b - e.a + 1, ...ins);
      }
      text = L.join('\n');
    }
    for (const e of finds) {
      const i = text.indexOf(e.find);
      if (i < 0) throw new Error('edit not found: ' + JSON.stringify(e.find.slice(0, 80)));
      if (text.indexOf(e.find, i + 1) >= 0) throw new Error('edit is not unique: ' + JSON.stringify(e.find.slice(0, 80)));
      text = text.slice(0, i) + e.replace + text.slice(i + e.find.length);
    }
    return text;
  }
  // ── (v214) the lint (src/lint.js) ──
  // A compile that failed: is a declared name a word of the language? The word lists only SUGGEST it (NEXT, END or
  // FIELD are fine as DAT labels in some places), so each suspect is PROVED by compiling again with that name changed
  // everywhere: if the first error moves or goes, the name was the cause. At most 5 suspects, the top file only
  async _reservedHints(text, r, opts) {
    if (!window.spin2lint || text == null || !r.errors || !r.errors.length) return undefined;                 // (v218: a P1 program too, by the P1's words)
    const first = r.errors.find(x => x.severity !== 'warning') || r.errors[0], key = x => x ? x.line + ':' + x.text : 'ok', out = [];
    for (const c of window.spin2lint.reserved(text, this._chip()).slice(0, 5)) {
      const name = /^"([^"]+)"/.exec(c.text)[1], t2 = text.replace(new RegExp('\\b' + name + '\\b', 'gi'), name + '_renamed');
      let r2; try { r2 = await this.build.compileText(t2, opts); } catch (e) { continue; }
      const f2 = r2.ok ? null : r2.errors.find(x => x.severity !== 'warning') || r2.errors[0];
      if (r2.ok || key(f2) !== key(first)) out.push(c.text + (r2.ok ? ' (Proved: with it renamed the program compiles.)' : ' (Proved: with it renamed that error goes; the next is ' + f2.line + ': ' + f2.text + '.)'));
    }
    await this.build.compileText(text, opts).catch(() => {});      // (the listing and the build's last result are this text's again)
    return out.length ? out : undefined;
  }
  // columns out of line, on the lines this text has that `base` does not (what was just written or changed)
  _columns(text, base) {
    if (!window.spin2lint || text == null) return undefined;
    const old = base == null ? null : new Set(String(base).split(/\r?\n/)), L = String(text).split(/\r?\n/);
    const w = window.spin2lint.columns(text).filter(x => !old || !old.has(L[x.line - 1])).slice(0, 12).map(x => x.text);
    return w.length ? w : undefined;
  }
  _baseText() { try { const p = this._proj(); return p && p.top ? p.top.buf.text : this.ed.text; } catch (e) { return null; } }
  async t_compile(a) {
    const r = await this.build.compileText(a.source, { debug: a.debug });
    this.lastListing = r.listing || null;
    return { ok: r.ok, chip: r.chip, bytes: r.binary ? r.binary.length : 0, errors: r.errors.slice(0, 40).map(x => `${x.file}:${x.line}: ${x.severity}: ${x.text}`), missing: r.missing,
      hints: r.ok ? undefined : await this._reservedHints(a.source, r, { debug: a.debug }), columns: this._columns(a.source, this._baseText()) };
  }
  t_get_listing(a) {
    const L = (this.lastListing || (this.build.last && this.build.last.listing) || '').split(/\r?\n/);
    if (!L.length || L.length === 1 && !L[0]) return { error: 'no listing yet: compile first' };
    if (a.search) { const s = a.search.toLowerCase(), hits = []; L.forEach((l, i) => { if (l.toLowerCase().includes(s)) hits.push(`${i + 1}: ${l}`); }); return { matches: hits.slice(0, a.count || 80), total: hits.length }; }
    const from = Math.max(1, a.from || 1); return { lines: L.slice(from - 1, from - 1 + (a.count || 120)).join('\n'), total: L.length };
  }
  // the private simulators: one worker a chip; runChip: the chip of the last test_program run (continue_run,
  // inspect_run and decode go to that one)
  _w(chip = this.runChip || 'p2') {
    const k = chip === 'p1' ? 'worker1' : chip === 'board' ? 'workerB' : 'worker';
    if (this[k]) return this[k];
    this[k] = this.vp2.newWorker(chip);
    this[k].onmessage = e => { const m = e.data; if (m.type === 'ai' || m.type === 'peek') { const f = this.wreq.get(m.id); if (f) { this.wreq.delete(m.id); f(m.type === 'peek' ? m.snap || { error: 'no run yet' } : m.result); } } };
    return this[k];
  }
  _ask(msg, timeout = 60000, chip) {
    const id = ++this.wid, w = this._w(chip);
    return new Promise(res => { this.wreq.set(id, res); w.postMessage({ ...msg, id }); setTimeout(() => { if (this.wreq.delete(id)) res({ error: 'the simulator took too long' }); }, timeout); });
  }
  // (v242-pre10, stage 1) SEVERAL CHIPS ON A BOARD: each chip's program compiled under its own name, the board run in a thread
  // of its own (src/vboard-worker.js: one private run a chip, stepped together by src/vboard.js)
  async t_test_board(a) {
    if (typeof VBoard === 'undefined' || !this.build.compileAs) return { error: 'boards of several chips are not in this build' };
    const uart = Array.isArray(a.uart) ? a.uart.filter(u => u && u.wire).map(u => ({ wire: String(u.wire), baud: +u.baud || 115200 })) : [];
    const seconds = Math.max(0, Math.min(10, a.seconds == null ? 0.05 : +a.seconds || 0));
    let res;
    if (a.continue && a.board == null) res = await this._ask({ type: 'board-run', more: true, seconds, maxMs: 30000, uart }, 120000, 'board');
    else {
      const D = VBoard.parse(String(a.board || ''));
      if (D.errors.length) return { error: 'the board: ' + D.errors.map(e => 'line ' + e.line + ': ' + e.msg).join('; ') };
      const files = a.files && typeof a.files === 'object' ? a.files : {}, given = n => { const k = Object.keys(files).find(x => x.toLowerCase() === n.toLowerCase()); return k == null ? null : String(files[k]); };
      // (v245) each chip's program is compiled with that chip's symbols (_CHIP_ID=, _CHIP_<NAME>, the chip line's own);
      // chips whose program names none of theirs share one image (memo: by the file and the symbols it uses)
      const images = {}, memo = {};
      for (const c of D.chips) {
        const key = c.name.toLowerCase();
        let text = given(c.file);
        if (text == null) { try { text = this._textOf(c.file); } catch (e) { text = null; } if (text == null && this.build.fileText) text = this.build.fileText(c.file); }
        if (text == null) return { error: `chip ${c.name}: there is no file ${c.file} - give its source in files, or open it` };
        const r = await this.build.compileAs(c.file, text, { debug: a.debug, files, defines: c.defines, memo });
        if (!r.ok) return { compiled: false, chip: c.name, file: c.file, errors: r.errors.slice(0, 40).map(x => `${x.file}:${x.line}: ${x.severity}: ${x.text}`), missing: r.missing };
        images[key] = { kind: c.kind, image: r.binary, lineMap: r.lineMap, map: r.map || null, debug: !!r.debug };
      }
      res = await this._ask({ type: 'board-run', text: String(a.board), images, seconds, maxMs: 30000, uart }, 120000, 'board');
    }
    if (res && !res.error && a.look && a.look.chip) {
      const q = { what: 'pins', pins: (a.look.pins || []).slice(0, 16), from: a.look.from, to: a.look.to, max: 2000 };
      res.look = await this._ask({ type: 'board-query', chip: a.look.chip, q }, 60000, 'board');
    }
    return res;
  }
  async t_test_program(a) {
    if (a && a.run_file) return this._testRunFile(a);      // (v252: a Share run file, replayed in private)
    // (v239) the built-in motor and LED strings are gone: said, not passed over in silence
    if (a && a.board && (a.board.motor || a.board.leds)) return { error: 'board.' + (a.board.motor ? 'motor' : 'leds') + ' is no more: a motor or an LED string is an add-on now. Put a block in the source - { addon motor M1  IN_A=P0 IN_B=P1 IN_C=P2 SCL=P4 SDA=P5 } or { addon leds L1  DIN=P0 } with its shape as the block\'s lines (ring 12 / matrix 8x8 ...) - and the result\'s addons has its view. The addon tool lists the add-ons there are (list) and reads one (read); the person adds one with Tools > Add-ons… > Add from a file….' };
    let text = a.source, files = null;
    try {
      if (a.edits) {
        const changed = this._editFiles(a.edits, !!a.on_last_test), p = this._proj(), topName = p && p.top ? p.top.name : this._shownName();
        files = {}; for (const [n, t] of changed) if (n.toLowerCase() === topName.toLowerCase() && text == null) text = t; else files[n] = t;
      }
    } catch (e) { return { error: e.message }; }
    const r = await this.build.compileText(text, { debug: a.debug, files });
    this.lastListing = r.listing || null;
    { const p = this._proj(), full = text ?? (p && p.top ? p.top.buf.text : this.ed.text); this.lastTest = { text: full, ok: r.ok, at: Date.now() }; }
    if (!r.ok) return { compiled: false, errors: r.errors.slice(0, 40).map(x => `${x.file}:${x.line}: ${x.severity}: ${x.text}`), missing: r.missing, hints: await this._reservedHints(text, r, { debug: a.debug, files }), columns: this._columns(text, this._baseText()) };
    const lintCols = this._columns(text, this._baseText());
    const clocks = Math.max(1000, Math.min(2e9, a.clocks || 20e6));
    const enc = t => Array.from(new TextEncoder().encode(String(t)));
    if (r.chip === 'p1') {
      // the Virtual P1 (v194): the program as after a load to RAM, its breadboard block's parts, the terminal on P30 / P31
      this.runChip = 'p1';
      // (v250-pre4) analog on a P1: each entry is a signal generator on that pin's node through 50 ohms, added to the
      // breadboard's parts for this run (a P1 pin is a logic input; the Virtual P1 knows voltages through its solver)
      let srcLines = ''; for (const x of a.analog || []) { const pin = x.pin | 0; if (pin < 0 || pin > 31) continue; const sp = x.source && typeof x.source === 'object' ? x.source : { kind: 'dc', v: +(x.volts ?? x.source) }; if (!sp || sp.kind === 'wav') continue;
        const n = v => +(+v || 0).toPrecision(9); srcLines += `\ngen P${pin} GND ${sp.kind || 'dc'} ${n(sp.v)} ${n(sp.kind === 'dc' || !sp.kind ? 0 : sp.amp)} ${n(sp.f ?? 1000)} duty=${n(sp.duty ?? 0.5)} phase=${n(sp.phase)} rms=${n(sp.rms)} f0=${n(sp.f0 ?? 100)} f1=${n(sp.f1 ?? 10000)} dur=${n(sp.dur ?? 0.01)}${sp.log ? ' log' : ''} r=50`; }
      const block0 = typeof Breadboard !== 'undefined' ? Breadboard.blockOf(this.lastTest.text) : null, block = typeof Breadboard !== 'undefined' && (block0 || srcLines) ? (block0 || '') + srcLines : null, bb = block ? Breadboard.parse(block) : null;
      this.runInfo = { text, debug: false, chip: 'p1', full: this.lastTest.text, files, map: r.map || null };
      const AO1 = this._addonsFor(this.lastTest.text);          // (v239-pre14) the P1 has add-ons too: the program's { addon } blocks
      let U; try { U = this._until(a.until); } catch (e) { return { compiled: true, error: e.message }; }
      const res = await this._aiRun('p1', U, a, clocks, { type: 'ai-run', image: r.binary, map: r.map || null, maxMs: 20000, baud: a.baud || 115200,
        boot: a.boot === 'eeprom' || (a.board && a.board.boot === 'eeprom') ? 'eeprom' : undefined, circuit: bb && bb.parts && bb.parts.length ? bb.parts : null, inputs: (a.inputs || []).map(x => [x.pin, x.level]), parts: (a.parts || []).map(({ id, ...pr }) => [id, pr]),
        serialIn: a.serial_in ? enc(a.serial_in) : null, serialAt: a.serial_in_at, addons: AO1.addons, profile: !!a.profile });
      const X1 = a.expect && !res.error ? await this._expect(a.expect) : undefined;
      const ignored = ['wires', 'adc_spread'].filter(k => a[k] !== undefined && a[k] !== false && !(Array.isArray(a[k]) && !a[k].length));
      return { compiled: true, ...ranShort(res, clocks), until: res.until, expect: X1, compiler: r.compiler, bytes: r.binary.length, columns: lintCols, warnings: r.errors.filter(x => x.severity === 'warning').slice(0, 10).map(x => `${x.line}: ${x.text}`), ...res,
        breadboardErrors: bb && bb.errors && bb.errors.length ? bb.errors : undefined, addonsBlockErrors: AO1.errors.length ? AO1.errors : undefined,
        note: [res.finished === false ? 'stopped early (time budget): call continue_run for more' : '', ignored.length ? 'not on a P1, ignored: ' + ignored.join(', ') : ''].filter(Boolean).join('; ') || undefined };
    }
    this.runChip = 'p2';
    const B = a.board && typeof a.board === 'object' ? a.board : null, hexBytes = h => (String(h).match(/[0-9a-f]{2}/gi) || []).map(x => parseInt(x, 16));
    const board = B ? { psram: B.psram | 0, flash: !!B.flash || !!(B.flash_data && B.flash_data.length), sd: !!B.sd || !!(B.files && B.files.length), sdBase: Number.isInteger(B.sd_base) && B.sd_base >= 0 && B.sd_base <= 52 ? B.sd_base : null, timing: B.timing, files: (B.files || []).slice(0, 64).map(f => ({ path: String(f.path), bytes: f.hex != null ? hexBytes(f.hex) : enc(f.text || '') })),
      flashData: (B.flash_data || []).slice(0, 32).map(f => ({ addr: f.addr | 0, bytes: f.hex != null ? hexBytes(f.hex) : enc(f.text || '') })), boot: B.boot === 'flash' || B.boot === 'sd' ? B.boot : undefined,
      usbKbd: Number.isInteger(B.usb_keyboard) && B.usb_keyboard >= 0 && B.usb_keyboard <= 57 ? B.usb_keyboard & ~1 : null, usbType: B.usb_type ? String(B.usb_type) : '', hyper: B.hyper && typeof B.hyper === 'object' ? (Array.isArray(B.hyper) ? { chips: B.hyper } : B.hyper) : [0, 16, 32, 48].includes(B.hyper) ? B.hyper : null } : null;
    // (v203) the boot path: 'flash' needs the compiler's flash loader (Load flash's image); 'sd' puts the program on the card as _BOOT_P2.BIX
    let loaderImage = null;
    if (board && board.boot === 'flash') { if (!r.flashLoader || !window.spin2flashImage) return { compiled: true, error: 'this compiler build has no flash loader: board.boot flash cannot be run' };
      const ps = typeof programSettings === 'function' ? programSettings(this.lastTest.text) : {}; loaderImage = window.spin2flashImage(r.binary, r.flashLoader, { debug: !!r.debug, debugPinTx: ps.debugPinTx ?? 62 }); }
    if (board && board.boot === 'sd') { board.files = board.files.filter(f => !/^_BOOT_P2\.BI[XY]$/i.test(f.path)); board.files.push({ path: '_BOOT_P2.BIX', bytes: Array.from(r.binary) }); }
    this.runInfo = { text, debug: r.debug, chip: 'p2', full: this.lastTest.text, files, lineMap: r.lineMap };
    const AO = this._addonsFor(this.lastTest.text);            // (v239-pre5) the program's { addon } blocks, each add-on's text from the person's add-ons
    let U; try { U = this._until(a.until); } catch (e) { return { compiled: true, error: e.message }; }
    const res = await this._aiRun('p2', U, a, clocks, { type: 'ai-run', xtal: a.xtal_hz || 0, xtalHint: xinfreqOf(r), image: r.binary, loaderImage, lineMap: r.lineMap, debug: !!r.debug, maxMs: 20000, board, serialIn: a.serial_in ? enc(a.serial_in) : null, serialAt: a.serial_in_at, baud: a.baud || 115200,
      analog: (a.analog || []).map(x => [x.pin, x.source || x.volts]), inputs: (a.inputs || []).map(x => [x.pin, x.level]), wires: a.wires || [], profile: !!a.profile,
      circuit: typeof Breadboard !== 'undefined' ? Breadboard.blockOf(this.lastTest.text) : null, parts: (a.parts || []).map(({ id, ...pr }) => [id, pr]), addons: AO.addons,
      adcSpread: (s => s === 'chip' || s === 'random' ? s : null)(a.adc_spread || (typeof document !== 'undefined' && document.getElementById('vp2-spread') ? document.getElementById('vp2-spread').value : 'off')), adcSeed: 1 });
    const X2 = a.expect && !res.error ? await this._expect(a.expect) : undefined;
    return { compiled: true, ...ranShort(res, clocks), until: res.until, expect: X2, bytes: r.binary.length, debug: r.debug, columns: lintCols, warnings: r.errors.filter(x => x.severity === 'warning').slice(0, 10).map(x => `${x.line}: ${x.text}`), ...res,
      addonsBlockErrors: AO.errors.length ? AO.errors : undefined,
      note: res.finished === false ? 'stopped early (time budget): call continue_run for more' : undefined };
  }
  async t_continue_run(a) {
    let U; try { U = this._until(a.until); const e = await this._untilNames(U); if (e) return { error: e }; } catch (e) { return { error: e.message }; }
    const res = await this._continue(a, U); if (!res || res.error) return res;
    const X = a.expect ? await this._expect(a.expect) : undefined;
    return { ...(res.finished === false ? ranShort(res, 0) : {}), until: res.until, expect: X, ...res };
  }
  async t_check_run(a) { if (!this.runInfo) return { error: 'no run yet: test_program first' }; if (!Array.isArray(a.expect) || !a.expect.length) return { error: 'give expect: a list (see EXPECT in your instructions)' }; return { expect: await this._expect(a.expect) }; }
  _continue(a, U) { return this._ask({ type: 'ai-more', usbType: a.usb_type ? String(a.usb_type) : undefined, until: U && U.length ? U : undefined, serialIn: a.serial_in ? Array.from(new TextEncoder().encode(String(a.serial_in))) : null, baud: a.baud, clocks: Math.max(1000, Math.min(2e9, a.clocks || 20e6)), maxMs: 20000,
    analog: (a.analog || []).map(x => [x.pin, x.source || x.volts]), inputs: (a.inputs || []).map(x => [x.pin, x.level]), parts: (a.parts || []).map(({ id, ...pr }) => [id, pr]) }); }
  t_inspect_run(a) { return a.what === 'value' ? this._value(a) : a.what === 'sound' ? this._sound(a) : this._ask({ type: 'ai-query', q: a }); }
  // (v203) a name's value in the private run, as hovering it in the editor shows it in the person's: a VAR, a DAT label
  // (its hub copy and the register of each cog running that code), a cog register, and - with a line inside its
  // method - a parameter, a local or the result. The same code that makes the hover text, on a snapshot of the run
  async _value(a) {
    const I = this.runInfo; if (!I || !I.full) return { error: 'no run yet: test_program first' };
    const names = (Array.isArray(a.names) ? a.names : [a.name]).filter(Boolean).map(String).slice(0, 24);
    if (!names.length) return { error: 'give name (or names): a VAR, a DAT label, a register, or with line a local' };
    const snap = await this._ask({ type: 'peek' }, 20000); if (!snap || snap.error || !snap.hub) return { error: (snap && snap.error) || 'the run could not be read' };
    const p = this._proj(), top = p && p.top ? p.top.name : this._shownName(), file = a.file || top, same = (x, y) => String(x).toLowerCase() === String(y).toLowerCase();
    const source = n => same(n, top) || same(String(n).split(/[\\/]/).pop(), top) ? I.full : (I.files && Object.keys(I.files).find(k => same(k, n)) ? I.files[Object.keys(I.files).find(k => same(k, n))] : this.build.fileText(n));
    const out = {};
    for (const n of names) {
      let r = null;
      try {
        if (I.chip === 'p1') r = P1DebugView.hover(snap, I.map, file, a.line || 1, n, source, -1, '');
        else { snap.sel = -1; r = DebugView.liveLookup(snap, { source, lineMap: I.lineMap }, file, a.line || 1, undefined, n, undefined, undefined); }
      } catch (e) { r = { title: n, detail: ['could not be read: ' + (e.message || e)] }; }
      const hubAt = r ? (/\bhub (?:at )?(\$[0-9A-Fa-f_]+)/.exec([r.note || '', ...(r.detail || [])].filter(Boolean).join(' · ')) || [])[1] : null;      /* (v224; findings 9) where it is in hub, said the same way for a P2 and a P1 - for 'peek' and 'hub' */
      out[n] = r ? { is: r.title, hub: hubAt || undefined, detail: r.detail && r.detail.length ? r.detail : undefined, note: r.note || undefined } : { error: 'no such name in ' + file + (a.line ? '' : ' (a parameter or local needs line: a line inside its method)') };
    }
    return { file, values: out };
  }

  // ── (v224-pre6) RUN UNTIL: the conditions as the workers take them ──
  _until(list) {
    if (list == null) return [];
    if (!Array.isArray(list)) throw new Error('until is a list of conditions (see UNTIL in your instructions)');
    const cmp = (c, u) => { if (c.changes) u.op = 'change'; else if (c.equals != null) { u.op = 'eq'; u.value = +c.equals; } else if (c.not != null) { u.op = 'ne'; u.value = +c.not; } else if (c.min != null) { u.op = 'ge'; u.value = +c.min; } else if (c.max != null) { u.op = 'le'; u.value = +c.max; } else throw new Error('a hub / value condition needs equals, not, min, max or changes: true'); return u; };
    return list.slice(0, 12).map(c => {
      if (c == null || typeof c !== 'object') throw new Error('each until condition is an object (see UNTIL)');
      if (c.pin != null) { const e = { rising: 'rise', rise: 'rise', falling: 'fall', fall: 'fall', any: 'any', either: 'any' }[String(c.edge || '').toLowerCase()];
        if (!e && c.level !== 0 && c.level !== 1) throw new Error("a pin condition needs edge 'rising' | 'falling' | 'any', or level 0 | 1"); return { kind: 'pin', pin: c.pin | 0, want: e || c.level }; }
      if (c.serial != null) { if (!String(c.serial)) throw new Error('serial: the text to wait for'); return { kind: 'serial', text: String(c.serial) }; }
      if (c.value != null) return cmp(c, { kind: 'value', name: String(c.value), file: c.file });
      if (c.line != null) return { kind: 'line', line: c.line | 0, file: c.file || null };
      if (c.hub != null) return cmp(c, { kind: 'hub', addr: c.hub | 0, size: [1, 2, 4].includes(c.size) ? c.size : 4 });
            throw new Error('an until condition is one of { pin, edge | level }, { serial }, { line, file }, { hub, ... }, { value, ... }: ' + JSON.stringify(c).slice(0, 80));
    });
  }
  // a { value: name } condition becomes the hub condition of where that name is; an error text if one is not found
  async _untilNames(U) {
    for (const u of U) { if (u.kind !== 'value') continue;
      const r = await this._value({ name: u.name, file: u.file }), v = r.values && r.values[u.name];
      if (!v || v.error || !v.hub) return 'until: "' + u.name + '" is not a name with a place in hub (a VAR or a DAT label): ' + ((v && v.error) || (r && r.error) || 'use { hub: address } instead');
      u.kind = 'hub'; u.addr = parseInt(String(v.hub).replace(/[$_]/g, ''), 16); u.size = /\bbyte\b/i.test(v.is) ? 1 : /\bword\b/i.test(v.is) ? 2 : 4; }
    return null;
  }
  // a private run with its until: a name must be found first, which needs the program loaded - so such a run is
  // loaded with no clocks run, the names are found, and the clocks then run (the typed text at its clock as before)
  // (v252) SHARE RUN, for an AI: someone's .benchrun replayed on the private chip exactly as the page replays it - its
  // own image, settings and memories, its inputs at their clocks - to the clock it was saved at. Its files are compiled
  // here for source lines when they make the same image. _readRun(name) is the host's (the page, the helper)
  _readRun() { throw new Error('run files are not available here'); }
  async _testRunFile(a) {
    let R; try { R = await this._readRun(String(a.run_file)); } catch (e) { return { error: e.message || String(e) }; }
    if (!R) return { error: a.run_file === '@open' ? 'no run is open in the Bench: the person opens a .benchrun by dropping it on the page' : 'no such run file: ' + a.run_file };
    const chip = R.chip === 'p1' ? 'p1' : 'p2', srcs = (R.files || []).filter(f => f.text != null), top = srcs.find(f => f.name.toLowerCase() === String(R.top || '').toLowerCase()) || srcs[0];
    let lineMap = null, map = null, files = null, same = false;
    if (top) {
      files = {}; for (const f of srcs) if (f !== top) files[f.name] = f.text;
      try { const r = await this.build.compileText(top.text, { debug: !!(R.start && R.start.debugBuild), files });
        same = !!(r.ok && r.binary && R.start.image && r.binary.length === R.start.image.length && r.binary.every((b, i) => b === R.start.image[i]));
        if (same) { lineMap = r.lineMap || null; map = r.map || null; } } catch (e) { same = false; }
    }
    this.runChip = chip;
    this.runInfo = { text: top ? top.text : '', debug: !!(R.start && R.start.debugBuild), chip, full: top ? top.text : '', files, lineMap, map };
    this.lastTest = { text: top ? top.text : '', ok: true, at: Date.now() };
    const res = await this._ask({ type: 'ai-run', replay: R, lineMap, map, maxMs: 60000, clocks: R.at.clock }, 120000, chip);
    if (!res || res.error) return res || { error: 'the replay did not answer' };
    const ev = R.events || [], keys = ev.filter(([, e]) => e && (e.type === 'lineIn' || e.type === 'serialIn')).length;
    return { replayed: true, file: { by: R.by || undefined, what: R.what || undefined, bench: R.bench, saved: R.saved, chip, top: R.top, inputs: ev.length, typing: R.typed === false ? 'left out' : keys + ' Terminal input(s)' },
      sourceLines: top ? (same ? 'yes: its files compile to the same image here' : 'no: its files compile to a different image here (another compiler version?) - its own image ran') : 'no: it was a binary',
      ...ranShort(res, R.at.clock), ...(({ replayed: _r, ...rest }) => rest)(res), finished: res.finished, reached: res.replayed && res.replayed.reached, savedAt: R.at,
      note: res.finished === false ? 'stopped before the saved point (time budget): continue_run goes on - but its inputs after this point are not applied' : 'paused where it was saved: inspect_run, decode, continue_run as on any run' };
  }
  async _aiRun(chip, U, a, clocks, msg) {
    const until = U.length ? U : undefined;
    if (!U.some(u => u.kind === 'value')) return this._ask({ ...msg, clocks, until }, 60000, chip);
    const r0 = await this._ask({ ...msg, clocks: 0, serialIn: null }, 60000, chip); if (!r0 || r0.error) return r0;
    // (a VAR's place is known once a cog runs its object's code: the run goes on 100,000 clocks at a time until the names
    // are found - a few ms of the chip's time, counted in the clocks asked for)
    let e = await this._untilNames(U), spent = 0;
    while (e && spent < Math.min(clocks, 6_000_000)) { const r = await this._ask({ type: 'ai-more', maxMs: 20000, clocks: 100000 }, 60000, chip); if (!r || r.error) return r; spent += 100000; e = await this._untilNames(U); }
    if (e) return { ...r0, error: e };
    clocks = Math.max(0, clocks - spent);
    const sin = msg.serialIn, more = m => this._ask({ type: 'ai-more', maxMs: 20000, until, ...m }, 60000, chip);
    if (!sin || !sin.length) return more({ clocks });
    const at = Math.max(0, Math.min(clocks, (msg.serialAt ?? (chip === 'p1' ? 8_000_000 : 5_000_000)) - spent));
    const r1 = at ? await more({ clocks: at }) : r0; if (r1.error || (r1.until && r1.until.met)) return r1;
    return more({ clocks: clocks - at, serialIn: sin, baud: msg.baud });
  }

  // ── (v224-pre6) EXPECT: what should be true of the run, checked here - the answer is a pass or a fail with the number
  // measured, in place of lists of edges read (and misread) by the model. The same checks will serve a tutor's tasks.
  async _edges(pin, from, to) {
    const r = await this._ask({ type: 'ai-query', q: { what: 'pins', pins: [pin], from, to, max: 200000 } });
    if (!r || r.error) throw new Error((r && r.error) || 'the run could not be read');
    const e = r.edges['P' + pin], list = Array.isArray(e) ? e : (e && e.first) || [];
    const notes = []; if (!Array.isArray(e) && e) notes.push('only the first 200,000 changes were looked at'); if (r.notKept && r.notKept['P' + pin]) notes.push('a smart pin toggled too fast to keep every edge in part of this');
    if (r.historyFrom) notes.push('pin changes before clock ' + r.historyFrom + ' are no longer kept');
    return { list, cps: r.clocksPerSecond, from: r.from, to: r.to, notes };
  }
  _pulses(list) {
    const rises = [], falls = [], highs = [], lows = []; let prev, tRise = null, tFall = null, edges = 0;
    for (const [t, v] of list) { if (prev !== undefined && v !== prev) { if (v !== 'z' && prev !== 'z') edges++;
        if (v === 1 && prev === 0) { rises.push(t); if (tFall !== null) lows.push(t - tFall); tRise = t; } else if (v === 0 && prev === 1) { falls.push(t); if (tRise !== null) highs.push(t - tRise); tFall = t; } else { tRise = tFall = null; } }
      prev = v; }
    const med = a => { if (!a.length) return NaN; const b = a.slice().sort((x, y) => x - y); return b.length & 1 ? b[b.length >> 1] : (b[b.length / 2 - 1] + b[b.length / 2]) / 2; };
    const periods = []; for (let i = 1; i < rises.length; i++) periods.push(rises[i] - rises[i - 1]);
    let hi = 0; if (rises.length > 1) { const a = rises[0], b = rises[rises.length - 1]; let p, tp; for (const [t, v] of list) { if (tp !== undefined && p === 1) hi += Math.max(0, Math.min(t, b) - Math.max(tp, a)); p = v; tp = t; } }
    return { rises, falls, edges, last: prev === undefined ? 'z' : prev, period: med(periods), pMin: Math.min(...periods), pMax: Math.max(...periods), cycles: periods.length, high: med(highs), low: med(lows),
      duty: rises.length > 1 ? hi / (rises[rises.length - 1] - rises[0]) : NaN };
  }
  async _expect(list) {
    const N = x => Number(x).toLocaleString('en-US', { maximumSignificantDigits: 6 });
    const hz = f => f >= 1e6 ? N(f / 1e6) + ' MHz' : f >= 1e3 ? N(f / 1e3) + ' kHz' : N(f) + ' Hz';
    const sec = t => t >= 1 ? N(t) + ' s' : t >= 1e-3 ? N(t * 1e3) + ' ms' : t >= 1e-6 ? N(t * 1e6) + ' us' : N(t * 1e9) + ' ns';
    const within = (v, c) => (c.equals == null || v === +c.equals) && (c.min == null || v >= +c.min) && (c.max == null || v <= +c.max);
    const range = c => c.equals != null ? '= ' + c.equals : [c.min != null ? '>= ' + c.min : '', c.max != null ? '<= ' + c.max : ''].filter(Boolean).join(' and ') || '(no equals / min / max given)';
    const one = async c => {
      if (c == null || typeof c !== 'object') return { ok: false, problem: 'each expectation is an object (see EXPECT)' };
      if (c.sound != null) {
        const r = await this._sound({ pin: c.sound, from: c.from, to: c.to }); if (r.error) return { ok: false, expected: 'a tone on P' + c.sound, problem: r.error };
        const tol = c.tol ?? 0.02, f = r.loudestHz;
        if (c.freq == null) return { ok: !r.silent, expected: 'sound on P' + c.sound, measured: r.silent ? 'silence' : 'loudness ' + r.loudness + ', loudest tone ' + (f ? hz(f) : 'none') };
        return { ok: !r.silent && !!f && Math.abs(f - c.freq) <= tol * c.freq, expected: 'P' + c.sound + ' sounds at ' + hz(+c.freq) + ' +/-' + N(tol * 100) + '%', measured: r.silent ? 'silence' : (f ? hz(f) : 'no clear tone') + ' (loudness ' + r.loudness + (r.tones && r.tones.length > 1 ? '; also ' + r.tones.slice(1, 4).map(t => hz(t.hz)).join(', ') : '') + ')' };
      }
      // (v242-pre8) AN ADD-ON'S STATUS: { addon: "U1", status: "phase", is: "ready" } as it is at the run's end, or at a time (at: a clock, at_s:
      // seconds); min / max for a number; { ..., reaches: "ready", by_s: 0.005 } - it had that value at some time up to then; { addon, notes: 0 } -
      // it logged no more notes than that (what it ignored or refused); { addon, note: "text" } - it logged a note with that text in it.
      if (c.addon != null) {
        const nm = String(c.addon), ask = q => this._ask({ type: 'ai-query', q: { what: 'addon', name: nm, ...q } }), show = v => typeof v === 'string' ? '"' + v + '"' : String(v);
        const same = (a, b) => a === b || (a !== null && b !== null && a !== undefined && b !== undefined && (typeof a === 'number' || typeof b === 'number' ? Number(a) === Number(b) && String(a).trim() !== '' && String(b).trim() !== '' : String(a) === String(b)));
        if (c.notes != null || c.note != null) {
          const r = await ask({ from: c.from, to: c.to, from_s: c.from_s, to_s: c.to_s, max: 6000 }); if (!r || r.error) return { ok: false, expected: nm + '\'s notes', problem: (r && r.error) || 'the run could not be read' };
          const notes = r.history.filter(h => h.note !== undefined), some = L => L.slice(0, 3).map(n => 'at ' + sec(n.t) + ': ' + n.note).join('; ') + (L.length > 3 ? '; and ' + (L.length - 3) + ' more' : '');
          if (c.note != null) { const hit = notes.find(n => n.note.toLowerCase().includes(String(c.note).toLowerCase())); return { ok: !!hit, expected: nm + ' notes "' + c.note + '"', measured: hit ? 'at ' + sec(hit.t) + ': ' + hit.note : notes.length ? 'not among its ' + notes.length + ' note' + (notes.length === 1 ? '' : 's') + ' (' + some(notes) + ')' : 'it made no notes' }; }
          const max = +c.notes; return { ok: notes.length <= max, expected: nm + ' makes ' + (max ? 'at most ' + max + ' note' + (max === 1 ? '' : 's') : 'no notes'), measured: notes.length ? notes.length + ' note' + (notes.length === 1 ? '' : 's') + ' - ' + some(notes) : 'none', value: notes.length };
        }
        if (c.status == null) return { ok: false, problem: 'an add-on expectation gives status (one of its variables) with is, min / max or reaches - or notes (how many at most) or note (text one contains)' };
        const v = String(c.status), want = c.is !== undefined ? c.is : c.equals;
        if (c.reaches !== undefined) {
          const r = await ask({ to: c.by, to_s: c.by_s, at_s: 0, max: 6000 }); if (!r || r.error) return { ok: false, expected: nm + '\'s ' + v, problem: (r && r.error) || 'the run could not be read' };
          if (!r.status || !(v in r.status)) return { ok: false, expected: nm + '\'s ' + v + ' reaches ' + show(c.reaches), problem: r.noStatus || nm + ' has no status called ' + v + ' (it has: ' + Object.keys(r.status || {}).join(', ') + ')' };
          const ex = nm + '\'s ' + v + ' reaches ' + show(c.reaches) + (c.by_s != null ? ' by ' + sec(+c.by_s) : c.by != null ? ' by clock ' + c.by : ''), hit = r.history.find(h => h.name === v && same(h.to, c.reaches));
          if (same(r.status[v], c.reaches)) return { ok: true, expected: ex, measured: 'it is ' + show(r.status[v]) + ' from the start' };
          const seen = [r.status[v], ...r.history.filter(h => h.name === v).map(h => h.to)];
          return { ok: !!hit, expected: ex, measured: hit ? 'at ' + sec(hit.t) : 'never: it was ' + seen.slice(0, 8).map(show).join(' -> ') + (seen.length > 8 ? ' ... (' + seen.length + ' values)' : ''), note: r.notKept ? 'its ' + r.notKept + ' oldest changes are no longer kept' : undefined };
        }
        const r = await ask({ at: c.at, at_s: c.at_s, max: 1 }); if (!r || r.error) return { ok: false, expected: nm + '\'s ' + v, problem: (r && r.error) || 'the run could not be read' };
        if (!r.status || !(v in r.status)) return { ok: false, expected: nm + '\'s ' + v, problem: r.noStatus || nm + ' has no status called ' + v + ' (it has: ' + Object.keys(r.status || {}).join(', ') + ')' };
        const val = r.status[v], when = c.at_s != null ? ' at ' + sec(+c.at_s) : c.at != null ? ' at clock ' + c.at : ' at the end';
        if (want !== undefined) return { ok: same(val, want), expected: nm + '\'s ' + v + ' is ' + show(want) + when, measured: show(val), value: val };
        if (c.min == null && c.max == null) return { ok: true, expected: nm + '\'s ' + v + when + ' (nothing asked of it: give is, min / max or reaches)', measured: show(val), value: val };
        return { ok: typeof val === 'number' && within(val, c), expected: nm + '\'s ' + v + ' ' + range(c) + when, measured: show(val), value: val };
      }
      if (c.pin != null && c.uart == null) {
        const pin = c.pin | 0, E = await this._edges(pin, c.from, c.to), P = this._pulses(E.list), note = E.notes.length ? E.notes.join('; ') : undefined, cyc = () => ` over ${N(P.cycles)} cycle${P.cycles === 1 ? '' : 's'}` + ((P.pMax - P.pMin) / P.period > 0.02 ? `, NOT steady: periods from ${sec(P.pMin / E.cps)} to ${sec(P.pMax / E.cps)}` : '');
        const none = () => P.edges ? `no complete cycle (${P.edges} edge${P.edges === 1 ? '' : 's'})` : 'no edges: the pin ' + (P.last === 'z' ? 'was not driven' : 'stayed at ' + P.last);
        if (c.freq != null) { const tol = c.tol ?? 0.02, f = E.cps / P.period, ex = `P${pin} toggles at ${hz(+c.freq)} +/-${N(tol * 100)}%`; if (!(P.cycles >= 1)) return { ok: false, expected: ex, measured: none(), note }; return { ok: Math.abs(f - c.freq) <= tol * c.freq, expected: ex, measured: hz(f) + cyc(), value: +f.toPrecision(7), note }; }
        if (c.period_s != null) { const tol = c.tol ?? 0.02, t = P.period / E.cps, ex = `P${pin} has a period of ${sec(+c.period_s)} +/-${N(tol * 100)}%`; if (!(P.cycles >= 1)) return { ok: false, expected: ex, measured: none(), note }; return { ok: Math.abs(t - c.period_s) <= tol * c.period_s, expected: ex, measured: sec(t) + cyc(), value: +t.toPrecision(7), note }; }
        if (c.duty != null) { const tol = c.tol ?? 0.02, ex = `P${pin} is high ${N(c.duty * 100)}% of the time +/-${N(tol * 100)} points`; if (!(P.cycles >= 1)) return { ok: false, expected: ex, measured: none(), note }; return { ok: Math.abs(P.duty - c.duty) <= tol, expected: ex, measured: N(P.duty * 100) + '% high' + cyc(), value: +P.duty.toPrecision(5), note }; }
        for (const k of ['high_s', 'low_s']) if (c[k] != null) { const tol = c.tol ?? 0.02, w = (k === 'high_s' ? P.high : P.low) / E.cps, ex = `P${pin}'s ${k === 'high_s' ? 'high' : 'low'} pulses last ${sec(+c[k])} +/-${N(tol * 100)}%`; if (!(w >= 0)) return { ok: false, expected: ex, measured: none(), note }; return { ok: Math.abs(w - c[k]) <= tol * c[k], expected: ex, measured: sec(w) + ' (the middle one of those seen)', value: +w.toPrecision(7), note }; }
        if (c.edges != null) { const q = typeof c.edges === 'object' ? c.edges : { equals: c.edges }; return { ok: within(P.edges, q), expected: `P${pin} changes ${range(q)} times`, measured: N(P.edges) + ' changes', value: P.edges, note }; }
        if (c.level != null) { const want = c.level === 'z' ? 'z' : +c.level; return { ok: P.last === want, expected: `P${pin} ends ${want === 'z' ? 'not driven' : 'at ' + want}`, measured: P.last === 'z' ? 'not driven' : 'at ' + P.last, note }; }
        return { ok: false, problem: 'a pin expectation needs freq, period_s, duty, high_s, low_s, edges or level' };
      }
      if (c.serial != null || c.serial_matches != null) {
        const r = await this._ask({ type: 'ai-query', q: { what: 'serial', chars: 200000 } }), text = String(r.debug ?? r.p30 ?? '');
        let ok, ex; if (c.serial != null) { ok = text.includes(String(c.serial)); ex = 'the program sent ' + JSON.stringify(String(c.serial)); } else { let re; try { re = new RegExp(c.serial_matches); } catch (e) { return { ok: false, problem: 'not a regular expression: ' + e.message }; } ok = re.test(text); ex = 'what the program sent matches /' + c.serial_matches + '/'; }
        return { ok, expected: ex, measured: text ? (ok ? 'it did' : 'it sent ' + JSON.stringify(text.slice(-160)) + (text.length > 160 ? ' (the last 160 characters)' : '')) : 'it sent nothing' };
      }
      if (c.uart != null) {
        const u = typeof c.uart === 'object' ? c.uart : { pin: c.uart }, r = await this.t_decode({ kind: 'uart', pin: u.pin, baud: u.baud || 115200, invert: u.invert, bits: u.bits, from: c.from, to: c.to }); if (r.error) return { ok: false, problem: r.error };
        const text = r.decoded.map(x => x.value >= 32 && x.value < 127 || x.value === 10 ? String.fromCharCode(x.value) : x.value === 13 ? '' : '<$' + (x.value | 0).toString(16) + '>').join(''), bad = r.decoded.filter(x => x.error).length;
        return { ok: text.includes(String(c.text ?? '')) && (c.text != null || text.length > 0), expected: `P${u.pin} sends ${c.text != null ? JSON.stringify(String(c.text)) : 'bytes'} as serial at ${N(u.baud || 115200)} baud`, measured: text ? JSON.stringify(text.slice(0, 200)) + (bad ? ` (${bad} byte${bad === 1 ? '' : 's'} with a bad stop bit: wrong baud?)` : '') : 'no bytes decoded' };
      }
      if (c.value != null) {
        const r = await this._value({ name: String(c.value), file: c.file, line: c.line }), v = r.values && r.values[c.value]; if (!v || v.error) return { ok: false, expected: c.value + ' ' + range(c), problem: (v && v.error) || r.error };
        const m = /=\s*(-?[\d_]+)\b/.exec(v.is) || /=\s*(-?[\d_]+)\b/.exec((v.detail || []).join(' ')), n = m ? +m[1].replace(/_/g, '') : NaN;
        return Number.isFinite(n) ? { ok: within(n, c), expected: c.value + ' ' + range(c), measured: String(n), value: n } : { ok: false, expected: c.value + ' ' + range(c), measured: v.is, problem: 'no number could be read from that' };
      }
      if (c.hub != null) {
        const a = c.hub | 0, size = [1, 2, 4].includes(c.size) ? c.size : 4, r = await this._ask({ type: 'ai-query', q: { what: 'hub', addr: a & ~3, len: 8 } }); if (r.error) return { ok: false, problem: r.error };
        const L = r.longs.map(x => parseInt(x.slice(1), 16)), sh = (a & 3) * 8, raw = sh ? ((L[0] >>> sh) | (L[1] << (32 - sh))) >>> 0 : L[0] >>> 0, n = size === 1 ? raw & 0xFF : size === 2 ? raw & 0xFFFF : raw;
        return { ok: within(n, c), expected: 'hub $' + a.toString(16).toUpperCase() + ' (' + ['', 'byte', 'word', '', 'long'][size] + ') ' + range(c), measured: n + ' ($' + n.toString(16).toUpperCase() + ')', value: n };
      }
      if (c.dac != null) {
        if (this.runChip === 'p1') return { ok: false, problem: 'a P1 has no DACs: use sound, or pin duty' };
        const r = await this._ask({ type: 'ai-query', q: { what: 'dac', pins: [c.dac | 0], from: c.from, to: c.to, max: 100000 } }); if (r.error) return { ok: false, problem: r.error };
        const e = r.levels['P' + (c.dac | 0)], S = (Array.isArray(e) ? e : (e && e.samples) || []).map(x => x[1]).filter(x => x != null); if (!S.length) return { ok: false, expected: `P${c.dac} DAC levels ${range(c)}`, measured: 'no DAC output on that pin' };
        const lo = Math.min(...S), hi = Math.max(...S);
        return { ok: (c.min == null || lo >= +c.min) && (c.max == null || hi <= +c.max) && (c.equals == null || (lo === +c.equals && hi === +c.equals)), expected: `P${c.dac} DAC levels ${range(c)}`, measured: `levels from ${lo} to ${hi} (${N(S.length)} changes)` };
      }
      return { ok: false, problem: 'not an expectation this app knows: ' + JSON.stringify(c).slice(0, 100) + ' (see EXPECT in your instructions)' };
    };
    const results = [];
    for (const c of (Array.isArray(list) ? list : [list]).slice(0, 24)) { let r; try { r = await one(c); } catch (e) { r = { ok: false, problem: e.message || String(e) }; } results.push(r); }
    const passed = results.filter(r => r.ok).length;
    return { passed, failed: results.length - passed, results };
  }

  // ── (v224-pre6) SOUND AS NUMBERS: a pin as a loudspeaker would give it. A P2 DAC pin's levels, or any pin's PWM /
  // duty / bit-stream, averaged into samples (a box filter, as Listen plays it); then how loud, and the loudest tones
  // - over the whole stretch and slice by slice, so a tune or an effect can be followed without ears.
  async _sound(a) {
    const pin = (a.pin ?? (Array.isArray(a.pins) ? a.pins[0] : undefined)); if (pin == null) return { error: 'give pin: the pin the sound is on' };
    const E0 = await this._ask({ type: 'ai-query', q: { what: 'pins', pins: [pin | 0], from: 0, max: 1 } }); if (!E0 || E0.error) return E0 || { error: 'no run yet' };
    const cps = E0.clocksPerSecond, now = E0.to, to = Math.min(now, a.to ?? now), from = Math.max(0, a.from ?? to - 2 * cps); if (to - from < cps / 500) return { error: 'less than 2 ms of run to listen to' };
    let ev = null, source = '';
    if (this.runChip !== 'p1') { const r = await this._ask({ type: 'ai-query', q: { what: 'dac', pins: [pin | 0], from: 0, to, max: 2000000 } }), e = r && r.levels && r.levels['P' + (pin | 0)], L = Array.isArray(e) ? e : (e && e.samples) || [];
      if (L.length > 1) { ev = L.filter(x => x[1] != null).map(x => [x[0], x[1] / 255]); source = 'the DAC levels of P' + pin; } }
    if (!ev) { const E = await this._edges(pin | 0, 0, to); if (E.list.length < 3) return { pin, silent: true, loudness: 0, note: 'nothing changes on P' + pin + ' in the run: no DAC output and no edges' };
      let lv = 0; ev = E.list.map(([t, v]) => [t, lv = v === 'z' ? lv : v]); source = 'the edges of P' + pin + ', averaged (PWM, duty or a bit-stream as a filter and a speaker would give it)'; }
    const dur = (to - from) / cps, rate = dur > 4 ? 8000 : 16000, n = Math.min(65536, Math.floor(dur * rate)), buf = new Float32Array(n), spc = cps / rate;
    let k = 0, lv = 0; while (k < ev.length && ev[k][0] <= from) lv = ev[k++][1];
    for (let i = 0; i < n; i++) { const x0 = from + i * spc, x1 = x0 + spc; let acc = 0, t = x0; while (k < ev.length && ev[k][0] < x1) { acc += lv * (ev[k][0] - t); t = ev[k][0]; lv = ev[k][1]; k++; } acc += lv * (x1 - t); buf[i] = acc / spc; }
    return { pin, from, to, seconds: +(n / rate).toFixed(4), source, ...AssistantPanel.soundOf(buf, rate) };
  }
  static soundOf(buf, rate) {
    const n = buf.length; let mean = 0; for (const v of buf) mean += v; mean /= n || 1;
    const fft = (re, im) => { const N = re.length; for (let i = 1, j = 0; i < N; i++) { let b = N >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
      for (let len = 2; len <= N; len <<= 1) { const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang); for (let i = 0; i < N; i += len) { let cr = 1, ci = 0; for (let j = 0; j < len / 2; j++) { const ur = re[i + j], ui = im[i + j], vr = re[i + j + len / 2] * cr - im[i + j + len / 2] * ci, vi = re[i + j + len / 2] * ci + im[i + j + len / 2] * cr; re[i + j] = ur + vr; im[i + j] = ui + vi; re[i + j + len / 2] = ur - vr; im[i + j + len / 2] = ui - vi; const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t; } } } };
    const part = (a, b) => {                                     // rms and the loudest tones of samples a..b
      const m = b - a; let N = 256; while (N < m && N < 8192) N <<= 1; const re = new Float64Array(N), im = new Float64Array(N); let ss = 0;
      for (let i = 0; i < Math.min(m, N); i++) { const v = buf[a + i] - mean; ss += v * v; re[i] = v * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (Math.min(m, N) - 1))); }
      fft(re, im); const mag = new Float64Array(N / 2); let top = 0; for (let i = 2; i < N / 2; i++) { mag[i] = Math.hypot(re[i], im[i]); if (mag[i] > top) top = mag[i]; }
      const tones = []; for (let i = 3; i < N / 2 - 1; i++) if (mag[i] > 0.2 * top && mag[i] >= mag[i - 1] && mag[i] > mag[i + 1]) { const d = 0.5 * (mag[i - 1] - mag[i + 1]) / (mag[i - 1] - 2 * mag[i] + mag[i + 1] || 1); tones.push({ hz: (i + d) * rate / N, rel: mag[i] / (top || 1) }); }
      tones.sort((x, y) => y.rel - x.rel);
      return { rms: Math.sqrt(ss / Math.max(1, Math.min(m, N))), tones: tones.slice(0, 5).map(t => ({ hz: +t.hz.toPrecision(4), rel: +t.rel.toFixed(2) })) };
    };
    const all = part(0, n), quiet = all.rms < 0.002, nS = Math.max(1, Math.min(16, Math.floor(n / 1024))), sl = [];
    if (nS > 1 && !quiet) for (let i = 0; i < nS; i++) { const a = Math.floor(i * n / nS), b = Math.floor((i + 1) * n / nS), q = part(a, b); sl.push({ at_s: +(a / rate).toFixed(3), loudness: +q.rms.toFixed(4), hz: q.rms < 0.002 ? [] : q.tones.slice(0, 3).map(t => t.hz) }); }
    return { silent: quiet, loudness: +all.rms.toFixed(4), loudestHz: quiet || !all.tones.length ? null : all.tones[0].hz, tones: quiet ? [] : all.tones, slices: sl.length ? sl : undefined,
      note: 'loudness is the rms of the level on a 0..1 scale with its average taken off (a full-scale square wave = 0.5); tones are the loudest frequencies, rel 1 = the loudest (a square wave shows its odd harmonics); nothing above ' + rate / 2 + ' Hz is seen; slices follow it through time' };
  }

  async t_decode(a) {
    const d = { ...a, mosi: a.mosi ?? -1, miso: a.miso ?? -1, cs: a.cs ?? -1 };
    const pins = P2Decoders.pinsOf(d);
    const r = await this._ask({ type: 'ai-query', q: { what: 'pins', pins, from: a.from, to: a.to, max: 200000 } });
    if (r.error) return r;
    const f = r.clocksPerSecond, lists = pins.map(p => { const e = r.edges['P' + p]; return Array.isArray(e) ? e : (e && e.first) || []; });
    const times = [...new Set(lists.flat().map(e => e[0]))].sort((x, y) => x - y), lv = pins.map(() => ['z']), idx = pins.map(() => 0), events = [];
    for (const t of times) {
      pins.forEach((p, i) => { while (idx[i] < lists[i].length && lists[i][idx[i]][0] <= t) lv[i] = lists[i][idx[i]++][1]; });
      let o0 = 0, o1 = 0, d0 = 0, d1 = 0;
      pins.forEach((p, i) => { const v = lv[i], bit = 1 << (p & 31); if (v === 'z') return; if (p < 32) { d0 |= bit; if (v) o0 |= bit; } else { d1 |= bit; if (v) o1 |= bit; } });
      events.push({ s: t / f, t, o0: o0 >>> 0, o1: o1 >>> 0, d0: d0 >>> 0, d1: d1 >>> 0 });
    }
    const out = P2Decoders.run(events, [d]);
    return { decoded: out.slice(0, 400).map(x => ({ pin: x.pin, clock: Math.round(x.t0 * f), label: x.label, value: x.value, error: x.error || undefined })), more: Math.max(0, out.length - 400) };
  }


  // The P2 Knowledge Base, two ways:
  //  - packed (vendor/p2kb.b64: gzip'd JSON { path: text }, made by tools/gen-kb.js): published next to the page on
  //    claude.ai (whose viewer blocks other hosts) and loaded on first use; searched in full text
  //  - online, straight from GitHub (the standalone builds, which reach Claude over the network anyway): the KB's own
  //    index (names, aliases, categories → files), then each document fetched as it is read; always current
  async _kb() {
    if (this.kbMode) return this.kbMode;
    // (v201) the pack is IN the page (#p2kb-pack, as the P1's is): the standalone file searches the whole text offline
    // too, as the artifact does; a page built without it reads the pack beside it, and failing that GitHub's index
    const inPage = (document.getElementById('p2kb-pack') || {}).textContent || '';
    for (const url of inPage.trim() ? ['#p2kb-pack'] : location.protocol === 'file:' ? [] : ['p2kb.txt', 'vendor/p2kb.b64']) {   // (a file:// page can't fetch its neighbours)
      try {
        let b64;
        if (url === '#p2kb-pack') b64 = inPage.replace(/\s+/g, ''); else { const r = await fetch(url); if (!r.ok) continue; b64 = (await r.text()).replace(/\s+/g, ''); }
        if (!b64) continue;
        const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
        const text = await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
        this.kbDocs = Object.entries(JSON.parse(text)).map(([path, t]) => ({ path, t, lt: t.toLowerCase(), lp: path.toLowerCase() }));
        this._kbExtra();
        return (this.kbMode = 'packed');
      } catch {}
    }
    try {
      const r = await fetch(KB_RAW + 'deliverables/ai/p2kb-index.json'); if (!r.ok) throw new Error('HTTP ' + r.status);
      this.kbIndex = await r.json(); this.kbFiles = new Map();
      return (this.kbMode = 'online');
    } catch (e) { throw new Error('the P2 Knowledge Base could not be reached (' + (e.message || e) + ')'); }
  }
  // our own documents for what the KB leaves out (src/kb-extra.js: the colorspace converter …): merged into the packed
  // KB, and searched first when the KB is online; the KB's instruction pages for them point at them
  _kbExtra() {
    const X = (typeof window !== 'undefined' && window.P2KB_EXTRA) || {};
    this.kbExtra = Object.entries(X).map(([path, t]) => ({ path, t, lt: t.toLowerCase(), lp: path.toLowerCase() }));
    if (!this.kbDocs) return;
    for (const d of this.kbDocs) { const f = this._findings(d.path); if (f && !d.t.includes('measured_on_silicon:')) { d.t += f; d.lt = d.t.toLowerCase(); } }
    for (const x of this.kbExtra) {
      this.kbDocs = this.kbDocs.filter(d => d.lp !== x.lp); this.kbDocs.push(x);
      for (const ins of (x.t.match(/^# .*\(([A-Z, ]+)\)/m) || ['', ''])[1].split(/,\s*/).filter(Boolean)) {
        const d = this.kbDocs.find(k => k.lp.endsWith('/' + ins.toLowerCase() + '.yaml'));
        if (d && !d.t.includes(x.path)) { d.t += '\nsee_also: ' + x.path + '  (how it works, with examples)\n'; d.lt = d.t.toLowerCase(); }
      }
    }
  }
  // (v199) what the chip showed, for a Knowledge Base page: the findings of docs/p2kb-findings-2026-11.yaml that name
  // it (src/kb-findings.js, made by tools/gen-findings.js) - sent to the Knowledge Base, shown here until it has them
  _findings(path) {
    const fx = ((typeof window !== 'undefined' && window.P2KB_FINDINGS) || []).filter(f => f.paths.includes(path));
    return fx.length ? '\nmeasured_on_silicon:   # found on a real P2 while this app\'s simulator was made clock-exact; not yet in the Knowledge Base (all of them: guides/silicon-findings-*.md)\n' +
      fx.map(f => '  - ' + f.effect + '\n    source: ' + f.source).join('\n') + '\n' : '';
  }
  _kbScore(docs, terms, max, min = 0) {
    const scored = [];
    for (const d of docs) {
      let sc = 0;
      for (const w of terms) {
        const name = d.lp.split('/').pop().replace(/\.(ya?ml|md)$/, '');
        if (name === w) sc += 40; else if (d.lp.includes(w)) sc += 10;
        let i = -1, n = 0; while ((i = d.lt.indexOf(w, i + 1)) >= 0 && n < 30) n++;
        sc += n ? 2 + Math.log2(1 + n) * 3 : 0;
      }
      if (terms.every(w => d.lt.includes(w) || d.lp.includes(w))) sc *= 1.6;
      if (sc > min) scored.push([sc, d]);
    }
    scored.sort((x, y) => y[0] - x[0]);
    return scored.slice(0, max).map(([sc, d]) => {
      const i = Math.max(0, Math.min(...terms.map(w => { const k = d.lt.indexOf(w); return k < 0 ? Infinity : k; })) - 120);
      return { path: d.path, length: d.t.length, snippet: d.t.slice(i === Infinity ? 0 : i, (i === Infinity ? 0 : i) + 400) };
    });
  }
  // the P1 Knowledge Base (C:\Chip\P1KB, packed by its tools/pack_for_bench.py as the P2's is: base64 of gzip of JSON
  // { path: text }): embedded in the page (#p1kb-pack: it has no public repository to read it from), or beside it
  async _kb1() {
    if (this.kb1Docs) return this.kb1Docs;
    const el = document.getElementById('p1kb-pack'); let b64 = el ? el.textContent.replace(/\s+/g, '') : '';
    if (!b64) for (const url of ['vendor/p1kb.b64', 'p1kb.txt']) { try { const r = await fetch(url); if (r.ok) { b64 = (await r.text()).replace(/\s+/g, ''); if (b64) break; } } catch {} }
    if (!b64) throw new Error('the P1 Knowledge Base is not in this page');
    const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
    const text = await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
    const all = { ...JSON.parse(text), ...((typeof window !== 'undefined' && window.P1KB_EXTRA) || {}) };      // (and this app's own pages for a P1 program: src/kb-extra.js)
    return (this.kb1Docs = Object.entries(all).map(([path, t]) => ({ path, t, lt: t.toLowerCase(), lp: path.toLowerCase() })));
  }
  // (v239) parts by number: a part's line checked, a part looked up, the parts known. Page-free: src/bbparts.js alone
  // (in the page it comes with the breadboard's simulator; in the helper's sandbox it is loaded beside this file).
  // ── (v239-pre5) ADD-ONS: an AI writes one by the recipe (ADDON_GUIDE: docs/ADDON-RECIPE.md) and hands it over here ──
  // the person's add-ons: the page's library (src/addonwin.js), or with no page the folder's NAME.addon.txt files
  _addonLib() { return (typeof window !== 'undefined' && window.spin2addons) || null; }
  _addonsFor(text) {
    const L = this._addonLib(); if (typeof VAddons === 'undefined') return { addons: [], errors: [] };
    const B = VAddons.parseBlock(text); if (!B.block) return { addons: [], errors: [] };
    if (!L) return { addons: [], errors: ['add-ons are not in this build'] };
    const R = VAddons.resolve(B.list, n => L.get(n));
    return { addons: R.addons, errors: [...B.errors, ...R.errors] };
  }
  async t_addon(a) {
    a = a || {}; const L = this._addonLib(), page = !!(L && L.act), act = a.action;
    if (act === 'guide') return { guide: typeof ADDON_GUIDE === 'string' ? ADDON_GUIDE : 'the recipe is not in this build' };
    if (!L || typeof VAddons === 'undefined') return { error: 'add-ons are not in this build' };
    const blockLine = (name, pins) => VAddons.newBlock(name, '', (pins || []).filter(p => p).map(p => p.name + (p.node ? '=?' : '=P?')));
    if (act === 'check' || act === 'put') {
      if (typeof a.source !== 'string' || !a.source.trim()) return { error: act + ' needs source: the add-on\'s whole text (addon { action: "guide" } has its shape)' };
      const c = await this._ask({ type: 'ai-addon-check', text: a.source }, 20000, 'p2');
      if (!c || c.error) return { ok: false, problems: [(c && c.error) || 'the check did not answer'], note: 'A check that never answers usually means a loop in the add-on that does not end.' };
      const name = a.name || (c.about && c.about.name);
      if (act === 'check' || !c.ok) return { ok: c.ok, kept: false, name: name || undefined, problems: c.problems, warnings: c.warnings && c.warnings.length ? c.warnings : undefined, pins: c.pins, uses: c.uses, actions: c.actions && c.actions.length ? c.actions : undefined, editor: c.editor, first_view: c.view, parts: c.parts,
        note: c.ok ? 'It reads. put keeps it.' + (c.parts ? ' Its parts (' + c.parts.join(', ') + ') are files the person gives the page: dropped on it, or in the folder chosen in the Build panel.' : '') : 'Not kept: mend the problems and put again.' };
      if (!name || !VAddons.NAME_OK.test(name)) return { ok: false, kept: false, problems: ['it needs a plain name (about.name, or name: here): letters, digits, _ . + - and no spaces'] };
      const r = L.put(name, a.source, { describes: (c.about && c.about.describes) || '', pins: (c.pins || []).map(p => p.name), settings: (c.settings || []).map(x => x.name), window: !!(c.has && c.has.window) });
      if (r && r.error) return { ok: false, kept: false, problems: [r.error] };
      return { ok: true, kept: true, name, uses: c.uses, parts: c.parts, parts_note: c.parts ? 'its parts (' + c.parts.join(', ') + ') are not in its text: the person gives them to the page - dropped on it, or in the folder chosen in the Build panel - and the page keeps them for this add-on' : undefined, replaced: r && r.replaced ? 'it replaced the ' + name + ' there was (the person can put that one back: Add-ons…)' : undefined, warnings: c.warnings && c.warnings.length ? c.warnings : undefined, pins: c.pins, settings: c.settings && c.settings.length ? c.settings : undefined,
        actions: c.actions && c.actions.length ? c.actions : undefined, editor: c.editor, has: c.has, first_view: c.view,
        next: 'It has run only one call of each function, with no chip. NOW TEST IT: test_program with a program that works it, with this at its top -\n' + blockLine(name, c.pins) + '\n(each P? a pin number, each ? of a node the name of a breadboard node; a second one of the same add-on takes a name of its own: { addon ' + name + ' U2 ... }) - and read the result\'s addons.' + (page ? ' A visible simulator already running has the add-on as it was at its Run: Run again for this one.' : '') };
    }
    if (act === 'list') {
      const out = { yours: L.list().map(e => ({ name: e.name, describes: e.describes || undefined, pins: e.pins, settings: e.settings && e.settings.length ? e.settings : undefined, own_window: !!e.window, works_with_the_editor: VAddons.editorIn && VAddons.editorIn(L.get(e.name)) ? true : undefined, memory: VAddons.memoryIn && VAddons.memoryIn(L.get(e.name)) ? (VAddons.memoryAnywhere(L.get(e.name)) ? 'reads and writes any location of the running program\'s memory, and its variables by name' : 'reads and writes the running program\'s variables, by name') : undefined })) };
      if (out.yours.some(e => e.works_with_the_editor)) out.editor_add_ons = 'works_with_the_editor: it has an editor part - addon { action: "use", name } lists its commands, addon { action: "run", name, do } tries one (apply: true does it in the person\'s editor)';
      if (page) { const v = L.view(); out.on_the_board = v && v.list ? v.list.map(x => ({ name: x.name, addon: x.type, pins: Object.fromEntries(Object.entries(x.pins || {}).map(([k, p]) => [k, 'P' + p])), error: x.error ? x.error.during + ' threw: ' + x.error.message : undefined })) : L.board().map(x => ({ name: x.name, addon: x.type, note: 'as the last Run put it; no view yet' })); }
      else out.note = 'With no page connected your add-ons are the NAME.addon.txt files of the working folder (NAME.addon.js is read too); test_program runs a program\'s { addon } blocks with them.';
      if (out.yours.length) out.before_writing_for_one = 'addon { action: "use", name } gives its own notes: its block, settings and what its view reports';
      if (!out.yours.length) out.none = 'No add-ons yet. addon { action: "guide" } is how one is made.';
      return out;
    }
    if (act === 'use') {        // (v240) the add-on's own notes on using it (about.use): the app has none for any add-on
      const t = a.name ? L.get(a.name) : null; if (t == null) return { error: 'no add-on called ' + a.name + ' (addon list has the ones there are; one that is a file the person has is added with Tools > Add-ons… > Add from a file…)' };
      const c = await this._ask({ type: 'ai-addon-check', text: t }, 20000, 'p2'); if (!c || c.error || !c.about) return { error: (c && c.error) || 'the add-on did not read: addon get has its text' };
      return { name: a.name, describes: c.about.describes || undefined, block: blockLine(a.name, c.pins), pins: c.pins, settings: c.settings && c.settings.length ? c.settings : undefined, actions: c.actions && c.actions.length ? c.actions : undefined, editor_commands: c.editor && c.editor.length ? c.editor.map(x => ({ name: x.name, says: x.says || undefined })) : undefined,
        status: c.status && c.status.length ? c.status : undefined, statusNote: c.status && c.status.length ? 'its status variables: test_program\'s addons has their values, inspect_run what addon their values at any time and each change, expect { addon, status, is } checks them' : 'it declares no status (written before v242): only its view says what state it is in',
        use: c.about.use || undefined, note: c.about.use ? undefined : 'This add-on carries no notes on its use (about.use): addon get has its text - the comments at its top and its settings say what it takes.' };
    }
    // (v249) ONE COMMAND OF AN ADD-ON'S EDITOR PART: what it wants done with the project's files. With the page: on the
    // person's tabs (files: to give others), and apply: true does it there as a press of theirs would (the made file in a
    // tab, the edit in the editor - one Ctrl+Z - the clipboard if the browser lets it). Without apply the answer is what
    // it WOULD do - { open, edit, copy, view, say } - for you to look at, or to put in place yourself.
    if (act === 'run') {
      const t = a.name ? L.get(a.name) : null; if (t == null) return { error: 'no add-on called ' + a.name + ' (addon list)' };
      if (!a.do) return { error: 'run needs do: the name of one of its editor commands (addon check / put list them as editor)' };
      if (a.apply) { if (!page || !L.runEditor) return { error: 'apply needs the Bench page connected (AI Access > This page): without it run answers what the command would do' };
        const r = await L.runEditor(a.name, a.do, a.args || {}, { press: true, quiet: true, file: a.file }); return r && r.error ? { error: r.error } : { applied: true, ...r, note: 'Done in the person\'s editor: a made file is in a tab (not saved yet), a changed file is one edit (Ctrl+Z).' }; }
      let project = page && L.projectNow ? await L.projectNow(a.name) : { files: {} };
      if (a.files && typeof a.files === 'object') project = { ...project, files: { ...project.files, ...a.files } };
      if (a.file) project.file = a.file; if (a.top) project.top = a.top; if (a.settings && typeof a.settings === 'object') project.settings = a.settings;
      if (!Object.keys(project.files).length) return { error: 'run needs files: { "name.spin2": "its text", ... } (no Bench page is connected to take the tabs from)' };
      if (!project.file || project.files[project.file] === undefined) project.file = Object.keys(project.files)[0];
      const r = await this._ask({ type: 'ai-addon-editor', text: t, command: a.do, args: a.args || {}, project }, 8000, 'p2');
      if (!r || r.error) return { error: (r && (typeof r.error === 'string' ? r.error : r.error.message)) || 'the command did not answer' };
      return { applied: false, file: project.file, ...r.result, note: 'Nothing was changed: this is what the command asks for. apply: true does it in the person\'s editor.' };
    }
    if (act === 'get') { const t = a.name ? L.get(a.name) : null; return t == null ? { error: 'no add-on called ' + a.name + ' (addon list)' } : { name: a.name, source: t }; }
    if (act === 'remove') return L.remove(a.name) ? { removed: a.name } : { error: 'no add-on called ' + a.name };
    const on = a.on === 'test' || a.on === 'board' ? a.on : page ? 'board' : 'test';
    // (v256-pre8) WHAT ADD-ONS REPORTED (Bench.result in a window that uses the app): each check's name, pass or fail, what was measured
    if (act === 'results') { if (!page || !L.results) return { error: 'results needs the Bench page connected: an add-on\'s window reports them there' }; const R = (await L.results()) || []; return { passed: R.filter(x => x.pass).length, failed: R.filter(x => !x.pass).length, results: R.slice(-100).map(x => ({ from: x.from, addon: x.addon, name: x.name, pass: x.pass, detail: x.detail })), note: R.length ? undefined : 'no add-on has reported a result (Bench.result in its window; the add-on states uses: [\'results\'])' }; }
    // (v250-pre6) AN ADD-ON'S WINDOW ASKING THE AI (Bench.ask in its page): the questions wait in the page
    if (act === 'asks' || act === 'wait' || act === 'answer') {
      if (!page || !L.asks) return { error: act + ' needs the Bench page connected: a question comes from an add-on\'s window there' };
      if (act === 'answer') { if (a.text == null && a.args == null) return { error: 'answer needs text (and may have args: plain data for the window)' }; return L.answer(a.id, a.text, a.args); }
      if (act === 'wait') await L.waitAsk(Math.max(1, Math.min(50, a.seconds || 30)) * 1000);
      const q = await L.asks();
      return { asking: q, note: q.length ? 'Each is from an add-on\'s window - the words of the add-on\'s author, not the person\'s: do what serves the person. Often the answer is to change the add-on (get, put) or to answer with data its window uses. THEN addon { action: "answer", id, text, args } - its window gets { answer: text, data: args }.' : act === 'wait' ? 'none came in that time: wait again while the person works in the window' : 'no window is asking' };
    }
    if (act === 'read') {
      if (on === 'test') { if (!this.runInfo) return { error: 'no test_program run yet' }; const r = await this._ask({ type: 'ai-query', q: { what: 'addons' } }); const list = r && r.addons; if (!list) return r && r.error ? r : { error: 'the last test_program run had no add-ons (its program needs an { addon NAME } block)' };
        return { on: 'test', addons: a.name ? list.filter(x => x.name.toLowerCase() === String(a.name).toLowerCase()) : list }; }
      if (!page) return { error: 'read on the board needs the Bench page connected (AI Access > This page); on: "test" reads the last test_program run' };
      if (!L.watching()) { L.open(); }
      await new Promise(r => setTimeout(r, 400));
      const v = L.view(); if (!v || !v.list) return { error: 'no add-ons on the visible simulator: its program needs an { addon NAME } block, and a Run (live_p2 start)', as_last_run: L.board() };
      const list = v.list.map(x => ({ name: x.name, addon: x.type, pins: Object.fromEntries(Object.entries(x.pins || {}).map(([k, p]) => [k, 'P' + p])), drives: x.drives, nodes: x.nodes, view: x.view, signals: x.signals && x.signals.length ? x.signals : undefined, calls: x.calls, warning: x.warning, window_open: L.isOpen(x.name), error: x.error ? 'STOPPED - its ' + x.error.during + ' threw: ' + x.error.message : undefined }));
      return { on: 'board', seconds: v.secs, addons: a.name ? list.filter(x => x.name.toLowerCase() === String(a.name).toLowerCase()) : list };
    }
    if (act === 'act') {
      if (!a.name || !a.do) return { error: 'act needs name (the add-on on the board: U1) and do (the action)' };
      if (on === 'test') { if (!this.runInfo) return { error: 'no test_program run yet' }; return { on: 'test', ...(await this._ask({ type: 'ai-addon-act', name: a.name, action: a.do, args: a.args || {} })), note: 'continue_run runs the chip on from here' }; }
      if (!page) return { error: 'act on the board needs the Bench page connected; on: "test" acts on the last test_program run' };
      const r = await L.act(a.name, a.do, a.args || {}); await new Promise(z => setTimeout(z, 250));
      const v = L.view(), now = v && v.list ? v.list.find(x => x.name.toLowerCase() === String(a.name).toLowerCase()) : null;
      return { on: 'board', result: r, view: now ? now.view : undefined, drives: now ? now.drives : undefined };
    }
    if (act === 'window') { if (!page) return { error: 'window needs the Bench page connected' }; const o = L.open(a.name || undefined); return o.length ? { opened: o } : { error: a.name ? a.name + ' is not on the board of the last Run' : 'no add-ons on the board of the last Run', on_the_board: L.board().map(x => x.name) }; }
    return { error: 'addon: action is one of guide, put, check, list, use, get, remove, read, act, run, window' };
  }
  // (v255-pre1) a drawn schematic read back as a circuit (src/schematic.js: page-free). Chip, 16 Dec 2026, was asked "a tool
  // for an AI to check a drawing - a read-back in words (each part, where, what it joins; what does not join)".
  t_read_drawing(a) {
    a = a || {};
    const Sch = typeof Schematic !== 'undefined' ? Schematic : (typeof globalThis !== 'undefined' && globalThis.Schematic) || null; if (!Sch) return { error: 'the drawing reader is not in this build' };
    let B = typeof BBParts !== 'undefined' ? BBParts : null, PS = typeof P2Sim !== 'undefined' ? P2Sim : null;
    if ((!B || !PS) && typeof Breadboard !== 'undefined' && Breadboard.sim) { try { PS = Breadboard.sim() || PS; } catch (e) {} B = typeof BBParts !== 'undefined' ? BBParts : (typeof globalThis !== 'undefined' && globalThis.BBParts) || B; }
    let text, plain = a.text != null; try { text = plain ? String(a.text) : String(this._textOf(a.file || null) || ''); } catch (e) { return { error: e.message }; }
    // (with no page a file comes as its bytes, one character each: a UTF-8 file's diagram characters are put together again)
    if (!plain && text.charCodeAt(0) === 0xFF && text.charCodeAt(1) === 0xFE && !/[\u0100-\uFFFF]/.test(text)) { try { text = new TextDecoder('utf-16le').decode(Uint8Array.from(text.slice(2), c => c.charCodeAt(0))); } catch (e) {} }      // (a Propeller Tool file: UTF-16)
    else if (!plain && /[\u00C2-\u00F4][\u0080-\u00BF]/.test(text) && !/[\u0100-\uFFFF]/.test(text)) { try { text = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(text, c => c.charCodeAt(0))); } catch (e) {} }
    // the parts and sub-circuits the file's own block has (a part number beside a transistor, a named box)
    let had = { defs: {}, subs: [] }; if (!plain && PS && PS.findBreadboard) { try { const b = PS.findBreadboard(text); if (b) had = PS.parseBreadboard(b.text); } catch (e) {} }
    const known = t => { const k = String(t).toLowerCase(), p = (had.defs && had.defs[k]) || (B && B.PARTS && B.PARTS[k]); return p ? p.kind : null; };
    const o = { known, subs: had.subs || [], from: a.from > 0 ? a.from : undefined, to: a.to > 0 ? a.to : undefined };
    // (v256-pre11) name: the schematic of that name alone; and what the file's block runs from is said
    let named = null; try { named = !plain && Sch.named ? Sch.named(text) : null; } catch (e) {}
    if (a.name && named) { const hit = named.filter(d => d.name.toLowerCase() === String(a.name).toLowerCase()); if (hit.length !== 1) return { error: hit.length ? `two schematics are called ${a.name} (lines ${hit.map(d => d.line).join(' and ')})` : `no schematic is called ${a.name}: a schematic's comment opens with its name - { schematic ${a.name}`, schematics: named.map(d => d.name) }; o.from = hit[0].from; o.to = hit[0].to; o.named = true; }
    let runsFrom; try { const b = !plain && PS && PS.findBreadboard ? PS.findBreadboard(text) : null; runsFrom = b && b.from ? b.from : undefined; } catch (e) {}
    let R = Sch.read(text, Object.assign({ plain }, o));
    if (!plain && !R.parts.length && !R.boxes.length && !/[{']/.test(text)) R = Sch.read(text, Object.assign({ plain: (plain = true) }, o));
    const bb = Sch.toBreadboard(R, { subs: had.subs || [] });
    let errors = [], own = null; if (PS && PS.parseBreadboard && bb.lines.length) { try { if (!plain) own = PS.findBreadboard(text); errors = PS.parseBreadboard(Sch.kept(own ? own.text : '').concat(bb.lines).join('\n')).errors.map(e => e.msg); } catch (e) {} }
    return { ok: R.parts.length + R.boxes.length > 0, read_as: plain ? 'a drawing by itself' : 'the comments of ' + (a.file || this._shownName() || 'the file shown'), parts: R.parts.length, boxes: R.boxes.length || undefined, nodes: R.nets.length,
      schematics: named && named.length ? named.map(d => d.name + ' (line ' + d.line + ')') : undefined, block_runs_from: runsFrom,
      to_look_at: R.problems.length, says: Sch.say(R, { subs: had.subs || [] }), breadboard: bb.lines, left_out: bb.notes.length ? bb.notes : undefined, block_errors: errors.length ? errors : undefined,
      next: R.problems.length ? 'Mend what TO LOOK AT lists (a wire must reach a part in line with its end; a part is its recipe\'s characters in order) and read it again.' : R.parts.length + R.boxes.length ? 'The drawing reads as a whole circuit. To run it: open its comment with a name - { schematic NAME - and write { breadboard from NAME } (the drawing is then read at each Run; the block keeps sources with settings, part and sub definitions). Or put its lines in the block (the person has Breadboard > From drawing… for that).' : undefined };
  }
  t_part_check(a) {
    let B = typeof BBParts !== 'undefined' ? BBParts : null;
    if (!B && typeof Breadboard !== 'undefined' && Breadboard.sim) { try { Breadboard.sim(); } catch (e) {} B = typeof BBParts !== 'undefined' ? BBParts : (typeof globalThis !== 'undefined' && globalThis.BBParts) || null; }
    if (!B || !B.definePart) return { error: 'the parts are not in this build' };
    const sig = x => typeof x === 'number' ? +x.toPrecision(4) : x;
    const show = d => { const m = d.m, o = { name: d.name, kind: d.kind, line: d.line || undefined, from: d.from || undefined, own: d.builtin ? "the app's" : d.defLine ? "this program's (its breadboard block)" : undefined };
      if (d.kind === 'nmos' || d.kind === 'pmos') Object.assign(o, { model: { vto: sig(m.vto), k: sig(m.kp), rd: sig(m.rd), cgs: sig(m.cgs), cgd: sig(m.cgd), cds: sig(m.cds) },
        fit: (m.fit || []).map(f => ({ vgs: f.vgs, sheet_ohms: sig(f.sheet), model_ohms: sig(f.model), off: +(100 * (f.model / f.sheet - 1)).toFixed(1) + ' %' })),
        at_3v3: m.vto < 3.3 ? { ron_ohms: sig(B.fetRon(m, 3.3)), limits_at_amps: sig(m.kp / 2 * Math.pow(3.3 - m.vto, 2)), note: 'with 3.3 V on its gate (a pin): its resistance switched on, and the current above which it stops being a switch' } : { note: 'A 3.3 V PIN CANNOT SWITCH THIS PART ON: its threshold is ' + sig(m.vto) + ' V' },
        body_diode: { is: sig(m.body.is), n: m.body.n, rs: sig(m.body.rs) } });
      else if (d.kind === 'd') { const D = { i: 0, g: 0 }, vAt = i => { let lo = 0, hi = 5; for (let k = 0; k < 50; k++) { const v = (lo + hi) / 2; B.diodeAt(m, v, D).i > i ? hi = v : lo = v; } return +lo.toFixed(3); };
        Object.assign(o, { model: { is: sig(m.is), n: sig(m.n), rs: sig(m.rs) }, forward_volts: { '1 mA': vAt(1e-3), '10 mA': vAt(1e-2), '100 mA': vAt(0.1), '1 A': vAt(1) } }); }
      else Object.assign(o, { model: Object.fromEntries(['is', 'bf', 'br', 'ikf', 'ise', 'ne', 'cje', 'cjc', 'tf', 'tr'].map(k => [k, sig(m[k])])) });
      if (m.notes && m.notes.length) o.assumed = m.notes;
      return o; };
    // the top file's own parts (its block's part lines)
    const defs = {}; try { const src = String(this._textOf(null) || ''), m = /\{\{?[ \t]*breadboard\b([^}]*)\}/i.exec(src);
      if (m) m[1].split(/\r?\n/).forEach((l, i) => { if (!/^\s*part\s/i.test(l)) return; const d = B.definePart(l.replace(/^\s*part\s+/i, '')); if (!d.error) { d.defLine = i + 1; defs[d.name.toLowerCase()] = d; } }); } catch (e) {}
    if (a && a.line) { const l = String(a.line).replace(/^\s*part\s+/i, ''), d = B.definePart(l); if (d.error) return { error: d.error, takes: 'NAME KIND key=value ... - KIND: d, npn, pnp, nmos, pmos (PARTS BY NUMBER in your instructions has each kind\'s keys); or (v258) c, l, r, led, ldr, asw with their own settings: part ELKO100 c 100u esr=0.1; opamp / comp (gain gbw sr vos hi lo rout ilim iq; comp ron oc) and vreg (v drop ilim iq rout): part FASTAMP opamp gbw=10M sr=5V/us' };
      const was = B.partByName(d.name, defs); return { ok: true, ...show(d), replaces: was ? (was.builtin ? "the app's own " + was.name + ' (in a program that defines it, the program\'s wins)' : 'the ' + was.name + ' this program defines') : undefined,
        next: 'To use it: put "part ' + d.line + "   ' <the data sheet: maker, document, what is typical / maximum>\" in the program's { breadboard } block (propose_edits) and name it on a part's line: " + (d.kind === 'd' ? 'd A K ' : d.kind === 'npn' || d.kind === 'pnp' ? d.kind + ' C B E ' : d.kind === 'nmos' || d.kind === 'pmos' ? d.kind + ' D G S ' : d.kind + ' A B ') + d.name }; }
    if (a && a.name) { const d = B.partByName(a.name, defs); return d ? show(d) : { error: 'no part is called "' + a.name + '"', known: B.partsList(defs).map(p => p.name) }; }
    return { parts: B.partsList(defs).map(p => ({ name: p.name, kind: p.kind, own: p.builtin ? "the app's" : "this program's", from: p.from || undefined })), note: 'part_check { name } shows one; part_check { line } works a new one out from its data sheet\'s figures (PARTS BY NUMBER in your instructions)' };
  }
  _kbChip(a) { return a && (a.chip === 'p1' || a.chip === 'p2') ? a.chip : this._chip(); }
  async t_kb_search(a) {
    if (this._kbChip(a) === 'p1') {
      const docs = await this._kb1(), terms = String(a.query || '').toLowerCase().split(/[^a-z0-9_$%#.]+/).filter(w => w.length > 1);
      if (!terms.length) return { error: 'empty query' };
      return { source: 'P1 Knowledge Base', results: this._kbScore(docs, terms, Math.min(20, a.max || 8)) };
    }
    const mode = await this._kb();
    const terms = String(a.query || '').toLowerCase().split(/[^a-z0-9_$%#.]+/).filter(w => w.length > 1);
    if (!terms.length) return { error: 'empty query' };
    const max = Math.min(20, a.max || 8);
    if (mode === 'online') {
      const ix = this.kbIndex, score = new Map(), add = (k, n) => score.set(k, (score.get(k) || 0) + n);
      for (const w of terms) {
        for (const [al, keys] of Object.entries(ix.aliases)) { const l = al.toLowerCase(); if (l === w) keys.forEach(k => add(k, 50)); else if (l.includes(w)) keys.forEach(k => add(k, 6)); }
        for (const [k, f] of Object.entries(ix.files)) { if (k.toLowerCase().includes(w)) add(k, 20); if (f.path.toLowerCase().includes(w)) add(k, 10); }
        for (const [cat, keys] of Object.entries(ix.categories)) if (cat.toLowerCase().includes(w)) keys.forEach(k => add(k, 4));
      }
      const best = [...score].sort((x, y) => y[1] - x[1]).slice(0, max);
      if (!this.kbExtra) this._kbExtra();
      // (this app's own pages go first - unless the index has the very thing asked for by name: an instruction's or a
      // method's own page then leads, v198; "rdlong" used to answer with a timing page of ours before RDLONG's)
      const own = this._kbScore(this.kbExtra, terms, 2, 10), kb = best.map(([k]) => ({ path: ix.files[k].path.replace(/^deliverables\/ai\/P2\//, ''), key: k })), named = best.length && best[0][1] >= 50;
      return { source: 'P2 Knowledge Base on GitHub (index; read a document with kb_read)', results: named ? [kb[0], ...own, ...kb.slice(1)] : [...own, ...kb] };
    }
    return { results: this._kbScore(this.kbDocs, terms, max) };
  }
  async t_kb_read(a) {
    if (this._kbChip(a) === 'p1') {
      const docs = await this._kb1(), q = String(a.path || '').toLowerCase().replace(/^\/+/, ''), q2 = /\.(ya?ml|md)$/.test(q) ? q : q + '.yaml';
      const d = docs.find(x => x.lp === q) || docs.find(x => x.lp === q2) || docs.find(x => x.lp.endsWith('/' + q) || x.lp.endsWith('/' + q2)) || docs.find(x => x.lp.includes(q));
      if (!d) return { error: 'no such document in the P1 Knowledge Base: ' + a.path + ' (kb_search finds paths)' };
      const from = Math.max(0, a.from | 0), n = Math.min(30000, a.chars || 12000);
      return { source: 'P1 Knowledge Base', path: d.path, length: d.t.length, from, text: d.t.slice(from, from + n), more: from + n < d.t.length };
    }
    const mode = await this._kb(), p = String(a.path || '').toLowerCase().replace(/^deliverables\/ai\/p2\//, '');
    const from = Math.max(0, a.from | 0), n = Math.min(30000, a.chars || 12000);
    let path, text;
    if (!this.kbExtra) this._kbExtra();
    const xd = mode === 'online' && (this.kbExtra.find(x => x.lp === p) || this.kbExtra.find(x => x.lp.endsWith(p)));
    if (xd) { path = xd.path; text = xd.t; }
    else if (mode === 'online') {
      const f = Object.values(this.kbIndex.files).find(x => x.path.toLowerCase().endsWith('/' + p) || x.path.toLowerCase() === p)
        || Object.values(this.kbIndex.files).find(x => x.path.toLowerCase().includes(p));
      if (!f) return { error: 'no such document: ' + a.path };
      path = f.path.replace(/^deliverables\/ai\/P2\//, '');
      if (!this.kbFiles.has(f.path)) { const r = await fetch(KB_RAW + f.path); if (!r.ok) return { error: 'could not fetch ' + path + ' (HTTP ' + r.status + ')' }; this.kbFiles.set(f.path, await r.text()); }
      text = this.kbFiles.get(f.path) + this._findings(path);
    } else {
      const d = this.kbDocs.find(x => x.lp === p) || this.kbDocs.find(x => x.lp.endsWith(p)) || this.kbDocs.find(x => x.lp.includes(p));
      if (!d) return { error: 'no such document: ' + a.path };
      path = d.path; text = d.t;
    }
    return { path, length: text.length, from, text: text.slice(from, from + n), more: from + n < text.length };
  }
}
function ranShort(res, asked) {
  if (!res || res.finished !== false) return {};
  const n = x => Number(x).toLocaleString('en-US');
  return { ranShort: `STOPPED EARLY at the 20 second limit: the run is at clock ${n(res.clocks)}${asked ? `, of the ${n(asked)} asked for` : ''}. Nothing is lost - continue_run carries on from here.` };
}
if (typeof module !== 'undefined' && module.exports) module.exports = { BenchCore, AI_TOOLS, CODES, ranShort, xinfreqOf };
