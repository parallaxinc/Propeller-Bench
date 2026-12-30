// ─────────────────────────────────────────────────────────────────────────────
//  Getting Started (v243; Chip, 9 Dec 2026: "Could the getting-started guide be built into the app, maybe F1
//  accessible"). A window like the others (it moves, docks), with the topics at the left and one topic at a time at
//  the right, as numbered steps. A step's "Show me" puts a ring round the real control it speaks of - so there are
//  no pictures to keep up with the app: tests/help-checks.js fails when a "Show me" names a control that is gone.
//
//  THE TEXT IS THE TOPICS LIST BELOW: a release that changes a feature edits its words here, nothing else.
//    { t: title, lead: one line under it, steps: [ html | [html, selector, whenHidden] ], note: html }
//  In the html, <k>…</k> is a key cap / a control's name. selector: what "Show me" rings (the first one visible of a
//  comma list); whenHidden: what to say when it is not on the screen now ("it shows once a program runs").
//
//  Opens: the green ? ball at the right of the top bar; F1 when the editor's cursor is on no word (on a word F1 is still the
//  Knowledge Base), Shift+F1 always; by itself when the app opens, until its tick is taken off (never for a page
//  that is driven by a program - navigator.webdriver - so the tests and an AI's browser are not covered by it).
//  window.spin2help: { open(topic), close(), toggle(), isOpen, topics, show(selector) }
// ─────────────────────────────────────────────────────────────────────────────
(() => {
  if (typeof document === 'undefined') return;
  const RUN = 'It shows once a program runs on the virtual chip (step 2 of topic 1).';
  const TOPICS = [
    { t: 'Run your first program', lead: 'Nothing to install and no board needed: the app has a Propeller inside it.', steps: [
      // (v243-pre17; Chip: "Maybe there should be buttons in the Getting Started guide to put these programs into the editor.") a step's 4th part: a button that does it
      ['The app comes with two small programs: <k>blink.spin2</k> for the P2 and <k>blink.spin</k> for the P1. Each puts random values on pins 0..7, ten times a second. They are also under <k>File</k>, <k>Starter programs</k>.', null, null, { label: 'Put them in the editor', cmd: 'startersLesson', done: 'They are in the editor: blink.spin2 is in front.' }],
      ['Click <k>Run</k> in the green VIRTUAL group (or press F9). The program is compiled and starts on the Virtual P2. <k>Step</k> beside it (F7) starts it stopped at its first line instead, for going through it line by line.', '#tbg-virtual .tb-sim, .tb-sim'],
      ['A panel opens below the editor. The row of circles is the chip\'s 64 pins, lit as the program drives them; under it the chip\'s eight processors, the cogs, each say what they are doing, and under those each pin draws its trace.', '#vp2-pins', RUN],
      'Change <k>waitms(100)</k> to <k>waitms(500)</k>: the panel notes "edited since this run began", and the run goes on as it was. Click <k>Stop</k>, then <k>Run</k>: the pins change more slowly.',
      ['Click <k>Stop</k> when you are done. The list at the left has the instruments: Terminal, Scope, Listen and the rest.', '#vp2-tools', RUN],
    ], note: 'Have a real board? Topic 8 connects it. The same program then runs on it with <k>Load RAM</k>. The two buttons at the right of this guide\'s title bar dock it beside your code or float it over the page, and close it; it is as you left it the next time. Docked in a column with another window it is short - this step, Back and Next - and a click on its title bar opens it whole.' },
    { t: 'The top bar: Virtual and Real', lead: 'One program, two places to run it: the chip inside the app, and the chip on your desk.', steps: [
      ['<k>Compile</k> checks the program without running it. Errors are listed below the editor; a click on one goes to its line.', '#tb-compile'],
      ['The green <k>VIRTUAL</k> group is the chip inside the app: <k>Run</k> and <k>Step</k> (both give way to one <k>Stop</k> while it runs), and a <k>Board</k> menu for what is on its board (several chips, booting from flash, a binary file).', '#tbg-virtual'],
      ['The blue <k>REAL</k> group is a board on a serial port: the port button, <k>Load RAM</k>, its own <k>Board</k> menu (Load Flash, the board\'s memory, a terminal), and <k>Stop</k>, which is ready once a serial port is chosen and puts the chip to rest.', '#tbg-real'],
      'Both can run at once. A click on the word <k>VIRTUAL</k> or <k>REAL</k> puts that side\'s panels away, and brings them back.',
      ['<k>DEBUG</k> (Propeller 2) compiles the debugger into the program: its <k>debug()</k> lines then print, and DEBUG displays open as windows.', '.tb-debug'],
      ['At the right: <k>AI Access</k> (the brain: grey when off, dull rose while it waits for an AI, pink when one is connected, pulsing white-hot while it works), the <k>Knowledge Base</k> (the open book), <k>Comment</k> (the face in the speech bubble), and this guide. At the left, the Parallax logo opens the Propeller page at parallax.com.', '#tb-ailink && #tb-kb && #tb-comment && #tb-help'],
    ], note: 'Under the name Propeller Bench are the version and the chip the TOP file is for: P2 or P1.' },
    { t: 'Your own programs and files', lead: 'Files open as tabs. The one marked TOP is the program that Compile, Run and Load build (double-click a tab to make it the top file); the others are its objects.', steps: [
      ['<k>File</k> has New (a .spin2 for the Propeller 2, a .spin for the Propeller 1), Open, Starter programs, Save, Save As and Save All. A new file is the TOP file at once. A program you open becomes the top file too, unless the top file uses it as an object. Each time, the line at the foot of the page says so. Its last item, Reset Propeller Bench, puts the app\'s settings back as they first were; your files stay.', '#tbm-file'],
      'You can also drop files onto the page. A program that names objects finds them among the open tabs. When there are more tabs than fit, they go onto more rows. Drag a tab to move it among the others; right-click it for its menu.',
      ['For objects that are not open, <k>File</k> has <k>Add files…</k> and <k>Choose folder…</k>. In Chrome and Edge the folder is remembered: next time, the first Compile that needs it has the browser ask you to allow it again.', '#bp-files && #bp-folder'],
      'Writing in another editor? One command sends the file you are working on into this page, compiles it and starts it: <k>node bench-mcp.js send FILE --run</k>. <k>AI-HELPER.md</k>, which comes with the app, has the steps under "From another editor".',
      'In Chrome and Edge, Save writes a file back where it was opened. Other browsers can only read the files you give them, and a saved file goes to the Downloads folder.',
      ['A drawing in a comment - a schematic, a table, a flow chart, a timing diagram: <k>Edit</k>, <k>Diagram…</k> opens the diagram characters, with tools that draw wires, boxes and parts where you drag. Its <k>Symbols</k> button has Ω, µ, ± and the like. To move around a wide drawing, drag the editor with the right mouse button: it pans both ways, and the text can go left out from under the Diagram window even when its lines are short.', '#tbm-edit [data-cmd="diagram"]'],
      ['<k>View</k> has the text size, the editor\'s look (Styles) and the app theme.', '#tbm-view'],
      ['<k>View</k>, <k>App map</k> lists the program\'s objects and their methods at the left of the code: click one to go there. While a debugger has the program stopped, it also shows which method each cog is in. With <k>Profile</k> on, each method also has the times it was entered and its share of the clocks. Hold the mouse over a method to see what calls it and what it calls.', '#appmap-btn'],
      'The strip at the editor\'s right edge is the whole file in small. Click anywhere on it to go there, or drag on it to scroll.',
      'Schematics and timing diagrams drawn with the Propeller Tool\'s special characters show as they were drawn: those characters are in the editor\'s font, are never slanted, and have one colour. In Styles, <k>Diagrams</k> picks that colour, from the top to the bottom colour of the text around them. At the end of the Styles list, <k>Diagrams in comments</k> gives wires, components, waveforms, and boxes and tables each a colour of their own, with a glow if wanted. <k>Line spacing</k> there brings the lines closer together: at 1.20 a drawing has the proportions it has in the Propeller Tool.',
      ['<k>File</k> &gt; <k>Save .bin…</k> saves the compiled program as a binary file (the Listing pane has the same button).', '#tb-savebin', 'It is in the File menu.'],
    ], note: 'Ctrl+S saves. Ctrl+F finds; F3 finds the next. Ctrl+B sets the breakpoint of the cursor\'s line, or takes it off. Ctrl+M puts the keyboard on the File menu: the arrows go along the menus and their rows, Esc comes back to the code. The Ins key changes between Insert and Overstrike, where typing takes the place of what is there (the status bar says which).' },
    { t: 'See what the pins do', lead: 'The instruments are in the list at the left while a program runs on the virtual chip.', steps: [
      ['<k>Terminal</k> shows what the program sends on its serial pin, and takes what you type.', '#vp2-term', RUN],
      ['<k>Scope…</k> is an oscilloscope: pick pins or circuit nodes as channels - four, and <k>+ Trace</k> adds more, up to sixteen - set a trigger, drag to pan. Drag its lower right corner to make it larger.', '#vp2-scope', RUN],
      ['<k>Listen…</k> plays a pin, a DAC or a circuit node through your speakers.', '#vp2-listen', RUN],
      ['<k>Decode…</k> reads serial, SPI and I2C from the pins. <k>Monitor…</k> is a screen for a program that makes video.', '#vp2-decode', RUN],
      ['Further down are the chip\'s own windows: the pin map, the hub, a smart pin, the streamer, the Executor that shows each instruction at work.', '#vp2-pinmap', RUN],
    ], note: 'Every window has two small buttons in its title bar. One docks it: it then sits beside the code and not over it. The other (two overlapping squares) detaches it into a browser window of its own, for a second monitor - and so does the bottom panel, which leaves the whole page to the editor. The white address line on a detached window is the browser\'s own. To be without it, start the app with <k>Propeller_Bench.bat</k> (Windows), which comes with it.' },
    { t: 'Stop, step and look inside', lead: 'The virtual chip can be stopped at any clock, and nothing in it is hidden.', steps: [
      ['<k>Pause</k> (F5) stops the run where it is; <k>Continue</k>, the first of the step buttons that then show, goes on (F5 again).', '#vp2-run', RUN],
      'Click a line\'s number in the editor for a breakpoint: the run stops when it gets there.',
      'Over the code, the call path says who called the method you are in; click a caller to see its line and its values.',
      'Stopped, F7 steps one statement (into a method), F6 steps over a call, Shift+F7 runs out of the method, Shift+F6 goes one clock. A step stays with the cog it was pressed for.',
      '<k>Solve</k> (Ctrl+F7), beside the step buttons, works a line\'s expression through one operation at a time: each part turns into its value, on a second line under it. <k>Step &amp; Solve</k> (Ctrl+Shift+F7) goes into the methods the line calls, too.',
      ['Hover a name in the program for its value. <k>Values</k> shows each in a box over its name: a click flips hex and decimal, a double click changes it (a program with no variable shows a note instead: "no variables in this file"). A right click on a name: change it, or see it in the Memory window.', '#values-btn', RUN],
      ['<k>Speed</k> slows the chip down so that fast things can be watched; <k>Restart</k> starts the program again.', '#vp2-speed', RUN],
    ], note: 'On a real Propeller 1 the app has a debugger of its own (+ Debug, the second section of Load RAM in the REAL group for a P1 program). On a real Propeller 2, tick debug( ) beside Compile.' },
    { t: 'Wire a circuit', lead: 'A breadboard on the virtual chip\'s pins: parts, wires, and voltages solved as the program runs.', steps: [
      ['<k>Breadboard…</k> opens it. The circuit is text: a <k>{ breadboard }</k> block in your program, one part to a line, so it is saved with the program.', '#vp2-breadboard', RUN],
      'A schematic drawn in a comment (<k>Edit</k>, <k>Diagram…</k>) can be the circuit: the window\'s <k>From drawing…</k> reads it back in words - each part, what it joins, what does not join - and writes the block from it. The Diagram window\'s <k>Check</k> reads the schematic at the cursor without changing anything.',
      'Or the drawing itself is the circuit: open its comment with a name, <k>{ schematic led_driver</k>, and write <k>{ breadboard from led_driver }</k>. It is then read at every Run, and the block keeps only what a drawing cannot say. A file can hold several schematics; the block names the one to run.',
      'While it runs, that schematic is live: wires take the colour of their level and show their volts, LEDs light up, and a click on a drawn button or switch works it. A drawn pot turns with a click on its right or left half, or a drag; an LDR takes its light the same way, a toggle switch throws with a click, and a signal generator\'s box changes a figure with a drag up or down. The mouse over a wire shows its node and volts. Nothing in the text changes. <k>View</k>, <k>Live schematic</k> turns this off; <k>Live currents</k> writes each part\'s current beside it.',
      'A sub-circuit can be drawn too: draw its inside as a schematic with a name, put a word at each wire end that is one of its nodes, and write <k>sub INVERTER in out from inverter_cell</k> in the block. Use it as a box with its name. While running, its drawing shows the inside of the box that glows; click another box to look inside that one. A box can give it values of its own: write <k>r=220</k> in the box, and <k>r</k> as the part\'s value in the sub-circuit\'s drawing.',
      'The window\'s <k>Examples</k> list has programs with their circuits to start from. A part with a control, like a push button, works with the mouse while the program runs.',
      'A node of the circuit can be a Scope channel and a Listen source, like a pin.',
      'A group of parts that repeats can be written once as a sub-circuit and used like a part; in the window it is a box that a click opens.',
      // (v252-pre4: Chip, 14 Dec 2026, "Let's do these" - the analog source on a pin, P1 included since v250)
      ['For a signal without wiring one, right-click a pin\'s circle: a steady voltage, sine, square, triangle, sawtooth, sweep or noise goes onto that pin, on the P2 and the P1 alike. A P1 pin reads high above about 1.65 V. Right-click again to change it or take it off.', '#vp2-pins', RUN],
    ], note: 'The Propeller 1 has the same breadboard.' },
    { t: 'Add-ons', lead: 'Things that are not in the app until you add them: LEDs, motors, driver chips, a keypad, and what you make.', steps: [
      ['<k>Add-ons…</k> lists the add-ons you have. <k>Add from a file</k> takes <k>NAME.addon.txt</k> files, several at once: the release\'s Add-ons folder has them, each with a demo program. A program that names an add-on you do not have yet gets it by itself at Run, when that file is among your added files or in your chosen folder - there, inside its Add-ons.zip, or in its Add-ons folder.', '#vp2-addons', RUN],
      '<k>Open</k> shows an add-on\'s window, so you can see what it is before using it.',
      '<k>Add to program</k> writes an <k>{ addon NAME }</k> block into your program, which says what the add-on\'s pins connect to.',
      'At Run an add-on opens its window: a setup face before the run, a live face during it.',
      'An add-on can also work with the editor instead of the chip: <k>table_maker</k> turns a formula into a lookup table, as an object, into DAT or onto the clipboard. <k>Open</k> shows its window, and so does its entry in a file tab\'s right-click menu. The Add-ons window is in the <k>Edit</k> menu too.',
      'An add-on can reach the running program\'s memory too: <k>memory</k> shows variables by name and any location, four times a second, and a click on a value changes it - on a Virtual chip, or on the real P1 through its debugger while the program runs. The Add-ons window says of each add-on what it reaches.',
      'An add-on can work the Bench itself as well - start and stop the program, read the Terminal and the Scope, set breakpoints, read and write files in the folder you chose, put notes beside lines, report what passed and failed. The Add-ons window says after <k>uses</k> what each add-on uses of the app; it gets nothing else.',
      'The Add-ons folder also has two compilers: <k>Compile_Spin_to_PASM</k> (P1) and <k>Compile_Spin2_to_PASM</k> (P2) turn a Spin program into fast PASM that needs no interpreter. Right-click the file\'s tab: the compiled program opens as a new top file, ready to run. <k>hex_convert</k> changes 0xFF numbers to $FF and back.',
      'An add-on is one text file that can be read and edited in its window. An AI working in the app can write a new one from a part\'s data sheet (topic 10).',
    ], note: 'The same add-on file works on the Propeller 2 and the Propeller 1.' },
    { t: 'A real board', lead: 'A Propeller 2 or Propeller 1 board on a USB serial port. This needs Chrome or Edge.', steps: [
      ['Click the port button in the blue REAL group and choose the board\'s port. The browser asks once to allow it.', '#tb-realport'],
      ['<k>Load RAM</k> (F10) compiles the program and downloads it; it runs until the board is reset. The port stays open: what the board prints shows in the Terminal. <k>Disconnect</k> in the port button\'s menu frees the port; <k>Stop</k> resets the board and frees it.', '#tbg-real .tb-load'],
      ['The REAL group\'s <k>Board</k> menu has <k>Load Flash</k> (F11), which keeps the program on the board, the board\'s memory, and a terminal.', '#tbm-board .tb-menu-btn'],
      'What the board sends shows in the panel below the editor; with debug( ) ticked, a Propeller 2\'s DEBUG messages and displays do too. A Propeller 1\'s text obeys the Parallax Serial Terminal\'s codes: clear, home, position, tab.',
      // (v252: Chip, 14 Dec 2026 - the real-I/O animation; the Terminal notices a baud mismatch)
      'While the board is being loaded or programmed, green lines move around the message at the bottom (ripples, on a light theme): that is the real board being written to.',
      'If what the board sends comes out as garbage, the baud rates differ: the message line says so and offers the rate your program uses.',
    ], note: 'The virtual chip can go on running beside the real one, with the same program or another.' },
    { t: 'The Propeller 1', lead: 'The app is for both chips. Which one it is follows the TOP file.', steps: [
      ['<k>File &gt; New .spin (P1)</k>, or opening a <k>.spin</k> file, makes it the Propeller 1: the badge under the app\'s name turns to a blue <k>P1</k> and the instruments are the P1\'s. With several files open, double-click a tab to make it the top file. A P1 program typed into a <k>.spin2</k> file does not compile, and the message says why: a P1 program is a .spin file.', '#tbm-file [data-cmd="newP1"]'],
      'A <k>.spin2</k> file as the top file makes it the Propeller 2 again. Both kinds can be open as tabs. <k>blink.spin</k>, one of the two starter programs, is a P1 program to try. While a program runs on the Virtual chip, the VIRTUAL side stays that chip\'s - its tools, its panel and its button - even if you make a file for the other chip the top file. Compile and the REAL side follow the top file. When you stop the run, the Virtual side turns.',
      'The Virtual P1 has the Terminal, Scope, Listen, the breadboard and add-ons, and steps through Spin and PASM like the P2.',
      'On a real P1, <k>Load RAM</k> works as on the P2, the <k>Board</k> menu loads the EEPROM, and <k>+ Debug</k>, the second section of that button, loads it with the app\'s own debugger on the chip.',
    ], note: 'F1 on an instruction looks it up in the Knowledge Base of the chip its own file is for: a .spin file the Propeller 1, a .spin2 file the Propeller 2.' },
    { t: 'Work with an AI', lead: 'Your own AI program - Claude Desktop and others - can write, run and debug in this page with you.', steps: [
      'It needs the helper once: the file <k>Propeller_Bench.mcpb</k> that comes with the app, installed in the AI program. <k>AI-HELPER.md</k>, beside it, has the steps.',
      // (v252-pre1; Chip, 14 Dec 2026: "warn about the ominous message that will come up, so they don't get alarmed")
      'As Claude installs the helper it warns that the helper will have access to everything on your computer. Claude says that of every extension installed from a file, not because of anything in this one: the helper works in the folder you give it and talks only to this page, on your own computer. If the file came from the Propeller Bench release, click <k>Install</k>.',
      ['Then click <k>AI Access</k> (the brain on the top bar) and tick <k>This page</k>. The AI now sees your program, the virtual chip and its windows.', '#tb-ailink'],
      'What it changes in your program is marked amber, and a bar above the code gives you <k>Keep</k> and <k>Undo</k>.',
      'It works on a real board only when you also tick <k>The real board</k>.',
      'On a real P2 it works through DEBUG: it reads what the program prints and can put stops in the program, numbered ones it switches on and off while the program runs, to look at and change memory there. Your DEBUG windows keep working.',
      'Ask it for what you want: "make P0 blink at 2 Hz and show me on the Scope", "why does this hang?", "make an add-on for this part".',
    ], note: 'Everything runs on your computer. Take the tick off and the AI is out of the page.' },
    { t: 'Look something up', lead: 'Every instruction, command, register and smart pin mode of both chips is in the app.', steps: [
      ['<k>Knowledge Base</k>, the open book on the top bar (Ctrl+Shift+K), opens it: type a word, click a result and read its page.', '#tb-kb'],
      'In the editor, put the cursor on a word and press <k>F1</k>: its page opens.',
      '<k>F1</k> anywhere else - or <k>Shift+F1</k> - opens this guide.',
    ], note: 'A connected AI reads the same Knowledge Base.' },
    { t: 'Tell us what you think', lead: 'A problem, or an idea: it goes to the maker of Propeller Bench.', steps: [
      ['The face in the speech bubble, at the right of the top bar, is <k>Comment</k>: it sends a short message with the app\'s version - and your program, if you tick it.', '#tb-comment'],
      'Leave a name or an e-mail address if you would like an answer.',
      // (v252: Chip, 14 Dec 2026, "the 'reproduce this' bundle feature for bug reports")
      'Something wrong on the virtual chip? <k>Share run</k>, at the right end of the line above its bar, saves the run as one file that replays exactly what you saw. Post it on the forum: whoever drops it on the Bench sees your run, paused where you saved it.',
    ], note: 'The Propeller forums at forums.parallax.com are where the app is talked about.' },
  ];
  const esc = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const html = s => s.replace(/<k>/g, '<span class="gs-k">').replace(/<\/k>/g, '</span>');
  const KEY = 'spin2.help';
  let prefs = {}; try { prefs = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch {}
  // (v261-pre7; Chip, 25 Dec 2026 04:34, to the newcomer's question "where the guide sits": "yes") ON A FIRST VISIT THE GUIDE OPENS DOCKED - beside the app,
  // about 400 px, the app whole - not floating over the pins and the Scope it tells a person to look at. A first visit is a profile in which nothing of the
  // guide is kept: neither its own notes (this KEY) nor a choice of docked / floating (the dock's 'spin2.dock', lane 4's). After it the person's own choice
  // stands - floated, it floats tomorrow; the dock keeps that.
  let firstVisit = false; try { const d = JSON.parse(localStorage.getItem('spin2.dock') || '{}') || {}; firstVisit = localStorage.getItem(KEY) === null && !('gs-win' in d); } catch {}
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch {} };
  let el = null, cur = 0, ring = null, ringT = 0, ringOf = null;

  // the ring: round the first of the selector's elements that is on the screen; false when none is
  const visible = e => e && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
  const find = sel => { for (const s of String(sel).split('&&')[0].split(',')) { let e = null; try { e = [...document.querySelectorAll(s.trim())].find(visible); } catch {} if (e) return e; } return null; };      // (of "a && b", the first: see boxOf)
  function unring() { clearTimeout(ringT); if (ring) ring.remove(); ring = null; ringOf = null; unmenu(); removeEventListener('resize', place); removeEventListener('scroll', place, true); if (el) for (const a of el.querySelectorAll('.gs-show.on')) { a.classList.remove('on'); a.textContent = 'Show me'; } }
  // (v261-pre6: a step that names several controls rings them together - "a && b && c" in its selector: one ring round them all)
  const boxOf = e => { const es = e.ringWith || [e]; let L = Infinity, T = Infinity, R = -Infinity, B = -Infinity; for (const x of es) { if (!x.isConnected) continue; const r = x.getBoundingClientRect(); if (!r.width && !r.height) continue; L = Math.min(L, r.left); T = Math.min(T, r.top); R = Math.max(R, r.right); B = Math.max(B, r.bottom); } return { left: L, top: T, right: R, bottom: B, width: R - L, height: B - T }; };
  function place() { if (!ring || !ringOf || !ringOf.isConnected) return unring(); const r = boxOf(ringOf); const pad = ring.classList.contains('on-bar') ? 3 : 5; ring.style.cssText = `box-sizing:border-box;left:${r.left - pad}px;top:${r.top - pad}px;width:${r.width + 2 * pad}px;height:${r.height + 2 * pad}px`; }
  // (v262-pre3) THE RING LIES EVENLY ROUND ITS THING: it stood 5 px out at the left and the top and 1 px at the right and the bottom (its width was reckoned
  // without its own edge). 5 px all round now; on the top bar 3 px, so that round File it clears the brand's "P2" (W10).
  // (v261-pre6, lane 6; the newcomer's stopper 4, FINDINGS-9: "Show me draws its ring across the guide ... It is pointing at the guide's own text")
  // THE GUIDE STANDS ASIDE FOR WHAT IT RINGS. Floating, when the thing to ring lies under this window, the window moves off it before the ring is drawn -
  // by the shortest way that keeps the whole window on the page: left, right, up or down. If no way frees it whole (the thing is as wide as the page),
  // it goes above or below it and is made as much shorter as that takes (never under 300 px; its corner makes it taller again). Docked or detached it
  // lies on nothing. It moves at the press of Show me and at no other time.
  function aside(e) {
    if (!el || el.hidden || el.classList.contains('docked') || el.classList.contains('popped') || el.contains(e)) return false;
    const g = el.getBoundingClientRect(), t = boxOf(e), W = window.innerWidth, H = window.innerHeight, pad = 12, minH = 300;
    const over = (L, T, h) => Math.max(0, Math.min(L + g.width, t.right + 6) - Math.max(L, t.left - 6)) * Math.max(0, Math.min(T + h, t.bottom + 6) - Math.max(T, t.top - 6));
    const now = over(g.left, g.top, g.height); if (!now) return false;
    const top0 = document.getElementById('toolbar'), minT = top0 ? Math.round(top0.getBoundingClientRect().bottom) + 2 : 0, cl = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const ways = [[t.left - pad - g.width, g.top], [t.right + pad, g.top], [g.left, t.top - pad - g.height], [g.left, t.bottom + pad]]
      .map(([L, T]) => ({ L: cl(L, 4, Math.max(4, W - g.width - 4)), T: cl(T, minT, Math.max(minT, H - g.height - 4)), h: g.height, cut: 0 }));
    // ... and, when the thing is as wide as the page (the row of pins): above it or below it, made as much shorter as that takes (never under 300 px)
    { const up = Math.max(minH, t.top - pad - minT), dn = Math.max(minH, H - 4 - (t.bottom + pad));
      if (up < g.height) ways.push({ L: g.left, T: minT, h: up, cut: 1 }); if (dn < g.height) ways.push({ L: g.left, T: cl(t.bottom + pad, minT, Math.max(minT, H - dn - 4)), h: dn, cut: 1 }); }
    for (const w of ways) { w.left = over(w.L, w.T, w.h); w.far = Math.abs(w.L - g.left) + Math.abs(w.T - g.top) + (g.height - w.h); }
    ways.sort((a, b) => a.left - b.left || a.cut - b.cut || a.far - b.far); const w = ways[0]; if (w.left >= now) return false;
    el.style.left = Math.round(w.L) + 'px'; el.style.top = Math.round(w.T) + 'px'; el.style.right = 'auto'; if (w.cut) { el.style.height = Math.round(w.h) + 'px'; el._cut = true; } return true;
  }
  // (v262-pre3; his word of 25 Dec 22:51, STYLE-GUIDE 11 rule 17; the newcomer's W3: a step that names Add files... rang the File button, and the row had still
  // to be found) "Show me" ON A ROW INSIDE A MENU OPENS THE MENU AND RINGS THE ROW. A selector that names a row of one of the top bar's menus: the menu is
  // opened by a press on its own button (src/app.js's menus: one open at a time, fitted to the page), the row is then on the screen and is ringed as anything
  // is. The menu is the person's from then on - a press on the row does it, Esc or a press elsewhere shuts it - and when the ring goes and the menu is still
  // as the guide left it (the keyboard not in it), the guide shuts it again. A menu that shuts takes its ring with it.
  let ringMenu = null, ringWatch = null;
  const menuOf = sel => { for (const part of String(sel).split('&&')) for (const s of part.split(',')) { let raw = null; try { raw = document.querySelector(s.trim()); } catch {} const pop = raw && raw.closest ? raw.closest('#toolbar .tb-menu-pop') : null; if (pop) return pop; if (raw) break; } return null; };
  const menuBtn = pop => pop && pop.parentNode ? pop.parentNode.querySelector('.tb-menu-btn') : null;
  function unmenu() { const pop = ringMenu; ringMenu = null; if (ringWatch) { ringWatch.disconnect(); ringWatch = null; } if (!pop || pop.hidden || pop.contains(document.activeElement)) return; const b = menuBtn(pop); if (b && b !== document.activeElement) b.click(); }
  function show(sel) {
    unring(); const pop = menuOf(sel); if (pop && pop.hidden) { const b = menuBtn(pop); if (b && visible(b)) { b.click(); if (!pop.hidden) { ringMenu = pop; ringWatch = new MutationObserver(() => { if (pop.hidden && ringMenu === pop) { ringMenu = null; unring(); } }); ringWatch.observe(pop, { attributes: true, attributeFilter: ['hidden'] }); } } }
    const all = String(sel).split('&&').map(s => find(s)).filter(Boolean), e = all[0]; if (!e) { unmenu(); return false; } e.ringWith = all.length > 1 ? all : null;
    if (e.scrollIntoView) e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    aside(e);
    ringOf = e; ring = document.createElement('div'); ring.className = 'gs-ring' + (e.closest && e.closest('#toolbar') ? ' on-bar' : ''); document.body.append(ring); place();      // (on-bar: a smaller glow - round File it covered the 2 of "P2"; W10)
    addEventListener('resize', place); addEventListener('scroll', place, true);
    ringT = setTimeout(unring, 6000);
    return true;
  }

  function build() {
    el = document.createElement('div'); el.className = 'sc-win gs-win'; el.id = 'gs-win'; el.hidden = true; el.tabIndex = -1;
    el.innerHTML = `<div class="vp2-analog-head"><span class="mon-title">Getting Started</span><span class="gs-where dim"></span><span class="grow"></span><button class="x" title="Close">✕</button></div>` +
      `<div class="gs-body"><select class="gs-pick" title="The topics. This window is narrow, so the list is folded into this one line">${TOPICS.map((t, i) => `<option value="${i}">${i + 1}. ${esc(t.t)}</option>`).join('')}</select><div class="gs-list">${TOPICS.map((t, i) => `<div class="gs-t" tabindex="0" data-i="${i}"><i>${i + 1}</i>${esc(t.t)}</div>`).join('')}</div><div class="gs-page"></div></div>` +
      `<div class="gs-foot"><label title="Take the tick off and this window opens only when you ask for it: the ? on the top bar, or F1. On a narrow screen (a phone) it never opens by itself"><input type="checkbox" class="gs-auto"> Show this when the app opens</label><span class="grow"></span><span class="dim">F1 opens this window</span><button class="gs-back">◀ Back</button><button class="gs-next"></button></div>`;
    document.body.append(el);
    const q = s => el.querySelector(s);
    q('.x').onclick = close;
    q('.gs-auto').checked = prefs.auto !== false;
    q('.gs-auto').onchange = e => { prefs.auto = e.target.checked; keep(); };
    q('.gs-list').addEventListener('click', e => { const t = e.target.closest('.gs-t'); if (t) go(+t.dataset.i); });
    q('.gs-list').addEventListener('keydown', e => { const t = e.target.closest('.gs-t'); if (!t) return;
      if (e.key === 'Enter' || e.key === ' ') { go(+t.dataset.i); e.preventDefault(); } else if (e.key === 'ArrowDown' && t.nextElementSibling) { t.nextElementSibling.focus(); e.preventDefault(); } else if (e.key === 'ArrowUp' && t.previousElementSibling) { t.previousElementSibling.focus(); e.preventDefault(); } });
    // (rule 20) while the guide is short Back / Next go STEP BY STEP: a topic's last step goes on to the next topic's first, its first back to the one
    // before's last. Whole, they go topic by topic as before.
    q('.gs-back').onclick = () => { if (!isShort()) return go(cur - 1); if (readAt > 0) read(readAt - 1); else if (cur > 0) go(cur - 1, 'last'); };
    q('.gs-next').onclick = () => { if (!isShort()) return go(cur + 1); if (readAt < stepsNow().length - 1) read(readAt + 1); else if (cur < TOPICS.length - 1) go(cur + 1); };
    // (v261-pre6; the newcomer's stopper 3: "docked, the guide leaves the app no room, and narrowed it is cut off") NARROW, THE WINDOW IS ONE COLUMN: under
    // 560 px the list of topics is folded into one drop-down over the steps and the foot goes onto two rows, so the steps keep the whole width and nothing is
    // cut off (the least it takes is 340 px). The class is written only when the width crosses the line.
    q('.gs-pick').onchange = e => go(+e.target.value);
    // (v261-pre7; the newcomer on pre6: "docked after a Show me had shortened it, the guide keeps that height - 415 px, two steps and a scroll bar, with 280 px
    // of the column empty under it") THE HEIGHT THAT SHOW ME GAVE IT IS FOR THE FLOATING WINDOW: docked, the guide has its own height again
    try { new MutationObserver(() => { if (el._cut && el.classList.contains('docked')) { el._cut = false; el.style.height = ''; } }).observe(el, { attributes: true, attributeFilter: ['class'] }); } catch (x) {}
    try { new ResizeObserver(() => { const w = el.clientWidth; if (!w) return; const n = w < 560; if (n !== el.classList.contains('gs-narrow')) el.classList.toggle('gs-narrow', n); }).observe(el); } catch (x) {}
    q('.gs-page').addEventListener('click', e => { const st = e.target.closest && e.target.closest('.gs-step'); if (st) { const i = stepsNow().indexOf(st); if (i >= 0 && i !== readAt) read(i); } }, true);      // (rule 20: the step last pressed - its words or its Show me - is the step being read)
    q('.gs-page').addEventListener('click', e => { const b = e.target.closest('.gs-do');      // (a step's own button: it does the step)
      if (b) { const f = window.spin2commands && window.spin2commands[b.dataset.cmd]; if (f) { f(); const d = b.nextElementSibling; if (d) d.textContent = ' ' + (b.dataset.done || 'Done.'); } return; }
      const a = e.target.closest('.gs-show'); if (!a) return;
      if (a.classList.contains('on')) return unring();
      const ok = show(a.dataset.sel);
      if (ok) { a.classList.add('on'); a.textContent = '● Showing'; } else { a.classList.add('no'); a.textContent = a.dataset.when || 'It is not on the screen now.'; } });
    // (v261, the comfort audit, lane 6: rule J) "Show me" is reached by Tab and answers Enter and Space, as a press does
    q('.gs-page').addEventListener('keydown', e => { const a = e.target.closest && e.target.closest('.gs-show'); if (a && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); a.click(); } });
    // (v261-pre6; the newcomer's stopper 5: "(or press F9)" - with the keyboard in the guide, where it is after reading a step, F9 did nothing) THE F KEYS ARE THE
    // APP'S FROM HERE TOO - F9 Run, F5, F7, F10 ...: rule C, a shortcut works wherever the keyboard is. Every other key stays in the window, as before.
    el.addEventListener('keydown', e => { if (e.key === 'Escape') close(); if (!/^F\d{1,2}$/.test(e.key)) e.stopPropagation(); });
    // a drag of the title bar moves it (as the other windows)
    let dx = 0, dy = 0, mv = false; const head = q('.vp2-analog-head');
    // (rule 20) A CLICK ON THE SHORT GUIDE'S TITLE BAR OPENS IT WHOLE; another makes it short again. The bar's own buttons keep doing what they do. With the
    // keyboard: the title is a stop of Tab while the guide shares its column, Enter or Space the click.
    head.addEventListener('click', e => { if (e.target.closest('button, input, select, a') || !sharing()) return; wholeAsked = !wholeAsked; sync(); });
    q('.mon-title').addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && sharing() && !e.ctrlKey && !e.altKey && !e.metaKey) { e.preventDefault(); wholeAsked = !wholeAsked; sync(); } });
    watchDock();
    head.addEventListener('mousedown', e => { if (e.target.closest('button, input, select') || el.classList.contains('docked') || el.classList.contains('popped')) return; const r = el.getBoundingClientRect(); mv = true; dx = e.clientX - r.left; dy = e.clientY - r.top; e.preventDefault(); });
    window.addEventListener('mousemove', e => { if (!mv) return; el.style.left = Math.max(60 - el.offsetWidth, Math.min(window.innerWidth - 60, e.clientX - dx)) + 'px'; el.style.top = Math.max(0, Math.min(window.innerHeight - 40, e.clientY - dy)) + 'px'; el.style.right = 'auto'; });
    window.addEventListener('mouseup', () => { mv = false; });
    el.addEventListener('mousedown', () => { if (window.spin2front) window.spin2front(el); });
    // (v261-pre6: this window's own listener that brought it back into a page made smaller is gone - src/dock.js, lane 4's, does it for every window)
  }
  function go(i, at) {
    cur = Math.max(0, Math.min(TOPICS.length - 1, i | 0)); unring();
    const T = TOPICS[cur], pg = el.querySelector('.gs-page');
    pg.innerHTML = `<h2>${esc(T.t)}</h2><p class="gs-lead">${html(T.lead)}</p>` +
      T.steps.map((s, n) => { const [h, sel, when, act] = Array.isArray(s) ? s : [s];
        return `<div class="gs-step"><b>${n + 1}</b><p>${html(h)}${sel ? ` <a class="gs-show" role="button" tabindex="0" title="Ring this control in the app, so you see where it is. A second press takes the ring away" data-sel="${esc(sel)}"${when ? ` data-when="${esc(when)}"` : ''}>Show me</a>` : ''}${act ? `<br><button type="button" class="gs-do" title="Does this step for you, in the app" data-cmd="${esc(act.cmd)}" data-done="${esc(act.done || '')}">${esc(act.label)}</button><span class="gs-done"></span>` : ''}</p></div>`; }).join('') +
      (T.note ? `<div class="gs-note">${html(T.note)}</div>` : '');
    pg.scrollTop = 0;
    for (const t of el.querySelectorAll('.gs-t')) t.classList.toggle('sel', +t.dataset.i === cur);
    { const pk = el.querySelector('.gs-pick'); if (pk && +pk.value !== cur) pk.value = String(cur); }
    read(at === 'last' ? 1e9 : 0);      // (rule 20: the step being read is the first of a topic - or its last, when Back came here from the next topic's first; read() sets the foot)
    prefs.topic = cur; keep();
  }
  // ── (v262-pre6; HIS WORD OF 26 DEC 01:20, having seen the two pictures: "B, with two things" - STYLE-GUIDE 11, rule 20) GETTING STARTED DOCKED KEEPS ITS PLACE
  // AT THE TOP OF ITS COLUMN (src/style.css: it is held there, the windows docked after it scroll under it). WHILE ANOTHER WINDOW SHARES THE COLUMN IT IS
  // SHORT (class gs-short): its title bar, THE STEP BEING READ with its Show me, and Back / Next - which then go step by step. A click on the short guide's
  // title bar opens it whole (class gs-share without gs-short), another makes it short again. Alone in the column it is whole (rule 16).
  //   readAt       the step being read in the topic shown: the first, then the one last pressed (its words or its Show me), or where Back / Next went
  //   wholeAsked   the person opened the short guide whole; forgotten when the guide is alone again
  // The newcomer's Q4: with the Scope docked under the guide the column scrolled to the Scope, and the step that had said "press Scope..." was gone.
  let readAt = 0, wholeAsked = false;
  const stepsNow = () => el ? [...el.querySelectorAll('.gs-page .gs-step')] : [];
  const dockOf = () => { const d = el && el.parentNode; return d && d.id === 'dock' && el.classList.contains('docked') ? d : null; };
  const sharing = () => { const d = dockOf(); return !!d && [...d.children].some(c => c !== el && !c.hidden && c.getClientRects().length > 0); };
  const isShort = () => !!el && el.classList.contains('gs-short');
  function foot() { const b = el.querySelector('.gs-back'), n = el.querySelector('.gs-next'), N = TOPICS.length, S = stepsNow().length, put = (e, k, v) => { if (e[k] !== v) e[k] = v; };
    if (isShort()) { const first = cur === 0 && readAt === 0, last = cur === N - 1 && readAt >= S - 1;
      put(b, 'disabled', first); put(n, 'disabled', last);
      put(b, 'title', first ? 'This is the first step of the first topic' : readAt > 0 ? `Back to step ${readAt} of ${S}` : `Back to the last step of topic ${cur}: ${TOPICS[cur - 1].t}`);
      put(n, 'title', last ? 'This is the last step of the last topic' : readAt < S - 1 ? `On to step ${readAt + 2} of ${S}` : `On to topic ${cur + 2}: ${TOPICS[cur + 1].t}`);
      put(n, 'textContent', last ? 'Next \u25B6' : readAt < S - 1 ? `Next: step ${readAt + 2} of ${S} \u25B6` : `Next: ${TOPICS[cur + 1].t.split(':')[0]} \u25B6`); return; }
    // (v261, lane 6: rule D) each says where it goes; dimmed, it says why
    put(b, 'disabled', cur === 0); put(n, 'disabled', cur === N - 1);
    put(b, 'title', cur === 0 ? 'This is the first topic' : 'Back to topic ' + cur + ': ' + TOPICS[cur - 1].t); put(n, 'title', cur === N - 1 ? 'This is the last topic' : 'On to topic ' + (cur + 2) + ': ' + TOPICS[cur + 1].t);
    put(n, 'textContent', cur === N - 1 ? 'Next \u25B6' : `Next: ${TOPICS[cur + 1].t.split(':')[0]} \u25B6`); }
  function read(i) { const S = stepsNow(); readAt = Math.max(0, Math.min(S.length - 1, i | 0)); S.forEach((st, k) => { if (st.classList.contains('reading') !== (k === readAt)) st.classList.toggle('reading', k === readAt); });
    where(); foot(); if (isShort()) unring(); }
  // the title bar says where the short guide is: "4. See what the pins do - step 2 of 5" (dim, after the name; whole, the page itself says it)
  function where() { const w = el.querySelector('.gs-where'); if (!w) return; const t = isShort() ? `${cur + 1}. ${TOPICS[cur].t.split(':')[0]} \u00B7 step ${readAt + 1} of ${stepsNow().length}` : ''; if (w.textContent !== t) w.textContent = t; }
  // what follows from who shares the column: the classes, the title bar's hover and its keyboard stop, the room the column keeps clear for the guide
  function sync() { if (!el) return; const sh = sharing(); if (!sh) wholeAsked = false; const sht = sh && !wholeAsked, tog = (c, on) => { if (el.classList.contains(c) !== on) el.classList.toggle(c, on); };
    tog('gs-share', sh); tog('gs-short', sht);
    const head = el.querySelector('.vp2-analog-head'), ti = el.querySelector('.mon-title'), tip = !sh ? '' : sht ? 'Click: open the guide whole. It keeps its place at the top of the column' : 'Click: make the guide short again - only the step being read';
    if (head.title !== tip) head.title = tip;
    if (sh) { if (ti.tabIndex !== 0) ti.tabIndex = 0; if (ti.getAttribute('role') !== 'button') ti.setAttribute('role', 'button'); const x = String(!sht); if (ti.getAttribute('aria-expanded') !== x) ti.setAttribute('aria-expanded', x); }
    else if (ti.hasAttribute('tabindex')) { ti.removeAttribute('tabindex'); ti.removeAttribute('role'); ti.removeAttribute('aria-expanded'); }
    where(); foot(); room(); }
  // THE COLUMN KEEPS THE GUIDE'S HEIGHT CLEAR AT ITS TOP for anything that is brought into view in it (the dock's own scrollIntoView, the keyboard's focus):
  // scroll-padding-top on the column, the guide's height and the gap. Written only when it differs.
  function room() { const d = document.getElementById('dock'); if (!d) return; const v = dockOf() && sharing() ? Math.round(el.getBoundingClientRect().height + 8) + 'px' : ''; if (d.style.scrollPaddingTop !== v) d.style.scrollPaddingTop = v; }
  // A WINDOW THAT DOCKS COMES INTO VIEW RIGHT UNDER THE GUIDE (rule 20's last sentence). The dock (src/dock.js, lane 4's) brings a newly docked window into
  // view in the column as it always did; two frames later - the guide short by then - the column is set so that the window begins 8 px under the guide.
  // Nothing of src/dock.js is touched: this is the guide looking after the window that came in under it.
  // The dock's own bringing-into-view may come a frame or a timer later than the window does (it waits for the window's size), so for the first 0.8 s after
  // a window came, whenever the column is scrolled by it the window is set under the guide again; after that the column's scrolling is the person's.
  let placing = null;
  const settle = () => { const p = placing, d = dockOf(); if (!p) return; if (!d || performance.now() > p.until || !p.w.isConnected || p.w.parentNode !== d || p.w.hidden) { placing = null; return; } room();
    const off = Math.round(p.w.getBoundingClientRect().top - (el.getBoundingClientRect().bottom + 8)); if (Math.abs(off) > 1) d.scrollTop += off; };
  function under(w) { placing = { w, until: performance.now() + 800 }; requestAnimationFrame(() => requestAnimationFrame(settle)); setTimeout(settle, 400); setTimeout(() => { settle(); placing = null; }, 800); }
  function watchDock() { const d = document.getElementById('dock'); if (!d || typeof MutationObserver === 'undefined') return;
    const kids = new MutationObserver(recs => { let came = null; for (const r of recs) { if (r.type === 'attributes' && r.attributeName === 'hidden' && r.target !== el && !r.target.hidden && r.target.parentNode === d) came = r.target; } sync(); if (came && dockOf()) under(came); });
    const wire = () => { kids.disconnect(); kids.observe(el, { attributes: true, attributeFilter: ['class', 'hidden'] }); for (const c of d.children) if (c !== el) kids.observe(c, { attributes: true, attributeFilter: ['hidden'] }); };
    new MutationObserver(recs => { let came = null; for (const r of recs) for (const n of r.addedNodes) if (n.nodeType === 1 && n !== el && !n.hidden) came = n; wire(); sync(); if (came && dockOf()) under(came); }).observe(d, { childList: true });
    try { new ResizeObserver(() => room()).observe(el); } catch (x) {}
    d.addEventListener('scroll', () => { if (placing) settle(); }, { passive: true });
    wire(); sync(); }

  function open(topic) {
    if (!el) build();
    el.hidden = false; if (window.spin2front) window.spin2front(el);
    try { el.focus({ preventScroll: true }); } catch {}          // (so that Escape closes it)
    go(typeof topic === 'number' ? topic : typeof topic === 'string' ? Math.max(0, TOPICS.findIndex(t => t.t.toLowerCase().includes(topic.toLowerCase()))) : (prefs.topic | 0));
  }
  function close() { unring(); if (el) el.hidden = true; if (window.editor && window.editor.focus) try { window.editor.focus(); } catch {} }
  const isOpen = () => !!el && !el.hidden;
  // (v262-pre3, rule 17) WHAT "Show me" WOULD RING: the control on the screen (find) - or a row of one of the top bar's menus, which Show me opens the menu
  // for: such a row is "there" though its menu is shut (tests/help-checks.js asks this of every step: "every Show me names a control that is there")
  const there = sel => find(sel) || (() => { const pop = menuOf(sel), b = menuBtn(pop); if (!pop || !b || !visible(b)) return null;
    for (const q of String(sel).split('&&')[0].split(',')) { let e = null; try { e = document.querySelector(q.trim()); } catch {} if (e && pop.contains(e) && !e.hidden && getComputedStyle(e).display !== 'none') return e; } return null; })();
  window.spin2help = { open, close, toggle: () => (isOpen() ? close() : open()), get isOpen() { return isOpen(); }, topics: TOPICS, show, find: there };

  document.addEventListener('click', e => { if (e.target && e.target.id === 'tb-help') window.spin2help.toggle(); });
  // F1 outside the editor (the editor's own F1 is in app.js: a word -> the Knowledge Base, no word -> here), Shift+F1 anywhere
  addEventListener('keydown', e => { if (e.key !== 'F1' || e.defaultPrevented) return; if (e.shiftKey || !(e.target && e.target.closest && e.target.closest('#editor, .editor, .ed-host'))) { e.preventDefault(); open(); } });
  // by itself as the app opens - a person's page only
  // (v250-pre3; Chip, 11 Dec 2026: "my phone screen gets clogged up with the getting started guide") NOT BY ITSELF ON A
  // NARROW SCREEN: under 700 px across the window would cover the app. The green ? and F1 open it there as anywhere.
  const NARROW = 700, byItself = () => prefs.auto !== false && window.innerWidth >= NARROW;
  window.spin2help.opensByItself = byItself;
  // the app's own opening of the guide. On a first visit it is docked - where the page is wide enough for the guide's column and the code beside it (1000 px);
  // on a narrower page it floats, as before
  const startNow = () => { open(0); if (firstVisit && window.innerWidth >= 1000 && window.spin2dock && window.spin2dock.dock && !el.classList.contains('docked') && !el.classList.contains('popped')) { try { window.spin2dock.dock(el, true); } catch (x) {} } firstVisit = false; };
  window.spin2help.startNow = startNow;                          // (for a check: a driven page does not open the guide by itself)
  Object.defineProperty(window.spin2help, 'firstVisit', { get: () => firstVisit });
  const start = () => { if (!byItself() || navigator.webdriver || window.__noHelp) return; startNow(); };
  if (document.readyState === 'complete') setTimeout(start, 400); else addEventListener('load', () => setTimeout(start, 400));
})();
